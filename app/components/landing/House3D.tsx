'use client';

import { useEffect, useRef, useState } from 'react';
import { WALL, type Furniture, type Layout, type RoomType } from '@/lib/schema';
import { plotSize } from '@/lib/solver/geometry';

/**
 * A real INDUS home in 3D: a cut-away "doll's house" view of the ground floor, with the
 * road at the front. When it scrolls into view the walls rise, then the furniture,
 * cars and trees appear. 1 unit = 1 foot.
 */

const COS = Math.cos(Math.PI / 6);
const SIN = 0.62; // a little steeper than true isometric, so you can see into the rooms
const ZK = 0.92;
const WALL_H = 4.5; // cut-away height, ft
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const r2 = (n: number) => Math.round(n * 100) / 100; // same numbers on server and browser
const ROAD_ANGLE = r2((Math.atan2(SIN, COS) * 180) / Math.PI); // the road runs along this screen angle

const FLOOR: Record<RoomType, string> = {
  living: '#e9d2b0',
  dining: '#e9d2b0',
  hallway: '#eadbc4',
  master_bedroom: '#e2c6a2',
  bedroom: '#e5cbaa',
  study: '#e5cbaa',
  pooja: '#f2d9b8',
  kitchen: '#ecebe4',
  bathroom: '#e3e9e8',
  toilet: '#e3e9e8',
  utility: '#e6e4dc',
  store: '#e6e4dc',
  staircase: '#dcd2c4',
};

// Height (ft) and colours [front, side, top] of each piece of furniture.
const BED: [number, string[]] = [1.8, ['#d9c9b4', '#cbb9a2', '#f7f1e8']];
const WOOD: [number, string[]] = [2.4, ['#a87c55', '#94694a', '#c19a72']];
const STONE: [number, string[]] = [3, ['#cfc8bd', '#bdb5a8', '#ebe6dd']];
const WHITE: [number, string[]] = [2.2, ['#e4e1da', '#d3cfc6', '#fbfaf7']];
const FURN: Partial<Record<Furniture['kind'], [number, string[]]>> = {
  bed_king: BED,
  bed_queen: BED,
  bed_single: BED,
  nightstand: [1.8, WOOD[1]],
  wardrobe: [4.2, ['#8f6a4a', '#7c5b3f', '#a98262']],
  sofa3: [2.4, ['#b5704f', '#a1603f', '#c98a68']],
  sofa2: [2.4, ['#b5704f', '#a1603f', '#c98a68']],
  armchair: [2.4, ['#7f9479', '#6d8267', '#97ab90']],
  coffee_table: [1.3, WOOD[1]],
  tv_unit: [1.8, ['#5a4a3e', '#4b3d33', '#6e5c4e']],
  dining_table: WOOD,
  counter: STONE,
  sink_kitchen: STONE,
  hob: STONE,
  fridge: [4.2, ['#d6d8d8', '#c4c6c6', '#eef0f0']],
  wc: [1.4, WHITE[1]],
  basin: [2.6, WHITE[1]],
  shower: [0.3, ['#cfdcdd', '#bfcdce', '#dfe9ea']],
  desk: WOOD,
  chair: [1.6, WOOD[1]],
  bookshelf: [4.2, ['#8f6a4a', '#7c5b3f', '#a98262']],
  pooja_unit: [3, ['#c98b3c', '#b3782f', '#e0a854']],
  shelves: [3.6, ['#9a7656', '#866447', '#b18e6d']],
  washing_machine: [2.8, WHITE[1]],
  utility_sink: STONE,
  car: [2.3, ['#7a4a35', '#683e2c', '#94604a']],
  decor: [1.2, ['#c9b79c', '#b8a68b', '#ddd0bb']],
};

interface Block {
  key: string;
  u0: number;
  u1: number;
  w0: number;
  w1: number;
  z0: number;
  z1: number; // final height
  colors: string[];
  delay: number; // s
  grow: number; // s
  opacity?: number;
}

