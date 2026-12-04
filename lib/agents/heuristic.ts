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

/** Plot facts stated explicitly in the prompt. These are read with rules and win over the LLM. */
export function explicitPlot(prompt: string): Partial<Requirements['plot']> {
  const text = prompt.toLowerCase();
  const plot: Partial<Requirements['plot']> = {};
  // "40x60", "40 x 60 ft", "40*60", "40 by 60": first number is the frontage (width), second the depth.
  const dims = text.match(/(\d{2,3})\s*(?:ft|feet|')?\s*(?:x|×|\*|by)\s*(\d{2,3})/i);
  if (dims) {
    plot.width = Number(dims[1]);
    plot.depth = Number(dims[2]);
  }
  const facing = text.match(/(north|south|east|west)[\s-]*facing/i);
  if (facing) plot.roadSide = facing[1][0].toUpperCase() as Side;
  const floorsM = text.match(/(\d)\s*(?:floors|storey|story|stories)|\bg\s*\+\s*(\d)/i);
  if (floorsM) plot.floors = floorsM[1] ? Number(floorsM[1]) : Number(floorsM[2]) + 1;
  if (/duplex/i.test(text)) plot.floors = Math.max(plot.floors ?? 1, 2);
  return plot;
}

export function parseHeuristic(prompt: string, base: Pick<Requirements, 'plot' | 'vastu'>): Requirements {
  const text = prompt.toLowerCase();
  const plot = { ...base.plot, ...explicitPlot(prompt) };
  const rooms: RoomRequest[] = [];
  const bhk = text.match(/(\d)\s*bhk/i);
  const nBed = bhk ? Number(bhk[1]) : Number(text.match(/(\d)\s*bed/i)?.[1] ?? 2);
  rooms.push({ type: 'living', size: /(big|large|spacious)[^.]*living|living[^.]*(big|large|spacious)/i.test(text) ? 'large' : 'medium' });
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

  return {
    plot,
    rooms,
    lawn,
    parkingCars,
    parkingSeparateFromLawn: /separate/i.test(text) && /parking|car/i.test(text),
    vastu,
    wishes: [prompt.trim()].filter(Boolean),
  };
}

/** Rule-based refinement: "bigger lawn", "kitchen east", "smaller parking", "add study". */
export function refineHeuristic(message: string): Adjustments {
  const text = message.toLowerCase();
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
