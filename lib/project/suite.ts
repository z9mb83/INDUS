import type { Constraints, Rect, RoomSpec, Side } from '../schema';
import { mulberry32 } from '../solver/geometry';
import type { Arrangement } from '../solver/layout';
import { ROOM_DEFAULTS } from '../solver/rules';

/**
 * Duplex suites, arranged the way architects plan a wide home with windows along one side: on both levels
 * the living rooms and bedrooms stand along the window wall, a passage runs behind them, and the stair and
 * the rooms that need no daylight stand against the corridor. The bedrooms at the two ends run back past
 * the passage, with their own bath and dressing behind them; bedrooms in between share a narrow column of
 * two baths. Everything opens off the passage, so nobody walks through one room to reach another.
 */

const PASSAGE = 4; // ft
const STAIR = 10; // least length of the stair, for two comfortable flights
const NOOK = 4.6; // depth of the powder room in front of the stair

export interface Share {
  min: number;
  max: number;
  w: number;
}

/** Split a length: everyone gets their least, the rest goes by weight up to each one's most. Null if it does not fit. */
export function share(total: number, parts: Share[]): number[] | null {
  const out = parts.map((p) => p.min);
  let left = total - out.reduce((s, x) => s + x, 0);
  if (left < -0.01) return null;
  for (let pass = 0; pass < 6 && left > 0.01; pass++) {
    const open = parts.map((p, i) => i).filter((i) => out[i] < parts[i].max - 0.01);
    const w = open.reduce((s, i) => s + parts[i].w, 0);
    if (!w) break;
    const give = left;
    for (const i of open) {
      const add = Math.min(parts[i].max - out[i], (give * parts[i].w) / w);
      out[i] += add;
      left -= add;
    }
  }
  return left > 0.05 ? null : out;
}

/** Suite arrangements to score. Empty when the suite's shape or rooms do not suit this scheme. */
export function suiteArrangements(c: Constraints, tries = 120): Arrangement[] {
  const entry = c.plot.roadSide;
  const window: Side = entry === 'N' ? 'S' : 'N';
  if ((entry !== 'N' && entry !== 'S') || !c.openSides?.includes(window) || c.plot.floors !== 2) return [];
  const out: Arrangement[] = [];
  for (let k = 0; k < tries; k++) {
    const a = arrange(c, entry, mulberry32(k * 6151 + 29), k);
    if (a) out.push(a);
  }
  return out;
}

