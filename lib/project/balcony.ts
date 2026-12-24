import { type Balcony, type Door, type FloorPlan, type Layout, type PlacedRoom, type Window } from '../schema';
import { furnishFloor, interior } from '../solver/furniture';
import { M_PER_FT, SQFT_PER_M2, type ProjectInput } from './types';

/**
 * Balconies on the long outside wall of a flat: one off the living room, and one off the master
 * bedroom from 3BHK up. They hang outside the flat's own box, so the rooms, the carpet area and the
 * FSI stay as they are; the towers keep the depth free around them.
 */

/** How wide each balcony is made (ft). Fixed per flat type, so areas are known before the rooms are drawn. */
export function balconyWidths(bhk: number): { living: number; master: number } {
  return { living: bhk <= 1 ? 8 : bhk === 2 ? 9 : bhk === 3 ? 11 : 11.5, master: bhk >= 3 ? 8 : 0 };
}

/** Balcony area of one flat, sq ft; 0 when the project has no balconies. */
export function balconySqft(bhk: number, input: ProjectInput): number {
  const w = balconyWidths(bhk);
  return Math.round((w.living + w.master) * (input.balcony?.depth ?? 0));
}

/** Depth to keep free in front of each long side of a tower, m. */
export const balconyReach = (input: ProjectInput) => (input.balcony?.depth ?? 0) * M_PER_FT;

export const balconyM2 = (sqft: number) => sqft / SQFT_PER_M2;

const DOOR = 6; // sliding door, ft
const CLEAR = 2.5; // kept free inside the door
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Free lengths of the outside wall inside a room: nothing stands within reach of them. */
function gaps(floor: FloorPlan, room: PlacedRoom, plan: Layout, side: 'N' | 'S'): [number, number][] {
  const inner = interior(room, plan.building);
  const y0 = side === 'N' ? inner.y : inner.y + inner.h - CLEAR;
  const busy = floor.furniture
    .filter((f) => f.roomId === room.id && f.kind !== 'decor' && f.y < y0 + CLEAR - 0.01 && f.y + f.h > y0 + 0.01)
    .map((f): [number, number] => [f.x, f.x + f.w])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = inner.x;
  for (const [a, b] of busy) {
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (inner.x + inner.w > at) out.push([at, inner.x + inner.w]);
  return out;
}

/** The floor with a sliding door at `mid`, the window moved out of its way and the room furnished round it. */
function withDoor(floor: FloorPlan, room: PlacedRoom, plan: Layout, side: 'N' | 'S', mid: number, width: number, studio: boolean): FloorPlan {
  const y = side === 'N' ? room.y : room.y + room.h;
  const door: Door = { x: r2(mid), y, orientation: 'h', width: r2(width), kind: 'sliding', into: room.id, swing: side === 'N' ? 1 : -1, hinge: 'start', external: true };
  const windows: Window[] = floor.windows.filter((w) => !(w.roomId === room.id && w.orientation === 'h' && Math.abs(w.y - y) < 0.05));
  // A narrow door leaves room for a window beside it.
  const inner = interior(room, plan.building);
  const left = mid - width / 2 - inner.x;
  const right = inner.x + inner.w - mid - width / 2;
  const rest = Math.max(left, right);
  if (width < 5 && rest >= 3) {
    const x = left >= right ? inner.x + left / 2 : inner.x + inner.w - right / 2;
    windows.push({ x: r2(x), y, orientation: 'h', width: r2(Math.min(4, rest - 1)), roomId: room.id, kind: 'window', outward: side === 'N' ? -1 : 1 });
  }
  const next = { ...floor, doors: [...floor.doors, door], windows };
  return { ...next, furniture: furnishFloor(next, plan.building, studio) };
}

const pieces = (f: FloorPlan, room: PlacedRoom) => f.furniture.filter((x) => x.roomId === room.id && x.kind !== 'decor').length;

/** Add balconies `depth` ft deep to a planned flat, on its long outside wall. */
export function addBalconies(plan: Layout, side: 'N' | 'S', depth: number, bhk: number): Layout {
  const want = balconyWidths(bhk);
  const b = plan.building;
  const studio = !plan.floors.some((f) => f.rooms.some((r) => r.type === 'bedroom' || r.type === 'master_bedroom'));
  const floors = [...plan.floors];
  for (const [type, nominal, label] of [
    ['living', want.living, 'Balcony'],
    ['master_bedroom', want.master, 'Balcony (Master)'],
  ] as const) {
    if (!nominal) continue;
    const outside = (r: PlacedRoom) => r.type === type && Math.abs((side === 'N' ? r.y : r.y + r.h) - (side === 'N' ? b.y : b.y + b.h)) < 0.05 && r.w >= 5;
    const k = floors.findIndex((f) => f.rooms.some(outside));
    if (k < 0) continue;
    const room = floors[k].rooms.filter(outside).sort((x, y) => y.w - x.w)[0];
    const centre = room.x + room.w / 2;
    // Where the furniture leaves the wall free, the widest and most central place; else furnish the room again round a door.
    const spot = gaps(floors[k], room, plan, side)
      .map(([x0, x1]) => ({ x0, x1, width: Math.min(DOOR, nominal - 1, x1 - x0 - 0.5) }))
      .filter((g) => g.width >= 3)
      .map((g) => ({ ...g, mid: Math.min(Math.max(centre, g.x0 + 0.25 + g.width / 2), g.x1 - 0.25 - g.width / 2) }))
      .sort((p, q) => q.width - p.width || Math.abs(p.mid - centre) - Math.abs(q.mid - centre))[0];
    const tries = spot
      ? [withDoor(floors[k], room, plan, side, spot.mid, spot.width, studio)]
      : [0.5, 0.25, 0.75].flatMap((t) => [4, 3].filter((w) => w + 1 <= room.w).map((w) => withDoor(floors[k], room, plan, side, Math.min(Math.max(room.x + room.w * t, room.x + w / 2 + 1), room.x + room.w - w / 2 - 1), w, studio)));
    const best = tries.sort((p, q) => pieces(q, room) - pieces(p, room))[0];
    if (!best) continue;
    const door = best.doors[best.doors.length - 1];
    const w = r2(Math.min(nominal, room.w));
    // Centred on its door, but never in front of the next room.
    const x = r2(Math.min(Math.max(door.x - w / 2, room.x), room.x + room.w - w));
    const balcony: Balcony = { x, y: r2(side === 'N' ? b.y - depth : b.y + b.h), w, h: depth, roomId: room.id, label, side };
    floors[k] = { ...best, balconies: [...(floors[k].balconies ?? []), balcony] };
  }
  return { ...plan, floors };
}
