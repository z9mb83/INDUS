import type {
  Adjustments,
  Constraints,
  Direction,
  RoomRequest,
  RoomSpec,
  RoomType,
  Requirements,
  Side,
} from '../schema';
import { computeSite } from './site';
import {
  DEFAULT_FORBIDDEN,
  DEFAULT_REQUIRED,
  LAWN_AREA,
  OPPOSITE,
  ROOM_DEFAULTS,
  SIZE_FACTOR,
  VASTU,
  defaultSetbacks,
  dirDistance,
} from './rules';

const GROUND_ONLY: RoomType[] = ['living', 'dining', 'kitchen', 'pooja', 'store', 'utility', 'staircase'];

/** Decide which floor each requested room goes on. */
function assignFloors(rooms: RoomRequest[], floors: number): number[] {
  if (floors <= 1) return rooms.map(() => 0);
  // A floor the user chose wins; when they placed every room, nothing else is decided here.
  if (rooms.every((r) => r.floor !== undefined)) return rooms.map((r) => Math.min(r.floor!, floors - 1));
  const result: number[] = rooms.map((r) => (r.floor !== undefined ? Math.min(r.floor, floors - 1) : GROUND_ONLY.includes(r.type) ? 0 : -1));
  // Keep one bedroom (elders / guests) on the ground floor, move the rest up.
  let groundBedroomKept = false;
  const bedroomIdx = rooms
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => (r.type === 'bedroom' || r.type === 'master_bedroom') && r.floor === undefined)
    .sort((a, b) => (a.r.type === 'bedroom' ? -1 : 1) - (b.r.type === 'bedroom' ? -1 : 1));
  let upper = 1;
  for (const { i } of bedroomIdx) {
    if (!groundBedroomKept && bedroomIdx.length > 1) {
      result[i] = 0;
      groundBedroomKept = true;
    } else {
      result[i] = upper;
      upper = upper + 1 >= floors ? 1 : upper + 1;
    }
  }
  // Study goes up, common bathrooms/toilets: first one on ground, others up.
  let groundBathKept = false;
  rooms.forEach((r, i) => {
    if (result[i] !== -1) return;
    if ((r.type === 'bathroom' || r.type === 'toilet') && !groundBathKept) {
      result[i] = 0;
      groundBathKept = true;
    } else result[i] = Math.min(1, floors - 1);
  });
  return result;
}

/**
 * Road-relative zoning (standard residential planning, no Vastu):
 * public rooms at the front by the road and entrance, private rooms at the
 * back, service rooms to one side next to dining.
 * lat: L/M/R as seen from the road looking into the plot; depth: F(ront)/M/B(ack).
 */
type Lat = 'L' | 'M' | 'R';
type Depth = 'F' | 'M' | 'B';
const ZONING: Partial<Record<RoomType, [Lat, Depth][]>> = {
  living: [['L', 'F']],
  dining: [['M', 'M']],
  kitchen: [['R', 'M']],
  master_bedroom: [['L', 'B']],
  bedroom: [['R', 'B'], ['M', 'B'], ['L', 'M'], ['R', 'F']],
  bathroom: [['M', 'B'], ['R', 'B']],
  toilet: [['R', 'F'], ['M', 'M']],
  pooja: [['R', 'F']],
  study: [['R', 'F'], ['L', 'M']],
  store: [['R', 'B']],
  utility: [['R', 'B']],
  staircase: [['R', 'F']],
};

const LEFT: Record<Side, Side> = { N: 'E', S: 'W', E: 'S', W: 'N' };

export function relDir(roadSide: Side, lat: Lat, depth: Depth): Direction {
  const sides: Side[] = [];
  if (depth === 'F') sides.push(roadSide);
  if (depth === 'B') sides.push(OPPOSITE[roadSide]);
  if (lat === 'L') sides.push(LEFT[roadSide]);
  if (lat === 'R') sides.push(OPPOSITE[LEFT[roadSide]]);
  const ns = sides.find((s) => s === 'N' || s === 'S') ?? '';
  const ew = sides.find((s) => s === 'E' || s === 'W') ?? '';
  return ((ns + ew) || 'C') as Direction;
}

function pickDirection(
  type: RoomType,
  roadSide: Side,
  vastu: Requirements['vastu'],
  used: Map<string, number>,
  floor: number,
): Direction | undefined {
  if (type === 'hallway') return 'C';
  if (vastu === 'off') {
    const options = ZONING[type];
    if (!options) return undefined;
    const key = `${floor}:${type === 'master_bedroom' ? 'master' : type}`;
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    const [lat, depth] = options[n % options.length];
    return relDir(roadSide, lat, depth);
  }
  const prefs = VASTU[type].prefer;
  if (type === 'living') {
    // Living rooms want both Vastu placement and the entrance (road) side.
    return [...prefs].sort(
      (a, b) =>
        prefs.indexOf(a) * 0.6 + dirDistance(a, roadSide) - (prefs.indexOf(b) * 0.6 + dirDistance(b, roadSide)),
    )[0];
  }
  const key = `${floor}:${type === 'master_bedroom' ? 'bedroom' : type}`;
  const n = used.get(key) ?? 0;
  used.set(key, n + 1);
  return prefs[n % prefs.length];
}

