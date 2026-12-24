import { WALL, type Door, type FloorPlan, type Furniture, type FurnitureKind, type OpenSpace, type PlacedRoom, type Rect, type Side, type Window } from '../schema';
import { overlaps } from './geometry';
import { CATALOG, type CatalogItem } from '../catalog/items';

/**
 * Drafting details for a solved floor: windows on external walls and standard
 * furniture placed against walls, clear of door swings. Sizes are common
 * Indian residential sizes in feet.
 */

type WallSide = 'N' | 'E' | 'S' | 'W';
const E = 0.05;

/** Room rect minus wall thickness: external walls take 9", internal partitions split 4.5". */
export function interior(r: Rect, building: Rect): Rect {
  const tN = Math.abs(r.y - building.y) < E ? WALL.ext : WALL.int / 2;
  const tS = Math.abs(r.y + r.h - (building.y + building.h)) < E ? WALL.ext : WALL.int / 2;
  const tW = Math.abs(r.x - building.x) < E ? WALL.ext : WALL.int / 2;
  const tE = Math.abs(r.x + r.w - (building.x + building.w)) < E ? WALL.ext : WALL.int / 2;
  return { x: r.x + tW, y: r.y + tN, w: Math.max(0.5, r.w - tW - tE), h: Math.max(0.5, r.h - tN - tS) };
}

function externalSides(r: Rect, b: Rect): WallSide[] {
  const s: WallSide[] = [];
  if (Math.abs(r.y - b.y) < E) s.push('N');
  if (Math.abs(r.y + r.h - (b.y + b.h)) < E) s.push('S');
  if (Math.abs(r.x - b.x) < E) s.push('W');
  if (Math.abs(r.x + r.w - (b.x + b.w)) < E) s.push('E');
  return s;
}

/** Which wall of room `r` a door/window sits on, if any. */
function sideOf(r: Rect, o: { x: number; y: number; orientation: 'h' | 'v' }): WallSide | null {
  if (o.orientation === 'h') {
    if (o.x < r.x - E || o.x > r.x + r.w + E) return null;
    if (Math.abs(o.y - r.y) < E) return 'N';
    if (Math.abs(o.y - (r.y + r.h)) < E) return 'S';
  } else {
    if (o.y < r.y - E || o.y > r.y + r.h + E) return null;
    if (Math.abs(o.x - r.x) < E) return 'W';
    if (Math.abs(o.x - (r.x + r.w)) < E) return 'E';
  }
  return null;
}

const WINDOW_RULES: Partial<Record<PlacedRoom['type'], { width: number; kind: Window['kind'] }>> = {
  living: { width: 5, kind: 'window' },
  dining: { width: 4, kind: 'window' },
  kitchen: { width: 3.5, kind: 'window' },
  master_bedroom: { width: 5, kind: 'window' },
  bedroom: { width: 4, kind: 'window' },
  study: { width: 4, kind: 'window' },
  bathroom: { width: 2, kind: 'ventilator' },
  toilet: { width: 1.5, kind: 'ventilator' },
  utility: { width: 2, kind: 'ventilator' },
  staircase: { width: 3, kind: 'window' },
  pooja: { width: 2, kind: 'window' },
};

/** Windows on the outside walls. `lit` lists the sides that have light; the others face a neighbour or a corridor. */
export function computeWindows(floor: FloorPlan, building: Rect, lit: Side[] = ['N', 'E', 'S', 'W']): Window[] {
  const out: Window[] = [];
  for (const r of floor.rooms) {
    const rule = WINDOW_RULES[r.type];
    if (!rule) continue;
    const sides = externalSides(r, building).filter((x) => lit.includes(x));
    if (!sides.length) continue;
    // Longest external wall first; living rooms and master bedrooms get a second window on a big second wall.
    const lenOf = (s: WallSide) => (s === 'N' || s === 'S' ? r.w : r.h);
    const ordered = [...sides].sort((a, b) => lenOf(b) - lenOf(a));
    const count = (r.type === 'living' || r.type === 'master_bedroom') && ordered.length > 1 && lenOf(ordered[1]) >= 9 ? 2 : 1;
    for (const side of ordered.slice(0, count)) {
      const len = lenOf(side);
      const width = Math.min(rule.width, len * 0.5);
      if (width < 1.2) continue;
      const doorsHere = floor.doors.filter((d) => sideOf(r, d) === side);
      // Centre the window, or slide it to the half of the wall away from a door.
      let along = 0.5;
      if (doorsHere.length) {
        const d = doorsHere[0];
        const pos = side === 'N' || side === 'S' ? (d.x - r.x) / r.w : (d.y - r.y) / r.h;
        along = pos < 0.5 ? 0.72 : 0.28;
      }
      const horiz = side === 'N' || side === 'S';
      out.push({
        x: horiz ? r.x + r.w * along : side === 'W' ? r.x : r.x + r.w,
        y: horiz ? (side === 'N' ? r.y : r.y + r.h) : r.y + r.h * along,
        orientation: horiz ? 'h' : 'v',
        width,
        roomId: r.id,
        kind: rule.kind,
        outward: side === 'N' || side === 'W' ? -1 : 1,
      });
    }
  }
  return out;
}

// ---------- furniture ----------

