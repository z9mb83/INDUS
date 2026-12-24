import { COMPACT_STEPS, FEW_SEATS, parkingGoal, seatGoal, seatsGuests, sizeFor, type CompactStep } from './compact';
import type { Rect } from '../schema';
import { EQUIPMENT_BY_ID } from './equipment';
import { NOUN } from './explain';
import { layoutVenue, type FlowCheck, type VenueLayout, type VenueZone } from './layout';
import { BAY, BIKE, inPlacementOrder, isDrawn, LINE_ZONES, parkingPlan, planProgram, zoneFor, type Program } from './program';
import type { VenueBrief, ZoneType } from './types';
import { ASSEMBLY, fireStair, hasFireStair, stairWidth } from './stairs';

/**
 * The equipment, seating and parking agents (docs/phase-3-hospitality-plan.md, 3a.7 to 3a.9).
 * They place real inventory items inside the zones the layout agent drew, in the same local
 * frame (feet; the road along the top).
 *
 * - Equipment: each starter-kit item goes to its zone (or the nearest stand-in), along the walls with
 *   its working space kept clear in front. The cooking line runs along the outside wall and the hood
 *   is drawn over it, so every burner is under the hood by construction.
 * - Seating: the seating mix becomes tables, booths along walls, stools at the bar or a window ledge.
 *   The main dining room keeps a 4 ft aisle, with the accessible table on it. If fewer seats fit than
 *   the target, it says how many and why.
 * - Parking: car bays (2.5 × 5 m) in rows with a 6 m aisle where needed, and two-wheeler bays in what
 *   is left. With parking off, the shortfall against the usual minimum is flagged.
 */

export type ItemKind = 'equipment' | 'table' | 'stool' | 'car' | 'bike';

export interface PlacedItem extends Rect {
  id: string;
  /** Inventory id ('car' and 'bike' for parking bays). */
  ref: string;
  name: string;
  kind: ItemKind;
  zone: ZoneType;
  seats?: number;
  /** The table top inside a table's module (the module includes chairs and clearance). */
  top?: Rect;
  hood?: boolean;
  accessible?: boolean;
  /** 1: on the upper floor. */
  floor?: 1;
}

export interface Furnished {
  items: PlacedItem[];
  /** Hood canopies over the cooking line (drawn dashed: they hang overhead). */
  hoods: Rect[];
  /** Items in the kit that sit on counters or on the walls overhead: counted, not drawn. */
  fitted: string[];
  /** Kit items that found no room, with the reason. */
  unplaced: { ref: string; name: string; reason: string }[];
  seats: { target: number; placed: number; byType: Record<string, number>; privateDining: number; outdoor: number; upstairs: number; reason: string | null };
  parking: { cars: number; twoWheelers: number; carsWanted: number; twoWheelersWanted: number; reason: string | null };
  checks: FlowCheck[];
}

type Edge = 'top' | 'bottom' | 'left' | 'right';
const OPPOSITE: Record<Edge, Edge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const T = 0.25;

/** Which edges of a zone lie on the building's outside walls. */
function outsideEdges(z: Rect, B: Rect): Edge[] {
  const e: Edge[] = [];
  if (Math.abs(z.y - B.y) < T) e.push('top');
  if (Math.abs(z.y + z.h - (B.y + B.h)) < T) e.push('bottom');
  if (Math.abs(z.x - B.x) < T) e.push('left');
  if (Math.abs(z.x + z.w - (B.x + B.w)) < T) e.push('right');
  return e;
}
/** Do two rects share a stretch of wall (at least 2 ft)? */
function sharesWall(a: Rect, b: Rect): boolean {
  const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
  const v = (Math.abs(a.x + a.w - b.x) < T || Math.abs(b.x + b.w - a.x) < T) && ov(a.y, a.y + a.h, b.y, b.y + b.h) >= 2;
  const h = (Math.abs(a.y + a.h - b.y) < T || Math.abs(b.y + b.h - a.y) < T) && ov(a.x, a.x + a.w, b.x, b.x + b.w) >= 2;
  return v || h;
}
const edgeLen = (z: Rect, e: Edge) => (e === 'top' || e === 'bottom' ? z.w : z.h);
const across = (z: Rect, e: Edge) => (e === 'top' || e === 'bottom' ? z.h : z.w);

/** A rectangle against an edge of a zone: `at` along the edge, `len` long, `depth` deep. */
function against(z: Rect, e: Edge, at: number, len: number, depth: number): Rect {
  if (e === 'top') return { x: z.x + at, y: z.y, w: len, h: depth };
  if (e === 'bottom') return { x: z.x + at, y: z.y + z.h - depth, w: len, h: depth };
  if (e === 'left') return { x: z.x, y: z.y + at, w: depth, h: len };
  return { x: z.x + z.w - depth, y: z.y + at, w: depth, h: len };
}

/** The walls at either end of an edge: at its start (x or y = 0 along it) and at its end. */
const ENDS: Record<Edge, [Edge, Edge]> = { top: ['left', 'right'], bottom: ['left', 'right'], left: ['top', 'bottom'], right: ['top', 'bottom'] };

/**
 * Walls of a zone filled in order: items run along a wall, each wall keeps its depth plus the working
 * space clear. A wall run starts past whatever already stands on the wall at its start corner and
 * stops short of the one at its end, so runs never overlap at the corners.
 */