function makeId(type: RoomType, existing: Set<string>): string {
  let i = 1;
  while (existing.has(`${type}-${i}`)) i++;
  const id = `${type}-${i}`;
  existing.add(id);
  return id;
}

function expandRooms(
  requests: RoomRequest[],
  floorsFor: number[],
  req: Pick<Requirements, 'plot' | 'vastu'>,
  existing: Set<string>,
  used: Map<string, number>,
  labelCounts: Map<string, number>,
): RoomSpec[] {
  const out: RoomSpec[] = [];
  // Master bedrooms first so they claim SW before ordinary bedrooms.
  const order = requests
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.type === 'master_bedroom' ? -1 : 0) - (b.r.type === 'master_bedroom' ? -1 : 0));
  for (const { r, i } of order) {
    const d = ROOM_DEFAULTS[r.type];
    const id = makeId(r.type, existing);
    const floor = floorsFor[i];
    const baseLabel = r.label?.trim() || d.label;
    const count = (labelCounts.get(baseLabel) ?? 0) + 1;
    labelCounts.set(baseLabel, count);
    const label = r.label?.trim() ? baseLabel : count > 1 || r.type === 'bedroom' ? `${baseLabel} ${count}` : baseLabel;
    const direction = r.direction ?? pickDirection(r.type, req.plot.roadSide, req.vastu, used, floor);
    out.push({
      id,
      type: r.type,
      label,
      weight: d.weight * SIZE_FACTOR[r.size ?? 'medium'],
      minArea: d.minArea,
      minSide: d.minSide,
      direction,
      pinned: r.direction ? true : undefined,
      floor,
    });
    if (r.attachedBath && (r.type === 'bedroom' || r.type === 'master_bedroom')) {
      const bd = ROOM_DEFAULTS.bathroom;
      out.push({
        id: `bath-${id}`,
        type: 'bathroom',
        label: `Bath (${label})`,
        weight: bd.weight,
        minArea: bd.minArea,
        minSide: bd.minSide,
        direction,
        parent: id,
        floor,
      });
      existing.add(`bath-${id}`);
    }
  }
  return out;
}

/** Add circulation rooms (passage, staircase, upper-floor lounge) that make the plan usable. */
function addCirculation(rooms: RoomSpec[], floors: number, existing: Set<string>, footprint = Infinity): RoomSpec[] {
  const out = [...rooms];
  if (floors > 1 && !out.some((r) => r.type === 'staircase')) {
    const d = ROOM_DEFAULTS.staircase;
    out.push({ id: makeId('staircase', existing), type: 'staircase', label: d.label, weight: d.weight, minArea: d.minArea, minSide: d.minSide, direction: 'SW', floor: 0 });
  }
  for (let f = 1; f < floors; f++) {
    const onFloor = out.filter((r) => r.floor === f);
    // An upstairs lounge only where the floor's rooms leave space for one (the staircase is added to every floor later).
    const need = onFloor.reduce((s, r) => s + r.minArea, 0) + ROOM_DEFAULTS.staircase.minArea + 70;
    if (onFloor.length > 0 && !onFloor.some((r) => r.type === 'living') && need <= footprint * 0.85) {
      const d = ROOM_DEFAULTS.living;
      out.push({ id: makeId('living', existing), type: 'living', label: 'Family Lounge', weight: d.weight * 0.6, minArea: 70, minSide: 7, direction: 'N', floor: f });
    }
  }
  for (let f = 0; f < floors; f++) {
    const onFloor = out.filter((r) => r.floor === f);
    // Upstairs, two bedrooms need a landing between them, so nobody walks through one to reach the other.
    const beds = onFloor.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length;
    if ((onFloor.length >= 4 || (f > 0 && beds >= 2 && !onFloor.some((r) => r.type === 'living'))) && !onFloor.some((r) => r.type === 'hallway')) {
      const total = onFloor.reduce((s, r) => s + r.weight, 0);
      const d = ROOM_DEFAULTS.hallway;
      out.push({ id: makeId('hallway', existing), type: 'hallway', label: d.label, weight: Math.max(35, total * 0.08), minArea: d.minArea, minSide: d.minSide, direction: 'C', floor: f });
    }
  }
  return out;
}

