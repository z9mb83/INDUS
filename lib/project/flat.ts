import type { Constraints, Rect, RoomSpec, Side } from '../schema';
import { mulberry32 } from '../solver/geometry';
import type { Arrangement } from '../solver/layout';
import { ROOM_DEFAULTS } from '../solver/rules';
import { share, type Share } from './suite';

/**
 * Flats of three bedrooms and more, arranged along their window wall: the master bedroom at one end, the
 * other bedrooms next to it, then the living room and, where the width allows, the kitchen. A foyer inside
 * the front door leads to a passage behind the bedrooms; the dining room lies between foyer, living room and
 * kitchen. A bath belonging to a middle bedroom sits between it and the passage, beside a small lobby.
 *
 * Squarer, deeper flats have no wall to spare for the kitchen: there it lies behind the dining room, next
 * to the corridor, with the utility beside it.
 *
 * Smaller flats keep passages to a minimum. In a 2BHK one hall runs in from the front door between the
 * baths and the dining room up to both bedrooms. In a 1BHK a small lobby joins bedroom, bath and living room.
 * In a studio the foyer keeps bath and kitchen apart.
 */

const PASSAGE = 4; // ft
const DOOR = 3.3; // wall a door needs
const FRONT = 4.02; // foyer just wide enough for the main door
const LOBBY = 3.6; // width of the way in beside a bath
const DEEP = 37; // from this depth on, dining room and kitchen fit one behind the other
const STORE = 75; // sq ft, the most a store room may take
const HALL = 150; // sq ft, the most a foyer may take
const SLOT = 5.6; // depth of a bath between a bedroom and the passage

/** Flat arrangements to score. Empty when the flat's shape or rooms do not suit this scheme. */
export function flatArrangements(c: Constraints, tries = 240): Arrangement[] {
  const entry = c.plot.roadSide;
  const window: Side = entry === 'N' ? 'S' : 'N';
  if ((entry !== 'N' && entry !== 'S') || !c.openSides?.includes(window) || (c.plot.floors ?? 1) !== 1) return [];
  const beds = c.rooms.filter((r) => r.type === 'bedroom').length;
  const schemes = !c.rooms.some((r) => r.type === 'master_bedroom') ? [arrangeStudio] : beds === 0 ? [arrangeOneBed] : beds === 1 ? [arrangeTwoBed] : c.plot.depth >= DEEP ? [arrange, arrangeDeep] : [arrange];
  const out: Arrangement[] = [];
  for (let k = 0; k < tries; k++) {
    for (const make of schemes) {
      const a = make(c, entry, mulberry32(k * 7177 + 41), k);
      if (a) out.push(a);
    }
  }
  return out;
}

/** The rooms a scheme places, and the means to place them. Null when a room it needs is missing. */
function begin(c: Constraints, entry: 'N' | 'S', k: number) {
  const W = c.plot.width;
  const D = c.plot.depth;
  const one = (type: RoomSpec['type']) => c.rooms.find((r) => r.type === type && !r.parent);
  const living = one('living');
  const dining = one('dining');
  const kitchen = one('kitchen');
  const master = one('master_bedroom');
  const common = one('bathroom');
  const utility = one('utility');
  const beds = c.rooms.filter((r) => r.type === 'bedroom');
  if (!living || !kitchen || !common) return null;
  const bathOf = (r: RoomSpec) => c.rooms.find((b) => b.parent === r.id);
  const masterBath = master && bathOf(master);
  const wish = (r: RoomSpec) => r.weight / ROOM_DEFAULTS[r.type].weight;

  const rooms: RoomSpec[] = [];
  const rects = new Map<string, Rect>();
  const mirror = k % 2 === 1;
  // u runs along the window wall from the master bedroom, v goes from it towards the corridor.
  const put = (spec: RoomSpec, u: number, v: number, w: number, h: number) => {
    rooms.push(spec);
    rects.set(spec.id, { x: mirror ? W - u - w : u, y: entry === 'N' ? D - v - h : v, w, h });
  };
  const extra = (id: string, type: RoomSpec['type'], label: string, more: Partial<RoomSpec> = {}): RoomSpec => {
    const d = ROOM_DEFAULTS[type];
    return { id, type, label, weight: d.weight, minArea: d.minArea, minSide: d.minSide, floor: 0, ...more };
  };
  const finish = (): Arrangement | null => {
    const ids = new Set(rooms.map((r) => r.id));
    if (c.rooms.some((r) => !ids.has(r.id))) return null; // a room this scheme has no place for
    const keep = (p: [string, string]) => ids.has(p[0]) && ids.has(p[1]);
    return { name: 'Rooms along the windows', constraints: { ...c, rooms, required: c.required.filter(keep), forbidden: c.forbidden.filter(keep) }, rects };
  };
  return { W, D, living, dining, kitchen, master, common, utility, beds, bathOf, masterBath, wish, put, extra, finish };
}

