import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { checkBudget, parseBudget, sayBudget } from './budget';
import { DEFAULT_PRICES, estimate, readPrices } from './estimate';

const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];
const big = plan('30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies');
const flat = plan('30x40 2BHK, ground floor only, 1 car parking');

describe('the budget', () => {
  it('reads amounts the way people write them', () => {
    const cases: [string, number | null][] = [
      ['60', 60e5], ['60 lakh', 60e5], ['60L', 60e5], ['₹ 62.5 lakhs', 62.5e5], ['1.2 cr', 1.2e7], ['1 crore', 1e7],
      ['60,00,000', 60e5], ['Rs. 6000000', 60e5], ['150', 150e5], ['5000', null], ['', null], ['abc', null], ['0', null], ['-5', null], ['60 lakh 1 cr', null], ['99999999 cr', null],
    ];
    for (const [t, v] of cases) expect(parseBudget(t), t).toBe(v);
    for (const v of [60e5, 62.5e5, 1.2e7, 1.05e7]) expect(parseBudget(sayBudget(v))).toBe(v);
  });

  it('says whether the home fits', () => {
    const e = estimate(big);
    expect(checkBudget(big, DEFAULT_PRICES, Math.ceil(e.high))).toMatchObject({ state: 'fits', savings: [] });
    expect(checkBudget(big, DEFAULT_PRICES, e.total)).toMatchObject({ state: 'tight', left: 0 });
    expect(checkBudget(big, DEFAULT_PRICES, e.total - 1)).toMatchObject({ state: 'over', left: -1 });
  });

  it('offers savings that are real, largest first', () => {
    const p = { ...DEFAULT_PRICES, quality: 'premium' as const };
    const now = estimate(big, p).total;
    const v = checkBudget(big, p, now * 0.7);
    expect(v.savings.map((s) => s.id).sort()).toEqual(['balconies', 'basic', 'floor', 'outside', 'standard']);
    expect(v.savings.map((s) => s.saves)).toEqual(v.savings.map((s) => s.saves).sort((a, b) => b - a));
    expect(v.savings.find((s) => s.id === 'standard')!.saves).toBe(now - estimate(big, DEFAULT_PRICES).total);
    for (const s of v.savings) expect(s.enough, s.id).toBe(now - s.saves <= now * 0.7);
    // All together is below any one, and at the simplest finish.
    expect(v.lowest).toBeLessThan(now - Math.max(...v.savings.map((s) => s.saves)));
    expect(v.lowest).toBeLessThan(estimate(big, { ...p, quality: 'basic' }).total);
    // A floor less saves less than its share: the foundation, tanks and kitchen stay.
    expect(v.savings.find((s) => s.id === 'floor')!.saves).toBeLessThan(now / 3);
    expect(v.savings.find((s) => s.id === 'floor')!.note).toMatch(/Master Bedroom/);
  });

  it('counts GST when it is on, in the total and in the savings', () => {
    const p = { ...DEFAULT_PRICES, gst: true };
    const plain = estimate(big).total;
    expect(checkBudget(big, DEFAULT_PRICES, plain).state).toBe('tight');
    const v = checkBudget(big, p, plain);
    expect(v.state).toBe('over');
    const without = checkBudget(big, DEFAULT_PRICES, plain - 1).savings.find((s) => s.id === 'floor')!.saves;
    expect(v.savings.find((s) => s.id === 'floor')!.saves / without).toBeCloseTo(1.18, 3);
  });

  it('offers only what the home has', () => {
    const ids = checkBudget(flat, { ...DEFAULT_PRICES, quality: 'basic' }, 5e5).savings.map((s) => s.id);
    expect(ids).toEqual(['outside']);
  });

  it('is saved with the prices', () => {
    expect(readPrices('{"budget":6000000}').budget).toBe(6e6);
    for (const bad of ['-1', '0', '"6"', '1e99', 'null']) expect(readPrices(`{"budget":${bad}}`).budget).toBeUndefined();
  });
});