class Walls {
  private runs = new Map<Edge, { start: number; used: number; depth: number; clear: number }>();
  constructor(
    private z: Rect,
    private order: Edge[],
  ) {}
  /** Place an item (w along the wall, d deep); returns its rect or null. */
  place(w: number, d: number, clear: number): Rect | null {
    for (const e of this.order) {
      const [e0, e1] = ENDS[e];
      const run = this.runs.get(e) ?? { start: this.runs.get(e0)?.depth ?? 0, used: 0, depth: 0, clear: 0 };
      const end = edgeLen(this.z, e) - (this.runs.get(e1)?.depth ?? 0);
      const opp = this.runs.get(OPPOSITE[e]);
      const room = across(this.z, e) - (opp ? opp.depth + Math.max(opp.clear, clear) : 0);
      // A wall facing an empty one keeps (most of) its own working space.
      if (d + (opp ? 0 : Math.min(clear, 3)) > room + 0.01) continue;
      const at = run.start + run.used;
      if (at + w > end + 0.01) continue;
      const r = against(this.z, e, at, w, d);
      this.runs.set(e, { ...run, used: run.used + w, depth: Math.max(run.depth, d), clear: Math.max(run.clear, clear) });
      return r;
    }
    return null;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const r1 = (r: Rect): Rect => ({ x: round1(r.x), y: round1(r.y), w: round1(r.w), h: round1(r.h) });

// ── Seating modules: the floor a table takes with its chairs and the clearance around it (ft).
interface Module {
  ref: string;
  seats: number;
  w: number;
  d: number;
  wall?: boolean;
  accessible?: boolean;
}
const MODULE: Record<string, Module> = {
  accessible: { ref: 'table-4', seats: 3, w: 6.5, d: 6, accessible: true }, // a wheelchair replaces one chair; the aisle beside it is the approach
  two: { ref: 'table-2', seats: 2, w: 4.5, d: 5.5 },
  four: { ref: 'table-4', seats: 4, w: 6.5, d: 6.5 },
  six: { ref: 'table-6', seats: 6, w: 7, d: 8 },
  booth: { ref: 'booth-4', seats: 4, w: 5, d: 7.5, wall: true },
  high: { ref: 'high-2', seats: 2, w: 4.5, d: 4.5 },
  communal: { ref: 'communal-10', seats: 10, w: 13.5, d: 7.5 },
  ledge: { ref: 'counter-ledge', seats: 4, w: 6, d: 4.5, wall: true },
};

const BENCH = 1.3;
const isBooth = (ref: string) => ref.startsWith('booth');

/** Chairs round a table top: along its two long sides, split as evenly as the seats allow (a wheelchair place leaves a gap). 1.3 ft chairs. A booth has a bench down each side instead. */
export function chairRects(it: PlacedItem): Rect[] {
  const t = it.top;
  if (!t) return [];
  const n = it.seats ?? 0;
  // A square table's chairs go where its floor space is deeper.
  const alongX = Math.abs(t.w - t.h) < 0.05 ? it.w <= it.h + 0.6 : t.w >= t.h;
  const len = alongX ? t.w : t.h;
  const c = BENCH;
  if (isBooth(it.ref)) return alongX ? [{ ...t, y: t.y - c, h: c }, { ...t, y: t.y + t.h, h: c }] : [{ ...t, x: t.x - c, w: c }, { ...t, x: t.x + t.w, w: c }];
  const out: Rect[] = [];
  [Math.ceil(n / 2), Math.floor(n / 2)].forEach((k, side) => {
    for (let i = 0; i < k; i++) {
      const at = (len * (i + 0.5)) / k - c / 2;
      const x = alongX ? t.x + at : side === 0 ? t.x - c - 0.25 : t.x + t.w + 0.25;
      const y = alongX ? (side === 0 ? t.y - c - 0.25 : t.y + t.h + 0.25) : t.y + at;
      out.push({ x, y, w: c, h: c });
    }
  });
  return out;
}

export function furnishVenue(b: VenueBrief, L: VenueLayout, pr: Program = planProgram(b)): Furnished {
  const items: PlacedItem[] = [];
  const hoods: Rect[] = [];
  const fitted: string[] = [];
  const unplaced: Furnished['unplaced'] = [];
  const B = L.building;
  const zonesOf = (z: ZoneType) => L.zones.filter((x) => x.zone === z);
  const sameFloor = (p: VenueZone, q: VenueZone) => (p.floor ?? 0) === (q.floor ?? 0);
  const first = (z: ZoneType) => zonesOf(z)[0];
  const n = new Map<string, number>();
  const uid = (ref: string) => {
    const k = (n.get(ref) ?? 0) + 1;
    n.set(ref, k);
    return k === 1 ? ref : `${ref}-${k}`;
  };

  // ── Equipment.
  const walls = new Map<string, Walls>();
  const wallsFor = (z: VenueZone): Walls => {
    let w = walls.get(z.id);
    if (!w) {
      // The long walls first, the outside one before an inside one, then the wall away from the guests
      // (a cook at the hot line faces the pass); the short end walls last.
      const out = outsideEdges(z, B);
      const all: Edge[] = ['top', 'bottom', 'left', 'right'];
      const away = (e: Edge) => {
        const [cx, cy] = [z.x + z.w / 2, z.y + z.h / 2];
        const m = e === 'top' ? [cx, z.y] : e === 'bottom' ? [cx, z.y + z.h] : e === 'left' ? [z.x, cy] : [z.x + z.w, cy];
        return Math.hypot(m[0] - guests[0], m[1] - guests[1]);
      };
      const rank = (e: Edge) => edgeLen(z, e) * 100 + (LINE_ZONES.has(z.zone) ? 0 : out.includes(e) ? 50 : 0) + away(e) / 10;
      // The pass, the bar counter and the billing counter face the guests: the dining side first.
      const facing = z.zone === 'pass' || z.zone === 'bar' || z.zone === 'billing' ? all.filter((e) => touchesGuests(z, e)) : [];
      const order = [...new Set([...facing, ...[...all].sort((p, q) => rank(q) - rank(p))])];
      w = new Walls(z, order);
      walls.set(z.id, w);
    }
    return w;
  };
  // Where the guests are: the middle of the dining room (or the front door for a delivery kitchen).
  const groundDining = zonesOf('dining').filter((z) => !z.floor);
  const guestZones = groundDining.length ? groundDining : L.zones.filter((z) => z.group === 'front' && !z.outside && !z.floor);
  const ga = guestZones.reduce((s, z) => s + z.w * z.h, 0) || 1;
  const guests: [number, number] = guestZones.length ? [guestZones.reduce((s, z) => s + (z.x + z.w / 2) * z.w * z.h, 0) / ga, guestZones.reduce((s, z) => s + (z.y + z.h / 2) * z.w * z.h, 0) / ga] : [B.x + B.w / 2, B.y];
  const touchesGuests = (z: VenueZone, e: Edge) =>
    L.zones.some((o) => {
      if (o === z || o.group !== 'front' || !sameFloor(o, z)) return false;
      if (e === 'top') return Math.abs(o.y + o.h - z.y) < T && o.x < z.x + z.w && o.x + o.w > z.x;
      if (e === 'bottom') return Math.abs(o.y - (z.y + z.h)) < T && o.x < z.x + z.w && o.x + o.w > z.x;
      if (e === 'left') return Math.abs(o.x + o.w - z.x) < T && o.y < z.y + z.h && o.y + o.h > z.y;
      return Math.abs(o.x - (z.x + z.w)) < T && o.y < z.y + z.h && o.y + o.h > z.y;
    });

  // The same zone choice as the space program, so each room was sized for what it gets.
  const target = (x: (typeof kit)[number], k: number): VenueZone | undefined => {
    const z = zoneFor(x, (q) => !!first(q), k);
    return z ? first(z) : undefined;
  };

  // The cooking line first, as one run along a long wall; then the biggest pieces.
  const kit = pr.kit.map((id) => EQUIPMENT_BY_ID.get(id)!).filter(Boolean);
  let prepCount = 0;
  const line: PlacedItem[] = [];
  for (const x of inPlacementOrder(kit)) {
    if (!isDrawn(x)) {
      if (x.group !== 'Seating') fitted.push(x.id);
      continue;
    }
    const z = target(x, x.zone === 'prep' ? prepCount++ : 0);
    if (!z) {
      unplaced.push({ ref: x.id, name: x.name, reason: `no ${x.zone.replace('_', ' ')} zone in this plan` });
      continue;
    }
    // A walk-in cold room opens onto the next room: it keeps no working space of its own.
    const clear = x.spot === 'room' ? 0 : x.clear;
    const tryIn = (q: VenueZone) => wallsFor(q).place(x.w, x.d, clear) ?? (x.d !== x.w ? wallsFor(q).place(x.d, x.w, clear) : null);
    // Its own room first; if that is full, a neighbouring room of the same kind (a cooking item only along the cooking line).
    const spill = L.zones.filter((q) => q !== z && !q.outside === !z.outside && q.group === z.group && q.zone !== 'dining' && sameFloor(q, z) && (x.spot === 'hood_line' ? LINE_ZONES.has(q.zone) : true) && sharesWall(q, z));
    let home = z;
    let r = tryIn(z);
    for (const q of spill) {
      if (r) break;
      r = tryIn(q);
      if (r) home = q;
    }
    if (!r) {
      unplaced.push({ ref: x.id, name: x.name, reason: `no wall space left in the ${z.label.toLowerCase()}` });
      continue;
    }
    const it: PlacedItem = { id: uid(x.id), ref: x.id, name: x.name, kind: 'equipment', zone: home.zone, ...r1(r), hood: !!x.hood, ...(home.floor ? { floor: home.floor } : {}) };
    items.push(it);
    if (x.spot === 'hood_line') line.push(it);
  }
  // Hoods: one canopy over each wall run of hood-line items, 0.5 ft beyond each end and the front.
  const groups: PlacedItem[][] = [];
  for (const it of line) {
    const g = groups.find((gr) => gr.some((o) => Math.abs(o.y - it.y) < T || Math.abs(o.x - it.x) < T));
    if (g) g.push(it);
    else groups.push([it]);
  }
  for (const g of groups) {
    const x0 = Math.min(...g.map((i) => i.x));
    const y0 = Math.min(...g.map((i) => i.y));
    const x1 = Math.max(...g.map((i) => i.x + i.w));
    const y1 = Math.max(...g.map((i) => i.y + i.h));
    hoods.push(r1({ x: x0 - 0.5, y: y0 - 0.5, w: x1 - x0 + 1, h: y1 - y0 + 1 }));
  }

  // ── Seating.
  const asked = pr.seats;
  const mix = b.seating.mix;
  const mixTotal = Object.values(mix).reduce((s, v) => s + v, 0) || 1;
  const queue: Module[] = [];
  const byType: Record<string, number> = {};
  if (asked > 0) {
    queue.push(MODULE.accessible);
    let left = asked - MODULE.accessible.seats;
    const want = (key: keyof typeof mix) => Math.round((left * mix[key]) / mixTotal);
    const plan: [Module, number][] = [
      [MODULE.communal, want('communal')],
      [MODULE.six, want('six')],
      [MODULE.booth, want('booth')],
      [MODULE.four, want('four')],
      [MODULE.high, want('high')],
      [MODULE.two, want('two')],
    ];
    const barSeats = want('bar');
    for (const [m, s] of plan) for (let k = 0; k < Math.round(s / m.seats); k++) queue.push(m);
    left -= queue.slice(1).reduce((s, m) => s + m.seats, 0);
    // Bar stools are handled at the bar; without a bar, they become window ledges.
    const ledgeCount = first('bar') ? 0 : Math.round(barSeats / MODULE.ledge.seats);
    for (let k = 0; k < ledgeCount; k++) queue.push(MODULE.ledge);
    left -= ledgeCount * MODULE.ledge.seats + (first('bar') ? barSeats : 0);
    // Round off to the target with 2- and 4-seaters.
    while (left >= 4) (queue.push(MODULE.four), (left -= 4));
    if (left > 0) queue.push(MODULE.two);
  }

  let placedSeats = 0;
  let aisleOk = false;
  let accessibleOk = false;
  // The main room carries the aisle and the accessible table: the biggest piece deep enough for an aisle.
  const dining = zonesOf('dining').sort((p, q) => q.w * q.h - p.w * p.h);
  // On the ground floor: the accessible table must be reachable without the stair.
  const main = dining.find((z) => !z.floor && Math.min(z.w, z.h) >= 4 + 4.5) ?? dining.find((z) => !z.floor) ?? dining[0];
  if (main) dining.splice(dining.indexOf(main), 1), dining.unshift(main);
  const fills: { rect: Rect; wallEdge: Edge | null; floor?: 1 }[] = [];
  for (const z of dining) {
    const longX = z.w >= z.h;
    const deep = across(z, longX ? 'top' : 'left');
    if (z === main && deep >= 4 + 2 * 5) {
      // The main room keeps a 4 ft aisle along its length, tables on both sides.
      aisleOk = true;
      const half = (deep - 4) / 2;
      if (longX) {
        fills.push({ rect: { x: z.x, y: z.y, w: z.w, h: half }, wallEdge: 'top', floor: z.floor });
        fills.push({ rect: { x: z.x, y: z.y + half + 4, w: z.w, h: half }, wallEdge: 'bottom', floor: z.floor });
      } else {
        fills.push({ rect: { x: z.x, y: z.y, w: half, h: z.h }, wallEdge: 'left', floor: z.floor });
        fills.push({ rect: { x: z.x + half + 4, y: z.y, w: half, h: z.h }, wallEdge: 'right', floor: z.floor });
      }
    } else if (z === main && deep >= 4 + 4.5) {
      // Too narrow for two sides: tables along the outside wall, the aisle along the other.
      aisleOk = true;
      const out = outsideEdges(z, B);
      const wallEdge: Edge = longX ? (out.includes('bottom') && !out.includes('top') ? 'bottom' : 'top') : out.includes('right') && !out.includes('left') ? 'right' : 'left';
      const t = deep - 4;
      const rect: Rect = wallEdge === 'top' ? { x: z.x, y: z.y, w: z.w, h: t } : wallEdge === 'bottom' ? { x: z.x, y: z.y + 4, w: z.w, h: t } : wallEdge === 'left' ? { x: z.x, y: z.y, w: t, h: z.h } : { x: z.x + 4, y: z.y, w: t, h: z.h };
      fills.push({ rect, wallEdge, floor: z.floor });
    } else if (z.floor && deep >= 4 + 2 * MODULE.four.d) {
      // Upstairs: its own aisle from the stair, tables on both sides.
      const half = (deep - 4) / 2;
      if (longX) fills.push({ rect: { x: z.x, y: z.y, w: z.w, h: half }, wallEdge: 'top', floor: 1 }, { rect: { x: z.x, y: z.y + half + 4, w: z.w, h: half }, wallEdge: 'bottom', floor: 1 });
      else fills.push({ rect: { x: z.x, y: z.y, w: half, h: z.h }, wallEdge: 'left', floor: 1 }, { rect: { x: z.x + half + 4, y: z.y, w: half, h: z.h }, wallEdge: 'right', floor: 1 });
    } else if (z.floor && deep >= 4 + MODULE.four.d) {
      // Upstairs, too shallow for tables on both sides: tables along one wall, the aisle along the other.
      const t = deep - 4;
      fills.push({ rect: longX ? { x: z.x, y: z.y, w: z.w, h: t } : { x: z.x, y: z.y, w: t, h: z.h }, wallEdge: longX ? 'top' : 'left', floor: 1 });
    } else fills.push({ rect: z, wallEdge: longX ? 'top' : 'left', floor: z.floor });
  }
  // Shelf packing: rows parallel to the wall edge; wall modules (booths, ledges) only in the row on the wall.
  const shelves = fills.map((f) => ({ ...f, rows: [] as { at: number; depth: number; used: number }[] }));
  // The space program put a share of the dining upstairs: once the ground floor has its share of the
  // seats, the rest go up (the ground floor still takes any that do not fit there).
  const dineSq = pr.zones.filter((z) => z.zone === 'dining');
  const planShare = dineSq.reduce((t, z) => t + (z.floor ? z.sqft : 0), 0) / (dineSq.reduce((t, z) => t + z.sqft, 0) || 1);
  // If the drawn upstairs dining room is a bigger share of the dining floor than the program assumed
  // (a first floor is a whole slab), seat the floors evenly by area so neither looks empty.
  const drawn = (up: boolean) => zonesOf('dining').filter((z) => !!z.floor === up).reduce((t, z) => t + z.w * z.h, 0);
  const upShare = planShare > 0 ? Math.max(planShare, drawn(true) / (drawn(true) + drawn(false) || 1)) : 0;
  const groundGoal = asked - Math.round(asked * upShare);
  let groundSeats = 0;
  const placeModule = (m: Module): boolean => {
    const upFirst = upShare > 0 && groundSeats >= groundGoal && !m.accessible;
    // Upstairs, the emptiest shelf first, so tables spread along both walls rather than filling one row.
    const upShelves = shelves.filter((x) => x.floor).sort((p, q) => p.rows.reduce((t, r) => t + r.used * r.depth, 0) / (p.rect.w * p.rect.h) - q.rows.reduce((t, r) => t + r.used * r.depth, 0) / (q.rect.w * q.rect.h));
    const order = upFirst ? [...upShelves, ...shelves.filter((x) => !x.floor)] : m.accessible ? shelves.filter((x) => !x.floor) : shelves;
    for (const s of order) {
      const e = s.wallEdge ?? 'top';
      const len = edgeLen(s.rect, e);
      const deep = across(s.rect, e);
      if (m.w > len + 0.01) continue;
      const rows = s.rows;
      for (let ri = 0; ri <= rows.length; ri++) {
        if (m.wall && ri > 0) break;
        let row = rows[ri];
        if (!row) {
          const at = rows.reduce((t, r) => t + r.depth, 0);
          if (at + m.d > deep + 0.01) break;
          row = { at, depth: m.d, used: 0 };
          rows.push(row);
        }
        if (m.d > row.depth + 0.01 || row.used + m.w > len + 0.01) continue;
        const r = against(s.rect, e, row.used, m.w, row.at + m.d);
        // `against` gives a strip from the wall; keep only this row's band.
        const mod: Rect = e === 'top' ? { ...r, y: r.y + row.at, h: m.d } : e === 'bottom' ? { ...r, h: m.d, y: s.rect.y + s.rect.h - row.at - m.d } : e === 'left' ? { ...r, x: r.x + row.at, w: m.d } : { ...r, w: m.d, x: s.rect.x + s.rect.w - row.at - m.d };
        row.used += m.w;
        const x = EQUIPMENT_BY_ID.get(m.ref)!;
        const vertical = e === 'left' || e === 'right';
        const tw = vertical ? x.d : x.w;
        const th = vertical ? x.w : x.d;
        const whole: Rect = { x: mod.x + (mod.w - tw) / 2, y: mod.y + (mod.h - th) / 2, w: tw, h: th };
        // A booth's size includes its benches; its table is what they leave.
        const top: Rect = !isBooth(m.ref) ? whole : tw >= th ? { ...whole, y: whole.y + BENCH, h: th - 2 * BENCH } : { ...whole, x: whole.x + BENCH, w: tw - 2 * BENCH };
        items.push({ id: uid(m.ref), ref: m.ref, name: m.accessible ? 'Accessible table (wheelchair place)' : x.name, kind: 'table', zone: 'dining', ...r1(mod), seats: m.seats, top: r1(top), accessible: m.accessible, ...(s.floor ? { floor: 1 as const } : {}) });
        placedRows.push({ item: items[items.length - 1], row, shelf: s, edge: e, len, wall: !!m.wall });
        placedSeats += m.seats;
        if (!s.floor) groundSeats += m.seats;
        const label = m.accessible ? 'Accessible' : x.name;
        byType[label] = (byType[label] ?? 0) + m.seats;
        if (m.accessible) accessibleOk = true;
        return true;
      }
    }
    return false;
  };
  // Every table, by the shelf and row it was packed into, to spread them over the room once all are placed.
  const placedRows: { item: PlacedItem; row: { at: number; depth: number }; shelf: { rect: Rect; rows: { at: number; depth: number }[] }; edge: Edge; len: number; wall: boolean }[] = [];
  const converted: string[] = [];
  for (const m of queue) {
    if (placeModule(m)) continue;
    // A booth or ledge with no wall left becomes a free-standing table of the same size; a big table, smaller ones.
    const swaps: Module[] = m === MODULE.booth ? [MODULE.four] : m === MODULE.ledge ? [MODULE.high, MODULE.high] : m === MODULE.communal ? [MODULE.six, MODULE.four] : m === MODULE.six ? [MODULE.four, MODULE.two] : m === MODULE.four ? [MODULE.two, MODULE.two] : [];
    let any = false;
    for (const s of swaps) any = placeModule(s) || any;
    if (any) converted.push(EQUIPMENT_BY_ID.get(m.ref)!.name.toLowerCase());
  }
  // Bar stools count toward the seats: work out how many the counter takes before topping up with
  // tables, so the stools do not come on top of a dining room already filled to the target.
  const bar = first('bar');
  const counter = bar ? items.find((i) => i.zone === 'bar' && i.ref.startsWith('bar-counter')) : undefined;
  const stoolCount = counter && asked > 0 ? Math.min(Math.round((asked * mix.bar) / mixTotal), Math.floor(Math.max(counter.w, counter.h) / 2)) : 0;
  const tableGoal = asked - stoolCount;
  // Fill to the target with 2-seaters where floor is left.
  while (placedSeats < tableGoal && placeModule(MODULE.two));
  // Overshoot from rounding: drop the last plain tables.
  while (placedSeats > tableGoal) {
    const k = items.map((i) => i.kind === 'table' && !i.accessible && i.zone === 'dining').lastIndexOf(true);
    if (k < 0 || placedSeats - (items[k].seats ?? 0) < tableGoal) break;
    placedSeats -= items[k].seats ?? 0;
    const lab = items[k].name;
    byType[lab] -= items[k].seats ?? 0;
    items.splice(k, 1);
  }

  // A dining room often has more floor than its seats need. Spread the tables over it, so it reads as
  // furnished rather than packed against the walls with an empty band down the middle:
  // first each row's tables evenly along the row, then the rows evenly across the shelf's depth.
  const live = placedRows.filter((u) => items.includes(u.item));
  const shift = (u: (typeof live)[number], along: number, across: number) => {
    const vertical = u.edge === 'left' || u.edge === 'right';
    const sign = u.edge === 'bottom' || u.edge === 'right' ? -1 : 1;
    const dx = vertical ? across * sign : along;
    const dy = vertical ? along : across * sign;
    for (const r of [u.item, u.item.top]) {
      if (!r) continue;
      r.x = Math.round((r.x + dx) * 10) / 10;
      r.y = Math.round((r.y + dy) * 10) / 10;
    }
  };
  for (const row of new Set(live.map((u) => u.row))) {
    const its = live.filter((u) => u.row === row);
    const vertical = its[0].edge === 'left' || its[0].edge === 'right';
    const size = (i: PlacedItem) => (vertical ? i.h : i.w);
    const gap = Math.max(0, its[0].len - its.reduce((t, u) => t + size(u.item), 0)) / (its.length + 1);
    if (gap >= 0.5) its.forEach((u, k) => shift(u, gap * (k + 1), 0));
  }
  for (const shelf of new Set(live.map((u) => u.shelf))) {
    const its = live.filter((u) => u.shelf === shelf);
    const rows = [...new Set(its.map((u) => u.row))].sort((p, q) => p.at - q.at);
    const deep = across(shelf.rect, its[0].edge);
    const slack = deep - rows.reduce((t, r) => t + r.depth, 0);
    if (slack < 1) continue;
    // Booths and ledges stay against their wall; the other rows share the spare depth evenly.
    const keepWall = its.some((u) => u.row === rows[0] && u.wall);
    const free = keepWall ? rows.slice(1) : rows;
    free.forEach((row, j) => {
      const d = (slack * (j + 1)) / (free.length + 1);
      for (const u of its) if (u.row === row) shift(u, 0, d);
    });
  }

  // Bar stools along the bar counter.
  if (bar && asked > 0) {
    if (counter && stoolCount > 0) {
      const alongX = counter.w >= counter.h;
      const count = stoolCount;
      const front = alongX ? (counter.y + counter.h / 2 > bar.y + bar.h / 2 ? counter.y - 2 : counter.y + counter.h + 0.3) : counter.x + counter.w / 2 > bar.x + bar.w / 2 ? counter.x - 2 : counter.x + counter.w + 0.3;
      for (let k = 0; k < count; k++) {
        const at = (alongX ? counter.x : counter.y) + 0.25 + k * 2;
        items.push({ id: uid('bar-stool'), ref: 'bar-stool', name: 'Bar stool', kind: 'stool', zone: 'bar', ...r1(alongX ? { x: at, y: front, w: 1.5, h: 1.5 } : { x: front, y: at, w: 1.5, h: 1.5 }), seats: 1 });
      }
      placedSeats += count;
      if (count) byType['Bar stool'] = count;
    }
  }

  // Private dining: tables for 6 or 8; outdoor: umbrella tables for 4.
  const packRoom = (z: VenueZone | undefined, ref: string, mw: number, md: number, seats: number, goal: number, zone: ZoneType): number => {
    if (!z || goal <= 0) return 0;
    let got = 0;
    const cols = Math.floor(z.w / mw);
    const rows = Math.floor(z.h / md);
    const x = EQUIPMENT_BY_ID.get(ref)!;
    for (let r = 0; r < rows && got < goal; r++)
      for (let c = 0; c < cols && got < goal; c++) {
        const mod = { x: z.x + (z.w - cols * mw) / 2 + c * mw, y: z.y + (z.h - rows * md) / 2 + r * md, w: mw, h: md };
        items.push({ id: uid(ref), ref, name: x.name, kind: 'table', zone, ...r1(mod), seats, top: r1({ x: mod.x + (mw - x.w) / 2, y: mod.y + (md - x.d) / 2, w: x.w, h: x.d }) });
        got += seats;
      }
    return got;
  };
  // Private dining seats one party: a single long table (2 ft a diner on each side) when it fits the
  // room, otherwise as few long tables as the room takes.
  const packParty = (z: VenueZone | undefined, goal: number): number => {
    if (!z || goal <= 0) return 0;
    const alongX = z.w >= z.h;
    const long = Math.max(z.w, z.h);
    const short = Math.min(z.w, z.h);
    const perSide = Math.max(1, Math.floor((long - 2) / 2));
    const rows = Math.max(1, Math.floor(short / 8));
    const tables = Math.min(rows, Math.ceil(goal / (perSide * 2)));
    let got = 0;
    for (let t = 0; t < tables; t++) {
      const seats = Math.min(perSide * 2, Math.ceil((goal - got) / (tables - t)));
      const len = Math.max(4, Math.ceil(seats / 2) * 2);
      const md = short / tables;
      const mod = alongX ? { x: z.x + (z.w - (len + 2)) / 2, y: z.y + t * md, w: len + 2, h: md } : { x: z.x + t * md, y: z.y + (z.h - (len + 2)) / 2, w: md, h: len + 2 };
      const top = alongX ? { x: mod.x + 1, y: mod.y + (md - 3) / 2, w: len, h: 3 } : { x: mod.x + (md - 3) / 2, y: mod.y + 1, w: 3, h: len };
      items.push({ id: uid('table-8'), ref: 'table-8', name: `Table for ${seats}`, kind: 'table', zone: 'private_dining', ...r1(mod), seats, top: r1(top) });
      got += seats;
      if (got >= goal) break;
    }
    return got;
  };
  const pd = b.seating.privateDining.on ? packParty(first('private_dining'), b.seating.privateDining.seats) : 0;
  const od = packRoom(first('outdoor_seating'), 'outdoor-umbrella', 7, 7, 4, pr.outdoorSeats, 'outdoor_seating');

  let seatReason: string | null = null;
  if (asked > 0 && placedSeats < asked) seatReason = `${placedSeats} of ${asked} seats fit at real table sizes with a 4 ft aisle. The space program allowed ${Math.round((zonesOf('dining').reduce((s, z) => s + z.w * z.h, 0) / asked) * 10) / 10} sq ft a seat; these tables need more.`;
  else if (converted.length) seatReason = `Met, with free-standing tables in place of some ${[...new Set(converted)].join(' and ')} (not enough wall).`;

  // ── Parking.
  const carsWanted = pr.parking.cars;
  const bikesWanted = pr.parking.twoWheelers;
  let cars = 0;
  let bikes = 0;
  let parkReason: string | null = null;
  const lot = first('parking');
  if (lot && (carsWanted > 0 || bikesWanted > 0)) {
    const longX = lot.w >= lot.h;
    const len = longX ? lot.w : lot.h;
    const deep = longX ? lot.h : lot.w;
    const roadside = longX && Math.abs(lot.y) < T; // on the road: cars nose straight in, no aisle
    const plan = parkingPlan(len, carsWanted, bikesWanted, roadside);
    const band = (off: number, d: number, at: number, w: number): Rect => (longX ? { x: lot.x + at, y: lot.y + off, w, h: d } : { x: lot.x + off, y: lot.y + at, w: d, h: w });
    const bike = (r: Rect) => (items.push({ id: uid('bike'), ref: 'bike', name: 'Two-wheeler bay', kind: 'bike', zone: 'parking', ...r1(r) }), bikes++);
    for (const row of plan.rows) {
      if (row.off + row.depth > deep + 0.05) break; // the lot is shallower than the plan
      if (row.kind === 'car')
        for (let k = 0; k < plan.perRow; k++) {
          const r = band(row.off, row.depth, k * BAY.w, BAY.w);
          if (cars < carsWanted) {
            items.push({ id: uid('car'), ref: 'car', name: 'Car bay', kind: 'car', zone: 'parking', ...r1(r) });
            cars++;
          } else
            // A spare car bay takes four two-wheelers.
            for (let i = 0; i < 2; i++) for (let j = 0; j < 2 && bikes < bikesWanted; j++) bike(band(row.off + i * (BAY.d / 2), BAY.d / 2, k * BAY.w + j * (BAY.w / 2), BAY.w / 2));
        }
      if (row.kind === 'bike') for (let k = 0; k < plan.bikesPerRow && bikes < bikesWanted; k++) bike(band(row.off, row.depth, k * BIKE.w, BIKE.w));
    }
    if (cars < carsWanted || bikes < bikesWanted) parkReason = `Room for ${cars} of ${carsWanted} cars and ${bikes} of ${bikesWanted} two-wheelers in this ${Math.round(lot.w)} × ${Math.round(lot.h)} ft lot: the bays and drive aisle need ${Math.round(plan.depth)} ft of depth.`;
  }

  const upstairs = items.filter((i) => i.floor && i.kind === 'table').reduce((t, i) => t + (i.seats ?? 0), 0);

  // ── Checks.
  const checks: FlowCheck[] = [];
  const add = (id: string, label: string, ok: boolean, yes: string, no: string) => checks.push({ id, label, ok, detail: ok ? yes : no });
  const hoodItems = items.filter((i) => i.hood);
  const inHood = (i: PlacedItem) => hoods.some((h) => i.x >= h.x - 0.05 && i.y >= h.y - 0.05 && i.x + i.w <= h.x + h.w + 0.05 && i.y + i.h <= h.y + h.h + 0.05);
  const hoodLen = hoods.reduce((s, h) => s + Math.max(h.w, h.h), 0);
  if (hoodItems.length) add('under_hood', 'Every burner under the hood', hoodItems.every(inHood), `${hoodItems.length} cooking items in a line under ${Math.round(hoodLen)} ft of hood.`, 'Some cooking items sit outside the hood.');
  const lineLost = unplaced.filter((u) => EQUIPMENT_BY_ID.get(u.ref)?.spot === 'hood_line');
  add('equipment_fits', 'All the equipment fits', unplaced.length === 0, `${items.filter((i) => i.kind === 'equipment').length} pieces placed with their working space, ${fitted.length} more on counters and walls.`, `${unplaced.length} item${unplaced.length > 1 ? 's' : ''} did not fit: ${unplaced.map((u) => u.name.toLowerCase()).join(', ')}.${lineLost.length ? ' Cooking items among them: the hot line needs more wall.' : ''}`);
  if (asked > 0) {
    add('seat_target', 'Seat target met', placedSeats >= asked, `${placedSeats} seats placed${pd ? `, plus ${pd} in private dining` : ''}${od ? ` and ${od} outside` : ''}.`, seatReason ?? `${placedSeats} of ${asked} seats placed.`);
    add('accessible_route', 'Wheelchair route to a table and the toilet', accessibleOk && aisleOk && zonesOf('washroom_accessible').length > 0, 'A 4 ft aisle runs through the dining room to the accessible table and the accessible toilet.', !aisleOk ? 'The dining room is too narrow for a 4 ft aisle with tables on both sides.' : !accessibleOk ? 'There was no room for the accessible table.' : 'There is no accessible toilet.');
  }
  if (L.upper) {
    const what = L.upper.kind === 'mezzanine' ? 'mezzanine' : 'first floor';
    add('upper_floor', `Seats on the ${what}`, upstairs > 0 && zonesOf('stair').length > 1, `${upstairs} seats on the ${what}, up the stair by the entrance${b.site.lift ? ', with a lift beside it' : ''}.`, zonesOf('stair').length > 1 ? `No tables fit on the ${what}.` : `The ${what} has no stair.`);
  }
  if (L.upper?.kind === 'first' && asked > 0) {
    // Fire exits from the first floor (see stairs.ts for the rule).
    const staff = b.kitchen.staffPerShift;
    const people = placedSeats + pd + staff;
    const two = hasFireStair(b);
    const own = zonesOf('landing').find((z) => z.floor);
    const full = L.checks.find((c) => c.id === 'stair_fits');
    const fire = zonesOf('fire_stair').find((z) => z.floor);
    const door = zonesOf('fire_exit').find((z) => z.floor);
    const size = fireStair(b, L.building.h, pr.stairPeople);
    const wide = stairWidth(pr.stairPeople);
    let no = '';
    if (!two) {
      const most = ASSEMBLY - 1 - staff - pd;
      no = `${placedSeats + pd} guests and ${staff} staff with one stair. India's building code (NBC 2016) asks for two stairs, each at least ${stairWidth(people) > 5 ? 6.5 : 5} ft wide, where 50 or more people gather. ${most >= 12 ? `Planning ${most} seats or fewer also stays under that.` : ''}`.trim();
    } else if (!own || !fire || !door || !full?.ok || fire.h < size.len - 0.3) no = 'Two full-size stairs do not fit in this space.';
    else if (stairWidth(people) > wide) no = `${people} people need stairs 6.5 ft wide.`;
    else if (!zonesOf('dining').some((z) => z.floor && z.x < door.x + door.w + 0.2 && z.x + z.w > door.x - 0.2 && z.y < door.y + door.h + 0.2 && z.y + z.h > door.y - 0.2 && Math.min(z.w, z.h) >= 3)) no = 'The fire stair cannot be reached from the dining room upstairs.';
    else {
      const apart = Math.hypot(own.x + own.w / 2 - (door.x + door.w / 2), own.y + own.h / 2 - (door.y + door.h / 2));
      const least = Math.hypot(L.upper.rect.w, L.upper.rect.h) / 2;
      if (apart < least) no = `The two stairs are ${Math.round(apart)} ft apart upstairs; they should be at least ${Math.round(least)} ft apart, so one fire cannot block both.`;
    }
    add('fire_exits', 'Fire exits from the first floor', two ? !no : people < ASSEMBLY, two ? `Two stairs, each ${wide > 5 ? 6.5 : 5} ft wide and far apart; the fire stair has its own way out to the road. The fire department still has to approve it.` : `Under ${ASSEMBLY} people in the building, so India's building code (NBC 2016) does not ask for a second stair. The local fire department may.`, no);
  }
  if (b.site.kind === 'plot') {
    const min = pr.parking.carsMin;
    if (b.guests.parking.on) add('parking', 'Parking as asked', !parkReason, `${cars} car and ${bikes} two-wheeler bays.`, parkReason ?? '');
    else add('parking', 'Parking against the usual minimum', min === 0, 'No parking needed for this venue.', `No parking planned; the usual minimum here is ${min} car spaces. Check the city's rule, or turn parking on.`);
  }
  return {
    items,
    hoods,
    fitted,
    unplaced,
    seats: { target: asked, placed: placedSeats, byType, privateDining: pd, outdoor: od, upstairs, reason: seatReason },
    parking: { cars, twoWheelers: bikes, carsWanted, twoWheelersWanted: bikesWanted, reason: parkReason },
    checks,
  };
}

export interface VenuePlan {
  /** The brief as planned: the user's, with whatever a small space made it give up. */
  brief: VenueBrief;
  /** What was given up to keep a dining room, in words. */
  gaveUp: string[];
  program: Program;
  layout: VenueLayout;
  furnished: Furnished;
}

/**
 * A venue for a brief. When the space is too small to seat a sensible number of guests with everything
 * asked, it gives up the easiest things first (compact.ts), only as many as it takes, and lists them.
 */
export function planVenue(b: VenueBrief): VenuePlan {
  // The setup, its live draft and the menu choice ask for the same few plans: keep the last ones.
  const key = JSON.stringify(b);
  const known = recentPlans.get(key);
  if (known) return known;
  const plan = planFor(b);
  recentPlans.set(key, plan);
  if (recentPlans.size > 8) recentPlans.delete(recentPlans.keys().next().value!);
  return plan;
}
const recentPlans = new Map<string, VenuePlan>();

function planFor(b: VenueBrief): VenuePlan {
  const full = planAsAsked(b);
  const goal = seatGoal(b);
  const parking = parkingGoal(b);
  // (Full-size stairs take so much floor that a plan with enough seats can still squeeze its rooms: keep looking then.)
  if (!seatsGuests(b) || (full.program.seats >= goal && !(faults(full) && (hasFireStair(b) || full.layout.checks.some((c) => c.id === 'stair_fits' && !c.ok))))) return full;

  const take = (steps: CompactStep[]): VenuePlan => {
    let brief = b;
    const said = new Map<string, string>();
    for (const s of steps) {
      const next = s.take(brief);
      if (!next) continue;
      said.set(s.about ?? s.id, s.says(brief, b)); // a second cut to the same thing replaces the first
      brief = next;
    }
    if (said.has('upstairs') && said.has('rooms')) {
      said.set('upstairs', `one room on the first floor is both office and staff room${b.site.fireStairs ? '' : ', up the same stair as the guests'}`);
      said.delete('rooms');
    }
    return { ...planAsAsked(brief, { mergeRooms: steps.some((s) => s.mergeRooms), staffUp: steps.some((s) => s.staffUp) }), gaveUp: [...said.values()] };
  };
  // Seats up to the goal come first, then a plan with nothing failing.
  function faults(p: VenuePlan): number {
    return p.furnished.unplaced.length + [...p.layout.checks, ...p.furnished.checks].filter((c) => !c.ok && c.id !== 'seat_target' && c.id !== 'parking' && (c.id !== 'fire_exits' || b.site.fireStairs)).length;
  }
  const better = (p: VenuePlan, q: VenuePlan) => Math.min(p.program.seats, goal) - Math.min(q.program.seats, goal) || faults(q) - faults(p);
  const search = (all: CompactStep[]): VenuePlan => {
    let best = full;
    let steps: CompactStep[] = [];
    for (let n = 1; n <= all.length; n++) {
      if (best.program.seats >= (all[n - 1].parking ? parking : goal) && !faults(best)) break;
      if (all[n - 1].parking && best.program.seats >= parking) break;
      const p = take(all.slice(0, n));
      if (better(p, best) > 0) ((best = p), (steps = all.slice(0, n)));
    }
    // Put back whatever turned out not to matter, the hardest to lose first.
    for (const s of [...steps].reverse()) {
      const without = steps.filter((x) => x !== s);
      const p = take(without);
      if (better(p, best) >= 0) ((best = p), (steps = without));
    }
    return best;
  };
  let best = search(COMPACT_STEPS.filter((s) => !s.staffUp));
  // On two floors, the staff's rooms can go up too; they do when that is a better plan and costs neither seats nor profit.
  if (b.site.floors === 'G+1') {
    const up = search(COMPACT_STEPS);
    if (up.program.seats >= best.program.seats && up.program.money.profit >= best.program.money.profit && (better(up, best) || up.program.seats - best.program.seats) > 0) best = up;
  }

  // With no dining room to save, plan it as asked and say so.
  if (best.program.seats === 0) best = full;

  const { seats, warnings } = best.program;
  if (seats < Math.min(FEW_SEATS, goal)) {
    const hold = Math.min(b.seating.seats ?? 20, 20);
    const tight = (x: VenueBrief) => COMPACT_STEPS.reduce((y, s) => s.take(y) ?? y, x);
    const size = sizeFor(
      b,
      hold,
      (x) => planProgram(tight(x), { mergeRooms: true, staffUp: true }).seats,
      (x) => planAsAsked(tight(x), { mergeRooms: true, staffUp: true }).program.seats,
    );
    // Only offer a smaller menu when it really seats more.
    const menuHelps = b.kitchen.keepMenu && b.kitchen.menu !== 'small' && planVenue({ ...b, kitchen: { ...b.kitchen, keepMenu: false } }).program.seats > seats;
    const stairs = Math.round(best.program.zones.filter((z) => !z.floor && (['stair', 'landing', 'fire_stair', 'fire_exit'] as ZoneType[]).includes(z.zone)).reduce((t, z) => t + z.sqft, 0) / 10) * 10;
    const instead = [menuHelps && 'let the menu be smaller', b.concept.cuisines.length > 1 && 'choose fewer cuisines'].filter(Boolean);
    best.program.warnings = [
      `This space is too small for a ${NOUN[b.concept.venue]}: ${seats === 0 ? 'no seats fit' : seats === 1 ? 'only 1 seat fits' : `only ${seats} seats fit`} beside the kitchen. ${stairs ? `The stair and its landing take about ${stairs} sq ft of the ground floor. ` : ''}${size ? `About ${size.width} × ${size.depth} ft would hold ${hold}. ` : ''}In this space, ${instead.length ? `${instead.join(', ')}, or ` : ''}plan it as a delivery kitchen.`,
      ...warnings.filter((w) => !/seats asked/.test(w)),
    ];
  }
  return best;
}

/**
 * The whole pipeline: space program → layout → equipment, seats and parking. If fewer seats fit at real
 * table sizes than the program assumed, the program is planned again for the seats that fit, so the
 * money, the washrooms and the drawing all agree (the warnings say how many were asked).
 */
function planAsAsked(b: VenueBrief, rooms: { mergeRooms?: boolean; staffUp?: boolean } = {}): VenuePlan {
  const cache = new Map<number, VenuePlan>();
  const run = (cap?: number): VenuePlan => {
    const key = cap ?? -1;
    if (!cache.has(key)) {
      const program = planProgram(b, { seatsCap: cap, ...rooms });
      const layout = layoutVenue(b, program);
      cache.set(key, { brief: b, gaveUp: [], program, layout, furnished: furnishVenue(b, layout, program) });
    }
    return cache.get(key)!;
  };
  const seated = (p: VenuePlan) => p.furnished.seats.placed >= p.furnished.seats.target;
  const fits = (p: VenuePlan) => p.furnished.unplaced.length === 0 && p.layout.checks.every((c) => c.ok);
  // Too many seats for the room at real table sizes (or so many that the kitchen is squeezed). Fewer
  // seats also mean a smaller kitchen and less parking, which frees floor, so search for the most seats
  // that really fit: step down until a plan works, then bisect between that and the last that did not.
  const search = (ok: (p: VenuePlan) => boolean): VenuePlan | null => {
    const first = run();
    if (ok(first)) return first;
    let hi = first.furnished.seats.target;
    let best: VenuePlan | null = null;
    // A layout that seats nobody says little about fewer seats: step down from the target instead.
    const lower = (n: number, placed: number) => Math.min(n - 1, placed || Infinity, Math.floor(n * 0.85));
    let cap = first.furnished.seats.placed ? Math.min(hi - 1, first.furnished.seats.placed) : lower(hi, 0);
    for (let k = 0; k < 12 && cap > 0; k++) {
      const p = run(cap);
      if (ok(p)) {
        best = p;
        break;
      }
      hi = cap;
      cap = lower(cap, p.furnished.seats.placed);
    }
    if (!best) return null;
    let lo = best.program.seats;
    for (let k = 0; k < 10 && hi - lo > 1; k++) {
      const mid = Math.floor((lo + hi) / 2);
      const p = run(mid);
      if (ok(p)) ((best = p), (lo = mid));
      else hi = mid;
    }
    return best;
  };
  // Prefer a plan where all the equipment fits and the flow rules hold too; if none does (a kitchen too big for the space), seats alone.
  return search((p) => seated(p) && fits(p)) ?? search(seated) ?? run(0);
}

/** The numbers to show while the brief is being answered: the quick program, or the real plan's when a small space will change it. */
export function programFor(b: VenueBrief): Program {
  const quick = planProgram(b);
  return seatsGuests(b) && quick.seats < seatGoal(b) ? planVenue(b).program : quick;
}
