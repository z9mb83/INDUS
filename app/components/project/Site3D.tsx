'use client';

import { useMemo, type Ref } from 'react';
import { floorsLabel } from '@/lib/project/massing';
import type { Box, ProjectLayout, UnitPlan } from '@/lib/project/types';
import { siteBalconies } from '@/lib/project/units';
import { BlockShape, depthOf, ease, fit, makeView, r2, scatter, Tree, turnSide, useClock, type Block, type Rect, type View } from '../iso/engine';

/**
 * The project in 3D, built live by the agent crews: the site agent lays the fire road and gate,
 * the landscape agent the park, pool and trees, the parking agent the basement and car parks,
 * the builder agent the shops and clubhouse, and one agent per tower stacks it floor by floor,
 * stilt first and the duplex suites on top. 1 unit = 1 metre. Click a tower to look inside.
 */

const FH = 3; // floor to floor, m
const TOWER: Block['colors'] = ['#f3eee5', '#ded4c3', '#faf7f1'];
const SUITE: Block['colors'] = ['#efe2c2', '#dac79a', '#f7eed6'];
const STILT: Block['colors'] = ['#8d877c', '#77726a', '#a49f95'];
const STONE: Block['colors'] = ['#e7e0d3', '#d2c9b8', '#f2ede4'];
const CLUB: Block['colors'] = ['#efe7da', '#dcd1bf', '#f6f1e8'];
const CAR: Block['colors'] = ['#6f7c88', '#5d6873', '#8e9ba6'];
const GLASS = '#9db3bd';
const BALCONY: Block['colors'] = ['#eef6f5', '#d9e8e8', '#f7f0e2']; // glass railing round a pale floor
const GOLD = '#b8914a';

type CrewId = 'site' | 'landscape' | 'parking' | 'builder' | string; // tower crews are named by tower id
interface Task {
  crew: CrewId;
  start: number;
  end: number;
  at: [number, number, number]; // plan x, y and height where the agent works
  text: string;
}
interface Flat {
  key: string;
  r: Rect;
  fill: string;
  stroke?: string;
  dash?: string;
  start: number;
}

const CREW_STYLE: Record<string, { name: string; color: string }> = {
  site: { name: 'Site agent', color: '#2f5d8a' },
  landscape: { name: 'Landscape agent', color: '#3f7d4e' },
  parking: { name: 'Parking agent', color: '#7c4dbd' },
  builder: { name: 'Builder agent', color: '#8a6a2e' },
};
const TOWER_CREW = '#b4532a';

const mid = (b: Box, z = 0): [number, number, number] => [b.x + b.w / 2, b.y + b.h / 2, z];
const inset = (b: Box, d: number): Box => ({ x: b.x + d, y: b.y + d, w: Math.max(0.5, b.w - 2 * d), h: Math.max(0.5, b.h - 2 * d) });