function arrange(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const W = c.plot.width;
  const D = c.plot.depth;
  const one = (type: RoomSpec['type']) => c.rooms.find((r) => r.type === type && !r.parent);
  const living = one('living');
  const dining = one('dining');
  const kitchen = one('kitchen');
  const study = one('study');
  const powder = one('toilet');
  const utility = one('utility');
  const master = one('master_bedroom');
  const stair = one('staircase');
  const beds = c.rooms.filter((r) => r.type === 'bedroom');
  if (!living || !dining || !kitchen || !study || !powder || !utility || !master || !stair || beds.length < 2) return null;
  const bathOf = (r: RoomSpec) => c.rooms.find((b) => b.parent === r.id);
  if ([master, ...beds].some((r) => !bathOf(r))) return null;
  // The builder's size wishes ("bigger master bedroom in the suites") show up in the weights.
  const wish = (r: RoomSpec) => r.weight / ROOM_DEFAULTS[r.type].weight;

  const rooms: RoomSpec[] = [];
  const rects = new Map<string, Rect>();
  const mirror = k % 2 === 1;
  // u runs along the window wall, v goes from it towards the corridor.
  const put = (spec: RoomSpec, floor: number, u: number, v: number, w: number, h: number) => {
    rooms.push({ ...spec, floor });
    rects.set(spec.id, { x: mirror ? W - u - w : u, y: entry === 'N' ? D - v - h : v, w, h });
  };
  const extra = (id: string, type: RoomSpec['type'], label: string, more: Partial<RoomSpec> = {}): RoomSpec => {
    const d = ROOM_DEFAULTS[type];
    return { id, type, label, weight: d.weight, minArea: d.minArea, minSide: d.minSide, floor: 0, ...more };
  };

  const a = D * (0.4 + rng() * 0.17); // depth of the rooms along the windows
  const back = D - a - PASSAGE; // depth of the band against the corridor
  if (a < 11 || back < STAIR) return null;
  const end = a + PASSAGE; // the end bedrooms reach the end of the passage
  // Bedroom widths that keep to a bedroom's proportions at a given depth.
  const wide = (d: number, w: number): Share => ({ min: Math.max(9, d / 1.95), max: Math.max(9.5, d * 1.05), w });

  // Upstairs, from one end to the other: a bedroom, the rooms between, another bedroom.
  // With many bedrooms, a second one goes downstairs.
  const second = beds.length >= 4 && rng() < 0.6 ? beds[1] : undefined;
  const [guest, ...rest] = beds.filter((b) => b !== second);
  const [last, ...between] = rest;
  const masterFirst = rng() < 0.5;
  const ends = masterFirst ? [master, last] : [last, master];
  const studyUp = rng() < 0.4;
  type Slot = { room?: RoomSpec; bath?: [RoomSpec, RoomSpec | undefined]; s: Share };
  const mid: Slot[] = [];
  for (let i = 0; i < between.length; i += 2) {
    const [p, q] = [between[i], between[i + 1]];
    mid.push({ room: p, s: wide(a, 12 * wish(p)) });
    mid.push({ bath: [bathOf(p)!, q && bathOf(q)!], s: { min: 5, max: 6.5, w: 1 } });
    if (q) mid.push({ room: q, s: wide(a, 12 * wish(q)) });
  }
  if (studyUp) mid.push({ room: study, s: { min: Math.max(8, a / 2), max: a, w: 9 } });
  const lounge = extra('living-2', 'living', 'Family Lounge', { minArea: 70, minSide: 7 });
  const endShare = (r: RoomSpec): Share => {
    const s = wide(end, (r === master ? 16 : 12) * wish(r));
    return r === master ? { ...s, min: Math.max(11, s.min), max: s.max + 1 } : s;
  };
  // The lounge takes a place at the windows when there is one, and is left out when there is not.
  let slots: Slot[] = [];
  let widths: number[] | null = null;
  for (const withLounge of [true, false]) {
    const m = withLounge ? [...mid, { room: lounge, s: { min: Math.max(9, a / 2), max: a * 1.95, w: 14 } }] : mid;
    if (!m.length) continue;
    slots = [{ room: ends[0], s: endShare(ends[0]) }, ...m, { room: ends[1], s: endShare(ends[1]) }];
    widths = share(W, slots.map((x) => x.s));
    if (widths) break;
  }
  if (!widths) return null;
  const left = widths[0];
  const right = widths[widths.length - 1];
  const inner = W - left - right; // between the end bedrooms

  /** Behind an end bedroom: its bath at the outside wall, and a dressing room beside it when there is space. */
  const behind = (bed: RoomSpec, floor: number, u: number, w: number, outerFirst: boolean) => {
    const bath = bathOf(bed)!;
    const bw = w - 7 >= 4.5 ? Math.max(6, Math.min(11, w * 0.5)) : w;
    const dw = w - bw;
    put(bath, floor, outerFirst ? u : u + dw, end, bw, back);
    if (dw > 0.1) put(extra(`dressing-${bed.id}`, 'store', 'Dressing', { parent: bed.id }), floor, outerFirst ? u + bw : u, end, dw, back);
  };

  let u = 0;
  slots.forEach((x, i) => {
    const w = widths![i];
    const atEnd = i === 0 || i === slots.length - 1;
    if (x.room) put(x.room, 1, u, 0, w, atEnd ? end : a);
    if (x.bath) {
      // The outer one gets the window; without a second bath, the inner one is a linen store off the passage.
      const [p, q] = x.bath;
      const cut = q ? a / 2 : Math.max(7.5, a * 0.55);
      put(p, 1, u, 0, w, cut);
      put(q ?? extra(`store-linen-${i}`, 'store', 'Linen store'), 1, u, cut, w, a - cut);
    }
    u += w;
  });
  put(extra('hallway-2', 'hallway', 'Passage'), 1, left, a, inner, PASSAGE);

  // The stair stands beside the first end bedroom on both levels; upstairs the rest of that band suits a home theatre.
  // In a deep band the powder room goes in front of the stair, and the landing takes that place upstairs.
  const nook = back >= STAIR + NOOK ? NOOK : 0;
  const stairW = Math.min(inner, Math.max(8, (back - nook) / 1.9) + rng() * 1.5);
  put(stair, 0, left, end + nook, stairW, back - nook);
  if (nook) put(extra('hallway-4', 'hallway', 'Landing'), 1, left, end, stairW, nook);
  let gap = inner - stairW;
  // A strip too thin for a room goes to the bath behind the far bedroom.
  const spare = gap < 4 ? gap : 0;
  gap -= spare;
  behind(ends[0], 1, 0, left, true);
  behind(ends[1], 1, W - right - spare, right + spare, false);
  let at = left + stairW;
  if (gap > 0.05) {
    if (gap >= Math.max(11, back / 1.9)) {
      const w = gap - back * 1.9 >= 5 ? back * 1.9 : gap;
      // Sharing the band with a store keeps the theatre to a good shape on the largest suites.
      if (w > back * 2.3) return null;
      put(extra('living-3', 'living', 'Home theatre', { minArea: 70, minSide: 7, dim: true }), 1, at, end, w, back);
      at += w;
      gap -= w;
    }
    if (gap > 0.05) put(extra('store-up', 'store', 'Store room'), 1, at, end, gap, back);
  }

  // Downstairs: the guest bedroom at the same end, then the office, living room and kitchen along the windows.
  put(guest, 0, 0, 0, left, end);
  behind(guest, 0, 0, left, true);
  const main: Share[] = [
    { min: Math.max(11, a / 1.9), max: a * 1.95, w: 18 * wish(living) },
    { min: Math.max(7.5, a / 2.15), max: a * 1.1, w: 8 * wish(kitchen) },
  ];
  const own: Share[] = second ? [wide(a, 11 * wish(second)), { min: 5, max: 6.5, w: 1 }] : [];
  // The office is the first thing a small suite does without.
  const office: Share[] = studyUp ? [] : [{ min: Math.max(8, a / 2), max: a, w: 7 }];
  let withOffice = !studyUp;
  let front = share(W - left, [...own, ...office, ...main]);
  if (!front && withOffice) {
    withOffice = false;
    front = share(W - left, [...own, ...main]);
  }
  if (!front) return null;
  u = left;
  if (second) {
    put(second, 0, u, 0, front[0], a);
    put(bathOf(second)!, 0, u + front[0], 0, front[1], a * 0.55);
    put(extra('store-coats', 'store', 'Coats and shoes'), 0, u + front[0], a * 0.55, front[1], a * 0.45);
    u += front[0] + front[1];
  }
  if (withOffice) put(study, 0, u, 0, front[own.length], a);

  // Behind them: powder room and entrance foyer by the stair, then the dining room touching living and kitchen.
  const deep = back + PASSAGE;
  const powderW = nook ? 0 : Math.max(4.5, back / 2.45);
  const parts: Share[] = [
    { min: 5.5, max: 11, w: 3 }, // foyer
    { min: Math.max(9, deep / 1.9), max: deep * 1.9, w: 14 * wish(dining) },
    { min: Math.max(4.5, deep / 2.9), max: 9, w: 3 }, // utility
  ];
  const room = W - left - stairW - powderW;
  let serve = share(room, parts);
  const pantry = !serve && room > parts.reduce((s, p) => s + p.max, 0);
  if (pantry) serve = share(room, [...parts, { min: 4.5, max: 14, w: 3 }]);
  // Too narrow for a utility beside the dining room: it goes behind it instead.
  const utilityBehind = !serve && deep >= 14 ? 5 : 0;
  if (utilityBehind) serve = share(room, [parts[0], { ...parts[1], min: 9 }]);
  if (!serve) return null;
  u = left + stairW;
  if (nook) put(powder, 0, left, end, stairW, nook);
  else put(powder, 0, u, end, powderW, back);
  u += powderW;
  const foyerEnd = u + serve[0];
  // The wall between living room and kitchen meets the dining room, so it opens to both.
  const both = front[front.length - 2] + front[front.length - 1];
  const kitchenW = Math.max(W - foyerEnd - serve[1] + 3.5, Math.min(W - foyerEnd - 3.5, front[front.length - 1]));
  if (kitchenW < main[1].min || both - kitchenW < main[0].min) return null;
  put(living, 0, W - both, 0, both - kitchenW, a);
  put(kitchen, 0, W - kitchenW, 0, kitchenW, a);
  put(extra('hallway-1', 'hallway', 'Foyer'), 0, u, end, serve[0], back);
  put(extra('hallway-3', 'hallway', 'Passage'), 0, left, a, foyerEnd - left, PASSAGE);
  put(dining, 0, foyerEnd, a, serve[1], deep - utilityBehind);
  u = foyerEnd + serve[1];
  if (pantry) {
    put(extra('store-pantry', 'store', 'Pantry'), 0, u, a, serve[3], deep);
    u += serve[3];
  }
  if (utilityBehind) put(utility, 0, foyerEnd, a + deep - utilityBehind, serve[1], utilityBehind);
  else put(utility, 0, u, a, serve[2], deep);

  const ids = new Set(rooms.map((r) => r.id));
  const keep = (p: [string, string]) => ids.has(p[0]) && ids.has(p[1]);
  return { name: 'Rooms along the windows', constraints: { ...c, rooms, required: c.required.filter(keep), forbidden: c.forbidden.filter(keep) }, rects };
}
