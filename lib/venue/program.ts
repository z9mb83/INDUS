import { CUISINE_STATIONS, EQUIPMENT_BY_ID } from './equipment';
import { CUISINE_LABEL, VENUES, ZONES, type VenueBrief, type ZoneType } from './types';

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
}

export interface Program {
  /** Plot or space footprint, sq ft. */
  footprint: number;
  /** Floor area the venue can use, after floors, stairs and surface parking, sq ft. */
  usable: number;
  /** Seats the plan aims for: what was asked, or as many as fit. */
  seats: number;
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
  surfaceCarSqft: 270, // bay plus a share of the aisle
  twoWheelerSqft: 22,
  ordersPerCookPerDay: 10, // cloud kitchen output
} as const;

const MEALS = { breakfast: 1, lunch: 1, dinner: 1, all_day: 3 } as const;
const FLOORS = { G: 1, 'G+M': 1.4, 'G+1': 1.85 } as const;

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
  for (const cu of c.cuisines) ids.push(...CUISINE_STATIONS[cu]);
  if (k.tandoor) ids.push(...CUISINE_STATIONS.tandoor);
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
  if (c.alcohol) ids.push('bar-counter-12', 'back-bar-8', 'ice-machine-50', 'bottle-cooler-2', 'glasswasher', 'beer-tap', 'keg-cooler');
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

