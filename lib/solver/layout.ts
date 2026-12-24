import type { Watch } from '../search';
import type { Constraints, FloorPlan, Furniture, Issue, Layout, PlacedRoom, Rect, RoomSpec, Side } from '../schema';
import { homeBalconies } from './balcony';
import { computeWindows, furnishFloor, furnishSite } from './furniture';
import { ROOM_DEFAULTS, dirVector } from './rules';
import { area, center, directionOf, mulberry32, plotSize, round, subtract } from './geometry';
import { slice, sliceMulti, strips, type SliceItem, type Strategy } from './slicing';
import { computeSite } from './site';
import { computeDoors, evaluate } from './score';
import { arrangeDaylight, litSides } from './daylight';

const KEY_NAME: Partial<Record<PlacedRoom['type'], string>> = {
  master_bedroom: 'bed',
  bedroom: 'bed',
  living: 'sofa',
  dining: 'dining table',
  kitchen: 'cooker, sink and counter',
  bathroom: 'WC',
  toilet: 'WC',
};

const STRATEGIES: { key: Strategy; name: string }[] = [
  { key: 'best', name: 'Balanced split' },
  { key: 'long', name: 'Long-axis bands' },
  { key: 'cross', name: 'Cross split' },
];

function toItems(
  rooms: RoomSpec[],
  required: [string, string][],
  rng: () => number,
  jitter: number,
  roadSide?: Side,
  entryPull = 0,
): SliceItem[] {
  const pos = new Map<string, [number, number]>();
  for (const r of rooms) {
    let [dx, dy] = r.direction ? dirVector(r.direction) : [0, 0];
    // The ground-floor living room also wants the road side, where the main door is.
    if (roadSide && r.type === 'living' && entryPull > 0) {
      const [rx, ry] = dirVector(roadSide);
      dx = dx * (1 - entryPull) + rx * entryPull;
      dy = dy * (1 - entryPull) + ry * entryPull;
    }
    const j = r.direction ? jitter : Math.max(jitter, 0.6);
    pos.set(r.id, [dx * 0.8 + (rng() - 0.5) * 2 * j, dy * 0.8 + (rng() - 0.5) * 2 * j]);
  }
  // Attraction: required pairs drift toward each other; attached rooms stick to parent.
  for (const [a, b] of required) {
    const pa = pos.get(a);
    const pb = pos.get(b);
    if (!pa || !pb) continue;
    const child = rooms.find((r) => r.id === b && r.parent === a);
    if (child) {
      pos.set(b, [pa[0] + (rng() - 0.5) * 0.1, pa[1] + (rng() - 0.5) * 0.1]);
      continue;
    }
    const k = 0.3;
    pos.set(a, [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k]);
    pos.set(b, [pb[0] + (pa[0] - pb[0]) * k, pb[1] + (pa[1] - pb[1]) * k]);
  }
  return rooms.map((r) => {
    const [px, py] = pos.get(r.id)!;
    const d = ROOM_DEFAULTS[r.type];
    return { id: r.id, area: r.weight, px, py, minSide: r.minSide, maxAspect: d.maxAspect };
  });
}

/**
 * Upper floor: put the circulation room (lounge or passage) where the stair opens. The region on the
 * stair's open side is split into the circulation rect and the rest; `axis` is how the rest is cut into
 * strips so every room in it touches the circulation. Null when no region suits.
 */
