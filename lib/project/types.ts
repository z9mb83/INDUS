import { z } from 'zod';
import { Side } from '../schema';

/**
 * Builder mode: a whole residential project on one rectangular piece of land.
 * Geometry is in METRES (Indian bylaws are written in metres); areas the user
 * sees are shown in sq ft and m². Money is in rupees.
 * World coordinates match the family mode: x grows east, y grows south.
 */

export const SQFT_PER_M2 = 10.7639;
export const M_PER_FT = 0.3048;
export const M2_PER_ACRE = 4046.86;

export const FlatType = z.object({
  id: z.string(),
  label: z.string(), // "2BHK"
  bhk: z.number().int().min(0).max(6), // 0 = studio
  carpet: z.number().min(250).max(8000), // sq ft, RERA carpet area
  count: z.number().int().min(0).max(5000).optional(), // exact number wanted
  share: z.number().min(0).max(100).optional(), // or a share of all flats, %
});
export type FlatType = z.infer<typeof FlatType>;

/** Every number a bylaw sets, pre-filled with generic India values and editable per project. */
export const ProjectRules = z.object({
  baseFsi: z.number().min(0.2).max(10),
  premiumFsi: z.number().min(0).max(10), // extra FSI that can be bought
  maxCoverage: z.number().min(0.05).max(0.8), // share of land under buildings
  maxHeight: z.number().min(10).max(250), // m
  floorHeight: z.number().min(2.8).max(4.5), // m, floor to floor
  /** [height up to (m), setback on every side (m)], ascending. NBC 2016 Part 4 table. */
  setbacks: z.array(z.tuple([z.number(), z.number()])).min(1),
  balconyOver: z.number().min(0).max(2).optional(), // m, how far balconies may hang over the setback; left out = not at all
  minTowerGap: z.number().min(3).max(30), // m, never closer than this
  fireRoad: z.number().min(3.5).max(12), // m, fire tender road width
  openSpacePct: z.number().min(0).max(40), // recreational open space on the ground, % of land
  /** Parking: equivalent car spaces (ECS) per flat, by carpet area band (sq ft, ascending). */
  parking: z.array(z.tuple([z.number(), z.number()])).min(1),
  visitorPct: z.number().min(0).max(30), // extra visitor parking, % of the flats' ECS
  maxBasements: z.number().int().min(0).max(5),
  wallFactor: z.number().min(1).max(1.5), // built-up area = carpet × this (walls); balconies are counted on their own
  superFactor: z.number().min(1).max(1.8), // saleable (super built-up) = carpet × this
  maxCommercialPct: z.number().min(0).max(100).default(20), // commercial share of the total FSI allowed in a residential zone
  shopEcsPer100: z.number().min(0).max(10).default(2), // car spaces per 100 m² of commercial floor area
});
export type ProjectRules = z.infer<typeof ProjectRules>;

export const Amenities = z.object({
  clubhouse: z.boolean(),
  pool: z.boolean(),
  park: z.boolean(),
  play: z.boolean(),
  jogging: z.boolean(),
});
export type Amenities = z.infer<typeof Amenities>;

export const ParkingMode = z.enum(['basement', 'stilt', 'stilt+basement', 'surface']);
export type ParkingMode = z.infer<typeof ParkingMode>;

/** All rupees; rates per sq ft. */
export const Money = z.object({
  landRate: z.number().min(0), // per sq ft of land
  buildRate: z.number().min(0), // tower construction, per sq ft built-up
  basementRate: z.number().min(0), // basement and stilt, per sq ft
  clubRate: z.number().min(0), // clubhouse, per sq ft
  siteRate: z.number().min(0), // roads, landscape, services, per sq ft of land
  premiumRate: z.number().min(0), // premium FSI, per sq ft bought
  saleRate: z.number().min(0), // per sq ft saleable (super built-up)
  parkingPrice: z.number().min(0), // per car space sold
  approvalsPct: z.number().min(0).max(30), // % of construction
  softPct: z.number().min(0).max(40), // design, marketing, finance, % of construction
});
export type Money = z.infer<typeof Money>;

