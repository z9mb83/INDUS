import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { roofLevel } from '../solver/roof';
import { DEFAULT_PRICES, estimate, estimateCsv, ITEM_IDS, type Prices } from './estimate';
import { paymentPlan, runsOutAt } from './stages';

const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];
const homes = ['30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies', '40x60 west-facing 4BHK, G+1, 2 car parking, big lawn', '30x40 2BHK, ground floor only, 1 car parking'].map((t) => [t, plan(t)] as const);

describe('the payment plan', () => {
  it.each(homes)('%s: adds up to the estimate, with a stage for each floor', (_, l) => {
    for (const p of [DEFAULT_PRICES, { ...DEFAULT_PRICES, gst: true }, { ...DEFAULT_PRICES, quality: 'premium', city: 'mumbai', own: { gst: 7, floor: 333 } }] as Prices[]) {
      const e = estimate(l, p);
      const { stages, reserve } = paymentPlan(l, e);
      expect(stages.reduce((s, x) => s + x.amount, 0) + reserve).toBe(e.total);
      expect(stages.at(-1)!.sofar).toBe(e.total - reserve);
      expect(stages.filter((x) => /frame$/.test(x.name))).toHaveLength(roofLevel(l));
      for (const s of stages) expect(s.amount, s.name).toBeGreaterThan(0);
    }
  });

  // Catches an item added to the estimate but to no stage, which the last stage would quietly take in.
  it('has a place for every item', () => {
    const l = homes[0][1];
    const none = Object.fromEntries(ITEM_IDS.map((id) => [id, 0]));
    for (const { id } of estimate(l).lines.filter((x) => x.unit !== '%')) {
      const e = estimate(l, { ...DEFAULT_PRICES, own: { ...none, [id]: 1000 } });
      expect(paymentPlan(l, e).stages.reduce((s, x) => s + x.amount, 0), id).toBe(e.total);
    }
  });

  it('spreads GST over the stages and the reserve', () => {
    const l = homes[1][1];
    const a = paymentPlan(l, estimate(l));
    const b = paymentPlan(l, estimate(l, { ...DEFAULT_PRICES, gst: true }));
    expect(b.stages.map((s) => s.name)).toEqual(a.stages.map((s) => s.name));
    b.stages.forEach((s, i) => expect(s.amount / a.stages[i].amount).toBeCloseTo(1.18, 3));
    expect(b.reserve / a.reserve).toBeCloseTo(1.18, 3);
  });

  it('leaves out stages with nothing to pay, and survives all rates at zero', () => {
    const l = homes[2][1];
    expect(paymentPlan(l, estimate(l, { ...DEFAULT_PRICES, own: { fees: 0 } })).stages[0].name).toBe('Foundation');
    expect(paymentPlan(l, estimate(l, { ...DEFAULT_PRICES, gst: true, own: Object.fromEntries(ITEM_IDS.map((id) => [id, 0])) }))).toEqual({ stages: [], reserve: 0 });
  });

  it('finds the stage where the money runs out', () => {
    const l = homes[0][1];
    const p = paymentPlan(l, estimate(l));
    expect(runsOutAt(p, 1)).toBe(0);
    expect(runsOutAt(p, p.stages[2].sofar)).toBe(3);
    expect(runsOutAt(p, p.stages[2].sofar - 1)).toBe(2);
    expect(runsOutAt(p, p.stages.at(-1)!.sofar)).toBe(-1);
  });

  it('is in the spreadsheet', () => {
    const l = homes[0][1];
    const e = estimate(l);
    const p = paymentPlan(l, e);
    const csv = estimateCsv(e, DEFAULT_PRICES, p);
    expect(csv).toContain(`,Foundation,,,,${p.stages[1].amount},`);
    expect(csv).toContain(`,Reserve for surprises,,,,${p.reserve},`);
    expect(estimateCsv(e, DEFAULT_PRICES)).not.toContain('Payment plan');
  });
});
