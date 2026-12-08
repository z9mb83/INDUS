import type { Cuisine, VenueType, ZoneType } from './types';

/**
 * The equipment inventory for food outlets (phase 3a). Every item is data: its size and working
 * space, the services it needs (gas, power, water, drain, exhaust hood), an indicative price at
 * three fit-out levels, the cuisines and venues it suits, and how it is placed.
 *
 * Sizes are in feet. Gas and power loads are typical nameplate values and prices are indicative
 * ranges (₹), both starting values for planning; a project's own quotes replace them.
 */

export const EQUIP_GROUPS = ['Cooking', 'Exhaust & safety', 'Refrigeration', 'Prep', 'Washing', 'Storage', 'Service & bar', 'Seating', 'Shop structures'] as const;
export type EquipGroup = (typeof EQUIP_GROUPS)[number];

/**
 * hood_line: in a cooking line under an exhaust hood · overhead: above a line (hoods, suppression) ·
 * wall: against a wall · island: free-standing with access all round · under_counter · on_counter ·
 * floor: free-standing on the floor · room: a room of its own (walk-in cold room) · outside: outdoors.
 */
export type Spot = 'hood_line' | 'overhead' | 'wall' | 'island' | 'under_counter' | 'on_counter' | 'floor' | 'room' | 'outside';

export interface Utilities {
  gasKw?: number; // LPG or piped gas, kW
  powerKw?: number;
  phase?: 1 | 3;
  water?: boolean;
  drain?: boolean;
  hood?: boolean; // must stand under an exhaust hood
}

export interface Equipment extends Utilities {
  id: string;
  name: string;
  group: EquipGroup;
  zone: ZoneType; // where it normally goes
  spot: Spot;
  w: number; // ft, along the wall or line
  d: number; // ft, depth
  h: number; // ft
  clear: number; // ft of working space in front
  cost: [economy: number, standard: number, premium: number]; // ₹, indicative
  cuisines?: Cuisine[]; // only for these cuisines; none = any
  venues?: VenueType[]; // only for these venues; none = any
  seats?: number; // tables and seating
}

type Opt = Utilities & { cuisines?: Cuisine[]; venues?: VenueType[]; seats?: number };
/** Prices are given in ₹ thousands to keep the table short. */
const e = (id: string, name: string, group: EquipGroup, zone: ZoneType, spot: Spot, [w, d, h]: [number, number, number], clear: number, [a, b, c]: [number, number, number], opt: Opt = {}): Equipment => ({
  id,
  name,
  group,
  zone,
  spot,
  w,
  d,
  h,
  clear,
  cost: [a * 1000, b * 1000, c * 1000],
  ...opt,
});

const HOOD = { hood: true } as const;
const WET = { water: true, drain: true } as const;
const DINE: VenueType[] = ['cafe', 'qsr', 'casual_dining', 'fine_dining', 'bar', 'banquet'];
const BAR_V: VenueType[] = ['bar', 'fine_dining', 'casual_dining'];

