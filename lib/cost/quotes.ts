import type { Estimate, ItemId, Line } from './estimate';
import { SheetError } from './sheet';

/**
 * Quote sheets that contractors sent back, compared on the same work. A sheet with blanks or smaller
 * quantities looks cheap, so totals are worked out again: our quantities, their rates, and our estimate
 * where a price is missing.
 */
export interface QuoteRow {
  item: string;
  qty: number | null;
  rate: number | null;
  amount: number | null;
  /** Written as included in another price, or as free. */
  included: boolean;
  note: string;
}
export interface Quote {
  /** The contractor, or the file when they left the name out. */
  name: string;
  builtUp: number | null;
  rows: QuoteRow[];
  /** Percent; null when left blank. */
  gst: number | null;
  answers: { q: string; a: string }[];
}

/** "1,250", "₹1250/-", "Rs. 45 per sq ft", "1.2 lakh", "18%"; null when there is no number to read. */
export function readNumber(text: string): number | null {
  const m = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)(?:e([+-]?\d+))?\s*(lakhs?|lacs?|crores?|cr\b)?/i.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, '')) * 10 ** Number(m[2] ?? 0) * (m[3] ? (/^c/i.test(m[3]) ? 1e7 : 1e5) : 1);
  return Number.isFinite(n) && n < 1e12 ? n : null;
}

const same = (s: string) => s.toLowerCase().replace(/[^a-z0-9½]+/g, ' ').trim();

export function readQuote(cells: string[][], file: string): Quote {
  const at = (r: number, c: number) => (cells[r]?.[c] ?? '').trim();
  const find = (c: number, text: string, from = 0) => cells.findIndex((_, r) => r >= from && same(at(r, c)) === same(text));
  const head = cells.findIndex((_, r) => same(at(r, 1)) === 'item' && same(at(r, 4)).startsWith('rate'));
  if (head < 0) throw new SheetError('This is not an INDUS quote sheet, or its columns were moved.');
  const total = find(1, 'Total for the work', head);
  const end = total < 0 ? cells.length : total;

  const rows: QuoteRow[] = [];
  for (let r = head + 1; r < end; r++) {
    const item = at(r, 1);
    const [q, rate, amount] = [2, 4, 5].map((c) => readNumber(at(r, c)));
    const note = at(r, 6);
    // A formula that was never worked out reads as text, so it is no amount.
    if (!item && !rate && !amount) continue;
    rows.push({ item, qty: q, rate, amount, note, included: rate === 0 || (rate === null && /\b(incl|included|free|nil)\b/i.test(at(r, 4))) });
  }
  if (rows.every((x) => !x.rate && !x.amount)) throw new SheetError('No prices are filled in on this sheet.');

  const beside = (text: string) => {
    const r = find(0, text);
    return r < 0 ? '' : at(r, 1);
  };
  const g = total < 0 ? null : readNumber(at(total + 1, 4));
  const ask = find(0, 'Please also answer');
  return {
    name: beside('Contractor').slice(0, 60) || file.replace(/\.\w+$/, '').slice(0, 60),
    builtUp: readNumber(beside('Built-up area')),
    rows,
    gst: g === null ? null : Math.min(100, g > 0 && g < 1 ? g * 100 : g), // Excel keeps 18% as 0.18
    answers: ask < 0 ? [] : cells.slice(ask + 1).map((_, i) => ({ q: at(ask + 1 + i, 0), a: at(ask + 1 + i, 1) })).filter((x) => x.q),
  };
}

export interface Cell {
  /** For our quantity; null when not priced. */
  amount: number | null;
  rate: number | null;
  flag?: 'high' | 'low' | 'blank' | 'included';
}
export interface Compared {
  quote: Quote;
  cells: Partial<Record<ItemId, Cell>>;
  extras: { item: string; amount: number }[];
  /** The same work for everyone, with GST. */
  total: number;
  /** How much of that is our estimate standing in for blanks, before GST. */
  filled: number;
  /** What their own sheet adds up to, with GST. */
  stated: number;
  /** Percent used in the total: theirs, or the usual one when they left it blank. */
  gst: number;
  /** Something about the price itself is unclear, so the total may move. */
  unsure: boolean;
  /** Too much left blank to rank. */
  partial: boolean;
  /** What to ask this contractor. */
  ask: string[];
}
export interface Comparison {
  items: Line[];
  quotes: Compared[];
  /** Our estimate of the same work, before GST. */
  work: number;
  /** Position of the lowest total among the complete quotes, or -1. */
  best: number;
}

