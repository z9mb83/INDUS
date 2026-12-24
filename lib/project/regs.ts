import { SQFT_PER_M2, type Amenities, type FlatType, type Money, type ProjectRules, type Shops, type Suites } from './types';

/**
 * Generic India defaults: National Building Code 2016 and the Model Building
 * Bye-Laws 2016 for group housing. Every value is editable per project because
 * cities differ; these are starting points, not approvals.
 */
export const GENERIC_INDIA: ProjectRules = {
  baseFsi: 2.0,
  premiumFsi: 0.5,
  maxCoverage: 0.4,
  maxHeight: 70,
  floorHeight: 3.0,
  // NBC 2016 Part 4: open space on every side grows with building height.
  setbacks: [
    [10, 3],
    [15, 5],
    [18, 6],
    [21, 7],
    [24, 8],
    [27, 9],
    [30, 10],
    [35, 11],
    [40, 12],
    [45, 13],
    [50, 14],
    [9999, 16],
  ],
  balconyOver: 0,
  minTowerGap: 6,
  fireRoad: 6,
  openSpacePct: 10,
  parking: [
    [600, 0.5],
    [1200, 1],
    [1800, 1.5],
    [99999, 2],
  ],
  visitorPct: 10,
  maxBasements: 3,
  wallFactor: 1.2,
  superFactor: 1.35,
  maxCommercialPct: 20,
  shopEcsPer100: 2,
};

/** Suites are off unless the builder asks; these are the values offered when they switch them on. */
export const DEFAULT_SUITES: Suites = { perTower: 0, carpet: 4000, bhk: 4, premiumPct: 20 };
export const DEFAULT_SHOPS: Shops = { on: false, sharePct: 10, minShop: 300, maxShop: 800, anchor: 8000, floors: 3, saleRate: 15000, buildRate: 3200 };

/** "Let balconies hang over the setback" with no distance given: the whole balcony, up to the most the rule takes (m). */
export const BALCONY_OVER = 2;

/** Balcony depth offered for new projects, ft. */
export const DEFAULT_BALCONY = { depth: 5 };

export const DEFAULT_MONEY: Money = {
  landRate: 3000,
  buildRate: 2800,
  basementRate: 2200,
  clubRate: 3200,
  siteRate: 250,
  premiumRate: 1500,
  saleRate: 7500,
  parkingPrice: 0,
  approvalsPct: 3,
  softPct: 10,
};

export const DEFAULT_AMENITIES: Amenities = { clubhouse: true, pool: true, park: true, play: true, jogging: false };

export const DEFAULT_FLATS: FlatType[] = [
  { id: '2bhk', label: '2BHK', bhk: 2, carpet: 1050, share: 60 },
  { id: '3bhk', label: '3BHK', bhk: 3, carpet: 1450, share: 40 },
];

/** Typical carpet areas offered as presets in the wizard (sq ft). */
export const FLAT_PRESETS: { bhk: number; label: string; carpet: number }[] = [
  { bhk: 1, label: '1BHK', carpet: 650 },
  { bhk: 2, label: '2BHK', carpet: 1050 },
  { bhk: 3, label: '3BHK', carpet: 1450 },
  { bhk: 4, label: '4BHK', carpet: 2100 },
  { bhk: 5, label: 'Penthouse', carpet: 3200 },
];

/** Setback on every side for a building of height h (m). */
export function setbackFor(h: number, rules: ProjectRules): number {
  const rows = [...rules.setbacks].sort((a, b) => a[0] - b[0]);
  for (const [upTo, s] of rows) if (h <= upTo) return s;
  return rows[rows.length - 1][1];
}

/** Car spaces a flat of this carpet area must have. */
export function ecsFor(carpet: number, rules: ProjectRules): number {
  const rows = [...rules.parking].sort((a, b) => a[0] - b[0]);
  for (const [upTo, ecs] of rows) if (carpet <= upTo) return ecs;
  return rows[rows.length - 1][1];
}

/** Built-up footprint of one flat in m² (carpet plus walls). */
export function flatBuiltUpM2(carpetSqft: number, rules: ProjectRules): number {
  return (carpetSqft * rules.wallFactor) / SQFT_PER_M2;
}

/** Lifts for a tower: about one per 40 flats served, two at least once it is a high-rise (one of them a fire lift). */
export function liftsFor(flatsPerFloor: number, floors: number, height: number): number {
  const byLoad = Math.ceil((flatsPerFloor * floors) / 40);
  return Math.max(height > 15 ? 2 : 1, byLoad, flatsPerFloor >= 8 ? 3 : 0);
}

/** High-rise (over 15 m) needs two stairs under NBC Part 4. */
export function stairsFor(height: number): number {
  return height > 15 ? 2 : 1;
}

export const fmtSqft = (m2: number) => Math.round(m2 * SQFT_PER_M2);

/** Indian money format: crore above 1 Cr, lakh above 1 L. */
export function fmtInr(n: number): string {
  const a = Math.abs(n);
  const s = n < 0 ? '−' : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(a >= 1e9 ? 0 : 2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)} L`;
  return `${s}₹${Math.round(a).toLocaleString('en-IN')}`;
}
