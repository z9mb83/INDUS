import { describe, expect, it } from 'vitest';
import { solveProject } from './massing';
import { makePlate } from './plate';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA, ecsFor, setbackFor } from './regs';
import type { Box, ProjectInput, ProjectLayout } from './types';

const base = (over: Partial<ProjectInput> = {}): ProjectInput => ({
  land: { width: 150, depth: 135, roads: [{ side: 'N', width: 18 }] },
  flats: DEFAULT_FLATS,
  amenities: DEFAULT_AMENITIES,
  parking: 'stilt+basement',
  rules: GENERIC_INDIA,
  money: DEFAULT_MONEY,
  ...over,
});

const inside = (a: Box, b: Box, eps = 0.05) => a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;
const gapBetween = (a: Box, b: Box) => {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.hypot(dx, dy);
};

/** The hard rules every compliant option must meet, checked from the geometry, not from the solver's own checks. */
function assertCompliant(l: ProjectLayout, input: ProjectInput) {
  const land: Box = { x: 0, y: 0, w: l.land.W, h: l.land.D };
  const r = input.rules;
  const s = setbackFor(l.height, r);
  for (const t of l.towers) {
    expect(inside(t.box, land)).toBe(true);
    expect(inside(t.box, l.buildable)).toBe(true);
    // Setback from every boundary.
    expect(Math.min(t.box.x, t.box.y, l.land.W - t.box.x - t.box.w, l.land.D - t.box.y - t.box.h)).toBeGreaterThanOrEqual(s - 0.05);
    // Footprint matches the plate.
    expect(Math.abs(t.box.w * t.box.h - t.plate.length * t.plate.depth)).toBeLessThan(1);
  }
  for (let i = 0; i < l.towers.length; i++)
    for (let j = i + 1; j < l.towers.length; j++) expect(gapBetween(l.towers[i].box, l.towers[j].box)).toBeGreaterThanOrEqual(Math.max(r.minTowerGap, s) - 0.05);
  // Towers stay off the park, clubhouse and entry.
  for (const t of l.towers) for (const o of [...l.park, l.clubhouse, l.dropOff].filter(Boolean) as Box[]) expect(gapBetween(t.box, o)).toBeGreaterThan(0);
  const a = l.areas;
  expect(a.proposedFsiM2).toBeLessThanOrEqual(a.permissibleFsiM2 + 0.5);
  expect(a.coveragePct).toBeLessThanOrEqual(r.maxCoverage + 1e-6);
  expect(l.height).toBeLessThanOrEqual(r.maxHeight);
  expect(a.ecsProvided).toBeGreaterThanOrEqual(a.ecsRequired);
  expect(a.openSpaceM2 + 0.5).toBeGreaterThanOrEqual(a.openSpaceRequiredM2);
  expect(a.basementLevels).toBeLessThanOrEqual(r.maxBasements);
  // Flats add up.
  const perTower = l.towers.reduce((n, t) => n + Object.values(t.perFloor).reduce((x, y) => x + y, 0) * t.floors, 0);
  expect(a.totalFlats).toBe(perTower);
  expect(a.flats.reduce((n, f) => n + f.built, 0)).toBe(a.totalFlats);
  // Money adds up.
  const m = l.money;
  expect(Math.abs(m.totalCost - (m.land + m.construction + m.premiumFsi + m.approvals + m.soft))).toBeLessThan(1);
  expect(Math.abs(m.profit - (m.revenue - m.totalCost))).toBeLessThan(1);
  if (a.saleableSqft > 0) expect(Math.abs(a.saleableSqft * m.breakEvenRate + m.parkingRevenue - m.totalCost)).toBeLessThan(10);
}

describe('rules', () => {
  it('setbacks grow with height (NBC table)', () => {
    expect(setbackFor(9, GENERIC_INDIA)).toBe(3);
    expect(setbackFor(15, GENERIC_INDIA)).toBe(5);
    expect(setbackFor(31, GENERIC_INDIA)).toBe(11);
    expect(setbackFor(120, GENERIC_INDIA)).toBe(16);
  });
  it('parking per flat by carpet area', () => {
    expect(ecsFor(500, GENERIC_INDIA)).toBe(0.5);
    expect(ecsFor(1050, GENERIC_INDIA)).toBe(1);
    expect(ecsFor(2500, GENERIC_INDIA)).toBe(2);
  });
});

