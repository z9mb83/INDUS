import { describe, expect, it } from 'vitest';
import { requirementsToConstraints, applyAdjustments } from './constraints';
import { solve } from './layout';
import { inside, overlaps, plotSize, sharedWall } from './geometry';
import { interior } from './furniture';
import { applyRuleGuards, explicitBedrooms, explicitPlot, parseHeuristic, refineHeuristic } from '../agents/heuristic';
import type { Layout, Requirements } from '../schema';
import { CATALOG, CATALOG_BY_ID } from '../catalog/items';

const base: Pick<Requirements, 'plot' | 'vastu'> = {
  plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 },
  vastu: 'off',
};

function checkGeometry(layout: Layout) {
  for (const floor of layout.floors) {
    for (const r of floor.rooms) expect(inside(r, layout.building)).toBe(true);
    for (let i = 0; i < floor.rooms.length; i++)
      for (let j = i + 1; j < floor.rooms.length; j++) expect(overlaps(floor.rooms[i], floor.rooms[j])).toBe(false);
    const covered = floor.rooms.reduce((s, r) => s + r.w * r.h, 0);
    expect(covered).toBeCloseTo(layout.building.w * layout.building.h, 0);
  }
  for (const o of layout.open) {
    expect(overlaps(o, layout.building)).toBe(false);
    expect(inside(o, { x: 0, y: 0, w: plotSize(layout.plot).W, h: plotSize(layout.plot).D })).toBe(true);
  }
}

describe('solver', () => {
  it('fills the building with non-overlapping rooms inside setbacks', () => {
    const req = parseHeuristic('40x60 north facing 3BHK with pooja room and a big lawn', base);
    const layouts = solve(requirementsToConstraints(req));
    expect(layouts).toHaveLength(3);
    layouts.forEach(checkGeometry);
  });

  it('places the kitchen in the south-east when asked', () => {
    const req = parseHeuristic('40x50 east facing 2BHK, kitchen in southeast', base);
    expect(req.rooms.find((r) => r.type === 'kitchen')?.direction).toBe('SE');
    const [best] = solve(requirementsToConstraints(req));
    const kitchen = best.floors[0].rooms.find((r) => r.type === 'kitchen')!;
    expect(['SE', 'E', 'S']).toContain(kitchen.actualDirection);
  });

  it('keeps attached baths next to their bedroom and kitchen away from toilets', () => {
    const req = parseHeuristic('50x60 south facing 3BHK attached bathrooms, 1 toilet', base);
    const c = requirementsToConstraints(req);
    const [best] = solve(c);
    const rooms = best.floors[0].rooms;
    for (const bath of c.rooms.filter((r) => r.parent)) {
      const a = rooms.find((r) => r.id === bath.id)!;
      const p = rooms.find((r) => r.id === bath.parent)!;
      expect(sharedWall(a, p)).not.toBeNull();
    }
    const kitchen = rooms.find((r) => r.type === 'kitchen')!;
    for (const t of rooms.filter((r) => r.type === 'toilet')) expect(sharedWall(kitchen, t)).toBeNull();
  });

  it('keeps the staircase in the same spot on every floor', () => {
    const req = parseHeuristic('30x50 west facing 4BHK duplex', base);
    const layouts = solve(requirementsToConstraints(req));
    for (const l of layouts) {
      checkGeometry(l);
      expect(l.floors).toHaveLength(2);
      const s0 = l.floors[0].rooms.find((r) => r.type === 'staircase')!;
      const s1 = l.floors[1].rooms.find((r) => r.type === 'staircase')!;
      expect([s1.x, s1.y, s1.w, s1.h]).toEqual([s0.x, s0.y, s0.w, s0.h]);
    }
  });

  it('handles every road side', () => {
    for (const roadSide of ['N', 'E', 'S', 'W'] as const) {
      const req = parseHeuristic('2BHK with 1 car parking separate from lawn', { ...base, plot: { ...base.plot, roadSide, width: 35, depth: 50 } });
      const [best] = solve(requirementsToConstraints(req));
      checkGeometry(best);
      expect(best.open.find((o) => o.kind === 'parking')).toBeDefined();
      expect(best.floors[0].doors.some((d) => d.main)).toBe(true);
    }
  });
});

