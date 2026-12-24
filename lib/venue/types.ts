import { z } from 'zod';

/**
 * Food & hospitality (phase 3): restaurants, cafés, quick-service outlets, bars, stalls and cloud
 * kitchens. See docs/phase-3-hospitality-plan.md.
 *
 * Plans are in feet, like homes (x east, y south). Numbers called "starting values" are common
 * industry rules of thumb, used as adjustable defaults; they are not legal requirements. Legal
 * minimums come from the cited rule documents in the checks.
 */

export const VENUE_TYPES = ['cafe', 'qsr', 'casual_dining', 'cloud_kitchen', 'fine_dining', 'bar', 'food_court', 'banquet'] as const;
export const VenueType = z.enum(VENUE_TYPES);
export type VenueType = z.infer<typeof VenueType>;

export interface VenueInfo {
  label: string;
  /** Dining space per seat, sq ft (starting value). */
  sqftPerSeat: [number, number];
  /** Kitchen and stores as a share of the dining space (starting value); for a cloud kitchen, of the whole area. */
  kitchenShare: [number, number];
  blurb: string;
  /** In the first planner release (3a); the rest follow. */
  first: boolean;
}

export const VENUES: Record<VenueType, VenueInfo> = {
  cafe: { label: 'Café / bakery café', sqftPerSeat: [10, 14], kitchenShare: [0.15, 0.25], blurb: 'Display counter, coffee bar and a small hot kitchen.', first: true },
  qsr: { label: 'Quick service', sqftPerSeat: [10, 12], kitchenShare: [0.25, 0.35], blurb: 'Order at the counter, pickup and a delivery shelf.', first: true },
  casual_dining: { label: 'Casual dining', sqftPerSeat: [12, 15], kitchenShare: [0.3, 0.4], blurb: 'The family restaurant: table service and a full kitchen.', first: true },
  cloud_kitchen: { label: 'Cloud kitchen', sqftPerSeat: [0, 0], kitchenShare: [0.8, 0.9], blurb: 'Delivery only: kitchens, packing and rider waiting, no dining room.', first: true },
  fine_dining: { label: 'Fine dining', sqftPerSeat: [18, 20], kitchenShare: [0.35, 0.45], blurb: 'Generous tables, a private dining room and a large kitchen.', first: false },
  bar: { label: 'Bar / pub', sqftPerSeat: [10, 12], kitchenShare: [0.2, 0.3], blurb: 'A long bar, a back bar, high tables and cold storage.', first: false },
  food_court: { label: 'Food-court stall / kiosk', sqftPerSeat: [0, 0], kitchenShare: [0.85, 0.95], blurb: 'Counter frontage and a compact kitchen; seating is shared.', first: false },
  banquet: { label: 'Banquet / party hall', sqftPerSeat: [10, 12], kitchenShare: [0.15, 0.25], blurb: 'Round tables, a stage and a reheat-and-serve or full kitchen.', first: false },
};

export const CUISINES = ['north_indian', 'south_indian', 'chinese', 'continental', 'pizza', 'bakery', 'cafe', 'biryani', 'tandoor', 'sweets', 'juice'] as const;
export const Cuisine = z.enum(CUISINES);
export type Cuisine = z.infer<typeof Cuisine>;
export const CUISINE_LABEL: Record<Cuisine, string> = {
  north_indian: 'North Indian',
  south_indian: 'South Indian',
  chinese: 'Chinese',
  continental: 'Continental',
  pizza: 'Pizza',
  bakery: 'Bakery',
  cafe: 'Café',
  biryani: 'Biryani',
  tandoor: 'Tandoor',
  sweets: 'Sweets',
  juice: 'Juice and shakes',
};

/** Zones of a venue: front of house, kitchen, back of house and the site around it. */
export const ZONE_TYPES = [
  // Front of house
  'entrance',
  'waiting',
  'dining',
  'bar',
  'private_dining',
  'billing',
  'washroom_men',
  'washroom_women',
  'washroom_accessible',
  'outdoor_seating',
  'stair',
  'landing',
  'fire_stair',
  'fire_exit',
  // Kitchen
  'hot_line',
  'tandoor',
  'bakery',
  'prep',
  'prep_veg',
  'prep_nonveg',
  'cold_store',
  'dry_store',
  'dishwash',
  'pass',
  'packing',
  // Back of house
  'receiving',
  'service_corridor',
  'staff_room',
  'staff_toilet',
  'office',
  'garbage',
  'gas_bank',
  'electrical',
  'rider_waiting',
  // Site
  'parking',
  'drop_off',
  'service_yard',
] as const;
export const ZoneType = z.enum(ZONE_TYPES);
export type ZoneType = z.infer<typeof ZoneType>;