function build(l: ProjectLayout, view: View, units?: Map<string, UnitPlan>, onTower?: (id: string) => void, onShops?: () => void) {
  const flats: Flat[] = [];
  const blocks: Block[] = [];
  const tasks: Task[] = [];
  const trees: { x: number; y: number; start: number }[] = [];
  const balconies: { d: number; b: Block }[] = []; // each with its place in the drawing order
  const clock: Record<string, number> = { site: 0, landscape: 0.3, parking: 0.5, builder: 1.4 };
  const work = (crew: CrewId, dur: number, at: [number, number, number], text: string) => {
    const start = clock[crew] ?? 0;
    clock[crew] = start + dur;
    tasks.push({ crew, start, end: start + dur, at, text });
    return start;
  };

  // Site agent: fire road loop, drop-off and gate.
  l.fireRoad.forEach((b, i) => flats.push({ key: `fr${i}`, r: b, fill: '#ddd6c9', start: work('site', 0.3, mid(b), 'Fire road') }));
  if (l.dropOff) flats.push({ key: 'drop', r: l.dropOff, fill: '#d6cfc1', start: work('site', 0.3, mid(l.dropOff), 'Drop-off') });
  {
    const g = l.gate;
    const t = work('site', 0.4, [g.x, g.y, 2], 'Entry gate');
    const along = g.side === 'N' || g.side === 'S';
    for (const d of [-3.5, 3.5]) {
      const x = along ? g.x + d : g.x;
      const y = along ? g.y : g.y + d;
      blocks.push({ key: `gate${d}`, r: { x: x - 0.4, y: y - 0.4, w: 0.8, h: 0.8 }, z0: 0, z1: 2.6, colors: ['#c9a964', '#b08f4b', '#e2c88c'], start: t, grow: 0.4 });
    }
  }

  // Landscape agent: park, play area, pool, then the trees.
  l.park.forEach((b, i) => {
    const start = work('landscape', 0.35, mid(b), 'Park');
    flats.push({ key: `pk${i}`, r: b, fill: '#bfcca6', stroke: '#a3b585', start });
  });
  if (l.play) flats.push({ key: 'play', r: l.play, fill: '#e8d3ad', stroke: '#cdb282', start: work('landscape', 0.3, mid(l.play), 'Play area') });
  if (l.pool) {
    const start = work('landscape', 0.4, mid(l.pool), 'Pool');
    flats.push({ key: 'pooldeck', r: inset(l.pool, -1), fill: '#e9e3d7', start });
    flats.push({ key: 'pool', r: l.pool, fill: '#8fc3cf', stroke: '#6aa5b4', start });
  }
  l.park.forEach((b, k) => {
    const pts = scatter(b, 110, k, 30);
    const start = work('landscape', Math.min(1.2, pts.length * 0.04), mid(b, 4), 'Planting trees');
    pts.forEach((p, i) => trees.push({ ...p, start: start + i * 0.04 }));
  });

  // Parking agent: basement outline, surface parking with cars, shop parking.
  if (l.basement) {
    const start = work('parking', 0.5, mid(l.basement.box), `Basement · ${l.basement.levels} level${l.basement.levels > 1 ? 's' : ''}`);
    flats.push({ key: 'bsmt', r: l.basement.box, fill: 'rgba(124,77,189,0.06)', stroke: '#7c4dbd', dash: '1.2 0.8', start });
  }
  const lots = [...l.surfaceParking, ...(l.shops ? [l.shops.parking] : [])];
  lots.forEach((p, i) => {
    const start = work('parking', 0.4, mid(p.box), `Parking · ${p.spaces} cars`);
    flats.push({ key: `lot${i}`, r: p.box, fill: '#d4cec3', stroke: '#bfb7a8', start });
    // A row of parked cars down the middle of the lot.
    const long = p.box.w >= p.box.h;
    const len = long ? p.box.w : p.box.h;
    const n = Math.min(p.spaces, Math.floor((len - 1) / 2.8), 14);
    for (let c = 0; c < n; c++) {
      const s = (long ? p.box.x : p.box.y) + 1 + c * 2.8;
      const r = long ? { x: s, y: p.box.y + p.box.h / 2 - 2.4, w: 2.2, h: 4.6 } : { x: p.box.x + p.box.w / 2 - 2.4, y: s, w: 4.6, h: 2.2 };
      if ((c * 7 + i) % 4 === 3) continue; // a few empty bays
      blocks.push({ key: `car${i}-${c}`, r, z0: 0.3, z1: 1.5, colors: CAR, start: start + 0.2 + c * 0.03, grow: 0.3 });
    }
  });

  // Builder agent: shopping block and clubhouse.
  if (l.shops) {
    const sb = l.shops;
    for (let f = 0; f < sb.floors; f++) {
      const start = work('builder', 0.35, mid(sb.box, (f + 1) * 4.5), `Shops · floor ${f + 1} of ${sb.floors}`);
      blocks.push({
        key: `shop${f}`,
        r: sb.box,
        z0: f * 4.5,
        z1: (f + 1) * 4.5,
        colors: STONE,
        start,
        grow: 0.35,
        stroke: '#c5b99f',
        band: f === 0 ? { from: 0.4, to: 3.4, color: '#a9c1c9' } : { from: 1, to: 3.2, color: GLASS },
        onClick: onShops,
        title: `Shopping block · ${sb.shops} shops`,
      });
    }
  }
  if (l.clubhouse) {
    const c = l.clubhouse;
    for (let f = 0; f < 2; f++) {
      const start = work('builder', 0.35, mid(c, (f + 1) * 3.5), `Clubhouse · floor ${f + 1} of 2`);
      blocks.push({ key: `club${f}`, r: c, z0: f * 3.5, z1: (f + 1) * 3.5, colors: CLUB, start, grow: 0.35, stroke: '#cdbfa3', band: { from: 0.8, to: 2.8, color: GLASS } });
    }
  }

  // Tower agents: one per tower, floor by floor once the site is laid out.
  const most = Math.max(...l.towers.map((t) => t.floors + (l.stilt ? 1 : 0)), 1);
  const per = Math.min(0.22, Math.max(0.07, 4.2 / most));
  l.towers.forEach((tw, ti) => {
    clock[tw.id] = 1.1 + ti * 0.25;
    const levels = tw.floors + (l.stilt ? 1 : 0);
    const suiteFrom = tw.suites ? levels - 2 : Infinity;
    // Balconies are drawn just before their tower on the sides facing away, and just after it on the two you see.
    const s = view.span(tw.box);
    const place = (level: 'typical' | 'lower' | 'upper') =>
      siteBalconies(tw, level, units).flatMap((r) => {
        const b = view.span(r);
        const deep = Math.min(r.w, r.h);
        const near = b.w1 <= s.w0 + 0.05 || b.u0 >= s.u1 - 0.05;
        // Of the far ones, only those at the two outer corners can show past the tower.
        const peeks = b.w0 >= s.w1 - 0.05 ? b.u1 > s.u1 - deep : b.w0 < s.w0 + deep;
        return near || peeks ? [{ r, d: depthOf(view, tw.box) + (near ? 0.5 : -0.5) }] : [];
      });
    const on = { typical: place('typical'), lower: tw.suites ? place('lower') : [], upper: tw.suites ? place('upper') : [] };
    for (let f = 0; f < levels; f++) {
      const stilt = l.stilt && f === 0;
      const suite = f >= suiteFrom;
      const label = stilt ? 'Stilt parking' : suite ? `Duplex suites · level ${f - suiteFrom + 1} of 2` : `Floor ${f + (l.stilt ? 0 : 1)} of ${tw.floors}`;
      const start = work(tw.id, per, mid(tw.box, (f + 1) * FH), label);
      blocks.push({
        key: `${tw.id}-${f}`,
        r: stilt ? inset(tw.box, 0.8) : tw.box,
        z0: f * FH,
        z1: (f + 1) * FH,
        colors: stilt ? STILT : suite ? SUITE : TOWER,
        start,
        grow: per,
        stroke: stilt ? undefined : suite ? '#c7ad72' : '#cdbf9f',
        band: stilt ? undefined : { from: 0.9, to: 2.3, color: suite ? '#c8b27c' : GLASS },
        onClick: onTower ? () => onTower(tw.id) : undefined,
        title: `${tw.label} · ${floorsLabel(tw.floors, l.stilt)} · click to look inside`,
      });
      if (!stilt)
        on[suite ? (f === suiteFrom ? 'lower' : 'upper') : 'typical'].forEach(({ r, d }, i) =>
          balconies.push({ d, b: { key: `${tw.id}-${f}-b${i}`, r, z0: f * FH, z1: f * FH + 1.1, colors: BALCONY, start: start + per, grow: per, stroke: '#6f9194', onClick: onTower ? () => onTower(tw.id) : undefined } }),
        );
      if (stilt) {
        // Columns at the corners, so the open stilt floor reads as one.
        const b = tw.box;
        for (const [cx, cy] of [
          [b.x, b.y],
          [b.x + b.w - 0.6, b.y],
          [b.x, b.y + b.h - 0.6],
          [b.x + b.w - 0.6, b.y + b.h - 0.6],
        ])
          blocks.push({ key: `${tw.id}-col${cx}-${cy}`, r: { x: cx, y: cy, w: 0.6, h: 0.6 }, z0: 0, z1: FH, colors: TOWER, start, grow: per });
      }
    }
    // Lift machine room on the roof.
    const crown = { x: tw.box.x + tw.box.w * 0.38, y: tw.box.y + tw.box.h * 0.3, w: tw.box.w * 0.24, h: tw.box.h * 0.4 };
    const start = work(tw.id, 0.3, mid(tw.box, levels * FH + 3), 'Roof and lift room');
    blocks.push({ key: `${tw.id}-crown`, r: crown, z0: levels * FH, z1: levels * FH + 3, colors: TOWER, start, grow: 0.3, stroke: '#cdbf9f' });
  });

  const end = Math.max(...tasks.map((t) => t.end), 0) + 0.6;
  return { flats, blocks, balconies, tasks, trees, end, maxH: most * FH + 3 };
}

