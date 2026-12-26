import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import type { Layout } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { csvOf, DEFAULT_PRICES, estimate } from './estimate';
import { quoteCsv } from './quote';
import { compareQuotes, readNumber, readQuote } from './quotes';
import { readCsv, readSheet } from './sheet';

const l: Layout = solve(requirementsToConstraints(parseHeuristic('30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies', { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];
const e = estimate(l);
const items = e.lines.filter((x) => x.unit !== '%');
const blank = () => readCsv(quoteCsv(l, DEFAULT_PRICES));
/** A sheet with every rate at `k` times ours, then changed by hand. */
const filled = (k: number, name: string, gst = '18', change: (set: (label: string, col: number, v: string) => void) => void = () => {}) => {
  const rows = blank();
  for (const x of items) rows.find((r) => r[1] === x.label)![4] = String(x.rate * k);
  rows.find((r) => r[0] === 'Contractor')![1] = name;
  rows.find((r) => r[1]?.startsWith('GST'))![4] = gst;
  change((label, col, v) => (rows.find((r) => r[1] === label)![col] = v));
  return rows;
};
const quote = (...a: Parameters<typeof filled>) => readQuote(filled(...a), 'file.csv');

describe('reading a quote', () => {
  it('reads numbers as people write them', () => {
    expect(['1,250', '₹1250/-', 'Rs. 45 per sq ft', '1.2 lakh', '18%', '1.5E+5', ' 620 ', '1,23,456.50'].map(readNumber)).toEqual([1250, 1250, 45, 120000, 18, 150000, 620, 123456.5]);
    expect(['', 'included', '=C16*E16', '-5'].map(readNumber)).toEqual([null, null, null, null]);
  });

  it('reads its own sheet back', () => {
    const q = quote(1, 'Sharma Builders');
    expect(q).toMatchObject({ name: 'Sharma Builders', gst: 18 });
    expect(q.rows).toHaveLength(items.length);
    expect(q.rows[0]).toMatchObject({ item: items[0].label, qty: items[0].qty, rate: items[0].rate, amount: null });
    expect(q.answers).toHaveLength(8);
    expect(quote(1, '', '0.18')).toMatchObject({ name: 'file', gst: 18 });
  });

  it('turns away other files and empty sheets', () => {
    expect(() => readQuote(readCsv('a,b\n1,2'), 'x.csv')).toThrow(/not an INDUS quote sheet/);
    expect(() => readQuote(blank(), 'x.csv')).toThrow(/No prices/);
  });
});

describe('reading files', () => {
  const zip = (files: Record<string, string>, pack = true) => {
    const parts: Buffer[] = [];
    const index: Buffer[] = [];
    let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const raw = Buffer.from(text);
      const data = pack ? deflateRawSync(raw) : raw;
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0);
      h.writeUInt16LE(name.length, 26);
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(pack ? 8 : 0, 10);
      c.writeUInt32LE(data.length, 20);
      c.writeUInt16LE(name.length, 28);
      c.writeUInt32LE(at, 42);
      parts.push(h, Buffer.from(name), data);
      index.push(c, Buffer.from(name));
      at += 30 + name.length + data.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(at, 16);
    return new Uint8Array(Buffer.concat([...parts, ...index, end]));
  };
  const book = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="Quote" sheetId="1" r:id="rId7"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="styles.xml"/><Relationship Target="worksheets/sheet3.xml" Id="rId7"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Tiles &amp; stone</t></si><si><r><t xml:space="preserve">4½ </t></r><r><t>inch</t></r></si></sst>',
    'xl/worksheets/sheet3.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" s="2"/><c r="B3"><f>A1*2</f><v>84.5</v></c><c r="AB3" t="inlineStr"><is><t>far</t></is></c></row></sheetData></worksheet>',
  };

  it('reads an Excel file, packed or not', async () => {
    for (const pack of [true, false]) {
      const rows = await readSheet(zip(book, pack));
      expect(rows[0]).toEqual(['Tiles & stone', '', '4½ inch']);
      expect(rows[1]).toEqual([]);
      expect(rows[2][1]).toBe('84.5');
      expect(rows[2][27]).toBe('far');
    }
  });

  it('says what is wrong with files it cannot read', async () => {
    await expect(readSheet(new Uint8Array([0xd0, 0xcf, 0x11]))).rejects.toThrow(/old Excel/);
    await expect(readSheet(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]))).rejects.toThrow(/damaged/);
    await expect(readSheet(zip({ 'word/document.xml': '<x/>' }))).rejects.toThrow(/not an Excel/);
  });

  it('reads CSV with quotes, line breaks and other separators', async () => {
    const rows = [['a, b', 'say "hi"'], ['two\nlines', 'x']];
    expect(await readSheet(new Uint8Array(new TextEncoder().encode(csvOf(rows))))).toEqual(rows);
    expect(readCsv('a;b;"c;d"\n1;2;3')).toEqual([['a', 'b', 'c;d'], ['1', '2', '3']]);
  });
});