// ───────────────────────────── Cooking
const cooking: Equipment[] = [
  ...[1, 2, 3, 4].map((n) => e(`range-indian-${n}`, `Indian range, ${n} burner${n > 1 ? 's' : ''}`, 'Cooking', 'hot_line', 'hood_line', [2 * n, 2.5, 2.8], 3.5, [12 * n, 20 * n, 34 * n], { ...HOOD, gasKw: 12 * n })),
  ...[1, 2, 3].map((n) => e(`range-wok-${n}`, `Chinese wok range, ${n} hole${n > 1 ? 's' : ''}`, 'Cooking', 'hot_line', 'hood_line', [3 * n, 3, 2.8], 3.5, [28 * n, 45 * n, 80 * n], { ...HOOD, ...WET, gasKw: 20 * n, cuisines: ['chinese'] })),
  e('tandoor-clay', 'Clay tandoor (charcoal)', 'Cooking', 'tandoor', 'hood_line', [3, 3, 3], 4, [18, 30, 50], { ...HOOD, cuisines: ['tandoor', 'north_indian'] }),
  e('tandoor-gas', 'Gas tandoor', 'Cooking', 'tandoor', 'hood_line', [3, 3, 3], 4, [35, 55, 90], { ...HOOD, gasKw: 15, cuisines: ['tandoor', 'north_indian'] }),
  e('tandoor-large', 'Large tandoor, 4 ft drum', 'Cooking', 'tandoor', 'hood_line', [4, 4, 3], 4, [45, 70, 110], { ...HOOD, gasKw: 20, cuisines: ['tandoor', 'north_indian'], venues: ['casual_dining', 'banquet', 'cloud_kitchen'] }),
  ...[3, 4, 6].map((l) => e(`dosa-griddle-${l}`, `Dosa griddle, ${l} ft`, 'Cooking', 'hot_line', 'hood_line', [l, 2.5, 2.8], 3.5, [10 * l, 16 * l, 28 * l], { ...HOOD, gasKw: 4 * l, cuisines: ['south_indian'] })),
  ...[2, 3].map((l) => e(`tawa-${l}`, `Chapati tawa, ${l} ft`, 'Cooking', 'hot_line', 'hood_line', [l, 2.5, 2.8], 3.5, [8 * l, 13 * l, 22 * l], { ...HOOD, gasKw: 5 * l, cuisines: ['north_indian'] })),
  ...[2, 3].map((l) => e(`griddle-${l}`, `Flat-top griddle, ${l} ft`, 'Cooking', 'hot_line', 'hood_line', [l, 2.5, 2.8], 3.5, [15 * l, 25 * l, 45 * l], { ...HOOD, gasKw: 6 * l, cuisines: ['continental', 'cafe'] })),
  ...[2, 3].map((l) => e(`chargrill-${l}`, `Chargrill, ${l} ft`, 'Cooking', 'hot_line', 'hood_line', [l, 2.5, 2.8], 3.5, [18 * l, 30 * l, 55 * l], { ...HOOD, gasKw: 7 * l, cuisines: ['continental'] })),
  e('fryer-gas-1', 'Gas fryer, single tank', 'Cooking', 'hot_line', 'hood_line', [1.5, 2.5, 3.5], 3.5, [25, 45, 90], { ...HOOD, gasKw: 15 }),
  e('fryer-gas-2', 'Gas fryer, twin tank', 'Cooking', 'hot_line', 'hood_line', [3, 2.5, 3.5], 3.5, [45, 80, 160], { ...HOOD, gasKw: 28 }),
  e('fryer-electric', 'Electric fryer, single tank', 'Cooking', 'hot_line', 'hood_line', [1.5, 2.5, 3], 3.5, [20, 38, 75], { ...HOOD, powerKw: 6, phase: 3, venues: ['cafe', 'qsr', 'food_court', 'cloud_kitchen', 'bar'] }),
  e('kadai-range', 'Halwai kadai range, 2 burners', 'Cooking', 'hot_line', 'hood_line', [5, 3, 2.3], 4, [22, 36, 60], { ...HOOD, gasKw: 30, cuisines: ['sweets'] }),
  e('milk-boiler', 'Milk boiler, 100 L', 'Cooking', 'hot_line', 'hood_line', [2.5, 2.5, 3.5], 3.5, [30, 50, 85], { ...HOOD, gasKw: 12, water: true, cuisines: ['sweets', 'cafe'] }),
  ...[100, 200].map((l) => e(`bulk-cooker-${l}`, `Bulk cooker, ${l} L`, 'Cooking', 'hot_line', 'hood_line', [l === 100 ? 3 : 4, 3, 3], 4, [60 * (l / 100), 95 * (l / 100), 160 * (l / 100)], { ...HOOD, ...WET, gasKw: l === 100 ? 20 : 30, venues: ['casual_dining', 'banquet', 'cloud_kitchen'] })),
  e('tilting-pan', 'Tilting braising pan', 'Cooking', 'hot_line', 'hood_line', [4, 3, 3], 4, [180, 320, 600], { ...HOOD, ...WET, powerKw: 12, phase: 3, venues: ['banquet', 'casual_dining', 'cloud_kitchen'] }),
  e('idli-steamer', 'Idli steamer, 4 trays', 'Cooking', 'hot_line', 'hood_line', [2.5, 2, 4], 3.5, [25, 40, 70], { ...HOOD, water: true, gasKw: 10, cuisines: ['south_indian'] }),
  e('rice-steamer', 'Rice steamer cabinet, 50 kg', 'Cooking', 'hot_line', 'hood_line', [3, 2.5, 5.5], 3.5, [70, 110, 190], { ...HOOD, ...WET, gasKw: 18, cuisines: ['south_indian', 'biryani'] }),
  e('dum-stand', 'Biryani dum handi stand, 2 handis', 'Cooking', 'hot_line', 'hood_line', [4, 2.5, 1.5], 3.5, [15, 25, 40], { ...HOOD, gasKw: 16, cuisines: ['biryani'] }),
  e('combi-6', 'Combi oven, 6 trays', 'Cooking', 'hot_line', 'hood_line', [3, 2.8, 2.6], 3.5, [250, 450, 900], { ...HOOD, ...WET, powerKw: 11, phase: 3, cuisines: ['continental', 'bakery'] }),
  e('combi-10', 'Combi oven, 10 trays', 'Cooking', 'hot_line', 'hood_line', [3, 2.8, 3.5], 3.5, [380, 650, 1300], { ...HOOD, ...WET, powerKw: 18, phase: 3, venues: ['casual_dining', 'fine_dining', 'banquet'] }),
  e('pizza-deck-1', 'Pizza deck oven, 1 deck', 'Cooking', 'hot_line', 'hood_line', [4, 3.5, 2], 4, [90, 160, 300], { ...HOOD, powerKw: 6, phase: 3, cuisines: ['pizza'] }),
  e('pizza-deck-2', 'Pizza deck oven, 2 decks', 'Cooking', 'hot_line', 'hood_line', [4, 3.5, 4], 4, [160, 280, 520], { ...HOOD, powerKw: 12, phase: 3, cuisines: ['pizza'] }),
  e('pizza-wood', 'Wood-fired pizza oven', 'Cooking', 'hot_line', 'hood_line', [5, 5, 6], 5, [150, 300, 650], { ...HOOD, cuisines: ['pizza'] }),
  e('pizza-conveyor', 'Conveyor pizza oven', 'Cooking', 'hot_line', 'hood_line', [6, 3.5, 1.8], 4, [300, 550, 1000], { ...HOOD, powerKw: 15, phase: 3, cuisines: ['pizza'], venues: ['qsr', 'cloud_kitchen'] }),
  e('salamander', 'Salamander grill', 'Cooking', 'hot_line', 'overhead', [2.5, 1.5, 1.5], 3.5, [30, 55, 110], { ...HOOD, powerKw: 4, phase: 1, cuisines: ['continental'] }),
  e('pasta-cooker', 'Pasta cooker', 'Cooking', 'hot_line', 'hood_line', [1.5, 2.5, 3], 3.5, [60, 110, 220], { ...HOOD, ...WET, powerKw: 9, phase: 3, cuisines: ['continental'] }),
  e('induction-wok', 'Induction wok', 'Cooking', 'hot_line', 'hood_line', [2, 2.5, 2.8], 3.5, [45, 85, 160], { ...HOOD, powerKw: 5, phase: 3, cuisines: ['chinese'] }),
  e('induction-hob', 'Induction hob, 2 zones', 'Cooking', 'hot_line', 'on_counter', [2, 1.5, 0.4], 3, [25, 45, 90], { powerKw: 7, phase: 3 }),
  e('roti-machine', 'Automatic roti machine', 'Cooking', 'hot_line', 'hood_line', [6, 3, 4], 4, [250, 400, 700], { ...HOOD, gasKw: 12, powerKw: 2, phase: 1, cuisines: ['north_indian'], venues: ['banquet', 'cloud_kitchen', 'casual_dining'] }),
  e('bread-oven', 'Bakery deck oven, 3 decks', 'Cooking', 'bakery', 'hood_line', [5, 3.5, 5.5], 4, [250, 450, 900], { ...HOOD, powerKw: 18, phase: 3, cuisines: ['bakery'] }),
  e('convection-oven', 'Convection oven, 4 trays', 'Cooking', 'bakery', 'on_counter', [2.5, 2.5, 2], 3, [45, 85, 180], { powerKw: 6, phase: 3, cuisines: ['bakery', 'cafe'] }),
  e('proofer', 'Proofer cabinet', 'Cooking', 'bakery', 'wall', [2.5, 2.5, 6], 3, [60, 110, 220], { powerKw: 2, phase: 1, water: true, cuisines: ['bakery'] }),
  e('sandwich-grill', 'Sandwich grill', 'Cooking', 'pass', 'on_counter', [1.5, 1.2, 0.8], 2.5, [8, 15, 30], { powerKw: 2, phase: 1, cuisines: ['cafe'] }),
  e('waffle-maker', 'Waffle maker', 'Cooking', 'pass', 'on_counter', [1.2, 1.5, 0.8], 2.5, [10, 18, 35], { powerKw: 1.5, phase: 1, cuisines: ['cafe'] }),
  e('microwave', 'Commercial microwave', 'Cooking', 'pass', 'on_counter', [2, 1.5, 1.2], 2.5, [25, 45, 90], { powerKw: 1.8, phase: 1 }),
  e('bain-marie-cook', 'Hot bain-marie, 4 wells', 'Cooking', 'hot_line', 'on_counter', [4, 2.2, 1], 3, [18, 30, 55], { powerKw: 3, phase: 1, water: true }),
];