interface Ctx {
  room: PlacedRoom;
  inner: Rect;
  blocked: Rect[]; // door swings and clearances
  placed: Furniture[];
  doorSides: Set<WallSide>;
  windowSides: Set<WallSide>;
  windows: Window[];
}

const ROT: Record<WallSide, Furniture['rot']> = { N: 0, E: 90, S: 180, W: 270 };

/** Bounding box of an item of `len` (along the wall) x `depth`, pushed against `side`, at offset `t` (0..1) along it. */
function boxOnWall(inner: Rect, side: WallSide, len: number, depth: number, start: number): Rect {
  switch (side) {
    case 'N':
      return { x: inner.x + start, y: inner.y, w: len, h: depth };
    case 'S':
      return { x: inner.x + start, y: inner.y + inner.h - depth, w: len, h: depth };
    case 'W':
      return { x: inner.x, y: inner.y + start, w: depth, h: len };
    case 'E':
      return { x: inner.x + inner.w - depth, y: inner.y + start, w: depth, h: len };
  }
}

function wallLen(inner: Rect, side: WallSide) {
  return side === 'N' || side === 'S' ? inner.w : inner.h;
}

function free(ctx: Ctx, box: Rect, ignoreKinds: FurnitureKind[] = []): boolean {
  const { inner } = ctx;
  const T = 0.01; // furniture never pokes through a wall
  if (box.x < inner.x - T || box.y < inner.y - T || box.x + box.w > inner.x + inner.w + T || box.y + box.h > inner.y + inner.h + T) return false;
  if (ctx.blocked.some((b) => overlaps(b, box))) return false;
  return !ctx.placed.some((p) => !ignoreKinds.includes(p.kind) && overlaps(p, box));
}

/** Try to place an item against a wall, scanning from the preferred position outward. */
function placeOnWall(
  ctx: Ctx,
  kind: FurnitureKind,
  side: WallSide,
  len: number,
  depth: number,
  prefer: 'center' | 'start' | 'end' = 'center',
  extra: Partial<Furniture> = {},
): Furniture | null {
  const L = wallLen(ctx.inner, side);
  if (len > L + E) return null;
  const span = L - len;
  const step = 0.25;
  const positions: number[] = [];
  const base = prefer === 'start' ? 0 : prefer === 'end' ? span : span / 2;
  positions.push(base);
  for (let d = step; d <= span + step; d += step) {
    if (base - d >= -E) positions.push(Math.max(0, base - d));
    if (base + d <= span + E) positions.push(Math.min(span, base + d));
  }
  for (const p of positions) {
    const box = boxOnWall(ctx.inner, side, len, depth, p);
    if (free(ctx, box)) {
      const f: Furniture = { kind, ...box, rot: ROT[side], roomId: ctx.room.id, ...extra };
      ctx.placed.push(f);
      return f;
    }
  }
  return null;
}

function placeFree(ctx: Ctx, kind: FurnitureKind, box: Rect, rot: Furniture['rot'] = 0, extra: Partial<Furniture> = {}): Furniture | null {
  if (!free(ctx, box)) return null;
  const f: Furniture = { kind, ...box, rot, roomId: ctx.room.id, ...extra };
  ctx.placed.push(f);
  return f;
}

const OPP: Record<WallSide, WallSide> = { N: 'S', S: 'N', E: 'W', W: 'E' };
const ALL: WallSide[] = ['N', 'E', 'S', 'W'];

/** Walls ordered by preference: no door, no window (for tall items), longest first. */
function wallsBy(ctx: Ctx, opts: { avoidWindows?: boolean; minLen?: number } = {}): WallSide[] {
  return [...ALL]
    .filter((s) => wallLen(ctx.inner, s) >= (opts.minLen ?? 0))
    .sort((a, b) => {
      const score = (s: WallSide) => (ctx.doorSides.has(s) ? 20 : 0) + (opts.avoidWindows && ctx.windowSides.has(s) ? 10 : 0) - wallLen(ctx.inner, s);
      return score(a) - score(b);
    });
}

function furnishBedroom(ctx: Ctx) {
  const { inner, room } = ctx;
  const short = Math.min(inner.w, inner.h);
  const master = room.type === 'master_bedroom';
  const [bw, kind] = master && short >= 11.5 ? [6, 'bed_king' as const] : short >= 9 ? [5, 'bed_queen' as const] : [3, 'bed_single' as const];
  const bl = 6.5;
  // Headboard against a wall without a door, leaving at least 2' each side for walking.
  let bed: Furniture | null = null;
  for (const side of wallsBy(ctx)) {
    const depthRoom = side === 'N' || side === 'S' ? inner.h : inner.w;
    if (depthRoom < bl + 2) continue;
    bed = placeOnWall(ctx, kind, side, bw, bl, 'center');
    if (bed) {
      // Nightstands either side of the headboard.
      const ns = 1.5;
      const along = side === 'N' || side === 'S' ? bed.x - inner.x : bed.y - inner.y;
      for (const off of [along - ns - 0.1, along + bw + 0.1]) {
        if (off < 0 || off + ns > wallLen(inner, side)) continue;
        const box = boxOnWall(inner, side, ns, ns, off);
        placeFree(ctx, 'nightstand', box, ROT[side]);
      }
      break;
    }
  }
  if (!bed) placeOnWall(ctx, 'bed_single', wallsBy(ctx)[0], 3, 6.5);
  // Wardrobe: 2' deep on a wall away from the bed's head, avoiding windows.
  for (const side of wallsBy(ctx, { avoidWindows: true })) {
    const wl = Math.min(master ? 7 : 6, wallLen(inner, side) - 1);
    if (wl < 3) continue;
    if (placeOnWall(ctx, 'wardrobe', side, wl, 2, 'end') || placeOnWall(ctx, 'wardrobe', side, Math.max(3, wl - 2), 2, 'start')) break;
  }
  if (inner.w * inner.h > 170) {
    const ws = ctx.windowSides.size ? [...ctx.windowSides] : wallsBy(ctx);
    for (const side of ws) if (placeOnWall(ctx, 'desk', side, 4, 2, 'start')) break;
  }
}