function arrange(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const kit = begin(c, entry, k);
  if (!kit) return null;
  const { W, D, living, dining, kitchen, master, common, utility, beds, bathOf, masterBath, wish, put, extra, finish } = kit;
  if (!master || !masterBath || !dining || !utility || beds.length < 2) return null;

  // Depth of the rooms along the windows. Shallower rooms can be narrower, so more tries go there.
  const a = D * (0.42 + rng() ** 2 * 0.18);
  const end = a + PASSAGE; // the end bedrooms reach the end of the passage
  const back = D - end;
  const deep = back + PASSAGE;
  if (a < 11 || back < 9) return null;

  // One bedroom may stand at the far end, off the dining room, which shortens the passage.
  const farEnd = rng() < 0.4 ? beds[Math.floor(rng() * beds.length)] : undefined;
  const middle = beds.filter((b) => b !== farEnd).sort(() => rng() - 0.5);
  const kitchenFront = farEnd ? true : rng() < 0.7;
  // Baths between a middle bedroom and the passage: the bedroom's own, or the common one behind the last.
  const slotOk = a - SLOT >= 9.5;
  if (middle.some((b) => bathOf(b)) && !slotOk) return null;
  const plain = middle.filter((b) => !bathOf(b));
  const commonBehind = slotOk && plain.length && rng() < 0.6 ? plain[Math.floor(rng() * plain.length)] : undefined;

  const bedShare = (r: RoomSpec): Share => {
    const slot = !!bathOf(r) || r === commonBehind;
    const d = slot ? a - SLOT : a;
    return { min: Math.max(slot ? LOBBY + 5 : 8.8, d / 1.8), max: Math.max(12, d * 1.1), w: 7 * wish(r) };
  };
  const endShare = (r: RoomSpec): Share => ({ min: Math.max(r === master ? 10.5 : 9, end / 1.8), max: end, w: (r === master ? 10 : 7) * wish(r) });
  const front = share(W, [
    endShare(master),
    ...middle.map(bedShare),
    { min: Math.max(10.5, a / 1.9), max: a * 1.9, w: 30 * wish(living) },
    ...(kitchenFront ? [{ min: Math.max(7, a / 2.15), max: a * 1.1, w: 5 * wish(kitchen) }] : []),
    ...(farEnd ? [endShare(farEnd)] : []),
  ]);
  if (!front) return null;
  const left = front[0];
  const right = farEnd ? front[front.length - 1] : 0;

  // Master bedroom, and behind it its bath with a dressing room beside it, or with a room that opens off the foyer.
  put(master, 0, 0, left, end);
  const pending = commonBehind ? [utility] : rng() < 0.5 ? [common, utility] : [utility, common];
  const dressing = left >= 10.5 && rng() < 0.6 ? Math.min(left * 0.45, STORE / back) : 0;
  const cut = !dressing && back >= 10.5 ? Math.min(8, Math.max(5, back * 0.52)) : back;
  if (dressing && (dressing < 4.2 || back / dressing > 2.5 || back / (left - dressing) > 2.4)) return null;
  put(masterBath, 0, end, left - dressing, cut);
  if (dressing) put(extra(`dressing-${master.id}`, 'store', 'Dressing', { parent: master.id }), left - dressing, end, dressing, back);
  if (back - cut > 0.1) put(pending.shift()!, 0, end + cut, left, back - cut);

  let u = left;
  let reach = left; // how far the passage has to run
  middle.forEach((b, i) => {
    const w = front[i + 1];
    const bath = bathOf(b) ?? (b === commonBehind ? common : undefined);
    if (bath) {
      put(b, u, 0, w, a - SLOT);
      put(extra(`hallway-lobby-${i}`, 'hallway', 'Lobby'), u, a - SLOT, LOBBY, SLOT);
      put(bath, u + LOBBY, a - SLOT, w - LOBBY, SLOT);
      reach = u + (bath === common ? LOBBY + 3.2 : 3.2);
    } else {
      put(b, u, 0, w, a);
      reach = u + 3.6;
    }
    u += w;
  });
  const livingAt = u;

  // The far end: a bedroom with its bath or the utility behind it.
  if (farEnd) {
    put(farEnd, W - right, 0, right, end);
    const bath = bathOf(farEnd);
    const h = bath ? (pending.includes(utility) && back >= 10.5 ? Math.max(5, back * 0.52) : back) : 0;
    if (bath) put(bath, W - right, end, right, h);
    if (back - h > 0.1) {
      if (!pending.includes(utility)) return null;
      pending.splice(pending.indexOf(utility), 1);
      put(utility, W - right, end + h, right, back - h);
    }
  }

  // Against the corridor: foyer, anything still without a place, the dining room, and at the end the
  // utility room or a kitchen that found no room at the windows.
  // The utility may instead share its place with the store, one behind the other.
  const stack = back >= 9 && pending.includes(utility) && rng() < 0.6;
  if (stack) pending.splice(pending.indexOf(utility), 1);
  const storeDeep = stack ? back / 2 : back;
  const tail = farEnd ? undefined : kitchenFront ? (pending.includes(utility) ? utility : undefined) : kitchen;
  if (tail === utility) pending.splice(pending.indexOf(utility), 1);
  const band = W - left - right;
  const foyer: Share = { min: 5, max: 12, w: 3 };
  const fill = pending.map((): Share => ({ min: Math.max(4.6, back / 2.4), max: 8, w: 2 }));
  const store: Share = { min: Math.max(4, storeDeep / 2.4), max: STORE / storeDeep, w: 2 };
  // Not much bigger than a dining room can use; a store takes what is over.
  const dine: Share = { min: Math.max(8.5, deep / 1.9), max: Math.max(deep / 1.9 + 4, 20 * wish(dining)), w: 14 * wish(dining) };
  const last: Share[] = tail === kitchen ? [{ min: Math.max(7, deep / 2.15), max: deep * 1.1, w: 3 * wish(kitchen) }] : tail ? [{ min: Math.max(4.5, deep / 2.45), max: 8, w: 2 }] : [];
  let withStore = stack;
  let widths = share(band, [foyer, ...fill, ...(stack ? [store] : []), dine, ...last]);
  // The dining room should not swallow what the passage needs to reach the last bedroom.
  const before = (w: number[]) => left + w.slice(0, 1 + fill.length + (withStore ? 1 : 0)).reduce((s, x) => s + x, 0);
  if (!widths || before(widths) < reach - 0.01) {
    withStore = true;
    widths = share(band, [foyer, ...fill, store, dine, ...last]);
    // Still short: the foyer makes up the rest where the dining room can spare it.
    const short = widths ? reach - before(widths) : 0;
    if (short > 0) widths = share(band, [{ ...foyer, min: widths![0] + short, max: Math.max(foyer.max, widths![0] + short) }, ...fill, { ...store, min: widths![1 + fill.length] }, dine, ...last]) ?? widths;
  }
  if (!widths || widths[0] * back > HALL) return null;
  const start = before(widths);
  // A last bedroom without a lobby may open off the dining room instead.
  const lastBed = middle[middle.length - 1];
  if (start < reach - 0.01 && (bathOf(lastBed) || lastBed === commonBehind || rng() < 0.7)) return null;
  u = left;
  put(extra('hallway-1', 'hallway', 'Foyer'), u, end, widths[0], back);
  u += widths[0];
  pending.forEach((r, i) => {
    put(r, u, end, widths![i + 1], back);
    u += widths![i + 1];
  });
  if (withStore) {
    put(extra('store-1', 'store', 'Store'), u, end, start - u, storeDeep);
    if (stack) put(utility, u, end + storeDeep, start - u, back - storeDeep);
    u = start;
  }
  put(extra('hallway-2', 'hallway', 'Passage'), left, a, start - left, PASSAGE);
  const dineW = widths[1 + fill.length + (withStore ? 1 : 0)];
  if (start + dineW - livingAt < 3.5) return null; // the dining room must open to the living room
  put(dining, start, a, dineW, deep);
  if (tail) put(tail, start + dineW, a, W - right - start - dineW, deep);

  // The wall between living room and kitchen meets the dining room, so it opens to both.
  const stop = W - right;
  if (kitchenFront) {
    const w0 = front[front.length - (farEnd ? 2 : 1)];
    const wall = Math.max(start + 3.5, Math.min(start + dineW - 3.5, stop - w0));
    if (stop - wall < 6.9 || wall - livingAt < 10.4) return null;
    put(living, livingAt, 0, wall - livingAt, a);
    put(kitchen, wall, 0, stop - wall, a);
  } else put(living, livingAt, 0, stop - livingAt, a);

  return finish();
}

