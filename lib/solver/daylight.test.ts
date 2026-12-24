import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import { solveProject } from '../project/massing';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA } from '../project/regs';
import type { ProjectInput } from '../project/types';
import { planUnits, unitKeyFor } from '../project/units';
import type { Layout, Window } from '../schema';
import { requirementsToConstraints } from './constraints';
import { NEEDS_DAYLIGHT, litSides } from './daylight';
import { plotSize } from './geometry';
import { solve } from './layout';
import { computeSite } from './site';

const plan = (prompt: string, n = 90) => {
  const c = requirementsToConstraints(parseHeuristic(prompt, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' }));
  return { c, best: solve(c, 1, n)[0] };
};
const sideOf = (l: Layout, w: Window) => {
  const b = l.building;
  if (w.orientation === 'h') return Math.abs(w.y - b.y) < 0.1 ? 'N' : 'S';
  return Math.abs(w.x - b.x) < 0.1 ? 'W' : 'E';
};

describe('windows only where there is light', () => {
  it.each(['30x40 north facing 2BHK', '30x40 east facing 3BHK G+1', '20x40 south facing 2BHK G+1', '30x40 west facing 2BHK'])('%s: none on the plot line', (p) => {
    const { best } = plan(p);
    const { W, D } = plotSize(best.plot);
    const ws = best.floors.flatMap((f) => f.windows);
    expect(ws.length).toBeGreaterThan(3);
    for (const w of ws) expect(w.orientation === 'v' ? Math.min(w.x, W - w.x) : Math.min(w.y, D - w.y)).toBeGreaterThanOrEqual(2.9);
  });

  it('counts the road side and any side with 3 ft of open ground', () => {
    const small = plan('30x40 north facing 2BHK', 1).c;
    expect(litSides(small, computeSite(small).building)).toEqual(['N', 'S']);
    const big = plan('40x60 north facing 3BHK', 1).c;
    expect(litSides(big, computeSite(big).building)).toEqual(['N', 'E', 'S', 'W']);
  });

  it('gives every bedroom and living room a window, or says which one lacks it', () => {
    for (const p of ['30x40 north facing 2BHK', '30x50 east facing 3BHK G+1', '40x60 north facing 4BHK G+1', '25x45 north facing 4BHK']) {
      const { best } = plan(p);
      const lit = new Set(best.floors.flatMap((f) => f.windows.map((w) => `${f.level}:${w.roomId}`)));
      const told = new Set(best.issues.filter((i) => i.code === 'no-window').flatMap((i) => i.rooms ?? []));
      for (const f of best.floors) for (const r of f.rooms) if (NEEDS_DAYLIGHT.has(r.type) && !lit.has(`${f.level}:${r.id}`)) expect(told.has(r.id), `${p}: ${r.label}`).toBe(true);
      if (!p.startsWith('25')) expect(told.size, p).toBe(0);
    }
  });
});

describe('space use of houses', () => {
  it('still goes by ground coverage and open space', () => {
    const { c, best } = plan('30x40 north facing 2BHK');
    const cover = (best.building.w * best.building.h) / (c.plot.width * c.plot.depth);
    const open = best.open.reduce((s, o) => s + o.area, 0);
    expect(best.scores.spaceUse).toBeCloseTo(Math.max(0, Math.min(100, 100 - Math.max(0, Math.abs(cover - 0.62) - 0.08) * 250 - (open > 0 ? 0 : 10))), -0.5);
  });
});

describe('kitchens that work', () => {
  it.each(['30x40 north facing 2BHK', '30x50 west facing 3BHK G+1', '40x60 north facing 4BHK G+1', '50x80 south facing 3BHK', '20x40 east facing 2BHK G+1'])('%s: sink and cooker, clear of each other', (p) => {
    const { best } = plan(p);
    for (const f of best.floors)
      for (const k of f.rooms.filter((r) => r.type === 'kitchen')) {
        const it = f.furniture.filter((x) => x.roomId === k.id);
        const sink = it.find((x) => x.kind === 'sink_kitchen');
        const hob = it.find((x) => x.kind === 'hob');
        expect(sink && hob).toBeTruthy();
        const apart = Math.hypot(Math.max(0, sink!.x - hob!.x - hob!.w, hob!.x - sink!.x - sink!.w), Math.max(0, sink!.y - hob!.y - hob!.h, hob!.y - sink!.y - sink!.h));
        expect(apart).toBeGreaterThan(0.5);
        // Both stand on a counter.
        for (const u of [sink!, hob!]) expect(it.some((c) => c.kind === 'counter' && u.x >= c.x - 0.02 && u.y >= c.y - 0.02 && u.x + u.w <= c.x + c.w + 0.02 && u.y + u.h <= c.y + c.h + 0.02)).toBe(true);
      }
  });
});

describe('flats in a tower', () => {
  const input = (w: number, d: number): ProjectInput => ({ land: { width: w, depth: d, roads: [{ side: 'N', width: 18 }] }, flats: DEFAULT_FLATS, amenities: DEFAULT_AMENITIES, parking: 'basement', rules: GENERIC_INDIA, money: DEFAULT_MONEY });

  it('puts windows on outside walls only, never the corridor or the flat next door', () => {
    const i = input(100, 100);
    const [l] = solveProject(i, 1);
    const units = new Map(planUnits(l, i).map((u) => [u.key, u]));
    for (const t of l.towers)
      for (const f of t.plate.flats) {
        const u = units.get(unitKeyFor(f))!;
        const ends = [f.box.x < 0.05 && 'W', f.box.x + f.box.w > t.plate.length - 0.05 && 'E'].filter(Boolean);
        const outside = [f.box.y === 0 ? 'N' : 'S', ...ends];
        expect(u.open).toEqual(outside);
        for (const w of u.plan.floors[0].windows) expect(outside).toContain(sideOf(u.plan, w));
        for (const r of u.plan.floors[0].rooms) if (NEEDS_DAYLIGHT.has(r.type)) expect(u.plan.floors[0].windows.some((w) => w.roomId === r.id), `${u.key} ${r.label}`).toBe(true);
      }
  });

  it('still finds a plan on a tight one-acre site', () => {
    expect(solveProject(input(60, 70), 1)).toHaveLength(1);
  });
});
