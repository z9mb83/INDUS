import type { Constraints, Rect, RoomSpec, Side } from '../schema';
import { plotSize } from './geometry';
import { slice, type SliceItem, type Strategy } from './slicing';

/** A wall needs this much open ground in front of it before it can hold a window, in feet. */
export const LIGHT_GAP = 3;

/** Rooms people live and sleep in: each needs a window to the outside. */
export const NEEDS_DAYLIGHT = new Set<string>(['living', 'master_bedroom', 'bedroom', 'study']);

/**
 * The sides of the house that can hold windows: the road side, and every side with open ground of its
 * own. A wall built on the plot line faces a neighbour who may build right up to it, so it stays blank.
 * Flats say which of their sides are outside walls (the rest are the corridor and other flats).
 */
export function litSides(c: Constraints, building: Rect): Side[] {
  if (c.openSides) return c.openSides;
  const { W, D } = plotSize(c.plot);
  const gap: Record<Side, number> = { N: building.y, W: building.x, S: D - building.y - building.h, E: W - building.x - building.w };
  return (['N', 'E', 'S', 'W'] as Side[]).filter((s) => s === c.plot.roadSide || gap[s] >= LIGHT_GAP - 0.05);
}

/** Width of a column of two baths between bedrooms, in feet. */
const COLUMN = 5.5;

const isBed = (r: RoomSpec) => r.type === 'bedroom' || r.type === 'master_bedroom';

/**
 * Arrange a floor for daylight: living room, bedrooms and (where it fits) the kitchen stand side by side
 * along the walls that have light, and the rooms that can do without (baths, passage, dining, stairs)
 * fill the space behind them. Returns null when the rooms do not fit along those walls.
 */
