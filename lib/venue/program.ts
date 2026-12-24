import { CUISINE_STATIONS, EQUIPMENT_BY_ID, type Equipment } from './equipment';
import { CUISINE_LABEL, VENUES, ZONES, type VenueBrief, type ZoneType } from './types';
import { CROWD, fireStair, guestStair, hasFireStair, LANDING, LOBBY, stairPeople } from './stairs';

/**
 * The space program and the money for a venue brief: what the setup shows as you type, and what
 * the layout, equipment and seating agents (3a-3, 3a-4) start from.
 *
 * Every rate here is a starting value (an industry rule of thumb), not a legal requirement: the
 * checks cite the real rules. Areas are in sq ft, money in ₹.
 */

export interface ZoneArea {
  zone: ZoneType;
  sqft: number;
  /** 1: on the upper floor (a mezzanine or the first floor). Left out on the ground floor. */
  floor?: 1;
}

export interface Program {
  /** Plot or space footprint, sq ft. */
  footprint: number;
  /** Floor area the venue can use, after floors, stairs and surface parking, sq ft. */
  usable: number;
  /** The upper floor, if the brief has one that works: a mezzanine or a full first floor. */
  upper: { kind: 'mezzanine' | 'first'; sqft: number } | null;
  /** Seats the plan aims for: what was asked, or as many as fit. */
  seats: number;
  /** The people the stairs are sized for (seats and staff). */
  stairPeople: number;
  /** Most seats the space can take with this concept. */
  seatsFit: number;
  outdoorSeats: number;
  zones: ZoneArea[];
  /** Totals by group, sq ft. */
  front: number;
  kitchen: number;
  back: number;
  washrooms: { men: number; women: number; accessible: number; staff: number };
  parking: { cars: number; twoWheelers: number; carsMin: number; twoWheelersMin: number; sqft: number; note: string };
  /** The floor each zone's equipment needs (wall run and depth from the wall), for the layout's rows. */
  fit: Partial<Record<ZoneType, ZoneFit>>;
  /** Guests (or delivery orders) on a normal day. */
  coversPerDay: number;
  /** Equipment ids the equipment agent starts from. */
  kit: string[];
  money: {
    equipment: number;
    fitout: number;
    furniture: number;
    licences: number;
    contingency: number;
    setup: number;
    revenue: number; // per month
    running: number; // per month
    profit: number; // per month
    paybackMonths: number | null;
    breakEvenPerDay: number | null; // covers (or orders) a day to break even
  };
  warnings: string[];
}

/** Starting values. */
export const RATES = {
  fitoutPerSqft: { economy: 1200, standard: 2000, premium: 3500 },
  furniturePerSeat: { economy: 4000, standard: 7000, premium: 14000 },
  licences: 150000, // FSSAI, trade, fire NOC, health, signage, shops act
  liquorLicence: 1000000, // varies widely by state
  staffCost: 18000, // per person per month, when no figure is given
  utilitiesPct: 6,
  overheadsPct: 5,
  aggregatorPct: 22, // commission on delivery orders
  deliveryShare: { cafe: 25, qsr: 40, casual_dining: 20, cloud_kitchen: 100, fine_dining: 0, bar: 5, food_court: 15, banquet: 0 },
  carPerSeats: 10,
  twoWheelerPerSeats: 5,
  ordersPerCookPerDay: 10, // cloud kitchen output
} as const;

const MEALS = { breakfast: 1, lunch: 1, dinner: 1, all_day: 3 } as const;
/** The upper floor as a share of the ground floor's building: a mezzanine covers part of it. */
const UPPER = { G: 0, 'G+M': 0.4, 'G+1': 1 } as const;

/** Washroom counts from seats (starting values, close to the NBC tables for eating places). */
export function washroomsFor(seats: number, staff: number) {
  const pairs = seats <= 0 ? 0 : 1 + Math.max(0, Math.ceil((seats - 50) / 100));
  return { men: pairs, women: pairs, accessible: seats > 0 ? 1 : 0, staff: Math.max(1, Math.ceil(staff / 25)) };
}