// ───────────────────────────── Exhaust & safety
const safety: Equipment[] = [
  ...[6, 8, 10, 12, 16].map((l) => e(`hood-${l}`, `Exhaust hood, ${l} ft`, 'Exhaust & safety', 'hot_line', 'overhead', [l, 4, 2], 0, [10 * l, 16 * l, 28 * l])),
  e('hood-island-8', 'Island hood, 8 ft', 'Exhaust & safety', 'hot_line', 'overhead', [8, 6, 2], 0, [140, 220, 380]),
  e('exhaust-fan', 'Exhaust fan unit', 'Exhaust & safety', 'service_yard', 'outside', [3, 3, 3], 2, [45, 80, 150], { powerKw: 2.2, phase: 3 }),
  e('fresh-air', 'Fresh-air unit', 'Exhaust & safety', 'service_yard', 'outside', [3, 3, 3], 2, [40, 70, 130], { powerKw: 1.5, phase: 3 }),
  e('suppression', 'Wet-chemical fire suppression, per hood', 'Exhaust & safety', 'hot_line', 'overhead', [2, 1, 2], 0, [90, 150, 260]),
  e('ext-k', 'Kitchen-fire (class K) extinguisher', 'Exhaust & safety', 'hot_line', 'wall', [0.8, 0.8, 2], 1, [6, 9, 14]),
  e('ext-abc', 'ABC extinguisher', 'Exhaust & safety', 'dining', 'wall', [0.8, 0.8, 2], 1, [3, 5, 8]),
  e('fire-blanket', 'Fire blanket', 'Exhaust & safety', 'hot_line', 'wall', [1, 0.3, 1.2], 1, [1, 2, 4]),
  ...[4, 8, 12].map((n) => e(`lpg-bank-${n}`, `LPG cylinder bank, ${n} cylinders`, 'Exhaust & safety', 'gas_bank', 'outside', [n <= 4 ? 5 : n <= 8 ? 8 : 11, 3, 6], 3, [25 * (n / 4), 40 * (n / 4), 65 * (n / 4)])),
  e('gas-manifold', 'Gas manifold with regulators', 'Exhaust & safety', 'gas_bank', 'outside', [3, 1, 2], 2, [20, 35, 60]),
  e('gas-detector', 'Gas leak detector with shut-off valve', 'Exhaust & safety', 'hot_line', 'wall', [1, 0.5, 1], 1, [12, 20, 35], { powerKw: 0.05, phase: 1 }),
  e('insect-killer', 'Fly killer', 'Exhaust & safety', 'prep', 'wall', [2, 0.5, 1], 1, [5, 9, 16], { powerKw: 0.05, phase: 1 }),
  e('air-curtain', 'Air curtain over a door', 'Exhaust & safety', 'receiving', 'wall', [3, 0.8, 0.8], 0, [12, 20, 35], { powerKw: 0.3, phase: 1 }),
];