export default function Site3D({
  layout: l,
  turn = 0,
  animate = false,
  runKey,
  onDone,
  onTower,
  onShops,
  units,
  ref,
}: {
  layout: ProjectLayout;
  turn?: number;
  animate?: boolean;
  runKey?: unknown;
  onDone?: () => void;
  onTower?: (id: string) => void;
  onShops?: () => void;
  units?: Map<string, UnitPlan>; // flat plans, for the balconies
  ref?: Ref<SVGSVGElement>;
}) {
  const { W, D } = l.land;
  const front = turnSide(l.roads[0]?.side ?? 'N', turn);
  // Kept between frames of the build animation, so finished pieces are not drawn again.
  const view = useMemo(() => makeView(W, D, front, 0.55, 0.95), [W, D, front]);
  const { flats, tasks, end, maxH, items } = useMemo(() => {
    const { blocks, balconies, trees, ...rest } = build(l, view, units, onTower, onShops);
    // Buildings, cars and trees in one back-to-front order, so a tree behind a tower stays behind it.
    const items = [
      ...blocks.map((b) => ({ d: depthOf(view, b.r), z: b.z0, b })),
      ...balconies.map(({ d, b }) => ({ d, z: b.z0, b })),
      ...trees.map((tr, i) => ({ d: depthOf(view, { x: tr.x - 1, y: tr.y - 1, w: 2, h: 2 }), z: 0, tr, i })),
    ].sort((a, b) => a.d - b.d || a.z - b.z);
    return { ...rest, items };
  }, [l, view, units, onTower, onShops]);
  const t = useClock(animate, runKey, end, onDone);
  const roads = l.roads.map((r) => {
    const w = Math.min(r.width, 14);
    const pad = 10;
    const band = r.side === 'N' ? { x: -pad, y: -w - 1, w: W + 2 * pad, h: w } : r.side === 'S' ? { x: -pad, y: D + 1, w: W + 2 * pad, h: w } : r.side === 'W' ? { x: -w - 1, y: -pad, w, h: D + 2 * pad } : { x: W + 1, y: -pad, w, h: D + 2 * pad };
    return { ...r, band };
  });
  const vb = fit(view, roads.map((r) => r.band), maxH * 0.95 + 6, 0.04);
  const fs = r2(Math.max(W, D) / 55);
  const acrossPicture = (side: string) => (side === 'N' || side === 'S') === (front === 'N' || front === 'S');

  // Where each agent is right now.
  const cursors = t === Infinity
    ? []
    : Object.values(
        tasks.reduce<Record<string, Task>>((acc, k) => {
          // Each crew's latest task that has started and finished at most a moment ago.
          if (k.start <= t && t < k.end + 0.4 && (!acc[k.crew] || k.start > acc[k.crew].start)) acc[k.crew] = k;
          return acc;
        }, {}),
      );

  return (
    <svg ref={ref} viewBox={vb.join(' ')} className="h-full w-full" role="img" aria-label={`3D view: ${l.towers.length} towers, ${floorsLabel(l.floors, l.stilt)}`} style={{ fontFamily: 'var(--font-sans)' }}>
      {/* Land, setback line and roads */}
      <polygon points={view.flat({ x: 0, y: 0, w: W, h: D })} fill="#ece5d8" stroke="#bcae93" strokeWidth={0.3} />
      <polygon points={view.flat(l.buildable)} fill="none" stroke="#c9bb9e" strokeWidth={0.2} strokeDasharray="1.5 1" />
      {roads.map((r, i) => {
        const [x, y] = view.at(r.band.x + r.band.w / 2, r.band.y + r.band.h / 2);
        return (
          <g key={`road${i}`}>
            <polygon points={view.flat(r.band)} fill="#cdc6b9" />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fill="#8a8170" transform={`rotate(${acrossPicture(r.side) ? view.angle : -view.angle} ${x} ${y})`} letterSpacing="0.3em">
              {r.width} M ROAD
            </text>
          </g>
        );
      })}

      {/* Ground works */}
      {flats.map((f) => {
        const k = ease((t - f.start) / 0.35);
        if (k <= 0) return null;
        return <polygon key={f.key} points={view.flat(f.r)} fill={f.fill} stroke={f.stroke} strokeWidth={f.stroke ? 0.2 : 0} strokeDasharray={f.dash} opacity={k} />;
      })}
      {l.basement && t > (flats.find((f) => f.key === 'bsmt')?.start ?? 0) + 0.3 && (() => {
        const [x, y] = view.at(l.basement.box.x + l.basement.box.w / 2, l.basement.box.y + l.basement.box.h, 0);
        return (
          <text x={x} y={y + fs * 1.4} textAnchor="middle" fontSize={fs * 0.7} fill="#7c4dbd" letterSpacing="0.15em">
            BASEMENT · {l.basement.levels} LEVEL{l.basement.levels > 1 ? 'S' : ''} BELOW
          </text>
        );
      })()}

      {/* Buildings, cars and trees, back to front */}
      {items.map((it) =>
        'b' in it ? <BlockShape key={it.b.key} view={view} b={it.b} t={t} /> : <Tree key={`t${it.i}`} view={view} x={it.tr.x} y={it.tr.y} r={1.9} h={6} grow={ease((t - it.tr.start) / 0.5)} />,
      )}

      {/* Tower names, once built */}
      {l.towers.map((tw) => {
        const top = (tw.floors + (l.stilt ? 1 : 0)) * FH + 3;
        const last = Math.max(...tasks.filter((k) => k.crew === tw.id).map((k) => k.end));
        if (t < last) return null;
        const [x, y] = view.at(tw.box.x + tw.box.w / 2, tw.box.y + tw.box.h / 2, top);
        return (
          <text key={`n${tw.id}`} x={x} y={y - fs * 0.8} textAnchor="middle" fontSize={fs * 0.85} fontWeight={600} fill="#3a3226" stroke="#faf7f1" strokeWidth={fs * 0.25} paintOrder="stroke" letterSpacing="0.08em" style={{ pointerEvents: 'none' }}>
            {tw.label.toUpperCase()} · {floorsLabel(tw.floors, l.stilt).toUpperCase()}
            {tw.suites ? ' · SUITES' : ''}
          </text>
        );
      })}

      {/* The agents at work */}
      {cursors.map((k) => {
        const style = CREW_STYLE[k.crew] ?? { name: `${l.towers.find((tw) => tw.id === k.crew)?.label ?? 'Tower'} agent`, color: TOWER_CREW };
        const [x, y] = view.at(k.at[0], k.at[1], k.at[2]);
        const label = `${style.name} · ${k.text}`;
        const w = label.length * fs * 0.5 + fs * 1.2;
        const fade = t > k.end ? 1 - (t - k.end) / 0.4 : 1;
        return (
          <g key={`c${k.crew}`} opacity={fade} style={{ pointerEvents: 'none' }}>
            <path d={`M${x} ${y} l${fs * 0.9} ${fs * 2.2} l${fs * 0.5} ${-fs * 0.8} l${fs * 0.9} ${-fs * 0.2} z`} fill={style.color} stroke="#fff" strokeWidth={fs * 0.12} />
            <rect x={x + fs * 1.5} y={y + fs * 1.4} width={w} height={fs * 1.5} rx={fs * 0.75} fill={style.color} />
            <text x={x + fs * 2.1} y={y + fs * 2.15} dominantBaseline="middle" fontSize={fs * 0.8} fontWeight={600} fill="#fff">
              {label}
            </text>
          </g>
        );
      })}
      <text x={vb[0] + vb[2] - fs} y={vb[1] + vb[3] - fs} textAnchor="end" fontSize={fs * 0.75} fill="#9a8f7c" style={{ pointerEvents: 'none' }}>
        Viewed from the {({ N: 'north', E: 'east', S: 'south', W: 'west' } as const)[front]}
        {front === (l.roads[0]?.side ?? 'N') ? ' (main road)' : ''}
      </text>
    </svg>
  );
}