describe('comparing quotes', () => {
  it('finds the lowest, with nothing to ask of a full quote at usual prices', () => {
    const c = compareQuotes(e, [quote(1, 'A'), quote(0.9, 'B')]);
    expect(c.best).toBe(1);
    expect(c.quotes[0].total).toBe(Math.round(c.work * 1.18));
    expect(c.quotes[0].stated).toBe(c.quotes[0].total);
    expect(c.quotes[0].ask).toEqual(['8 of the 8 questions at the end are not answered.']);
  });

  it('is not fooled by blanks or small quantities', () => {
    const big = items[0];
    const c = compareQuotes(e, [
      quote(1, 'Full'),
      quote(1.02, 'Blank', '18', (set) => set(big.label, 4, '')),
      quote(1.02, 'Small', '18', (set) => set(big.label, 2, String(big.qty / 2))),
    ]);
    expect(c.best).toBe(0);
    for (const q of c.quotes.slice(1)) expect(q.stated).toBeLessThan(c.quotes[0].total);
    expect(c.quotes[1].filled).toBe(big.amount);
    expect(c.quotes[1].cells[big.id]).toEqual({ amount: null, rate: null, flag: 'blank' });
    expect(c.quotes[1].ask[0]).toContain(`Not priced: ${big.label}`);
    expect(c.quotes[2].ask[0]).toContain('Different quantities');
  });

  it('does not rank a sheet that is mostly blank', () => {
    const few = quote(0.5, 'Few', '18', (set) => items.slice(0, 8).forEach((x) => set(x.label, 4, '')));
    const c = compareQuotes(e, [few, quote(1, 'A'), quote(1.1, 'B')]);
    expect(c.quotes[0].partial).toBe(true);
    expect(c.best).toBe(1);
    expect(compareQuotes(e, [quote(1, 'A')]).best).toBe(-1);
  });

  it('marks odd prices, against the other quotes once there are three', () => {
    const x = items[1];
    const odd = (k: number) => quote(1, 'x', '18', (set) => set(x.label, 4, String(x.rate * k)));
    expect(compareQuotes(e, [odd(1.6), odd(0.5)]).quotes.map((q) => q.cells[x.id]!.flag)).toEqual(['high', 'low']);
    expect(compareQuotes(e, [odd(1.6), odd(1.6), odd(1.6)]).quotes[0].cells[x.id]!.flag).toBeUndefined();
  });

  it('takes lump sums, included items and extra work', () => {
    const [a, b] = items;
    const q = quote(1, 'x', '', (set) => {
      set(a.label, 4, '');
      set(a.label, 5, '5,00,000');
      set(b.label, 4, 'Included');
    });
    q.rows.push({ item: 'Septic tank', qty: null, rate: null, amount: 80000, included: false, note: '' });
    const c = compareQuotes(e, [q]).quotes[0];
    expect(c.cells[a.id]!.amount).toBe(500000);
    expect(c.cells[b.id]).toMatchObject({ amount: 0, flag: 'included' });
    expect(c.extras).toEqual([{ item: 'Septic tank', amount: 80000 }]);
    expect(c.stated).toBe(items.reduce((s, x) => s + x.amount, 0) - a.amount - b.amount + 580000);
    expect(c.total).toBe(Math.round(c.stated * 1.18)); // a blank GST is not a promise to charge none
    expect(c.ask.some((t) => t.startsWith('GST is blank'))).toBe(true);
    expect(compareQuotes(e, [quote(1, 'A'), quote(1, 'B', '0')]).best).toBe(1);
  });

  it('notices wrong sums and a sheet for another plan', () => {
    const q = quote(1, 'x', '18', (set) => set(items[2].label, 5, '999'));
    q.builtUp = 1500;
    const { ask } = compareQuotes(e, [q]).quotes[0];
    expect(ask[0]).toContain('made for a plan of 1,500 sq ft');
    expect(ask.some((t) => t.startsWith('The amount is not quantity times rate'))).toBe(true);
  });
});
