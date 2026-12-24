import { z } from 'zod';

/**
 * Shared types for agents, solver and UI.
 * Units are feet. Plot coordinates: x grows to the EAST, y grows to the SOUTH
 * (so y = 0 is the north edge, matching a north-up drawing).
 */

export const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'C'] as const;
export const Direction = z.enum(DIRECTIONS);
export type Direction = z.infer<typeof Direction>;

export const SIDES = ['N', 'E', 'S', 'W'] as const;
export const Side = z.enum(SIDES);
export type Side = z.infer<typeof Side>;

export const ROOM_TYPES = [
  'living',
  'dining',
  'kitchen',
  'master_bedroom',
  'bedroom',
  'bathroom',
  'toilet',
  'pooja',
  'study',
  'store',
  'utility',
  'staircase',
  'hallway',
] as const;
export const RoomType = z.enum(ROOM_TYPES);
export type RoomType = z.infer<typeof RoomType>;

export const SizePref = z.enum(['small', 'medium', 'large']);
export type SizePref = z.infer<typeof SizePref>;

export const VastuLevel = z.enum(['off', 'soft', 'balanced', 'strict']);
export type VastuLevel = z.infer<typeof VastuLevel>;

export const Plot = z.object({
  width: z.number().min(15).max(300), // east-west extent, ft
  depth: z.number().min(15).max(300), // north-south extent, ft
  roadSide: Side,
  floors: z.number().int().min(1).max(4).default(1),
});
export type Plot = z.infer<typeof Plot>;

export const Setbacks = z.object({
  front: z.number().min(0).max(50),
  rear: z.number().min(0).max(50),
  left: z.number().min(0).max(50),
  right: z.number().min(0).max(50),
});
export type Setbacks = z.infer<typeof Setbacks>;

/** Balconies on the upper floors of a house. */
export const BalconyWish = z.object({
  depth: z.number().min(3).max(6), // ft
  rooms: z.array(RoomType).max(6).optional(), // off these rooms; left out = any that suit
  count: z.number().int().min(1).max(6).optional(), // how many; left out = one per named room, else every room that suits
  every: z.boolean().optional(), // every room of the named kinds ("each bedroom")
  sides: z.array(z.enum(['front', 'rear'])).optional(), // front = road side, the default
});
export type BalconyWish = z.infer<typeof BalconyWish>;

/** What the user asked for, after the parse step. */
export const RoomRequest = z.object({
  type: RoomType,
  label: z.string().optional(),
  size: SizePref.default('medium'),
  attachedBath: z.boolean().optional(),
  direction: Direction.optional(),
  floor: z.number().int().min(0).max(3).optional(), // the user put this room on a floor (0 = ground)
});
export type RoomRequest = z.infer<typeof RoomRequest>;

export const Requirements = z.object({
  plot: Plot,
  setbacks: Setbacks.optional(),
  rooms: z.array(RoomRequest).min(1).max(20),
  lawn: z.enum(['none', 'small', 'medium', 'large']).default('medium'),
  parkingCars: z.number().int().min(0).max(3).default(1),
  parkingSeparateFromLawn: z.boolean().default(false),
  vastu: VastuLevel.default('off'), // Phase 1 plans without Vastu; kept for Phase 2
  wishes: z.array(z.string()).default([]),
  entrances: z.array(Side).optional(), // extra entrance sides asked for, besides the main door on the road side
  balcony: BalconyWish.optional(),
  balconyNotes: z.array(z.string()).optional(), // parts of the balcony request that could not be followed
});
export type Requirements = z.infer<typeof Requirements>;

/** Structured planning constraints the solver consumes. */
export const RoomSpec = z.object({
  id: z.string(),
  type: RoomType,
  label: z.string(),
  weight: z.number().positive(), // relative target area (sq ft before scaling)
  minArea: z.number().nonnegative(),
  minSide: z.number().nonnegative(),
  direction: Direction.optional(),
  pinned: z.boolean().optional(), // direction was asked for by the user (beats default zoning)
  parent: z.string().optional(), // e.g. attached bath -> bedroom id
  floor: z.number().int().min(0).max(3).default(0), // 0 = ground floor
  dim: z.boolean().optional(), // wants no daylight, e.g. a home theatre
});
export type RoomSpec = z.infer<typeof RoomSpec>;

export const Constraints = z.object({
  plot: Plot,
  setbacks: Setbacks,
  rooms: z.array(RoomSpec),
  required: z.array(z.tuple([z.string(), z.string()])),
  forbidden: z.array(z.tuple([z.string(), z.string()])),
  lawnArea: z.number().nonnegative(),
  parkingCars: z.number().int().min(0).max(3),
  parkingSeparateFromLawn: z.boolean(),
  vastu: VastuLevel,
  notes: z.array(z.string()),
  entrances: z.array(Side).optional(),
  balcony: BalconyWish.optional(),
  openSides: z.array(Side).optional(), // flats: which sides are outside walls; houses work it out from the open ground
});
export type Constraints = z.infer<typeof Constraints>;