function arrangeAroundStair(
  regions: Rect[],
  S: Rect,
  circ: RoomSpec,
  shape: 'band' | 'spine',
  specs: RoomSpec[],
): { circ: Rect; regions: Rect[]; restIndex: number; axis: 'x' | 'y' } | null {
  const e = 0.05;
  const span = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
  // Which side of the stair each region lies on, if it shares at least 3 ft of the stair's edge.
  const sideOf = (r: Rect): 'N' | 'S' | 'W' | 'E' | null => {
    if (Math.abs(r.y + r.h - S.y) < e && span(r.x, r.x + r.w, S.x, S.x + S.w) >= 3) return 'N';
    if (Math.abs(S.y + S.h - r.y) < e && span(r.x, r.x + r.w, S.x, S.x + S.w) >= 3) return 'S';
    if (Math.abs(r.x + r.w - S.x) < e && span(r.y, r.y + r.h, S.y, S.y + S.h) >= 3) return 'W';
    if (Math.abs(S.x + S.w - r.x) < e && span(r.y, r.y + r.h, S.y, S.y + S.h) >= 3) return 'E';
    return null;
  };
  const pick = regions.map((r, k) => ({ r, k, side: sideOf(r) })).filter((x) => x.side).sort((a, b) => area(b.r) - area(a.r))[0];
  if (!pick) return null;
  const { r, k } = pick;
  const side = pick.side!;
  const horizontal = side === 'N' || side === 'S'; // the stair edge runs east-west
  const depth = horizontal ? r.h : r.w; // away from the stair
  const width = horizontal ? r.w : r.h;
  const free = regions.reduce((s, x) => s + area(x), 0);
  const total = specs.reduce((s, x) => s + x.weight, 0) || 1;
  const minD = Math.max(circ.type === 'hallway' ? 3.5 : 7, circ.minSide);
  const others = regions.filter((_, i) => i !== k);
  if (shape === 'band') {
    // The circulation across the region, next to the stair; the rest beyond it, cut side by side.
    const d = circ.type === 'hallway' ? minD : Math.max(minD, ((circ.weight / total) * free) / width);
    if (depth - d < 6) return null;
    const near = side === 'N' || side === 'W'; // the stair is at the region's far (south/east) edge
    const band: Rect = horizontal ? { x: r.x, y: near ? r.y + r.h - d : r.y, w: r.w, h: d } : { x: near ? r.x + r.w - d : r.x, y: r.y, w: d, h: r.h };
    const rest: Rect = horizontal ? { x: r.x, y: near ? r.y : r.y + d, w: r.w, h: r.h - d } : { x: near ? r.x : r.x + d, y: r.y, w: r.w - d, h: r.h };
    return { circ: band, regions: [rest, ...others], restIndex: 0, axis: horizontal ? 'x' : 'y' };
  }
  // Spine: a passage from the stair to the far wall, along the region's edge that lines up with the stair.
  if (width - minD < 7) return null;
  const lo = horizontal ? Math.abs(S.x - r.x) < e : Math.abs(S.y - r.y) < e; // stair flush with the west/north end
  const hi = horizontal ? Math.abs(S.x + S.w - (r.x + r.w)) < e : Math.abs(S.y + S.h - (r.y + r.h)) < e;
  if (!lo && !hi) return null;
  const spine: Rect = horizontal ? { x: lo ? r.x : r.x + r.w - minD, y: r.y, w: minD, h: r.h } : { x: r.x, y: lo ? r.y : r.y + r.h - minD, w: r.w, h: minD };
  const rest: Rect = horizontal ? { x: lo ? r.x + minD : r.x, y: r.y, w: r.w - minD, h: r.h } : { x: r.x, y: lo ? r.y + minD : r.y, w: r.w, h: r.h - minD };
  return { circ: spine, regions: [rest, ...others], restIndex: 0, axis: horizontal ? 'y' : 'x' };
}

function place(spec: RoomSpec, r: Rect, building: Rect, idSuffix = ''): PlacedRoom {
  const [cx, cy] = center(r);
  // Round edges (not sizes) so neighbouring rooms stay exactly flush.
  const x0 = round(r.x);
  const y0 = round(r.y);
  const w = round(round(r.x + r.w) - x0);
  const h = round(round(r.y + r.h) - y0);
  return {
    id: spec.id + idSuffix,
    type: spec.type,
    label: spec.label,
    x: x0,
    y: y0,
    w,
    h,
    area: round(w * h, 1),
    direction: spec.direction,
    actualDirection: directionOf(cx, cy, building),
  };
}

