import type { Balcony, Constraints, Door, FloorPlan, Issue, PlacedRoom, Rect, RoomType, Side, Window } from '../schema';
import { furnishFloor, interior } from './furniture';
import { OPPOSITE } from './rules';

/**
 * Balconies: a slab outside one of the building's walls, reached from a room by a sliding glass door.
 * `hangBalcony` works on any wall and is shared by homes and flats; `homeBalconies` decides which rooms
 * of a house get one. The rooms and walls stay as they are; only the door, window and furniture move.
 */

const DOOR = 6; // sliding door, ft
const CLEAR = 2.5; // kept free inside the door
const r2 = (n: number) => Math.round(n * 100) / 100;
const horizontal = (side: Side) => side === 'N' || side === 'S';

/** Where a rectangle's `side` lies: y for north and south, x for east and west. */
const edge = (r: Rect, side: Side) => (side === 'N' ? r.y : side === 'S' ? r.y + r.h : side === 'W' ? r.x : r.x + r.w);
/** A rectangle's start and length along the wall on `side`. */
const along = (r: Rect, side: Side): [number, number] => (horizontal(side) ? [r.x, r.w] : [r.y, r.h]);

/** Whether the room has an outside wall on that side, long enough for a door. */
export const facesOut = (r: Rect, building: Rect, side: Side) => Math.abs(edge(r, side) - edge(building, side)) < 0.05 && along(r, side)[1] >= 5;

/** Free lengths of the outside wall inside a room: nothing stands within reach of them. */
function gaps(floor: FloorPlan, room: PlacedRoom, building: Rect, side: Side): [number, number][] {
  const inner = interior(room, building);
  const at = edge(inner, side);
  const inward = side === 'N' || side === 'W' ? [at, at + CLEAR] : [at - CLEAR, at];
  const [start, len] = along(inner, side);
  const busy = floor.furniture
    .filter((f) => {
      const [a, d] = horizontal(side) ? [f.y, f.h] : [f.x, f.w];
      return f.roomId === room.id && f.kind !== 'decor' && a < inward[1] - 0.01 && a + d > inward[0] + 0.01;
    })
    .map((f): [number, number] => [along(f, side)[0], along(f, side)[0] + along(f, side)[1]])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let from = start;
  for (const [a, b] of busy) {
    if (a > from) out.push([from, a]);
    from = Math.max(from, b);
  }
  if (start + len > from) out.push([from, start + len]);
  return out;
}

/** The floor with a sliding door at `mid`, the window moved out of its way and the room furnished round it. */
function withDoor(floor: FloorPlan, room: PlacedRoom, building: Rect, side: Side, mid: number, width: number, studio: boolean): FloorPlan {
  const h = horizontal(side);
  const wall = edge(room, side);
  const orientation = h ? 'h' : 'v';
  const first = side === 'N' || side === 'W';
  const spot = (t: number) => (h ? { x: r2(t), y: wall } : { x: wall, y: r2(t) });
  const door: Door = { ...spot(mid), orientation, width: r2(width), kind: 'sliding', into: room.id, swing: first ? 1 : -1, hinge: 'start', external: true };
  const windows: Window[] = floor.windows.filter((w) => !(w.roomId === room.id && w.orientation === orientation && Math.abs((h ? w.y : w.x) - wall) < 0.05));
  // A narrow door leaves room for a window beside it.
  const [start, len] = along(interior(room, building), side);
  const left = mid - width / 2 - start;
  const right = start + len - mid - width / 2;
  const rest = Math.max(left, right);
  if (width < 5 && rest >= 3)
    windows.push({ ...spot(left >= right ? start + left / 2 : start + len - right / 2), orientation, width: r2(Math.min(4, rest - 1)), roomId: room.id, kind: 'window', outward: first ? -1 : 1 });
  const next = { ...floor, doors: [...floor.doors, door], windows };
  // Rooms are furnished independently of each other, so only this one is done again, in its old place in the list.
  const at = floor.furniture.findIndex((f) => f.roomId === room.id);
  const others = floor.furniture.filter((f) => f.roomId !== room.id);
  const cut = at < 0 ? others.length : at;
  return { ...next, furniture: [...others.slice(0, cut), ...furnishFloor({ ...next, rooms: [room] }, building, studio), ...others.slice(cut)] };
}

