import type { Rect } from '../schema';
import { area, center, subtract, EPS } from '../solver/geometry';
import { slice, type SliceItem, type Strategy } from '../solver/slicing';
import { parkingPlan, parkingWhere, planProgram, type Program } from './program';
import { ZONES, type VenueBrief, type ZoneGroup, type ZoneType } from './types';
import { fireStair, guestStair, LANDING, LOBBY } from './stairs';

/**
 * The layout agent for food outlets (docs/phase-3-hospitality-plan.md, 3a.4): places the zones
 * of the space program on the site with the flow rules.
 *
 * The plan is drawn in a local frame, in feet: the guest road runs along the top (y = 0), x runs
 * across the frontage. `guestSide` says which compass side the top is.
 *
 * - On a plot, the outside comes first: parking, drop-off, outdoor seating and a service yard
 *   (with the gas bank) take strips along the plot edges; the building is the rectangle left.
 * - The kitchen and back of house form one block against the service entrance. Inside it, rows run
 *   one way from the service wall to the dining room: back of house and receiving, stores, prep,
 *   the hot line, then the pass and the dish return. The food flow is right by construction.
 * - The front of house fills the rest, cut with the home solver's slicing so each zone lands near
 *   where it belongs (entrance on the road, washrooms off the dining room).
 * - Several variants are tried; the one that passes the most flow checks, with the best shapes, wins.
 */

export interface VenueZone extends Rect {
  id: string;
  zone: ZoneType;
  label: string;
  group: ZoneGroup;
  /** Outside the building (site). */
  outside: boolean;
  /** 1: on the upper floor. Left out on the ground floor. */
  floor?: 1;
}

export interface VenueDoor {
  kind: 'guest' | 'service' | 'exit';
  x: number;
  y: number;
  /** Which edge of the building it sits on, in the local frame. */
  edge: 'top' | 'bottom' | 'left' | 'right';
  width: number;
}

export interface FlowCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface VenueLayout {
  plot: { W: number; D: number };
  building: Rect;
  zones: VenueZone[];
  doors: VenueDoor[];
  checks: FlowCheck[];
  /** The food route, as zone centres in order: receiving → stores → prep → hot line → pass → dining. */
  foodRoute: [number, number][];
  /** The dirty-dish route: dining → dishwashing. */
  dishRoute: [number, number][];
  /** Where the service side is, relative to the road: behind, or to the left or right. */
  service: 'back' | 'left' | 'right' | null;
  variant: string;
  score: number;
  /** The people the stairs are sized for. */
  stairPeople: number;
  /** The upper floor: a mezzanine over part of the front of house, or a full first floor. Its zones are in `zones` with floor 1. */
  upper: { kind: 'mezzanine' | 'first'; rect: Rect } | null;
}

type Rel = 'back' | 'left' | 'right';
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' } as const;
const RIGHT_OF = { N: 'E', E: 'S', S: 'W', W: 'N' } as const;

/** Where a compass side is, seen on a plan drawn with the guest road at the top. */
export function relSide(side: 'N' | 'E' | 'S' | 'W', guest: 'N' | 'E' | 'S' | 'W'): Rel | 'front' {
  if (side === guest) return 'front';
  if (side === OPP[guest]) return 'back';
  return side === RIGHT_OF[guest] ? 'right' : 'left';
}

/** Minimum short side of a zone, ft (a working minimum, not a rule). */
const MIN_SIDE: Partial<Record<ZoneType, number>> = { dining: 10, hot_line: 6, pass: 4, dishwash: 5, washroom_men: 5, washroom_women: 5, washroom_accessible: 5, staff_room: 6, private_dining: 9, bar: 6, parking: 9 };
const minSide = (z: ZoneType) => MIN_SIDE[z] ?? 4;

const KITCHEN_ROWS: ZoneType[][] = [
  ['pass', 'dishwash', 'packing'], // faces the dining room
  ['hot_line', 'tandoor', 'bakery'],
  ['prep', 'prep_veg', 'prep_nonveg'],
  ['cold_store', 'dry_store'], // next to receiving
];
const BACK_ORDER: ZoneType[] = ['receiving', 'garbage', 'gas_bank', 'electrical', 'office', 'staff_toilet', 'staff_room', 'rider_waiting'];

interface Variant {
  frontStrategy: Strategy;
  blockAt: 0 | 1; // which end of the service wall the kitchen block sits at, when it does not span it
  receivingAt: 0 | 1; // which end of the service wall receiving sits at
  entranceAway: boolean; // entrance away from the kitchen side, or centred
  fireAt?: 'left' | 'right'; // the side wall the second stair runs along
}

interface Build {
  layout: VenueLayout;
  canon: Map<string, number>; // zone id → distance from the dining-facing edge of the kitchen block (row order)
}

const label = (z: ZoneType) => ZONES[z].label;

function zone(id: string, z: ZoneType, r: Rect, outside = false): VenueZone {
  return { id, zone: z, label: label(z), group: ZONES[z].group, outside, x: round1(r.x), y: round1(r.y), w: round1(r.w), h: round1(r.h) };
}
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Shares of a length in proportion to areas, each at least its minimum where the length allows. */
function shares(len: number, areas: number[], min: number | number[]): number[] {
  const mins = Array.isArray(min) ? min : areas.map(() => min);
  const total = areas.reduce((s, a) => s + a, 0) || 1;
  let w = areas.map((a) => (len * a) / total);
  const minSum = mins.reduce((s, m) => s + m, 0);
  // Too short for every minimum: share the shortfall in proportion to the minimums.
  if (minSum > len) return Array.isArray(min) ? mins.map((m) => (m * len) / minSum) : w;
  for (let pass = 0; pass < 5; pass++) {
    const low = w.map((x, i) => x < mins[i] - 1e-6);
    const need = w.reduce((s, x, i) => s + (low[i] ? mins[i] - x : 0), 0);
    if (need <= 1e-6) break;
    const rest = w.reduce((s, x, i) => s + (low[i] ? 0 : x - mins[i]), 0) || 1;
    w = w.map((x, i) => (low[i] ? mins[i] : x - (need * (x - mins[i])) / rest));
  }
  return w;
}

/** Cut a band into pieces along x (or along y for a column), in order, in proportion to their areas. */
function strip(r: Rect, items: { id: string; area: number }[], min: number | number[] = 3, column = false): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const w = shares(column ? r.h : r.w, items.map((i) => i.area), min);
  let at = column ? r.y : r.x;
  items.forEach((i, k) => {
    out.set(i.id, column ? { x: r.x, y: at, w: r.w, h: w[k] } : { x: at, y: r.y, w: w[k], h: r.h });
    at += w[k];
  });
  return out;
}