/** Duplex suites on the top two floors of every tower. */
export const Suites = z.object({
  perTower: z.union([z.literal(0), z.literal(2), z.literal(4)]), // one or two each side of the core
  carpet: z.number().min(1500).max(12000), // sq ft over both levels, the target size
  bhk: z.number().int().min(3).max(6),
  premiumPct: z.number().min(0).max(100), // sale rate above the flats' rate, %
});
export type Suites = z.infer<typeof Suites>;

/** A separate shopping block at the road front, sold. */
export const Shops = z.object({
  on: z.boolean(),
  sharePct: z.number().min(0).max(40), // commercial share of the permissible FSI
  minShop: z.number().min(100).max(5000), // sq ft carpet
  maxShop: z.number().min(100).max(10000),
  anchor: z.number().min(0).max(60000), // anchor store, sq ft carpet; 0 = none
  floors: z.number().int().min(1).max(3), // 1 = G, 2 = G+1, 3 = G+2
  saleRate: z.number().min(0), // per sq ft saleable
  buildRate: z.number().min(0), // per sq ft built-up
});
export type Shops = z.infer<typeof Shops>;

export const ProjectInput = z.object({
  land: z.object({
    width: z.number().min(20).max(2000), // m, frontage along the main road
    depth: z.number().min(20).max(2000), // m
    roads: z.array(z.object({ side: Side, width: z.number().min(3).max(100) })).min(1), // first = main road
  }),
  flats: z.array(FlatType).min(1).max(8),
  floors: z.number().int().min(2).max(80).optional(), // fixed floors, else INDUS decides
  towers: z.number().int().min(1).max(40).optional(), // fixed tower count, else INDUS decides
  layout: z.enum(['auto', 'back', 'middle', 'side']).optional(), // where the park goes; auto tries all
  amenities: Amenities,
  parking: ParkingMode,
  rules: ProjectRules,
  money: Money,
  suites: Suites.optional(),
  shops: Shops.optional(),
  /** Room size wishes for the flat plans: bhk 0-6, or 9 for the suites; 'all' rooms of that type when bhk is left out. */
  unitRooms: z.array(z.object({ bhk: z.number().int().min(0).max(9).optional(), room: z.enum(['master_bedroom', 'bedroom', 'living', 'kitchen', 'dining', 'bathroom']), size: z.enum(['small', 'medium', 'large']) })).max(12).optional(),
  /** Balconies on every flat and suite, this deep (ft); left out = none. */
  balcony: z.object({ depth: z.number().min(3).max(8) }).optional(),
  notes: z.string().max(2000).optional(),
});
export type ProjectInput = z.infer<typeof ProjectInput>;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A typical floor of one tower, in its own frame: x along the plate's length, y across. */
export interface Plate {
  length: number;
  depth: number;
  /** `open`: the flat's outside walls, where windows can go. Missing on projects saved before flats knew this. */
  flats: { box: Box; typeId: string; label: string; carpet: number; open?: ('N' | 'E' | 'S' | 'W')[] }[];
  core: { box: Box; lifts: number; stairs: number };
  corridor: Box;
  services: Box[]; // shafts and filler where the two rows differ in length
  area: number; // gross floor area, m²
  carpet: number; // sum of flat carpet areas, sq ft
  efficiency: number; // carpet / gross
}

/** Furnished room layout of one flat type (from the family-home planner), in feet inside the flat's box. */
export interface UnitPlan {
  key: string; // label + footprint
  label: string;
  carpet: number; // sq ft
  wFt: number;
  dFt: number;
  entry: 'N' | 'S' | 'E' | 'W'; // corridor side
  levels: number; // 2 for a duplex suite
  open: ('N' | 'E' | 'S' | 'W')[]; // outside walls
  plan: import('../schema').Layout;
}

