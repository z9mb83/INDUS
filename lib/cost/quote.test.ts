import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { DEFAULT_PRICES, estimate, type Prices } from './estimate';
import { quoteCsv } from './quote';

const l: Layout = solve(requirementsToConstraints(parseHeuristic('30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies', { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];
/** Rows of a CSV; the ones checked here hold no line breaks. */
const read = (csv: string) => csv.replace(/^\ufeff/, '').trimEnd().split('\r\n').map((r) => [...`,${r}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replace(/""/g, '"') ?? m[2]));

describe('the quote sheet', () => {
  const e = estimate(l);
  const rows = read(quoteCsv(l, DEFAULT_PRICES));
  const row = (item: string) => rows.findIndex((r) => r[1] === item);

  it('lists all the work with its quantity and no price', () => {
    for (const x of e.lines) {
      const i = row(x.label);
      if (x.unit === '%') expect(i, x.label).toBe(-1);
      else expect(rows[i], x.label).toEqual([x.group, x.label, String(x.qty), x.unit, '', `=C${i + 1}*E${i + 1}`, '']);
    }
  });

  it('adds up every row, the blank ones too', () => {
    const t = row('Total for the work');
    const [, a, b] = /^=SUM\(F(\d+):F(\d+)\)$/.exec(rows[t][5])!.map(Number);
    expect(rows[a - 2][0]).toBe('Part');
    expect(rows.slice(a - 1, b).every((r) => r[5].startsWith('=C'))).toBe(true);
    expect(b - a + 1).toBe(e.lines.filter((x) => x.unit !== '%').length + 4);
    expect(rows[t + 1][5]).toBe(`=F${t + 1}*E${t + 2}/100`);
    expect(rows[t + 2][5]).toBe(`=F${t + 1}+F${t + 2}`);
  });

  it('gives away none of the owner’s figures', () => {
    const own: Prices = { quality: 'standard', city: 'mumbai', own: { floor: 98765 }, budget: 7654321, gst: true };
    expect(quoteCsv(l, own)).toBe(quoteCsv(l, DEFAULT_PRICES));
  });

  it('carries the name, but never as a formula', () => {
    expect(quoteCsv(l, DEFAULT_PRICES, 'Our house, Pune')).toContain('Home,"Our house, Pune"');
    expect(quoteCsv(l, DEFAULT_PRICES, '=1+1')).toContain("Home,'=1+1");
  });
});