function build(b: VenueBrief, pr: Program, v: Variant): Build {
  const W = b.site.width;
  const D = b.site.depth;
  const onPlot = b.site.kind === 'plot';
  const svc: Rel | null = b.site.serviceSide ? (relSide(b.site.serviceSide, b.site.guestSide) as Rel) : null;
  const ground = pr.zones.filter((x) => !x.floor);
  const sqft = (z: ZoneType) => ground.filter((x) => x.zone === z).reduce((s, x) => s + x.sqft, 0);
  const has = (z: ZoneType) => sqft(z) > 0;
  const zones: VenueZone[] = [];
  const dines = pr.seats > 0;

  // ── The site: strips along the plot edges.
  let B: Rect = { x: 0, y: 0, w: W, h: D };
  const gasOutside = onPlot && has('gas_bank');
  if (onPlot) {
    const park = sqft('parking');
    const drop = sqft('drop_off');
    const out = sqft('outdoor_seating');
    const yard = has('service_yard') || gasOutside ? Math.max(sqft('service_yard'), 60) + (gasOutside ? sqft('gas_bank') : 0) : 0;
    const where = parkingWhere(b);
    const cut = (edge: 'top' | 'bottom' | 'left' | 'right', depth: number): Rect => {
      const d = Math.min(depth, (edge === 'top' || edge === 'bottom' ? B.h : B.w) * 0.6);
      let r: Rect;
      if (edge === 'top') ((r = { x: B.x, y: B.y, w: B.w, h: d }), (B = { ...B, y: B.y + d, h: B.h - d }));
      else if (edge === 'bottom') ((r = { x: B.x, y: B.y + B.h - d, w: B.w, h: d }), (B = { ...B, h: B.h - d }));
      else if (edge === 'left') ((r = { x: B.x, y: B.y, w: d, h: B.h }), (B = { ...B, x: B.x + d, w: B.w - d }));
      else ((r = { x: B.x + B.w - d, y: B.y, w: d, h: B.h }), (B = { ...B, w: B.w - d }));
      return r;
    };
    // Split a strip along its length into named parts in proportion to their areas.
    const fill = (r: Rect, parts: [string, ZoneType, number][]) => {
      const live = parts.filter((p) => p[2] > 0);
      const total = live.reduce((s, p) => s + p[2], 0) || 1;
      let at = 0;
      const along = r.w >= r.h;
      for (const [id, z, a] of live) {
        const f = a / total;
        const piece = along ? { x: r.x + at * r.w, y: r.y, w: f * r.w, h: r.h } : { x: r.x, y: r.y + at * r.h, w: r.w, h: f * r.h };
        at += f;
        zones.push(zone(id, z, piece, true));
      }
    };
    // The gas bank sits at the yard's end nearest the hot line (the end away from receiving).
    const yardParts = (): [string, ZoneType, number][] => {
      const parts: [string, ZoneType, number][] = [
        ['service_yard', 'service_yard', Math.max(sqft('service_yard'), 60)],
        ...(gasOutside ? ([['gas_bank', 'gas_bank', sqft('gas_bank')]] as [string, ZoneType, number][]) : []),
      ];
      return svc === 'back' && v.receivingAt === 1 ? parts.reverse() : parts;
    };
    // Parking rows need their real depth: bays plus a drive aisle (none beside the road, where cars nose in).
    const cars = pr.parking.cars;
    const bikes = pr.parking.twoWheelers;
    if (park && where === 'front') fill(cut('top', parkingPlan(B.w, cars, bikes, true).depth), [['parking', 'parking', park]]);
    // Then a strip in front of the building: outdoor seating and the drop-off.
    const frontParts: [string, ZoneType, number][] = [];
    if (out) frontParts.push(['outdoor_seating', 'outdoor_seating', out]);
    if (drop) frontParts.push(['drop_off', 'drop_off', drop]);
    if (frontParts.length) {
      const a = frontParts.reduce((s, p) => s + p[2], 0);
      fill(cut('top', Math.max(8, a / B.w)), v.entranceAway ? frontParts : [...frontParts].reverse());
    }
    // Side or back parking; the service yard on the service side.
    const parkSide: 'left' | 'right' = svc === 'right' ? 'left' : 'right';
    if (park && where === 'side') fill(cut(parkSide, parkingPlan(B.h, cars, bikes, false).depth), [['parking', 'parking', park]]);
    // Back parking takes the plot's back edge; the service yard then sits between it and the building.
    if (park && where === 'back') fill(cut('bottom', parkingPlan(B.w, cars, bikes, false).depth), [['parking', 'parking', park]]);
    if (yard && svc) {
      const edge = svc === 'back' ? 'bottom' : svc;
      const len = edge === 'bottom' ? B.w : B.h;
      fill(cut(edge, Math.max(6, yard / len)), yardParts());
    }
  }

  // ── The second stair: a strip along a side wall, full depth. The stair is at the back, as far from the
  // guests' stair as it can be, and its own passage runs from it to a door on the road. The rest is
  // planned in what is left of the building.
  const whole = B;
  if (v.fireAt) {
    const { w, len } = fireStair(b, B.h, pr.stairPeople);
    const x = v.fireAt === 'left' ? B.x : B.x + B.w - w;
    const l = Math.min(len, B.h);
    zones.push(zone('fire_stair', 'fire_stair', { x, y: B.y + B.h - l, w, h: l }));
    if (B.h - l > 0.5) zones.push(zone('fire_exit', 'fire_exit', { x, y: B.y, w, h: B.h - l }));
    B = { ...B, x: v.fireAt === 'left' ? B.x + w : B.x, w: B.w - w };
  }

  // The guests' stair, at its real size, and the depth of front of house it needs.
  const guest = has('stair') ? guestStair(b, B.w, B.h, pr.stairPeople) : null;
  // (Never more than most of the building: in one too shallow for the stair, the check below says so.)
  const frontMin = guest ? Math.min(Math.max(12, guest.turned ? guest.h : guest.h + LANDING), Math.max(12, B.h * 0.65)) : 12;

  // ── The kitchen and back-of-house block, against the service wall.
  const orient: Rel = svc ?? 'back';
  const frontOnly = new Set<ZoneType>(dines ? [] : ['rider_waiting']);
  const backZones = ground.filter((z) => (ZONES[z.zone].group === 'kitchen' || ZONES[z.zone].group === 'back') && !(z.zone === 'gas_bank' && gasOutside) && !frontOnly.has(z.zone));
  // The block's rows give the service route directly (door → receiving → stores), so no separate corridor is drawn.
  const backItems = backZones.filter((z) => z.zone !== 'service_corridor').map((z) => ({ zone: z.zone, sqft: z.sqft }));
  const backArea = backItems.reduce((s, z) => s + z.sqft, 0);
  const spanMax = orient === 'back' ? B.w : B.h;
  const deepMax = Math.min((orient === 'back' ? B.h : B.w) * (dines ? 0.62 : 0.85), guest && orient === 'back' ? B.h - frontMin : Infinity);
  // Each kitchen row is as deep as its deepest room's equipment needs, and as long as its rooms' wall runs.
  const kitchenAll = backItems.filter((z) => ZONES[z.zone].group === 'kitchen');
  const bohAll = backItems.filter((z) => ZONES[z.zone].group === 'back');
  // A row keeps its rooms' equipment on one wall where the block is long enough; otherwise the rooms
  // with the most to gain fold onto two facing walls (deeper, shorter).
  const folded = new Set<ZoneType>();
  const fitLen = (z: ZoneType) => (folded.has(z) ? (pr.fit[z]?.len2 ?? pr.fit[z]?.len) : pr.fit[z]?.len) ?? 3;
  const fDepth = (z: ZoneType) => (folded.has(z) ? (pr.fit[z]?.depth2 ?? pr.fit[z]?.depth) : pr.fit[z]?.depth) ?? 0;
  const gain = (z: ZoneType) => (pr.fit[z] ? pr.fit[z]!.len - (pr.fit[z]!.len2 ?? pr.fit[z]!.len) : 0);
  const rowLen = (r: ZoneType[]) => r.reduce((s, z) => s + fitLen(z), 0);
  let packed = KITCHEN_ROWS.map((row) => row.filter((z) => kitchenAll.some((x) => x.zone === z))).filter((r) => r.length);
  for (const row of packed) for (const z of [...row].sort((p, q) => gain(q) - gain(p))) if (rowLen(row) > spanMax && pr.fit[z]?.len2) folded.add(z);
  // Short rows share a band (stores beside prep, prep beside the line), but the pass row stays apart so dish returns never meet the hot line.
  const passRow = (r: ZoneType[]) => r.some((z) => z === 'pass' || z === 'dishwash' || z === 'packing');
  for (let i = packed.length - 1; i >= 1; i--) {
    if (passRow(packed[i]) || passRow(packed[i - 1])) continue;
    if (rowLen(packed[i - 1]) + rowLen(packed[i]) <= spanMax) packed = [...packed.slice(0, i - 1), [...packed[i - 1], ...packed[i]], ...packed.slice(i + 1)];
  }
  const rowDepth = (r: ZoneType[]) => Math.max(4.5, ...r.map(fDepth));
  const rowsDeep = packed.reduce((s, r) => s + rowDepth(r), 0);
  // The back-of-house band is as deep as its rooms' equipment needs (receiving at least 5 ft).
  const hbNeed = bohAll.length ? Math.max(5.5, ...bohAll.map((z) => pr.fit[z.zone]?.depth ?? 0)) : 0;
  const across = orient === 'back' ? B.h : B.w;
  let ch: number;
  let cw: number;
  if (!dines) {
    // A delivery kitchen: the front is just the pickup counter and rider waiting; the kitchen gets the rest.
    const pickup = ground.filter((z) => frontOnly.has(z.zone)).reduce((t, z) => t + z.sqft, 0);
    ch = Math.max(12, across - Math.max(6, pickup / spanMax));
    cw = spanMax;
  } else {
    // Deep enough for back of house plus each kitchen row (deeper than usual if the equipment needs it,
    // keeping 12 ft for the dining room); wide enough for the longest row's equipment.
    const kArea = kitchenAll.reduce((s, z) => s + z.sqft, 0);
    const bohA = backArea - kArea;
    const cw0 = Math.max(...packed.map(rowLen), kArea / Math.max(rowsDeep, 1));
    const hb0 = bohA > 0 ? Math.max(hbNeed, bohA / cw0) : 0;
    const deepCap = Math.max(deepMax, Math.min(rowsDeep + hbNeed, across - (orient === 'back' ? frontMin : 12)));
    ch = Math.min(deepCap, Math.max(hb0 + rowsDeep, backArea / spanMax));
    cw = Math.min(spanMax, Math.max(cw0, backArea / ch));
    if (spanMax - cw < 8) cw = spanMax; // no sliver beside the kitchen
  }
  // R: the block in building coordinates.
  let R: Rect;
  if (orient === 'back') R = { x: v.blockAt === 0 ? B.x : B.x + B.w - cw, y: B.y + B.h - ch, w: cw, h: ch };
  else if (orient === 'right') R = { x: B.x + B.w - ch, y: B.y + B.h - cw, w: ch, h: cw };
  else R = { x: B.x, y: B.y + B.h - cw, w: ch, h: cw };
  // Canonical frame of the block: width cw along the service wall, depth ch from the dining edge (0) to the service wall (ch).
  const toB = (r: Rect): Rect => {
    if (orient === 'back') return { x: R.x + r.x, y: R.y + r.y, w: r.w, h: r.h };
    if (orient === 'right') return { x: R.x + r.y, y: R.y + r.x, w: r.h, h: r.w };
    return { x: R.x + R.w - r.y - r.h, y: R.y + r.x, w: r.h, h: r.w };
  };
  // Which canonical ends of the service wall lie on the building's outside walls.
  const outsideEnds = (() => {
    if (orient === 'back') return [R.x <= B.x + EPS ? 0 : -1, R.x + R.w >= B.x + B.w - EPS ? 1 : -1].filter((e) => e >= 0) as (0 | 1)[];
    return [1 as const]; // canonical x = cw is the back wall
  })();
  const hotEnd: 0 | 1 = outsideEnds.includes(v.receivingAt === 0 ? 1 : 0) ? (v.receivingAt === 0 ? 1 : 0) : (outsideEnds[0] ?? 1);
  const canon = new Map<string, number>();

  const backRow = backItems.filter((z) => ZONES[z.zone].group === 'back');
  const kitchen = backItems.filter((z) => ZONES[z.zone].group === 'kitchen');
  const bohArea = backRow.reduce((s, z) => s + z.sqft, 0);
  // The band takes its rooms' area where the rows leave depth for it, never less than its equipment needs.
  const hb = bohArea ? Math.min(ch * 0.45, Math.max(hbNeed, Math.min(bohArea / cw, ch - rowsDeep))) : 0;
  const hk = ch - hb;
  if (bohArea) {
    const order = BACK_ORDER.filter((z) => backRow.some((x) => x.zone === z));
    const a = (z: ZoneType) => backRow.find((x) => x.zone === z)!.sqft;
    // One band along the service wall: receiving, garbage and an inside gas bank at the door end, then the
    // staff rooms. Each room is as long as its equipment needs (receiving at least 5 ft for a trolley).
    const door: ZoneType[] = order.filter((z) => z === 'receiving' || z === 'garbage' || z === 'gas_bank' || z === 'electrical');
    const rest: ZoneType[] = order.filter((z) => !door.includes(z));
    const minOf = (z: ZoneType) => Math.max(z === 'receiving' ? 5 : z === 'electrical' ? 3 : 3.5, (pr.fit[z]?.depth ?? 0) <= hb + 0.01 ? (pr.fit[z]?.len ?? 0) : (pr.fit[z]?.len2 ?? pr.fit[z]?.len ?? 0));
    // One strip along the wall when every room gets its minimum length; otherwise the door end is a
    // strip (receiving at the very end, the gas bank as long as its cylinders) and the staff rooms share the rest.
    const all = v.receivingAt === 0 ? [...door, ...rest] : [...door, ...rest].reverse();
    let placed: Map<string, Rect>;
    if (all.reduce((t, z) => t + minOf(z), 0) <= cw) placed = strip({ x: 0, y: hk, w: cw, h: hb }, all.map((z) => ({ id: z as string, area: a(z) })), all.map(minOf));
    else {
      const doorSeq = v.receivingAt === 0 ? door : [...door].reverse();
      const doorW = Math.min(cw * (rest.length ? 0.6 : 1), Math.max(door.reduce((t, z) => t + minOf(z), 0), door.reduce((t, z) => t + a(z), 0) / hb));
      const doorRect: Rect = { x: v.receivingAt === 0 ? 0 : cw - doorW, y: hk, w: doorW, h: hb };
      const restRect: Rect = { x: v.receivingAt === 0 ? doorW : 0, y: hk, w: cw - doorW, h: hb };
      placed = strip(doorRect, doorSeq.map((z) => ({ id: z as string, area: a(z) })), doorSeq.map(minOf));
      if (rest.length) {
        const ri: SliceItem[] = rest.map((z, k) => ({ id: z, area: a(z), px: (v.receivingAt === 0 ? -1 : 1) * (1 - (2 * k) / Math.max(1, rest.length - 1)), py: 0, minSide: 3.5, maxAspect: 2.5 }));
        for (const [id, r] of slice(restRect, ri, 'best')) placed.set(id, r);
      }
    }
    for (const [id, r] of placed) {
      zones.push(zone(id, id as ZoneType, toB(r)));
      canon.set(id, hk + hb / 2);
    }
  }
  // Kitchen rows, from the dining edge back. Rows thinner than 5 ft merge with their neighbour.
  let rows = packed.map((r) => [...r]);
  const rowArea = (r: ZoneType[]) => r.reduce((s, z) => s + kitchen.find((x) => x.zone === z)!.sqft, 0);
  while (rows.length > 1 && rows.length * 4 > hk) {
    // Merge from the back first (stores into prep, then prep into cooking); the pass row merges last.
    const best = Math.max(0, rows.length - 2);
    rows = [...rows.slice(0, best), [...rows[best], ...rows[best + 1]], ...rows.slice(best + 2)];
  }
  // Each row gets the depth its equipment needs; what is left goes to the rows by area.
  const totalK = rows.reduce((s, r) => s + rowArea(r), 0) || 1;
  const needD = rows.map(rowDepth);
  const needSum = needD.reduce((s, d) => s + d, 0);
  const heights = needSum >= hk ? needD.map((d) => (d * hk) / needSum) : needD.map((d, i) => d + ((hk - needSum) * rowArea(rows[i])) / totalK);
  let y = 0;
  rows.forEach((row, ri) => {
    const h = heights[ri];
    const n = row.length;
    const items = row.map((z, k) => {
      // Along the row: the hot line at the outside wall; cold store over receiving; dishwash away from the pass.
      let p = 0;
      // The hot line wins the outside end even when rows merge.
      if (z === 'hot_line') p = hotEnd === 0 ? -3 : 3;
      else if (z === 'tandoor') p = hotEnd === 0 ? -2 : 2;
      else if (z === 'bakery') p = hotEnd === 0 ? 1 : -1;
      else if (z === 'cold_store') p = v.receivingAt === 0 ? -1 : 1;
      else if (z === 'dry_store') p = v.receivingAt === 0 ? 1 : -1;
      else if (z === 'pass') p = 0;
      else if (z === 'dishwash') p = hotEnd === 0 ? 1 : -1;
      else if (z === 'packing') p = hotEnd === 0 ? -1 : 1;
      else p = -1 + (2 * k + 1) / n;
      return { id: z as string, area: kitchen.find((x) => x.zone === z)!.sqft, p };
    });
    items.sort((a, c) => a.p - c.p);
    for (const [id, r] of strip({ x: 0, y, w: cw, h }, items, items.map((i) => fitLen(i.id as ZoneType)))) {
      zones.push(zone(id, id as ZoneType, toB(r)));
      canon.set(id, y + h / 2);
    }
    y += h;
  });

  // ── Front of house: the building outside the block.
  // T touches the road; S (if any) sits beside the kitchen block, at the back of the building.
  const frontRects = subtract(B, R, 2).sort((p, q) => area(q) - area(p));
  let T = frontRects.find((r) => Math.abs(r.y - B.y) < 0.2) ?? frontRects[0];
  const Sd = frontRects.find((r) => r !== T);
  // The kitchen block's side of the building; the entrance goes to the other side, or the same side in the
  // other variant, and always away from a fire stair.
  const kRight = R.x + R.w / 2 > B.x + B.w / 2;
  const entryRight = v.fireAt ? v.fireAt === 'left' : v.entranceAway ? !kRight : kRight;
  // The guests' stair stands in the front corner beside the entrance, with a landing at its open end.
  let behindStair: Rect | null = null;
  if (guest && T) {
    const w = Math.min(guest.w, T.w * 0.6);
    const h = Math.min(guest.h, T.h);
    const land = guest.turned ? Math.min(LANDING, T.w - w) : 0;
    const x = entryRight ? T.x + T.w - w : T.x;
    zones.push(zone('stair', 'stair', { x, y: T.y, w, h }));
    const cx = entryRight ? x - land : x;
    const rest = T.h - h;
    if (guest.turned) {
      if (land > 0.3) zones.push(zone('landing', 'landing', { x: entryRight ? x - land : x + w, y: T.y, w: land, h }));
      if (rest >= 0.3) behindStair = { x: cx, y: T.y + h, w: w + land, h: rest };
    } else if (rest >= 0.3) {
      const l = Math.min(LANDING, rest);
      zones.push(zone('landing', 'landing', { x, y: T.y + h, w, h: l }));
      if (rest - l >= 0.3) behindStair = { x, y: T.y + h + l, w, h: rest - l };
    }
    T = { ...T, x: entryRight ? T.x : T.x + w + land, w: T.w - w - land };
  }
  const fz = (z: ZoneType) => ground.filter((x) => x.zone === z).reduce((t, x) => t + x.sqft, 0);
  const ENTRY: ZoneType[] = dines ? ['entrance', 'billing', 'waiting', 'bar'] : ['entrance', 'rider_waiting', 'billing'];
  const REAR: ZoneType[] = ['washroom_men', 'washroom_accessible', 'washroom_women', 'private_dining'];
  const entry = ENTRY.filter((z) => fz(z) > 0 || (z === 'rider_waiting' && frontOnly.has(z) && has(z)));
  const rear = REAR.filter((z) => fz(z) > 0);
  const put = (id: string, z: ZoneType, r: Rect) => zones.push(zone(id, z, r));
  const run = (r: Rect, ids: ZoneType[], min = 3.5) => {
    // Along the longer side of the strip.
    for (const [id, q] of strip(r, ids.map((z) => ({ id: z as string, area: fz(z) })), min, r.h > r.w * 1.2)) put(id, id as ZoneType, q);
  };
  if (T) {
    const entryArea = entry.reduce((t, z) => t + fz(z), 0);
    let dineRects: Rect[] = [T];
    if (!dines) {
      // A delivery kitchen: the whole front is the pickup counter and rider waiting.
      run(T, entryRight ? [...entry].reverse() : entry);
      dineRects = [];
    } else if (entry.length) {
      const eb = Math.max(8, Math.min(14, T.h * 0.45, entryArea / Math.max(8, T.w * 0.5)));
      const ew = Math.min(T.w * 0.6, Math.max(entry.length * 4, entryArea / eb));
      const cluster: Rect = { x: entryRight ? T.x + T.w - ew : T.x, y: T.y, w: ew, h: eb };
      // The entrance takes the outer corner, the billing counter next to it.
      run(cluster, entryRight ? [...entry].reverse() : entry);
      dineRects = subtract(T, cluster, 2).sort((p, q) => area(q) - area(p));
    }
    // Washrooms and private dining at the back, reached from the dining room.
    const rearArea = rear.reduce((t, z) => t + fz(z), 0);
    if (dines && rear.length) {
      // Beside the kitchen if that strip is wide enough and roomy; otherwise at the back of the dining room.
      if (Sd && Sd.w >= 8 && rearArea <= area(Sd) * 0.7) {
        const h = Math.min(Sd.h * 0.75, Math.max(7, rearArea / Sd.w));
        run({ x: Sd.x, y: Sd.y + Sd.h - h, w: Sd.w, h }, rear);
        if (Sd.h - h > 2) dineRects.push({ x: Sd.x, y: Sd.y, w: Sd.w, h: Sd.h - h });
      } else if (dineRects.length) {
        if (Sd) dineRects.push(Sd);
        const main = dineRects.shift()!;
        // At least 5 ft deep (a WC and its door), even if that takes the whole depth of a shallow room.
        const h = Math.min(main.h, Math.max(5, Math.min(main.h * 0.4, Math.max(7, rearArea / (main.w * 0.6)))));
        const w = Math.min(main.w * 0.7, rearArea / h);
        const rr: Rect = { x: entryRight ? main.x : main.x + main.w - w, y: main.y + main.h - h, w, h };
        run(rr, rear);
        dineRects.unshift(...subtract(main, rr, 2).sort((p, q) => area(q) - area(p)));
      }
    } else if (Sd) dineRects.push(Sd);
    if (behindStair) dineRects.push(behindStair);
    // Dining takes the rest of the floor (the first piece is the main room).
    dineRects.forEach((r, i) => put(i === 0 ? 'dining' : `dining-${i + 1}`, dines ? 'dining' : 'entrance', r));
  }

  // ── Doors.
  const doors: VenueDoor[] = [];
  const onTop = (z: VenueZone) => Math.abs(z.y - B.y) < 0.2;
  const ent = zones.find((z) => z.zone === 'entrance' && onTop(z)) ?? zones.filter((z) => !z.outside && onTop(z) && z.group === 'front').sort((a, c) => c.w - a.w)[0] ?? zones.find((z) => !z.outside && onTop(z));
  if (ent) doors.push({ kind: 'guest', x: round1(ent.x + ent.w / 2), y: B.y, edge: 'top', width: Math.min(5, ent.w * 0.6) });
  const out = zones.find((z) => z.zone === 'fire_exit') ?? zones.find((z) => z.zone === 'fire_stair');
  if (out) doors.push({ kind: 'exit', x: round1(out.x + out.w / 2), y: B.y, edge: 'top', width: 4.5 });
  const rec = zones.find((z) => z.zone === 'receiving');
  if (svc && rec) {
    const [cx, cy] = center(rec);
    if (svc === 'back') doors.push({ kind: 'service', x: round1(cx), y: B.y + B.h, edge: 'bottom', width: Math.min(4, rec.w * 0.6) });
    else if (svc === 'right') doors.push({ kind: 'service', x: B.x + B.w, y: round1(cy), edge: 'right', width: Math.min(4, rec.h * 0.6) });
    else doors.push({ kind: 'service', x: B.x, y: round1(cy), edge: 'left', width: Math.min(4, rec.h * 0.6) });
  }

  // ── Routes and checks.
  const find = (z: ZoneType) => zones.find((x) => x.zone === z);
  const c = (z?: VenueZone): [number, number] | null => (z ? (center(z).map(round1) as [number, number]) : null);
  const routeZones = [find('receiving'), find('cold_store') ?? find('dry_store'), find('prep') ?? find('prep_veg'), find('hot_line'), find('pass') ?? find('packing'), find('dining') ?? find('entrance')];
  const foodRoute = routeZones.map(c).filter(Boolean) as [number, number][];
  const dishRoute = dines ? ([c(find('dining')), c(find('dishwash'))].filter(Boolean) as [number, number][]) : [];
  const layout: VenueLayout = { plot: { W, D }, building: { x: round1(whole.x), y: round1(whole.y), w: round1(whole.w), h: round1(whole.h) }, zones, doors, checks: [], foodRoute, dishRoute, service: svc, variant: `${v.frontStrategy}-${v.blockAt}${v.receivingAt}${v.entranceAway ? 'a' : 'c'}`, score: 0, stairPeople: pr.stairPeople, upper: null };
  layout.checks = flowChecks(b, layout, canon);
  layout.score = scoreOf(layout);
  return { layout, canon };
}

