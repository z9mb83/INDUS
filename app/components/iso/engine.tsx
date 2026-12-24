import { memo, useEffect, useState } from 'react';

/**
 * A small 3D drawing engine for INDUS: plan coordinates (x east, y south) in, an angled
 * "architect's model" view out, as plain SVG. Used for homes, towers, floors and flats.
 *
 * The camera stands on one side of the plan (the "front", usually the road) and looks across it;
 * turning the view moves the camera round to the next side. Everything is drawn back to front.
 */

export type Side = 'N' | 'E' | 'S' | 'W';
const SIDES: Side[] = ['N', 'E', 'S', 'W'];

/** The side the camera stands on after `turn` quarter turns clockwise from `front`. */
export const turnSide = (front: Side, turn: number): Side => SIDES[(SIDES.indexOf(front) + ((turn % 4) + 4)) % 4];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A box standing on the plan: footprint in plan coordinates, from z0 up to z1. */
export interface Block {
  key: string;
  r: Rect;
  z0: number;
  z1: number;
  colors: readonly [string, string, string]; // the two visible sides, then the top
  start?: number; // s: when it starts to appear (rises from z0)
  grow?: number; // s: how long it takes to reach z1
  opacity?: number;
  /** A horizontal band on the visible sides (windows, a shop front), as heights above z0. */
  band?: { from: number; to: number; color: string; inset?: number };
  stroke?: string;
  onClick?: () => void;
  title?: string;
}

export const r2 = (n: number) => Math.round(n * 100) / 100; // same numbers on the server and in the browser
export const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

const COS = Math.cos(Math.PI / 6);

export interface View {
  W: number; // plan extents
  D: number;
  along: number; // plan extent across the camera's view
  back: number; // plan extent away from the camera
  /** Plan point to camera-aligned ground coordinates: u to the right, w away from the camera. */
  local(x: number, y: number): [number, number];
  /** Camera-aligned point (with height) to screen. */
  P(u: number, w: number, z?: number): [number, number];
  /** Plan point (with height) straight to screen. */
  at(x: number, y: number, z?: number): [number, number];
  /** Plan rectangle on the ground, as SVG polygon points. */
  flat(r: Rect, z?: number): string;
  /** Screen angle (degrees) of a line running across the view, for text laid along the front. */
  angle: number;
  /** Plan rectangle in camera coordinates. */
  span(r: Rect): { u0: number; u1: number; w0: number; w1: number };
}

/**
 * W by D plan (x 0..W, y 0..D) seen from `front`. `steep` above 0.5 looks more from above,
 * which lets you see into rooms over cut-away walls.
 */
export function makeView(W: number, D: number, front: Side, steep = 0.62, zk = 0.92): View {
  const ns = front === 'N' || front === 'S';
  const along = ns ? W : D;
  const back = ns ? D : W;
  const local = (x: number, y: number): [number, number] => {
    switch (front) {
      case 'N': // standing north, looking south: your right is west
        return [W - x, y];
      case 'S':
        return [x, D - y];
      case 'E': // looking west: your right is north
        return [D - y, W - x];
      default:
        return [y, x];
    }
  };
  const P = (u: number, w: number, z = 0): [number, number] => {
    const v = back - w;
    return [r2((u - v) * COS), r2((u + v) * steep - z * zk)];
  };
  const at = (x: number, y: number, z = 0) => {
    const [u, w] = local(x, y);
    return P(u, w, z);
  };
  const span = (r: Rect) => {
    const [a, b] = local(r.x, r.y);
    const [c, d] = local(r.x + r.w, r.y + r.h);
    return { u0: Math.min(a, c), u1: Math.max(a, c), w0: Math.min(b, d), w1: Math.max(b, d) };
  };
  const flat = (r: Rect, z = 0) => {
    const s = span(r);
    return pts([P(s.u0, s.w0, z), P(s.u1, s.w0, z), P(s.u1, s.w1, z), P(s.u0, s.w1, z)]);
  };
  return { W, D, along, back, local, P, at, flat, span, angle: r2((Math.atan2(steep, COS) * 180) / Math.PI) };
}

export const pts = (list: [number, number][]) => list.map(([a, b]) => `${a},${b}`).join(' ');

/** A viewBox around the plan (plus anything outside it, such as roads), with headroom for the tallest thing. */
export function fit(view: View, extra: Rect[], height: number, padFrac = 0.05): number[] {
  const corners: [number, number][] = [];
  const add = (r: Rect) => {
    const s = view.span(r);
    corners.push(view.P(s.u0, s.w0), view.P(s.u1, s.w0), view.P(s.u1, s.w1), view.P(s.u0, s.w1));
  };
  add({ x: 0, y: 0, w: view.W, h: view.D });
  extra.forEach(add);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const pad = Math.max(view.along, view.back) * padFrac;
  return [Math.min(...xs) - pad, Math.min(...ys) - height - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + height + 2 * pad].map(r2);
}

/** Draw order: far from the camera first; pieces stacked on one spot bottom first. */
export function depthOf(view: View, r: Rect): number {
  const s = view.span(r);
  return Math.round((s.u0 + s.u1 - s.w0 - s.w1) * 20);
}

export function sortBlocks(view: View, blocks: Block[]): Block[] {
  return [...blocks].sort((a, b) => depthOf(view, a.r) - depthOf(view, b.r) || a.z0 - b.z0);
}