/** Room positions worked out beforehand, to be scored next to the ones the search comes up with. */
export interface Arrangement {
  name: string;
  constraints: Constraints; // with exactly the rooms that are placed
  rects: Map<string, Rect>; // by room id; the staircase keeps its place on every floor
}

interface Candidate {
  layout: Layout;
  rank: number;
  short: number; // balconies asked for that this one cannot have
  signature: string;
}

function buildCandidate(c: Constraints, seed: number, strategy: Strategy, given?: Arrangement): Candidate {
  const site = computeSite(c);
  const building = site.building;
  const lit = litSides(c, building);
  const rng = mulberry32(seed * 7919 + 17);
  const jitter = seed < STRATEGIES.length ? 0 : 0.25 + rng() * 0.35;
  const floorsCount = c.plot.floors ?? 1;
  const floors: FloorPlan[] = [];
  const extraIssues: Issue[] = [...site.issues];
  let stairRect: Rect | null = null;
  let stairSpec: RoomSpec | undefined;
  let unreachableCount = 0;
  let unfurnished = 0;
  let sealed = 0; // rooms with no way in: worse than any other fault
  const parents = new Map(c.rooms.map((r) => [r.id, r.parent]));

  for (let level = 0; level < floorsCount; level++) {
    const specs = c.rooms.filter((r) => r.floor === level);
    const rooms: PlacedRoom[] = [];
    // Capacity: the minimum room sizes plus ~12% for walls must fit in the footprint.
    const needed = specs.reduce((s, r) => s + r.minArea, 0) * 1.12;
    const available = area(building);
    if (needed > available)
      extraIssues.push({
        severity: 'error',
        code: 'over-capacity',
        message: `${floorsCount > 1 ? (level === 0 ? 'Ground floor: ' : `Floor ${level}: `) : ''}these rooms need at least ${Math.round(needed)} sq ft but the buildable footprint is ${Math.round(available)} sq ft, so some rooms come out undersized. Add a floor or ask for fewer rooms.`,
      });
    if (given) {
      for (const s of specs) {
        const r = given.rects.get(s.id);
        if (r) rooms.push(place(s, r, building));
      }
      stairSpec ??= specs.find((s) => s.type === 'staircase');
      if (level > 0 && stairSpec) rooms.push(place(stairSpec, given.rects.get(stairSpec.id)!, building, `@${level}`));
    } else if (level === 0 || !stairRect) {
      // Half the candidates pull the living room toward the road (entrance), half trust Vastu alone.
      const entryPull = seed % 2 === 0 ? 0.6 : 0.25;
      const items = toItems(specs, c.required, rng, jitter, c.plot.roadSide, entryPull);
      // With light on every side, one candidate in three lines the main rooms up along the outside walls;
      // with fewer lit walls, two in three do, as chance alone would leave bedrooms in the dark.
      const forLight = lit.length === 4 ? seed % 3 === 1 : seed % 3 !== 0;
      const placed = (forLight && arrangeDaylight(building, specs, items, lit, c.plot.roadSide, rng, STRATEGIES[Math.floor(seed / 3) % 3].key)) || slice(building, items, strategy);
      for (const s of specs) {
        const r = placed.get(s.id);
        if (r) rooms.push(place(s, r, building));
      }
      stairSpec = specs.find((s) => s.type === 'staircase');
      if (stairSpec) stairRect = placed.get(stairSpec.id) ?? null;
    } else {
      // Upper floor: staircase stays where it is, rooms fill the rest.
      // Strips under 3 ft beside the stair cannot hold a room: they become service ducts, as on real drawings.
      const pieces = subtract(building, stairRect, 0.05);
      const regions = pieces.filter((r) => Math.min(r.w, r.h) >= 3);
      pieces
        .filter((r) => Math.min(r.w, r.h) < 3)
        .forEach((r, i) => rooms.push(place({ id: `duct-${level}-${i}`, type: 'hallway', label: 'Duct', weight: area(r), minArea: 0, minSide: 0, floor: level }, r, building)));
      if (specs.length === 0) {
        // Nothing left to put up here: the floor is an open terrace around the stair cabin.
        if (stairSpec) rooms.push(place(stairSpec, stairRect, building, `@${level}`));
        regions.forEach((r, i) => {
          const spec: RoomSpec = { id: `terrace-${level}-${i}`, type: 'hallway', label: 'Open Terrace', weight: area(r), minArea: 0, minSide: 0, floor: level };
          rooms.push(place(spec, r, building));
        });
        const floor: FloorPlan = { level, rooms, doors: [], windows: [], furniture: [] };
        floor.doors = computeDoors(floor, building, c.plot.roadSide, parents).doors;
        floors.push(floor);
        continue;
      }
      // The stair has to open into the floor's circulation (lounge or passage). Two candidates in three
      // arrange that on purpose: the circulation as a band along the stair's open side, or (a passage)
      // as a spine from the stair to the far wall, with the rooms beyond cut into strips that each touch
      // it. The rest are sliced freely; the score, which counts rooms reached through a bedroom, decides.
      // Where walls with light are few, the passage may take that place, leaving the lounge free to reach one.
      const passage = specs.find((s) => s.type === 'hallway');
      const circ = (lit.length < 4 && seed % 2 ? passage : undefined) ?? specs.find((s) => s.type === 'living') ?? passage;
      const mode = circ ? seed % 3 : 0;
      const arranged = circ && mode ? arrangeAroundStair(regions, stairRect, circ, mode === 2 && circ.type === 'hallway' ? 'spine' : 'band', specs) : null;
      if (arranged) {
        regions.splice(0, regions.length, ...arranged.regions);
        rooms.push(place(circ!, arranged.circ, building));
      }
      const rest = arranged ? specs.filter((s) => s !== circ) : specs;
      const { placed, empty } = sliceMulti(regions, toItems(rest, c.required, rng, jitter), building, strategy, (i) => (arranged && i === arranged.restIndex ? (r, its) => strips(r, its, arranged.axis) : undefined));
      for (const s of rest) {
        const r = placed.get(s.id);
        if (r) rooms.push(place(s, r, building));
      }
      if (stairSpec) rooms.push(place(stairSpec, stairRect, building, `@${level}`));
      empty.forEach((r, i) => {
        const spec: RoomSpec = { id: `lobby-${level}-${i}`, type: 'hallway', label: 'Lobby', weight: area(r), minArea: 0, minSide: 0, floor: level };
        rooms.push(place(spec, r, building));
      });
    }
    const floor: FloorPlan = { level, rooms, doors: [], windows: [], furniture: [] };
    const { doors, issues, unreachable, through } = computeDoors(floor, building, c.plot.roadSide, parents, c.entrances ?? []);
    floor.doors = doors;
    floor.windows = computeWindows(floor, building, lit);
    // A flat without bedrooms is a studio: its one room needs a bed as well.
    const studio = !!c.openSides && !c.rooms.some((r) => r.type === 'bedroom' || r.type === 'master_bedroom');
    floor.furniture = furnishFloor(floor, building, studio);
    // Key furniture that must fit for the room to be usable.
    const KEY: Partial<Record<PlacedRoom['type'], Furniture['kind'][]>> = {
      master_bedroom: ['bed_king', 'bed_queen', 'bed_single'],
      bedroom: ['bed_king', 'bed_queen', 'bed_single'],
      living: ['sofa3', 'sofa2'],
      dining: ['dining_table'],
      kitchen: ['hob'],
      bathroom: ['wc'],
      toilet: ['wc'],
    };
    for (const r of rooms) {
      const need = studio && r.type === 'living' ? KEY.bedroom : KEY[r.type];
      if (!need || r.id.includes('@')) continue;
      if (!floor.furniture.some((f) => f.roomId === r.id && need.includes(f.kind))) {
        unfurnished++;
        extraIssues.push({ severity: 'warning', code: 'unfurnishable', message: `${r.label} is too tight for a ${KEY_NAME[r.type]} with clear walking space.`, rooms: [r.id] });
      }
    }
    extraIssues.push(...issues.map((i) => (floorsCount > 1 ? { ...i, message: `${level === 0 ? 'Ground' : `Floor ${level}`}: ${i.message}` } : i)));
    unreachableCount += unreachable.length + through.length;
    sealed += unreachable.length;
    floors.push(floor);
  }

  const openArea = site.open.reduce((s, o) => s + o.area, 0);
  const ev = evaluate(floors, c, { building, plotArea: c.plot.width * c.plot.depth, openArea }, extraIssues, unreachableCount);
  // Hung after scoring, so asking for a balcony does not change how the rooms themselves are judged.
  const hung = c.balcony ? homeBalconies(floors, building, c) : { floors, made: 0, short: 0, issues: [] as Issue[] };
  if (hung.made) {
    const full = computeSite({ ...c, balcony: undefined }).building;
    const lost = Math.max(full.w - building.w, full.h - building.h);
    if (lost > 0.2)
      hung.issues.push({ severity: 'info', code: 'balcony-room', message: `The house is ${Math.round(lost * 10) / 10} ft shorter on every floor, so the balcony stays behind the setback line.` });
  }
  const layout: Layout = {
    id: `L${seed}`,
    name: '',
    strategy: given?.name ?? STRATEGIES.find((s) => s.key === strategy)!.name,
    plot: c.plot,
    setbacks: c.setbacks,
    building: { x: round(building.x), y: round(building.y), w: round(building.w), h: round(building.h) },
    floors: hung.floors,
    open: site.open.map((o) => ({ ...o, x: round(o.x), y: round(o.y), w: round(o.w), h: round(o.h), area: round(o.area, 1) })),
    site: furnishSite(site.open, c.parkingCars, floors[0]?.doors.find((d) => d.main), building, plotSize(c.plot)),
    scores: ev.scores,
    issues: dedupeIssues([...ev.issues, ...hung.issues]),
    builtArea: round(area(building), 1),
  };
  const signature = floors
    .map((f) =>
      [...f.rooms]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((r) => `${r.id}:${Math.round(r.x / 4)},${Math.round(r.y / 4)}`)
        .join(';'),
    )
    .join('|');
  const errors = layout.issues.filter((i) => i.severity === 'error').length;
  const noEntry = layout.issues.some((i) => i.code === 'no-entry') ? 30 : 0;
  // Rooms thinner than their minimum width are unusable: penalise by how thin they are.
  let thin = 0;
  for (const f of floors)
    for (const r of f.rooms) {
      if (/^(lobby|terrace|duct)-/.test(r.id)) continue;
      const d = ROOM_DEFAULTS[r.type];
      const short = Math.min(r.w, r.h);
      // Planned arrangements may be cut to the exact minimum: allow the rounding the score allows.
      if (short < d.minSide - (given ? 0.05 : 0)) thin += 6 + ((d.minSide - short) / d.minSide) * 20;
      // Long, narrow rooms are hard to furnish.
      const asp = Math.max(r.w, r.h) / Math.max(short, 0.1);
      // A room well past its proportions (a corridor-shaped bathroom, a lounge that is a passage) costs a lot
      // more, so one of the other candidates wins.
      if (r.type !== 'hallway' && asp > d.maxAspect) thin += (asp - d.maxAspect) * 5 + (asp > d.maxAspect + 0.5 ? 8 + (asp - d.maxAspect - 0.5) * 10 : 0);
    }
  return { layout, rank: ev.scores.overall - ev.penalty - errors * 4 - noEntry - thin - unfurnished * 16 - sealed * 30 - hung.short * 40 + (c.balcony?.every ? 3 * hung.made : 0), short: hung.short, signature };
}