export type ZoneGroup = 'front' | 'kitchen' | 'back' | 'site';
export const ZONES: Record<ZoneType, { label: string; group: ZoneGroup }> = {
  entrance: { label: 'Entrance', group: 'front' },
  waiting: { label: 'Waiting', group: 'front' },
  dining: { label: 'Dining', group: 'front' },
  bar: { label: 'Bar', group: 'front' },
  private_dining: { label: 'Private dining', group: 'front' },
  billing: { label: 'Billing counter', group: 'front' },
  washroom_men: { label: "Men's washroom", group: 'front' },
  washroom_women: { label: "Women's washroom", group: 'front' },
  washroom_accessible: { label: 'Accessible toilet', group: 'front' },
  outdoor_seating: { label: 'Outdoor seating', group: 'site' },
  stair: { label: 'Stair', group: 'front' },
  landing: { label: 'Stair landing', group: 'front' },
  fire_stair: { label: 'Fire stair', group: 'front' },
  fire_exit: { label: 'Fire exit', group: 'front' },
  hot_line: { label: 'Hot line', group: 'kitchen' },
  tandoor: { label: 'Tandoor', group: 'kitchen' },
  bakery: { label: 'Bakery', group: 'kitchen' },
  prep: { label: 'Prep', group: 'kitchen' },
  prep_veg: { label: 'Veg prep', group: 'kitchen' },
  prep_nonveg: { label: 'Non-veg prep', group: 'kitchen' },
  cold_store: { label: 'Cold storage', group: 'kitchen' },
  dry_store: { label: 'Dry store', group: 'kitchen' },
  dishwash: { label: 'Dishwashing', group: 'kitchen' },
  pass: { label: 'Pass', group: 'kitchen' },
  packing: { label: 'Packing', group: 'kitchen' },
  receiving: { label: 'Receiving', group: 'back' },
  service_corridor: { label: 'Service corridor', group: 'back' },
  staff_room: { label: 'Staff room', group: 'back' },
  staff_toilet: { label: 'Staff toilet', group: 'back' },
  office: { label: 'Office', group: 'back' },
  garbage: { label: 'Garbage room', group: 'back' },
  gas_bank: { label: 'Gas bank', group: 'back' },
  electrical: { label: 'Electrical room', group: 'back' },
  rider_waiting: { label: 'Rider waiting', group: 'back' },
  parking: { label: 'Parking', group: 'site' },
  drop_off: { label: 'Drop-off', group: 'site' },
  service_yard: { label: 'Service yard', group: 'site' },
};

const SideZ = z.enum(['N', 'E', 'S', 'W']);
const yes = z.boolean();