/** Equipment the kitchen starts from: the cuisines' stations, the base kit and the extras the brief asks for. */
export function starterKit(b: VenueBrief): string[] {
  const c = b.concept;
  const k = b.kitchen;
  const ids: string[] = [];
  // One tandoor: the gas one (a clay tandoor needs a charcoal permit most cities no longer give).
  for (const cu of c.cuisines) ids.push(...CUISINE_STATIONS[cu].filter((id) => id !== 'tandoor-clay'));
  if (k.tandoor) ids.push('tandoor-gas');
  if (k.bakery) ids.push(...CUISINE_STATIONS.bakery);
  if (k.pizzaOven) ids.push(...CUISINE_STATIONS.pizza);
  const big = k.menu === 'large';
  const small = k.menu === 'small';
  ids.push(small ? 'hood-8' : big ? 'hood-16' : 'hood-12', 'exhaust-fan', 'fresh-air', 'suppression', 'ext-k', 'ext-abc', 'fire-blanket', 'gas-detector', 'insect-killer');
  ids.push(k.gas === 'lpg' ? (big ? 'lpg-bank-12' : small ? 'lpg-bank-4' : 'lpg-bank-8') : 'gas-manifold');
  ids.push(small ? 'worktable-5' : 'worktable-6', 'hand-sink', small ? 'prep-sink-1' : 'prep-sink-2', 'rack-4', 'utensil-rack', 'spice-rack-steel', 'grease-trap', 'bin-wet', 'bin-dry');
  if (!small) ids.push('worktable-8', 'under-chiller-2', 'mixer-grinder');
  if (big) ids.push('worktable-6', 'veg-cutter', 'rack-6', 'ingredient-bins');
  if (k.coldStore === 'walk_in') ids.push(big ? 'walk-in-10x8' : 'walk-in-8x8', 'rack-cold');
  else ids.push(small ? 'reach-in-1' : 'reach-in-2', 'reach-in-freezer-1');
  if (k.dishwash === 'machine') ids.push('dishwasher-hood', 'pre-rinse', 'soil-table', 'clean-table', 'plate-rack');
  else ids.push('pot-sink-2', 'plate-rack');
  if (c.food === 'both' && c.separateVegNonveg) ids.push('worktable-5', 'prep-sink-1', 'meat-table');
  if (c.jain) ids.push('worktable-4');
  if (c.service !== 'delivery') ids.push('pos', small ? 'billing-5' : 'billing-6', 'ro-plant');
  else ids.push('pos', 'kds', 'ro-plant');
  if (c.service === 'table') ids.push(small ? 'pass-4' : 'pass-6', 'side-station', 'kds');
  if (c.service === 'buffet') ids.push('buffet-hot-8', 'buffet-cold-6', 'sneeze-guard');
  if (c.service === 'counter' || c.service === 'self') ids.push('display-counter-4', 'pickup-shelf');
  if (c.alcohol && c.service !== 'delivery') ids.push('bar-counter-12', 'back-bar-8', 'ice-machine-50', 'bottle-cooler-2', 'glasswasher', 'beer-tap', 'keg-cooler');
  if (k.delivery) ids.push('packing-table', 'packaging-rack', 'heat-sealer', 'rider-bench');
  if (b.seating.waiting) ids.push('wait-bench');
  if (c.service === 'table' || b.seating.waiting) ids.push('host-stand');
  if (b.guests.menuBoard) ids.push('menu-board');
  if (b.guests.stage) ids.push('stage-riser');
  if (b.guests.babyChanging || c.venue === 'casual_dining') ids.push('high-chair');
  ids.push(k.staffPerShift > 12 ? 'lockers-12' : 'lockers-6', 'staff-table');
  if (c.service !== 'delivery') ids.push('air-curtain');
  return [...new Set(ids)].filter((id) => EQUIPMENT_BY_ID.has(id));
}

/** Where an item goes when its own zone is not in this plan. */
export const STAND_IN: Partial<Record<ZoneType, ZoneType[]>> = {
  tandoor: ['hot_line'],
  bakery: ['prep', 'prep_veg', 'hot_line'],
  prep: ['prep_veg', 'prep_nonveg', 'hot_line'],
  prep_veg: ['prep'],
  prep_nonveg: ['prep', 'prep_veg'],
  pass: ['packing', 'hot_line'],
  packing: ['pass', 'dry_store'],
  cold_store: ['dry_store', 'prep'],
  dry_store: ['cold_store', 'receiving'],
  dishwash: ['prep', 'pass'],
  billing: ['entrance', 'waiting'],
  bar: ['dining'],
  waiting: ['entrance', 'dining'],
  rider_waiting: ['entrance', 'receiving', 'packing'],
  receiving: ['dry_store'],
  office: ['staff_room'],
  staff_room: ['office', 'receiving'],
  garbage: ['service_yard', 'receiving'],
  gas_bank: ['service_yard', 'receiving'],
  entrance: ['waiting', 'billing'],
  service_corridor: ['dry_store', 'receiving', 'dishwash'],
};

/** Spots the plan draws; everything else sits on a counter, hangs overhead or is counted only. */
const DRAWN_SPOTS = new Set(['hood_line', 'wall', 'island', 'under_counter', 'floor', 'room', 'outside']);
const NOT_DRAWN = new Set(['exhaust-fan', 'fresh-air', 'suppression', 'ext-k', 'ext-abc', 'fire-blanket', 'gas-detector', 'insect-killer', 'air-curtain', 'heat-lamps', 'menu-board', 'gas-manifold', 'high-chair', 'rack-cold', 'spice-rack-steel', 'utensil-rack', 'kds', 'grease-trap']);
/** Is a kit item drawn on the plan with its own footprint? (Tables and chairs are placed by the seating agent.) */
export function isDrawn(x: Equipment): boolean {
  if (NOT_DRAWN.has(x.id) || x.id.startsWith('hood-') || !DRAWN_SPOTS.has(x.spot)) return false;
  return !(x.group === 'Seating' && (x.zone === 'dining' || x.zone === 'outdoor_seating' || x.zone === 'private_dining'));
}

