import { WALL, type Furniture, type Layout, type RoomType } from '@/lib/schema';
import { CATALOG_BY_ID, type Shape } from '@/lib/catalog/items';
import { interior } from '@/lib/solver/furniture';
import type { Block, Rect } from './engine';

/**
 * One floor of a home (a family house, or a flat inside a tower) as 3D pieces: floors, cut-away
 * walls with door gaps and glazed windows, and furniture. Plans are in feet; `place` maps them
 * into the drawing (unchanged for a house; scaled to metres and moved into the flat for a tower).
 */

export const FLOOR: Record<RoomType, string> = {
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

type Colors = readonly [string, string, string];
const BED: [number, Colors] = [1.8, ['#d9c9b4', '#cbb9a2', '#f7f1e8']];
const WOOD: Colors = ['#a87c55', '#94694a', '#c19a72'];
const STONE: [number, Colors] = [3, ['#cfc8bd', '#bdb5a8', '#ebe6dd']];
const WHITE: Colors = ['#e4e1da', '#d3cfc6', '#fbfaf7'];
const DARK_WOOD: Colors = ['#8f6a4a', '#7c5b3f', '#a98262'];
/** Height (ft) and colours of each piece of furniture. */
const FURN: Partial<Record<Furniture['kind'], [number, Colors]>> = {
  bed_king: BED,
  bed_queen: BED,
  bed_single: BED,
  nightstand: [1.8, WOOD],
  wardrobe: [4.2, DARK_WOOD],
  sofa3: [2.4, ['#b5704f', '#a1603f', '#c98a68']],
  sofa2: [2.4, ['#b5704f', '#a1603f', '#c98a68']],
  armchair: [2.4, ['#7f9479', '#6d8267', '#97ab90']],
  coffee_table: [1.3, WOOD],
  tv_unit: [1.8, ['#5a4a3e', '#4b3d33', '#6e5c4e']],
  dining_table: [2.4, WOOD],
  counter: STONE,
  sink_kitchen: STONE,
  hob: STONE,
  fridge: [4.2, ['#d6d8d8', '#c4c6c6', '#eef0f0']],
  wc: [1.4, WHITE],
  basin: [2.6, WHITE],
  shower: [0.3, ['#cfdcdd', '#bfcdce', '#dfe9ea']],
  desk: [2.4, WOOD],
  chair: [1.6, WOOD],
  bookshelf: [4.2, DARK_WOOD],
  pooja_unit: [3, ['#c98b3c', '#b3782f', '#e0a854']],
  shelves: [3.6, ['#9a7656', '#866447', '#b18e6d']],
  washing_machine: [2.8, WHITE],
  utility_sink: STONE,
  car: [2.3, ['#7a4a35', '#683e2c', '#94604a']],
  decor: [1.2, ['#c9b79c', '#b8a68b', '#ddd0bb']],
};

/** Height (ft) of each catalog symbol family in 3D. */
const DECOR_H: Record<Shape, number> = {
  pot: 1.8, plant: 4, vase: 2, bowl: 0.4, rug: 0.06, rug_round: 0.06, lamp: 5, side_table: 1.8, round_table: 2.4, cabinet: 3.5,
  shelf: 5, chest: 3, bench: 1.6, stool: 1.5, ottoman: 1.6, beanbag: 1.6, basket: 1.2, screen: 5.5, aquarium: 4, piano: 4,
  console: 2.6, mirror: 5.5, crib: 3, swing: 4, birdbath: 2.5, umbrella: 6, lantern: 1.6, rack: 4, bin: 1.6,
};
/** A catalog tint as the three faces of a block: two darker sides and the tint on top. */
function shades(hex: string): Colors {
  const n = parseInt(hex.slice(1), 16);
  const f = (k: number) => '#' + [16, 8, 0].map((sh) => Math.round(((n >> sh) & 255) * k).toString(16).padStart(2, '0')).join('');
  return [f(0.9), f(0.82), hex];
}

const WALL_C: Colors = ['#efe4d4', '#dccbb5', '#3b2f27'];
const GLASS: Colors = ['#bcd6da', '#a9c6cb', '#5b7a80'];

/** One storey, floor to floor, and the slab between two, ft. */
export const STOREY = 10;
const SLAB = 0.7;
const SLAB_C: Colors = ['#cdbda8', '#bba98f', '#ddd0bd'];

const STEP: Colors = ['#a58a6c', '#927858', '#ecdcc2'];

/** The two flights and the landing of a stair, as on the plan (StairSymbol): up the first, back along the second. */
function stairParts(room: Rect, building: Rect) {
  const r = interior(room, building);
  const horiz = r.w >= r.h;
  const L = horiz ? r.w : r.h;
  const S = horiz ? r.h : r.w;
  const landing = Math.min(S / 2 + 0.2, L * 0.35);
  const flight = L - landing;
  const n = Math.max(3, Math.floor(flight / 0.85));
  const tread = flight / n;
  const at = (a: number, len: number, c: number, wide: number): Rect => (horiz ? { x: r.x + a, y: r.y + c, w: len, h: wide } : { x: r.x + c, y: r.y + a, w: wide, h: len });
  const steps = (c: number) => Array.from({ length: n }, (_, i) => at(i * tread, tread, c, S / 2 - 0.1));
  return { n, first: steps(0), second: steps(S / 2 + 0.1).reverse(), landing: at(flight, landing, 0, S) };
}

/** Plan feet to drawing units: x' = ox + x * sx, y' = oy + y * sy, heights * sz. */
export interface Place {
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  sz: number;
}
export const SAME: Place = { ox: 0, oy: 0, sx: 1, sy: 1, sz: 1 };

export interface HomeScene {
  slabs: Block[]; // what a raised floor stands on; drawn first
  floors: { key: string; r: Rect; fill: string; room?: string }[];
  blocks: Block[];
  cars: Block[]; // outside the house, on the ground
  greens: { x: number; y: number; r: number; h: number; start: number }[];
  outside: Rect[]; // balconies, beyond the building's own rectangle
  labels: { key: string; x: number; y: number; z: number; text: string }[];
}

/**
 * @param wallH cut-away wall height, ft
 * @param t0 when this home starts to build (s), so several flats can follow each other
 * @param site include the car, trees and shrubs outside the house
 * @param lift height of this floor above the ground, ft: an upper floor standing on the storeys below
 * @param furniture leave out to see the rooms empty
 * @param stairs whether the stair goes on up from this floor, or only down
 */
export function homeScene(l: Layout, floorIdx: number, { place = SAME, wallH = 4.5, t0 = 0, site = true, key = 'h', lift = 0, furniture = true, stairs = floorIdx < l.floors.length - 1 ? 'up' : 'down' }: { place?: Place; wallH?: number; t0?: number; site?: boolean; key?: string; lift?: number; furniture?: boolean; stairs?: 'up' | 'down' } = {}): HomeScene {
  const floor = l.floors[floorIdx] ?? l.floors[0];
  const B = l.building;
  const R = (r: Rect): Rect => ({ x: place.ox + r.x * place.sx, y: place.oy + r.y * place.sy, w: r.w * place.sx, h: r.h * place.sy });
  const ground = (z: number) => z * place.sz;
  const Z = (z: number) => ground(z + lift);
  const outdoors = site && (floorIdx === 0 || lift > 0);
  const blocks: Block[] = [];
  const cars: Block[] = [];
  const span = Math.max(B.w, B.h) || 1;

  // Walls, cut into short pieces so they sort correctly; doors leave gaps, outside windows show glass.
  const seen = new Set<string>();
  const onEdge = (o: 'h' | 'v', at: number) => (o === 'h' ? Math.abs(at - B.y) < 0.3 || Math.abs(at - (B.y + B.h)) < 0.3 : Math.abs(at - B.x) < 0.3 || Math.abs(at - (B.x + B.w)) < 0.3);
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
      const door = hit(floor.doors);
      if (door && door.kind !== 'sliding') continue;
      const r = R(o === 'h' ? { x: s, y: at - th / 2, w: e - s, h: th } : { x: at - th / 2, y: s, w: th, h: e - s });
      const start = t0 + 0.2 + ((o === 'h' ? c - B.x : at - B.x) / span) * 0.35 + ((o === 'h' ? at - B.y : c - B.y) / span) * 0.35;
      if (door) blocks.push({ key: `${key}${k}d`, r, z0: Z(0), z1: Z(wallH), colors: GLASS, start, grow: 0.8, opacity: 0.45 });
      else if (ext && hit(floor.windows)) {
        blocks.push({ key: `${key}${k}s`, r, z0: Z(0), z1: Z(2.4), colors: WALL_C, start, grow: 0.8 });
        blocks.push({ key: `${key}${k}g`, r, z0: Z(2.4), z1: Z(wallH), colors: GLASS, start, grow: 0.8, opacity: 0.7 });
      } else blocks.push({ key: `${key}${k}`, r, z0: Z(0), z1: Z(wallH), colors: WALL_C, start, grow: 0.8 });
    }
  };
  for (const r of floor.rooms) {
    addEdge('h', r.y, r.x, r.x + r.w);
    addEdge('h', r.y + r.h, r.x, r.x + r.w);
    addEdge('v', r.x, r.y, r.y + r.h);
    addEdge('v', r.x + r.w, r.y, r.y + r.h);
  }

  // Balconies: a slab outside the wall with a waist-high glass railing, in short pieces like the walls.
  const balconies = floor.balconies ?? [];
  balconies.forEach((b, i) => {
    const th = 0.2;
    const rail = (r: Rect, n: string) => blocks.push({ key: `${key}b${i}${n}`, r: R(r), z0: Z(0), z1: Z(2.8), colors: GLASS, start: t0 + 0.9, grow: 0.5, opacity: 0.6 });
    for (let s = 0; s < b.w - 0.05; s += 1) for (const [y, n, wall] of [[b.y, 't', 'S'], [b.y + b.h - th, 'b', 'N']] as const) if (b.side !== wall) rail({ x: b.x + s, y, w: Math.min(1, b.w - s), h: th }, `${n}${s}`);
    for (let s = 0; s < b.h - 0.05; s += 1) for (const [x, n, wall] of [[b.x, 'l', 'E'], [b.x + b.w - th, 'r', 'W']] as const) if (b.side !== wall) rail({ x, y: b.y + s, w: th, h: Math.min(1, b.h - s) }, `${n}${s}`);
  });

  const rugs: HomeScene['floors'] = [];
  // Stairs. Going up: solid steps, one flight to the landing and one back.
  // Going down: the steps seen from above, darker the lower they are.
  for (const s of floor.rooms.filter((r) => r.type === 'staircase')) {
    const { n, first, second, landing } = stairParts(s, B);
    if (stairs === 'up') {
      // Lowered like the walls, so that both flights fit under the cut: up to the landing, then back to the top.
      const rise = (wallH - 0.3) / (2 * n + 1);
      [...first, landing, ...second].forEach((r, i) => blocks.push({ key: `${key}st${s.id}${i}`, r: R(r), z0: Z(0), z1: Z(rise * (i + 1)), colors: STEP, start: t0 + 0.8 + i * 0.03, grow: 0.25 }));
    } else {
      const shade = (k: number) => '#' + [0xd6, 0xc8, 0xb4].map((v) => Math.round(v * (1 - 0.55 * k)).toString(16).padStart(2, '0')).join('');
      [...second].reverse().concat([landing], [...first].reverse()).forEach((r, i) => rugs.push({ key: `${key}st${s.id}${i}`, r: R(r), fill: shade(i / (2 * n)) }));
    }
  }

  // Furniture inside, and the car outside (a body and a smaller glass cabin).
  const things = [...(furniture ? floor.furniture : []), ...(outdoors ? l.site.filter((f) => f.kind === 'car') : [])];
  things.forEach((f, i) => {
    const spec = FURN[f.kind];
    if (!spec) return;
    const start = t0 + 1 + (i % 14) * 0.05;
    if (f.kind === 'car') {
      cars.push({ key: `${key}f${i}`, r: R(f), z0: ground(0.4), z1: ground(2.3), colors: spec[1], start, grow: 0.5 });
      const long = f.w > f.h;
      const ins = (a: number, len: number, k: number) => [a + len * k, len * (1 - 2 * k)] as const;
      const [x, w] = ins(f.x, f.w, long ? 0.24 : 0.08);
      const [y, h] = ins(f.y, f.h, long ? 0.08 : 0.24);
      cars.push({ key: `${key}f${i}c`, r: R({ x, y, w, h }), z0: ground(2.3), z1: ground(3.9), colors: ['#9fb3bd', '#8aa0ab', '#4e5a66'], start: start + 0.2, grow: 0.4 });
      return;
    }
    if (f.kind === 'decor') {
      const c = CATALOG_BY_ID.get(f.item ?? '');
      if (c && (c.shape === 'rug' || c.shape === 'rug_round')) {
        // Rugs lie on the floor, under whatever stands on them.
        rugs.push({ key: `${key}rug${i}`, r: R(f), fill: c.tint });
        return;
      }
      if (c) {
        // Pieces that sit on a table, desk or nightstand start at its top.
        const host = c.spot === 'on' ? floor.furniture.find((h) => h !== f && h.kind !== 'decor' && f.x >= h.x - 0.1 && f.y >= h.y - 0.1 && f.x + f.w <= h.x + h.w + 0.1 && f.y + f.h <= h.y + h.h + 0.1) : undefined;
        const base = host ? Math.min(FURN[host.kind]?.[0] ?? 0, wallH - 0.6) : 0;
        const tall = c.spot === 'on' ? Math.min(DECOR_H[c.shape], 1.5) : DECOR_H[c.shape];
        blocks.push({ key: `${key}f${i}`, r: R(f), z0: Z(base), z1: Z(Math.min(base + tall, wallH - 0.2)), colors: shades(c.tint), start: start + 0.25, grow: 0.4 });
        return;
      }
    }
    blocks.push({ key: `${key}f${i}`, r: R(f), z0: Z(0), z1: Z(Math.min(spec[0], wallH - 0.3)), colors: spec[1], start, grow: 0.45 });
  });

  const greens = (outdoors ? l.site.filter((f) => f.kind === 'tree' || f.kind === 'shrub' || f.kind === 'planter') : []).map((g, i) => {
    const big = g.kind === 'tree';
    const rr = big ? Math.max(1.6, Math.min(g.w, g.h) / 2) : Math.max(0.7, Math.min(g.w, g.h) / 2);
    const c = R({ x: g.x + g.w / 2, y: g.y + g.h / 2, w: 0, h: 0 });
    return { x: c.x, y: c.y, r: rr * place.sx, h: ground(big ? 6 : 1.2), start: t0 + 1.4 + (i % 10) * 0.08 };
  });

  return {
    slabs: lift > 0 ? [{ x: B.x - WALL.ext / 2, y: B.y - WALL.ext / 2, w: B.w + WALL.ext, h: B.h + WALL.ext }, ...balconies].map((r, i) => ({ key: `${key}slab${i}`, r: R(r), z0: Z(-SLAB), z1: Z(0), colors: SLAB_C })) : [],
    floors: [{ key: `${key}fp`, r: R(B), fill: '#d9c7ad' }, ...floor.rooms.map((r) => ({ key: `${key}${r.id}`, r: R(r), fill: FLOOR[r.type] ?? '#e6d6bf', room: r.id })), ...balconies.map((b, i) => ({ key: `${key}bal${i}`, r: R(b), fill: '#d9d5c8' })), ...rugs],
    blocks,
    cars,
    greens,
    outside: balconies.map(R),
    labels: floor.rooms
      .filter((r) => r.area >= 60 && r.type !== 'hallway')
      .map((r) => {
        const c = R({ x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 });
        return { key: `${key}l${r.id}`, x: c.x, y: c.y, z: Z(wallH + 0.6), text: r.label.replace(/\s*\(.*\)/, '').toUpperCase() };
      }),
  };
}