// ───────────────────────────── Refrigeration
const refrigeration: Equipment[] = [
  ...([[1, 2.2, 0.4], [2, 4.2, 0.6], [4, 4.2, 0.9]] as const).map(([n, w, kw]) => e(`reach-in-${n}`, `Reach-in fridge, ${n} door${n > 1 ? 's' : ''}`, 'Refrigeration', 'cold_store', 'wall', [w, 2.6, 6.8], 3, [55 * n, 85 * n, 150 * n], { powerKw: kw, phase: 1 })),
  ...([[1, 2.2], [2, 4.2]] as const).map(([n, w]) => e(`reach-in-freezer-${n}`, `Reach-in freezer, ${n} door${n > 1 ? 's' : ''}`, 'Refrigeration', 'cold_store', 'wall', [w, 2.6, 6.8], 3, [65 * n, 100 * n, 170 * n], { powerKw: 0.5 * n, phase: 1 })),
  ...[2, 3].map((n) => e(`under-chiller-${n}`, `Under-counter chiller, ${n} doors`, 'Refrigeration', 'hot_line', 'under_counter', [1.6 * n + 0.6, 2.3, 2.8], 3, [45 * n, 70 * n, 120 * n], { powerKw: 0.4, phase: 1 })),
  e('under-freezer-2', 'Under-counter freezer, 2 doors', 'Refrigeration', 'hot_line', 'under_counter', [3.8, 2.3, 2.8], 3, [100, 150, 250], { powerKw: 0.5, phase: 1 }),
  ...[200, 300, 500].map((l) => e(`chest-freezer-${l}`, `Chest freezer, ${l} L`, 'Refrigeration', 'cold_store', 'wall', [l === 200 ? 3 : l === 300 ? 4 : 5.5, 2.3, 2.8], 2.5, [18 * (l / 200), 26 * (l / 200), 40 * (l / 200)], { powerKw: 0.3, phase: 1 })),
  ...([[6, 6], [8, 8], [10, 8], [12, 10]] as const).map(([w, d]) => e(`walk-in-${w}x${d}`, `Walk-in cold room, ${w} × ${d} ft`, 'Refrigeration', 'cold_store', 'room', [w, d, 8], 3, [w * d * 3.2, w * d * 4.5, w * d * 7], { powerKw: 1.5 + (w * d) / 60, phase: 3, drain: true, venues: ['casual_dining', 'fine_dining', 'banquet', 'cloud_kitchen', 'bar'] })),
  ...([[6, 6], [8, 8]] as const).map(([w, d]) => e(`walk-in-freezer-${w}x${d}`, `Walk-in freezer, ${w} × ${d} ft`, 'Refrigeration', 'cold_store', 'room', [w, d, 8], 3, [w * d * 4.2, w * d * 6, w * d * 9], { powerKw: 2.5 + (w * d) / 50, phase: 3, drain: true, venues: ['casual_dining', 'fine_dining', 'banquet', 'cloud_kitchen'] })),
  ...[1, 2].map((n) => e(`bottle-cooler-${n}`, `Bottle cooler, ${n} door${n > 1 ? 's' : ''}`, 'Refrigeration', 'bar', 'under_counter', [1.6 * n + 0.4, 1.8, 2.8], 2.5, [30 * n, 50 * n, 85 * n], { powerKw: 0.35, phase: 1, venues: BAR_V })),
  e('visi-cooler', 'Glass-door drinks fridge', 'Refrigeration', 'billing', 'wall', [2.2, 2.2, 6.5], 2.5, [30, 45, 75], { powerKw: 0.35, phase: 1 }),
  ...[3, 4, 6].map((l) => e(`display-chiller-${l}`, `Display chiller, ${l} ft`, 'Refrigeration', 'billing', 'island', [l, 2.8, 4.2], 3, [45 * (l / 3), 75 * (l / 3), 140 * (l / 3)], { powerKw: 0.6, phase: 1, venues: ['cafe', 'qsr', 'food_court'] })),
  e('cake-display', 'Cake display, curved glass', 'Refrigeration', 'billing', 'island', [4, 2.8, 4.5], 3, [80, 140, 260], { powerKw: 0.7, phase: 1, cuisines: ['bakery', 'cafe', 'sweets'] }),
  e('sweets-display', 'Sweets display counter', 'Refrigeration', 'billing', 'island', [6, 3, 4], 3, [90, 150, 280], { powerKw: 0.8, phase: 1, cuisines: ['sweets'] }),
  e('ice-cream-cabinet', 'Ice-cream dipping cabinet', 'Refrigeration', 'billing', 'island', [4, 2.5, 4], 3, [60, 100, 180], { powerKw: 0.6, phase: 1, cuisines: ['cafe', 'sweets', 'juice'] }),
  ...[50, 100].map((k) => e(`ice-machine-${k}`, `Ice machine, ${k} kg a day`, 'Refrigeration', 'bar', 'floor', [k === 50 ? 2 : 2.5, 2.3, 3.2], 2.5, [60 * (k / 50), 95 * (k / 50), 160 * (k / 50)], { ...WET, powerKw: k === 50 ? 0.5 : 0.9, phase: 1 })),
  e('blast-chiller', 'Blast chiller, 5 trays', 'Refrigeration', 'cold_store', 'wall', [2.6, 2.6, 3], 3, [180, 300, 550], { powerKw: 1.2, phase: 1, drain: true, venues: ['casual_dining', 'fine_dining', 'banquet', 'cloud_kitchen'] }),
  e('saladette', 'Refrigerated prep counter (saladette)', 'Refrigeration', 'prep', 'wall', [4.5, 2.3, 2.8], 3, [70, 110, 190], { powerKw: 0.4, phase: 1, cuisines: ['continental', 'cafe', 'pizza'] }),
  e('pizza-prep', 'Pizza prep counter, refrigerated', 'Refrigeration', 'prep', 'wall', [6, 2.6, 3], 3, [110, 170, 290], { powerKw: 0.5, phase: 1, cuisines: ['pizza'] }),
  e('keg-cooler', 'Beer keg cooler', 'Refrigeration', 'bar', 'under_counter', [4, 2.3, 2.8], 2.5, [70, 110, 190], { powerKw: 0.5, phase: 1, venues: ['bar'] }),
  e('milk-chiller', 'Milk chiller, 100 L', 'Refrigeration', 'cold_store', 'wall', [2.5, 2.3, 3.5], 2.5, [40, 65, 110], { powerKw: 0.5, phase: 1, cuisines: ['cafe', 'sweets'] }),
];

// ───────────────────────────── Prep
const prep: Equipment[] = [
  ...[4, 5, 6, 8].map((l) => e(`worktable-${l}`, `Steel work table, ${l} ft`, 'Prep', 'prep', 'wall', [l, 2.5, 2.8], 3.5, [6 * l, 9 * l, 16 * l])),
  e('worktable-island-8', 'Steel island table, 8 ft', 'Prep', 'prep', 'island', [8, 3, 2.8], 3.5, [60, 90, 150]),
  ...[1, 2, 3].map((n) => e(`prep-sink-${n}`, `Prep sink, ${n} bowl${n > 1 ? 's' : ''}`, 'Prep', 'prep', 'wall', [2 * n + 1, 2.3, 2.8], 3, [9 * n, 15 * n, 28 * n], WET)),
  e('hand-sink', 'Hand-wash sink, knee-operated', 'Prep', 'prep', 'wall', [1.5, 1.3, 2.8], 2.5, [6, 10, 18], WET),
  e('veg-cutter', 'Vegetable cutter', 'Prep', 'prep_veg', 'on_counter', [1.5, 1.2, 2], 2.5, [35, 60, 120], { powerKw: 0.75, phase: 1 }),
  e('potato-peeler', 'Potato peeler', 'Prep', 'prep_veg', 'floor', [2, 2, 3], 2.5, [35, 55, 95], { ...WET, powerKw: 0.75, phase: 1 }),
  ...[10, 25].map((k) => e(`dough-kneader-${k}`, `Dough kneader, ${k} kg`, 'Prep', 'prep', 'floor', [k === 10 ? 2 : 2.5, 2.3, 3.5], 3, [45 * (k / 10), 70 * (k / 10), 120 * (k / 10)], { powerKw: k === 10 ? 1.1 : 2.2, phase: k === 10 ? 1 : 3, cuisines: ['north_indian', 'pizza', 'bakery'] })),
  ...[10, 20, 40].map((l) => e(`planetary-mixer-${l}`, `Planetary mixer, ${l} L`, 'Prep', 'bakery', l === 40 ? 'floor' : 'on_counter', [l === 40 ? 2.5 : 2, 2, l === 40 ? 4.5 : 2.5], 3, [35 * (l / 10), 60 * (l / 10), 110 * (l / 10)], { powerKw: l === 40 ? 2.2 : 1.1, phase: l === 40 ? 3 : 1, cuisines: ['bakery', 'cafe', 'sweets'] })),
  e('spiral-mixer', 'Spiral mixer, 25 kg', 'Prep', 'bakery', 'floor', [2.5, 2, 4], 3, [110, 180, 320], { powerKw: 3, phase: 3, cuisines: ['bakery', 'pizza'] }),
  e('dough-sheeter', 'Dough sheeter', 'Prep', 'bakery', 'island', [6, 3, 3.5], 3, [180, 300, 550], { powerKw: 0.75, phase: 1, cuisines: ['bakery'] }),
  e('bread-slicer', 'Bread slicer', 'Prep', 'bakery', 'on_counter', [2, 2, 2.5], 2.5, [45, 75, 130], { powerKw: 0.4, phase: 1, cuisines: ['bakery', 'cafe'] }),
  ...[5, 10, 20].map((l) => e(`wet-grinder-${l}`, `Wet grinder, ${l} L`, 'Prep', 'prep_veg', l === 20 ? 'floor' : 'on_counter', [l === 20 ? 2.5 : 1.8, 1.8, l === 20 ? 3.5 : 2], 2.5, [18 * Math.sqrt(l / 5), 30 * Math.sqrt(l / 5), 50 * Math.sqrt(l / 5)].map(Math.round) as [number, number, number], { ...WET, powerKw: l === 20 ? 1.5 : 0.75, phase: 1, cuisines: ['south_indian'] })),
  e('mixer-grinder', 'Commercial mixer-grinder', 'Prep', 'prep', 'on_counter', [1.2, 1, 1.6], 2.5, [8, 14, 25], { powerKw: 1.5, phase: 1 }),
  e('pulveriser', 'Masala pulveriser', 'Prep', 'prep', 'floor', [2, 2, 3.5], 2.5, [30, 50, 85], { powerKw: 2.2, phase: 3, cuisines: ['north_indian', 'biryani', 'south_indian'] }),
  e('meat-mincer', 'Meat mincer', 'Prep', 'prep_nonveg', 'on_counter', [1.5, 1.2, 1.5], 2.5, [30, 55, 100], { powerKw: 0.75, phase: 1 }),
  e('meat-table', 'Butcher table with chopping block', 'Prep', 'prep_nonveg', 'wall', [5, 2.5, 2.8], 3.5, [35, 55, 90]),
  e('bone-saw', 'Bone saw', 'Prep', 'prep_nonveg', 'floor', [2.5, 2.5, 5.5], 3, [90, 150, 260], { powerKw: 1.5, phase: 1, venues: ['casual_dining', 'fine_dining', 'banquet', 'cloud_kitchen'] }),
  e('scale-platform', 'Platform weighing scale', 'Prep', 'receiving', 'floor', [2, 2, 0.5], 2, [8, 14, 25], { powerKw: 0.02, phase: 1 }),
  e('scale-counter', 'Counter weighing scale', 'Prep', 'prep', 'on_counter', [1, 1, 0.5], 2, [3, 5, 9], { powerKw: 0.02, phase: 1 }),
  e('juicer-commercial', 'Commercial juicer', 'Prep', 'bar', 'on_counter', [1.2, 1.2, 1.8], 2.5, [25, 50, 110], { powerKw: 0.8, phase: 1, cuisines: ['juice', 'cafe'] }),
  e('sugarcane-crusher', 'Sugarcane crusher', 'Prep', 'billing', 'floor', [3, 2.5, 4], 3, [45, 75, 120], { ...WET, powerKw: 1.1, phase: 1, cuisines: ['juice'] }),
];