/** The zone a kit item goes to among those present (the `k`-th prep item alternates between veg and non-veg prep). */
export function zoneFor(x: Equipment, has: (z: ZoneType) => boolean, k = 0): ZoneType | null {
  if (x.id === 'meat-table' && has('prep_nonveg')) return 'prep_nonveg';
  if (x.zone === 'prep' && has('prep_veg') && has('prep_nonveg')) return k % 2 ? 'prep_nonveg' : 'prep_veg';
  for (const z of [x.zone, ...(STAND_IN[x.zone] ?? [])]) if (has(z)) return z;
  return null;
}

/** The order items are placed in: the cooking line first, then the biggest pieces. */
export function inPlacementOrder(xs: Equipment[]): Equipment[] {
  return [...xs.filter((x) => x.spot === 'hood_line'), ...xs.filter((x) => x.spot !== 'hood_line').sort((p, q) => q.w * q.d - p.w * p.d)];
}

/** Zones whose items stand in one line under the hood (never split across two walls). */
export const LINE_ZONES = new Set<ZoneType>(['hot_line', 'tandoor', 'bakery']);

export interface ZoneFit {
  /** Wall run and depth from the wall (item plus working space), with everything along one wall. */
  len: number;
  depth: number;
  /** The same folded onto two facing walls that share one working aisle (null where it does not pay). */
  len2: number | null;
  depth2: number | null;
  /** Floor for the smaller of the two, sq ft. */
  area: number;
}

/**
 * The floor a zone's equipment needs. A cooking line keeps every hood item on one wall; anything
 * else in it can face the line across the aisle. A walk-in cold room opens onto the next room, so it
 * keeps no working space of its own.
 */
export function equipmentFit(items: Equipment[], zone: ZoneType): ZoneFit | null {
  if (!items.length) return null;
  const clearOf = (x: Equipment) => (x.spot === 'room' ? 0 : x.clear);
  const run = (xs: Equipment[]) => xs.reduce((s, x) => s + x.w, 0);
  const deep = (xs: Equipment[]) => (xs.length ? Math.max(...xs.map((x) => x.d)) : 0);
  const len = run(items) + 0.5;
  const clear = Math.max(...items.map(clearOf));
  const depth = Math.max(...items.map((x) => x.d + clearOf(x)));
  let len2: number | null = null;
  let depth2: number | null = null;
  if (LINE_ZONES.has(zone)) {
    const hood = items.filter((x) => x.hood);
    const rest = items.filter((x) => !x.hood);
    if (hood.length && rest.length) ((len2 = Math.max(run(hood), run(rest)) + 0.5), (depth2 = deep(hood) + deep(rest) + clear));
  } else if (items.length > 1 && len > 8) {
    len2 = Math.max(Math.max(...items.map((x) => x.w)), run(items) / 2) * 1.15 + 1;
    depth2 = 2 * deep(items) + clear;
  }
  if (depth2 !== null && depth2 > 12) len2 = depth2 = null;
  const area = Math.round(Math.min(len * depth, len2 !== null && depth2 !== null ? len2 * depth2 : Infinity));
  return { len, depth, len2, depth2, area };
}

/** Where the parking goes: as asked, except that a delivery kitchen's riders park by the road at the pickup. */
export function parkingWhere(b: VenueBrief): VenueBrief['guests']['parking']['where'] {
  const dines = VENUES[b.concept.venue].sqftPerSeat[0] > 0 && b.concept.service !== 'delivery';
  return dines || b.guests.parking.where === 'basement' ? b.guests.parking.where : 'front';
}

/** Car and two-wheeler bays: 2.5 × 5 m bays, a 6 m drive aisle; two-wheeler bays 0.9 × 2 m. */
export const BAY = { w: 8.2, d: 16.4, aisle: 20 } as const;
export const BIKE = { w: 3, d: 6.5 } as const;

export interface ParkingRow {
  kind: 'car' | 'bike' | 'aisle';
  /** Offset from the strip's road-side (or building-side) edge, ft. */
  off: number;
  depth: number;
}

/**
 * Parking laid out in a strip `len` ft long. Beside the road, one row of cars noses straight in;
 * anywhere else a drive aisle runs along the bays. Two-wheelers take leftover car bays (four to a
 * bay), then a strip of their own. Returns the rows in order and the depth the strip needs.
 */