function arrangeDeep(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const kit = begin(c, entry, k);
  if (!kit) return null;
  const { W, D, living, dining, kitchen, master, common, utility, beds, bathOf, masterBath, wish, put, extra, finish } = kit;
  if (!master || !masterBath || !dining || !utility || beds.length < 2) return null;

  const a = D * (0.34 + rng() * 0.16);
  const end = a + PASSAGE;
  const back = D - end;
  if (a < 13 || a - SLOT < 9.5 || back < 13) return null;

  // Along the windows: master bedroom, the other bedrooms, living room.
  const middle = [...beds].sort(() => rng() - 0.5);
  const front = share(W, [
    { min: Math.max(10.5, end / 1.8), max: end, w: 10 * wish(master) },
    ...middle.map((b): Share => {
      const d = bathOf(b) ? a - SLOT : a;
      return { min: Math.max(bathOf(b) ? LOBBY + 5 : 8.8, d / 1.8), max: Math.max(12, d * 1.1), w: 7 * wish(b) };
    }),
    { min: Math.max(10.5, a / 1.9), max: a * 1.9, w: 24 * wish(living) },
  ]);
  if (!front) return null;
  const left = front[0];
  put(master, 0, 0, left, end);
  let u = left;
  let reach = left;
  middle.forEach((b, i) => {
    const w = front[i + 1];
    const bath = bathOf(b);
    put(b, u, 0, w, bath ? a - SLOT : a);
    if (bath) {
      put(extra(`hallway-lobby-${i}`, 'hallway', 'Lobby'), u, a - SLOT, LOBBY, SLOT);
      put(bath, u + LOBBY, a - SLOT, w - LOBBY, SLOT);
    }
    reach = u + 3.6;
    u += w;
  });
  put(living, u, 0, W - u, a);

  // Behind them: the baths, a foyer that runs in from the front door, service rooms, then dining and kitchen.
  const cols = share(W - left, [
    { min: 5, max: 7, w: 1 },
    { min: 5, max: 10, w: 2 },
    { min: 9.5, max: 18, w: (3 + rng() * 4) * wish(dining) },
  ]);
  if (!cols) return null;
  const [foyer, side, rest] = cols;
  const start = W - rest;
  if (start < reach - 0.01) return null;
  const commonLeft = rng() < 0.5;
  const store = extra('store-1', 'store', 'Store');
  const bathDeep = Math.max(5, Math.min(back - 5, back * (0.42 + rng() * 0.2)));
  put(masterBath, 0, end, left, bathDeep);
  put(commonLeft ? common : store, 0, end + bathDeep, left, back - bathDeep);
  put(extra('hallway-1', 'hallway', 'Foyer'), left, end, foyer, back);
  put(extra('hallway-2', 'hallway', 'Passage'), left, a, start - left, PASSAGE);
  const upper = Math.max(5, Math.min(back - 5, back * (0.4 + rng() * 0.25)));
  if ((commonLeft ? side * upper : left * (back - bathDeep)) > STORE) return null;
  put(commonLeft ? store : common, left + foyer, end, side, upper);
  put(utility, left + foyer, end + upper, side, back - upper);
  // The kitchen keeps clear of the common bath: its front wall meets the utility.
  const dineDeep = Math.max(PASSAGE + upper, (D - a) * (0.46 + rng() * 0.16));
  if (dineDeep < 9 || D - a - dineDeep < 7) return null;
  put(dining, start, a, rest, dineDeep);
  put(kitchen, start, a + dineDeep, rest, D - a - dineDeep);
  return finish();
}