// ───────────────────────────── Washing
const washing: Equipment[] = [
  e('dishwasher-hood', 'Hood-type dishwasher', 'Washing', 'dishwash', 'wall', [2.5, 2.5, 6.5], 3.5, [250, 420, 800], { ...WET, powerKw: 9, phase: 3 }),
  e('dishwasher-under', 'Under-counter dishwasher', 'Washing', 'dishwash', 'under_counter', [2, 2, 2.8], 3, [130, 220, 420], { ...WET, powerKw: 3.5, phase: 1 }),
  e('glasswasher', 'Glass washer', 'Washing', 'bar', 'under_counter', [1.6, 1.8, 2.5], 2.5, [90, 150, 280], { ...WET, powerKw: 3, phase: 1, venues: BAR_V }),
  ...[2, 3].map((n) => e(`pot-sink-${n}`, `Pot-wash sink, ${n} bowls, deep`, 'Washing', 'dishwash', 'wall', [3 * n + 1, 2.5, 2.8], 3.5, [14 * n, 22 * n, 38 * n], WET)),
  e('pre-rinse', 'Pre-rinse spray unit', 'Washing', 'dishwash', 'wall', [1.5, 1, 3.5], 3, [12, 20, 38], WET),
  e('soil-table', 'Dirty-dish landing table', 'Washing', 'dishwash', 'wall', [5, 2.5, 2.8], 3.5, [20, 32, 55], { drain: true }),
  e('clean-table', 'Clean-dish table', 'Washing', 'dishwash', 'wall', [4, 2.5, 2.8], 3.5, [15, 25, 42]),
  e('grease-trap', 'Grease trap', 'Washing', 'dishwash', 'under_counter', [2, 1.5, 1.2], 1.5, [15, 25, 45], { drain: true }),
  e('bin-wet', 'Wet-waste bin, 120 L', 'Washing', 'dishwash', 'floor', [2, 2, 3.2], 2, [3, 5, 9]),
  e('bin-dry', 'Dry-waste bin, 120 L', 'Washing', 'dishwash', 'floor', [2, 2, 3.2], 2, [3, 5, 9]),
  e('plate-trolley', 'Plate and tray trolley', 'Washing', 'dishwash', 'floor', [2, 2.5, 3.5], 2.5, [12, 20, 35]),
  e('mop-sink', 'Mop sink', 'Washing', 'garbage', 'wall', [2, 2, 1.5], 2.5, [8, 13, 22], WET),
  e('garbage-bins-set', 'Garbage room bins, wet and dry', 'Washing', 'garbage', 'floor', [5, 2.5, 3.5], 2.5, [10, 16, 28]),
];