describe('drafting details', () => {
  const req = parseHeuristic('40x60 north facing 3BHK attached bathrooms with study', base);
  const [best] = solve(requirementsToConstraints(req));
  const floor = best.floors[0];

  it('furnishes rooms inside their walls without overlaps', () => {
    for (const f of floor.furniture) {
      const room = floor.rooms.find((r) => r.id === f.roomId)!;
      expect(inside(f, interior(room, best.building))).toBe(true);
    }
    // Rugs lie under furniture and lamps/vases stand on it by design; everything else must not overlap.
    const layered = (f: (typeof floor.furniture)[number]) => f.kind === 'decor' && ['under', 'on'].includes(CATALOG_BY_ID.get(f.item!)!.spot);
    const solid = floor.furniture.filter((f) => !['sink_kitchen', 'hob'].includes(f.kind) && !layered(f));
    for (let i = 0; i < solid.length; i++)
      for (let j = i + 1; j < solid.length; j++) expect(overlaps(solid[i], solid[j]), `${solid[i].item ?? solid[i].kind} vs ${solid[j].item ?? solid[j].kind}`).toBe(false);
  });

  it('dresses rooms with catalog decor', () => {
    const decor = floor.furniture.filter((f) => f.kind === 'decor');
    expect(decor.length).toBeGreaterThanOrEqual(floor.rooms.length);
    for (const d of decor) expect(CATALOG_BY_ID.has(d.item!)).toBe(true);
    expect(CATALOG.length).toBeGreaterThanOrEqual(100);
  });

  it('gives every bedroom a bed and every bathroom a WC', () => {
    for (const r of floor.rooms) {
      const kinds = floor.furniture.filter((f) => f.roomId === r.id).map((f) => f.kind);
      if (r.type === 'bedroom' || r.type === 'master_bedroom') expect(kinds.some((k) => k.startsWith('bed_')), r.label).toBe(true);
      if (r.type === 'bathroom') expect(kinds, r.label).toContain('wc');
    }
  });

  it('drafts a main double door, swinging doors and windows on external walls', () => {
    const main = floor.doors.find((d) => d.main)!;
    expect(main.kind).toBe('double');
    expect(floor.doors.some((d) => d.kind === 'single')).toBe(true);
    for (const w of floor.windows) {
      const onEdge =
        Math.abs(w.x - best.building.x) < 0.05 ||
        Math.abs(w.x - (best.building.x + best.building.w)) < 0.05 ||
        Math.abs(w.y - best.building.y) < 0.05 ||
        Math.abs(w.y - (best.building.y + best.building.h)) < 0.05;
      expect(onEdge).toBe(true);
    }
    expect(best.site.some((f) => f.kind === 'car')).toBe(true);
  });
});

describe('refinement', () => {
  it('bigger lawn grows the lawn and smaller parking keeps the rest', () => {
    const c = requirementsToConstraints(parseHeuristic('40x60 north facing 3BHK, 2 car parking', base));
    const next = applyAdjustments(c, refineHeuristic('I want a bigger lawn and smaller parking'));
    expect(next.lawnArea).toBeGreaterThan(c.lawnArea);
    expect(next.parkingCars).toBe(1);
    expect(next.rooms.map((r) => r.id)).toEqual(c.rooms.map((r) => r.id));
  });

  it('moves and resizes named rooms', () => {
    const c = requirementsToConstraints(parseHeuristic('40x60 north facing 3BHK', base));
    const next = applyAdjustments(c, refineHeuristic('make the living room more spacious, move kitchen to north west'));
    const lr0 = c.rooms.find((r) => r.type === 'living')!;
    const lr1 = next.rooms.find((r) => r.type === 'living')!;
    expect(lr1.weight).toBeGreaterThan(lr0.weight);
    expect(next.rooms.find((r) => r.type === 'kitchen')!.direction).toBe('NW');
  });
});