function furnishLiving(ctx: Ctx) {
  const { inner } = ctx;
  const walls = wallsBy(ctx, { minLen: 6 });
  let sofaSide: WallSide | null = null;
  for (const side of walls) {
    const len = wallLen(inner, side);
    const depthRoom = side === 'N' || side === 'S' ? inner.h : inner.w;
    if (depthRoom < 9) continue;
    const kind = len >= 9 ? 'sofa3' : 'sofa2';
    if (placeOnWall(ctx, kind, side, kind === 'sofa3' ? 7 : 5, 3, 'center')) {
      sofaSide = side;
      break;
    }
  }
  if (!sofaSide) {
    placeOnWall(ctx, 'sofa2', walls[0] ?? 'N', 5, 3);
    return;
  }
  const sofa = ctx.placed[ctx.placed.length - 1];
  const horiz = sofaSide === 'N' || sofaSide === 'S';
  // Coffee table 1'6" in front of the sofa.
  const ctW = 3.5;
  const ctD = 2;
  const gap = 1.5;
  const ct: Rect = horiz
    ? { x: sofa.x + sofa.w / 2 - ctW / 2, y: sofaSide === 'N' ? sofa.y + sofa.h + gap : sofa.y - gap - ctD, w: ctW, h: ctD }
    : { x: sofaSide === 'W' ? sofa.x + sofa.w + gap : sofa.x - gap - ctD, y: sofa.y + sofa.h / 2 - ctW / 2, w: ctD, h: ctW };
  placeFree(ctx, 'coffee_table', ct, ROT[sofaSide]);
  // Armchairs on the sides of the coffee table.
  const a = 2.8;
  const chairs: Rect[] = horiz
    ? [
        { x: ct.x - a - 1, y: ct.y + ct.h / 2 - a / 2, w: a, h: a },
        { x: ct.x + ct.w + 1, y: ct.y + ct.h / 2 - a / 2, w: a, h: a },
      ]
    : [
        { x: ct.x + ct.w / 2 - a / 2, y: ct.y - a - 1, w: a, h: a },
        { x: ct.x + ct.w / 2 - a / 2, y: ct.y + ct.h + 1, w: a, h: a },
      ];
  const chairRot: Furniture['rot'][] = horiz ? [270, 90] : [0, 180];
  chairs.forEach((c, i) => placeFree(ctx, 'armchair', c, chairRot[i]));
  // TV unit on the opposite wall.
  placeOnWall(ctx, 'tv_unit', OPP[sofaSide], Math.min(5, wallLen(inner, OPP[sofaSide]) - 1), 1.5, 'center');
}

/** One room to live and sleep in: the bed by the window, a wardrobe across from it, the sofa nearer the door. */
function furnishStudio(ctx: Ctx) {
  const { inner } = ctx;
  // The bed stands at the end of a side wall away from the foyer, where the windows are.
  const top = !ctx.doorSides.has('N');
  const at = (len: number, off: number) => (top ? off : inner.h - off - len);
  const sides = (['W', 'E'] as WallSide[]).sort((a, b) => Number(ctx.doorSides.has(a)) - Number(ctx.doorSides.has(b)) || Number(ctx.windowSides.has(b)) - Number(ctx.windowSides.has(a)));
  const STAND = 1.5;
  for (const [kind, bw] of [['bed_queen', 5], ['bed_single', 3]] as [FurnitureKind, number][]) {
    if (inner.w < 6.5 + 2.5) break;
    const side = sides.find((s) => placeFree(ctx, kind, boxOnWall(inner, s, bw, 6.5, at(bw, STAND + 0.2)), ROT[s]));
    if (!side) continue;
    for (const off of [0.1, STAND + 0.3 + bw]) placeFree(ctx, 'nightstand', boxOnWall(inner, side, STAND, STAND, at(STAND, off)), ROT[side]);
    // Wardrobe across from the bed, with room to walk between; else further along the same wall.
    const across = OPP[side];
    const near = top ? 'start' : 'end';
    if (inner.w < 6.5 + 2 + 2.5 || ctx.windowSides.has(across) || !placeOnWall(ctx, 'wardrobe', across, 5, 2, near)) placeOnWall(ctx, 'wardrobe', side, 4, 2, near);
    break;
  }
  // Sitting corner on what is left, sofa and television facing each other.
  const far = top ? 'end' : 'start';
  for (const side of sides) {
    const sofa = placeOnWall(ctx, 'sofa2', side, 5, 3, far);
    if (!sofa) continue;
    const table: Rect = { x: side === 'W' ? sofa.x + sofa.w + 1.5 : sofa.x - 1.5 - 2, y: sofa.y + sofa.h / 2 - 1.5, w: 2, h: 3 };
    placeFree(ctx, 'coffee_table', table, ROT[side]);
    placeOnWall(ctx, 'tv_unit', OPP[side], 4, 1.5, far);
    break;
  }
}