export function parkingPlan(len: number, cars: number, bikes: number, roadside: boolean): { rows: ParkingRow[]; depth: number; perRow: number; bikesPerRow: number } {
  const perRow = Math.max(0, Math.floor(len / BAY.w));
  const bikesPerRow = Math.max(0, Math.floor(len / BIKE.w));
  const rows: ParkingRow[] = [];
  let at = 0;
  const push = (kind: ParkingRow['kind'], depth: number) => (rows.push({ kind, off: at, depth }), (at += depth));
  const carRows = cars <= 0 || perRow === 0 ? 0 : cars <= perRow ? 1 : 2;
  if (carRows === 1) {
    if (roadside) push('car', BAY.d);
    else (push('aisle', BAY.aisle), push('car', BAY.d));
  } else if (carRows === 2) (push('car', BAY.d), push('aisle', BAY.aisle), push('car', BAY.d));
  const spare = Math.max(0, carRows * perRow - cars);
  const bikesLeft = Math.max(0, bikes - spare * 4);
  if (bikesLeft > 0 && bikesPerRow > 0) {
    const n = Math.min(2, Math.ceil(bikesLeft / bikesPerRow));
    for (let i = 0; i < n; i++) push('bike', BIKE.d);
  }
  return { rows, depth: Math.round(at * 10) / 10, perRow, bikesPerRow };
}

/**
 * Work out the space program and the money for a brief. `seatsCap` is what the seating agent found
 * really fits at table sizes (see `planVenue`); the program then plans for that many. `mergeRooms` puts
 * the office in the staff room and `staffUp` puts both on the first floor, for small spaces (see compact.ts).
 */