// ───────────────────────────── Storage
const storage: Equipment[] = [
  ...[3, 4, 5, 6].map((l) => e(`rack-${l}`, `Steel rack, 4 tiers, ${l} ft`, 'Storage', 'dry_store', 'wall', [l, 1.8, 6], 3, [6 * l, 10 * l, 18 * l])),
  e('rack-cold', 'Cold-room shelving, 4 tiers', 'Storage', 'cold_store', 'wall', [4, 1.8, 6], 3, [35, 55, 95]),
  e('dunnage', 'Floor dunnage rack', 'Storage', 'dry_store', 'wall', [4, 2, 1], 2.5, [8, 13, 22]),
  e('ingredient-bins', 'Mobile ingredient bins, set of 3', 'Storage', 'prep', 'under_counter', [4, 2, 2.3], 2.5, [18, 30, 52]),
  e('grain-drums', 'Grain and pulse drums', 'Storage', 'dry_store', 'floor', [4, 2, 3], 2.5, [8, 14, 25]),
  e('veg-crate-rack', 'Vegetable crate rack', 'Storage', 'receiving', 'wall', [4, 2, 5], 2.5, [12, 20, 34]),
  e('utensil-rack', 'Wall utensil rack', 'Storage', 'hot_line', 'wall', [4, 1, 2], 1, [6, 10, 18]),
  e('plate-rack', 'Wall plate rack', 'Storage', 'dishwash', 'wall', [4, 1.2, 2.5], 1, [7, 12, 20]),
  e('pot-rack', 'Pot rack, 4 tiers', 'Storage', 'dishwash', 'wall', [4, 2, 6], 3, [18, 28, 48]),
  e('spice-rack-steel', 'Spice shelf over the line', 'Storage', 'hot_line', 'wall', [4, 0.8, 1.5], 1, [5, 9, 16]),
  e('crockery-cabinet', 'Crockery cabinet', 'Storage', 'pass', 'wall', [5, 2, 6.5], 3, [30, 50, 90]),
  ...[6, 12].map((n) => e(`lockers-${n}`, `Staff lockers, ${n}`, 'Storage', 'staff_room', 'wall', [n / 2, 1.5, 6], 3, [3 * n, 5 * n, 8 * n])),
  e('linen-cabinet-r', 'Linen and napkin cabinet', 'Storage', 'service_corridor', 'wall', [3, 2, 6.5], 3, [18, 30, 52], { venues: DINE }),
  e('chemical-cabinet', 'Cleaning-chemical cabinet', 'Storage', 'garbage', 'wall', [2.5, 1.5, 6], 2.5, [12, 20, 35]),
  e('packaging-rack', 'Packaging and containers rack', 'Storage', 'packing', 'wall', [4, 1.8, 6], 3, [12, 20, 34]),
];

// ───────────────────────────── Service & bar
const service: Equipment[] = [
  ...[4, 6, 8].map((l) => e(`pass-${l}`, `Pass counter with hot holding, ${l} ft`, 'Service & bar', 'pass', 'island', [l, 2.5, 3], 3, [18 * l, 30 * l, 55 * l], { powerKw: 0.5 * l, phase: 1 })),
  e('heat-lamps', 'Heat lamps over the pass', 'Service & bar', 'pass', 'overhead', [4, 1, 1], 0, [15, 25, 45], { powerKw: 1.2, phase: 1 }),
  ...[4, 6].map((n) => e(`bain-marie-${n}`, `Bain-marie service counter, ${n} wells`, 'Service & bar', 'billing', 'island', [n * 1.2, 2.5, 3], 3, [8 * n, 14 * n, 25 * n], { powerKw: 0.6 * n, phase: 1, water: true, venues: ['qsr', 'food_court', 'banquet', 'casual_dining'] })),
  ...[5, 6, 8].map((l) => e(`billing-${l}`, `Billing counter, ${l} ft`, 'Service & bar', 'billing', 'wall', [l, 2.5, 3.5], 3, [10 * l, 18 * l, 35 * l], { powerKw: 0.3, phase: 1 })),
  e('pos', 'POS terminal and printer', 'Service & bar', 'billing', 'on_counter', [1.5, 1.2, 1], 2, [25, 40, 70], { powerKw: 0.1, phase: 1 }),
  e('kds', 'Kitchen order screen', 'Service & bar', 'pass', 'wall', [1.8, 0.3, 1.2], 1, [15, 25, 45], { powerKw: 0.05, phase: 1 }),
  e('self-kiosk', 'Self-order kiosk', 'Service & bar', 'entrance', 'floor', [2, 1.5, 6], 3, [90, 150, 250], { powerKw: 0.2, phase: 1, venues: ['qsr', 'cafe', 'food_court'] }),
  ...[4, 6].map((l) => e(`display-counter-${l}`, `Display counter, ${l} ft`, 'Service & bar', 'billing', 'island', [l, 2.8, 3.5], 3, [25 * (l / 4), 45 * (l / 4), 90 * (l / 4)], { venues: ['cafe', 'qsr', 'food_court'] })),
  e('espresso-2', 'Espresso machine, 2 groups', 'Service & bar', 'billing', 'on_counter', [2.6, 2, 1.7], 2.5, [180, 350, 750], { ...WET, powerKw: 4, phase: 1, cuisines: ['cafe'] }),
  e('espresso-3', 'Espresso machine, 3 groups', 'Service & bar', 'billing', 'on_counter', [3.3, 2, 1.7], 2.5, [260, 480, 950], { ...WET, powerKw: 5.5, phase: 3, cuisines: ['cafe'] }),
  e('coffee-grinder', 'Coffee grinder', 'Service & bar', 'billing', 'on_counter', [0.8, 1.2, 2], 2, [30, 60, 130], { powerKw: 0.5, phase: 1, cuisines: ['cafe'] }),
  e('tea-urn', 'Tea and coffee urn', 'Service & bar', 'billing', 'on_counter', [1.2, 1.2, 2], 2, [10, 18, 32], { powerKw: 3, phase: 1, water: true }),
  e('blender-bar', 'Bar blender', 'Service & bar', 'bar', 'on_counter', [0.8, 0.8, 1.6], 2, [15, 35, 75], { powerKw: 1.5, phase: 1, cuisines: ['juice', 'cafe'] }),
  e('soft-serve', 'Soft-serve machine', 'Service & bar', 'billing', 'floor', [2, 2.5, 5], 2.5, [180, 320, 600], { powerKw: 3, phase: 1, cuisines: ['cafe', 'sweets', 'juice'], venues: ['qsr', 'cafe', 'food_court'] }),
  e('soda-dispenser', 'Fountain drinks dispenser', 'Service & bar', 'billing', 'on_counter', [2, 2.3, 2.8], 2.5, [80, 140, 240], { ...WET, powerKw: 0.6, phase: 1, venues: ['qsr', 'food_court', 'bar'] }),
  e('ro-plant', 'RO water plant, 50 L an hour', 'Service & bar', 'service_corridor', 'wall', [2, 1.5, 4], 2, [25, 45, 80], { ...WET, powerKw: 0.2, phase: 1 }),
  e('water-dispenser', 'Water dispenser', 'Service & bar', 'dining', 'wall', [1.2, 1.2, 4], 2, [12, 20, 35], { ...WET, powerKw: 0.5, phase: 1 }),
  ...[8, 12, 16].map((l) => e(`bar-counter-${l}`, `Bar counter, ${l} ft`, 'Service & bar', 'bar', 'island', [l, 2.5, 3.5], 3, [12 * l, 22 * l, 45 * l], { ...WET, venues: BAR_V })),
  ...[8, 12].map((l) => e(`back-bar-${l}`, `Back bar shelving, ${l} ft`, 'Service & bar', 'bar', 'wall', [l, 1.5, 7], 3, [8 * l, 15 * l, 30 * l], { venues: BAR_V })),
  e('beer-tap', 'Beer tap tower, 4 taps', 'Service & bar', 'bar', 'on_counter', [1.5, 0.8, 1.8], 2, [40, 70, 120], { drain: true, venues: ['bar'] }),
  e('ice-bin', 'Ice bin with speed rail', 'Service & bar', 'bar', 'under_counter', [3, 2, 2.8], 2.5, [20, 35, 60], { drain: true, venues: BAR_V }),
  ...[6, 8].map((l) => e(`buffet-hot-${l}`, `Hot buffet counter, ${l} ft`, 'Service & bar', 'dining', 'island', [l, 3, 3], 4, [12 * l, 22 * l, 40 * l], { powerKw: 0.5 * l, phase: 1, venues: ['banquet', 'casual_dining'] })),
  e('buffet-cold-6', 'Cold buffet counter, 6 ft', 'Service & bar', 'dining', 'island', [6, 3, 3], 4, [90, 150, 260], { powerKw: 0.8, phase: 1, venues: ['banquet', 'casual_dining'] }),
  e('sneeze-guard', 'Sneeze guard, 6 ft', 'Service & bar', 'dining', 'on_counter', [6, 1, 1.5], 0, [8, 14, 25]),
  e('side-station', 'Waiter side station', 'Service & bar', 'dining', 'wall', [3, 1.8, 3.2], 2.5, [12, 22, 40], { venues: ['casual_dining', 'fine_dining', 'banquet'] }),
  e('host-stand', 'Host stand', 'Service & bar', 'entrance', 'floor', [2, 1.5, 3.5], 2.5, [8, 15, 30], { venues: ['casual_dining', 'fine_dining', 'bar'] }),
  e('pickup-shelf', 'Delivery pickup shelf', 'Service & bar', 'packing', 'wall', [4, 1.2, 5], 3, [8, 14, 25], { venues: ['qsr', 'cloud_kitchen', 'cafe', 'casual_dining', 'food_court'] }),
  e('packing-table', 'Packing table with label printer', 'Service & bar', 'packing', 'wall', [5, 2.5, 2.8], 3.5, [15, 25, 42], { powerKw: 0.1, phase: 1, venues: ['qsr', 'cloud_kitchen', 'casual_dining'] }),
  e('heat-sealer', 'Container sealing machine', 'Service & bar', 'packing', 'on_counter', [1.2, 1.5, 1.8], 2.5, [18, 30, 55], { powerKw: 0.5, phase: 1, venues: ['cloud_kitchen', 'qsr'] }),
  e('menu-board', 'Menu board, digital', 'Service & bar', 'billing', 'wall', [4, 0.3, 2.5], 0, [25, 45, 90], { powerKw: 0.15, phase: 1, venues: ['qsr', 'cafe', 'food_court'] }),
  e('queue-rails', 'Queue rails', 'Service & bar', 'entrance', 'floor', [8, 0.5, 3], 3, [8, 15, 28], { venues: ['qsr', 'cafe', 'food_court'] }),
  e('tray-return', 'Tray return trolley', 'Service & bar', 'dining', 'floor', [2, 2.5, 5], 2.5, [10, 18, 32], { venues: ['qsr', 'food_court'] }),
];