/** Do two zones share at least 2.5 ft of wall? (Tolerant of the 0.1 ft rounding of the plan.) */
const touches = (a: Rect, b: Rect, min = 2.5) => {
  const T = 0.25;
  const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
  const v = (Math.abs(a.x + a.w - b.x) < T || Math.abs(b.x + b.w - a.x) < T) && ov(a.y, a.y + a.h, b.y, b.y + b.h) >= min;
  const h = (Math.abs(a.y + a.h - b.y) < T || Math.abs(b.y + b.h - a.y) < T) && ov(a.x, a.x + a.w, b.x, b.x + b.w) >= min;
  return v || h;
};
const onEdge = (r: Rect, B: Rect) => Math.abs(r.x - B.x) < 0.2 || Math.abs(r.y - B.y) < 0.2 || Math.abs(r.x + r.w - (B.x + B.w)) < 0.2 || Math.abs(r.y + r.h - (B.y + B.h)) < 0.2;
const dist = (a: Rect, b: Rect) => {
  const [ax, ay] = center(a);
  const [bx, by] = center(b);
  return Math.hypot(ax - bx, ay - by);
};

/** The flow rules (3a.4), each a check with a plain reason. */
export function flowChecks(b: VenueBrief, L: VenueLayout, canon: Map<string, number> = new Map()): FlowCheck[] {
  const out: FlowCheck[] = [];
  const all = (z: ZoneType) => L.zones.filter((x) => x.zone === z);
  const one = (z: ZoneType) => all(z)[0];
  const add = (id: string, label: string, ok: boolean, yes: string, no: string) => out.push({ id, label, ok, detail: ok ? yes : no });
  const dines = L.zones.some((z) => z.zone === 'dining');
  const inside = L.zones.filter((z) => !z.outside);

  const guest = L.doors.find((d) => d.kind === 'guest');
  const service = L.doors.find((d) => d.kind === 'service');
  add('two_entrances', 'Separate guest and service entrances', !!guest && !!service && guest.edge !== service.edge, `Guests come in from the road; goods and staff use the ${service?.edge === 'bottom' ? 'back' : service?.edge} door.`, b.site.serviceSide ? 'The service door could not be placed away from the guest door.' : 'The site allows only one entrance, so goods and garbage share the guest door: deliveries need off-hours.');

  // Food moves one way: each step no nearer the service wall than the last.
  const steps: [string, VenueZone | undefined][] = [
    ['receiving', one('receiving')],
    ['stores', one('cold_store') ?? one('dry_store')],
    ['prep', one('prep') ?? one('prep_veg')],
    ['hot line', one('hot_line')],
    [one('pass') ? 'pass' : 'packing', one('pass') ?? one('packing')],
  ];
  const present = steps.filter(([, z]) => z) as [string, VenueZone][];
  const order = present.map(([, z]) => canon.get(z.id) ?? 0);
  const oneWay = present.length >= 4 && order.every((d, i) => i === 0 || d <= order[i - 1] + 0.01);
  add('food_flow', 'Food moves one way', oneWay, `${present.map(([n]) => n).join(' → ')} → ${dines ? 'dining' : 'pickup'}, without doubling back.`, 'Some kitchen zones are out of order, so food would double back.');

  const dish = one('dishwash');
  const pass = one('pass');
  const hot = one('hot_line');
  const diningZones = all('dining');
  if (dines && dish) {
    const front = (canon.get(dish.id) ?? 99) < (hot ? (canon.get(hot.id) ?? 0) : 99) - 0.01;
    add('dish_return', 'Dirty dishes come back separately', front, 'Dishwashing sits on the dining side of the kitchen, apart from the pass, so returns never cross the hot line.', 'Dishwashing is behind the hot line, so returns would cross it.');
  }

  if (dines) {
    const guestRooms = new Set<ZoneType>(['dining', 'waiting', 'entrance', 'bar', 'billing', 'private_dining', 'landing']);
    const fronts = inside.filter((z) => guestRooms.has(z.zone));
    const wcs = [...all('washroom_men'), ...all('washroom_women'), ...all('washroom_accessible')];
    // A washroom is reached from a guest room, or through other washrooms that are (a shared lobby).
    const reached = new Set(wcs.filter((w) => fronts.some((f) => touches(f, w))));
    for (let grew = true; grew; ) {
      grew = false;
      for (const w of wcs) if (!reached.has(w) && [...reached].some((r) => touches(r, w))) (reached.add(w), (grew = true));
    }
    const ok = reached.size === wcs.length;
    const ent = one('entrance');
    const entOk = !ent || fronts.some((f) => f !== ent && touches(f, ent));
    add('no_guest_in_kitchen', 'No guest route through the kitchen', ok && entOk, 'Washrooms open off the dining side; guests never pass the kitchen.', 'A washroom can only be reached through the kitchen or back of house.');
  }

  if (hot) {
    const vents = onEdge(hot, L.building) || (b.site.kind === 'space' && b.site.existing.exhaust);
    add('hood_vents', 'Hot line can vent', vents, onEdge(hot, L.building) ? 'The hot line is on an outside wall, so the hood ducts straight out.' : 'The hood connects to the existing exhaust shaft.', 'The hot line is on an inside wall with no exhaust shaft: the hood duct would run across the ceiling.');
  }

  const gas = one('gas_bank');
  if (b.kitchen.gas === 'lpg' && gas && hot) {
    const ok = (gas.outside || onEdge(gas, L.building)) && dist(gas, hot) <= Math.max(35, (L.building.w + L.building.h) / 2);
    add('gas_bank', 'Gas bank outside and close', ok, gas.outside ? 'The LPG bank is outside in the service yard, near the hot line.' : 'The LPG bank is on an outside wall, near the hot line, and must vent outside.', 'The gas bank is far from the hot line or not on an outside wall.');
  }

  const cold = one('cold_store');
  const rec = one('receiving');
  if (cold && rec) {
    const ok = !(hot && touches(cold, hot, 4)) && dist(cold, rec) <= Math.max(25, cold.w + cold.h + rec.w);
    add('cold_store', 'Cold storage by receiving, away from heat', ok, 'Cold storage is next to receiving and away from the hot line.', 'Cold storage shares a wall with the hot line or is far from receiving.');
  }

  const ent = one('entrance');
  if (dines && ent) {
    const visible = (z: VenueZone) => touches(z, ent) || L.zones.some((m) => (m.zone === 'dining' || m.zone === 'waiting') && touches(m, ent) && touches(m, z));
    const targets = [one('billing'), one('bar')].filter(Boolean) as VenueZone[];
    add('counter_visible', 'Billing and bar seen from the entrance', targets.every(visible), 'The billing counter and bar open onto the entrance or the room just inside it.', 'The billing counter or bar is tucked away from the entrance.');
  }

  if (b.concept.openKitchen && dines && pass) {
    add('open_kitchen', 'Open kitchen faces the guests', diningZones.some((d) => touches(d, pass)), 'The pass opens straight onto the dining room.', 'The pass does not face the dining room.');
  }

  // Every room usable: at least 3 ft across (an electrical panel recess, 2.5 ft). The layout squeezes rooms when the space is tight.
  // (The dining room is one open room drawn as several pieces: a thin piece is just its edge.)
  const cramped = inside.filter((z) => z.zone !== 'dining' && Math.min(z.w, z.h) < (z.zone === 'electrical' ? 2.5 : 3));
  add('rooms_fit', 'Every room is usable', cramped.length === 0, 'Every room is at least 3 ft across.', `Too tight for ${cramped.map((z) => z.label.toLowerCase()).join(', ')}: fewer seats or a bigger space would free room.`);

  const stair = one('stair');
  if (stair) {
    const size = guestStair(b, L.building.w - (one('fire_stair')?.w ?? 0), L.building.h, L.stairPeople);
    const land = one('landing');
    const full = stair.w >= size.w - 0.3 && stair.h >= size.h - 0.3;
    const clear = !!land && Math.min(land.w, land.h) >= 3 && inside.some((z) => (['dining', 'entrance', 'waiting', 'billing', 'bar'] as ZoneType[]).includes(z.zone) && touches(z, land));
    add('stair_fits', 'The stair is full size', full && clear, `The guest stair is ${Math.round(stair.w)} × ${Math.round(stair.h)} ft${b.site.lift ? ' with the lift' : ''}: two flights with 6 inch steps, and clear floor at its foot.`, full ? 'There is no clear floor at the foot of the stair.' : `A stair to this height needs about ${Math.round(size.w)} × ${Math.round(size.h)} ft; there is only room for ${Math.round(stair.w)} × ${Math.round(stair.h)}.`);
  }

  if (b.concept.food === 'both' && b.concept.separateVegNonveg) {
    const veg = one('prep_veg');
    const non = one('prep_nonveg');
    add('veg_split', 'Separate veg and non-veg prep', !!veg && !!non, 'Veg and non-veg have their own prep areas.', 'Veg and non-veg prep could not be separated.');
  }
  return out;
}

