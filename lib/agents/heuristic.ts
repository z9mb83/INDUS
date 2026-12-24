import { applyBalcony, readBalcony } from './balcony-wish';
import type { Adjustments, Direction, Requirements, RoomRequest, RoomType, Side } from '../schema';

/**
 * Rule-based fallbacks used when the LLM is unavailable or returns invalid
 * JSON. They keep the app usable (and testable) with no model at all.
 */

const DIR_WORDS: [RegExp, Direction][] = [
  [/north[\s-]?east|\bne\b/i, 'NE'],
  [/north[\s-]?west|\bnw\b/i, 'NW'],
  [/south[\s-]?east|\bse\b/i, 'SE'],
  [/south[\s-]?west|\bsw\b/i, 'SW'],
  [/\bnorth\b/i, 'N'],
  [/\bsouth\b/i, 'S'],
  [/\beast\b/i, 'E'],
  [/\bwest\b/i, 'W'],
  [/\bcent(er|re)\b/i, 'C'],
];

function findDirection(text: string): Direction | undefined {
  for (const [re, d] of DIR_WORDS) if (re.test(text)) return d;
  return undefined;
}

const ROOM_WORDS: [RegExp, RoomType][] = [
  [/master\s*bed(room)?/i, 'master_bedroom'],
  [/living|drawing\s*room|\bhall\b/i, 'living'],
  [/dining/i, 'dining'],
  [/kitchen/i, 'kitchen'],
  [/pooja|puja|prayer|mandir/i, 'pooja'],
  [/study|office/i, 'study'],
  [/store\s*room|\bstore\b/i, 'store'],
  [/utility|wash\s*area/i, 'utility'],
  [/stair/i, 'staircase'],
  [/toilet|\bwc\b|powder/i, 'toilet'],
  [/bath(room)?|washroom/i, 'bathroom'],
  [/bed\s*room|bedroom|guest\s*room/i, 'bedroom'],
];

const NUMBER_WORDS: Record<string, string> = { one: '1', single: '1', two: '2', double: '2', three: '3', triple: '3', four: '4', five: '5', six: '6' };

/** "three bedrooms" -> "3 bedrooms", "double storey" -> "2 storey". */
function digits(text: string): string {
  return text.toLowerCase().replace(/\b(one|single|two|double|three|triple|four|five|six)\b/g, (w) => NUMBER_WORDS[w]);
}

const SIDE = '(north|south|east|west)';

