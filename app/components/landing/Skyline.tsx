'use client';

import { useEffect, useRef, useState } from 'react';
import type { Box, ProjectLayout } from '@/lib/project/types';

/**
 * A real INDUS project in 3D: the land, fire road, park, shopping block and towers,
 * drawn in isometric view. The towers rise floor by floor when the scene comes into view.
 */

const COS = Math.cos(Math.PI / 6);
const FLOOR_H = 3; // m, typical floor to floor
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

interface Prism {
  key: string;
  box: Box;
  h: number; // final height, m
  floors: number;
  delay: number; // s
  kind: 'tower' | 'shops' | 'club';
  label?: string;
}

export default function Skyline({ layout: l, className = '' }: { layout: ProjectLayout; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [t, setT] = useState(0); // seconds since the scene came into view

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
      if (s < 6) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !start) {
          raf = requestAnimationFrame(tick);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const { W, D } = l.land;
  // Road side nearest the viewer: flip so plan y = 0 (the road) comes to the front.
  const P = (x: number, y: number, z = 0): [number, number] => {
    const v = D - y;
    // Rounded so the server and the browser print identical numbers (no hydration mismatch).
    const r = (n: number) => Math.round(n * 100) / 100;
    return [r((x - v) * COS), r((x + v) * 0.5 - z)];
  };
  const pts = (list: [number, number][]) => list.map(([a, b]) => `${a.toFixed(2)},${b.toFixed(2)}`).join(' ');
  const flat = (b: Box) => pts([P(b.x, b.y), P(b.x + b.w, b.y), P(b.x + b.w, b.y + b.h), P(b.x, b.y + b.h)]);

  const prisms: Prism[] = [
    ...l.towers.map((tw, i) => ({ key: tw.id, box: tw.box, h: tw.height, floors: tw.floors + (l.stilt ? 1 : 0), delay: 0.4 + i * 0.35, kind: 'tower' as const, label: tw.label })),
    ...(l.shops ? [{ key: 'shops', box: l.shops.box, h: l.shops.floors * 4.5, floors: l.shops.floors, delay: 0.1, kind: 'shops' as const }] : []),
    ...(l.clubhouse ? [{ key: 'club', box: l.clubhouse, h: 7, floors: 2, delay: 0.2, kind: 'club' as const }] : []),
  ];
  // Painter's order: far (small x + plan-depth-from-viewer) first.
  prisms.sort((a, b) => a.box.x + a.box.w / 2 + (D - a.box.y - a.box.h / 2) - (b.box.x + b.box.w / 2 + (D - b.box.y - b.box.h / 2)));

  // Fit the view: land corners at ground, plus the tallest tower above the far corner.
  const maxH = Math.max(...prisms.map((p) => p.h), 10);
  const corners = [P(0, 0), P(W, 0), P(W, D), P(0, D)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const pad = Math.max(W, D) * 0.06;
  const vb = [Math.min(...xs) - pad, Math.min(...ys) - maxH - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + maxH + 2 * pad];

  const trees = l.park.flatMap((b, k) => {
    const n = Math.max(2, Math.floor((b.w * b.h) / 140));
    return Array.from({ length: Math.min(n, 40) }, (_, i) => {
      // Scattered, but the same on every render.
      const rnd = (n: number) => {
        const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
        return v - Math.floor(v);
      };
      const fx = rnd(i * 2 + 1) * 0.84 + 0.08;
      const fy = rnd(i * 2 + 2) * 0.84 + 0.08;
      return { x: Math.round((b.x + fx * b.w) * 10) / 10, y: Math.round((b.y + fy * b.h) * 10) / 10, r: 1.6 + ((i * 7) % 5) * 0.25 };
    });
  });

  return (
    <svg ref={ref} viewBox={vb.join(' ')} className={className} role="img" aria-label={`3D view: ${l.towers.length} towers of ${l.floors} floors`}>
      <defs>
        <linearGradient id="sky-face-l" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2620" />
          <stop offset="1" stopColor="#1a1814" />
        </linearGradient>
        <linearGradient id="sky-face-r" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a342a" />
          <stop offset="1" stopColor="#24201a" />
        </linearGradient>
        <radialGradient id="sky-glow" cx="0.5" cy="0.6" r="0.6">
          <stop offset="0" stopColor="#d4b06a" stopOpacity="0.18" />
          <stop offset="1" stopColor="#d4b06a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill="url(#sky-glow)" />

      {/* Ground */}
      <polygon points={pts(corners)} fill="#16140f" stroke="#d4b06a" strokeOpacity={0.55} strokeWidth={0.35} />
      {l.fireRoad.map((b, i) => (
        <polygon key={`f${i}`} points={flat(b)} fill="#211e18" />
      ))}
      {l.surfaceParking.map((p, i) => (
        <polygon key={`p${i}`} points={flat(p.box)} fill="#1d1a15" stroke="#3a342a" strokeWidth={0.15} />
      ))}
      {l.shops && (
        <polygon points={flat(l.shops.parking.box)} fill="#1d1a15" stroke="#3a342a" strokeWidth={0.15} />
      )}
      {l.park.map((b, i) => (
        <polygon key={`g${i}`} points={flat(b)} fill="#1c261b" />
      ))}
      {l.pool && <polygon points={flat(l.pool)} fill="#1f3a44" stroke="#5fa3b5" strokeOpacity={0.5} strokeWidth={0.2} />}
      {trees.map((tr, i) => {
        const [cx, cy] = P(tr.x, tr.y);
        const grow = ease((t - 0.2 - (i % 12) * 0.05) / 0.6);
        return <circle key={`t${i}`} cx={cx} cy={cy - tr.r * 0.8 * grow} r={tr.r * grow} fill="#2f4a2c" stroke="#4f7a4a" strokeWidth={0.15} />;
      })}

      {/* Buildings */}
      {prisms.map((p) => {
        const k = ease((t - p.delay) / 1.6);
        const h = p.h * k;
        const { x, y, w, h: d } = p.box;
        // Visible faces from this camera: the near (road-side) face y + d... flipped, so y = plan y (front) and x + w (right).
        const A: [number, number] = [x, y + d]; // far-left in view
        const B: [number, number] = [x + w, y + d];
        const C: [number, number] = [x + w, y];
        const Dd: [number, number] = [x, y];
        const front = pts([P(...Dd), P(...C), P(...C, h), P(...Dd, h)]);
        const right = pts([P(...C), P(...B), P(...B, h), P(...C, h)]);
        const top = pts([P(...A, h), P(...B, h), P(...C, h), P(...Dd, h)]);
        const fh = p.kind === 'shops' ? 4.5 : p.kind === 'club' ? 3.5 : FLOOR_H;
        const lines = Math.floor(h / fh);
        const lit = p.kind === 'tower';
        return (
          <g key={p.key}>
            <polygon points={front} fill="url(#sky-face-l)" stroke="#d4b06a" strokeOpacity={0.7} strokeWidth={0.25} />
            <polygon points={right} fill="url(#sky-face-r)" stroke="#d4b06a" strokeOpacity={0.7} strokeWidth={0.25} />
            {/* Floor lines, with a few lit windows */}
            {Array.from({ length: lines }, (_, f) => {
              const z = (f + 1) * fh;
              const [x1, y1] = P(...Dd, z);
              const [x2, y2] = P(...C, z);
              const [x3, y3] = P(...B, z);
              return (
                <g key={f}>
                  <polyline points={`${x1},${y1} ${x2},${y2} ${x3},${y3}`} fill="none" stroke="#d4b06a" strokeOpacity={0.22} strokeWidth={0.12} />
                  {lit &&
                    [0.15, 0.4, 0.62, 0.85].map((u, j) => {
                      if ((f * 7 + j * 3 + p.key.charCodeAt(p.key.length - 1)) % 5 !== 0) return null;
                      const [wx, wy] = P(Dd[0] + (C[0] - Dd[0]) * u, Dd[1], z - fh * 0.7);
                      return <rect key={j} x={wx - 0.9} y={wy - 0.9} width={1.8} height={1.3} fill="#f1dca8" opacity={0.75} />;
                    })}
                </g>
              );
            })}
            <polygon points={top} fill="#4a4235" stroke="#f1dca8" strokeOpacity={0.9} strokeWidth={0.3} />
            {p.label && k > 0.95 && (
              <text x={P(x + w / 2, y + d / 2, h)[0]} y={P(x + w / 2, y + d / 2, h)[1] - 3} textAnchor="middle" fontSize={Math.max(W, D) / 75} fill="#f1dca8" style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.08em' }}>
                {p.label.toUpperCase()} · {p.floors} FLOORS
              </text>
            )}
          </g>
        );
      })}

      {/* Main road along the front */}
      {(() => {
        const r = l.roads[0]?.width ?? 12;
        const road = pts([P(-pad * 0.6, -r), P(W + pad * 0.6, -r), P(W + pad * 0.6, 0), P(-pad * 0.6, 0)]);
        const [lx, ly] = P(W * 0.5, -r * 0.5);
        return (
          <g>
            <polygon points={road} fill="#0f0e0b" stroke="#3a342a" strokeWidth={0.2} />
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(W, D) / 55} fill="#8a8170" transform={`rotate(-30 ${lx} ${ly})`} style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.3em' }}>
              {r} M ROAD
            </text>
          </g>
        );
      })()}
    </svg>
  );
}