/** The four outside walls: along x or y, where they stand, and from where to where. */
const outline = (B: Rect) =>
  [
    ['h', B.y, B.x, B.x + B.w],
    ['h', B.y + B.h, B.x, B.x + B.w],
    ['v', B.x, B.y, B.y + B.h],
    ['v', B.x + B.w, B.y, B.y + B.h],
  ] as const;

/** A whole storey from outside, under the floor being looked at: walls with windows and doors, and its balconies. */
export function storeyShell(l: Layout, floorIdx: number, { t0 = 0, grow = 0 } = {}): { slabs: Block[]; walls: Block[]; balconies: Block[] } {
  const key = `s${floorIdx}`;
  const floor = l.floors[floorIdx];
  const lift = floorIdx * STOREY;
  const top = lift + STOREY - SLAB;
  const walls: Block[] = [];
  const th = WALL.ext;
  const wall: Colors = [WALL_C[0], WALL_C[1], WALL_C[1]]; // no dark cut line: these walls are whole
  for (const [o, at, from, to] of outline(l.building)) {
    const add = (a: number, b: number, z0: number, z1: number, colors: Colors) => {
      if (b - a > 0.02) walls.push({ key: `${key}${o}${at}:${walls.length}`, r: o === 'h' ? { x: a, y: at - th / 2, w: b - a, h: th } : { x: at - th / 2, y: a, w: th, h: b - a }, z0, z1, colors, start: t0 + 0.1, grow });
    };
    const here = (d: { x: number; y: number; orientation: 'h' | 'v' }) => d.orientation === o && Math.abs((o === 'h' ? d.y : d.x) - at) < 0.7;
    const openings = [
      ...floor.doors.filter(here).map((d) => ({ d, sill: 0, fill: d.kind === 'sliding' ? GLASS : DARK_WOOD })),
      ...floor.windows.filter(here).map((d) => ({ d, sill: 2.6, fill: GLASS })),
    ]
      .map(({ d, ...x }) => ({ ...x, c: o === 'h' ? d.x : d.y, w: d.width }))
      .sort((a, b) => a.c - b.c);
    // Wall up to each opening; then its sill, the opening, and the wall over it.
    let s = from;
    for (const { c, w, sill, fill } of openings) {
      const a = Math.max(s, c - w / 2);
      const b = Math.min(to, c + w / 2);
      if (b <= a) continue;
      add(s, a, lift, top, wall);
      if (sill) add(a, b, lift, lift + sill, wall);
      add(a, b, lift + sill, lift + 7, fill);
      add(a, b, lift + 7, top, wall);
      s = b;
    }
    add(s, to, lift, top, wall);
  }
  const up = homeScene({ ...l, floors: [{ ...floor, rooms: [], furniture: [] }] }, 0, { site: false, lift, key, t0: grow ? t0 - 0.5 : -1 });
  return { slabs: up.slabs.map((b) => ({ ...b, start: t0 })), walls, balconies: up.blocks };
}

