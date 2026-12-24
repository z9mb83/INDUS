import type { Rect } from '../schema';

/**
 * A camera that can stand anywhere round the plan, for the venue's 3D view. Plan coordinates are
 * feet, x east and y south. At `turn` 0, 90, 180 and 270 the drawing is the same as the iso engine's
 * four views (app/components/iso/engine.tsx) from the north, east, south and west.
 *
 * Draw order: two boxes that do not overlap have a gap between them along x, y or height, and the
 * one beyond the gap can never hide the other. Which one is "beyond" only changes when the camera
 * crosses an axis, so one order per quadrant is right for every angle inside it.
 */

export interface Box {
  r: Rect;
  z0: number;
  z1: number;
}

const COS = Math.cos(Math.PI / 6);
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Orbit {
  /** Plan point (with height) to screen. */
  at(x: number, y: number, z?: number): [number, number];
  /** A plan rectangle at one height, as SVG polygon points. */
  flat(r: Rect, z?: number): string;
  /** Which way is toward the camera along x and y: 1 = the high side is nearer. */
  near: { x: 1 | -1; y: 1 | -1 };
  /** 0–3: the draw order is the same for every angle with the same quadrant. */
  quadrant: number;
  /** How far each visible side is turned to the right, 0–1 (0.5 = facing the camera). */
  facing: { x: number; y: number };
  /** Screen angle in degrees, readable way up, of a line along x. */
  textAngle: number;
}

export function makeOrbit(W: number, D: number, turn: number, steep = 0.7, zk = 0.92): Orbit {
  const a = ((225 - turn) * Math.PI) / 180;
  const c = Math.cos(a) * Math.SQRT2;
  const s = Math.sin(a) * Math.SQRT2;
  const at = (x: number, y: number, z = 0): [number, number] => {
    const dx = x - W / 2;
    const dy = y - D / 2;
    return [r2((dx * c - dy * s) * COS), r2((dx * s + dy * c) * steep - z * zk)];
  };
  const near = { x: s >= 0 ? 1 : -1, y: c >= 0 ? 1 : -1 } as const;
  // Screen-right part of each visible side's outward direction, from -1 to 1.
  const right = (n: number) => Math.min(1, Math.max(0, n / Math.SQRT2 / 2 + 0.5));
  let textAngle = (Math.atan2(s * steep, c * COS) * 180) / Math.PI;
  if (textAngle > 90) textAngle -= 180;
  if (textAngle < -90) textAngle += 180;
  return {
    at,
    flat: (r, z = 0) => points([at(r.x, r.y, z), at(r.x + r.w, r.y, z), at(r.x + r.w, r.y + r.h, z), at(r.x, r.y + r.h, z)]),
    near,
    quadrant: (near.x > 0 ? 1 : 0) + (near.y > 0 ? 2 : 0),
    facing: { x: right(near.x * c), y: right(-near.y * s) },
    textAngle: r2(textAngle),
  };
}

export const points = (list: [number, number][]) => list.map(([x, y]) => `${x},${y}`).join(' ');

const EPS = 1e-6;
/** How much the line of sight climbs for each foot toward the camera (from the default steep and zk). */
const RISE = (0.7 * Math.SQRT2) / 0.92;
/** Hiding less than this height (ft) cannot be seen; ignoring it keeps neighbours from forming a loop with no right order. */
const UNSEEN = 0.2;

/** True when `a` can never hide any part of `b`: it is wholly farther away, or too low for the distance between them. */
export function cannotHide(a: Box, b: Box, near: Orbit['near']): boolean {
  const behind = (a0: number, a1: number, b0: number, b1: number, n: 1 | -1) => (n > 0 ? a1 <= b0 + EPS : a0 >= b1 - EPS);
  return behind(a.r.x, a.r.x + a.r.w, b.r.x, b.r.x + b.r.w, near.x) || behind(a.r.y, a.r.y + a.r.h, b.r.y, b.r.y + b.r.h, near.y) || a.z1 <= b.z0 + apart(a.r, b.r) * RISE + UNSEEN;
}

/** The gap between two rectangles on the ground, in feet. */
const apart = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));

/** Boxes in the order to draw them, farthest first. */
export function drawOrder<T extends Box>(boxes: T[], near: Orbit['near']): T[] {
  const depth = (b: Box) => (b.r.x + b.r.w / 2) * near.x + (b.r.y + b.r.h / 2) * near.y;
  // Boxes that do overlap (a chair pushed under a table) fall back to this order.
  const list = [...boxes].sort((a, b) => depth(a) - depth(b) || a.z0 - b.z0);
  const state = new Uint8Array(list.length);
  const out: T[] = [];
  const visit = (i: number) => {
    state[i] = 1;
    for (let j = 0; j < list.length; j++) if (!state[j] && cannotHide(list[j], list[i], near) && !cannotHide(list[i], list[j], near)) visit(j);
    out.push(list[i]);
  };
  for (let i = 0; i < list.length; i++) if (!state[i]) visit(i);
  return out;
}

/** A viewBox that holds the plan (and things round it) at every angle, so the drawing keeps its size as it turns. */
export function orbitBox(W: number, D: number, extra: Rect[], height: number, padFrac = 0.04, steep = 0.7, zk = 0.92): [number, number, number, number] {
  let x = 0;
  let up = 0;
  let down = 0;
  const corners = [{ x: 0, y: 0, w: W, h: D }, ...extra].flatMap((r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]);
  for (let turn = 0; turn < 360; turn += 5) {
    const o = makeOrbit(W, D, turn, steep, zk);
    for (const [cx, cy] of corners) {
      const [px, py] = o.at(cx, cy);
      x = Math.max(x, Math.abs(px));
      up = Math.max(up, -py);
      down = Math.max(down, py);
    }
  }
  const pad = Math.max(W, D) * padFrac;
  return [r2(-x - pad), r2(-up - height * zk - pad), r2(2 * (x + pad)), r2(up + down + height * zk + 2 * pad)];
}

/** The next quarter view to the left (-1) or right (1) of an angle. */
export function nextQuarter(turn: number, dir: 1 | -1): number {
  const q = turn / 90;
  return (dir > 0 ? Math.floor(q + 0.02) + 1 : Math.ceil(q - 0.02) - 1) * 90;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour part way from one hex colour to another. */
export function mix(a: string, b: string, t: number): string {
  if (a === b || t <= 0) return a;
  if (t >= 1) return b;
  const [p, q] = [channels(a), channels(b)];
  return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
