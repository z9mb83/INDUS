import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { openingsOf } from '../solver/openings';
import { roofLevel } from '../solver/roof';
import { CITIES, CITY_IDS, compareCosts, DEFAULT_PRICES, estimate, estimateCsv, joinPrices, quantitiesOf, rateOf, readPrices, SMALL } from './estimate';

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
    const per = (['basic', 'standard', 'premium'] as const).map((quality) => estimate(l, { ...DEFAULT_PRICES, quality }).perSqft);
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
    const before = estimate(l, { ...DEFAULT_PRICES, own: flat });
    const after = estimate(l, { ...DEFAULT_PRICES, own: { ...flat, floor: 200 } });
    expect(after.total - before.total).toBe(60 * a.lines.find((x) => x.id === 'floor')!.qty);
    expect(estimate(l, { quality: 'premium', city: 'mumbai', own: { floor: 200 } }).lines.find((x) => x.id === 'floor')).toMatchObject({ rate: 200, own: true });
  });

  it('follows the city, but not for your own rates or the percentages', () => {
    const l = homes[0][1];
    const base = estimate(l);
    for (const city of CITY_IDS) {
      const e = estimate(l, { ...DEFAULT_PRICES, city });
      expect(Math.abs(e.total / base.total - CITIES[city][1]), city).toBeLessThan(0.015);
      expect(rateOf('fees', { quality: 'standard', city })).toBe(5);
    }
    expect(CITIES.average[1]).toBe(1);
  });

  it('joins rates from a backup without touching the ones set here', () => {
    const from = { quality: 'premium', city: 'pune', own: { floor: 200, wall9: 180 } } as const;
    expect(joinPrices(null, from)).toEqual({ prices: from, added: 2 });
    expect(joinPrices({ quality: 'basic', city: 'delhi', own: { floor: 150 } }, from)).toEqual({ prices: { quality: 'basic', city: 'delhi', own: { floor: 150, wall9: 180 } }, added: 1 });
  });

  it('calls a difference only when it means something', () => {
    expect(compareCosts([6370000, 6300000, 6315000])).toEqual(['same', 'same', 'same']);
    expect(compareCosts([7000000, 6300000, 6315000])).toEqual([700000, 'lowest', 'same']);
    expect(compareCosts([5])).toEqual(['same']);
  });

  it('adds GST on everything only when asked', () => {
    const l = homes[0][1];
    const a = estimate(l);
    const b = estimate(l, { ...DEFAULT_PRICES, gst: true });
    expect(a.lines.some((x) => x.id === 'gst')).toBe(false);
    expect(b.lines.at(-1)).toMatchObject({ id: 'gst', group: 'Tax', qty: a.total, rate: 18, amount: Math.round(a.total * 0.18) });
    expect(b.total).toBe(a.total + Math.round(a.total * 0.18));
    expect(b.perSqft).toBe(a.perSqft);
    expect(b.groups.reduce((s, g) => s + g.amount, 0)).toBe(b.total);
    expect(estimate(l, { ...DEFAULT_PRICES, gst: true, own: { gst: 5 } }).lines.at(-1)).toMatchObject({ rate: 5, own: true });
    expect(estimateCsv(a, DEFAULT_PRICES)).toContain('land, GST, loose');
    expect(estimateCsv(b, { ...DEFAULT_PRICES, gst: true })).toMatch(/% of all the above,18,[\s\S]*land, loose/);
    expect(readPrices('{"gst":true}').gst).toBe(true);
    expect(readPrices('{"gst":"yes"}').gst).toBeUndefined();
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
    expect(readPrices('{"quality":"gold","own":{"floor":-5,"frame":"7","wall9":180,"zzz":4,"fees":400}}')).toEqual({ ...DEFAULT_PRICES, own: { wall9: 180 } });
    expect(readPrices('{"quality":"basic","own":{}}')).toEqual({ quality: 'basic', city: 'average', own: {} }); // saved before there were cities
    expect(readPrices('{"city":"pune"}').city).toBe('pune');
    expect(readPrices('{"city":"toString"}').city).toBe('average');
  });

  it('is a spreadsheet too', () => {
    const e = estimate(homes[0][1]);
    const csv = estimateCsv(e, DEFAULT_PRICES);
    expect(csv).toContain(`,Total,,,,${e.total}`);
    expect(csv).toContain('"Columns, beams, slabs and stair, with steel"');
  });
});