describe('prompt facts and livability', () => {
  it('reads "40x60" as 40 ft frontage by 60 ft depth', () => {
    expect(explicitPlot('40x60 north-facing 3BHK')).toEqual({ width: 40, depth: 60, roadSide: 'N' });
    expect(explicitPlot('30 by 50 ft, G+1')).toMatchObject({ width: 30, depth: 50, floors: 2 });
  });

  it.each([
    ['road on the south', 'S'],
    ['35x70 facing west', 'W'],
    ['the plot faces north', 'N'],
    ['east side road', 'E'],
    ['west-facing', 'W'],
  ])('reads the road side from "%s"', (text, side) => expect(explicitPlot(text).roadSide).toBe(side));

  it('reads bedroom counts in words and lets "NBHK" win over a correction', () => {
    expect(explicitBedrooms('need three bedrooms')).toBe(3);
    expect(explicitBedrooms('2 bedrooms downstairs... actually make it 3BHK total')).toBe(3);
    expect(explicitPlot('double storey house').floors).toBe(2);
  });

  it('corrects an LLM reading with the facts written in the prompt', () => {
    const prompt = '40x60 north-facing 3BHK with pooja room, no parking needed';
    const rules = parseHeuristic(prompt, base);
    const llm = { ...rules, plot: { width: 60, depth: 40, roadSide: 'E' as const, floors: 1 }, rooms: rules.rooms.filter((r) => r.type !== 'bedroom' && r.type !== 'pooja'), parkingCars: 2 };
    const fixed = applyRuleGuards(prompt, llm, rules);
    expect(fixed.plot).toMatchObject({ width: 40, depth: 60, roadSide: 'N' });
    expect(fixed.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom')).toHaveLength(3);
    expect(fixed.rooms.some((r) => r.type === 'pooja')).toBe(true);
    expect(fixed.parkingCars).toBe(0);
  });

  it.each([
    '40x60 north-facing 3BHK with pooja room and study, attached bathrooms, 1 car parking',
    '25x40 south facing 2BHK with study',
    '30x50 west facing 4BHK duplex with pooja and store, 2 cars',
  ])('every room has a door path and the dining room gets a table: %s', (prompt) => {
    const layouts = solve(requirementsToConstraints(parseHeuristic(prompt, base)));
    for (const l of layouts) {
      expect(l.issues.filter((i) => i.code === 'unreachable')).toEqual([]);
      const ground = l.floors[0];
      const dining = ground.rooms.find((r) => r.type === 'dining')!;
      expect(ground.furniture.some((f) => f.kind === 'dining_table' && f.roomId === dining.id)).toBe(true);
    }
  });
});
describe('room proportions', () => {
  it('does not pick a plan with a corridor-shaped bathroom or lounge', async () => {
    const { ROOM_DEFAULTS } = await import('./rules');
    for (const p of ['30x40 north 3BHK G+1 attached baths', '30x45 east 3BHK G+1 with pooja', '30x60 north 4BHK G+1 2 cars lawn']) {
      const [best] = solve(requirementsToConstraints(parseHeuristic(p, base)));
      for (const f of best.floors)
        for (const r of f.rooms) {
          if (r.type === 'hallway' || r.type === 'pooja') continue;
          const asp = Math.max(r.w, r.h) / Math.min(r.w, r.h);
          expect(asp, `${p}: ${r.label} ${r.w.toFixed(1)} x ${r.h.toFixed(1)}`).toBeLessThanOrEqual(ROOM_DEFAULTS[r.type].maxAspect + 0.5);
        }
    }
  });
});