/** 2BHK: master bedroom, bedroom and living room at the windows; one hall serves everything behind them. */
function arrangeTwoBed(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const kit = begin(c, entry, k);
  if (!kit) return null;
  const { W, D, living, dining, kitchen, master, common, beds, masterBath, wish, put, extra, finish } = kit;
  const [bed] = beds;
  if (!master || !masterBath || !dining || !bed) return null;

  // Shallower rooms can be narrower, which leaves more of the window wall to the living room.
  const a = D * (0.36 + rng() * 0.18);
  const end = a + DOOR; // the master bedroom reaches just far enough to have its door on the hall
  const back = D - a;
  if (a < 10.5 || back < 13) return null;
  const kitchenFront = rng() < 0.6;
  const front = share(W, [
    { min: Math.max(9, end / 1.8), max: Math.max(12, end), w: 5 * wish(master) },
    { min: Math.max(8, a / 1.8), max: Math.max(11, a), w: 3 * wish(bed) },
    { min: Math.max(9, a / 1.95), max: a * 1.9, w: (16 + rng() * 14) * wish(living) },
    ...(kitchenFront ? [{ min: Math.max(6.6, a / 2.15), max: a * 1.1, w: 2 * wish(kitchen) }] : []),
  ]);
  if (!front) return null;
  const [left, bedW] = front;
  const livingAt = left + bedW;
  put(master, 0, 0, left, end);
  put(bed, left, 0, bedW, a);

  const wet = D - end;
  const bathDeep = Math.max(4.8, Math.min(wet - 4.8, wet * (0.42 + rng() * 0.2)));
  if (wet - bathDeep < 4.7) return null;
  put(masterBath, 0, end, left, bathDeep);
  put(common, 0, end + bathDeep, left, wet - bathDeep);

  const wide = W - left;
  if (!kitchenFront) {
    // Dining room beside the hall, the kitchen behind it at the corridor.
    const hall = FRONT + rng() * 2;
    const rest = wide - hall;
    const dineDeep = back * (0.46 + rng() * 0.16);
    if (rest < 8 || back - dineDeep < 6.6) return null;
    put(extra('hallway-1', 'hallway', 'Foyer'), left, a, hall, back);
    put(dining, left + hall, a, rest, dineDeep);
    put(kitchen, left + hall, a + dineDeep, rest, back - dineDeep);
    put(living, livingAt, 0, W - livingAt, a);
    return finish();
  }
  // Kitchen at the windows: the dining room lies behind living room and kitchen. A store and a utility room
  // take what is over, as long as they stay small.
  const service = rng() < 0.7;
  const cols = share(wide, [
    { min: FRONT, max: 7, w: 1 },
    ...(service ? [{ min: Math.max(4.4, back / 4.4), max: 8, w: 1 }] : []),
    { min: Math.max(8, back / 1.9), max: Math.min(20, 240 / back) * wish(dining), w: 5 * wish(dining) },
  ]);
  if (!cols || (service && cols[1] * back > 140)) return null;
  const dineW = cols[cols.length - 1];
  const start = W - dineW;
  put(extra('hallway-1', 'hallway', 'Foyer'), left, a, cols[0], back);
  if (service) {
    put(extra('store-1', 'store', 'Store'), left + cols[0], a, cols[1], back / 2);
    put(extra('utility-1', 'utility', 'Utility'), left + cols[0], a + back / 2, cols[1], back / 2);
  }
  put(dining, start, a, dineW, back);
  const wall = W - front[3];
  if (wall - Math.max(start, livingAt) < DOOR) return null; // the dining room must open to the living room
  put(living, livingAt, 0, wall - livingAt, a);
  put(kitchen, wall, 0, W - wall, a);
  return finish();
}