/** What a contractor who supplies materials and labour charges; a blank is not a promise to charge none. */
export const USUAL_GST = 18;
const HIGH = 1.4;
const LOW = 0.6;
const MATTERS = 0.01; // of all the work: smaller gaps are not worth a question
const PARTIAL = 0.25;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const n0 = (n: number) => Math.round(n).toLocaleString('en-IN');
const list = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join('; ')}; and ${xs.length - 4} more` : xs.join('; '));

export function compareQuotes(e: Estimate, quotes: Quote[]): Comparison {
  const items = e.lines.filter((x) => x.unit !== '%');
  const work = items.reduce((s, x) => s + x.amount, 0);

  const priced = quotes.map((quote) => {
    const left = [...quote.rows];
    const byItem = new Map<ItemId, { row: QuoteRow; rate: number | null }>();
    for (const x of items) {
      const i = left.findIndex((r) => same(r.item) === same(x.label));
      if (i < 0) continue;
      const [row] = left.splice(i, 1);
      // A lump sum in the amount column is a price too.
      byItem.set(x.id, { row, rate: row.included ? 0 : row.rate || (row.amount ? row.amount / x.qty : null) });
    }
    return { quote, byItem, left };
  });

  const result = priced.map(({ quote, byItem, left }): Compared => {
    const cells: Compared['cells'] = {};
    const [blank, high, low, changed, sums]: string[][] = [[], [], [], [], []];
    let sum = 0;
    let filled = 0;
    let stated = 0;
    for (const x of items) {
      const p = byItem.get(x.id);
      if (!p || p.rate === null) {
        cells[x.id] = { amount: null, rate: null, flag: 'blank' };
        blank.push(x.label);
        filled += x.amount;
        continue;
      }
      const { row, rate } = p;
      const amount = Math.round(rate! * x.qty);
      sum += amount;
      const theirs = row.included ? 0 : row.rate ? row.rate * (row.qty ?? x.qty) : (row.amount ?? 0);
      stated += theirs;
      if (row.qty !== null && Math.abs(row.qty - x.qty) > x.qty * 0.01) changed.push(`${x.label} (${n0(row.qty)} instead of ${n0(x.qty)} ${x.unit})`);
      if (row.rate && row.amount && Math.abs(row.amount - theirs) > Math.max(1, theirs * 0.01)) sums.push(x.label);
      // Three prices or more say what is usual better than our own rate does.
      const others = priced.map((q) => q.byItem.get(x.id)?.rate).filter((r): r is number => !!r);
      const usual = others.length >= 3 ? median(others) : x.rate;
      const gap = Math.abs(rate! - usual) * x.qty >= work * MATTERS;
      const flag = row.included ? 'included' : gap && rate! > usual * HIGH ? 'high' : gap && rate! < usual * LOW ? 'low' : undefined;
      if (flag === 'high') high.push(x.label);
      if (flag === 'low') low.push(x.label);
      cells[x.id] = { amount, rate, flag };
    }
    const extras = left.map((r) => ({ item: r.item || 'Extra work, not named', amount: Math.round(r.rate && r.qty ? r.rate * r.qty : (r.amount || r.rate) ?? 0) })).filter((x) => x.amount > 0);
    const more = extras.reduce((s, x) => s + x.amount, 0);
    const gst = quote.gst ?? USUAL_GST;
    const taxed = (n: number, at = gst) => Math.round(n * (1 + at / 100));

    const ask: string[] = [];
    if (quote.builtUp !== null && Math.abs(quote.builtUp - e.builtUp) > e.builtUp * 0.01) ask.push(`This sheet was made for a plan of ${n0(quote.builtUp)} sq ft; this one is ${n0(e.builtUp)}. Ask for a new quote on the current sheet.`);
    if (blank.length) ask.push(`Not priced: ${list(blank)}. Is it left out, or inside another price?`);
    if (low.length) ask.push(`Unusually low: ${list(low)}. What quality is this for, and is anything left out?`);
    if (high.length) ask.push(`Unusually high: ${list(high)}. Why, and can it come down?`);
    if (changed.length) ask.push(`Different quantities: ${list(changed)}. How were they measured?`);
    if (sums.length) ask.push(`The amount is not quantity times rate: ${list(sums)}. Which one is right?`);
    if (quote.gst === null) ask.push(`GST is blank. Is it charged on top? ${USUAL_GST}% is assumed here.`);
    const unpriced = left.filter((r) => r.item && !r.rate && !r.amount && !r.included).map((r) => r.item);
    if (unpriced.length) ask.push(`Added without a price: ${list(unpriced)}. What will it cost?`);
    const unsure = ask.length > 0;
    const silent = quote.answers.filter((x) => !x.a).length;
    if (silent) ask.push(`${silent} of the ${quote.answers.length} questions at the end ${silent === 1 ? 'is' : 'are'} not answered.`);
    return { quote, cells, extras, total: taxed(sum + filled + more), filled, stated: taxed(stated + more, quote.gst ?? 0), gst, unsure, partial: filled > work * PARTIAL, ask };
  });

  const whole = result.filter((q) => !q.partial);
  const least = whole.length > 1 ? whole.reduce((a, b) => (b.total < a.total ? b : a)) : undefined;
  return { items, quotes: result, work, best: least ? result.indexOf(least) : -1 };
}