// ───────────────────────────── Seating (tables carry their seats; each piece includes its chairs)
const seating: Equipment[] = [
  e('table-2', 'Table for 2', 'Seating', 'dining', 'floor', [2.5, 2.5, 2.5], 1.5, [8, 15, 32], { seats: 2, venues: DINE }),
  e('table-4', 'Table for 4', 'Seating', 'dining', 'floor', [3, 3, 2.5], 1.5, [14, 26, 55], { seats: 4, venues: DINE }),
  e('table-4-long', 'Table for 4, rectangular', 'Seating', 'dining', 'floor', [4, 2.5, 2.5], 1.5, [14, 26, 55], { seats: 4, venues: DINE }),
  e('table-6', 'Table for 6', 'Seating', 'dining', 'floor', [6, 3, 2.5], 1.5, [22, 40, 85], { seats: 6, venues: DINE }),
  e('table-8', 'Table for 8', 'Seating', 'dining', 'floor', [8, 3, 2.5], 1.5, [30, 55, 110], { seats: 8, venues: ['casual_dining', 'fine_dining', 'banquet'] }),
  e('round-4', 'Round table for 4', 'Seating', 'dining', 'floor', [3.5, 3.5, 2.5], 1.5, [15, 28, 60], { seats: 4, venues: DINE }),
  e('round-6', 'Round table for 6', 'Seating', 'dining', 'floor', [4.5, 4.5, 2.5], 1.5, [22, 40, 85], { seats: 6, venues: DINE }),
  e('round-10', 'Banquet round for 10', 'Seating', 'dining', 'floor', [6, 6, 2.5], 2, [25, 45, 90], { seats: 10, venues: ['banquet'] }),
  e('booth-2', 'Booth for 2', 'Seating', 'dining', 'wall', [4, 4.5, 3.5], 1.5, [25, 45, 95], { seats: 2, venues: DINE }),
  e('booth-4', 'Booth for 4', 'Seating', 'dining', 'wall', [5, 6, 3.5], 1.5, [40, 70, 140], { seats: 4, venues: DINE }),
  e('booth-6', 'Booth for 6', 'Seating', 'dining', 'wall', [7, 6.5, 3.5], 1.5, [55, 95, 190], { seats: 6, venues: ['casual_dining', 'fine_dining', 'bar'] }),
  e('banquette-8', 'Banquette run with 4 tables, 8 seats', 'Seating', 'dining', 'wall', [12, 5, 3.5], 1.5, [70, 120, 240], { seats: 8, venues: DINE }),
  e('bar-stool', 'Bar stool', 'Seating', 'bar', 'floor', [1.5, 1.5, 2.5], 1.5, [4, 8, 18], { seats: 1, venues: ['bar', 'cafe', 'qsr', 'casual_dining'] }),
  e('counter-ledge', 'Window ledge with 4 stools', 'Seating', 'dining', 'wall', [6, 2.5, 3.5], 1.5, [16, 30, 60], { seats: 4, venues: ['cafe', 'qsr', 'food_court'] }),
  e('high-2', 'High table for 2', 'Seating', 'dining', 'floor', [2, 2, 3.5], 1.5, [9, 17, 36], { seats: 2, venues: ['bar', 'cafe', 'qsr'] }),
  e('high-4', 'High table for 4', 'Seating', 'dining', 'floor', [2.5, 2.5, 3.5], 1.5, [15, 28, 58], { seats: 4, venues: ['bar', 'cafe', 'qsr'] }),
  e('communal-10', 'Communal table for 10', 'Seating', 'dining', 'floor', [12, 3.5, 2.5], 1.5, [45, 80, 160], { seats: 10, venues: ['cafe', 'qsr', 'food_court', 'banquet'] }),
  e('lounge-set', 'Lounge sofa set for 4', 'Seating', 'dining', 'wall', [7, 6, 2.5], 1.5, [45, 85, 180], { seats: 4, venues: ['cafe', 'bar', 'fine_dining'] }),
  e('outdoor-4', 'Outdoor table set for 4', 'Seating', 'outdoor_seating', 'floor', [3.5, 3.5, 2.5], 1.5, [15, 28, 60], { seats: 4, venues: DINE }),
  e('outdoor-umbrella', 'Outdoor table for 4 with umbrella', 'Seating', 'outdoor_seating', 'floor', [4, 4, 7], 1.5, [25, 45, 90], { seats: 4, venues: DINE }),
  e('wait-bench', 'Waiting bench', 'Seating', 'waiting', 'wall', [5, 1.8, 1.5], 1.5, [10, 18, 36], { venues: ['casual_dining', 'fine_dining', 'qsr'] }),
  e('high-chair', 'Baby high chair', 'Seating', 'dining', 'floor', [1.8, 1.8, 3], 1, [3, 6, 12], { venues: DINE }),
  e('wheelchair-space', 'Wheelchair space at a table', 'Seating', 'dining', 'floor', [3, 4, 0], 1.5, [0, 0, 0], { seats: 1, venues: DINE }),
  e('stage-riser', 'Stage riser', 'Seating', 'dining', 'wall', [12, 8, 1.5], 3, [60, 110, 220], { venues: ['banquet', 'bar'] }),
  e('rider-bench', 'Rider waiting bench', 'Seating', 'rider_waiting', 'wall', [6, 1.5, 1.5], 1.5, [8, 14, 25], { venues: ['cloud_kitchen', 'qsr'] }),
  e('staff-table', 'Staff dining table for 6', 'Seating', 'staff_room', 'floor', [6, 2.5, 2.5], 1.5, [12, 20, 35]),
];