const pieces = (f: FloorPlan, room: PlacedRoom) => f.furniture.filter((x) => x.roomId === room.id && x.kind !== 'decor').length;

/** The floor with a balcony up to `nominal` ft wide and `depth` ft deep off `room`, or null when no door fits. */
export function hangBalcony(floor: FloorPlan, room: PlacedRoom, building: Rect, side: Side, nominal: number, depth: number, label: string, studio = false): FloorPlan | null {
  const [start, len] = along(room, side);
  const centre = start + len / 2;
  // Where the furniture leaves the wall free, the widest and most central place; else furnish the room again round a door.
  const spot = gaps(floor, room, building, side)
    .map(([x0, x1]) => ({ x0, x1, width: Math.min(DOOR, nominal - 1, x1 - x0 - 0.5) }))
    .filter((g) => g.width >= 3)
    .map((g) => ({ ...g, mid: Math.min(Math.max(centre, g.x0 + 0.25 + g.width / 2), g.x1 - 0.25 - g.width / 2) }))
    .sort((p, q) => q.width - p.width || Math.abs(p.mid - centre) - Math.abs(q.mid - centre))[0];
  const tries = spot
    ? [withDoor(floor, room, building, side, spot.mid, spot.width, studio)]
    : [0.5, 0.25, 0.75].flatMap((t) => [4, 3].filter((w) => w + 1 <= len).map((w) => withDoor(floor, room, building, side, Math.min(Math.max(start + len * t, start + w / 2 + 1), start + len - w / 2 - 1), w, studio)));
  const best = tries.sort((p, q) => pieces(q, room) - pieces(p, room))[0];
  if (!best) return null;
  const door = best.doors[best.doors.length - 1];
  const w = r2(Math.min(nominal, len));
  // Centred on its door, but never in front of the next room.
  const at = r2(Math.min(Math.max((horizontal(side) ? door.x : door.y) - w / 2, start), start + len - w));
  const wall = edge(building, side);
  const out = r2(side === 'N' || side === 'W' ? wall - depth : wall);
  const balcony: Balcony = { ...(horizontal(side) ? { x: at, y: out, w, h: depth } : { x: out, y: at, w: depth, h: w }), roomId: room.id, label, side };
  return { ...best, balconies: [...(floor.balconies ?? []), balcony] };
}

// ---------- homes ----------

/** Rooms that can have one, the likeliest first. */
const OPEN_TO: RoomType[] = ['master_bedroom', 'living', 'bedroom', 'study', 'dining', 'kitchen'];
const NOMINAL: Partial<Record<RoomType, number>> = { living: 12, kitchen: 6 };
const MUST_KEEP = ['bed_king', 'bed_queen', 'bed_single', 'wardrobe', 'sofa3', 'sofa2', 'dining_table', 'hob', 'desk'];
const NAME: Partial<Record<RoomType, string>> = { master_bedroom: 'master bedroom', living: 'living room', bedroom: 'bedroom', study: 'study', dining: 'dining room', kitchen: 'kitchen' };

const kept = (f: FloorPlan, room: PlacedRoom) => f.furniture.filter((x) => x.roomId === room.id && MUST_KEEP.includes(x.kind)).length;

/**
 * Balconies on the upper floors of a house, on the road side unless the back was asked for. They hang over the
 * ground between the house and the setback line (see computeSite), never past it.
 * `short`: how many of the balconies asked for could not be made.
 */
