import { describe, expect, it } from 'vitest';
import { watcher, type SearchEvent } from './search';
import { solveProject } from './project/massing';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA } from './project/regs';
import { solve } from './solver/layout';
import { requirementsToConstraints } from './solver/constraints';
import { parseHeuristic } from './agents/heuristic';

describe('live search feed', () => {
  it('reports the builder search as it really ran', () => {
    const ev: SearchEvent[] = [];
    const w = watcher((e) => ev.push(e), 1);
    const input = { land: { width: 150, depth: 135, roads: [{ side: 'N' as const, width: 18 }] }, flats: DEFAULT_FLATS, amenities: DEFAULT_AMENITIES, parking: 'stilt+basement' as const, rules: GENERIC_INDIA, money: DEFAULT_MONEY };
    const [top] = solveProject(input, 3, w);
    const t = w.done();
    const attempts = ev.flatMap((e) => (e.type === 'attempt' ? [e.a] : []));
    expect(t.tried).toBeGreaterThan(t.built);
    expect(t.built).toBeGreaterThan(attempts.length);
    expect(t.rejected.reduce((s, [, n]) => s + n, 0)).toBe(t.tried - t.passed);
    // The last leader shown is the option the solver picked.
    const lead = attempts.filter((a) => a.best).at(-1)!;
    expect(lead.ok).toBe(true);
    expect(lead.shapes.filter((s) => s.k === 'tower').length).toBe(top.towers.length);
    expect(lead.score).toBe(top.scores.overall);
    // Attempts arrive in search order.
    expect(attempts.map((a) => a.n)).toEqual([...attempts.map((a) => a.n)].sort((a, b) => a - b));
  });

  it('reports every family candidate', () => {
    const ev: SearchEvent[] = [];
    const w = watcher((e) => ev.push(e), 1);
    const c = requirementsToConstraints(parseHeuristic('30x50 east-facing 2BHK', { plot: { width: 30, depth: 50, roadSide: 'E', floors: 1 }, vastu: 'off' }));
    solve(c, 3, 60, w);
    const t = w.done();
    expect(t.tried).toBe(60);
    const lead = ev.flatMap((e) => (e.type === 'attempt' && e.a.best ? [e.a] : [])).at(-1)!;
    expect(lead.shapes.every((s) => s.k.startsWith('room:'))).toBe(true);
  });
});