/** Whether a floor is an open terrace round the stair (the planner had no rooms left to put there). */
export const isTerrace = (l: Layout, floorIdx: number) => !!l.floors[floorIdx]?.rooms.some((r) => r.id.startsWith('terrace-'));
/** How many storeys of the house have rooms: the terrace is on top of them. */
export const roofLevel = (l: Layout) => {
  const k = l.floors.findIndex((_, i) => isTerrace(l, i));
  return k > 0 ? k : l.floors.length;
};

const PARAPET = 3;
const CABIN = 8;
const WHOLE: Colors = [WALL_C[0], WALL_C[1], '#d6c8b4'];

/** The flat roof of a house: a terrace with a parapet, and over the stair a cabin with a door and the water tank. */
export function roofScene(l: Layout, t0 = 0): { rim: Block[]; cabin: Block[]; door?: Block; top: Block[] } {
  const B = l.building;
  const level = roofLevel(l);
  const z = level * STOREY;
  const th = WALL.ext;
  const stair = l.floors[level - 1]?.rooms.find((r) => r.type === 'staircase');
  const start = t0 + 0.1;
  const rim: Block[] = [];
  for (const [o, at, from, to] of outline(B)) {
    const add = (a: number, b: number) => {
      if (b - a > 0.02) rim.push({ key: `rim${o}${at}:${a}`, r: o === 'h' ? { x: a, y: at - th / 2, w: b - a, h: th } : { x: at - th / 2, y: a, w: th, h: b - a }, z0: z, z1: z + PARAPET, colors: WHOLE, start, grow: 0.4 });
    };
    // The cabin's own wall stands where the stair is on the outside wall.
    const [p, q, lo, hi] = !stair ? [NaN, NaN, 0, 0] : o === 'h' ? [stair.y, stair.y + stair.h, stair.x, stair.x + stair.w] : [stair.x, stair.x + stair.w, stair.y, stair.y + stair.h];
    if (Math.abs(p - at) < 0.3 || Math.abs(q - at) < 0.3) {
      add(from, lo);
      add(hi, to);
    } else add(from, to);
  }
  if (!stair) return { rim, cabin: [], top: [] };
  // The door opens to the side with the most terrace in front of it.
  const gaps = { N: stair.y - B.y, S: B.y + B.h - stair.y - stair.h, W: stair.x - B.x, E: B.x + B.w - stair.x - stair.w };
  const side = (Object.keys(gaps) as (keyof typeof gaps)[]).sort((a, b) => gaps[b] - gaps[a])[0];
  const cx = stair.x + stair.w / 2 - 1.5;
  const cy = stair.y + stair.h / 2 - 1.5;
  const leaf = { N: { x: cx, y: stair.y - 0.3, w: 3, h: 0.3 }, S: { x: cx, y: stair.y + stair.h, w: 3, h: 0.3 }, W: { x: stair.x - 0.3, y: cy, w: 0.3, h: 3 }, E: { x: stair.x + stair.w, y: cy, w: 0.3, h: 3 } }[side];
  const tank = Math.min(5, Math.min(stair.w, stair.h) - 2);
  return {
    rim,
    cabin: [{ key: 'cabin', r: { x: stair.x, y: stair.y, w: stair.w, h: stair.h }, z0: z, z1: z + CABIN, colors: WHOLE, start: start + 0.2, grow: 0.5 }],
    door: gaps[side] > 2 ? { key: 'cabindoor', r: leaf, z0: z, z1: z + 6.8, colors: DARK_WOOD, start: start + 0.7 } : undefined,
    top: [
      { key: 'cabinroof', r: { x: stair.x - 0.5, y: stair.y - 0.5, w: stair.w + 1, h: stair.h + 1 }, z0: z + CABIN, z1: z + CABIN + 0.5, colors: ['#bfae97', '#ad9b82', '#f3eadc'], start: start + 0.7 },
      { key: 'tank', r: { x: stair.x + (stair.w - tank) / 2, y: stair.y + (stair.h - tank) / 2, w: tank, h: tank }, z0: z + CABIN + 0.5, z1: z + CABIN + 4, colors: ['#5d6b73', '#4f5b63', '#75848c'], start: start + 0.8, grow: 0.3 },
    ],
  };
}
