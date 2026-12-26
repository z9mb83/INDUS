import { WALL, type Layout, type Rect } from '../schema';
import { interior } from '../solver/furniture';
import { plotSize } from '../solver/geometry';
import { LINTEL, openingsOf, SILL } from '../solver/openings';
import { PARAPET, roofOf, STAIR_ROOM } from '../solver/roof';
import type { PaymentPlan } from './stages';

/**
 * A guide to what a home costs to build: quantities measured from the plan, times a rate for each item.
 * Rates are in ₹ with material, labour and the contractor's margin, for 2026. They are starting values,
 * set so that an ordinary home lands inside the published ₹ per sq ft for its finish; a person's own
 * quotes replace them. Lengths in feet, areas in sq ft.
 */
export const QUALITIES = ['basic', 'standard', 'premium'] as const;
export type Quality = (typeof QUALITIES)[number];
export const GROUPS = ['Structure', 'Walls and plaster', 'Floors and finishes', 'Doors and windows', 'Water and electricity', 'Outside the house', 'Fees and reserve', 'Tax'] as const;
export type Group = (typeof GROUPS)[number];

const STOREY = 10; // floor to floor
const CLEAR = 9.5; // floor to the underside of the slab
const TILE = 7; // tiled height in a bathroom
/** How far a real price is commonly off a guide like this, either way. */
export const SPREAD = 0.2;
/** Below this built-up area the fixed things (kitchen, bathrooms, tanks) push up the price per sq ft. */
export const SMALL = 1200;

type Unit = 'sq ft' | 'ft' | 'no.' | 'lot' | '%';
const ITEMS = {
  foundation: ['Structure', 'Foundation and plinth, on the ground area', 'sq ft', 450, 550, 700],
  frame: ['Structure', 'Columns, beams, slabs and stair, with steel', 'sq ft', 520, 620, 760],
  wall9: ['Walls and plaster', 'Outside walls, 9 inch brick', 'sq ft', 150, 170, 200],
  wall4: ['Walls and plaster', 'Inside walls, 4½ inch brick', 'sq ft', 80, 90, 110],
  plaster: ['Walls and plaster', 'Plaster, walls and ceilings', 'sq ft', 40, 48, 58],
  paintIn: ['Floors and finishes', 'Putty and paint inside', 'sq ft', 22, 32, 50],
  paintOut: ['Floors and finishes', 'Paint outside', 'sq ft', 25, 35, 55],
  floor: ['Floors and finishes', 'Floor tiles or stone', 'sq ft', 90, 140, 260],
  bathTile: ['Floors and finishes', 'Bathroom wall tiles, 7 ft high', 'sq ft', 75, 110, 180],
  proof: ['Floors and finishes', 'Waterproofing, terrace and bathrooms', 'sq ft', 50, 65, 90],
  kitchen: ['Floors and finishes', 'Kitchen platform, sink and wall tiles', 'no.', 45000, 75000, 160000],
  stairRail: ['Floors and finishes', 'Stair railing, a storey', 'no.', 12000, 25000, 60000],
  balconyRail: ['Floors and finishes', 'Balcony railing', 'ft', 600, 1100, 2600],
  main: ['Doors and windows', 'Main door', 'no.', 25000, 45000, 110000],
  outside: ['Doors and windows', 'Outside doors', 'no.', 12000, 18000, 32000],
  inside: ['Doors and windows', 'Inside doors', 'no.', 8500, 13000, 24000],
  bath: ['Doors and windows', 'Bathroom doors', 'no.', 5500, 8500, 15000],
  terrace: ['Doors and windows', 'Terrace door', 'no.', 8000, 11000, 18000],
  sliding: ['Doors and windows', 'Sliding glass doors', 'sq ft', 500, 750, 1300],
  window: ['Doors and windows', 'Windows and ventilators, with grilles', 'sq ft', 450, 700, 1200],
  electric: ['Water and electricity', 'Wiring, switches and points', 'sq ft', 90, 130, 220],
  bathroom: ['Water and electricity', 'Bathroom pipes and fittings', 'no.', 55000, 90000, 200000],
  tank: ['Water and electricity', 'Water tanks, pump and drains', 'lot', 70000, 100000, 170000],
  boundary: ['Outside the house', 'Boundary wall, 5 ft high', 'ft', 900, 1300, 2000],
  gate: ['Outside the house', 'Gate', 'no.', 25000, 45000, 110000],
  paving: ['Outside the house', 'Parking paving', 'sq ft', 60, 90, 160],
  lawn: ['Outside the house', 'Lawn', 'sq ft', 20, 35, 70],
  fees: ['Fees and reserve', 'Architect, engineer and permits', '%', 4, 5, 7],
  reserve: ['Fees and reserve', 'Reserve for surprises', '%', 5, 5, 5],
  // A contractor who supplies materials and labour charges 18% (works contract). Labour alone, for one
  // independent house, is exempt (Notification 12/2017, entry 11), and shop prices already hold their GST.
  gst: ['Tax', 'GST on the work, fees and reserve', '%', 18, 18, 18],
} as const satisfies Record<string, readonly [Group, string, Unit, number, number, number]>;
export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/**
 * How a city's prices compare with the rates above. Published 2026 city figures disagree by more than
 * 10%, so these are steps of 5% between them, not measurements.
 */
