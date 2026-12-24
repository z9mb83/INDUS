import { WALL, type Door, type FloorPlan, type Issue, type PlacedRoom, type Rect, type Side } from '../schema';
import { center, sharedWall, type Wall } from './geometry';

export const MIN_DOOR_WALL = 3;

const PRIVATE = new Set(['master_bedroom', 'bedroom', 'bathroom', 'toilet', 'study', 'pooja', 'store', 'utility', 'kitchen']);
const OPEN_PAIRS = new Set(['living|dining', 'dining|living', 'living|hallway', 'hallway|living', 'dining|hallway', 'hallway|dining', 'staircase|hallway', 'hallway|staircase', 'staircase|living', 'living|staircase', 'staircase|dining', 'dining|staircase', 'hallway|hallway']);

/** Standard door widths in feet (NBC: habitable 3', bath/WC 2'6"). */
function leafWidth(r: PlacedRoom): number {
  if (r.type === 'bathroom' || r.type === 'toilet') return 2.5;
  if (r.type === 'pooja' || r.type === 'store') return 2.5;
  return 3;
}

/**
 * Build a drafted door on a shared wall. Hinged doors sit near one end of the
 * wall (the end nearest the room you come from), hinged on that side so the
 * leaf folds back against the side wall, and swing into `into`.
 */
export function makeDoor(wall: Wall, into: PlacedRoom, from: PlacedRoom | null, kind: Door['kind'], want: number): Door {
  const along = wall.orientation === 'h' ? 'x' : 'y';
  const s0 = along === 'x' ? wall.x0 : wall.y0;
  const s1 = along === 'x' ? wall.x1 : wall.y1;
  const len = s1 - s0;
  const width = Math.max(2, Math.min(want, len - 0.6));
  const fixed = along === 'x' ? wall.y0 : wall.x0;
  const [icx, icy] = center(into);
  const swing: 1 | -1 = (along === 'x' ? icy > fixed : icx > fixed) ? 1 : -1;
  let mid: number;
  let hinge: Door['hinge'] = 'start';
  if (kind === 'opening') {
    mid = (s0 + s1) / 2;
  } else {
    const ref = from ? (along === 'x' ? center(from)[0] : center(from)[1]) : (s0 + s1) / 2;
    const nearStart = Math.abs(ref - s0) <= Math.abs(ref - s1);
    const jamb = WALL.int / 2 + 0.35;
    mid = nearStart ? s0 + jamb + width / 2 : s1 - jamb - width / 2;
    mid = Math.min(Math.max(mid, s0 + width / 2 + 0.2), s1 - width / 2 - 0.2);
    hinge = nearStart ? 'start' : 'end';
  }
  return {
    x: along === 'x' ? mid : fixed,
    y: along === 'x' ? fixed : mid,
    orientation: wall.orientation,
    width,
    kind,
    into: into.id,
    swing,
    hinge,
  };
}

/** Decide which way a door between two rooms is drafted. */
function doorBetween(a: PlacedRoom, b: PlacedRoom, wall: Wall): Door {
  if (OPEN_PAIRS.has(`${a.type}|${b.type}`)) return makeDoor(wall, a, b, 'opening', a.type === 'staircase' || b.type === 'staircase' ? 3.5 : Math.min(6, wall.length * 0.6));
  // Leaf swings into the more private room.
  const [into, from] = PRIVATE.has(a.type) && !(PRIVATE.has(b.type) && b.type === 'bathroom') ? [a, b] : [b, a];
  return makeDoor(wall, into, from, 'single', leafWidth(into));
}