function furnishDining(ctx: Ctx) {
  const { inner } = ctx;
  const long = Math.max(inner.w, inner.h);
  const short = Math.min(inner.w, inner.h);
  const options: [number, number, number][] = [
    [8, 6, 3.5],
    [6, 5, 3],
    [4, 3.5, 3],
    [4, 4, 2.5],
  ]; // seats, table length, table width
  const cx = inner.x + inner.w / 2;
  const cy = inner.y + inner.h / 2;
  for (const [seats, tl, tw] of options) {
    const bl = seats >= 6 ? tl + 3 : tl + 0.8; // chairs at the ends only for 6+
    const bwid = tw + 3.4; // chairs on both long sides
    if (long < bl + 0.5 || short < bwid) continue;
    // Both orientations (long axis first), every position on a 0.25' grid, closest to the room centre wins.
    for (const horiz of inner.w >= inner.h ? [true, false] : [false, true]) {
      const w = horiz ? bl : bwid;
      const h = horiz ? bwid : bl;
      if (w > inner.w || h > inner.h) continue;
      const spots: Rect[] = [];
      const steps = (span: number) => [...Array.from({ length: Math.floor(Math.max(0, span) / 0.25) + 1 }, (_, i) => i * 0.25), Math.max(0, span)];
      for (const dx of steps(inner.w - w)) for (const dy of steps(inner.h - h)) spots.push({ x: inner.x + dx, y: inner.y + dy, w, h });
      spots.sort((a, b) => Math.hypot(a.x + w / 2 - cx, a.y + h / 2 - cy) - Math.hypot(b.x + w / 2 - cx, b.y + h / 2 - cy));
      for (const box of spots) if (placeFree(ctx, 'dining_table', box, horiz ? 0 : 90, { seats })) return;
    }
  }
}

/** Stretches of a wall where a unit of this depth stands clear of doors and of what is already placed, longest first. */
function clearRuns(ctx: Ctx, side: WallSide, depth: number): { from: number; len: number }[] {
  const L = wallLen(ctx.inner, side);
  const step = 0.25;
  const out: { from: number; len: number }[] = [];
  let from: number | null = null;
  for (let t = 0; t < L - E; t += step) {
    const len = Math.min(step, L - t);
    if (free(ctx, boxOnWall(ctx.inner, side, len, depth, t))) from ??= t;
    else if (from !== null) {
      out.push({ from, len: t - from });
      from = null;
    }
  }
  if (from !== null) out.push({ from, len: L - from });
  return out.sort((a, b) => b.len - a.len);
}

/**
 * A working kitchen: sink (under the window where there is one), cooker and counter, then a fridge.
 * Sink and cooker share one run if a wall is long enough, else they stand on two walls.
 */
