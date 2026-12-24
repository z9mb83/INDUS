import { flatBuiltUpM2, liftsFor, stairsFor } from './regs';
import { SQFT_PER_M2, type Box, type Plate, type ProjectRules } from './types';

/** The sides of a flat that are outside walls: away from the corridor, and the end of the block if it stands there. */
export function outsideWalls(b: Box, length: number): ('N' | 'E' | 'S' | 'W')[] {
  return [b.y === 0 ? 'N' : 'S', ...(b.x < 0.05 ? (['W'] as const) : []), ...(b.x + b.w > length - 0.05 ? (['E'] as const) : [])];
}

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
/** Metres from the corridor to the outside wall. Daylight does not reach much further in from one wall. */
export const FLAT_DEPTH = 10.5;
/** For narrow sites where towers of the usual depth do not fit. */
export const DEEP_FLAT = 13;

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A typical floor: two rows of flats either side of a corridor (double-loaded),
 * with the lift and stair core in the middle of the front row. Four flats make a
 * compact point block; six to eight make a slab.
 */
export function makePlate(flats: PlateFlat[], floors: number, height: number, rules: ProjectRules, maxDepth = FLAT_DEPTH): Plate {
  const areas = flats.map((f) => flatBuiltUpM2(f.carpet, rules));
  const avg = areas.reduce((s, a) => s + a, 0) / Math.max(1, areas.length);
  // Flat depth from the corridor to the outside wall. A flat between two others has light on that one wall
  // only, so it is wider than deep: living room and bedrooms side by side, the rest behind them.
  // Sizes are whole centimetres, so neighbouring flats meet exactly.
  const d = r2(Math.min(maxDepth, Math.max(8.5, Math.sqrt(avg) + (maxDepth > FLAT_DEPTH ? 1 : 0))));
  const lifts = liftsFor(flats.length, floors, height);
  const stairs = stairsFor(height);
  const coreW = r2(Math.max(MIN_CORE_W, (stairs * STAIR_M2 + lifts * LIFT_M2 + LOBBY_M2) / d));

  // Widest flats first, each into the shorter row; the front row starts with the core.
  const order = flats.map((f, i) => ({ f, w: r2(areas[i] / d) })).sort((a, b) => b.w - a.w);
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
  x = r2(gapB / 2);
  if (gapB > 0.05) services.push({ x: 0, y: r2(d + CORRIDOR), w: r2(gapB / 2), h: r2(d) });
  for (const o of back) {
    out.push({ box: { x: r2(x), y: r2(d + CORRIDOR), w: r2(o.w), h: r2(d) }, typeId: o.f.typeId, label: o.f.label, carpet: o.f.carpet });
    x += o.w;
  }
  if (gapB > 0.05) services.push({ x: r2(x), y: r2(d + CORRIDOR), w: r2(gapB / 2), h: r2(d) });

  for (const f of out) f.open = outsideWalls(f.box, r2(length));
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

export interface SuiteFloors {
  count: number;
  carpet: number; // average sq ft per suite over both levels
  lower: Plate;
  upper: Plate;
  entries: ('N' | 'S' | 'E' | 'W')[]; // which side each suite is entered from
  removed: Record<string, number>; // flat slots per level the suites take, by flat type
}

/**
 * Duplex suites on the top two floors. Each suite joins neighbouring flat slots at
 * an end of a row (corner flats, the best views) on both levels, with a private
 * stair: enough slots to come close to the asked-for size. The other slots on those
 * floors stay ordinary flats. Two suites take the ends of the back row; four also
 * take the ends of the front row, either side of the core.
 */
export function makeSuiteFloors(p: Plate, n: 2 | 4, target: number): SuiteFloors {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.06;
  const rowOf = (y0: boolean) => p.flats.map((f, i) => ({ f, i })).filter(({ f }) => (f.box.y === 0) === y0).sort((a, b) => a.f.box.x - b.f.box.x);
  const front = rowOf(true);
  const back = rowOf(false);
  // Runs of touching slots from each end of a row.
  const runFrom = (row: typeof front, fromEnd: boolean) => {
    const seq = fromEnd ? [...row].reverse() : row;
    const out = seq.slice(0, 1);
    for (const r of seq.slice(1)) {
      const prev = out[out.length - 1].f.box;
      const touch = fromEnd ? near(r.f.box.x + r.f.box.w, prev.x) : near(prev.x + prev.w, r.f.box.x);
      if (!touch) break;
      out.push(r);
    }
    return out;
  };
  const coreX = p.core.box.x;
  const frontLeft = runFrom(front, false).filter(({ f }) => f.box.x < coreX);
  const frontRight = runFrom(front, true).filter(({ f }) => f.box.x > coreX);
  const backLeft = runFrom(back, false).slice(0, Math.floor(back.length / 2));
  const backRight = runFrom(back, true).slice(0, Math.floor(back.length / 2));
  const runs: { run: typeof front; entry: 'N' | 'S' }[] = [
    { run: backLeft, entry: 'N' as const },
    { run: backRight, entry: 'N' as const },
    ...(n === 4 ? [{ run: frontLeft, entry: 'S' as const }, { run: frontRight, entry: 'S' as const }] : []),
  ].filter((r) => r.run.length > 0);

  const taken = new Set<number>();
  const suites: { box: Box; carpet: number; entry: 'N' | 'S' }[] = [];
  const removed: Record<string, number> = {};
  for (const { run, entry } of runs) {
    // As many slots as bring the suite closest to the target (two levels).
    let best = 1;
    for (let m = 1; m <= run.length; m++) {
      const c = 2 * run.slice(0, m).reduce((s, r) => s + r.f.carpet, 0);
      const cb = 2 * run.slice(0, best).reduce((s, r) => s + r.f.carpet, 0);
      if (Math.abs(c - target) < Math.abs(cb - target)) best = m;
    }
    const use = run.slice(0, best).filter((r) => !taken.has(r.i));
    if (!use.length) continue;
    use.forEach((r) => {
      taken.add(r.i);
      removed[r.f.typeId] = (removed[r.f.typeId] ?? 0) + 1;
    });
    const x0 = Math.min(...use.map((r) => r.f.box.x));
    const x1 = Math.max(...use.map((r) => r.f.box.x + r.f.box.w));
    suites.push({ box: { x: r2(x0), y: use[0].f.box.y, w: r2(x1 - x0), h: use[0].f.box.h }, carpet: 2 * use.reduce((s, r) => s + r.f.carpet, 0), entry });
  }
  const others = p.flats.filter((_, i) => !taken.has(i));
  const mk = (level: 'lower' | 'upper'): Plate => {
    const flats = [...others, ...suites.map((su, k) => ({ box: su.box, typeId: 'suite', label: `Suite ${k + 1}${level === 'upper' ? ' (upper)' : ''}`, carpet: su.carpet, open: outsideWalls(su.box, p.length) }))];
    const carpet = others.reduce((s, f) => s + f.carpet, 0) + suites.reduce((s, su) => s + su.carpet / 2, 0);
    return { ...p, flats, carpet, efficiency: r2(carpet / SQFT_PER_M2 / p.area) };
  };
  return {
    count: suites.length,
    carpet: suites.length ? Math.round(suites.reduce((s, su) => s + su.carpet, 0) / suites.length) : 0,
    lower: mk('lower'),
    upper: mk('upper'),
    entries: suites.map((su) => su.entry),
    removed,
  };
}