export const CITIES = {
  average: ['Average for India', 1],
  ahmedabad: ['Ahmedabad', 1],
  bengaluru: ['Bengaluru', 1.15],
  chennai: ['Chennai', 1.05],
  delhi: ['Delhi NCR', 1.15],
  hyderabad: ['Hyderabad', 1.05],
  indore: ['Indore', 0.95],
  jaipur: ['Jaipur', 0.95],
  kolkata: ['Kolkata', 0.95],
  lucknow: ['Lucknow', 0.95],
  mumbai: ['Mumbai', 1.3],
  patna: ['Patna', 0.9],
  pune: ['Pune', 1.05],
  ranchi: ['Ranchi', 0.9],
  surat: ['Surat', 1],
  vadodara: ['Vadodara', 1],
} as const satisfies Record<string, readonly [string, number]>;
export type City = keyof typeof CITIES;
export const CITY_IDS = Object.keys(CITIES) as City[];

export interface Prices {
  quality: Quality;
  city: City;
  /** The person's own rates; they hold whatever the finish and city. */
  own: Partial<Record<ItemId, number>>;
  /** What there is to spend on building, in rupees. */
  budget?: number;
  /** Add GST: for a contractor who bills materials and labour together. */
  gst?: boolean;
}
export const DEFAULT_PRICES: Prices = { quality: 'standard', city: 'average', own: {} };
export function rateOf(id: ItemId, { quality, city }: Pick<Prices, 'quality' | 'city'>): number {
  const base = ITEMS[id][3 + QUALITIES.indexOf(quality)] as number;
  if (ITEMS[id][2] === '%') return base; // a share of the work, which is already at the city's prices
  const rate = base * CITIES[city][1];
  return rate < 1000 ? Math.round(rate) : Math.round(rate / 50) * 50;
}
export const MAX_RATE = 1e7;
export const validRate = (id: ItemId, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= (ITEMS[id][2] === '%' ? 100 : MAX_RATE);

/** Saved prices, with anything unusable left out. */
export function readPrices(raw: string | null): Prices {
  try {
    const p = JSON.parse(raw ?? 'null') as Partial<Prices> | null;
    const own = (p?.own ?? {}) as Record<string, unknown>;
    return {
      quality: QUALITIES.find((q) => q === p?.quality) ?? DEFAULT_PRICES.quality,
      city: CITY_IDS.find((c) => c === p?.city) ?? DEFAULT_PRICES.city,
      ...(typeof p?.budget === 'number' && p.budget > 0 && p.budget <= 1e10 && { budget: p.budget }),
      ...(p?.gst === true && { gst: true }),
      own: Object.fromEntries(ITEM_IDS.filter((id) => Object.hasOwn(own, id) && validRate(id, own[id])).map((id) => [id, own[id]])),
    };
  } catch {
    return DEFAULT_PRICES;
  }
}

/** Prices from a backup joined to the ones here: what is set here stays, and rates it lacks are added. */
export function joinPrices(here: Prices | null, from: Prices): { prices: Prices; added: number } {
  const own = { ...from.own, ...here?.own };
  return { prices: { ...(here ?? from), own }, added: Object.keys(own).length - Object.keys(here?.own ?? {}).length };
}

const around = (r: Rect) => 2 * (r.w + r.h);

/** How much of everything the plan needs, percentages aside. */
export function quantitiesOf(l: Layout): { builtUp: number; qty: Record<Exclude<ItemId, 'fees' | 'reserve' | 'gst'>, number> } {
  const B = l.building;
  const roof = roofOf(l);
  const floors = l.floors.slice(0, roof.level); // a floor planned as a terrace is the roof
  const rooms = floors.flatMap((f) => f.rooms);
  const doors = floors.flatMap((f) => f.doors);
  const windows = floors.flatMap((f) => f.windows);
  const balconies = floors.flatMap((f) => f.balconies ?? []);
  const sum = <T,>(xs: T[], of: (x: T) => number) => xs.reduce((n, x) => n + of(x), 0);

  const footprint = B.w * B.h;
  const top = roof.stair?.outer;
  const builtUp = footprint * floors.length + (top ? top.w * top.h : 0) + sum(balconies, (b) => b.w * b.h);

  // Holes in the walls.
  const out = (d: (typeof doors)[number]) => !!(d.external || d.main || d.kind === 'sliding');
  const high = (w: (typeof windows)[number]) => LINTEL - SILL[w.kind];
  const windowArea = sum(windows, (w) => w.width * high(w));
  const outHoles = windowArea + sum(doors.filter(out), (d) => d.width * LINTEL);
  const inHoles = sum(doors.filter((d) => !out(d)), (d) => d.width * LINTEL);

  // The rooms fill the house, so every inside wall is the edge of two of them.
  const inWall = (sum(rooms, around) - around(B) * floors.length) / 2;
  const stairWalls = top ? around(top) * STAIR_ROOM - (roof.stair?.door ? roof.stair.door.width * LINTEL : 0) : 0;
  const parapet = around(B) * PARAPET;
  const wall9 = around(B) * CLEAR * floors.length - outHoles + parapet + stairWalls;
  const wall4 = Math.max(0, inWall * CLEAR - inHoles);

  const inner = rooms.map((r) => ({ type: r.type, ...interior(r, B) }));
  const carpet = sum(inner, (r) => r.w * r.h);
  const wet = inner.filter((r) => r.type === 'bathroom' || r.type === 'toilet');
  const bathTile = sum(wet, (r) => around(r) * TILE);
  const insideFaces = sum(inner, around) * CLEAR - outHoles - 2 * inHoles + (top ? around(roof.stair!.inside) * STAIR_ROOM : 0);
  const outsideFaces = around(B) * STOREY * floors.length - outHoles + 2 * parapet + stairWalls;

  const count = (type: RegExp) => sum(openingsOf(l).types.filter((t) => type.test(t.type)), (t) => t.total);
  // No boundary wall where the house itself stands on the edge of the plot.
  const { W, D } = plotSize(l.plot);
  const edges = plotEdges(l, W, D);
  const open = (kind: 'lawn' | 'parking') => sum(l.open.filter((o) => o.kind === kind), (o) => o.w * o.h);

  return {
    builtUp,
    qty: {
      foundation: footprint,
      frame: builtUp,
      wall9,
      wall4,
      plaster: insideFaces + outsideFaces + carpet,
      paintIn: insideFaces - bathTile + carpet,
      paintOut: outsideFaces,
      floor: carpet + sum(balconies, (b) => b.w * b.h),
      bathTile,
      proof: roof.area + sum(wet, (r) => r.w * r.h),
      kitchen: rooms.filter((r) => r.type === 'kitchen').length,
      stairRail: rooms.filter((r) => r.type === 'staircase').length,
      balconyRail: sum(balconies, (b) => (b.side === 'N' || b.side === 'S' ? b.w + 2 * b.h : b.h + 2 * b.w)),
      main: count(/^Main door/),
      outside: count(/^Outside door/),
      inside: count(/^Inside door/),
      bath: count(/^Bathroom door/),
      terrace: count(/^Terrace door/),
      sliding: sum(doors.filter((d) => d.kind === 'sliding'), (d) => d.width * LINTEL),
      window: windowArea,
      electric: builtUp,
      bathroom: wet.length,
      tank: 1,
      boundary: edges,
      gate: edges > 0 ? 1 : 0,
      paving: open('parking'),
      lawn: open('lawn'),
    },
  };
}

function plotEdges(l: Layout, W: number, D: number): number {
  const B = l.building;
  const on = (gap: number) => gap <= WALL.ext;
  return 2 * (W + D) - (on(B.x) ? B.h : 0) - (on(W - B.x - B.w) ? B.h : 0) - (on(B.y) ? B.w : 0) - (on(D - B.y - B.h) ? B.w : 0);
}

export interface Line {
  id: ItemId;
  group: Group;
  label: string;
  unit: Unit;
  qty: number;
  rate: number;
  own: boolean;
  amount: number;
}
export interface Estimate {
  builtUp: number;
  lines: Line[];
  groups: { name: Group; amount: number }[];
  total: number;
  low: number;
  high: number;
  /** For the house alone, without the outside work, fees, reserve and GST: what builders' ₹ per sq ft prices cover. */
  perSqft: number;
}

export function estimate(l: Layout, prices: Prices = DEFAULT_PRICES): Estimate {
  const { builtUp, qty } = quantitiesOf(l);
  const lines: Line[] = [];
  let works = 0;
  for (const id of ITEM_IDS) {
    const [group, label, unit] = ITEMS[id];
    const own = prices.own[id];
    const rate = own ?? rateOf(id, prices);
    const line = { id, group, label, unit, rate, own: own !== undefined };
    if (id === 'fees' || id === 'reserve') {
      lines.push({ ...line, qty: works, amount: Math.round((works * rate) / 100) }); // both are a share of the building work
      continue;
    }
    if (id === 'gst') {
      if (!prices.gst) continue;
      const before = lines.reduce((s, x) => s + x.amount, 0); // fees and extra work are taxed too
      lines.push({ ...line, qty: before, amount: Math.round((before * rate) / 100) });
      continue;
    }
    const n = Math.round(qty[id]);
    if (n <= 0) continue;
    const amount = Math.round(n * rate);
    works += amount;
    lines.push({ ...line, qty: n, amount });
  }
  const total = lines.reduce((s, x) => s + x.amount, 0);
  return {
    builtUp,
    lines,
    groups: GROUPS.map((name) => ({ name, amount: lines.filter((x) => x.group === name).reduce((s, x) => s + x.amount, 0) })).filter((g) => g.amount > 0),
    total,
    low: total * (1 - SPREAD),
    high: total * (1 + SPREAD),
    perSqft: lines.filter((x) => x.unit !== '%' && x.group !== 'Outside the house').reduce((s, x) => s + x.amount, 0) / builtUp,
  };
}

/** Each total against the lowest, in words. Under 2% apart is closer than a guide can tell. */
export function compareCosts(totals: number[]): ('same' | 'lowest' | number)[] {
  const least = Math.min(...totals);
  const near = (t: number) => t - least < least * 0.02;
  const apart = totals.some((t) => !near(t));
  return totals.map((t) => (!near(t) ? t - least : t === least && apart ? 'lowest' : 'same'));
}

/** What a share is a share of. */
export const shareOf = (id: ItemId) => (id === 'gst' ? 'of all the above' : 'of the work above');

export const notIncluded = (gst?: boolean) => `land, ${gst ? '' : 'GST, '}loose furniture, wardrobes and kitchen cabinets, AC, lift, borewell, solar and city charges`;

/** The estimate as a spreadsheet file. */
export function estimateCsv(e: Estimate, { quality, city, gst }: Prices, plan?: PaymentPlan): string {
  const rows: (string | number)[][] = [
    ['Part', 'Item', 'Quantity', 'Unit', 'Rate (Rs)', 'Amount (Rs)', 'Rate from'],
    ...e.lines.map((x) => [x.group, x.label, x.unit === '%' ? '' : x.qty, x.unit === '%' ? `% ${shareOf(x.id)}` : x.unit, x.rate, x.amount, x.own ? 'You' : `INDUS, ${quality}, ${CITIES[city][0]}`]),
    [],
    ['', 'Total', '', '', '', e.total],
    ['', 'Built-up area', Math.round(e.builtUp), 'sq ft'],
    ['', 'House alone, per sq ft (no outside work, fees, reserve or GST)', '', '', Math.round(e.perSqft)],
    [],
    ...(plan
      ? [
          ['Payment plan', 'Stage', '', '', '', 'Amount (Rs)', 'What is done'],
          ...plan.stages.map((s) => ['', s.name, '', '', '', s.amount, s.work]),
          ['', 'Reserve for surprises', '', '', '', plan.reserve, 'Keep aside; not owed at any stage'],
          [],
        ]
      : []),
    [`A guide only, commonly ${SPREAD * 100}% off either way. Get contractors' quotes before you decide.`],
    [`Not included: ${notIncluded(gst)}.`],
  ];
  return csvOf(rows);
}

/** Rows as a CSV that Excel reads as UTF-8. */
export function csvOf(rows: (string | number)[][]): string {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
