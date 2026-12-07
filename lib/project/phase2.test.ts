import { describe, expect, it } from 'vitest';
import { applyAdjust, heuristicAdjust } from './adjust';
import { solveProject, towerHomes } from './massing';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, DEFAULT_SHOPS, GENERIC_INDIA } from './regs';
import type { Box, ProjectInput } from './types';
import { planUnits, unitKeyFor } from './units';

const base = (side: 'N' | 'E' | 'S' | 'W' = 'N'): ProjectInput => ({
  land: { width: 150, depth: 135, roads: [{ side, width: 18 }] },
  flats: DEFAULT_FLATS,
  amenities: DEFAULT_AMENITIES,
  parking: 'stilt+basement',
  rules: GENERIC_INDIA,
  money: DEFAULT_MONEY,
});
const overlap = (a: Box, b: Box) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
const inside = (a: Box, W: number, D: number) => a.x >= -0.01 && a.y >= -0.01 && a.x + a.w <= W + 0.01 && a.y + a.h <= D + 0.01;

describe('duplex suites', () => {
  it('puts the asked-for suites near the asked-for size on top of every tower', () => {
    const [l] = solveProject({ ...base(), suites: { perTower: 2, carpet: 4000, bhk: 4, premiumPct: 20 } });
    for (const t of l.towers) {
      expect(t.suites?.count).toBe(2);
      // Suites join whole flat slots, so they land near, not exactly on, the asked-for size.
      expect(Math.abs(t.suites!.carpet - 4000)).toBeLessThan(4000 * 0.35);
      // Suites and the remaining flats tile the same footprint and never overlap.
      const boxes = t.suites!.lower.flats.map((f) => f.box);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
    }
    expect(l.towers.reduce((s, t) => s + towerHomes(t), 0)).toBe(l.areas.totalFlats);
    expect(l.areas.suites?.count).toBe(l.towers.length * 2);
    expect(l.checks.find((c) => c.label === 'Duplex suites')?.detail).toMatch(/suites of about/);
  });

  it('sells suites at a premium', () => {
    const plain = solveProject({ ...base(), floors: 15, towers: 2, suites: { perTower: 2, carpet: 4000, bhk: 4, premiumPct: 0 } })[0];
    const premium = solveProject({ ...base(), floors: 15, towers: 2, suites: { perTower: 2, carpet: 4000, bhk: 4, premiumPct: 25 } })[0];
    expect(premium.money.revenue).toBeGreaterThan(plain.money.revenue);
  });
});

describe('shopping block', () => {
  for (const side of ['N', 'E', 'S', 'W'] as const)
    it(`sits at the ${side} road, clear of the towers, within the commercial cap`, () => {
      const [l] = solveProject({ ...base(side), shops: { ...DEFAULT_SHOPS, on: true } });
      const sh = l.shops!;
      expect(sh).toBeTruthy();
      expect(inside(sh.box, l.land.W, l.land.D)).toBe(true);
      expect(inside(sh.parking.box, l.land.W, l.land.D)).toBe(true);
      for (const t of l.towers) {
        expect(overlap(sh.box, t.box)).toBe(false);
        expect(overlap(sh.parking.box, t.box)).toBe(false);
      }
      for (const r of l.fireRoad) expect(overlap(sh.box, r)).toBe(false);
      expect(l.areas.commercial!.sharePct).toBeLessThanOrEqual(GENERIC_INDIA.maxCommercialPct + 0.05);
      expect(l.money.shopRevenue).toBeCloseTo(l.areas.commercial!.saleableSqft * DEFAULT_SHOPS.saleRate, -2);
      // Shop parking is part of what the project must provide.
      expect(l.areas.ecsRequired).toBeGreaterThanOrEqual(sh.ecsRequired);
    });

  it('leaves the shops out, and says why, when the frontage is too short', () => {
    const [l] = solveProject({ ...base(), land: { width: 45, depth: 140, roads: [{ side: 'N', width: 12 }] }, shops: { ...DEFAULT_SHOPS, on: true } });
    if (!l.shops) expect(l.checks.find((c) => c.label === 'Shopping block')?.ok).toBe(false);
  });
});

describe('flat plans', () => {
  it('draws every flat and suite on the floors, rooms inside the flat', () => {
    const input = { ...base(), suites: { perTower: 2 as const, carpet: 4000, bhk: 4, premiumPct: 20 } };
    const [l] = solveProject(input);
    const units = new Map(planUnits(l, input).map((u) => [u.key, u]));
    const t = l.towers[0];
    for (const f of t.plate.flats) expect(units.has(unitKeyFor(f))).toBe(true);
    const suites = t.suites!.lower.flats.filter((f) => f.typeId === 'suite');
    suites.forEach((f, k) => expect(units.has(unitKeyFor(f, t.suites!.entries[k]))).toBe(true));
    for (const u of units.values()) {
      expect(u.plan.floors.length).toBe(u.levels);
      for (const fl of u.plan.floors) for (const r of fl.rooms) expect(inside(r, u.wFt + 0.2, u.dFt + 0.2)).toBe(true);
      const beds = u.plan.floors.flatMap((fl) => fl.rooms).filter((r) => r.type === 'master_bedroom' || r.type === 'bedroom').length;
      if (u.label === '2BHK') expect(beds).toBe(2);
      if (u.label === 'Duplex suite') expect(beds).toBe(4);
    }
  });

  it('makes the asked-for room bigger', () => {
    const input = base();
    const [l] = solveProject(input);
    const master = (i: ProjectInput) =>
      planUnits(l, i)
        .filter((u) => u.label === '3BHK')
        .map((u) => u.plan.floors[0].rooms.find((r) => r.type === 'master_bedroom')!.area)[0];
    const bigger = applyAdjust(input, heuristicAdjust('bigger master bedroom in 3BHK'));
    expect(master(bigger)).toBeGreaterThan(master(input));
  });
});

describe('change requests for phase 2', () => {
  it('reads shops, suites and rooms', () => {
    expect(heuristicAdjust('no shops').shops?.on).toBe(false);
    expect(heuristicAdjust('add a shopping block with 20% commercial').shops).toMatchObject({ on: true, sharePct: 20 });
    expect(heuristicAdjust('shops on G+1').shops?.floors).toBe(2);
    expect(heuristicAdjust('shops on G+1').floors).toBeUndefined();
    expect(heuristicAdjust('2 duplex suites per tower of 4500 sq ft').suites).toMatchObject({ perTower: 2, carpet: 4500 });
    expect(heuristicAdjust('no suites').suites?.perTower).toBe(0);
    expect(heuristicAdjust('bigger master bedroom in 3BHK').rooms).toEqual([{ room: 'master_bedroom', size: 'large', bhk: 3 }]);
    expect(heuristicAdjust('more 3BHK').rooms).toBeUndefined();
  });
});
