import type { Direction, Rect } from '../schema';

export const EPS = 0.01;

export function area(r: Rect): number {
  return r.w * r.h;
}

export function aspect(r: Rect): number {
  const a = Math.max(r.w, r.h);
  const b = Math.max(Math.min(r.w, r.h), 0.001);
  return a / b;
}

export function center(r: Rect): [number, number] {
  return [r.x + r.w / 2, r.y + r.h / 2];
}

/** Which of the 9 cells (3x3 grid) of `frame` the point falls in. */
export function directionOf(px: number, py: number, frame: Rect): Direction {
  const fx = (px - frame.x) / frame.w;
  const fy = (py - frame.y) / frame.h;
  const col = fx < 1 / 3 ? 'W' : fx > 2 / 3 ? 'E' : '';
  const row = fy < 1 / 3 ? 'N' : fy > 2 / 3 ? 'S' : '';
  const d = `${row}${col}`;
  return (d || 'C') as Direction;
}

export interface Wall {
  orientation: 'h' | 'v'; // h: wall runs east-west
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  length: number;
}

/** Shared wall segment between two non-overlapping rectangles, if they touch. */
export function sharedWall(a: Rect, b: Rect): Wall | null {
  // vertical wall: a's east edge on b's west edge, or vice versa
  for (const [l, r] of [
    [a, b],
    [b, a],
  ] as const) {
    if (Math.abs(l.x + l.w - r.x) < EPS) {
      const y0 = Math.max(l.y, r.y);
      const y1 = Math.min(l.y + l.h, r.y + r.h);
      if (y1 - y0 > EPS) return { orientation: 'v', x0: r.x, x1: r.x, y0, y1, length: y1 - y0 };
    }
  }
  for (const [t, btm] of [
    [a, b],
    [b, a],
  ] as const) {
    if (Math.abs(t.y + t.h - btm.y) < EPS) {
      const x0 = Math.max(t.x, btm.x);
      const x1 = Math.min(t.x + t.w, btm.x + btm.w);
      if (x1 - x0 > EPS) return { orientation: 'h', x0, x1, y0: btm.y, y1: btm.y, length: x1 - x0 };
    }
  }
  return null;
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
}

export function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.y + inner.h <= outer.y + outer.h + EPS
  );
}

/** Split `outer` minus `hole` into up to 4 rectangles (guillotine cut). Tiny slivers are dropped. */
export function subtract(outer: Rect, hole: Rect, minSide = 0.5): Rect[] {
  const out: Rect[] = [];
  const top = hole.y - outer.y;
  const bottom = outer.y + outer.h - (hole.y + hole.h);
  const left = hole.x - outer.x;
  const right = outer.x + outer.w - (hole.x + hole.w);
  if (top > EPS) out.push({ x: outer.x, y: outer.y, w: outer.w, h: top });
  if (bottom > EPS) out.push({ x: outer.x, y: hole.y + hole.h, w: outer.w, h: bottom });
  if (left > EPS) out.push({ x: outer.x, y: hole.y, w: left, h: hole.h });
  if (right > EPS) out.push({ x: hole.x + hole.w, y: hole.y, w: right, h: hole.h });
  return out.filter((r) => Math.min(r.w, r.h) >= minSide);
}

export function round(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Small deterministic PRNG so variants are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Plot size in world axes (x east, y south). `plot.width` is the frontage along the road and
 * `plot.depth` runs away from it, so an east or west road turns the plot sideways.
 */
export function plotSize(plot: { width: number; depth: number; roadSide: 'N' | 'E' | 'S' | 'W' }): { W: number; D: number } {
  return plot.roadSide === 'N' || plot.roadSide === 'S' ? { W: plot.width, D: plot.depth } : { W: plot.depth, D: plot.width };
}
