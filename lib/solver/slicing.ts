import type { Rect } from '../schema';
import { area } from './geometry';

export interface SliceItem {
  id: string;
  area: number; // target area (relative; scaled to fill the rect)
  px: number; // desired position, -1 (west) .. 1 (east)
  py: number; // desired position, -1 (north) .. 1 (south)
  minSide: number;
  maxAspect: number;
}

export type Strategy = 'best' | 'long' | 'cross';

function leafCost(r: Rect, item: SliceItem): number {
  const short = Math.min(r.w, r.h);
  const asp = Math.max(r.w, r.h) / Math.max(short, 0.001);
  let cost = Math.max(0, asp - item.maxAspect) * 1.2 + Math.max(0, asp - 1.4) * 0.15;
  if (short < item.minSide) cost += ((item.minSide - short) / item.minSide) * 4;
  return cost;
}

function groupCost(r: Rect, items: SliceItem[]): number {
  if (items.length === 1) return leafCost(r, items[0]);
  const short = Math.min(r.w, r.h);
  const asp = Math.max(r.w, r.h) / Math.max(short, 0.001);
  const minNeeded = Math.max(...items.map((i) => i.minSide));
  let cost = 0.25 * Math.max(0, Math.log(asp) - Math.log(items.length + 0.5));
  if (short < minNeeded) cost += ((minNeeded - short) / minNeeded) * 2;
  return cost;
}

function splitRect(r: Rect, axis: 'x' | 'y', t: number): [Rect, Rect] {
  if (axis === 'x') {
    const w1 = r.w * t;
    return [
      { x: r.x, y: r.y, w: w1, h: r.h },
      { x: r.x + w1, y: r.y, w: r.w - w1, h: r.h },
    ];
  }
  const h1 = r.h * t;
  return [
    { x: r.x, y: r.y, w: r.w, h: h1 },
    { x: r.x, y: r.y + h1, w: r.w, h: r.h - h1 },
  ];
}

interface Candidate {
  cost: number;
  axis: 'x' | 'y';
  sorted: SliceItem[];
  k: number;
  t: number;
}

function bestSplit(r: Rect, items: SliceItem[], axis: 'x' | 'y'): Candidate {
  const sorted = [...items].sort((a, b) => (axis === 'x' ? a.px - b.px : a.py - b.py));
  const total = sorted.reduce((s, i) => s + i.area, 0);
  let best: Candidate | null = null;
  let acc = 0;
  const len = axis === 'x' ? r.w : r.h;
  for (let k = 1; k < sorted.length; k++) {
    acc += sorted[k - 1].area;
    let t = acc / total;
    // Never cut a single room thinner than its minimum width: take area from the other side.
    const g1Min = k === 1 ? sorted[0].minSide : 0;
    const g2Min = k === sorted.length - 1 ? sorted[k].minSide : 0;
    if (g1Min && t * len < g1Min && len - g1Min >= g2Min) t = g1Min / len;
    if (g2Min && (1 - t) * len < g2Min && len - g2Min >= g1Min) t = 1 - g2Min / len;
    const [r1, r2] = splitRect(r, axis, t);
    const g1 = sorted.slice(0, k);
    const g2 = sorted.slice(k);
    const cost = groupCost(r1, g1) + groupCost(r2, g2) + Math.abs(t - 0.5) * 0.05;
    if (!best || cost < best.cost) best = { cost, axis, sorted, k, t };
  }
  return best!;
}

/**
 * Recursive guillotine slicing: rooms are ordered by their desired position
 * along the cut axis, so a room that wants the south-east ends up there, and
 * the rect is always covered exactly with no overlaps.
 */
export function slice(r: Rect, items: SliceItem[], strategy: Strategy, depth = 0): Map<string, Rect> {
  const out = new Map<string, Rect>();
  if (items.length === 0) return out;
  if (items.length === 1) {
    out.set(items[0].id, r);
    return out;
  }
  let cand: Candidate;
  if (strategy === 'best') {
    const cx = bestSplit(r, items, 'x');
    const cy = bestSplit(r, items, 'y');
    cand = cx.cost <= cy.cost ? cx : cy;
  } else if (strategy === 'long') {
    cand = bestSplit(r, items, r.w >= r.h ? 'x' : 'y');
  } else {
    const axis = r.w >= r.h * 1.6 ? 'x' : r.h >= r.w * 1.6 ? 'y' : depth % 2 === 0 ? 'y' : 'x';
    cand = bestSplit(r, items, axis);
  }
  const [r1, r2] = splitRect(r, cand.axis, cand.t);
  for (const [k, v] of slice(r1, cand.sorted.slice(0, cand.k), strategy, depth + 1)) out.set(k, v);
  for (const [k, v] of slice(r2, cand.sorted.slice(cand.k), strategy, depth + 1)) out.set(k, v);
  return out;
}

/**
 * Slice items into several disjoint rects (e.g. an upper floor around a fixed
 * staircase). Items go to the rect closest to their desired position while
 * keeping each rect's share of area roughly proportional to its size.
 */
export function sliceMulti(
  rects: Rect[],
  items: SliceItem[],
  frame: Rect,
  strategy: Strategy,
): { placed: Map<string, Rect>; empty: Rect[] } {
  const placed = new Map<string, Rect>();
  if (rects.length === 1) return { placed: slice(rects[0], items, strategy), empty: [] };
  const totalItem = items.reduce((s, i) => s + i.area, 0);
  const totalRect = rects.reduce((s, r) => s + area(r), 0);
  const cap = rects.map((r) => (area(r) / totalRect) * totalItem);
  const groups: SliceItem[][] = rects.map(() => []);
  const pos = (r: Rect): [number, number] => [
    ((r.x + r.w / 2 - frame.x) / frame.w) * 2 - 1,
    ((r.y + r.h / 2 - frame.y) / frame.h) * 2 - 1,
  ];
  const centers = rects.map(pos);
  for (const item of [...items].sort((a, b) => b.area - a.area)) {
    let bestIdx = 0;
    let bestCost = Infinity;
    rects.forEach((r, i) => {
      const [cx, cy] = centers[i];
      const dist = Math.hypot(item.px - cx, item.py - cy);
      const overflow = Math.max(0, item.area - cap[i]) / Math.max(item.area, 1);
      const tooNarrow = Math.min(r.w, r.h) < item.minSide ? 3 : 0;
      const cost = dist + overflow * 2.5 + tooNarrow;
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    });
    groups[bestIdx].push(item);
    cap[bestIdx] -= item.area;
  }
  const empty: Rect[] = [];
  rects.forEach((r, i) => {
    if (groups[i].length === 0) empty.push(r);
    else for (const [k, v] of slice(r, groups[i], strategy)) placed.set(k, v);
  });
  return { placed, empty };
}