function furnishKitchen(ctx: Ctx) {
  const { inner } = ctx;
  const d = 2; // counter depth
  const SINK = 2.5;
  const HOB = 2.5;
  const GAP = 1; // worktop between sink and cooker
  const END = 0.2;
  const both = SINK + GAP + HOB + 2 * END;
  const on = (side: WallSide, len: number, at: number) => boxOnWall(inner, side, len, d, at);
  const put = (kind: FurnitureKind, side: WallSide, len: number, at: number) => ctx.placed.push({ kind, ...on(side, len, at), rot: ROT[side], roomId: ctx.room.id });
  const best = (min: number) => ALL.map((side) => ({ side, run: clearRuns(ctx, side, d)[0] })).filter((r) => r.run && r.run.len >= min);
  const start = ctx.placed.length;
  // Where a window's centre falls along its wall, from the wall's start.
  const windowAt = (side: WallSide) => {
    const w = ctx.windows.find((x) => sideOf(ctx.room, x) === side);
    return w ? (side === 'N' || side === 'S' ? w.x - inner.x : w.y - inner.y) : null;
  };

  const singles = best(both).sort((a, b) => Number(ctx.windowSides.has(b.side)) - Number(ctx.windowSides.has(a.side)) || b.run.len - a.run.len);
  if (singles.length) {
    const { side, run } = singles[0];
    put('counter', side, run.len, run.from);
    const lo = run.from + END;
    const hi = run.from + run.len - END;
    const win = windowAt(side);
    let sink = Math.min(Math.max((win ?? lo + run.len * 0.3) - SINK / 2, lo), hi - SINK);
    // The cooker goes on whichever side of the sink has more worktop; a sink in the middle of a short run moves over.
    if (hi - (sink + SINK) < GAP + HOB && sink - lo < GAP + HOB) sink = sink + SINK / 2 < (lo + hi) / 2 ? lo : hi - SINK;
    const right = hi - (sink + SINK);
    const left = sink - lo;
    const gap = Math.min(1.5, Math.max(left, right) - HOB);
    put('sink_kitchen', side, SINK, sink);
    put('hob', side, HOB, right >= left ? sink + SINK + gap : sink - gap - HOB);
  } else {
    // Two walls: the sink on one (its window wall first), the cooker on another.
    const firsts = best(SINK + 2 * END).sort((a, b) => Number(ctx.windowSides.has(b.side)) - Number(ctx.windowSides.has(a.side)) || b.run.len - a.run.len);
    for (const a of firsts) {
      ctx.placed.length = start;
      put('counter', a.side, a.run.len, a.run.from);
      // Facing counters need 3 ft to stand between them.
      const second = best(HOB + 2 * END)
        .filter((b) => b.side !== a.side && (b.side !== OPP[a.side] || wallLen(inner, a.side === 'N' || a.side === 'S' ? 'E' : 'N') >= 2 * d + 3))
        .sort((x, y) => y.run.len - x.run.len)[0];
      if (!second) continue;
      const win = windowAt(a.side) ?? a.run.from + a.run.len / 2;
      put('sink_kitchen', a.side, SINK, Math.min(Math.max(win - SINK / 2, a.run.from + END), a.run.from + a.run.len - SINK - END));
      const len = Math.min(second.run.len, 6);
      put('counter', second.side, len, second.run.from);
      put('hob', second.side, HOB, second.run.from + (len - HOB) / 2);
      break;
    }
    if (!ctx.placed.some((p) => p.kind === 'hob')) {
      ctx.placed.length = start;
      return;
    }
  }
  // Fridge first, so a longer counter never takes its place; then a second counter on a free wall.
  const byDoor = [...ALL].sort((a, b) => Number(ctx.doorSides.has(b)) - Number(ctx.doorSides.has(a)));
  for (const side of byDoor) if (placeOnWall(ctx, 'fridge', side, 2.5, 2.5, 'end') || placeOnWall(ctx, 'fridge', side, 2.5, 2.5, 'start')) break;
  if (ctx.placed.filter((p) => p.kind === 'counter').length < 2) {
    const main = ctx.placed[start];
    const side = ALL.find((s) => ROT[s] === main.rot)!;
    const leg = best(3)
      .filter((r) => r.side !== side && r.side !== OPP[side] && !ctx.doorSides.has(r.side))
      .sort((a, b) => b.run.len - a.run.len)[0];
    if (leg) {
      const len = Math.min(leg.run.len, 6);
      // Start at the corner with the main run.
      const atStart = side === 'N' || side === 'W';
      put('counter', leg.side, len, atStart ? leg.run.from : leg.run.from + leg.run.len - len);
    }
  }
}

function furnishBath(ctx: Ctx) {
  const { inner, room } = ctx;
  const area = inner.w * inner.h;
  const walls = wallsBy(ctx);
  // WC on a wall away from the door, at the far end.
  const wcSide = walls[0];
  placeOnWall(ctx, 'wc', wcSide, 1.6, 2.3, 'end') ?? placeOnWall(ctx, 'wc', wcSide, 1.6, 2.3, 'start') ?? placeOnWall(ctx, 'wc', walls[1], 1.6, 2.3, 'end');
  // Basin near the door.
  for (const side of [...ALL].sort((a, b) => Number(ctx.doorSides.has(b)) - Number(ctx.doorSides.has(a))))
    if (placeOnWall(ctx, 'basin', side, 1.8, 1.4, 'start') || placeOnWall(ctx, 'basin', side, 1.8, 1.4, 'end')) break;
  // Shower area in a corner if the bathroom is big enough.
  if (room.type === 'bathroom' && area >= 26) {
    const s = Math.min(3, Math.min(inner.w, inner.h) - 0.2);
    const corners: Rect[] = [
      { x: inner.x, y: inner.y, w: s, h: s },
      { x: inner.x + inner.w - s, y: inner.y, w: s, h: s },
      { x: inner.x, y: inner.y + inner.h - s, w: s, h: s },
      { x: inner.x + inner.w - s, y: inner.y + inner.h - s, w: s, h: s },
    ];
    for (const c of corners) if (placeFree(ctx, 'shower', c, 0)) break;
  }
}

function furnishStudy(ctx: Ctx) {
  const ws = ctx.windowSides.size ? [...ctx.windowSides] : wallsBy(ctx);
  let desk: Furniture | null = null;
  for (const side of ws) if ((desk = placeOnWall(ctx, 'desk', side, Math.min(5, wallLen(ctx.inner, side) - 0.5), 2, 'center'))) break;
  if (desk) {
    const side = (['N', 'E', 'S', 'W'] as WallSide[]).find((s) => ROT[s] === desk!.rot)!;
    const c = 1.7;
    const horiz = side === 'N' || side === 'S';
    const chair: Rect = horiz
      ? { x: desk.x + desk.w / 2 - c / 2, y: side === 'N' ? desk.y + desk.h + 0.2 : desk.y - c - 0.2, w: c, h: c }
      : { x: side === 'W' ? desk.x + desk.w + 0.2 : desk.x - c - 0.2, y: desk.y + desk.h / 2 - c / 2, w: c, h: c };
    placeFree(ctx, 'chair', chair, ROT[side]);
  }
  for (const side of wallsBy(ctx, { avoidWindows: true })) if (placeOnWall(ctx, 'bookshelf', side, Math.min(4, wallLen(ctx.inner, side) - 0.5), 1.2, 'center')) break;
}