/** Where a block is in its life: not there yet, growing, or finished. */
const stage = (b: Block, t: number) => (t < (b.start ?? 0) ? -1 : t >= (b.start ?? 0) + (b.grow ?? 0) ? 1 : t);

/** One block as SVG, grown to where it is at time t (seconds; Infinity = finished). Only drawn again while it grows. */
export const BlockShape = memo(BlockShapeNow, (p, n) => p.view === n.view && p.b === n.b && stage(p.b, p.t) === stage(n.b, n.t));

function BlockShapeNow({ view, b, t }: { view: View; b: Block; t: number }) {
  const k = b.grow ? ease((t - (b.start ?? 0)) / b.grow) : t >= (b.start ?? 0) ? 1 : 0;
  if (k <= 0) return null;
  const s = view.span(b.r);
  const z1 = b.z0 + (b.z1 - b.z0) * k;
  const { P } = view;
  const front = pts([P(s.u0, s.w0, b.z0), P(s.u1, s.w0, b.z0), P(s.u1, s.w0, z1), P(s.u0, s.w0, z1)]);
  const side = pts([P(s.u1, s.w0, b.z0), P(s.u1, s.w1, b.z0), P(s.u1, s.w1, z1), P(s.u1, s.w0, z1)]);
  const top = pts([P(s.u0, s.w0, z1), P(s.u1, s.w0, z1), P(s.u1, s.w1, z1), P(s.u0, s.w1, z1)]);
  const sw = b.stroke ? Math.max(0.04, Math.min(0.25, (b.z1 - b.z0) / 60)) : 0;
  let band: React.ReactNode = null;
  if (b.band && z1 > b.z0 + b.band.from) {
    const lo = b.z0 + b.band.from;
    const hi = Math.min(z1, b.z0 + b.band.to);
    const i = b.band.inset ?? Math.min(0.6, (s.u1 - s.u0) * 0.06);
    const j = b.band.inset ?? Math.min(0.6, (s.w1 - s.w0) * 0.06);
    band = (
      <>
        <polygon points={pts([P(s.u0 + i, s.w0, lo), P(s.u1 - i, s.w0, lo), P(s.u1 - i, s.w0, hi), P(s.u0 + i, s.w0, hi)])} fill={b.band.color} />
        <polygon points={pts([P(s.u1, s.w0 + j, lo), P(s.u1, s.w1 - j, lo), P(s.u1, s.w1 - j, hi), P(s.u1, s.w0 + j, hi)])} fill={b.band.color} opacity={0.82} />
      </>
    );
  }
  return (
    <g opacity={b.opacity} onClick={b.onClick} style={b.onClick ? { cursor: 'pointer' } : undefined}>
      {b.title && <title>{b.title}</title>}
      <polygon points={front} fill={b.colors[0]} stroke={b.stroke} strokeWidth={sw} strokeLinejoin="round" />
      <polygon points={side} fill={b.colors[1]} stroke={b.stroke} strokeWidth={sw} strokeLinejoin="round" />
      {band}
      <polygon points={top} fill={b.colors[2]} stroke={b.stroke} strokeWidth={sw} strokeLinejoin="round" />
    </g>
  );
}

/** Scattered tree positions inside a rectangle, the same on every render. */
export function scatter(r: Rect, perArea: number, seed: number, max = 40): { x: number; y: number }[] {
  const n = Math.min(max, Math.max(1, Math.floor((r.w * r.h) / perArea)));
  const rnd = (i: number) => {
    const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  return Array.from({ length: n }, (_, i) => ({
    x: Math.round((r.x + (rnd(i * 2 + 1) * 0.84 + 0.08) * r.w) * 10) / 10,
    y: Math.round((r.y + (rnd(i * 2 + 2) * 0.84 + 0.08) * r.h) * 10) / 10,
  }));
}

/** A round tree (or a shrub, when low) standing at a plan point. */
export function Tree({ view, x, y, r, h, grow = 1, dark = '#5f8350', light = '#9cb985' }: { view: View; x: number; y: number; r: number; h: number; grow?: number; dark?: string; light?: string }) {
  if (grow <= 0) return null;
  const [bx, by] = view.at(x, y);
  const [cx, cy] = view.at(x, y, h * grow);
  const rr = r * grow;
  return (
    <g>
      <ellipse cx={bx} cy={by} rx={r2(r * 0.9)} ry={r2(r * 0.5)} fill="#5a4a30" opacity={0.16} />
      {h > r * 1.5 && <line x1={bx} y1={by} x2={cx} y2={cy} stroke="#7a5a3c" strokeWidth={r2(r * 0.16)} />}
      <circle cx={cx} cy={cy} r={r2(rr)} fill={dark} />
      <circle cx={r2(cx - rr * 0.3)} cy={r2(cy - rr * 0.3)} r={r2(rr * 0.48)} fill={light} opacity={0.65} />
    </g>
  );
}

/** Runs a clock from 0 when `run` turns on (or the key changes); Infinity when not running. */
export function useClock(run: boolean, key: unknown, until: number, onDone?: () => void): number {
  const [t, setT] = useState(run ? 0 : Infinity);
  useEffect(() => {
    if (!run) {
      setT(Infinity);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setT(Infinity);
      onDone?.();
      return;
    }
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const s = (now - start) / 1000;
      if (s >= until) {
        setT(Infinity);
        onDone?.();
        return;
      }
      setT(s);
      raf = requestAnimationFrame(tick);
    };
    setT(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, key, until]);
  return t;
}