/** Plot facts stated explicitly in the prompt. These are read with rules and win over the LLM. */
export function explicitPlot(prompt: string): Partial<Requirements['plot']> {
  const text = digits(prompt);
  const plot: Partial<Requirements['plot']> = {};
  // "40x60", "40 x 60 ft", "40*60", "40 by 60": first number is the frontage (width), second the depth.
  const dims = text.match(/(\d{2,3})\s*(?:ft|feet|')?\s*(?:x|×|\*|by)\s*(\d{2,3})/i);
  if (dims) {
    plot.width = Number(dims[1]);
    plot.depth = Number(dims[2]);
  }
  // "east facing", "east-facing", "facing west", "faces north", "road on the south", "south road".
  const side =
    text.match(new RegExp(`${SIDE}[\\s-]*facing`))?.[1] ??
    text.match(new RegExp(`\\bfac(?:ing|es)\\s+(?:the\\s+)?${SIDE}(?![\\s-]*(?:east|west))`))?.[1] ??
    text.match(new RegExp(`\\broad\\s+(?:is\\s+)?(?:on|to|towards|at|along)\\s+(?:the\\s+)?${SIDE}(?![\\s-]*(?:east|west))`))?.[1] ??
    text.match(new RegExp(`\\b${SIDE}(?:ern)?\\s+(?:side\\s+)?road`))?.[1];
  if (side) plot.roadSide = side[0].toUpperCase() as Side;
  const floorsM = text.match(/(\d)\s*(?:floors|floor house|storey|storeys|story|stories)|\bg\s*\+\s*(\d)/i);
  if (floorsM) plot.floors = floorsM[1] ? Number(floorsM[1]) : Number(floorsM[2]) + 1;
  if (/duplex/i.test(text)) plot.floors = Math.max(plot.floors ?? 1, 2);
  return plot;
}

/** Bedroom count stated in the prompt: "3BHK" wins over "2 bedrooms" (people correct themselves). */
export function explicitBedrooms(prompt: string): number | undefined {
  const text = digits(prompt);
  const bhk = [...text.matchAll(/(\d)\s*bhk/gi)].pop();
  if (bhk) return Number(bhk[1]);
  const beds = [...text.matchAll(/(\d)\s*(?:bed\s*rooms?|bedrooms?|beds?\b)/gi)].pop();
  return beds ? Number(beds[1]) : undefined;
}

/**
 * The LLM reads the request first; these rules then correct the facts small models get wrong:
 * plot size, road side and floors as written, the bedroom count, and lawn/parking only when mentioned.
 */
export function applyRuleGuards(prompt: string, llm: Requirements, rules: Requirements): Requirements {
  let req: Requirements = { ...llm, plot: { ...llm.plot, ...explicitPlot(prompt) }, vastu: 'off' };
  const want = explicitBedrooms(prompt);
  const beds = req.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length;
  if (want !== undefined && want !== beds) req = { ...req, rooms: rules.rooms };
  // Rooms the user named but the model dropped.
  for (const t of ['pooja', 'study', 'store', 'utility'] as const)
    if (!req.rooms.some((r) => r.type === t) && rules.rooms.some((r) => r.type === t)) req = { ...req, rooms: [...req.rooms, rules.rooms.find((r) => r.type === t)!] };
  // Every home needs these, whatever the model left out.
  for (const t of ['living', 'kitchen'] as const)
    if (!req.rooms.some((r) => r.type === t)) req = { ...req, rooms: [...req.rooms, rules.rooms.find((r) => r.type === t) ?? { type: t, size: 'medium' }] };
  if (!req.rooms.some((r) => r.type === 'bathroom' || r.type === 'toilet' || r.attachedBath))
    req = { ...req, rooms: [...req.rooms, rules.rooms.find((r) => r.type === 'bathroom') ?? { type: 'bathroom', size: 'medium' }] };
  if (!/car|parking|garage|vehicle/i.test(prompt)) req = { ...req, parkingCars: rules.parkingCars, parkingSeparateFromLawn: rules.parkingSeparateFromLawn };
  else if (/no\s+(parking|car)/i.test(prompt)) req = { ...req, parkingCars: 0 };
  if (!/lawn|garden|green|yard/i.test(prompt)) req = { ...req, lawn: rules.lawn };
  return applyHouseWishes(prompt, req);
}
/**
 * "No room on the ground floor, just a big hall, bathroom and staircase": the room types the user
 * keeps on the ground floor, or null when the prompt does not limit it.
 */
export function groundFloorOnly(prompt: string): Set<RoomType> | null {
  const text = prompt.toLowerCase();
  const m = text.match(
    /\b(?:no|without)\s+(?:other\s+)?(?:bed)?rooms?\s+(?:on|in|at)\s+(?:the\s+)?ground(?:\s+floor)?|\bground\s+floor\s*(?:has|will have|with|is|:)?\s*(?:only|just)\b|\bonly\s+[a-z ,&]+?\s+(?:on|in)\s+(?:the\s+)?ground\s+floor/,
  );
  if (!m) return null;
  // The list runs to the end of the sentence, or to the next thought ("there will be 2 entries").
  const rest = text.slice(m.index!).split(/[.;!?\n]|\bthere\s+(?:will|should|must)\b|\bentr(?:y|ies|ance)/)[0];
  const types = roomTypesIn(rest.replace(/\b(?:no|without)\s+(?:other\s+)?(?:bed)?rooms?\b/, ''));
  types.delete('bedroom');
  types.delete('master_bedroom');
  return types.size ? types : null;
}

/** "2 entries, one on north and one on west": entrance sides other than the road side. */
export function extraEntrances(prompt: string, roadSide: Side): Side[] {
  const text = prompt.toLowerCase();
  const i = text.search(/\bentr(?:y|ies|ance|ances)\b|\b(?:main|front|side|back)\s+doors?\b/);
  if (i < 0) return [];
  const clause = text.slice(i).split(/[.;!?\n]/)[0];
  const sides = [...clause.matchAll(/\b(north|south|east|west)\b(?![\s-]*(?:east|west|facing))/g)].map((x) => x[1][0].toUpperCase() as Side);
  return [...new Set(sides)].filter((s) => s !== roadSide);
}

/**
 * Floor and entrance wishes that no model reliably carries: the rooms the user kept on the ground
 * floor (the rest go up), and extra entrances. Applied after both the rule parse and the model's.
 */
export function applyHouseWishes(prompt: string, req: Requirements): Requirements {
  let out = req;
  const { read } = readBalcony(prompt);
  if (read) {
    const { balcony, notes } = applyBalcony(read, undefined, req.plot.roadSide);
    out = { ...out, balcony, ...(notes.length ? { balconyNotes: notes } : {}) };
  }
  const entrances = extraEntrances(prompt, req.plot.roadSide);
  if (entrances.length) out = { ...out, entrances };
  const ground = (req.plot.floors ?? 1) > 1 ? groundFloorOnly(prompt) : null;
  if (!ground) return out;
  const mentioned = roomTypesIn(prompt);
  // The hall doubles as the dining space unless a dining room was asked for.
  let rooms = out.rooms.filter((r) => r.type !== 'dining' || mentioned.has('dining'));
  for (const t of ground) if (t !== 'staircase' && !rooms.some((r) => r.type === t)) rooms = [...rooms, { type: t, size: 'medium' }];
  const big = /(big|large|spacious|huge)\s+(hall|living)/i.test(prompt);
  // With two or more floors above, the kitchen and the rooms that go with it take the first floor and the
  // bedrooms (with their baths) the floors above; with one floor above, everything shares it.
  const floors = req.plot.floors ?? 1;
  const BED = new Set(['bedroom', 'master_bedroom']);
  let nextBedFloor = 0;
  const bedFloor = () => (floors < 3 ? 1 : 2 + (nextBedFloor++ % (floors - 2)));
  rooms = rooms.map((r) => ({ ...r, floor: ground.has(r.type) ? 0 : BED.has(r.type) ? bedFloor() : 1, ...(r.type === 'living' && big ? { size: 'large' as const } : {}) }));
  return { ...out, rooms };
}

export function parseHeuristic(prompt: string, base: Pick<Requirements, 'plot' | 'vastu'>): Requirements {
  // Balconies are read on their own, so their rooms and sides are not taken for wishes about the rooms themselves.
  const text = digits(readBalcony(prompt).rest);
  const plot = { ...base.plot, ...explicitPlot(prompt) };
  const rooms: RoomRequest[] = [];
  const nBed = explicitBedrooms(prompt) ?? 2;
  rooms.push({ type: 'living', size: /(big|large|spacious)[^.]*(living|hall)|living[^.]*(big|large|spacious)/i.test(text) ? 'large' : 'medium' });
  rooms.push({ type: 'kitchen', size: 'medium' });
  rooms.push({ type: 'dining', size: 'medium' });
  for (let i = 0; i < nBed; i++) {
    rooms.push({ type: i === 0 ? 'master_bedroom' : 'bedroom', size: 'medium', attachedBath: i === 0 || /attached/i.test(text) });
  }
  const attachedCount = rooms.filter((r) => r.attachedBath).length;
  const nBath = Number(text.match(/(\d)\s*bath/i)?.[1] ?? Math.max(1, nBed - attachedCount));
  for (let i = 0; i < Math.max(0, nBath - (text.match(/(\d)\s*bath/i) ? attachedCount : 0)); i++) rooms.push({ type: 'bathroom', size: 'medium' });
  if (/pooja|puja|prayer|mandir/i.test(text)) rooms.push({ type: 'pooja', size: 'small' });
  if (/study|office/i.test(text)) rooms.push({ type: 'study', size: 'medium' });
  if (/store/i.test(text)) rooms.push({ type: 'store', size: 'small' });
  if (/utility/i.test(text)) rooms.push({ type: 'utility', size: 'small' });

  // "kitchen in southeast", "pooja room facing north east"
  for (const sentence of text.split(/[.,;]| and /)) {
    const dir = findDirection(sentence.replace(/(north|south|east|west)[\s-]*facing/gi, ''));
    if (!dir) continue;
    for (const [re, type] of ROOM_WORDS) {
      if (re.test(sentence)) {
        const r = rooms.find((x) => x.type === type);
        if (r) r.direction = dir;
        break;
      }
    }
  }

  let lawn: Requirements['lawn'] = 'medium';
  if (/no\s+(lawn|garden)/i.test(text)) lawn = 'none';
  else if (/(big|bigger|large|larger)\s+(lawn|garden)/i.test(text)) lawn = 'large';
  else if (/(small|smaller)\s+(lawn|garden)/i.test(text)) lawn = 'small';
  const carsM = text.match(/(\d)\s*car/i);
  let parkingCars = carsM ? Number(carsM[1]) : 1;
  if (/no\s+(parking|car)/i.test(text)) parkingCars = 0;

  const vastu = base.vastu ?? 'off';

  return applyHouseWishes(prompt, {
    plot,
    rooms,
    lawn,
    parkingCars,
    parkingSeparateFromLawn: /separate/i.test(text) && /parking|car/i.test(text),
    vastu,
    wishes: [prompt.trim()].filter(Boolean),
  });
}

/** Every room type a piece of text mentions ("master bedroom" counts as both master_bedroom and bedroom). */
export function roomTypesIn(text: string): Set<RoomType> {
  return new Set(ROOM_WORDS.filter(([re]) => re.test(text)).map(([, t]) => t));
}

/**
 * Guardrail for the planning agent: small models invent rules nobody asked for ("living room away from
 * kitchen"). Keep only changes about rooms the user mentioned, and drop pairs that are both required and forbidden.
 */
export function keepMentioned(adj: Adjustments, wishes: string): Adjustments {
  const mentioned = roomTypesIn(wishes);
  const ok = (target: string) => [...roomTypesIn(target.replace(/_/g, ' '))].some((t) => mentioned.has(t));
  const key = ([a, b]: [string, string]) => [a, b].map((s) => s.toLowerCase()).sort().join('|');
  const forbid = adj.forbidAdjacent.filter((p) => ok(p[0]) && ok(p[1]));
  const require = adj.requireAdjacent.filter((p) => ok(p[0]) && ok(p[1]));
  const clash = new Set(require.map(key).filter((k) => forbid.some((f) => key(f) === k)));
  return {
    ...adj,
    weightMultipliers: adj.weightMultipliers.filter((w) => /lawn|garden|parking/i.test(w.target) || ok(w.target)),
    directions: adj.directions.filter((d) => ok(d.target)),
    requireAdjacent: require.filter((p) => !clash.has(key(p))),
    forbidAdjacent: forbid.filter((p) => !clash.has(key(p))),
  };
}
/** Rule-based refinement: "bigger lawn", "kitchen east", "smaller parking", "add study". */
export function refineHeuristic(message: string): Adjustments {
  const text = readBalcony(message).rest.toLowerCase();
  const adj: Adjustments = {
    weightMultipliers: [],
    directions: [],
    requireAdjacent: [],
    forbidAdjacent: [],
    addRooms: [],
    removeRooms: [],
    notes: [],
  };
  const bigger = /(bigger|larger|more spacious|spacious|increase|expand|more space)/i;
  const smaller = /(smaller|reduce|decrease|less|compact|tiny)/i;
  for (const part of text.split(/[.,;]| and /)) {
    const dir = findDirection(part);
    const isLawn = /lawn|garden/.test(part);
    const isParking = /parking|car/.test(part);
    if (isLawn && bigger.test(part)) adj.lawnFactor = 1.5;
    else if (isLawn && smaller.test(part)) adj.lawnFactor = 0.6;
    if (isParking && smaller.test(part)) adj.parkingCars = 1;
    if (isParking && /(2|two)\s*car/.test(part)) adj.parkingCars = 2;
    if (isParking && /separate/.test(part)) adj.parkingSeparateFromLawn = true;
    for (const [re, type] of ROOM_WORDS) {
      if (!re.test(part)) continue;
      if (/\badd\b/.test(part)) adj.addRooms.push({ type, size: 'medium' });
      else if (/\b(remove|delete|drop)\b/.test(part)) adj.removeRooms.push(type);
      else if (bigger.test(part)) adj.weightMultipliers.push({ target: type, factor: 1.35 });
      else if (smaller.test(part)) adj.weightMultipliers.push({ target: type, factor: 0.75 });
      if (dir) adj.directions.push({ target: type, direction: dir });
      break;
    }
  }
  return adj;
}
