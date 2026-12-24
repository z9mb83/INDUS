import type { Watch } from '../search';
import { computeMoney } from './feasibility';
import { DEEP_FLAT, FLAT_DEPTH, makePlate, makeSuiteFloors, type PlateFlat } from './plate';
import { SHOP_FLOOR_H, SHOP_LOT_DEPTH, makeShopBlock, shopEcs, type ShopPlan } from './shops';
import { balconyReach, balconySqft } from './balcony';
import { ecsFor, fmtSqft, setbackFor } from './regs';
import { SQFT_PER_M2, type AreaStatement, type Box, type Check, type ProjectInput, type ProjectLayout, type ShopBlock, type Tower } from './types';

/**
 * Massing search for a group-housing project on rectangular land.
 *
 * Everything is laid out in a local frame where the main road runs along the
 * top edge (y = 0) and then turned to world coordinates. The search tries
 * floors × flats per floor × tower orientation × where the park goes, places
 * towers inside height-dependent setbacks with a fire road loop around them,
 * sizes parking (surface, stilt, basements), and scores area, compliance and
 * profit. Results are deterministic for the same input.
 */

type Strategy = 'back' | 'middle' | 'side';
type Orient = 'along' | 'across';

const STRATEGY_TEXT: Record<Strategy, string> = {
  back: 'park at the back, away from the road',
  middle: 'towers in two bands around a central park',
  side: 'park along one side',
};
const ECS_SURFACE_W = 2.5; // m of kerb per surface car space
const ECS_BASEMENT_M2 = 32; // m² per car in a basement, aisles and ramps included
const ECS_STILT_M2 = 30;
const PARK_STRIP = 3; // open strip between the park and the towers
const ENTRY_GAP = 6; // internal road between the entry strip and the towers

const r2 = (n: number) => Math.round(n * 100) / 100;
const box = (x: number, y: number, w: number, h: number): Box => ({ x: r2(x), y: r2(y), w: r2(w), h: r2(h) });

export function floorsLabel(floors: number, stilt: boolean) {
  return stilt ? `Stilt + ${floors}` : `G + ${floors - 1}`;
}

interface Target {
  byCount: boolean;
  want: Map<string, number>; // count (byCount) or fraction
  total: number; // flats wanted (byCount) or 0
}

function targets(input: ProjectInput): Target {
  const byCount = input.flats.some((f) => (f.count ?? 0) > 0);
  const want = new Map<string, number>();
  if (byCount) {
    for (const f of input.flats) want.set(f.id, f.count ?? 0);
    return { byCount, want, total: [...want.values()].reduce((s, n) => s + n, 0) };
  }
  const sum = input.flats.reduce((s, f) => s + (f.share ?? 0), 0);
  for (const f of input.flats) want.set(f.id, sum > 0 ? (f.share ?? 0) / sum : 1 / input.flats.length);
  return { byCount, want, total: 0 };
}

/** Largest-remainder split of n slots by weights. */
function apportion(n: number, weights: [string, number][]): Map<string, number> {
  const sum = weights.reduce((s, [, w]) => s + w, 0) || 1;
  const raw = weights.map(([id, w]) => ({ id, exact: (n * w) / sum }));
  const out = new Map(raw.map((r) => [r.id, Math.floor(r.exact)]));
  let left = n - [...out.values()].reduce((s, v) => s + v, 0);
  for (const r of [...raw].sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)))) {
    if (left-- <= 0) break;
    out.set(r.id, out.get(r.id)! + 1);
  }
  return out;
}

/** Local frame (road on top) to world, for the main road's side. */
function worldOf(side: 'N' | 'E' | 'S' | 'W', L: number, Dp: number) {
  return (b: Box): Box => {
    switch (side) {
      case 'N':
        return box(b.x, b.y, b.w, b.h);
      case 'S':
        return box(L - b.x - b.w, Dp - b.y - b.h, b.w, b.h);
      case 'E':
        return box(Dp - b.y - b.h, b.x, b.h, b.w);
      case 'W':
        return box(b.y, L - b.x - b.w, b.h, b.w);
    }
  };
}

interface Place {
  n: number;
  zone: Box;
}