function scoreOf(L: VenueLayout): number {
  let s = L.checks.filter((c) => !c.ok).length * 100;
  for (const z of L.zones) {
    if (z.outside) continue;
    const short = Math.min(z.w, z.h);
    const asp = Math.max(z.w, z.h) / Math.max(short, 0.1);
    s += Math.max(0, minSide(z.zone) - short) * 3 + Math.max(0, asp - (z.zone === 'dining' ? 3 : 4)) * 2;
  }
  const hot = L.zones.find((z) => z.zone === 'hot_line');
  const din = L.zones.find((z) => z.zone === 'dining');
  if (hot && din) s += dist(hot, din) / 10;
  return Math.round(s * 10) / 10;
}

/** Lay out a venue: try the variants, keep the best. */
export function layoutVenue(b: VenueBrief, pr: Program = planProgram(b)): VenueLayout {
  let best: VenueLayout | null = null;
  // A second stair goes along a side wall the service door does not use.
  const twoStairs = pr.zones.some((z) => z.zone === 'fire_stair');
  const svc = b.site.serviceSide ? relSide(b.site.serviceSide, b.site.guestSide) : null;
  const sides = (['left', 'right'] as const).filter((s) => s !== svc);
  for (const frontStrategy of ['best'] as Strategy[])
    for (const blockAt of [1, 0] as const)
      for (const receivingAt of [0, 1] as const)
        for (const v of twoStairs ? sides.map((fireAt) => ({ entranceAway: true, fireAt })) : [{ entranceAway: true }, { entranceAway: false }]) {
          const { layout } = build(b, pr, { frontStrategy, blockAt, receivingAt, ...v });
          if (!best || layout.score < best.score) best = layout;
        }
  return upperFloor(b, pr, best!);
}