export function homeBalconies(floors: FloorPlan[], building: Rect, c: Constraints): { floors: FloorPlan[]; made: number; short: number; issues: Issue[] } {
  const wish = c.balcony!;
  const none = (message: string) => ({ floors, made: 0, short: 1, issues: [{ severity: 'warning' as const, code: 'balcony', message }] });
  if (floors.length < 2) return none('A balcony needs an upper floor, and this house has only a ground floor. Ask for G+1 to get one.');
  const front = c.plot.roadSide;
  const sides = (wish.sides?.length ? wish.sides : ['front' as const]).map((s) => (s === 'front' ? front : OPPOSITE[front]));
  const upper = floors.flatMap((f, k) => (k > 0 ? f.rooms.filter((r) => !r.id.includes('@')).map((room) => ({ k, room })) : []));
  // "The bedroom" is the master bedroom when that is the only one upstairs.
  const isUp = (t: RoomType) => upper.some(({ room }) => room.type === t);
  const named = [...new Set((wish.rooms ?? []).map((t) => (t === 'bedroom' && !isUp(t) && isUp('master_bedroom') ? 'master_bedroom' : t)))];
  // More balconies than rooms named: the rest go wherever they suit.
  const extra = !!wish.count && wish.count > named.length;
  const types = named.length ? [...named, ...(extra ? OPEN_TO.slice(0, 4).filter((t) => !named.includes(t)) : [])] : OPEN_TO.slice(0, 4);
  const asked = upper.filter(({ room }) => types.includes(room.type));
  const missing = named.filter((t) => !isUp(t));
  const choices = asked
    .flatMap(({ k, room }) => sides.filter((s) => facesOut(room, building, s)).map((side) => ({ k, room, side })))
    .sort((a, b) => types.indexOf(a.room.type) - types.indexOf(b.room.type) || a.k - b.k || b.room.area - a.room.area);

  const out = [...floors];
  const got: { room: PlacedRoom; side: Side }[] = [];
  const want = wish.count ?? (named.length && !wish.every ? named.length : Infinity);
  // A named room comes first for each name; a side asked for gets its first balcony before another gets a second.
  const take = (pick: typeof choices) => {
    for (const { k, room, side } of pick) {
      if (got.length >= want) return;
      if (got.some((g) => g.room === room)) continue;
      const next = hangBalcony(out[k], room, building, side, NOMINAL[room.type] ?? 10, wish.depth, `Balcony (${room.label})`);
      if (!next || kept(next, room) < kept(out[k], room)) continue;
      out[k] = next;
      got.push({ room, side });
      if (pick === choices) continue;
      return;
    }
  };
  for (const t of named) take(choices.filter((x) => x.room.type === t));
  for (const s of sides) if (!got.some((g) => g.side === s)) take(choices.filter((x) => x.side === s));
  if (want > got.length && (wish.every || wish.count || !named.length)) take(choices);

  const place = sides.length > 1 ? 'at the front or back' : sides[0] === front ? 'on the road side' : 'at the back';
  const issues: Issue[] = [];
  for (const t of missing) issues.push({ severity: 'warning', code: 'balcony', message: `The ${NAME[t]} has no balcony because it is on the ground floor.` });
  const without = named.filter((t) => !missing.includes(t) && !got.some((g) => g.room.type === t));
  for (const t of without) issues.push({ severity: 'warning', code: 'balcony', message: `The ${NAME[t]} has no balcony: it has no outside wall ${place} with room for a door.` });
  if (wish.every && named.length) {
    const left = asked.filter(({ room }) => !without.includes(room.type) && !got.some((g) => g.room === room)).map(({ room }) => room.label);
    if (left.length) issues.push({ severity: 'info', code: 'balcony', message: `No balcony for ${left.join(', ')}: not ${place}.` });
  }
  if (!got.length && !issues.length) issues.push({ severity: 'warning', code: 'balcony', message: `No balcony fits: no upstairs room has an outside wall ${place} with room for a door.` });
  else if (wish.count && got.length < wish.count) issues.push({ severity: 'info', code: 'balcony', message: `${got.length} of the ${wish.count} balconies fit; no other upstairs room has an outside wall ${place}.` });
  const short = named.length && !extra ? missing.length + without.length : wish.count ? Math.max(0, wish.count - got.length) : got.length ? 0 : 1;
  return { floors: out, made: got.length, short, issues };
}