function defaultPairs(rooms: RoomSpec[]): { required: [string, string][]; forbidden: [string, string][] } {
  const required: [string, string][] = [];
  const forbidden: [string, string][] = [];
  const floors = [...new Set(rooms.map((r) => r.floor))];
  for (const f of floors) {
    const onFloor = rooms.filter((r) => r.floor === f);
    for (const [a, b] of DEFAULT_REQUIRED) {
      const ra = onFloor.find((r) => r.type === a);
      const rb = onFloor.find((r) => r.type === b);
      if (ra && rb) required.push([ra.id, rb.id]);
    }
    for (const [a, b] of DEFAULT_FORBIDDEN) {
      for (const ra of onFloor.filter((r) => r.type === a))
        for (const rb of onFloor.filter((r) => r.type === b)) forbidden.push([ra.id, rb.id]);
    }
  }
  for (const r of rooms) if (r.parent) required.push([r.parent, r.id]);
  return { required, forbidden };
}

export function lawnAreaFor(lawn: Requirements['lawn'], plotArea: number): number {
  return Math.round(LAWN_AREA[lawn] * Math.sqrt(Math.max(plotArea, 600) / 1200));
}

/** Deterministic Requirements -> Constraints. Agents then adjust the result. */
export function requirementsToConstraints(req: Requirements): Constraints {
  const floors = req.plot.floors ?? 1;
  const existing = new Set<string>();
  const used = new Map<string, number>();
  const labelCounts = new Map<string, number>();
  const floorsFor = assignFloors(req.rooms, floors);
  let rooms = expandRooms(req.rooms, floorsFor, req, existing, used, labelCounts);
  const setbacks = req.setbacks ?? defaultSetbacks(req.plot.width, req.plot.depth);
  const across = req.plot.roadSide === 'N' || req.plot.roadSide === 'S';
  const footprint = Math.max(0, (across ? req.plot.width : req.plot.depth) - setbacks.left - setbacks.right) * Math.max(0, (across ? req.plot.depth : req.plot.width) - setbacks.front - setbacks.rear);
  rooms = addCirculation(rooms, floors, existing, footprint);
  const { required, forbidden } = defaultPairs(rooms);
  const notes: string[] = [];
  if (!req.setbacks) notes.push('Setbacks use typical small-plot values; confirm with your local development authority.');
  if (floors > 1) notes.push(`Rooms split across ${floors} floors; staircase position is shared by all floors.`);
  notes.push(...(req.balconyNotes ?? []));
  return {
    plot: req.plot,
    setbacks,
    rooms,
    required,
    forbidden,
    lawnArea: lawnAreaFor(req.lawn, req.plot.width * req.plot.depth),
    parkingCars: req.parkingCars,
    parkingSeparateFromLawn: req.parkingSeparateFromLawn,
    vastu: req.vastu,
    notes,
    ...(req.entrances?.length ? { entrances: req.entrances } : {}),
    ...(req.balcony ? { balcony: req.balcony } : {}),
  };
}

/** Resolve an LLM-provided target ("kitchen", "Bedroom 2", "bedroom-1") to room ids. */
export function resolveTargets(target: string, rooms: RoomSpec[]): string[] {
  const t = target.trim().toLowerCase().replace(/\s+/g, ' ');
  const byId = rooms.filter((r) => r.id.toLowerCase() === t);
  if (byId.length) return byId.map((r) => r.id);
  const byLabel = rooms.filter((r) => r.label.toLowerCase() === t);
  if (byLabel.length) return byLabel.map((r) => r.id);
  const norm = t.replace(/ /g, '_').replace(/s$/, '');
  const aliases: Record<string, RoomType> = {
    living_room: 'living', hall: 'living', drawing_room: 'living', lounge: 'living',
    dining_room: 'dining', master: 'master_bedroom', master_bed: 'master_bedroom',
    bed: 'bedroom', bath: 'bathroom', washroom: 'bathroom', wc: 'toilet', puja: 'pooja',
    prayer_room: 'pooja', office: 'study', stair: 'staircase', stairs: 'staircase',
    passage: 'hallway', corridor: 'hallway', guest_room: 'bedroom', guest_bedroom: 'bedroom',
  };
  const type = (aliases[norm] ?? norm) as RoomType;
  const byType = rooms.filter((r) => r.type === type);
  if (byType.length) return byType.map((r) => r.id);
  const partial = rooms.filter((r) => r.label.toLowerCase().includes(t));
  return partial.map((r) => r.id);
}