function furnishSmall(ctx: Ctx) {
  const { room, inner } = ctx;
  const side = wallsBy(ctx)[0];
  if (room.type === 'pooja') placeOnWall(ctx, 'pooja_unit', side, Math.min(3, wallLen(inner, side) - 0.4), 1.5, 'center');
  if (room.type === 'store') {
    for (const s of wallsBy(ctx).slice(0, 2)) placeOnWall(ctx, 'shelves', s, wallLen(inner, s) - 0.2, 1.5, 'center');
  }
  if (room.type === 'utility') {
    placeOnWall(ctx, 'washing_machine', side, 2, 2, 'start');
    placeOnWall(ctx, 'utility_sink', side, 2, 1.6, 'end');
  }
}

/** Door swing squares and a 2' clearance in front of openings, on the room's side of the wall. */
function doorZones(room: PlacedRoom, inner: Rect, doors: Door[]): { zones: Rect[]; sides: Set<WallSide> } {
  const zones: Rect[] = [];
  const sides = new Set<WallSide>();
  for (const d of doors) {
    const side = sideOf(room, d);
    if (!side) continue;
    // A balcony door is glass that slides: it is a window side with floor to keep clear, not a door to plan the room by.
    if (d.kind !== 'sliding') sides.add(side);
    // Full swing square on the side the leaf opens into; a 2' approach strip elsewhere.
    const swingsHere = d.kind !== 'opening' && (d.into === room.id || d.external);
    const depth = !swingsHere ? 2 : d.kind === 'sliding' ? 2.5 : d.kind === 'double' ? d.width / 2 + 0.3 : d.width + 0.3;
    const half = d.width / 2 + 0.2;
    if (side === 'N') zones.push({ x: d.x - half, y: inner.y, w: half * 2, h: depth });
    if (side === 'S') zones.push({ x: d.x - half, y: inner.y + inner.h - depth, w: half * 2, h: depth });
    if (side === 'W') zones.push({ x: inner.x, y: d.y - half, w: depth, h: half * 2 });
    if (side === 'E') zones.push({ x: inner.x + inner.w - depth, y: d.y - half, w: depth, h: half * 2 });
  }
  return { zones, sides };
}

/** `studio`: the living room is also the bedroom. */
export function furnishFloor(floor: FloorPlan, building: Rect, studio = false): Furniture[] {
  const all: Furniture[] = [];
  for (const room of floor.rooms) {
    const inner = interior(room, building);
    const { zones, sides } = doorZones(room, inner, floor.doors);
    const windows = floor.windows.filter((w) => w.roomId === room.id);
    const ctx: Ctx = {
      room,
      inner,
      blocked: zones,
      placed: [],
      doorSides: sides,
      windowSides: new Set([...windows, ...floor.doors.filter((d) => d.kind === 'sliding' && d.into === room.id)].map((w) => sideOf(room, w)).filter((s): s is WallSide => !!s)),
      windows,
    };
    switch (room.type) {
      case 'master_bedroom':
      case 'bedroom':
        furnishBedroom(ctx);
        break;
      case 'living':
        if (studio) furnishStudio(ctx);
        else furnishLiving(ctx);
        break;
      case 'dining':
        furnishDining(ctx);
        break;
      case 'kitchen':
        furnishKitchen(ctx);
        break;
      case 'bathroom':
      case 'toilet':
        furnishBath(ctx);
        break;
      case 'study':
        furnishStudy(ctx);
        break;
      case 'pooja':
      case 'store':
      case 'utility':
        furnishSmall(ctx);
        break;
    }
    // Rugs go first so they draw under everything; pieces set on tables and stands go last, on top.
    const { under, over } = decorate(ctx);
    all.push(...under, ...ctx.placed, ...over);
  }
  return all;
}

/** Cars in the parking bay, planting in the lawn, and flower pots by the main door and in the lawn. */
export function furnishSite(open: OpenSpace[], cars: number, entry?: Door, building?: Rect, plot?: { W: number; D: number }): Furniture[] {
  const out: Furniture[] = [];
  for (const o of open) {
    if (o.kind === 'parking' && cars > 0) {
      const alongX = o.w >= o.h;
      const L = 13.5;
      const W = 5.8;
      const long = alongX ? o.w : o.h;
      const short = alongX ? o.h : o.w;
      const parallel = short < L; // cars parked along the long side of the bay
      for (let i = 0; i < cars; i++) {
        if (parallel) {
          const slot = long / cars;
          if (slot < L) break;
          const s = (alongX ? o.x : o.y) + slot * i + (slot - L) / 2;
          out.push(alongX ? { kind: 'car', x: s, y: o.y + (o.h - W) / 2, w: L, h: W, rot: 90 } : { kind: 'car', x: o.x + (o.w - W) / 2, y: s, w: W, h: L, rot: 0 });
        } else {
          const slot = long / cars;
          if (slot < W + 1) break;
          const s = (alongX ? o.x : o.y) + slot * i + (slot - W) / 2;
          out.push(alongX ? { kind: 'car', x: s, y: o.y + (o.h - L) / 2, w: W, h: L, rot: 0 } : { kind: 'car', x: o.x + (o.w - L) / 2, y: s, w: L, h: W, rot: 90 });
        }
      }
    }
    if (o.kind === 'lawn') {
      const t = Math.min(4, Math.min(o.w, o.h) * 0.6);
      if (t >= 2.5) out.push({ kind: 'tree', x: o.x + o.w - t - 0.6, y: o.y + 0.6, w: t, h: t, rot: 0 });
      const s = 1.6;
      const n = Math.floor((Math.max(o.w, o.h) - t - 2) / 4);
      for (let i = 0; i < n; i++) {
        const horiz = o.w >= o.h;
        out.push({
          kind: 'shrub',
          x: horiz ? o.x + 1 + i * 4 : o.x + 0.5,
          y: horiz ? o.y + o.h - s - 0.5 : o.y + 1 + i * 4 + t,
          w: s,
          h: s,
          rot: 0,
        });
      }
    }
  }
  out.push(...planters(out, open, entry, building, plot));
  out.push(...yardDecor(out, open));
  return out;
}