const ISSUE_WORDS: Record<string, string> = {
  'over-capacity': 'rooms too big for the plot',
  unreachable: 'a room has no door',
  'walk-through': 'a room is reached through a bedroom',
  'no-entry': 'no main entrance',
  'adjacency-missing': 'rooms that should touch do not',
  'min-area': 'a room is too small',
  'min-side': 'a room is too narrow',
  'plot-too-small': 'plot too small',
  'adjacency-forbidden': 'rooms that should be apart touch',
  'no-window': 'a room gets no daylight',
};

function dedupeIssues(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Generate many candidate layouts (3 slicing strategies x random jitter on the
 * desired positions), score them, and return the best distinct `count`.
 */
export function solve(c: Constraints, count = 3, candidates = 300, watch?: Watch, given: Arrangement[] = []): Layout[] {
  // A balcony off a named room, with no side given: at the front where that makes a good plan, else at the back,
  // rather than forcing a quiet bedroom onto the road.
  if (c.balcony?.rooms?.length && !c.balcony.sides?.length && (c.plot.floors ?? 1) > 1 && !given.length) {
    const at = (side: 'front' | 'rear') => search({ ...c, balcony: { ...c.balcony!, sides: [side] } }, count, candidates, watch, given);
    const [front, rear] = [at('front'), at('rear')];
    return worth(rear[0], c) > worth(front[0], c) + 3 ? rear : front;
  }
  return search(c, count, candidates, watch, given);
}

/** Overall score, less a lot for each balcony asked for and missing; "each bedroom" prefers the plan that gives more of them one. */
const worth = (l: Layout, c: Constraints) =>
  l.scores.overall - 40 * l.issues.filter((i) => i.code === 'balcony' && i.severity === 'warning').length + (c.balcony?.every ? 3 * l.floors.reduce((n, f) => n + (f.balconies?.length ?? 0), 0) : 0);

function search(c: Constraints, count: number, candidates: number, watch: Watch | undefined, given: Arrangement[]): Layout[] {
  const all: Candidate[] = [];
  for (let seed = 0; seed < given.length + candidates; seed++) {
    const g = given[seed];
    const strategy = STRATEGIES[(seed - (g ? 0 : given.length)) % STRATEGIES.length].key;
    const cand = g ? buildCandidate(g.constraints, seed, strategy, g) : buildCandidate(c, seed - given.length, strategy);
    all.push(cand);
    if (watch) {
      const l = cand.layout;
      const why = [...new Set(l.issues.filter((i) => i.severity === 'error' || i.code === 'unreachable' || i.code.startsWith('adjacency')).map((i) => ISSUE_WORDS[i.code] ?? i.code.replace(/-/g, ' ')))];
      watch.tried(
        `${cand.layout.strategy} #${seed + 1}`,
        l.floors[0].rooms.filter((r) => !/^(duct|lobby|terrace)-/.test(r.id)).map((r) => ({ k: `room:${r.type}`, x: r.x, y: r.y, w: r.w, h: r.h })),
        l.scores.overall,
        cand.rank,
        why,
      );
    }
  }
  all.sort((a, b) => b.rank - a.rank);
  const picked: Candidate[] = [];
  const seen = new Set<string>();
  for (const cand of all) {
    if (seen.has(cand.signature)) continue;
    seen.add(cand.signature);
    picked.push(cand);
    if (picked.length === count) break;
  }
  return picked
    .sort((a, b) => a.short - b.short || worth(b.layout, c) - worth(a.layout, c))
    .map((p, i) => ({ ...p.layout, id: `variant-${i + 1}`, name: `Variant ${String.fromCharCode(65 + i)}` }));
}