export interface Tower {
  id: string;
  label: string; // "Tower A"
  box: Box; // world footprint
  rotated: boolean; // plate length runs north-south
  floors: number;
  height: number; // m
  plate: Plate;
  perFloor: Record<string, number>; // flat type id -> flats per floor
  /** Duplex suites on the top two floors: same footprint and core as the typical floor. */
  suites?: { count: number; carpet: number; lower: Plate; upper: Plate; entries: ('N' | 'S' | 'E' | 'W')[]; removed: Record<string, number> };
}

/** The shopping block, in its own frame: x along the road, y away from it (0 = shop fronts). */
export interface ShopBlock {
  box: Box; // world footprint
  rotated: boolean;
  length: number;
  depth: number;
  floors: number;
  shopDepth: number;
  corridor: Box; // service corridor behind the shops
  core?: Box; // stair, lift and toilets, when there are upper floors
  ground: { box: Box; label: string; carpet: number; anchor?: boolean }[];
  upper: { box: Box; label: string; carpet: number }[]; // each upper floor
  groundWorld: Box[]; // the ground-floor shops on the site plan
  coreWorld?: Box;
  parking: { box: Box; spaces: number }; // customer parking between the block and the road (world)
  gate: { x: number; y: number };
  grossM2: number; // all floors
  carpetSqft: number;
  saleableSqft: number;
  shops: number;
  ecsRequired: number;
}

export interface Check {
  ok: boolean;
  label: string;
  detail: string;
  hard?: boolean; // a failure makes the option non-compliant
}

export interface AreaStatement {
  landM2: number;
  permissibleFsiM2: number; // base + premium
  baseFsiM2: number;
  proposedFsiM2: number;
  premiumUsedM2: number;
  coverageM2: number;
  coveragePct: number;
  openSpaceM2: number; // recreational, on the ground
  openSpaceRequiredM2: number;
  carpetSqft: number;
  saleableSqft: number;
  builtUpM2: number; // towers + clubhouse, above ground
  basementM2: number; // all levels
  stiltM2: number;
  flats: { typeId: string; label: string; carpet: number; wanted: number; built: number; balcony?: number }[]; // balcony: sq ft per flat
  totalFlats: number;
  ecsRequired: number;
  ecsProvided: number;
  ecsSurface: number;
  ecsStilt: number;
  ecsBasement: number;
  basementLevels: number;
  balconySqft?: number; // all flats and suites; outside carpet and FSI
  suites?: { count: number; carpet: number; saleableSqft: number };
  commercial?: { grossM2: number; carpetSqft: number; saleableSqft: number; shops: number; sharePct: number; ecsRequired: number };
}

export interface MoneyStatement {
  land: number;
  construction: number; // towers + clubhouse + basement/stilt + site works
  breakdown: { label: string; amount: number }[];
  premiumFsi: number;
  approvals: number;
  soft: number;
  totalCost: number;
  revenue: number;
  flatRevenue: number; // flats and suites
  shopRevenue: number;
  parkingRevenue: number;
  profit: number;
  margin: number; // profit / revenue
  costPerSqft: number; // per saleable sq ft
  breakEvenRate: number; // sale rate per sq ft at which profit = 0
  sensitivity: { label: string; saleRate: number; profit: number; margin: number }[];
}

export interface ProjectLayout {
  id: string;
  name: string; // "Option A"
  strategy: string; // plain-English summary of the arrangement
  land: { W: number; D: number }; // world extents, m
  roads: { side: 'N' | 'E' | 'S' | 'W'; width: number }[];
  setback: number;
  buildable: Box;
  towers: Tower[];
  fireRoad: Box[]; // loop pieces
  park: Box[];
  clubhouse?: Box;
  pool?: Box;
  play?: Box;
  dropOff?: Box;
  surfaceParking: { box: Box; spaces: number }[];
  shops?: ShopBlock;
  units?: UnitPlan[];
  basement?: { box: Box; levels: number };
  gate: { x: number; y: number; side: 'N' | 'E' | 'S' | 'W' };
  floors: number;
  height: number;
  stilt: boolean;
  areas: AreaStatement;
  money: MoneyStatement;
  checks: Check[];
  scores: { overall: number; mix: number; fsi: number; profit: number; open: number };
}