/** 1BHK: the bedroom over its bath, a small lobby and the common bath; living room, foyer and kitchen beside them. */
function arrangeOneBed(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const kit = begin(c, entry, k);
  if (!kit) return null;
  const { W, D, living, kitchen, master, common, masterBath, put, extra, finish } = kit;

  if (!master || !masterBath) return null;

  // Wide enough for the kitchen at the windows, with a place to eat behind it?
  const kitchenFront = W >= 24.5 && rng() < 0.6;
  const left = kitchenFront ? 9 + rng() * Math.min(5, W - 24.4) : W < 21 ? 9 : Math.max(9, W * (0.38 + rng() * 0.16));
  const right = W - left;
  const lobby = 3.8;
  const mid = 5.3 + rng() * 2; // depth of the bedroom's bath, with the lobby beside it
  const low = 4.8 + rng() * 4;
  const spare = D > 30 && (D > 33 || rng() < 0.7) ? 4.4 + rng() * 2 : 0; // a store in a long flat
  const bedDeep = D - mid - low - spare;
  if (bedDeep < 10 || bedDeep > left * 1.8 || (left - lobby) * mid < 30) return null;
  put(master, 0, 0, left, bedDeep);
  put(masterBath, 0, bedDeep, left - lobby, mid);
  put(extra('hallway-2', 'hallway', 'Lobby'), left - lobby, bedDeep, lobby, mid);
  put(common, 0, bedDeep + mid, left, low);
  if (spare) put(extra('store-1', 'store', 'Store'), 0, D - spare, left, spare);

  // The foyer runs up to the lobby, so bedroom and bath are reached without crossing the living room.
  const front = Math.min(bedDeep + mid - DOOR, D * (0.4 + rng() * 0.25));
  const back = D - front;
  const foyer = Math.max(FRONT, Math.min(FRONT + rng() * 1.5, right - 6));
  put(extra('hallway-1', 'hallway', 'Foyer'), left, front, foyer, back);
  if (!kitchenFront) {
    const cook = right - foyer;
    const wash = back > cook * 2.1 ? 4.2 + rng() * 2 : 0;
    if (right < 9 || cook < 5.96 || back - wash < 8) return null;
    put(living, left, 0, right, front);
    put(kitchen, left + foyer, front, cook, back - wash);
    if (wash) put(extra('utility-1', 'utility', 'Utility'), left + foyer, D - wash, cook, wash);
    return finish();
  }
  const cook = Math.max(6.2, front / 2.15) + rng();
  if (right - cook < 9 || right - foyer < 7) return null;
  put(living, left, 0, right - cook, front);
  put(kitchen, W - cook, 0, cook, front);
  put(extra('dining-1', 'dining', 'Dining'), left + foyer, front, right - foyer, back);
  return finish();
}