/** Everything the setup asks (docs/phase-3-hospitality-plan.md, 3a.2). Sizes in feet. */
export const VenueBrief = z.object({
  site: z.object({
    kind: z.enum(['plot', 'space', 'builder_shop']), // standalone plot · a space in a building or mall · a shop in an INDUS builder project
    width: z.number().min(8).max(600), // along the road
    depth: z.number().min(8).max(600),
    roads: z.array(z.object({ side: SideZ, width: z.number().min(0).max(60) })).min(1).max(4), // road width in metres
    guestSide: SideZ,
    serviceSide: SideZ.nullable(), // null: no separate service entrance possible
    floors: z.enum(['G', 'G+M', 'G+1']),
    lift: yes,
    fireStairs: yes.default(false), // a second, enclosed stair to the first floor, and both at full fire-exit size
    ceilingFt: z.number().min(8).max(30),
    existing: z.object({ gas: yes, drain: yes, exhaust: yes }), // services already in a space
  }),
  concept: z.object({
    venue: VenueType,
    cuisines: z.array(Cuisine).min(1),
    food: z.enum(['veg', 'nonveg', 'both']),
    separateVegNonveg: yes,
    jain: yes,
    service: z.enum(['table', 'counter', 'self', 'buffet', 'delivery']),
    alcohol: yes,
    hours: z.array(z.enum(['breakfast', 'lunch', 'dinner', 'all_day'])).min(1),
    openKitchen: yes,
  }),
  seating: z.object({
    seats: z.number().int().min(0).max(2000).nullable(), // null: as many as fit
    mix: z.object({ two: z.number(), four: z.number(), six: z.number(), booth: z.number(), bar: z.number(), high: z.number(), communal: z.number() }), // percentages of seats
    privateDining: z.object({ on: yes, seats: z.number().int().min(0).max(80) }),
    outdoor: z.object({ on: yes, seats: z.number().int().min(0).max(400) }),
    waiting: yes,
    turnsPerMeal: z.number().min(0.5).max(6),
  }),
  kitchen: z.object({
    type: z.enum(['full', 'finishing', 'central']),
    menu: z.enum(['small', 'medium', 'large']),
    keepMenu: yes.default(false), // never shrink the menu or its staff to fit more seats
    tandoor: yes,
    bakery: yes,
    pizzaOven: yes,
    coldStore: z.enum(['walk_in', 'reach_in']),
    dishwash: z.enum(['machine', 'manual']),
    gas: z.enum(['lpg', 'piped']),
    staffPerShift: z.number().int().min(1).max(200),
    delivery: yes,
    garbageRoom: yes,
  }),
  guests: z.object({
    parking: z.object({
      on: yes,
      cars: z.number().int().min(0).max(500).nullable(), // null: the legal minimum
      twoWheelers: z.number().int().min(0).max(1000).nullable(),
      where: z.enum(['front', 'side', 'back', 'basement']),
      valet: yes,
    }),
    babyChanging: yes,
    smoking: yes,
    kidsPlay: yes,
    stage: yes,
    signage: yes,
    menuBoard: yes,
  }),
  money: z.object({
    budget: z.number().min(0).nullable(), // ₹; null: tell me what it costs
    fitout: z.enum(['economy', 'standard', 'premium']),
    avgBill: z.number().min(0), // ₹ per head
    occupancyPct: z.number().min(0).max(100),
    rentPerMonth: z.number().min(0).nullable(), // null: owned
    staffCostPerMonth: z.number().min(0),
    foodCostPct: z.number().min(0).max(100),
  }),
  rules: z.object({ city: z.string(), vastu: z.enum(['off', 'soft', 'strict']) }),
  notes: z.string(),
});
export type VenueBrief = z.infer<typeof VenueBrief>;

/** Seating mix by venue (percentages of seats). */
const MIX: Record<VenueType, VenueBrief['seating']['mix']> = {
  cafe: { two: 45, four: 30, six: 0, booth: 10, bar: 15, high: 0, communal: 0 },
  qsr: { two: 35, four: 45, six: 0, booth: 0, bar: 10, high: 10, communal: 0 },
  casual_dining: { two: 25, four: 45, six: 15, booth: 15, bar: 0, high: 0, communal: 0 },
  cloud_kitchen: { two: 0, four: 0, six: 0, booth: 0, bar: 0, high: 0, communal: 0 },
  fine_dining: { two: 35, four: 45, six: 10, booth: 10, bar: 0, high: 0, communal: 0 },
  bar: { two: 20, four: 25, six: 0, booth: 10, bar: 30, high: 15, communal: 0 },
  food_court: { two: 0, four: 0, six: 0, booth: 0, bar: 0, high: 0, communal: 0 },
  banquet: { two: 0, four: 0, six: 0, booth: 0, bar: 0, high: 0, communal: 100 },
};