// ---------- decor agent ----------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const FRONT_FIRST: FurnitureKind[] = ['bed_king', 'bed_queen', 'bed_single', 'shower', 'pooja_unit'];

/** Dress a furnished room from the catalog: rugs under the main piece, lamps and vases on top, plants in corners, accents on free walls. */
function decorate(ctx: Ctx): { under: Furniture[]; over: Furniture[] } {
  const { inner, room } = ctx;
  const area = inner.w * inner.h;
  const wet = room.type === 'bathroom' || room.type === 'toilet';
  const max = wet ? 3 : Math.max(1, Math.min(10, Math.round(area / 24)));
  const under: Furniture[] = [];
  const over: Furniture[] = [];
  const usedHosts = new Set<Furniture>();
  const perCategory = new Map<string, number>();
  const candidates = CATALOG.filter((c) => c.rooms.includes(room.type)).sort((a, b) => a.priority - b.priority || hash(a.id + room.id) - hash(b.id + room.id));
  let count = 0;
  const mk = (c: CatalogItem, box: Rect, rot: Furniture['rot'] = 0): Furniture => ({ kind: 'decor', item: c.id, ...box, rot, roomId: room.id });
  const hostOf = (c: CatalogItem) => ctx.placed.find((p) => c.anchor?.includes(p.kind) && !usedHosts.has(p));

  for (const c of candidates) {
    if (count >= max) break;
    if (c.priority === 3 && area < 110) continue;
    if ((perCategory.get(c.category) ?? 0) >= (c.category === 'Rugs' ? 1 : 2)) continue;
    let placed: Furniture | null = null;
    if (c.spot === 'under') {
      const host = ctx.placed.find((p) => c.anchor?.includes(p.kind));
      if (!host || under.length) continue;
      const swap = host.rot === 90 || host.rot === 270;
      const [w, h] = c.w ? (swap ? [c.h, c.w] : [c.w, c.h]) : [host.w + 2.4, host.h + 2.4];
      const cx = host.x + host.w / 2;
      const cy = host.y + host.h / 2;
      const x0 = Math.max(inner.x + 0.3, cx - w / 2);
      const y0 = Math.max(inner.y + 0.3, cy - h / 2);
      const x1 = Math.min(inner.x + inner.w - 0.3, cx + w / 2);
      const y1 = Math.min(inner.y + inner.h - 0.3, cy + h / 2);
      if (x1 - x0 < 2 || y1 - y0 < 2) continue;
      placed = mk(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      under.push(placed);
    } else if (c.spot === 'on') {
      const host = hostOf(c);
      if (!host) continue;
      const s = Math.min(c.w, host.w * 0.6, host.h * 0.6);
      if (s < 0.4) continue;
      // Dining and coffee tables get the piece in the middle; counters, desks and stands at one end.
      const mid = host.kind === 'dining_table' || host.kind === 'coffee_table';
      const x = mid ? host.x + host.w / 2 - s / 2 : host.x + Math.min(0.3, host.w - s);
      const y = mid ? host.y + host.h / 2 - s / 2 : host.y + Math.min(0.3, host.h - s);
      usedHosts.add(host);
      placed = mk(c, { x, y, w: s, h: s });
      over.push(placed);
    } else if (c.spot === 'beside') {
      const host = hostOf(c);
      if (!host) continue;
      const g = 0.2;
      const swap = host.rot === 90 || host.rot === 270;
      const [w, h] = swap ? [c.h, c.w] : [c.w, c.h];
      const front: Rect =
        host.rot === 0 ? { x: host.x + host.w / 2 - w / 2, y: host.y + host.h + g, w, h } :
        host.rot === 180 ? { x: host.x + host.w / 2 - w / 2, y: host.y - g - h, w, h } :
        host.rot === 90 ? { x: host.x - g - w, y: host.y + host.h / 2 - h / 2, w, h } :
        { x: host.x + host.w + g, y: host.y + host.h / 2 - h / 2, w, h };
      // Flanks keep the item flush with the host's back wall.
      const flanks: Rect[] = swap
        ? [
            { x: host.rot === 90 ? host.x + host.w - c.h : host.x, y: host.y - g - c.w, w: c.h, h: c.w },
            { x: host.rot === 90 ? host.x + host.w - c.h : host.x, y: host.y + host.h + g, w: c.h, h: c.w },
          ]
        : [
            { x: host.x - g - c.w, y: host.rot === 0 ? host.y : host.y + host.h - c.h, w: c.w, h: c.h },
            { x: host.x + host.w + g, y: host.rot === 0 ? host.y : host.y + host.h - c.h, w: c.w, h: c.h },
          ];
      const tries = FRONT_FIRST.includes(host.kind) ? [front, ...flanks] : [...flanks, front];
      const box = tries.find((b) => free(ctx, b));
      if (!box) continue;
      usedHosts.add(host);
      placed = mk(c, box, host.rot);
      ctx.placed.push(placed);
    } else if (c.spot === 'corner') {
      const m = 0.15;
      const corners: Rect[] = [
        { x: inner.x + m, y: inner.y + m, w: c.w, h: c.h },
        { x: inner.x + inner.w - c.w - m, y: inner.y + m, w: c.w, h: c.h },
        { x: inner.x + m, y: inner.y + inner.h - c.h - m, w: c.w, h: c.h },
        { x: inner.x + inner.w - c.w - m, y: inner.y + inner.h - c.h - m, w: c.w, h: c.h },
      ];
      const start = hash(c.id + room.id) % 4;
      const box = [0, 1, 2, 3].map((i) => corners[(start + i) % 4]).find((b) => free(ctx, b));
      if (!box) continue;
      placed = mk(c, box);
      ctx.placed.push(placed);
    } else if (c.spot === 'wall') {
      for (const side of wallsBy(ctx)) {
        if (wallLen(inner, side) < c.w + 1) continue;
        placed = placeOnWall(ctx, 'decor', side, c.w, c.h, hash(c.id + room.id) % 2 ? 'start' : 'end', { item: c.id });
        if (placed) break;
      }
    }
    if (placed) {
      count++;
      perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + 1);
    }
  }
  return { under, over };
}

