import type { Direction, RoomType, Setbacks, Side, SizePref } from '../schema';

/**
 * Deterministic planning knowledge used by the solver and constraint builder.
 * The same facts are written up in /knowledge for retrieval (RAG) so the
 * agents can cite them.
 */

export interface RoomDefaults {
  label: string;
  weight: number; // typical area, sq ft
  minArea: number; // NBC 2016-inspired minimum, sq ft
  minSide: number; // ft
  maxAspect: number;
  zone: 'public' | 'private' | 'service' | 'circulation';
}

export const ROOM_DEFAULTS: Record<RoomType, RoomDefaults> = {
  living: { label: 'Living Room', weight: 200, minArea: 100, minSide: 9, maxAspect: 2, zone: 'public' },
  dining: { label: 'Dining', weight: 110, minArea: 70, minSide: 7, maxAspect: 2, zone: 'public' },
  kitchen: { label: 'Kitchen', weight: 90, minArea: 54, minSide: 6, maxAspect: 2.2, zone: 'service' },
  master_bedroom: { label: 'Master Bedroom', weight: 160, minArea: 100, minSide: 9, maxAspect: 1.8, zone: 'private' },
  bedroom: { label: 'Bedroom', weight: 125, minArea: 80, minSide: 7.5, maxAspect: 1.8, zone: 'private' },
  bathroom: { label: 'Bathroom', weight: 40, minArea: 30, minSide: 4.5, maxAspect: 2.5, zone: 'service' },
  toilet: { label: 'Toilet', weight: 25, minArea: 12, minSide: 3, maxAspect: 2.5, zone: 'service' },
  pooja: { label: 'Pooja', weight: 30, minArea: 16, minSide: 4, maxAspect: 2, zone: 'public' },
  study: { label: 'Study', weight: 90, minArea: 60, minSide: 7, maxAspect: 2, zone: 'private' },
  store: { label: 'Store', weight: 35, minArea: 16, minSide: 4, maxAspect: 2.5, zone: 'service' },
  utility: { label: 'Utility', weight: 40, minArea: 20, minSide: 4, maxAspect: 2.5, zone: 'service' },
  staircase: { label: 'Staircase', weight: 90, minArea: 70, minSide: 7, maxAspect: 2, zone: 'circulation' },
  hallway: { label: 'Passage', weight: 60, minArea: 20, minSide: 3.5, maxAspect: 6, zone: 'circulation' },
};

export const SIZE_FACTOR: Record<SizePref, number> = { small: 0.8, medium: 1, large: 1.3 };

export const LAWN_AREA: Record<'none' | 'small' | 'medium' | 'large', number> = {
  none: 0,
  small: 80,
  medium: 150,
  large: 260,
};

/** Vastu Shastra placement preferences (most preferred first) and placements to avoid. */
export const VASTU: Record<RoomType, { prefer: Direction[]; avoid: Direction[] }> = {
  living: { prefer: ['NE', 'N', 'E', 'NW'], avoid: ['SW'] },
  dining: { prefer: ['W', 'E', 'S'], avoid: ['NE'] },
  kitchen: { prefer: ['SE', 'NW'], avoid: ['NE', 'SW', 'N'] },
  master_bedroom: { prefer: ['SW', 'S', 'W'], avoid: ['NE', 'SE'] },
  bedroom: { prefer: ['S', 'W', 'NW', 'SW'], avoid: ['NE', 'SE'] },
  bathroom: { prefer: ['NW', 'W', 'S', 'SE'], avoid: ['NE', 'SW', 'C'] },
  toilet: { prefer: ['NW', 'W', 'S'], avoid: ['NE', 'SW', 'C'] },
  pooja: { prefer: ['NE', 'E', 'N'], avoid: ['S', 'SW', 'SE'] },
  study: { prefer: ['W', 'NE', 'E', 'N'], avoid: [] },
  store: { prefer: ['NW', 'SW', 'W'], avoid: ['NE'] },
  utility: { prefer: ['NW', 'SE', 'W'], avoid: ['NE'] },
  staircase: { prefer: ['S', 'SW', 'W'], avoid: ['NE', 'C'] },
  hallway: { prefer: ['C'], avoid: [] },
};

/** Scoring weight of direction matches for each Vastu level. */
export const VASTU_WEIGHT: Record<'off' | 'soft' | 'balanced' | 'strict', number> = {
  off: 0,
  soft: 0.5,
  balanced: 1,
  strict: 2,
};

/** Rooms that are generally required to share a wall. */
export const DEFAULT_REQUIRED: [RoomType, RoomType][] = [
  ['kitchen', 'dining'],
  ['dining', 'living'],
];

/** Rooms that should not share a wall. */
export const DEFAULT_FORBIDDEN: [RoomType, RoomType][] = [
  ['kitchen', 'toilet'],
  ['kitchen', 'bathroom'],
  ['pooja', 'toilet'],
  ['pooja', 'bathroom'],
  ['pooja', 'staircase'],
];

/** Rooms that people walk through to reach others. */
export const CIRCULATION: RoomType[] = ['hallway', 'living', 'dining'];

/**
 * Typical residential setbacks for small Indian urban plots. Real values
 * depend on the local development authority; users can override them.
 */
export function defaultSetbacks(width: number, depth: number): Setbacks {
  const area = width * depth;
  if (area <= 1200) return { front: 5, rear: 3, left: 0, right: 0 };
  if (area <= 2400) return { front: 6.5, rear: 5, left: 3, right: 3 };
  return { front: 10, rear: 6.5, left: 5, right: 5 };
}

export const OPPOSITE: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** Unit vector for a direction; x east, y south. */
export function dirVector(d: Direction): [number, number] {
  const map: Record<Direction, [number, number]> = {
    N: [0, -1],
    NE: [1, -1],
    E: [1, 0],
    SE: [1, 1],
    S: [0, 1],
    SW: [-1, 1],
    W: [-1, 0],
    NW: [-1, -1],
    C: [0, 0],
  };
  return map[d];
}

/** Angular-ish distance between two of the 9 cells (0 = same, 1 = neighbour, 2+ = far). */
export function dirDistance(a: Direction, b: Direction): number {
  const [ax, ay] = dirVector(a);
  const [bx, by] = dirVector(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}