export function planProgram(b: VenueBrief, opts: { seatsCap?: number; mergeRooms?: boolean; staffUp?: boolean } = {}): Program {
  const v = VENUES[b.concept.venue];
  const warnings: string[] = [];
  const dines = v.sqftPerSeat[0] > 0 && b.concept.service !== 'delivery';
  const spp = (v.sqftPerSeat[0] + v.sqftPerSeat[1]) / 2 + (b.money.fitout === 'premium' ? 2 : b.money.fitout === 'economy' ? -1 : 0);
  const ks = (v.kitchenShare[0] + v.kitchenShare[1]) / 2 + (b.kitchen.menu === 'large' ? 0.05 : b.kitchen.menu === 'small' ? -0.05 : 0);
  const footprint = b.site.width * b.site.depth;

  // Floors: a mezzanine needs a tall shop.
  let upperShare: number = dines ? UPPER[b.site.floors] : 0;
  if (b.site.floors === 'G+M' && b.site.ceilingFt < 14) {
    warnings.push(`A mezzanine needs about 14 ft of ceiling height, and this one has ${b.site.ceilingFt} ft. Planning the ground floor only.`);
    upperShare = 0;
  }
  if (upperShare > 0 && !b.site.lift) warnings.push('Upper-floor seats without a lift: the accessible table and toilet stay on the ground floor.');
  const upperKind = b.site.floors === 'G+M' ? ('mezzanine' as const) : ('first' as const);
  // The stair (with a lift beside it if asked) on both floors; a first floor gets its own washrooms, stacked over the ones below.
  // Drawn at its real size, with clear floor to step off it. A second stair needs its own way out to the road.
  const twoStairs = hasFireStair(b) && upperShare > 0;
  const people = stairPeople(b, opts.seatsCap);
  const own = guestStair(b, b.site.width, b.site.depth, people);
  const stairSqft = upperShare ? Math.round(own.w * own.h) : 0;
  const landingSqft = Math.round(LANDING * (own.turned ? own.h : own.w));
  const fireRooms = (depth: number, floor?: 1): ZoneArea[] => {
    if (!twoStairs) return [];
    const fire = fireStair(b, depth, people);
    const up = floor ? { floor } : {};
    return [
      { zone: 'fire_stair', sqft: Math.round(fire.w * Math.min(fire.len, depth)), ...up },
      { zone: 'fire_exit', sqft: Math.round(floor ? LOBBY.w * LOBBY.d : fire.w * Math.max(0, depth - fire.len)), ...up },
    ];
  };
  const staffUp = !!opts.staffUp && upperShare > 0 && upperKind === 'first';
  const upperRooms = (): ZoneArea[] =>
    upperShare
      ? [...(staffUp ? staffRooms().map((z) => ({ ...z, sqft: atLeast(z.zone, z.sqft), floor: 1 as const })) : []), { zone: 'stair', sqft: stairSqft, floor: 1 }, { zone: 'landing', sqft: landingSqft, floor: 1 }, ...fireRooms(b.site.depth, 1), ...(upperKind === 'first' ? ([{ zone: 'washroom_men', sqft: 45, floor: 1 }, { zone: 'washroom_women', sqft: 45, floor: 1 }] as ZoneArea[]) : [])]
      : [];

  const inBuilding = b.site.kind !== 'plot';
  const p = b.guests.parking;
  const outdoorSeats = b.seating.outdoor.on && !inBuilding ? b.seating.outdoor.seats : 0;
  const outdoorSqft = outdoorSeats * 14;

  // Parking (starting values; the checks use the city's own rule). It grows with the seats, so it is a function of them.
  const minimums = (seatsN: number) => ({
    cars: dines && !inBuilding ? Math.ceil(seatsN / RATES.carPerSeats) : 0,
    two: inBuilding ? 0 : (dines ? Math.ceil(seatsN / RATES.twoWheelerPerSeats) : 0) + (b.kitchen.delivery ? 4 : 0), // + riders
  });
  const where = parkingWhere(b);
  const parkingFor = (seatsN: number) => {
    if (inBuilding || !p.on) return { cars: 0, two: 0, sqft: 0, capped: false };
    const m = minimums(seatsN);
    const cars = Math.max(p.cars ?? m.cars, 0);
    const two = Math.max(p.twoWheelers ?? m.two, 0);
    if (where === 'basement') return { cars, two, sqft: 0, capped: false };
    // Real bay geometry along the strip the layout will give it: the frontage for front or back parking, the plot depth for side parking.
    const len = where === 'side' ? b.site.depth : b.site.width;
    const across = where === 'side' ? b.site.width : b.site.depth;
    const depth = parkingPlan(len, cars, two, where === 'front').depth;
    const cap = across * 0.6;
    return { cars, two, sqft: Math.round(Math.min(depth, cap) * len), capped: depth > cap };
  };

  // Usable area: the ground loses the parking and the outdoor seating; the upper floor sits over the building.
  const groundFor = (seatsN: number) => Math.max(0, footprint - (inBuilding ? 0 : parkingFor(seatsN).sqft + outdoorSqft));
  const upperFor = (seatsN: number) => groundFor(seatsN) * upperShare;
  const usableFor = (seatsN: number) => Math.round(groundFor(seatsN) + upperFor(seatsN));

  const staff = b.kitchen.staffPerShift;
  // The floor the equipment needs, by zone (filled in below, once the zones are known).
  const fit: Program['fit'] = {};
  const atLeast = (z: ZoneType, sqft: number) => Math.max(sqft, fit[z]?.area ?? 0);
  // The rooms only the staff use: beside the kitchen, or upstairs when the ground floor is short.
  const staffRooms = (): ZoneArea[] => [
    { zone: 'staff_room', sqft: Math.max(60, staff * 8) },
    ...(b.concept.venue !== 'cafe' && !opts.mergeRooms ? [{ zone: 'office' as const, sqft: 50 }] : []),
  ];
  const back = (seatsN: number): ZoneArea[] => {
    // A food-court stall shares the mall's back of house.
    if (b.concept.venue === 'food_court') return b.kitchen.gas === 'lpg' ? [{ zone: 'gas_bank', sqft: 15 }] : [];
    const w = washroomsFor(seatsN, staff);
    const z: ZoneArea[] = [
      { zone: 'receiving', sqft: 40 },
      ...(staffUp ? [] : staffRooms()),
      { zone: 'staff_toilet', sqft: 30 * w.staff },
      { zone: 'electrical', sqft: 30 },
    ];
    if (b.kitchen.garbageRoom) z.push({ zone: 'garbage', sqft: 40 });
    if (b.kitchen.gas === 'lpg') z.push({ zone: 'gas_bank', sqft: 30 });
    if (b.kitchen.delivery) z.push({ zone: 'rider_waiting', sqft: 40 });
    return z.map((x) => ({ ...x, sqft: atLeast(x.zone, x.sqft) }));
  };
  const front = (seatsN: number): ZoneArea[] => {
    if (!dines) return [];
    const w = washroomsFor(seatsN, staff);
    const z: ZoneArea[] = [
      { zone: 'entrance', sqft: 60 },
      { zone: 'billing', sqft: b.concept.service === 'table' ? 30 : 50 },
      { zone: 'washroom_men', sqft: 45 * w.men },
      { zone: 'washroom_women', sqft: 45 * w.women },
      { zone: 'washroom_accessible', sqft: 50 },
    ];
    if (b.seating.waiting) z.push({ zone: 'waiting', sqft: Math.max(60, Math.round(seatsN * 0.8)) });
    if (b.concept.alcohol) z.push({ zone: 'bar', sqft: 200 });
    if (b.seating.privateDining.on) z.push({ zone: 'private_dining', sqft: b.seating.privateDining.seats * 20 });
    if (stairSqft) z.push({ zone: 'stair', sqft: stairSqft }, { zone: 'landing', sqft: landingSqft }, ...fireRooms(groundFor(seatsN) / b.site.width));
    return z.map((x) => ({ ...x, sqft: atLeast(x.zone, x.sqft) }));
  };
  const sum = (z: ZoneArea[]) => z.reduce((t, x) => t + x.sqft, 0);
  const netFor = (seatsN: number) => usableFor(seatsN) * 0.9; // walls and circulation

  // The kitchen's rooms, with their usual shares of the kitchen.
  const kShares: [ZoneType, number][] = [['hot_line', b.kitchen.tandoor ? 0.26 : 0.32]];
  if (b.kitchen.tandoor) kShares.push(['tandoor', 0.08]);
  if (b.kitchen.bakery) kShares.push(['bakery', 0.1]);
  if (b.concept.food === 'both' && b.concept.separateVegNonveg) kShares.push(['prep_veg', 0.12], ['prep_nonveg', 0.1]);
  else kShares.push(['prep', 0.18]);
  kShares.push(['cold_store', b.kitchen.coldStore === 'walk_in' ? 0.12 : 0.07], ['dry_store', 0.08], ['dishwash', 0.1]);
  if (b.concept.service === 'table') kShares.push(['pass', 0.05]);
  if (b.kitchen.delivery) kShares.push(['packing', b.concept.service === 'delivery' ? 0.12 : 0.06]);

  // The equipment sets each room's floor: every drawn kit item goes to its zone, with its working space.
  const kit = starterKit(b);
  const present = new Set<ZoneType>([...kShares.map(([z]) => z), ...front(0).map((z) => z.zone), ...back(0).map((z) => z.zone), ...(staffUp ? staffRooms().map((z) => z.zone) : []), ...(dines ? (['dining'] as ZoneType[]) : [])]);
  if (!inBuilding) present.add('service_yard');
  const byZone = new Map<ZoneType, Equipment[]>();
  let prepK = 0;
  for (const x of inPlacementOrder(kit.map((id) => EQUIPMENT_BY_ID.get(id)!).filter((x) => x && isDrawn(x)))) {
    const z = zoneFor(x, (q) => present.has(q), x.zone === 'prep' ? prepK++ : 0);
    if (z) byZone.set(z, [...(byZone.get(z) ?? []), x]);
  }
  for (const [z, xs] of byZone) {
    const f = equipmentFit(xs, z);
    if (f) fit[z] = f;
  }
  const kitchenNeed = Math.round(kShares.reduce((s, [z]) => s + (fit[z]?.area ?? 0), 0) * 1.1);

  // A kitchen has a working minimum whatever the seats (a hot line, a wash-up and a store), and never less than its equipment needs.
  const kitchenMin = { small: 150, medium: 250, large: 400 }[b.kitchen.menu];
  const kitchenFor = (seatsN: number) => Math.max(kitchenMin, kitchenNeed, Math.round(seatsN * spp * ks));
  const need = (seatsN: number) => seatsN * spp + kitchenFor(seatsN) + sum(front(seatsN)) + sum(back(seatsN)) + sum(upperRooms());
  // The kitchen and the rooms stay on the ground floor (with some dining); only dining goes upstairs.
  const groundNeed = (seatsN: number) => kitchenFor(seatsN) + sum(front(seatsN)) + sum(back(seatsN)) + 4 * spp;
  const tooBig = (seatsN: number) => need(seatsN) > netFor(seatsN) || (upperShare > 0 && groundNeed(seatsN) > groundFor(seatsN) * 0.9);

  // Seats that fit: the most seats whose dining, kitchen, rooms (and their parking) fit.
  let seatsFit = 0;
  if (dines) {
    seatsFit = Math.max(0, Math.floor(netFor(0) / (spp * (1 + ks))));
    while (seatsFit > 0 && tooBig(seatsFit)) seatsFit--;
  }
  const capped = opts.seatsCap !== undefined && opts.seatsCap < seatsFit;
  if (capped) seatsFit = Math.max(0, opts.seatsCap!);
  const asked = b.seating.seats;
  if (dines && asked !== null && asked > seatsFit) warnings.push(`${asked} seats asked, but ${capped ? '' : 'about '}${seatsFit} fit ${capped ? 'at real table sizes in the dining room this kitchen and these rooms leave' : inBuilding ? 'with this kitchen and these rooms' : 'with this kitchen, these rooms and their parking'}. The plan shows ${seatsFit} unless the space grows.`);
  const seatsPlanned = dines ? Math.min(asked ?? seatsFit, seatsFit) : 0;

  // Stairs wide enough for a crowd, but the space holds fewer: plan it again with the usual width.
  if (stairSqft && people >= CROWD && seatsPlanned + staff < CROWD) return planProgram(b, { ...opts, seatsCap: CROWD - 1 - staff });

  // Parking for the seats planned.
  const park = parkingFor(seatsPlanned);
  const min = minimums(seatsPlanned);
  const parkSqft = park.sqft;
  const usable = usableFor(seatsPlanned);
  const net = usable * 0.9;
  let note: string;
  if (inBuilding) note = "Uses the building's parking; INDUS does not draw it.";
  else if (!p.on) {
    note = min.cars > 0 ? `No parking planned. Most cities ask for about ${min.cars} car spaces for this many seats: the checks will flag it.` : 'No parking planned.';
    if (min.cars > 0) warnings.push(note);
  } else {
    note = where === 'basement' ? 'In a basement: no ground lost, but ramps and ventilation add cost.' : !dines ? 'Riders park by the road at the pickup counter.' : `${where[0].toUpperCase()}${where.slice(1)} of the plot${p.valet ? ', with a valet drop-off' : ''}.`;
    if (p.cars !== null && p.cars < min.cars) warnings.push(`${p.cars} car spaces is below the usual minimum of ${min.cars} for this many seats.`);
    if (park.capped) warnings.push('The parking rows and their drive aisle would take more than 60% of the plot. Showing what fits; consider a basement or fewer spaces.');
  }
  if (!inBuilding && outdoorSqft + parkSqft > footprint * 0.7) warnings.push('Parking and outdoor seating leave little room for the building.');

  // The zones.
  const frontZ = front(seatsPlanned);
  const backZ = back(seatsPlanned);
  const dining = Math.round(seatsPlanned * spp);
  // Dining fills what the ground floor leaves; the rest goes upstairs.
  const upZ = upperRooms();
  const upperSqft = Math.round(upperFor(seatsPlanned));
  const groundDiningRoom = Math.max(0, groundFor(seatsPlanned) * 0.9 - (dines ? kitchenFor(seatsPlanned) : 0) - sum(frontZ) - sum(backZ));
  const upDining = upperShare ? Math.round(Math.max(0, Math.min(Math.max(dining - groundDiningRoom, dining * (upperKind === 'first' ? 0.45 : 0.25)), upperSqft * 0.9 - sum(upZ)))) : 0;
  const kitchenTotal = dines ? kitchenFor(seatsPlanned) : Math.max(kitchenNeed, Math.round(Math.max(0, net - sum(backZ)) * 0.9));
  // Rooms take their shares of the kitchen; a room whose equipment needs more takes it from the rooms with room to spare.
  const shareSum = kShares.reduce((t, [, f]) => t + f, 0);
  let areas = kShares.map(([, f]) => (kitchenTotal * f) / shareSum);
  const needs = kShares.map(([z]) => fit[z]?.area ?? 0);
  for (let pass = 0; pass < 4; pass++) {
    const short = areas.reduce((t, a, i) => t + Math.max(0, needs[i] - a), 0);
    if (short <= 0.5) break;
    const spare = areas.reduce((t, a, i) => t + Math.max(0, a - needs[i]), 0) || 1;
    areas = areas.map((a, i) => (a < needs[i] ? needs[i] : a - (short * (a - needs[i])) / spare));
  }
  const kz: ZoneArea[] = kShares.map(([zone], i) => ({ zone, sqft: Math.max(1, Math.round(areas[i])) }));
  const zones: ZoneArea[] = [...(dining - upDining > 0 ? [{ zone: 'dining' as const, sqft: dining - upDining }] : []), ...frontZ, ...kz, ...backZ];
  if (upperShare) zones.push(...(upDining > 0 ? [{ zone: 'dining' as const, sqft: upDining, floor: 1 as const }] : []), ...upZ);
  if (outdoorSeats) zones.push({ zone: 'outdoor_seating', sqft: outdoorSqft });
  if (parkSqft) zones.push({ zone: 'parking', sqft: parkSqft });
  if (p.on && p.valet && !inBuilding) zones.push({ zone: 'drop_off', sqft: 200 });
  if (b.site.serviceSide && !inBuilding) zones.push({ zone: 'service_yard', sqft: 120 });

  const group = (g: string) => zones.filter((z) => ZONES[z.zone].group === g).reduce((s, z) => s + z.sqft, 0);

  // Service checks.
  if (!b.site.serviceSide) warnings.push('No separate service entrance: goods and garbage will share the guest door, so deliveries need off-hours.');
  if (b.site.kind === 'space' && !b.site.existing.exhaust) warnings.push('No exhaust shaft in this space: the kitchen hood needs a duct route to the roof or an approved side outlet.');
  if (b.site.kind === 'space' && b.kitchen.gas === 'piped' && !b.site.existing.gas) warnings.push('Piped gas is chosen but the space has no gas line yet.');
  if (b.site.ceilingFt < 10) warnings.push('Under 10 ft of ceiling leaves little room for the hood duct and fresh-air ducts.');
  if (b.concept.food === 'veg' && b.concept.separateVegNonveg) warnings.push('Separate veg and non-veg kitchens are ignored for a veg-only menu.');

  // Covers a day.
  const meals = Math.min(3, b.concept.hours.reduce((s, h) => s + MEALS[h], 0));
  const occ = b.money.occupancyPct / 100;
  const dineCovers = (seatsPlanned + outdoorSeats) * b.seating.turnsPerMeal * meals * occ;
  const coversPerDay = Math.round(dines ? dineCovers : staff * RATES.ordersPerCookPerDay);

  // Money.
  const tier = b.money.fitout === 'economy' ? 0 : b.money.fitout === 'standard' ? 1 : 2;
  const equipment = kit.reduce((s, id) => s + (EQUIPMENT_BY_ID.get(id)?.cost[tier] ?? 0), 0);
  const indoor = zones.filter((z) => ZONES[z.zone].group !== 'site').reduce((s, z) => s + z.sqft, 0);
  const fitout = Math.round(indoor * RATES.fitoutPerSqft[b.money.fitout]);
  const furniture = (seatsPlanned + outdoorSeats + (b.seating.privateDining.on ? b.seating.privateDining.seats : 0)) * RATES.furniturePerSeat[b.money.fitout];
  const licences = RATES.licences + (b.concept.alcohol ? RATES.liquorLicence : 0);
  const contingency = Math.round((equipment + fitout + furniture) * 0.1);
  const setup = equipment + fitout + furniture + licences + contingency;
  if (b.money.budget !== null && setup > b.money.budget) warnings.push(`The setup comes to about ₹${lakh(setup)}, over the ₹${lakh(b.money.budget)} budget. A lower fit-out level or fewer seats would bring it down.`);

  const revenue = Math.round(coversPerDay * b.money.avgBill * 30);
  const deliveryPct = b.kitchen.delivery ? RATES.deliveryShare[b.concept.venue] / 100 : 0;
  const variablePct = b.money.foodCostPct / 100 + RATES.utilitiesPct / 100 + RATES.overheadsPct / 100 + deliveryPct * (RATES.aggregatorPct / 100);
  const staffCost = b.money.staffCostPerMonth || Math.round(staff * 1.5 * RATES.staffCost);
  const fixed = (b.money.rentPerMonth ?? 0) + staffCost;
  const running = Math.round(fixed + revenue * variablePct);
  const profit = revenue - running;
  const perCover = b.money.avgBill * (1 - variablePct);
  return {
    footprint,
    usable,
    upper: upperShare ? { kind: upperKind, sqft: upperSqft } : null,
    seats: seatsPlanned,
    stairPeople: people,
    seatsFit,
    outdoorSeats,
    zones,
    front: group('front'),
    kitchen: group('kitchen'),
    back: group('back'),
    washrooms: ((w) => (upperShare && upperKind === 'first' ? { ...w, men: w.men + 1, women: w.women + 1 } : w))(washroomsFor(seatsPlanned, staff)),
    parking: { cars: park.cars, twoWheelers: park.two, carsMin: min.cars, twoWheelersMin: min.two, sqft: parkSqft, note },
    fit,
    coversPerDay,
    kit,
    money: {
      equipment,
      fitout,
      furniture,
      licences,
      contingency,
      setup,
      revenue,
      running,
      profit,
      paybackMonths: profit > 0 ? Math.ceil(setup / profit) : null,
      breakEvenPerDay: perCover > 0 ? Math.ceil(fixed / 30 / perCover) : null,
    },
    warnings,
  };
}