/** Garden pieces from the catalog on the lawn: bench, bird bath, lanterns, swing, scaled to the lawn. */
function yardDecor(taken: Furniture[], open: OpenSpace[]): Furniture[] {
  const out: Furniture[] = [];
  for (const o of open) {
    if (o.kind !== 'lawn') continue;
    const max = Math.min(7, Math.floor((o.w * o.h) / 70));
    const items = CATALOG.filter((c) => c.spot === 'yard').sort((a, b) => a.priority - b.priority || hash(a.id + o.x) - hash(b.id + o.x));
    for (const c of items) {
      if (out.length >= max) break;
      const horiz = o.w >= o.h;
      const [w, h] = horiz ? [c.w, c.h] : [c.h, c.w];
      if (w > o.w - 1 || h > o.h - 1) continue;
      let done = false;
      for (let dy = 0.5; dy + h <= o.h - 0.5 && !done; dy += 0.5)
        for (let dx = 0.5; dx + w <= o.w - 0.5 && !done; dx += 0.5) {
          const box = { x: o.x + (horiz ? dx : o.w - w - dx), y: o.y + dy, w, h };
          const pad = { x: box.x - 0.6, y: box.y - 0.6, w: box.w + 1.2, h: box.h + 1.2 };
          if ([...taken, ...out].some((t) => overlapsRect(pad, t))) continue;
          out.push({ kind: 'decor', item: c.id, ...box, rot: horiz ? 0 : 90 });
          done = true;
        }
    }
  }
  return out;
}

const POT = 1.5;

/** Flower pots: a pair either side of the main door, outside, and one in each free corner of the lawn. */
function planters(taken: Furniture[], open: OpenSpace[], entry?: Door, building?: Rect, plot?: { W: number; D: number }): Furniture[] {
  const pots: Furniture[] = [];
  const free = (r: Rect) =>
    (!plot || (r.x >= 0.2 && r.y >= 0.2 && r.x + r.w <= plot.W - 0.2 && r.y + r.h <= plot.D - 0.2)) &&
    (!building || !overlapsRect(r, building)) &&
    ![...taken, ...pots].some((t) => overlapsRect(r, { x: t.x - 0.3, y: t.y - 0.3, w: t.w + 0.6, h: t.h + 0.6 }));
  const add = (x: number, y: number) => {
    const r = { kind: 'planter' as const, x, y, w: POT, h: POT, rot: 0 as const };
    if (free(r)) pots.push(r);
  };
  if (entry && building) {
    const off = entry.width / 2 + 0.9;
    if (entry.orientation === 'h') {
      const top = Math.abs(entry.y - building.y) < Math.abs(entry.y - (building.y + building.h));
      const y = top ? building.y - POT - 0.3 : building.y + building.h + 0.3;
      add(entry.x - off - POT, y);
      add(entry.x + off, y);
    } else {
      const left = Math.abs(entry.x - building.x) < Math.abs(entry.x - (building.x + building.w));
      const x = left ? building.x - POT - 0.3 : building.x + building.w + 0.3;
      add(x, entry.y - off - POT);
      add(x, entry.y + off);
    }
  }
  for (const o of open)
    if (o.kind === 'lawn' && o.w >= 6 && o.h >= 6) {
      const m = 0.6;
      for (const [x, y] of [
        [o.x + m, o.y + m],
        [o.x + o.w - POT - m, o.y + o.h - POT - m],
        [o.x + m, o.y + o.h - POT - m],
        [o.x + o.w - POT - m, o.y + m],
      ]) {
        if (pots.filter((p) => p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h).length >= 2) break;
        add(x, y);
      }
    }
  return pots;
}

function overlapsRect(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
