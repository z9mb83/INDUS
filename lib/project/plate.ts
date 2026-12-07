import { flatBuiltUpM2, liftsFor, stairsFor } from './regs';
import { SQFT_PER_M2, type Box, type Plate, type ProjectRules } from './types';

export interface PlateFlat {
  typeId: string;
  label: string;
  carpet: number; // sq ft
}

const CORRIDOR = 2; // m, double-loaded corridor / lift lobby
const STAIR_M2 = 18; // one fire stair with landings
const LIFT_M2 = 6; // one lift well
const LOBBY_M2 = 16; // lift lobby, fire check lobby, shafts
const MIN_CORE_W = 6;

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A typical floor: two rows of flats either side of a corridor (double-loaded),
 * with the lift and stair core in the middle of the front row. Four flats make a
 * compact point block; six to eight make a slab.
 */
export function makePlate(flats: PlateFlat[], floors: number, height: number, rules: ProjectRules): Plate {
  const areas = flats.map((f) => flatBuiltUpM2(f.carpet, rules));
  const avg = areas.reduce((s, a) => s + a, 0) / Math.max(1, areas.length);
  const d = Math.min(13, Math.max(8.5, Math.sqrt(avg) + 1)); // flat depth from the corridor to the outside wall
  const lifts = liftsFor(flats.length, floors, height);
  const stairs = stairsFor(height);
  const coreW = Math.max(MIN_CORE_W, (stairs * STAIR_M2 + lifts * LIFT_M2 + LOBBY_M2) / d);

  // Widest flats first, each into the shorter row; the front row starts with the core.
  const order = flats.map((f, i) => ({ f, w: areas[i] / d })).sort((a, b) => b.w - a.w);
  const front: typeof order = [];
  const back: typeof order = [];
  let lenF = coreW;
  let lenB = 0;
  for (const o of order) {
    if (lenB <= lenF) {
      back.push(o);
      lenB += o.w;
    } else {
      front.push(o);
      lenF += o.w;
    }
  }
  const length = Math.max(lenF, lenB);
  const depth = 2 * d + CORRIDOR;
  const out: Plate['flats'] = [];
  const services: Box[] = [];

  // Front row: half the flats, the core, the other half; services make up any gap.
  const half = Math.ceil(front.length / 2);
  let x = 0;
  for (const o of front.slice(0, half)) {
    out.push({ box: { x: r2(x), y: 0, w: r2(o.w), h: r2(d) }, typeId: o.f.typeId, label: o.f.label, carpet: o.f.carpet });
    x += o.w;
  }
  const core: Box = { x: r2(x), y: 0, w: r2(coreW), h: r2(d) };
  x += coreW;
  const gapF = length - lenF;
  if (gapF > 0.05) {
    services.push({ x: r2(x), y: 0, w: r2(gapF), h: r2(d) });
    x += gapF;
  }
  for (const o of front.slice(half)) {
    out.push({ box: { x: r2(x), y: 0, w: r2(o.w), h: r2(d) }, typeId: o.f.typeId, label: o.f.label, carpet: o.f.carpet });
    x += o.w;
  }

  // Back row, centred, services at both ends if shorter.
  const gapB = length - lenB;
  x = gapB / 2;
  if (gapB > 0.05) services.push({ x: 0, y: r2(d + CORRIDOR), w: r2(gapB / 2), h: r2(d) });
  for (const o of back) {
    out.push({ box: { x: r2(x), y: r2(d + CORRIDOR), w: r2(o.w), h: r2(d) }, typeId: o.f.typeId, label: o.f.label, carpet: o.f.carpet });
    x += o.w;
  }
  if (gapB > 0.05) services.push({ x: r2(x), y: r2(d + CORRIDOR), w: r2(gapB / 2), h: r2(d) });

  const area = length * depth;
  const carpet = flats.reduce((s, f) => s + f.carpet, 0);
  return {
    length: r2(length),
    depth: r2(depth),
    flats: out,
    core: { box: core, lifts, stairs },
    corridor: { x: 0, y: r2(d), w: r2(length), h: CORRIDOR },
    services,
    area: r2(area),
    carpet,
    efficiency: r2(carpet / SQFT_PER_M2 / area),
  };
}