/** ₹ in short Indian units: "45k", "12.5 L", or crore above 100 L. */
export function lakh(n: number): string {
  if (n < 1e5) return `${Math.round(n / 1000)}k`;
  if (n >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  return `${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)} L`;
}

/** The brief in one paragraph: shown in the conversation, and what the agents read. */
export function briefSummary(b: VenueBrief, pr: Program = planProgram(b)): string {
  const s = b.site;
  const c = b.concept;
  const where = { plot: 'standalone plot', space: 'space in a building', builder_shop: 'shop in an INDUS project' }[s.kind];
  const food = { veg: 'veg only', nonveg: 'non-veg', both: 'veg and non-veg' }[c.food];
  const service = { table: 'table service', counter: 'order at the counter', self: 'self-service', buffet: 'buffet', delivery: 'delivery only' }[c.service];
  const seats = pr.seats ? `${pr.seats} seats${b.seating.seats === null ? ' (as many as fit)' : ''}${pr.outdoorSeats ? ` plus ${pr.outdoorSeats} outside` : ''}` : 'no dining room';
  const park = s.kind !== 'plot' ? "the building's parking" : b.guests.parking.on ? `parking for ${pr.parking.cars} cars and ${pr.parking.twoWheelers} two-wheelers (${b.guests.parking.where})` : 'no parking';
  const extras = [
    c.alcohol && 'a bar',
    c.openKitchen && 'an open kitchen',
    b.kitchen.tandoor && 'a tandoor',
    b.kitchen.bakery && 'a bakery',
    b.kitchen.pizzaOven && 'a pizza oven',
    b.kitchen.delivery && 'delivery packing',
    c.jain && 'a Jain kitchen',
    b.seating.privateDining.on && `a ${b.seating.privateDining.seats}-seat private dining room`,
  ].filter(Boolean);
  return `${VENUES[c.venue].label} on a ${s.width} × ${s.depth} ft ${where} (${s.floors}), ${c.cuisines.map((x) => CUISINE_LABEL[x]).join(', ')}, ${food}, ${service}. ${seats[0].toUpperCase()}${seats.slice(1)}, ${b.kitchen.menu} menu, ${b.kitchen.staffPerShift} staff a shift${extras.length ? `, with ${extras.join(', ')}` : ''}; ${park}. ${b.money.fitout[0].toUpperCase()}${b.money.fitout.slice(1)} fit-out, ₹${b.money.avgBill} a head${b.money.budget !== null ? `, budget ₹${lakh(b.money.budget)}` : ''}. ${b.rules.city}${b.rules.vastu !== 'off' ? `, vastu ${b.rules.vastu}` : ''}.${b.notes.trim() ? ` ${b.notes.trim()}` : ''}`;
}