export function arrangeDaylight(building: Rect, specs: RoomSpec[], items: SliceItem[], lit: Side[], road: Side, rng: () => number, strategy: Strategy): Map<string, Rect> | null {
  if (!lit.length) return null;
  // Bands run along two opposite lit walls when there are two, else along one.
  const pairs = ([['N', 'S'], ['W', 'E']] as Side[][]).filter((p) => p.every((s) => lit.includes(s)));
  const sides: Side[] = pairs.length ? [...pairs[Math.floor(rng() * pairs.length)]] : [lit[Math.floor(rng() * lit.length)]];
  const across = sides[0] === 'N' || sides[0] === 'S'; // the bands run east-west
  const along = across ? building.w : building.h;
  const depth = across ? building.h : building.w;
  const sideLight = lit.some((s) => (across ? s === 'W' || s === 'E' : s === 'N' || s === 'S'));

  const bands = sides.map((side) => ({ side, rooms: [] as RoomSpec[], used: 0 }));
  const width = (r: RoomSpec) => Math.max(r.minSide, NEEDS_DAYLIGHT.has(r.type) ? 9 : r.type === 'kitchen' ? 7 : 4.7);
  const add = (r: RoomSpec, order: typeof bands) => {
    const b = order.find((x) => x.used + width(r) <= along + 0.01);
    if (!b) return false;
    b.rooms.push(r);
    b.used += width(r);
    return true;
  };
  const front = [...bands].sort((a, b) => Number(b.side === road) - Number(a.side === road));
  const rear = [...front].reverse();
  const inBand = new Set<string>();
  const take = (r: RoomSpec, order: typeof bands) => add(r, order) && inBand.add(r.id);
  for (const r of specs.filter((s) => s.type === 'living')) if (!take(r, front) && !sideLight) return null;
  for (const r of specs.filter(isBed).sort((a, b) => Number(b.type === 'master_bedroom') - Number(a.type === 'master_bedroom'))) if (!take(r, rear) && !sideLight) return null;
  for (const r of specs.filter((s) => s.type === 'study')) take(r, rng() < 0.5 ? front : rear);
  if (rng() < 0.75) for (const r of specs.filter((s) => s.type === 'kitchen')) take(r, rng() < 0.6 ? front : rear);
  // In a deep flat, two small rooms share a narrow column between bedrooms: an attached bath at the outside
  // wall, and behind it the next bedroom's bath, or a common one that opens towards the passage.
  const columns: { id: string; outer: RoomSpec; inner: RoomSpec }[] = [];
  if (bands.length === 1 && depth >= 24 && rng() < 0.65) {
    const [b] = bands;
    const free = (r: RoomSpec) => !inBand.has(r.id);
    for (const outer of specs.filter((s) => s.parent && inBand.has(s.parent))) {
      if (!free(outer) || b.used + COLUMN > along) continue;
      const small = specs.filter((s) => s !== outer && free(s) && (s.parent ? inBand.has(s.parent) : ['bathroom', 'toilet', 'utility', 'store'].includes(s.type)));
      const inner = small.find((s) => s.parent) ?? small.sort(() => rng() - 0.5)[0];
      if (!inner) continue;
      columns.push({ id: `column-${columns.length}`, outer, inner });
      b.used += COLUMN;
      inBand.add(outer.id).add(inner.id);
    }
  }
  // Otherwise a bath next to its bedroom, between two rooms of the band, gets a ventilator of its own.
  const bathInBand = rng() < 0.5;
  if (bathInBand) for (const r of specs.filter((s) => s.parent && !inBand.has(s.id))) { const b = bands.find((x) => x.rooms.some((q) => q.id === r.parent)); if (b) take(r, [b]); }
  // A lone room in a band leaves the rest of that wall for others, unless something can stand beside it.
  const middle = specs.filter((s) => !inBand.has(s.id));
  for (const b of bands) if (b.rooms.length && along - b.used > along * 0.45) {
    const fill = middle.filter((s) => !inBand.has(s.id) && ['dining', 'staircase', 'hallway'].includes(s.type)).sort(() => rng() - 0.5)[0];
    if (fill) take(fill, [b]);
  }
  const used = bands.filter((b) => b.rooms.length);
  if (!used.length) return null;
  const rest = specs.filter((s) => !inBand.has(s.id));

  // Band depths follow the rooms' share of the floor, within what makes a usable room.
  const weight = new Map(items.map((i) => [i.id, i.area]));
  const sum = (list: RoomSpec[]) => list.reduce((s, r) => s + (weight.get(r.id) ?? r.weight), 0);
  const total = sum(specs) || 1;
  const least = rest.length ? Math.max(5, ...rest.map((r) => r.minSide)) : 0;
  let depths = used.map((b) => Math.max(8.5, ((sum(b.rooms) + columns.reduce((t, c) => t + sum([c.outer, c.inner]), 0)) / total) * depth * (0.7 + rng() * 0.4)));
  const room = depth - least;
  if (used.length * 8 > room) return null;
  const spent = depths.reduce((s, d) => s + d, 0);
  if (spent > room || !rest.length) depths = depths.map((d) => (d / spent) * (rest.length ? room : depth));

  const out = new Map<string, Rect>();
  const pos = new Map(items.map((i) => [i.id, i]));
  const strip = (from: number, d: number, at: number, w: number): Rect => (across ? { x: building.x + at, y: building.y + from, w, h: d } : { x: building.x + from, y: building.y + at, w: d, h: w });
  let lo = 0;
  let hi = depth;
  const placedAt = new Map<string, number>(); // room id -> where along the band, -1..1
  used.forEach((b, i) => {
    const d = depths[i];
    const near = b.side === 'N' || b.side === 'W';
    const from = near ? 0 : depth - d;
    if (near) lo = d;
    else hi = depth - d;
    // In order of where each room wants to be, an attached bath right after its bedroom.
    const want = (r: RoomSpec) => { const it = pos.get(r.parent && inBand.has(r.parent) ? r.parent : r.id); return it ? (across ? it.px : it.py) : 0; };
    const order = [...b.rooms].sort((p, q) => want(p) - want(q) || Number(!!p.parent) - Number(!!q.parent));
    // Columns stand right after the outer bath's bedroom, with the inner bath's bedroom on their other side.
    const slots: (RoomSpec | (typeof columns)[number])[] = [...order];
    for (const c of columns) {
      const mate = order.find((r) => r.id === c.inner.parent);
      if (mate) slots.splice(slots.indexOf(mate), 1);
      const at0 = slots.findIndex((x) => x.id === c.outer.parent) + 1;
      slots.splice(at0, 0, c, ...(mate ? [mate] : []));
    }
    // Baths keep to their own width; the other rooms share the spare length by size.
    const spare = along - b.used;
    const share = order.filter((r) => !r.parent);
    const w = sum(share) || 1;
    let at = 0;
    slots.forEach((r, k) => {
      if ('outer' in r) {
        const size = k === slots.length - 1 ? along - at : COLUMN;
        const cut = d / 2;
        out.set(r.outer.id, strip(near ? from : from + d - cut, cut, at, size));
        out.set(r.inner.id, strip(near ? from + cut : from, d - cut, at, size));
        at += size;
        return;
      }
      const size = k === slots.length - 1 ? along - at : width(r) + (r.parent ? 0 : (spare * (weight.get(r.id) ?? r.weight)) / w);
      out.set(r.id, strip(from, d, at, size));
      placedAt.set(r.id, ((at + size / 2) / along) * 2 - 1);
      at += size;
    });
  });
  if (rest.length) {
    const mid = strip(lo, hi - lo, 0, along);
    const kitchen = specs.find((r) => r.type === 'kitchen')?.id;
    const nearKitchen = rng() < 0.75;
    const moved = rest.map((r) => {
      const it = pos.get(r.id)!;
      // Behind the room it belongs with: a bath behind its bedroom, the dining behind the kitchen.
      const mate = r.parent ?? (r.type === 'dining' && nearKitchen ? kitchen : undefined);
      const p = mate ? placedAt.get(mate) : undefined;
      if (p === undefined) return it;
      const b = used.find((x) => x.rooms.some((q) => q.id === mate))!;
      const edge = (b.side === 'N' || b.side === 'W' ? -1 : 1) * 0.9;
      return across ? { ...it, px: p, py: edge } : { ...it, px: edge, py: p };
    });
    for (const [k, v] of slice(mid, moved, strategy)) out.set(k, v);
  }
  return out;
}