/**
 * Studio: the room across the whole window wall; bath, foyer and kitchen side by side behind it. A narrow
 * studio has the kitchen between room and bath instead, with the foyer running past both.
 */
function arrangeStudio(c: Constraints, entry: 'N' | 'S', rng: () => number, k: number): Arrangement | null {
  const kit = begin(c, entry, k);
  if (!kit) return null;
  const { W, D, living, kitchen, common, put, extra, finish } = kit;
  if (W < 14.8 && rng() < 0.6) {
    const foyer = FRONT + rng() ** 2;
    const wet = 4.6 + rng() * 1.6;
    const cook = 6 + rng() * 2;
    const front = D - wet - cook;
    if (W - foyer < 6 || front < 10) return null;
    put(living, 0, 0, W, front);
    put(extra('hallway-1', 'hallway', 'Foyer'), 0, front, foyer, wet + cook);
    put(kitchen, foyer, front, W - foyer, cook);
    put(common, foyer, front + cook, W - foyer, wet);
    return finish();
  }
  const back = 7 + rng() * 5;
  const cols = share(W, [
    { min: 4.5, max: 8, w: 1 },
    { min: FRONT, max: 6, w: 0.5 },
    { min: 6, max: 12, w: 1 + rng() * 2 },
  ]);
  if (!cols || D - back < 10) return null;
  put(living, 0, 0, W, D - back);
  put(common, 0, D - back, cols[0], back);
  put(extra('hallway-1', 'hallway', 'Foyer'), cols[0], D - back, cols[1], back);
  put(kitchen, cols[0] + cols[1], D - back, cols[2], back);
  return finish();
}