// ───────────────────────────── Shop structures
const shop: Equipment[] = [
  e('shopfront-10', 'Glazed shopfront, 10 ft', 'Shop structures', 'entrance', 'wall', [10, 0.5, 10], 0, [60, 110, 220]),
  e('shutter-10', 'Rolling shutter, 10 ft', 'Shop structures', 'entrance', 'wall', [10, 0.8, 10], 0, [25, 40, 70], { powerKw: 0.4, phase: 1 }),
  e('fascia', 'Signage fascia, lit', 'Shop structures', 'entrance', 'wall', [12, 0.5, 2.5], 0, [30, 60, 140], { powerKw: 0.2, phase: 1 }),
  e('kiosk', 'Food kiosk, 6 × 6 ft', 'Shop structures', 'billing', 'island', [6, 6, 8], 3, [150, 250, 450], { powerKw: 3, phase: 1, venues: ['food_court', 'cafe', 'qsr'] }),
  ...[4, 6].map((l) => e(`gondola-${l}`, `Display gondola, ${l} ft`, 'Shop structures', 'dining', 'island', [l, 3, 5], 3, [12 * (l / 4), 20 * (l / 4), 35 * (l / 4)])),
  e('wall-shelving', 'Wall shelving, 4 ft', 'Shop structures', 'dining', 'wall', [4, 1.5, 7], 3, [10, 18, 32]),
  e('checkout', 'Checkout counter', 'Shop structures', 'billing', 'island', [6, 3, 3], 3.5, [30, 55, 100], { powerKw: 0.3, phase: 1 }),
  e('glass-case', 'Glass display case', 'Shop structures', 'billing', 'island', [4, 2, 4], 3, [25, 45, 85], { powerKw: 0.1, phase: 1 }),
  e('mannequin', 'Mannequin', 'Shop structures', 'dining', 'floor', [2, 2, 6], 1, [6, 12, 25]),
  e('fitting-room', 'Fitting room', 'Shop structures', 'dining', 'wall', [4, 4, 8], 3, [25, 45, 85]),
  e('ramp', 'Entrance ramp with rails', 'Shop structures', 'entrance', 'outside', [6, 4, 0.5], 3, [20, 35, 60]),
  e('canopy', 'Entrance canopy', 'Shop structures', 'entrance', 'outside', [10, 4, 9], 0, [40, 75, 150]),
];

export const EQUIPMENT: Equipment[] = [...cooking, ...safety, ...refrigeration, ...prep, ...washing, ...storage, ...service, ...seating, ...shop];
export const EQUIPMENT_BY_ID = new Map(EQUIPMENT.map((x) => [x.id, x]));

/** What each cuisine needs, beyond the basics every kitchen has (the menu picks the equipment). */
export const CUISINE_STATIONS: Record<Cuisine, string[]> = {
  north_indian: ['range-indian-3', 'tawa-3', 'tandoor-gas', 'bain-marie-cook'],
  south_indian: ['dosa-griddle-4', 'idli-steamer', 'wet-grinder-10', 'range-indian-2'],
  chinese: ['range-wok-2', 'induction-wok'],
  continental: ['griddle-2', 'chargrill-2', 'salamander', 'saladette', 'combi-6'],
  pizza: ['pizza-deck-2', 'pizza-prep', 'dough-kneader-10'],
  bakery: ['bread-oven', 'planetary-mixer-20', 'proofer', 'cake-display'],
  cafe: ['espresso-2', 'coffee-grinder', 'display-chiller-4', 'sandwich-grill'],
  biryani: ['dum-stand', 'bulk-cooker-100', 'range-indian-2'],
  tandoor: ['tandoor-gas', 'tandoor-clay'],
  sweets: ['kadai-range', 'milk-boiler', 'sweets-display'],
  juice: ['juicer-commercial', 'blender-bar', 'ice-cream-cabinet'],
};

/** Does an item suit this venue and menu? */
export function suits(x: Equipment, venue: VenueType, cuisines: Cuisine[]): boolean {
  return (!x.venues || x.venues.includes(venue)) && (!x.cuisines || x.cuisines.some((c) => cuisines.includes(c)));
}