export default function House3D({ layout: l, className = '' }: { layout: Layout; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [t, setT] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setT(99);
      return;
    }
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const s = (now - start) / 1000;
      setT(s);
      if (s < 5) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !start) {
          raf = requestAnimationFrame(tick);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const { W: PW, D: PD } = plotSize(l.plot); // plan extents: x runs 0..PW, y runs 0..PD
  const { roadSide } = l.plot;
  // Turn the plan so the road is at the front: u runs left to right as seen from the road, w goes back from it.
  const along = roadSide === 'N' || roadSide === 'S' ? PW : PD;
  const back = roadSide === 'N' || roadSide === 'S' ? PD : PW;
  const local = (x: number, y: number): [number, number] => {
    switch (roadSide) {
      case 'N':
        return [PW - x, y];
      case 'S':
        return [x, PD - y];
      case 'E':
        return [PD - y, PW - x];
      default:
        return [y, x];
    }
  };
  const P = (u: number, w: number, z = 0): [number, number] => {
    const v = back - w;
    return [r2((u - v) * COS), r2((u + v) * SIN - z * ZK)];
  };
  const pts = (list: [number, number][]) => list.map(([a, b]) => `${a},${b}`).join(' ');
  const box = (x: number, y: number, w: number, h: number) => {
    const [a, b] = local(x, y);
    const [c, d] = local(x + w, y + h);
    return { u0: Math.min(a, c), u1: Math.max(a, c), w0: Math.min(b, d), w1: Math.max(b, d) };
  };
  const flat = (x: number, y: number, w: number, h: number) => {
    const b = box(x, y, w, h);
    return pts([P(b.u0, b.w0), P(b.u1, b.w0), P(b.u1, b.w1), P(b.u0, b.w1)]);
  };

  const floor = l.floors[0];
  const B = l.building;
  const blocks: Block[] = [];

  // ── Walls, cut into short pieces so they sort correctly; doors leave gaps, windows show glass.
  const seen = new Set<string>();
  const onEdge = (o: 'h' | 'v', at: number) =>
    o === 'h' ? Math.abs(at - B.y) < 0.3 || Math.abs(at - (B.y + B.h)) < 0.3 : Math.abs(at - B.x) < 0.3 || Math.abs(at - (B.x + B.w)) < 0.3;
  const addEdge = (o: 'h' | 'v', at: number, from: number, to: number) => {
    const ext = onEdge(o, at);
    const th = ext ? WALL.ext : WALL.int;
    for (let s = from; s < to - 0.05; s += 1) {
      const e = Math.min(to, s + 1);
      const k = `${o}:${Math.round(at * 4)}:${Math.round(s * 4)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const c = (s + e) / 2;
      const hit = <T extends { x: number; y: number; orientation: 'h' | 'v'; width: number }>(list: T[]) =>
        list.find((d) => d.orientation === o && Math.abs((o === 'h' ? d.y : d.x) - at) < 0.7 && Math.abs((o === 'h' ? d.x : d.y) - c) < d.width / 2);
      if (hit(floor.doors)) continue;
      const rect = o === 'h' ? box(s, at - th / 2, e - s, th) : box(at - th / 2, s, th, e - s);
      const delay = 0.25 + ((rect.u0 + rect.w0) / (along + back)) * 0.5;
      const wall = ['#efe4d4', '#dccbb5', '#3b2f27'];
      if (ext && hit(floor.windows)) {
        blocks.push({ key: `${k}s`, ...rect, z0: 0, z1: 2.4, colors: wall, delay, grow: 1 });
        blocks.push({ key: `${k}g`, ...rect, z0: 2.4, z1: WALL_H, colors: ['#bcd6da', '#a9c6cb', '#5b7a80'], delay, grow: 1, opacity: 0.7 });
      } else {
        blocks.push({ key: k, ...rect, z0: 0, z1: WALL_H, colors: wall, delay, grow: 1 });
      }
    }
  };
  for (const r of floor.rooms) {
    addEdge('h', r.y, r.x, r.x + r.w);
    addEdge('h', r.y + r.h, r.x, r.x + r.w);
    addEdge('v', r.x, r.y, r.y + r.h);
    addEdge('v', r.x + r.w, r.y, r.y + r.h);
  }

  // ── Furniture inside, and cars outside.
  const things = [...floor.furniture, ...l.site.filter((f) => f.kind !== 'tree' && f.kind !== 'shrub' && f.kind !== 'planter')];
  things.forEach((f, i) => {
    const spec = FURN[f.kind];
    if (!spec) return;
    const b = box(f.x, f.y, f.w, f.h);
    const delay = 1.2 + (i % 14) * 0.06;
    if (f.kind === 'car') {
      // Body, then a smaller glass cabin on top.
      blocks.push({ key: `f${i}`, ...b, z0: 0.4, z1: 2.3, colors: spec[1], delay, grow: 0.5 });
      const long = b.u1 - b.u0 > b.w1 - b.w0;
      const inset = (lo: number, hi: number, k: number) => [lo + (hi - lo) * k, hi - (hi - lo) * k] as const;
      const [u0, u1] = long ? inset(b.u0, b.u1, 0.24) : inset(b.u0, b.u1, 0.08);
      const [w0, w1] = long ? inset(b.w0, b.w1, 0.08) : inset(b.w0, b.w1, 0.24);
      blocks.push({ key: `f${i}c`, u0, u1, w0, w1, z0: 2.3, z1: 3.9, colors: ['#9fb3bd', '#8aa0ab', '#4e5a66'], delay: delay + 0.2, grow: 0.4 });
      return;
    }
    blocks.push({ key: `f${i}`, ...b, z0: 0, z1: Math.min(spec[0], WALL_H - 0.3), colors: spec[1], delay, grow: 0.5 });
  });

  // Painter's order: far from the viewer first.
  // Pieces stacked on the same spot (a car's cabin on its body) draw bottom first.
  const depth = (b: Block) => Math.round((b.u0 + b.u1 - b.w0 - b.w1) * 20);
  blocks.sort((a, b) => depth(a) - depth(b) || a.z0 - b.z0);

  const greens = l.site.filter((f) => f.kind === 'tree' || f.kind === 'shrub' || f.kind === 'planter');

  // Fit the view to the plot, with room for walls and trees.
  const corners = [P(0, 0), P(along, 0), P(along, back), P(0, back)];
  const extent = [...corners, P(0, -9), P(along, -9)];
  const xs = extent.map((c) => c[0]);
  const ys = extent.map((c) => c[1]);
  const pad = Math.max(along, back) * 0.05;
  const vb = [Math.min(...xs) - pad, Math.min(...ys) - 8 - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 8 + 2 * pad].map(r2);
  const fs = Math.max(along, back) / 46;

  return (
    <svg ref={ref} viewBox={vb.join(' ')} className={className} role="img" aria-label={`3D view of the ground floor: ${floor.rooms.map((r) => r.label).join(', ')}`}>
      <defs>
        <linearGradient id="h3-ground" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#efe6d6" />
          <stop offset="1" stopColor="#e4d6bf" />
        </linearGradient>
      </defs>

      {/* Plot, lawn and parking */}
      <polygon points={pts(corners)} fill="url(#h3-ground)" stroke="#c9b496" strokeWidth={0.15} />
      {l.open.map((o, i) => (
        <polygon key={`o${i}`} points={flat(o.x, o.y, o.w, o.h)} fill={o.kind === 'lawn' ? '#b9c9a0' : '#d6cfc3'} stroke={o.kind === 'lawn' ? '#9fb487' : '#c2b9ab'} strokeWidth={0.12} />
      ))}
      {/* Footprint and floors */}
      <polygon points={flat(B.x, B.y, B.w, B.h)} fill="#d9c7ad" />
      {floor.rooms.map((r) => (
        <polygon key={r.id} points={flat(r.x, r.y, r.w, r.h)} fill={FLOOR[r.type] ?? '#e6d6bf'} />
      ))}

      {/* Walls and furniture */}
      {blocks.map((b) => {
        const k = ease((t - b.delay) / b.grow);
        if (k <= 0) return null;
        const z1 = b.z0 + (b.z1 - b.z0) * k;
        const front = pts([P(b.u0, b.w0, b.z0), P(b.u1, b.w0, b.z0), P(b.u1, b.w0, z1), P(b.u0, b.w0, z1)]);
        const side = pts([P(b.u1, b.w0, b.z0), P(b.u1, b.w1, b.z0), P(b.u1, b.w1, z1), P(b.u1, b.w0, z1)]);
        const top = pts([P(b.u0, b.w0, z1), P(b.u1, b.w0, z1), P(b.u1, b.w1, z1), P(b.u0, b.w1, z1)]);
        return (
          <g key={b.key} opacity={b.opacity}>
            <polygon points={front} fill={b.colors[0]} />
            <polygon points={side} fill={b.colors[1]} />
            <polygon points={top} fill={b.colors[2]} />
          </g>
        );
      })}

      {/* Trees and shrubs */}
      {greens.map((g, i) => {
        const [u, w] = local(g.x + g.w / 2, g.y + g.h / 2);
        const big = g.kind === 'tree';
        const rr = big ? Math.max(1.6, Math.min(g.w, g.h) / 2) : Math.max(0.7, Math.min(g.w, g.h) / 2);
        const k = ease((t - 1.6 - (i % 10) * 0.08) / 0.6);
        if (k <= 0) return null;
        const [bx, by] = P(u, w);
        const [cx, cy] = P(u, w, (big ? 6 : 1.2) * k);
        return (
          <g key={`g${i}`}>
            <ellipse cx={bx} cy={by} rx={r2(rr * 0.9)} ry={r2(rr * 0.5)} fill="#6b5a40" opacity={0.18} />
            {big && <line x1={bx} y1={by} x2={cx} y2={cy} stroke="#7a5a3c" strokeWidth={0.35} />}
            <circle cx={cx} cy={cy} r={r2(rr * k)} fill={big ? '#6f8f5e' : '#88a36f'} stroke="#56744a" strokeWidth={0.12} />
            <circle cx={r2(cx - rr * 0.3 * k)} cy={r2(cy - rr * 0.3 * k)} r={r2(rr * 0.45 * k)} fill="#9cb985" opacity={0.6} />
          </g>
        );
      })}

      {/* Room names */}
      {floor.rooms
        .filter((r) => r.area >= 60 && r.type !== 'hallway')
        .map((r) => {
          const [u, w] = local(r.x + r.w / 2, r.y + r.h / 2);
          const [x, y] = P(u, w, WALL_H + 0.6);
          return (
            <text
              key={`l${r.id}`}
              x={x}
              y={y}
              textAnchor="middle"
              fontSize={fs}
              fill="#3a2e26"
              stroke="#fbf6ee"
              strokeWidth={fs * 0.28}
              paintOrder="stroke"
              opacity={ease((t - 2) / 0.6)}
              style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.06em', fontWeight: 600 }}
            >
              {r.label.replace(/\s*\(.*\)/, '').toUpperCase()}
            </text>
          );
        })}

      {/* Road along the front */}
      {(() => {
        const road = pts([P(-pad * 0.6, -9), P(along + pad * 0.6, -9), P(along + pad * 0.6, -0.5), P(-pad * 0.6, -0.5)]);
        const [lx, ly] = P(along * 0.5, -4.7);
        return (
          <g>
            <polygon points={road} fill="#cfc5b6" />
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.9} fill="#8a7c6b" transform={`rotate(${ROAD_ANGLE} ${lx} ${ly})`} style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.3em' }}>
              ROAD
            </text>
          </g>
        );
      })()}
    </svg>
  );
}