/** Changes an LLM may propose to constraints (validated, then applied by code). */
export const Adjustments = z.object({
  weightMultipliers: z
    .array(z.object({ target: z.string(), factor: z.number().min(0.3).max(3) }))
    .default([]),
  directions: z.array(z.object({ target: z.string(), direction: Direction })).default([]),
  requireAdjacent: z.array(z.tuple([z.string(), z.string()])).default([]),
  forbidAdjacent: z.array(z.tuple([z.string(), z.string()])).default([]),
  lawnFactor: z.number().min(0).max(3).optional(),
  parkingCars: z.number().int().min(0).max(3).optional(),
  parkingSeparateFromLawn: z.boolean().optional(),
  addRooms: z.array(RoomRequest).max(4).default([]),
  removeRooms: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
});
export type Adjustments = z.infer<typeof Adjustments>;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedRoom extends Rect {
  id: string;
  type: RoomType;
  label: string;
  area: number;
  direction?: Direction;
  actualDirection: Direction;
}

export interface OpenSpace extends Rect {
  kind: 'lawn' | 'parking';
  area: number;
}

export interface Door {
  x: number; // centre of the opening
  y: number;
  orientation: 'h' | 'v'; // h: door sits in a horizontal (east-west) wall
  width: number;
  kind: 'single' | 'double' | 'opening' | 'sliding'; // opening = cased archway, no leaf; sliding = glazed, to a balcony
  into?: string; // room the leaf swings into
  swing: 1 | -1; // side of the wall the leaf swings to (+x/+y or -x/-y)
  hinge: 'start' | 'end'; // hinge at the lower-coordinate end of the opening, or the higher
  main?: boolean;
  external?: boolean; // sits in an external wall
}

export interface Window {
  x: number; // centre
  y: number;
  orientation: 'h' | 'v';
  width: number;
  roomId: string;
  kind: 'window' | 'ventilator';
  outward: 1 | -1; // which side of the wall is outside
}

export const FURNITURE_KINDS = [
  'bed_king',
  'bed_queen',
  'bed_single',
  'nightstand',
  'wardrobe',
  'sofa3',
  'sofa2',
  'armchair',
  'coffee_table',
  'tv_unit',
  'dining_table',
  'counter',
  'sink_kitchen',
  'hob',
  'fridge',
  'wc',
  'basin',
  'shower',
  'desk',
  'chair',
  'bookshelf',
  'pooja_unit',
  'shelves',
  'washing_machine',
  'utility_sink',
  'car',
  'shrub',
  'tree',
  'planter',
  'decor', // any catalog item (lib/catalog/items.ts), named by `item`
] as const;
export type FurnitureKind = (typeof FURNITURE_KINDS)[number];

export interface Furniture {
  kind: FurnitureKind;
  x: number; // axis-aligned bounding box in plan feet
  y: number;
  w: number;
  h: number;
  rot: 0 | 90 | 180 | 270; // 0: back against the north side, front faces south; clockwise
  roomId?: string;
  seats?: number; // dining table
  item?: string; // catalog id when kind is 'decor'
}

export interface Issue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  rooms?: string[];
}

export interface Scores {
  overall: number;
  placement: number; // zoning + any directions the user asked for
  adjacency: number;
  proportions: number;
  spaceUse: number;
  daylight?: number; // living rooms, bedrooms and kitchens with a window to the outside; missing on older saved plans
}

/** Hangs outside the building's rectangle, on one of its walls. */
export interface Balcony extends Rect {
  roomId: string;
  label: string;
  side: Side;
}

export interface FloorPlan {
  level: number; // 0 = ground
  rooms: PlacedRoom[];
  doors: Door[];
  windows: Window[];
  furniture: Furniture[];
  balconies?: Balcony[];
}

/** Wall thicknesses in feet: 9" external brick, 4.5" internal partition. */
export const WALL = { ext: 0.75, int: 0.375 } as const;

export interface Layout {
  id: string;
  name: string;
  strategy: string;
  plot: Plot;
  setbacks: Setbacks;
  building: Rect;
  floors: FloorPlan[];
  open: OpenSpace[];
  site: Furniture[]; // cars, trees, shrubs and planters outside the house
  scores: Scores;
  issues: Issue[];
  builtArea: number; // footprint area, sq ft
}

export interface Citation {
  id: string;
  source: string;
  title: string;
  text: string;
  score: number;
}

/** Events streamed from /api/plan and /api/refine. */
export type AgentEvent =
  | { type: 'step'; node: string; status: 'start' | 'done' | 'error'; detail?: string }
  | { type: 'plot'; plot: Requirements['plot'] }
  | {
      type: 'result';
      requirements: Requirements;
      constraints: Constraints;
      layouts: Layout[];
      citations: Citation[];
      explanation: string;
      provider: string;
    }
  | { type: 'error'; message: string }
  | import('./search').SearchEvent;