/** Apply validated LLM adjustments to constraints. Unknown targets are ignored with a note. */
export function applyAdjustments(c: Constraints, adj: Adjustments): Constraints {
  const notes = [...c.notes];
  let rooms = c.rooms.map((r) => ({ ...r }));
  let lawnArea = c.lawnArea;
  const required = [...c.required];
  const forbidden = [...c.forbidden];

  for (const target of adj.removeRooms) {
    const ids = resolveTargets(target, rooms);
    const victim = ids[ids.length - 1];
    if (victim) {
      rooms = rooms.filter((r) => r.id !== victim && r.parent !== victim);
      notes.push(`Removed ${target}.`);
    }
  }

  if (adj.addRooms.length) {
    const existing = new Set(rooms.map((r) => r.id));
    const used = new Map<string, number>();
    const labelCounts = new Map<string, number>();
    for (const r of rooms) {
      const base = r.label.replace(/ \d+$/, '');
      labelCounts.set(base, (labelCounts.get(base) ?? 0) + 1);
    }
    const floors = c.plot.floors ?? 1;
    const added = expandRooms(
      adj.addRooms,
      adj.addRooms.map((r) => (floors > 1 && (r.type === 'bedroom' || r.type === 'study') ? 1 : 0)),
      { plot: c.plot, vastu: c.vastu },
      existing,
      used,
      labelCounts,
    );
    rooms.push(...added);
    for (const r of added) if (r.parent) required.push([r.parent, r.id]);
    notes.push(`Added ${added.map((r) => r.label).join(', ')}.`);
  }

  for (const { target, factor } of adj.weightMultipliers) {
    const t = target.toLowerCase();
    if (t.includes('lawn') || t.includes('garden')) {
      lawnArea = Math.round(lawnArea * factor);
      continue;
    }
    if (t.includes('parking') || t.includes('car')) {
      continue; // parking size is driven by car count
    }
    const ids = resolveTargets(target, rooms);
    if (!ids.length) notes.push(`Could not find "${target}" to resize.`);
    for (const r of rooms) if (ids.includes(r.id)) r.weight = r.weight * factor;
  }

  for (const { target, direction } of adj.directions) {
    const ids = resolveTargets(target, rooms);
    if (!ids.length) notes.push(`Could not find "${target}" to place ${direction}.`);
    for (const r of rooms) {
      if (ids.includes(r.id)) {
        r.direction = direction;
        r.pinned = true;
      }
      if (r.parent && ids.includes(r.parent)) r.direction = direction;
    }
  }

  const pairIds = (pair: [string, string]): [string, string][] => {
    const a = resolveTargets(pair[0], rooms);
    const b = resolveTargets(pair[1], rooms);
    const out: [string, string][] = [];
    for (const x of a) for (const y of b) if (x !== y) out.push([x, y]);
    return out;
  };
  for (const p of adj.requireAdjacent) {
    const pairs = pairIds(p);
    if (pairs[0]) required.push(pairs[0]);
  }
  for (const p of adj.forbidAdjacent) forbidden.push(...pairIds(p));

  if (adj.lawnFactor !== undefined) {
    // Scale the lawn as drawn, not the target: the front setback can make the drawn lawn larger than asked.
    const lawnFor = (a: number) => computeSite({ ...c, lawnArea: a }).open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0);
    const drawn = lawnFor(c.lawnArea);
    lawnArea = Math.round(Math.max(lawnArea, adj.lawnFactor < 1 ? lawnArea : drawn) * adj.lawnFactor);
    // A lawn too deep for the plot falls back to a thin strip to save the house, so "bigger" past what
    // fits would draw a smaller lawn. Settle instead on the largest target that still fits whole.
    if (adj.lawnFactor > 1 && lawnFor(lawnArea) < lawnArea - 1) {
      let lo = Math.max(c.lawnArea, drawn);
      let hi = lawnArea;
      if (lawnFor(lo) >= lo - 1) {
        for (let k = 0; k < 20 && hi - lo > 1; k++) {
          const mid = (lo + hi) / 2;
          if (lawnFor(mid) >= mid - 1) lo = mid;
          else hi = mid;
        }
        lawnArea = Math.floor(lo);
      } else lawnArea = c.lawnArea;
      if (lawnArea <= c.lawnArea) notes.push('The lawn is already as big as this plot allows next to a usable house.');
      else notes.push(`Lawn grown to about ${lawnArea} sq ft, the most this plot allows next to a usable house.`);
    }
  }
  const ids = new Set(rooms.map((r) => r.id));
  const dedupe = (pairs: [string, string][]) => {
    const seen = new Set<string>();
    return pairs.filter(([a, b]) => {
      const k = [a, b].sort().join('|');
      if (seen.has(k) || !ids.has(a) || !ids.has(b)) return false;
      seen.add(k);
      return true;
    });
  };
  notes.push(...adj.notes);
  return {
    ...c,
    rooms,
    required: dedupe(required),
    forbidden: dedupe(forbidden),
    lawnArea: Math.max(0, lawnArea),
    parkingCars: adj.parkingCars ?? c.parkingCars,
    parkingSeparateFromLawn: adj.parkingSeparateFromLawn ?? c.parkingSeparateFromLawn,
    notes,
  };
}