/** Clip `h` to `r`; null if they do not overlap. */
function clip(h: Rect, r: Rect): Rect | null {
  const x0 = Math.max(h.x, r.x);
  const y0 = Math.max(h.y, r.y);
  const x1 = Math.min(h.x + h.w, r.x + r.w);
  const y1 = Math.min(h.y + h.h, r.y + r.h);
  return x1 - x0 > EPS && y1 - y0 > EPS ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** What is left of `r` once the holes are cut out, as non-overlapping rectangles. */
function cutOut(r: Rect, holes: Rect[], min = 3): Rect[] {
  let pieces = [r];
  for (const h of holes)
    pieces = pieces.flatMap((p) => {
      const c = clip(h, p);
      return c ? subtract(p, c, min) : [p];
    });
  return pieces;
}

/**
 * A first floor is built only as big as its rooms need (with some slack for the aisles): a strip of the
 * building, across its full depth or full width, that takes in the stair and the washrooms it stacks over.
 * The rest of the ground floor's roof stays an open terrace. A floor that needs most of the building
 * takes all of it.
 */
function firstFloorBlock(B: Rect, up: { sqft: number }[], keep: Rect[]): Rect {
  const need = up.reduce((t, z) => t + z.sqft, 0) * 1.2;
  if (need >= area(B) * 0.8 || !keep.length) return B;
  const kx0 = Math.min(...keep.map((k) => k.x));
  const kx1 = Math.max(...keep.map((k) => k.x + k.w));
  const ky0 = Math.min(...keep.map((k) => k.y));
  const ky1 = Math.max(...keep.map((k) => k.y + k.h));
  // A strip at least `len` long along one axis, from the end of the building the kept rooms lean to,
  // long enough to cover them (no sliver of slab left between the strip and the outer wall).
  const strip = (lo: number, size: number, k0: number, k1: number, len: number): [number, number] => {
    const low = (k0 + k1) / 2 < lo + size / 2;
    const l = Math.min(size, Math.max(len, low ? k1 - lo : lo + size - k0));
    return [low ? lo : lo + size - l, l];
  };
  const [sx, w] = strip(B.x, B.w, kx0, kx1, need / B.h);
  const [sy, h] = strip(B.y, B.h, ky0, ky1, need / B.w);
  const cands: Rect[] = [
    { x: sx, y: B.y, w, h: B.h },
    { x: B.x, y: sy, w: B.w, h },
  ].filter((r) => Math.min(r.w, r.h) >= 14 && area(r) < area(B) * 0.85);
  if (!cands.length) return B;
  return cands.sort((p, q) => area(p) - area(q))[0];
}

/**
 * The staff room and the office on the upper floor, side by side against one end of a free piece of it:
 * the place that leaves the best dining room, with both opening off it and nothing else cut off.
 */
function staffBlock(U: Rect, holes: Rect[], rooms: { zone: ZoneType; sqft: number }[]): Map<ZoneType, Rect> {
  const total = rooms.reduce((t, r) => t + r.sqft, 0);
  let best: { score: number; placed: Map<ZoneType, Rect> } | null = null;
  for (const p of cutOut(U, holes))
    for (const alongX of [true, false]) {
      const [long, deep] = alongX ? [p.w, p.h] : [p.h, p.w];
      for (const d of [5, 6.5, 7, 8, 9, 10, 12, 14, deep]) {
        const len = Math.min(long, Math.max(total / d, long - total / d < 3 ? long : 0));
        if (d > deep + EPS || len * d < total * 0.95) continue;
        for (const [ex, ey] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const [w, h] = alongX ? [len, d] : [d, len];
          const block: Rect = { x: p.x + ex * (p.w - w), y: p.y + ey * (p.h - h), w, h };
          const placed = strip(block, rooms.map((r) => ({ id: r.zone as string, area: r.sqft })), 5, h > w) as Map<ZoneType, Rect>;
          const rs = [...placed.values()];
          if (rs.some((r) => Math.min(r.w, r.h) < 5 - EPS)) continue;
          const dining = cutOut(U, [...holes, ...rs]);
          const reach = rs.filter((r) => dining.some((q) => Math.min(q.w, q.h) >= 3 && touches(q, r, 3))).length;
          if (!reach) continue;
          // Tables need about 8 ft; one big room beats the same floor in pieces.
          const useful = dining.filter((q) => Math.min(q.w, q.h) >= 8).map(area);
          const score = useful.reduce((t, a) => t + a, 0) + Math.max(0, ...useful) * 0.5 + reach * 10 - (d < 6 ? 1000 : 0); // a 5 ft deep room only when nothing better fits
          if (!best || score > best.score + 0.01) best = { score, placed };
        }
      }
    }
  return best?.placed ?? new Map();
}

/** Is there a clear 3 × 3 ft step off one side of `r`, inside the floor `U` and clear of its rooms? */
function opensOnto(r: Rect, U: Rect, rooms: Rect[]): boolean {
  const D = 3;
  const free = (q: Rect) => q.x >= U.x - EPS && q.y >= U.y - EPS && q.x + q.w <= U.x + U.w + EPS && q.y + q.h <= U.y + U.h + EPS && !rooms.some((k) => clip(k, q));
  const along = (from: number, len: number) => Array.from({ length: Math.floor(Math.max(0, len - D) * 2) + 1 }, (_, i) => from + i / 2);
  return (
    along(r.x, r.w).some((x) => free({ x, y: r.y - D, w: D, h: D }) || free({ x, y: r.y + r.h, w: D, h: D })) ||
    along(r.y, r.h).some((y) => free({ x: r.x - D, y, w: D, h: D }) || free({ x: r.x + r.w, y, w: D, h: D }))
  );
}

/**
 * The upper floor (3a-5). The stair comes up where it starts, by the entrance; the first floor's
 * washrooms stack over the ones below (one drain stack); the dining room takes the rest. A mezzanine
 * is a deck over the front of house along the stair's side wall, clear of the kitchen and its hood.
 */
function upperFloor(b: VenueBrief, pr: Program, L: VenueLayout): VenueLayout {
  const up = pr.zones.filter((z) => z.floor === 1);
  const stair = L.zones.find((z) => z.zone === 'stair');
  if (!pr.upper || !up.length || !stair) return L;
  const B = L.building;
  const fire = L.zones.find((z) => z.zone === 'fire_stair');
  let U: Rect = B;
  if (pr.upper.kind === 'mezzanine') {
    const block = L.zones.filter((z) => !z.outside && !z.floor && (z.group === 'kitchen' || z.group === 'back'));
    const R = block.length ? { x: Math.min(...block.map((z) => z.x)), y: Math.min(...block.map((z) => z.y)), w: 0, h: 0 } : null;
    if (R) {
      R.w = Math.max(...block.map((z) => z.x + z.w)) - R.x;
      R.h = Math.max(...block.map((z) => z.y + z.h)) - R.y;
    }
    const fronts = (R ? subtract(B, R, 2) : [B]).sort((p, q) => area(q) - area(p));
    const T = fronts.find((r) => Math.abs(r.y - B.y) < 0.2) ?? fronts[0];
    if (!T) return L;
    const left = stair.x + stair.w / 2 < T.x + T.w / 2;
    const reach = left ? stair.x + stair.w - T.x : T.x + T.w - stair.x; // the deck must take in the stair
    const w = Math.min(T.w, Math.max(reach, Math.min(T.w * 0.6, pr.upper.sqft / T.h)));
    U = { x: left ? T.x : T.x + T.w - w, y: T.y, w, h: T.h };
  } else if (!fire) U = firstFloorBlock(B, up, [stair, ...L.zones.filter((z) => z.zone === 'landing'), ...up.flatMap((w) => L.zones.filter((z) => z.zone === w.zone && !z.floor && (w.zone === 'washroom_men' || w.zone === 'washroom_women')))]);
  const zones: VenueZone[] = [];
  const add = (id: string, z: ZoneType, r: Rect) => zones.push({ ...zone(id, z, r), floor: 1 });
  const holes: Rect[] = [];
  const st = clip(stair, U);
  if (st) (add('up-stair', 'stair', st), holes.push(st));
  const foot = L.zones.find((z) => z.zone === 'landing');
  const top = foot && clip(foot, U);
  if (top) (add('up-landing', 'landing', top), holes.push(top));
  if (fire) {
    // Its door upstairs: at the back for a straight stair (the top), at the front end for a double one.
    const straight = fireStair(b, B.h, pr.stairPeople).straight;
    const left = fire.x < B.x + 0.2;
    const d = Math.min(LOBBY.d, fire.h);
    const lobby: Rect = { x: left ? fire.x + fire.w : fire.x - LOBBY.w, y: straight ? fire.y + fire.h - d : fire.y, w: LOBBY.w, h: d };
    (add('up-fire_stair', 'fire_stair', fire), holes.push(fire));
    (add('up-fire_exit', 'fire_exit', lobby), holes.push(lobby));
  }
  for (const w of up.filter((z) => z.zone === 'washroom_men' || z.zone === 'washroom_women')) {
    const below = L.zones.find((z) => z.zone === w.zone && !z.floor);
    const r = below && clip(below, U);
    if (r) (add(`up-${w.zone}`, w.zone, r), holes.push(r));
  }
  const staff = up.filter((z) => z.zone === 'staff_room' || z.zone === 'office');
  if (staff.length) for (const [z, r] of staffBlock(U, holes, staff)) (add(`up-${z}`, z, r), holes.push(r));
  // (Around the stairs the pieces can be thin: keep them, they are the way through.)
  cutOut(U, holes, 0.3)
    .sort((p, q) => area(q) - area(p))
    .forEach((r, i) => add(i === 0 ? 'up-dining' : `up-dining-${i + 1}`, 'dining', r));
  const r1 = (r: Rect): Rect => ({ x: round1(r.x), y: round1(r.y), w: round1(r.w), h: round1(r.h) });
  const missing = staff.filter((s) => !zones.some((z) => z.zone === s.zone));
  const blocked = !top || !opensOnto(top, U, zones.filter((z) => z.zone !== 'dining' && z.zone !== 'landing'));
  let checks = missing.length ? L.checks.map((c) => (c.id === 'rooms_fit' ? { ...c, ok: false, detail: `No room upstairs for the ${missing.map((m) => m.zone.replace('_', ' ')).join(' and ')}.` } : c)) : L.checks;
  if (blocked) checks = checks.map((c) => (c.id === 'stair_fits' && c.ok ? { ...c, ok: false, detail: 'The top of the stair does not open onto the dining room upstairs.' } : c));
  return { ...L, checks, zones: [...L.zones, ...zones], upper: { kind: pr.upper.kind, rect: r1(U) } };
}