/** Spread n cells of size tw × th in a zone, gap g at least; centred, rows evenly spaced. */
function grid(zone: Box, n: number, tw: number, th: number, g: number): Box[] | null {
  if (n === 0) return [];
  const capCols = Math.floor((zone.w + g) / (tw + g));
  const capRows = Math.floor((zone.h + g) / (th + g));
  if (capCols < 1 || capRows < 1 || capCols * capRows < n) return null;
  const cols = Math.min(capCols, n);
  const rows = Math.ceil(n / cols);
  const gv = rows > 1 ? Math.min((zone.h - rows * th) / (rows - 1), g * 2.5) : 0;
  const blockH = rows * th + (rows - 1) * gv;
  const y0 = zone.y + (zone.h - blockH) / 2;
  const out: Box[] = [];
  for (let r = 0; r < rows; r++) {
    const inRow = Math.min(cols, n - r * cols);
    const gh = inRow > 1 ? Math.min((zone.w - inRow * tw) / (inRow - 1), g * 2.5) : 0;
    const rowW = inRow * tw + (inRow - 1) * gh;
    const x0 = zone.x + (zone.w - rowW) / 2;
    for (let c = 0; c < inRow; c++) out.push(box(x0 + c * (tw + gh), y0 + r * (th + gv), tw, th));
  }
  return out;
}

function capacity(zone: Box, tw: number, th: number, g: number) {
  if (zone.w <= 0 || zone.h <= 0) return 0;
  return Math.max(0, Math.floor((zone.w + g) / (tw + g))) * Math.max(0, Math.floor((zone.h + g) / (th + g)));
}

interface Candidate {
  layout: ProjectLayout;
  key: string;
  hardFails: number;
}