/** Place doors: each room opens into its parent (attached bath) or the best circulation neighbour. */
export function computeDoors(
  floor: FloorPlan,
  building: Rect,
  roadSide: Side,
  parents: Map<string, string | undefined>,
  extra: Side[] = [],
): { doors: Door[]; issues: Issue[]; unreachable: string[]; through: string[] } {
  // Service ducts are closed shafts: no doors, not part of circulation.
  const rooms = floor.rooms.filter((r) => !r.id.startsWith('duct-'));
  const doors: Door[] = [];
  const issues: Issue[] = [];
  const edges = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!edges.has(a)) edges.set(a, new Set());
    if (!edges.has(b)) edges.set(b, new Set());
    edges.get(a)!.add(b);
    edges.get(b)!.add(a);
  };
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const baseId = (id: string) => id.split('@')[0];
  const prefOrder = (r: PlacedRoom): string[] => {
    if (r.type === 'kitchen') return ['dining', 'hallway', 'living'];
    if (r.type === 'staircase') return ['hallway', 'living', 'dining'];
    if (r.type === 'living') return ['hallway', 'dining'];
    if (r.type === 'dining') return ['living', 'hallway'];
    if (r.type === 'hallway') return ['living', 'dining', 'hallway', 'staircase'];
    return ['hallway', 'living', 'dining', 'staircase'];
  };
  const connect = (a: PlacedRoom, b: PlacedRoom): boolean => {
    if (edges.get(a.id)?.has(b.id)) return true;
    const wall = sharedWall(a, b);
    if (!wall || wall.length < MIN_DOOR_WALL) return false;
    doors.push(doorBetween(a, b, wall));
    link(a.id, b.id);
    return true;
  };

  for (const r of rooms) {
    const parentBase = parents.get(baseId(r.id));
    const parent = parentBase ? rooms.find((p) => baseId(p.id) === parentBase) : undefined;
    const candidates: PlacedRoom[] = [];
    if (parent) candidates.push(parent);
    for (const t of prefOrder(r)) candidates.push(...rooms.filter((o) => o.id !== r.id && o.type === t));
    for (const n of candidates) if (connect(r, n)) break;
  }

  // Open-plan links between neighbouring circulation spaces (living <-> passage <-> stairs).
  const circ = (r: PlacedRoom) => ['hallway', 'living', 'dining', 'staircase'].includes(r.type);
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) if (circ(rooms[i]) && circ(rooms[j])) connect(rooms[i], rooms[j]);

  // Main entrance: a double door on the road-facing wall (ground floor only).
  let entry: string | undefined;
  if (floor.level === 0) {
    const e = 0.05;
    const outerWall = (r: PlacedRoom, side: Side): Wall | null => {
      switch (side) {
        case 'N':
          return Math.abs(r.y - building.y) < e ? { orientation: 'h', x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y, length: r.w } : null;
        case 'S':
          return Math.abs(r.y + r.h - (building.y + building.h)) < e ? { orientation: 'h', x0: r.x, x1: r.x + r.w, y0: r.y + r.h, y1: r.y + r.h, length: r.w } : null;
        case 'W':
          return Math.abs(r.x - building.x) < e ? { orientation: 'v', x0: r.x, x1: r.x, y0: r.y, y1: r.y + r.h, length: r.h } : null;
        case 'E':
          return Math.abs(r.x + r.w - (building.x + building.w)) < e ? { orientation: 'v', x0: r.x + r.w, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, length: r.h } : null;
      }
    };
    const frontWall = (r: PlacedRoom) => outerWall(r, roadSide);
    for (const t of ['living', 'hallway', 'dining']) {
      const r = rooms.find((x) => x.type === t && frontWall(x) && frontWall(x)!.length >= 4);
      if (!r) continue;
      const wall = frontWall(r)!;
      const double = wall.length >= 7;
      const d = makeDoor(wall, r, null, double ? 'double' : 'single', double ? 4 : 3.5);
      // Main door: centred-ish on the wall, leaves swing inward.
      doors.push({ ...d, main: true, external: true });
      entry = r.id;
      if (t !== 'living') issues.push({ severity: 'info', code: 'entry-not-living', message: `Main door opens into the ${r.label}; the living room is not on the road side.` });
      break;
    }
    if (!entry) {
      // Fallback: enter through any dry room on the road side (never a bath, toilet or pooja).
      const r = rooms
        .filter((x) => !['bathroom', 'toilet', 'pooja', 'staircase'].includes(x.type) && (frontWall(x)?.length ?? 0) >= 3)
        .sort((a, b) => frontWall(b)!.length - frontWall(a)!.length)[0];
      if (r) {
        doors.push({ ...makeDoor(frontWall(r)!, r, null, 'single', 3), main: true, external: true });
        entry = r.id;
        issues.push({ severity: 'warning', code: 'entry-not-living', message: `Main door opens into the ${r.label}; no living room or passage reaches the road side.` });
      } else issues.push({ severity: 'warning', code: 'no-entry', message: 'No living room, passage or dining touches the road-side wall for a main door.' });
    }
    // Second entrances the user asked for: a single door on that side, into the most public room there.
    const SIDE_NAME = { N: 'north', E: 'east', S: 'south', W: 'west' } as const;
    const ORDER = ['living', 'hallway', 'dining', 'staircase', 'kitchen', 'utility', 'study', 'store'];
    for (const side of extra) {
      if (side === roadSide) continue;
      const r = rooms
        .filter((x) => ORDER.includes(x.type) && (outerWall(x, side)?.length ?? 0) >= 3.5)
        .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || outerWall(b, side)!.length - outerWall(a, side)!.length)[0];
      if (!r) {
        issues.push({ severity: 'warning', code: 'no-entry', message: `No hall, passage or kitchen reaches the ${SIDE_NAME[side]} wall for the ${SIDE_NAME[side]} entrance.` });
        continue;
      }
      doors.push({ ...makeDoor(outerWall(r, side)!, r, null, 'single', 3.5), external: true });
    }
  } else {
    entry = rooms.find((r) => r.type === 'staircase')?.id;
  }

  // Reachability from the entrance (or staircase upstairs), with a repair pass.
  const unreachable: string[] = [];
  if (entry) {
    const reach = () => {
      const seen = new Set([entry!]);
      const queue = [entry!];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const n of edges.get(cur) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
      }
      return seen;
    };
    const passable = new Set(['hallway', 'living', 'dining', 'staircase']);
    // Fallback rooms a door may open from, after the circulation spaces: a common bath off a bedroom,
    // a pooja/store/study/utility off the kitchen or any dry room. Never through a bath or toilet.
    const WET = new Set(['bathroom', 'toilet']);
    const fallback = (r: PlacedRoom, n: PlacedRoom): boolean => {
      if (WET.has(n.type)) return false;
      if (WET.has(r.type)) return n.type === 'bedroom' || n.type === 'master_bedroom' || n.type === 'utility';
      if (r.type === 'kitchen') return n.type === 'utility' || n.type === 'store';
      return true;
    };
    let seen = reach();
    for (const tier of [(r: PlacedRoom, n: PlacedRoom) => passable.has(n.type), fallback]) {
      for (let pass = 0; pass < rooms.length; pass++) {
        let changed = false;
        for (const r of rooms) {
          if (seen.has(r.id)) continue;
          const via = rooms.find((n) => seen.has(n.id) && tier(r, n) && (sharedWall(r, n)?.length ?? 0) >= MIN_DOOR_WALL);
          if (!via || !connect(r, via)) continue;
          seen = reach();
          changed = true;
        }
        if (!changed) break;
      }
    }
    for (const r of rooms) if (!seen.has(r.id)) unreachable.push(r.id);
    if (unreachable.length)
      issues.push({
        severity: 'warning',
        code: 'unreachable',
        message: `Not reachable from the ${floor.level === 0 ? 'main door' : 'staircase'}: ${unreachable.map((id) => byId.get(id)?.label ?? id).join(', ')}.`,
        rooms: unreachable,
      });
  }
  // Every bedroom should be reached from the door (or stair) without walking through another bedroom.
  const BED = new Set(['bedroom', 'master_bedroom']);
  const open = new Set<string>();
  if (entry) {
    const queue = [entry];
    open.add(entry);
    while (queue.length) {
      const cur = queue.shift()!;
      for (const n of edges.get(cur) ?? []) if (!open.has(n) && !BED.has(byId.get(n)?.type ?? '')) (open.add(n), queue.push(n));
    }
  }
  // The same for the kitchen, a passage or a pooja: none should be reached only by crossing a bedroom.
  // (Baths and dressing rooms are left out: they are meant to be entered from their bedroom.)
  const crossesBedroom = (r: PlacedRoom) => (BED.has(r.type) ? ![...(edges.get(r.id) ?? [])].some((n) => open.has(n)) : !['bathroom', 'toilet'].includes(r.type) && !parents.get(baseId(r.id)) && !open.has(r.id));
  const through = entry ? rooms.filter((r) => !unreachable.includes(r.id) && crossesBedroom(r)) : [];
  if (through.length)
    issues.push({
      severity: 'warning',
      code: 'walk-through',
      message: `Reached only through a bedroom: ${through.map((r) => r.label).join(', ')}.`,
      rooms: through.map((r) => r.id),
    });
  return { doors, issues, unreachable, through: through.map((r) => r.id) };
}