/** Work out the space program and the money for a brief. */
export function planProgram(b: VenueBrief): Program {
  const v = VENUES[b.concept.venue];
  const warnings: string[] = [];
  const dines = v.sqftPerSeat[0] > 0 && b.concept.service !== 'delivery';
  const spp = (v.sqftPerSeat[0] + v.sqftPerSeat[1]) / 2 + (b.money.fitout === 'premium' ? 2 : b.money.fitout === 'economy' ? -1 : 0);
  const ks = (v.kitchenShare[0] + v.kitchenShare[1]) / 2 + (b.kitchen.menu === 'large' ? 0.05 : b.kitchen.menu === 'small' ? -0.05 : 0);
  const footprint = b.site.width * b.site.depth;

  // Floors: a mezzanine needs a tall shop.
  let floors = FLOORS[b.site.floors];
  if (b.site.floors === 'G+M' && b.site.ceilingFt < 14) {
    warnings.push(`A mezzanine needs about 14 ft of ceiling height, and this one has ${b.site.ceilingFt} ft. Planning the ground floor only.`);
    floors = 1;
  }
  if (b.site.floors !== 'G' && !b.site.lift) warnings.push('Upper-floor seats without a lift: the ground floor must have the accessible seats and toilet.');

  const inBuilding = b.site.kind !== 'plot';
  const p = b.guests.parking;
  const outdoorSeats = b.seating.outdoor.on && !inBuilding ? b.seating.outdoor.seats : 0;
  const outdoorSqft = outdoorSeats * 14;

  // Parking (starting values; the checks use the city's own rule). It grows with the seats, so it is a function of them.
  const minimums = (seatsN: number) => ({
    cars: dines && !inBuilding ? Math.ceil(seatsN / RATES.carPerSeats) : 0,
    two: inBuilding ? 0 : (dines ? Math.ceil(seatsN / RATES.twoWheelerPerSeats) : 0) + (b.kitchen.delivery ? 4 : 0), // + riders
  });
  const parkingFor = (seatsN: number) => {
    if (inBuilding || !p.on) return { cars: 0, two: 0, sqft: 0, capped: false };
    const m = minimums(seatsN);
    const cars = Math.max(p.cars ?? m.cars, 0);
    const two = Math.max(p.twoWheelers ?? m.two, 0);
    const raw = p.where === 'basement' ? 0 : cars * RATES.surfaceCarSqft + two * RATES.twoWheelerSqft;
    const cap = Math.round(footprint * 0.6);
    return { cars, two, sqft: Math.min(raw, cap), capped: raw > cap };
  };

  // Usable area: the ground loses the parking and the outdoor seating, upper floors lose a stair.
  const upper = Math.max(0, (floors - 1) * footprint - (floors > 1 ? 120 : 0));
  const usableFor = (seatsN: number) => Math.round(Math.max(0, footprint - (inBuilding ? 0 : parkingFor(seatsN).sqft + outdoorSqft)) + upper);

  const staff = b.kitchen.staffPerShift;
  const back = (seatsN: number): ZoneArea[] => {
    // A food-court stall shares the mall's back of house.
    if (b.concept.venue === 'food_court') return b.kitchen.gas === 'lpg' ? [{ zone: 'gas_bank', sqft: 15 }] : [];
    const w = washroomsFor(seatsN, staff);
    const z: ZoneArea[] = [
      { zone: 'receiving', sqft: 40 },
      { zone: 'staff_room', sqft: Math.max(60, staff * 8) },
      { zone: 'staff_toilet', sqft: 30 * w.staff },
      { zone: 'electrical', sqft: 30 },
    ];
    if (b.concept.venue !== 'cafe') z.push({ zone: 'office', sqft: 50 });
    if (b.kitchen.garbageRoom) z.push({ zone: 'garbage', sqft: 40 });
    if (b.kitchen.gas === 'lpg') z.push({ zone: 'gas_bank', sqft: 30 });
    if (b.kitchen.delivery) z.push({ zone: 'rider_waiting', sqft: 40 });
    if (b.site.serviceSide) z.push({ zone: 'service_corridor', sqft: Math.round(b.site.depth * 3.5) });
    return z;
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
    return z;
  };
  const sum = (z: ZoneArea[]) => z.reduce((t, x) => t + x.sqft, 0);
  const netFor = (seatsN: number) => usableFor(seatsN) * 0.9; // walls and circulation

  // A kitchen has a working minimum whatever the seats: a hot line, a wash-up and a store.
  const kitchenMin = { small: 150, medium: 250, large: 400 }[b.kitchen.menu];
  const kitchenFor = (seatsN: number) => Math.max(kitchenMin, Math.round(seatsN * spp * ks));
  const need = (seatsN: number) => seatsN * spp + kitchenFor(seatsN) + sum(front(seatsN)) + sum(back(seatsN));

  // Seats that fit: the most seats whose dining, kitchen, rooms (and their parking) fit.
  let seatsFit = 0;
  if (dines) {
    seatsFit = Math.max(0, Math.floor(netFor(0) / (spp * (1 + ks))));
    while (seatsFit > 0 && need(seatsFit) > netFor(seatsFit)) seatsFit--;
  }
  const asked = b.seating.seats;
  if (dines && asked !== null && asked > seatsFit) warnings.push(`${asked} seats asked, but about ${seatsFit} fit with this kitchen, these rooms and their parking. The plan will show ${seatsFit} unless the space grows.`);
  const seatsPlanned = dines ? Math.min(asked ?? seatsFit, seatsFit) : 0;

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
    note = p.where === 'basement' ? 'In a basement: no ground lost, but ramps and ventilation add cost.' : `${p.where[0].toUpperCase()}${p.where.slice(1)} of the plot${p.valet ? ', with a valet drop-off' : ''}.`;
    if (p.cars !== null && p.cars < min.cars) warnings.push(`${p.cars} car spaces is below the usual minimum of ${min.cars} for this many seats.`);
    if (park.capped) warnings.push('Surface parking would take more than 60% of the plot. Showing it at that limit; consider a basement or fewer spaces.');
  }
  if (!inBuilding && outdoorSqft + parkSqft > footprint * 0.7) warnings.push('Parking and outdoor seating leave little room for the building.');

  // The zones.
  const frontZ = front(seatsPlanned);
  const backZ = back(seatsPlanned);
  const dining = Math.round(seatsPlanned * spp);
  const kitchenTotal = dines ? kitchenFor(seatsPlanned) : Math.round(Math.max(0, net - sum(backZ)) * 0.9);
  const kz: ZoneArea[] = [];
  const share = (zone: ZoneType, f: number) => kz.push({ zone, sqft: Math.round(kitchenTotal * f) });
  share('hot_line', b.kitchen.tandoor ? 0.26 : 0.32);
  if (b.kitchen.tandoor) share('tandoor', 0.08);
  if (b.kitchen.bakery) share('bakery', 0.1);
  if (b.concept.food === 'both' && b.concept.separateVegNonveg) {
    share('prep_veg', 0.12);
    share('prep_nonveg', 0.1);
  } else share('prep', 0.18);
  share('cold_store', b.kitchen.coldStore === 'walk_in' ? 0.12 : 0.07);
  share('dry_store', 0.08);
  share('dishwash', 0.1);
  if (b.concept.service === 'table') share('pass', 0.05);
  if (b.kitchen.delivery) share('packing', b.concept.service === 'delivery' ? 0.12 : 0.06);
  // The shares are proportions: scale them so the kitchen rooms add up to the kitchen.
  const kzSum = kz.reduce((t, z) => t + z.sqft, 0) || 1;
  for (const z of kz) z.sqft = Math.max(1, Math.round((z.sqft * kitchenTotal) / kzSum));
  const zones: ZoneArea[] = [...(dining ? [{ zone: 'dining' as const, sqft: dining }] : []), ...frontZ, ...kz, ...backZ];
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
  const kit = starterKit(b);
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
    seats: seatsPlanned,
    seatsFit,
    outdoorSeats,
    zones,
    front: group('front'),
    kitchen: group('kitchen'),
    back: group('back'),
    washrooms: washroomsFor(seatsPlanned, staff),
    parking: { cars: park.cars, twoWheelers: park.two, carsMin: min.cars, twoWheelersMin: min.two, sqft: parkSqft, note },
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