describe('typical floor plate', () => {
  it('holds every flat, the core and the corridor without overlaps', () => {
    const flats = [
      ...Array(4).fill({ typeId: '2bhk', label: '2BHK', carpet: 1050 }),
      ...Array(2).fill({ typeId: '3bhk', label: '3BHK', carpet: 1450 }),
    ];
    const p = makePlate(flats, 20, 60, GENERIC_INDIA);
    expect(p.flats).toHaveLength(6);
    expect(p.core.stairs).toBe(2);
    expect(p.core.lifts).toBeGreaterThanOrEqual(3);
    const all = [...p.flats.map((f) => f.box), p.core.box, p.corridor, ...p.services];
    const frame = { x: 0, y: 0, w: p.length, h: p.depth };
    for (const b of all) expect(inside(b, frame)).toBe(true);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      const ov = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.05 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.05;
      expect(ov).toBe(false);
    }
    // Rows fill the plate: flats + core + corridor + services = gross area.
    const sum = all.reduce((s, b) => s + b.w * b.h, 0);
    expect(Math.abs(sum - p.area)).toBeLessThan(1);
    expect(p.efficiency).toBeGreaterThan(0.55);
    expect(p.efficiency).toBeLessThan(0.85);
  });
});

describe('project solver', () => {
  it('5-acre default project: three compliant options that use most of the FSI', () => {
    const input = base();
    const res = solveProject(input);
    expect(res).toHaveLength(3);
    expect(res.map((r) => r.name)).toEqual(['Option A', 'Option B', 'Option C']);
    for (const l of res) assertCompliant(l, input);
    expect(res[0].scores.fsi).toBeGreaterThan(85);
    expect(res[0].money.profit).toBeGreaterThan(0);
  });

  it('asked-for flats beyond the FSI: best option stays legal and reports the shortfall', () => {
    const input = base({
      flats: [
        { id: '2bhk', label: '2BHK', bhk: 2, carpet: 1050, count: 240 },
        { id: '3bhk', label: '3BHK', bhk: 3, carpet: 1450, count: 160 },
      ],
    });
    const [best] = solveProject(input);
    assertCompliant(best, input);
    const mix = best.checks.find((c) => c.label === 'Flat mix')!;
    expect(mix.ok).toBe(false);
    expect(mix.detail).toMatch(/short of/);
  });

  it('a count the land can hold is met exactly or with a small surplus', () => {
    const input = base({
      flats: [
        { id: '2bhk', label: '2BHK', bhk: 2, carpet: 1050, count: 120 },
        { id: '3bhk', label: '3BHK', bhk: 3, carpet: 1450, count: 80 },
      ],
    });
    const [best] = solveProject(input);
    assertCompliant(best, input);
    for (const f of best.areas.flats) expect(f.built).toBeGreaterThanOrEqual(f.wanted);
    expect(best.areas.totalFlats).toBeLessThanOrEqual(200 * 1.1);
  });

  it('fixed floors and towers are respected', () => {
    const input = base({ floors: 15, towers: 3 });
    const res = solveProject(input);
    expect(res.length).toBeGreaterThan(0);
    for (const l of res) {
      expect(l.floors).toBe(15);
      expect(l.towers).toHaveLength(3);
    }
  });

  it('every road side gives the same project turned to face the road', () => {
    const north = solveProject(base())[0];
    for (const side of ['E', 'S', 'W'] as const) {
      const l = solveProject(base({ land: { width: 150, depth: 135, roads: [{ side, width: 18 }] } }))[0];
      assertCompliant(l, base({ land: { width: 150, depth: 135, roads: [{ side, width: 18 }] } }));
      expect(l.areas.totalFlats).toBe(north.areas.totalFlats);
      if (side === 'E' || side === 'W') expect(l.land).toEqual({ W: 135, D: 150 });
      // The gate is on the road edge.
      const g = l.gate;
      if (side === 'E') expect(g.x).toBeCloseTo(135, 0);
      if (side === 'S') expect(g.y).toBeCloseTo(135, 0);
      if (side === 'W') expect(g.x).toBeCloseTo(0, 0);
    }
  });

  it('is deterministic', () => {
    expect(JSON.stringify(solveProject(base()))).toBe(JSON.stringify(solveProject(base())));
  });

  it('random projects: every option marked compliant really is', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let compliant = 0;
    for (let i = 0; i < 80; i++) {
      const side = (['N', 'E', 'S', 'W'] as const)[Math.floor(rnd() * 4)];
      const nTypes = 1 + Math.floor(rnd() * 3);
      const flats = Array.from({ length: nTypes }, (_, j) => ({
        id: `t${j}`,
        label: `${j + 1}BHK`,
        bhk: j + 1,
        carpet: 550 + Math.round(rnd() * 1800),
        ...(rnd() < 0.5 ? { share: 10 + Math.round(rnd() * 60) } : { count: 20 + Math.round(rnd() * 200) }),
      }));
      const input = base({
        land: { width: 50 + Math.round(rnd() * 250), depth: 50 + Math.round(rnd() * 250), roads: [{ side, width: 12 + Math.round(rnd() * 18) }] },
        flats,
        parking: (['basement', 'stilt', 'stilt+basement', 'surface'] as const)[Math.floor(rnd() * 4)],
        amenities: { clubhouse: rnd() < 0.7, pool: rnd() < 0.5, park: true, play: rnd() < 0.5, jogging: false },
        rules: { ...GENERIC_INDIA, baseFsi: 1 + Math.round(rnd() * 20) / 10, maxCoverage: 0.3 + rnd() * 0.2, maxHeight: 30 + Math.round(rnd() * 70) },
      });
      for (const l of solveProject(input)) {
        if (l.checks.some((c) => c.hard && !c.ok)) continue;
        compliant++;
        assertCompliant(l, input);
      }
    }
    expect(compliant).toBeGreaterThan(60);
  }, 60_000);
});

