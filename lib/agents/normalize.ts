import { z } from 'zod';
import { DIRECTIONS, ROOM_TYPES, Requirements, type Direction, type RoomRequest, type RoomType } from '../schema';

/** Loose shape of what a (small) model returns for the parse step. */
export const ParsedLoose = z
  .object({
    plot: z.record(z.string(), z.unknown()).optional(),
    rooms: z.array(z.record(z.string(), z.unknown())).optional(),
    lawn: z.unknown().optional(),
    parkingCars: z.unknown().optional(),
    parkingSeparateFromLawn: z.unknown().optional(),
    vastu: z.unknown().optional(),
    wishes: z.unknown().optional(),
  })
  .passthrough();

const TYPE_ALIASES: Record<string, RoomType> = {
  living_room: 'living', livingroom: 'living', hall: 'living', drawing_room: 'living', lounge: 'living',
  dining_room: 'dining', diningroom: 'dining', master: 'master_bedroom', master_bed: 'master_bedroom',
  masterbedroom: 'master_bedroom', bed_room: 'bedroom', guest_room: 'bedroom', guest_bedroom: 'bedroom',
  kids_room: 'bedroom', children_bedroom: 'bedroom', bath: 'bathroom', washroom: 'bathroom',
  attached_bathroom: 'bathroom', common_bathroom: 'bathroom', wc: 'toilet', powder_room: 'toilet',
  puja: 'pooja', pooja_room: 'pooja', prayer_room: 'pooja', mandir: 'pooja', office: 'study',
  study_room: 'study', store_room: 'store', storage: 'store', laundry: 'utility', wash_area: 'utility',
  stairs: 'staircase', stair: 'staircase', passage: 'hallway', corridor: 'hallway', lobby: 'hallway',
};

function roomType(v: unknown): RoomType | null {
  if (typeof v !== 'string') return null;
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/s$/, '');
  if ((ROOM_TYPES as readonly string[]).includes(k)) return k as RoomType;
  return TYPE_ALIASES[k] ?? null;
}

function direction(v: unknown): Direction | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim().toLowerCase().replace(/[\s-]+/g, '');
  const words: Record<string, Direction> = {
    north: 'N', south: 'S', east: 'E', west: 'W', northeast: 'NE', northwest: 'NW', southeast: 'SE', southwest: 'SW', center: 'C', centre: 'C',
  };
  const up = s.toUpperCase();
  if ((DIRECTIONS as readonly string[]).includes(up)) return up as Direction;
  return words[s];
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

/** Turn a loose model reply into validated Requirements; form values are the defaults. */
export function normalizeParsed(raw: z.infer<typeof ParsedLoose>, base: Requirements): Requirements {
  const plotRaw = raw.plot ?? {};
  const side = direction(plotRaw.roadSide);
  const plot = {
    width: num(plotRaw.width) ?? base.plot.width,
    depth: num(plotRaw.depth) ?? base.plot.depth,
    roadSide: side && ['N', 'E', 'S', 'W'].includes(side) ? (side as 'N' | 'E' | 'S' | 'W') : base.plot.roadSide,
    floors: Math.round(num(plotRaw.floors) ?? base.plot.floors ?? 1),
  };
  const rooms: RoomRequest[] = [];
  for (const r of raw.rooms ?? []) {
    const type = roomType(r.type ?? r.name);
    if (!type || type === 'hallway') continue;
    const count = Math.min(Math.max(Math.round(num(r.count) ?? 1), 1), 6);
    const sizeRaw = typeof r.size === 'string' ? r.size.toLowerCase() : 'medium';
    const size = (['small', 'medium', 'large'].includes(sizeRaw) ? sizeRaw : 'medium') as RoomRequest['size'];
    for (let i = 0; i < count; i++)
      rooms.push({ type, size, attachedBath: r.attachedBath === true || r.attachedBath === 'true', direction: i === 0 ? direction(r.direction) : undefined });
  }
  const lawnRaw = typeof raw.lawn === 'string' ? raw.lawn.toLowerCase() : undefined;
  const wishes = Array.isArray(raw.wishes) ? raw.wishes.filter((w): w is string => typeof w === 'string') : [];
  const candidate = {
    plot,
    rooms: rooms.length ? rooms.slice(0, 20) : base.rooms,
    lawn: lawnRaw && ['none', 'small', 'medium', 'large'].includes(lawnRaw) ? lawnRaw : base.lawn,
    parkingCars: Math.min(Math.max(Math.round(num(raw.parkingCars) ?? base.parkingCars), 0), 3),
    parkingSeparateFromLawn: raw.parkingSeparateFromLawn === true || base.parkingSeparateFromLawn,
    vastu: base.vastu, // Phase 1: not taken from the model
    wishes: wishes.length ? wishes : base.wishes,
  };
  return Requirements.parse(candidate);
}