export function solveProject(input: ProjectInput, limit = 3, watch?: Watch, flatDepth = FLAT_DEPTH): ProjectLayout[] {
  const { rules, amenities } = input;
  const L = input.land.width;
  const Dp = input.land.depth;
  const landM2 = L * Dp;
  const main = input.land.roads[0].side;
  const toWorld = worldOf(main, L, Dp);
  const [W, D] = main === 'N' || main === 'S' ? [L, Dp] : [Dp, L];
  const tgt = targets(input);
  const types = new Map(input.flats.map((f) => [f.id, f]));
  const stilt = input.parking.includes('stilt');
  const permM2 = (rules.baseFsi + rules.premiumFsi) * landM2;
  const baseM2 = rules.baseFsi * landM2;
  const openReq = (rules.openSpacePct / 100) * landM2;
  const parkArea = amenities.park ? Math.max(openReq, 0.05 * landM2) : openReq;
  const clubM2 = amenities.clubhouse ? Math.min(1500, Math.max(300, 0.015 * landM2)) : 0;
  // Towers keep room for the balconies on both long sides, so these stay off the fire road and out of the gaps.
  const reach = balconyReach(input);
  const suitesN = input.suites?.perTower ?? 0;
  const shopsCfg = input.shops?.on ? input.shops : undefined;
  const shopTarget = shopsCfg ? (shopsCfg.sharePct / 100) * permM2 : 0;
  const driveway = 8; // residents' drive past the shops to their own entrance

  const fh = rules.floorHeight;
  const maxF = Math.max(2, Math.floor((rules.maxHeight - (stilt ? fh : 0)) / fh));
  const floorsTry = input.floors ? [input.floors] : Array.from({ length: Math.max(1, Math.min(maxF, 60) - 2) }, (_, i) => i + 3);
  const perFloorTry = [4, 6, 8];
  const out: Candidate[] = [];

  for (const F of floorsTry) {
    const H = F * fh + (stilt ? fh : 0);
    const s = setbackFor(H, rules);
    const m = Math.max(s, rules.fireRoad);
    // Where the city lets balconies hang over the setback, the fire road moves out by as much, if the setback is deep enough for both.
    const over = Math.max(0, Math.min(reach, rules.balconyOver ?? 0, m - rules.fireRoad));
    const B = box(m, m, L - 2 * m, Dp - 2 * m);
    if (B.w < 15 || B.h < 25) {
      watch?.skip('setbacks leave too little land');
      continue;
    }
    const g = Math.max(rules.minTowerGap, s);
    const entryH = amenities.clubhouse ? 20 : 14;

    // Shopping block along the main road, its customer parking in front; the residents' drive passes beside it.
    let shopPlan: ShopPlan | null = null;
    let shopSkip = '';
    let shopLocal: Box | undefined;
    let lotLocal: Box | undefined;
    let top = B.y;
    if (shopsCfg) {
      const ss = setbackFor(shopsCfg.floors * SHOP_FLOOR_H, rules);
      const x0 = B.x + driveway + 3;
      if (B.w < 30) shopSkip = 'the frontage inside the setbacks is under 30 m';
      else {
        shopPlan = makeShopBlock(shopTarget, L - ss - x0, shopsCfg);
        if (!shopPlan) shopSkip = 'there is no room along the road';
      }
      if (shopPlan) {
        lotLocal = box(x0, ss, shopPlan.length, SHOP_LOT_DEPTH);
        shopLocal = box(x0, ss + SHOP_LOT_DEPTH, shopPlan.length, shopPlan.depth);
        top = Math.max(B.y, shopLocal.y + shopLocal.h + rules.fireRoad);
      }
    }
    const shopGross = shopPlan?.grossM2 ?? 0;
    const suitesHere = suitesN > 0 && F >= 5;

    const R = box(B.x, top + entryH + ENTRY_GAP, B.w, B.y + B.h - top - entryH - ENTRY_GAP);
    if (R.h < 15) {
      watch?.skip('setbacks leave too little land');
      continue;
    }

    for (const k of perFloorTry) {
      // A representative plate in the target mix sizes the footprint before towers are known.
      const repSlots = apportion(k, [...tgt.want.entries()]);
      const repFlats: PlateFlat[] = [];
      for (const [id, n] of repSlots) for (let i = 0; i < n; i++) repFlats.push({ typeId: id, label: types.get(id)!.label, carpet: types.get(id)!.carpet });
      const rep = makePlate(repFlats, F, H, rules, flatDepth);

      for (const orient of ['along', 'across'] as Orient[]) {
        for (const strat of (input.layout && input.layout !== 'auto' ? [input.layout] : ['back', 'middle', 'side']) as Strategy[]) {
          // Zones: park and one or two tower bands.
          let park: Box;
          let zones: Box[];
          if (strat === 'back') {
            const pd = Math.min(R.h * 0.6, parkArea / R.w);
            park = box(R.x, R.y + R.h - pd, R.w, pd);
            zones = [box(R.x, R.y, R.w, R.h - pd - PARK_STRIP)];
          } else if (strat === 'middle') {
            const pd = Math.min(R.h * 0.5, parkArea / R.w);
            const zh = (R.h - pd - 2 * PARK_STRIP) / 2;
            park = box(R.x, R.y + zh + PARK_STRIP, R.w, pd);
            zones = [box(R.x, R.y, R.w, zh), box(R.x, R.y + zh + pd + 2 * PARK_STRIP, R.w, zh)];
          } else {
            const pw = Math.min(R.w * 0.5, parkArea / R.h);
            park = box(R.x + R.w - pw, R.y, pw, R.h);
            zones = [box(R.x, R.y, R.w - pw - PARK_STRIP, R.h)];
          }
          if (zones.some((z) => z.w <= 0 || z.h <= 0)) {
            watch?.skip('park leaves no room for towers');
            continue;
          }

          // Balconies may hang over the strip kept beside the park and, where allowed, over the setback; never over the
          // entry road. The zone grows only on the sides the balconies are on, by no more than they reach, so the
          // tower itself stays inside it.
          if (reach) {
            const strip = Math.min(reach, PARK_STRIP - 1);
            const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
            zones = zones.map((z) => {
              if (orient === 'across') {
                const lo = near(z.x, B.x) ? over : 0;
                const hi = near(z.x + z.w, B.x + B.w) ? over : near(z.x + z.w + PARK_STRIP, park.x) ? strip : 0;
                return box(z.x - lo, z.y, z.w + lo + hi, z.h);
              }
              const lo = near(z.y - PARK_STRIP, park.y + park.h) ? strip : 0;
              const hi = near(z.y + z.h, B.y + B.h) ? over : near(z.y + z.h + PARK_STRIP, park.y) ? strip : 0;
              return box(z.x, z.y - lo, z.w, z.h + lo + hi);
            });
          }

          const fw = (p: { length: number; depth: number }) => (orient === 'along' ? [p.length, p.depth + 2 * reach] : [p.depth + 2 * reach, p.length]);
          const [rtw, rth] = fw(rep);
          const cap = zones.reduce((s2, z) => s2 + capacity(z, rtw, rth, g), 0);
          if (cap < 1) {
            watch?.skip('no tower fits');
            continue;
          }

          // How many towers: as asked, or as many as the FSI allows. When the asked-for flats need
          // more FSI than allowed, also try the largest compliant count so a legal option exists.
          const fsiCap = Math.floor((permM2 - clubM2 - shopGross) / (rep.area * F));
          const tries = new Set<number>();
          if (input.towers) tries.add(input.towers);
          else if (tgt.byCount) {
            tries.add(Math.ceil(tgt.total / (F * k)));
            tries.add(Math.min(cap, fsiCap));
          } else tries.add(Math.min(cap, fsiCap));
          for (const T of tries) {
          if (T < 1 || T > cap + 2) {
            watch?.skip('towers do not fit');
            continue;
          }

          // Flats per floor by type, then grouped into towers (mostly one type per tower).
          const slots = apportion(T * k, [...tgt.want.entries()]);
          const seq: string[] = [];
          for (const f of input.flats) for (let i = 0; i < (slots.get(f.id) ?? 0); i++) seq.push(f.id);
          const comps: string[][] = Array.from({ length: T }, (_, t) => seq.slice(t * k, t * k + k));
          const plates = comps.map((c) =>
            makePlate(
              c.map((id) => ({ typeId: id, label: types.get(id)!.label, carpet: types.get(id)!.carpet })),
              F,
              H,
              rules,
              flatDepth,
            ),
          );
          const cellW = Math.max(...plates.map((p) => fw(p)[0]));
          const cellH = Math.max(...plates.map((p) => fw(p)[1]));

          // Share towers across zones by their capacity, then place.
          const caps = zones.map((z) => capacity(z, cellW, cellH, g));
          if (caps.reduce((a, b) => a + b, 0) < T) {
            watch?.skip('towers do not fit');
            continue;
          }
          const places: Place[] = zones.map((z) => ({ n: 0, zone: z }));
          for (let t = 0; t < T; t++) {
            const i = places.map((p, j) => (caps[j] - p.n) / Math.max(1, caps[j])).reduce((bi, v, j, arr) => (v > arr[bi] ? j : bi), 0);
            places[i].n++;
          }
          const cells: Box[] = [];
          let fits = true;
          for (const p of places) {
            const gcells = grid(p.zone, p.n, cellW, cellH, g);
            if (!gcells) fits = false;
            else cells.push(...gcells);
          }
          if (!fits) {
            watch?.skip('towers do not fit');
            continue;
          }

          const towers: Tower[] = plates.map((plate, t) => {
            const [tw, th] = orient === 'along' ? [plate.length, plate.depth] : [plate.depth, plate.length];
            const c = cells[t];
            const local = box(c.x + (c.w - tw) / 2, c.y + (c.h - th) / 2, tw, th);
            const wb = toWorld(local);
            const per: Record<string, number> = {};
            for (const id of comps[t]) per[id] = (per[id] ?? 0) + 1;
            const longIsX = plate.length >= plate.depth;
            const sf = suitesHere ? makeSuiteFloors(plate, suitesN as 2 | 4, input.suites!.carpet) : undefined;
            return {
              id: `T${t + 1}`,
              label: `Tower ${String.fromCharCode(65 + (t % 26))}${t >= 26 ? Math.floor(t / 26) : ''}`,
              box: wb,
              rotated: longIsX ? wb.h > wb.w : wb.w > wb.h,
              floors: F,
              height: r2(H),
              plate,
              perFloor: per,
              suites: sf && sf.count ? { count: sf.count, carpet: sf.carpet, lower: sf.lower, upper: sf.upper, entries: sf.entries, removed: sf.removed } : undefined,
            };
          });

          // Entry strip: clubhouse at one end, drop-off at the gate, surface parking in the rest.
          const strip = box(B.x, top, B.w, entryH);
          let club: Box | undefined;
          let used = 0;
          if (clubM2 > 0) {
            const fp = clubM2 / 2; // two floors
            const cw = Math.min(B.w * 0.4, fp / (entryH - 2));
            club = box(strip.x + strip.w - cw, strip.y + 1, cw, entryH - 2);
            used += cw + 2;
          }
          const dropW = Math.min(14, strip.w - used);
          const dropOff = box(strip.x, strip.y, dropW, entryH);
          used += dropW;
          const parkW = Math.max(0, strip.w - used);
          const surfaceSpaces = Math.floor(parkW / ECS_SURFACE_W) * (entryH >= 16 ? 2 : 1);
          const surfaceBox = parkW > 3 ? box(strip.x + dropW, strip.y, parkW, entryH) : undefined;

          // Pool and play area inside the park.
          let pool: Box | undefined;
          let play: Box | undefined;
          if (amenities.pool && park.w > 16 && park.h > 12) {
            const pw = Math.min(25, park.w - 8);
            const ph = Math.min(12, park.h - 8);
            pool = box(park.x + 4, park.y + 4, pw, ph);
          }
          if (amenities.play && park.w > 20 && park.h > 20) {
            const sz = Math.min(15, park.w / 3, park.h / 3);
            play = box(park.x + park.w - sz - 4, park.y + park.h - sz - 4, sz, sz);
          }

          // Fire road: a loop hugging the buildable area.
          const fr = rules.fireRoad;
          const ringH = B.y + B.h + over - top;
          const rx = B.x - over;
          const rw = B.w + 2 * over;
          const ring = [box(rx - fr, top - fr, rw + 2 * fr, fr), box(rx - fr, top + ringH, rw + 2 * fr, fr), box(rx - fr, top, fr, ringH), box(rx + rw, top, fr, ringH)];

          // Flats built, parking.
          const built = new Map<string, number>();
          // Flats on every floor, less the slots the suites take on the top two.
          for (const t of towers) for (const [id, n] of Object.entries(t.perFloor)) built.set(id, (built.get(id) ?? 0) + n * F - 2 * (t.suites?.removed[id] ?? 0));
          const suiteList = towers.flatMap((t) => t.suites?.lower.flats.filter((f) => f.typeId === 'suite') ?? []);
          const suitesBuilt = suiteList.length;
          const suiteCarpet = suiteList.reduce((a, f) => a + f.carpet, 0);
          const totalFlats = [...built.values()].reduce((a, b) => a + b, 0) + suitesBuilt;
          const ecsFlats =
            [...built.entries()].reduce((a, [id, n]) => a + n * ecsFor(types.get(id)!.carpet, rules), 0) + suiteList.reduce((a, f) => a + ecsFor(f.carpet, rules), 0);
          const ecsShops = shopPlan ? shopEcs(shopGross, rules) : 0;
          const lotSpaces = lotLocal ? Math.floor(lotLocal.w / ECS_SURFACE_W) : 0;
          const ecsRequired = Math.ceil(ecsFlats * (1 + rules.visitorPct / 100)) + ecsShops;
          const footM2 = towers.reduce((a, t) => a + t.box.w * t.box.h, 0);
          const ecsStilt = stilt ? Math.floor((footM2 * 0.8) / ECS_STILT_M2) : 0;
          const bsmt = box(3, 3, L - 6, Dp - 6);
          const perLevel = Math.floor((bsmt.w * bsmt.h * 0.85) / ECS_BASEMENT_M2);
          const short = Math.max(0, ecsRequired - surfaceSpaces - lotSpaces - ecsStilt);
          const allowBasement = input.parking.includes('basement');
          const levels = allowBasement && short > 0 && perLevel > 0 ? Math.ceil(short / perLevel) : 0;
          const ecsBasement = levels ? short : 0; // sized to the cars that need it
          const basementM2 = ecsBasement * ECS_BASEMENT_M2;
          const ecsProvided = surfaceSpaces + lotSpaces + ecsStilt + ecsBasement;

          // Areas.
          const towerFsi = towers.reduce((a, t) => a + t.plate.area * F, 0);
          const proposed = towerFsi + clubM2 + shopGross;
          const carpetSqft = [...built.entries()].reduce((a, [id, n]) => a + n * types.get(id)!.carpet, 0) + suiteCarpet;
          const clubFoot = club ? club.w * club.h : 0;
          const coverageM2 = footM2 + clubFoot + (shopLocal ? shopLocal.w * shopLocal.h : 0);
          const parkM2 = park.w * park.h;
          const balcony = (bhk: number) => balconySqft(bhk, input);
          const balconies = [...built.entries()].reduce((a, [id, n]) => a + n * balcony(types.get(id)!.bhk), 0) + suitesBuilt * balcony(input.suites?.bhk ?? 4);
          const areas: AreaStatement = {
            landM2,
            permissibleFsiM2: permM2,
            baseFsiM2: baseM2,
            proposedFsiM2: proposed,
            premiumUsedM2: Math.max(0, Math.min(proposed, permM2) - baseM2),
            coverageM2,
            coveragePct: coverageM2 / landM2,
            openSpaceM2: parkM2,
            openSpaceRequiredM2: openReq,
            carpetSqft,
            saleableSqft: carpetSqft * rules.superFactor,
            builtUpM2: proposed,
            basementM2,
            stiltM2: stilt ? footM2 : 0,
            flats: [
              ...input.flats.map((f) => ({
                typeId: f.id,
                label: f.label,
                carpet: f.carpet,
                wanted: tgt.byCount ? (f.count ?? 0) : Math.round((tgt.want.get(f.id) ?? 0) * (totalFlats - suitesBuilt)),
                built: built.get(f.id) ?? 0,
                ...(reach ? { balcony: balcony(f.bhk) } : {}),
              })),
              ...(suitesN > 0 ? [{ typeId: 'suite', label: 'Duplex suite', carpet: suitesBuilt ? Math.round(suiteCarpet / suitesBuilt) : input.suites!.carpet, wanted: T * suitesN, built: suitesBuilt, ...(reach ? { balcony: balcony(input.suites!.bhk) } : {}) }] : []),
            ],
            totalFlats,
            ...(reach ? { balconySqft: balconies } : {}),
            ecsRequired,
            ecsProvided,
            ecsSurface: surfaceSpaces,
            ecsStilt,
            ecsBasement,
            basementLevels: levels,
            suites: suitesBuilt ? { count: suitesBuilt, carpet: Math.round(suiteCarpet / suitesBuilt), saleableSqft: suiteCarpet * rules.superFactor } : undefined,
            commercial: shopPlan
              ? { grossM2: shopGross, carpetSqft: shopPlan.carpetSqft, saleableSqft: shopPlan.carpetSqft * rules.superFactor, shops: shopPlan.shops, sharePct: (shopGross / proposed) * 100, ecsRequired: ecsShops }
              : undefined,
          };
          const money = computeMoney(areas, input.money, clubM2, Math.round(ecsFlats), {
            suitePremiumPct: input.suites?.premiumPct,
            shopSaleRate: shopsCfg?.saleRate,
            shopBuildRate: shopsCfg?.buildRate,
          });

          // Checks.
          const pct = (n: number) => `${Math.round(n * 100)}%`;
          const checks: Check[] = [
            {
              ok: proposed <= permM2 + 0.5,
              hard: true,
              label: 'FSI within the limit',
              detail: `${fmtSqft(proposed).toLocaleString('en-IN')} of ${fmtSqft(permM2).toLocaleString('en-IN')} sq ft allowed (FSI ${(proposed / landM2).toFixed(2)} of ${(rules.baseFsi + rules.premiumFsi).toFixed(2)})`,
            },
            { ok: coverageM2 / landM2 <= rules.maxCoverage + 1e-6, hard: true, label: 'Ground coverage', detail: `${pct(coverageM2 / landM2)} of the land, limit ${pct(rules.maxCoverage)}` },
            { ok: H <= rules.maxHeight + 1e-6, hard: true, label: 'Height', detail: `${r2(H)} m, limit ${rules.maxHeight} m` },
            { ok: true, hard: true, label: 'Setbacks for the height', detail: `${s} m on every side for a ${r2(H)} m building; towers keep ${r2(m)} m from the boundary` },
            { ok: true, hard: true, label: 'Space between towers', detail: `at least ${r2(g)} m between towers` },
            { ok: true, label: 'Fire tender access', detail: `${fr} m road loop around all towers${H > 15 ? `; ${towers[0].plate.core.stairs} stairs and a fire lift in each tower` : ''}` },
            {
              ok: parkM2 + 0.5 >= openReq,
              hard: true,
              label: 'Recreational open space',
              detail: `${fmtSqft(parkM2).toLocaleString('en-IN')} sq ft of park, ${rules.openSpacePct}% needs ${fmtSqft(openReq).toLocaleString('en-IN')} sq ft`,
            },
            {
              ok: ecsProvided >= ecsRequired,
              hard: true,
              label: 'Parking',
              detail: `${ecsProvided} car spaces for ${ecsRequired} needed${levels ? ` (${levels} basement level${levels > 1 ? 's' : ''})` : ''}`,
            },
            { ok: levels <= rules.maxBasements, hard: true, label: 'Basement levels', detail: `${levels} of ${rules.maxBasements} allowed` },
          ];
          if (reach)
            checks.push({
              ok: true,
              label: 'Balconies',
              detail: `${input.balcony!.depth} ft deep, ${balconies.toLocaleString('en-IN')} sq ft in all, clear of the fire road and the gaps between towers${rules.balconyOver ? (over ? `, hanging up to ${r2(over)} m over the setback` : ', and of the setback, which has no room to spare beside the fire road') : ''}; not counted in FSI or coverage here, so confirm your city's rule`,
            });
          if (shopsCfg) {
            const cap = rules.maxCommercialPct ?? 20;
            if (shopPlan) {
              const share = (shopGross / proposed) * 100;
              checks.push({ ok: share <= cap + 0.05, hard: true, label: 'Commercial share', detail: `${share.toFixed(1)}% of the built area is shops, limit ${cap}%` });
              checks.push({
                ok: shopGross >= shopTarget * 0.9,
                label: 'Shopping block size',
                detail:
                  shopGross >= shopTarget * 0.9
                    ? `${shopPlan.shops} shops, ${shopPlan.carpetSqft.toLocaleString('en-IN')} sq ft carpet over ${floorsLabel(shopsCfg.floors, false)}`
                    : `only ${fmtSqft(shopGross).toLocaleString('en-IN')} of ${fmtSqft(shopTarget).toLocaleString('en-IN')} sq ft fits along the road; add a floor to the block to get the rest`,
              });
            } else checks.push({ ok: false, label: 'Shopping block', detail: `left out: ${shopSkip}` });
          }
          if (suitesN > 0) {
            const want = T * suitesN;
            const avg = suitesBuilt ? suiteCarpet / suitesBuilt : 0;
            checks.push({
              ok: suitesBuilt === want && Math.abs(avg - input.suites!.carpet) <= input.suites!.carpet * 0.25,
              label: 'Duplex suites',
              detail: !suitesHere
                ? 'towers need at least 5 floors for suites on the top two'
                : `${suitesBuilt} suites of about ${Math.round(avg).toLocaleString('en-IN')} sq ft (asked for ${want} of ${input.suites!.carpet.toLocaleString('en-IN')} sq ft), each joining corner flats on the top two floors`,
            });
          }
          if (tgt.byCount) {
            const miss = areas.flats.filter((f) => f.typeId !== 'suite' && f.built < f.wanted);
            checks.push({
              ok: miss.length === 0,
              label: 'Flat mix',
              detail: miss.length ? `short of ${miss.map((f) => `${f.wanted - f.built} × ${f.label}`).join(', ')}` : `${totalFlats} flats for ${tgt.total} wanted`,
            });
          }
          const hardFails = checks.filter((c) => c.hard && !c.ok).length;

          // Scores.
          const res = areas.flats.filter((f) => f.typeId !== 'suite');
          const resTotal = totalFlats - suitesBuilt;
          const mix = tgt.byCount
            ? 100 * Math.max(0, 1 - res.reduce((a, f) => a + Math.abs(f.built - f.wanted), 0) / Math.max(1, tgt.total))
            : 100 * Math.max(0, 1 - 0.5 * res.reduce((a, f) => a + Math.abs(f.built / Math.max(1, resTotal) - (tgt.want.get(f.typeId) ?? 0)), 0));
          const fsi = 100 * Math.min(1, proposed / permM2);
          const profit = Math.max(0, Math.min(100, (money.margin / 0.3) * 100));
          const open = openReq > 0 ? Math.min(100, (parkM2 / openReq) * 100) : 100;
          let overall = tgt.byCount ? 0.45 * mix + 0.15 * fsi + 0.3 * profit + 0.1 * open : 0.2 * mix + 0.4 * fsi + 0.3 * profit + 0.1 * open;
          overall -= 2 * levels + hardFails * 40;

          watch?.tried(
            `${T} tower${T > 1 ? 's' : ''} · ${floorsLabel(F, stilt)} · ${k} a floor · ${STRATEGY_TEXT[strat].split(',')[0]}`,
            [
              ...towers.map((t) => ({ k: 'tower', ...t.box })),
              { k: 'park', ...toWorld(park) },
              ...(club ? [{ k: 'club', ...toWorld(club) }] : []),
              ...(shopLocal ? [{ k: 'shop', ...toWorld(shopLocal) }] : []),
            ],
            overall,
            overall - hardFails * 1000,
            checks.filter((c) => c.hard && !c.ok).map((c) => c.label.toLowerCase()),
          );

          const gateLocal = box(dropOff.x + dropOff.w / 2, 0, 0, 0);
          const gw = toWorld(gateLocal);
          let shops: ShopBlock | undefined;
          if (shopPlan && shopLocal && lotLocal) {
            const at = (b: Box) => toWorld(box(shopLocal!.x + b.x, shopLocal!.y + b.y, b.w, b.h));
            const sg = toWorld(box(lotLocal.x + lotLocal.w / 2, 0, 0, 0));
            shops = {
              box: toWorld(shopLocal),
              rotated: main === 'E' || main === 'W',
              length: shopPlan.length,
              depth: shopPlan.depth,
              floors: shopPlan.floors,
              shopDepth: shopPlan.shopDepth,
              corridor: shopPlan.corridor,
              core: shopPlan.core,
              ground: shopPlan.ground,
              upper: shopPlan.upper,
              groundWorld: shopPlan.ground.map((u) => at(u.box)),
              coreWorld: shopPlan.core && at(shopPlan.core),
              parking: { box: toWorld(lotLocal), spaces: lotSpaces },
              gate: { x: sg.x, y: sg.y },
              grossM2: shopGross,
              carpetSqft: shopPlan.carpetSqft,
              saleableSqft: shopPlan.carpetSqft * rules.superFactor,
              shops: shopPlan.shops,
              ecsRequired: ecsShops,
            };
          }
          out.push({
            key: `${T}-${F}-${k}-${orient}-${strat}`,
            hardFails,
            layout: {
              id: `${T}-${F}-${k}-${orient}-${strat}`,
              name: '',
              strategy: `${T} tower${T > 1 ? 's' : ''} of ${floorsLabel(F, stilt)}, ${k} flats a floor${suitesBuilt ? ` and duplex suites on top` : ''}, ${STRATEGY_TEXT[strat]}${shops ? `, ${shops.shops} shops at the road` : ''}`,
              land: { W, D },
              roads: input.land.roads,
              setback: s,
              buildable: toWorld(B),
              towers,
              fireRoad: ring.map(toWorld),
              park: [toWorld(park)],
              clubhouse: club && toWorld(club),
              pool: pool && toWorld(pool),
              play: play && toWorld(play),
              dropOff: toWorld(dropOff),
              surfaceParking: surfaceBox ? [{ box: toWorld(surfaceBox), spaces: surfaceSpaces }] : [],
              shops,
              basement: levels ? { box: toWorld(levels > 1 ? bsmt : box(bsmt.x, bsmt.y, bsmt.w, Math.max(12, (bsmt.h * short) / perLevel))), levels } : undefined,
              gate: { x: gw.x, y: gw.y, side: main },
              floors: F,
              height: r2(H),
              stilt,
              areas,
              money,
              checks,
              scores: { overall: Math.round(overall), mix: Math.round(mix), fsi: Math.round(fsi), profit: Math.round(profit), open: Math.round(open) },
            },
          });
          }
        }
      }
    }
  }

  // Long, shallow towers can be too long for a small site: shorter ones with deeper flats may still fit.
  if (!out.length && flatDepth < DEEP_FLAT) return solveProject(input, limit, watch, DEEP_FLAT);
  // A site too tight for balconies still gets a plan, and is told why they are missing.
  if (!out.length && input.balcony)
    return solveProject({ ...input, balcony: undefined }, limit, watch).map((l) => ({ ...l, checks: [...l.checks, { ok: false, label: 'Balconies', detail: `left out: towers with ${input.balcony!.depth} ft balconies do not fit this land` }] }));

  // Best first: compliant before non-compliant, then by score (on a tie, fewer notes and a closer flat mix); keep options that differ in towers × floors.
  const notes = (c: Candidate) => c.layout.checks.filter((k) => !k.ok).length;
  out.sort((a, b) => a.hardFails - b.hardFails || b.layout.scores.overall - a.layout.scores.overall || notes(a) - notes(b) || b.layout.scores.mix - a.layout.scores.mix);
  const picked: Candidate[] = [];
  const seen = new Set<string>();
  for (const c of out) {
    const shape = c.key.split('-').slice(0, 2).join('-');
    if (seen.has(shape)) continue;
    seen.add(shape);
    picked.push(c);
    if (picked.length >= limit) break;
  }
  return picked.map((c, i) => ({ ...c.layout, name: `Option ${String.fromCharCode(65 + i)}` }));
}

export const sqftOf = (m2: number) => m2 * SQFT_PER_M2;

/** Homes in a tower: flats on every floor, less the slots its suites take on the top two, plus the suites. */
export function towerHomes(t: Tower): number {
  const perFloor = Object.values(t.perFloor).reduce((a, b) => a + b, 0);
  const removed = Object.values(t.suites?.removed ?? {}).reduce((a, b) => a + b, 0);
  return perFloor * t.floors - 2 * removed + (t.suites?.count ?? 0);
}