/** A sensible brief for each venue type, which the setup then edits. */
export function defaultBrief(venue: VenueType): VenueBrief {
  const noDining = venue === 'cloud_kitchen' || venue === 'food_court';
  const seats: Record<VenueType, number> = { cafe: 40, qsr: 50, casual_dining: 80, cloud_kitchen: 0, fine_dining: 60, bar: 70, food_court: 0, banquet: 200 };
  const size: Record<VenueType, [number, number]> = { cafe: [35, 55], qsr: [35, 65], casual_dining: [70, 100], cloud_kitchen: [30, 45], fine_dining: [70, 100], bar: [60, 90], food_court: [12, 15], banquet: [100, 150] };
  const cuisines: Record<VenueType, Cuisine[]> = { cafe: ['cafe', 'bakery'], qsr: ['north_indian', 'chinese'], casual_dining: ['north_indian', 'tandoor', 'chinese'], cloud_kitchen: ['biryani', 'north_indian'], fine_dining: ['north_indian', 'continental'], bar: ['continental', 'tandoor'], food_court: ['south_indian'], banquet: ['north_indian', 'sweets'] };
  const [width, depth] = size[venue];
  // Cafés, quick service and cloud kitchens usually rent a space in a building; restaurants and bars stand on a plot with parking.
  const inSpace = venue === 'cafe' || venue === 'qsr' || venue === 'cloud_kitchen' || venue === 'food_court';
  return {
    site: { kind: inSpace ? 'space' : 'plot', width, depth, roads: [{ side: 'N', width: 12 }], guestSide: 'N', serviceSide: venue === 'food_court' ? null : 'S', floors: 'G', lift: false, fireStairs: false, ceilingFt: 12, existing: { gas: false, drain: inSpace, exhaust: inSpace } },
    concept: {
      venue,
      cuisines: cuisines[venue],
      food: 'both',
      separateVegNonveg: venue === 'casual_dining' || venue === 'banquet',
      jain: false,
      service: venue === 'cloud_kitchen' ? 'delivery' : venue === 'qsr' || venue === 'food_court' || venue === 'cafe' ? 'counter' : venue === 'banquet' ? 'buffet' : 'table',
      alcohol: venue === 'bar' || venue === 'fine_dining',
      hours: venue === 'cafe' ? ['breakfast', 'lunch', 'dinner'] : ['lunch', 'dinner'],
      openKitchen: venue === 'qsr' || venue === 'cafe',
    },
    seating: {
      seats: seats[venue],
      mix: MIX[venue],
      privateDining: { on: venue === 'fine_dining', seats: venue === 'fine_dining' ? 12 : 0 },
      outdoor: { on: false, seats: 0 },
      waiting: venue === 'casual_dining' || venue === 'fine_dining',
      turnsPerMeal: venue === 'qsr' ? 3 : venue === 'cafe' ? 2.5 : venue === 'fine_dining' ? 1.2 : 1.8,
    },
    kitchen: {
      type: 'full',
      menu: venue === 'cafe' || venue === 'food_court' ? 'small' : venue === 'casual_dining' || venue === 'banquet' ? 'large' : 'medium',
      keepMenu: false,
      tandoor: cuisines[venue].includes('tandoor') || cuisines[venue].includes('north_indian'),
      bakery: cuisines[venue].includes('bakery'),
      pizzaOven: cuisines[venue].includes('pizza'),
      coldStore: venue === 'casual_dining' || venue === 'banquet' || venue === 'cloud_kitchen' ? 'walk_in' : 'reach_in',
      dishwash: venue === 'cafe' || venue === 'food_court' || venue === 'cloud_kitchen' ? 'manual' : 'machine',
      gas: 'lpg',
      staffPerShift: venue === 'food_court' ? 3 : venue === 'cafe' ? 6 : venue === 'banquet' ? 30 : 12,
      delivery: venue !== 'fine_dining' && venue !== 'banquet',
      garbageRoom: !noDining && venue !== 'cafe',
    },
    guests: {
      parking: { on: venue !== 'food_court' && venue !== 'cloud_kitchen', cars: null, twoWheelers: null, where: 'front', valet: venue === 'fine_dining' || venue === 'banquet' },
      babyChanging: venue === 'casual_dining' || venue === 'banquet',
      smoking: false,
      kidsPlay: false,
      stage: venue === 'banquet' || venue === 'bar',
      signage: true,
      menuBoard: venue === 'qsr' || venue === 'cafe' || venue === 'food_court',
    },
    money: {
      budget: null,
      fitout: venue === 'fine_dining' ? 'premium' : venue === 'qsr' || venue === 'food_court' ? 'economy' : 'standard',
      avgBill: { cafe: 350, qsr: 250, casual_dining: 600, cloud_kitchen: 350, fine_dining: 1800, bar: 1200, food_court: 200, banquet: 900 }[venue],
      occupancyPct: 55,
      rentPerMonth: null,
      staffCostPerMonth: 0,
      foodCostPct: 32,
    },
    rules: { city: 'Generic India', vastu: 'off' },
    notes: '',
  };
}
