import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { openingsOf } from '../solver/openings';
import { roofLevel } from '../solver/roof';
import { DEFAULT_PRICES, estimate, estimateCsv, quantitiesOf, readPrices, SMALL } from './estimate';

const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];
const homes = ['30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies', '40x60 west-facing 4BHK, G+1, 2 car parking, big lawn', '30x40 2BHK, ground floor only, 1 car parking', '15x35 2BHK G+1'].map((t) => [t, plan(t)] as const);

describe('the cost estimate', () => {
  it.each(homes)('%s: measures the plan', (_, l) => {
    const { builtUp, qty } = quantitiesOf(l);
    const n = roofLevel(l);
    const B = l.building;
    // Inside walls are measured as shared room edges, which holds only when the rooms fill the house.
    for (const f of l.floors.slice(0, n)) expect(Math.abs(f.rooms.reduce((s, r) => s + r.w * r.h, 0) - B.w * B.h)).toBeLessThan(B.w * B.h * 0.01);
    expect(builtUp).toBeGreaterThanOrEqual(B.w * B.h * n);
    expect(qty.floor).toBeLessThan(builtUp);
    expect(qty.bathroom).toBe(l.floors.slice(0, n).flatMap((f) => f.rooms).filter((r) => r.type === 'bathroom' || r.type === 'toilet').length);
    const doors = qty.main + qty.outside + qty.inside + qty.bath + qty.terrace;
    expect(doors).toBe(openingsOf(l).types.filter((t) => t.mark.startsWith('D')).reduce((s, t) => s + t.total, 0));
    for (const [k, v] of Object.entries(qty)) expect(v, k).toBeGreaterThanOrEqual(0);
  });

  it.each(homes.filter(([, l]) => quantitiesOf(l).builtUp >= SMALL))('%s: lands in the published range for each finish', (_, l) => {
    const per = (['basic', 'standard', 'premium'] as const).map((quality) => estimate(l, { quality, own: {} }).perSqft);
    expect(per[0]).toBeGreaterThan(1200);
    expect(per[0]).toBeLessThan(2300);
    expect(per[1]).toBeGreaterThan(1800);
    expect(per[1]).toBeLessThan(2900);
    expect(per[2]).toBeGreaterThan(2600);
    expect(per[2]).toBeLessThan(5000);
  });

  it('costs a small home more per sq ft, within reason', () => {
    const [big, small] = [estimate(homes[0][1]), estimate(homes[2][1])];
    expect(small.builtUp).toBeLessThan(SMALL);
    expect(small.perSqft).toBeGreaterThan(big.perSqft);
    expect(small.perSqft).toBeLessThan(big.perSqft * 1.6);
    expect(small.total).toBeLessThan(big.total);
  });

  it('adds up, and uses your own rates whatever the finish', () => {
    const l = homes[0][1];
    const a = estimate(l);
    expect(a.lines.reduce((s, x) => s + x.amount, 0)).toBe(a.total);
    expect(a.groups.reduce((s, g) => s + g.amount, 0)).toBe(a.total);
    const works = a.lines.filter((x) => x.unit !== '%');
    for (const x of works) expect(x.amount).toBe(x.qty * x.rate);
    const flat = { fees: 0, reserve: 0 };
    const before = estimate(l, { quality: 'standard', own: flat });
    const after = estimate(l, { quality: 'standard', own: { ...flat, floor: 200 } });
    expect(after.total - before.total).toBe(60 * a.lines.find((x) => x.id === 'floor')!.qty);
    expect(estimate(l, { quality: 'premium', own: { floor: 200 } }).lines.find((x) => x.id === 'floor')).toMatchObject({ rate: 200, own: true });
  });

  it('drops what a home does not have', () => {
    const ids = estimate(homes[2][1]).lines.map((x) => x.id);
    expect(ids).not.toContain('balconyRail');
    expect(ids).not.toContain('terrace');
    expect(ids).toContain('boundary');
  });

  it('reads saved prices safely', () => {
    expect(readPrices(null)).toEqual(DEFAULT_PRICES);
    expect(readPrices('nonsense')).toEqual(DEFAULT_PRICES);
    expect(readPrices('{"quality":"gold","own":{"floor":-5,"frame":"7","wall9":180,"zzz":4,"fees":400}}')).toEqual({ quality: 'standard', own: { wall9: 180 } });
  });

  it('is a spreadsheet too', () => {
    const e = estimate(homes[0][1]);
    const csv = estimateCsv(e, 'standard');
    expect(csv).toContain(`,Total,,,,${e.total}`);
    expect(csv).toContain('"Columns, beams, slabs and stair, with steel"');
  });
});