describe('change requests', () => {
  it('reads common builder changes without a model', async () => {
    const { heuristicAdjust } = await import('./adjust');
    expect(heuristicAdjust('add one more tower').addTowers).toBe(1);
    expect(heuristicAdjust('make it G+15').floors).toBe(16);
    expect(heuristicAdjust('park in the middle please').layout).toBe('middle');
    expect(heuristicAdjust('bigger park').openSpaceFactor).toBeGreaterThan(1);
    expect(heuristicAdjust('more 3BHK and fewer 2bhk').flats).toEqual([
      { bhk: 3, factor: 1.4 },
      { bhk: 2, factor: 0.6 },
    ]);
    expect(heuristicAdjust('raise sale rate to 9,000').money?.saleRate).toBe(9000);
    expect(heuristicAdjust('no pool').amenities?.pool).toBe(false);
    expect(heuristicAdjust('add a pool').amenities?.pool).toBe(true);
    expect(heuristicAdjust('3bhk of 1600 sq ft').flats).toEqual([{ bhk: 3, carpet: 1600 }]);
  });

  it('applied changes show up in the solved project', async () => {
    const { applyAdjust, heuristicAdjust } = await import('./adjust');
    const before = solveProject(base())[0];
    const more = applyAdjust(base(), heuristicAdjust('add one more tower'), before.towers.length);
    const after = solveProject(more)[0];
    expect(after.towers.length).toBe(before.towers.length + 1);
    const mid = solveProject(applyAdjust(base(), heuristicAdjust('central park')))[0];
    expect(mid.strategy).toMatch(/central park/);
    const rich = solveProject(applyAdjust(base(), heuristicAdjust('sale rate 9000')))[0];
    expect(rich.money.revenue).toBeGreaterThan(before.money.revenue);
  });
});
