import type { Layout } from '../schema';
import { roofLevel } from '../solver/roof';
import { csvOf, estimate, GROUPS, type Prices, type Quality } from './estimate';

/** What each finish means to someone pricing it; the same words for every contractor. */
const FINISH: Record<Quality, string> = {
  basic: 'Basic: plain ceramic tiles, simple fittings, ordinary paint',
  standard: 'Standard: vitrified tiles, good known-brand fittings, washable paint',
  premium: 'Premium: stone or large tiles, top-brand fittings, premium paint',
};

/**
 * The work and quantities from the plan with the prices left blank, so that every contractor prices the
 * same list. Amounts and totals add themselves up. It holds none of the owner's figures: no rates, no
 * estimate, no budget.
 */
export function quoteCsv(l: Layout, prices: Prices, name?: string): string {
  const e = estimate(l, prices);
  const up = roofLevel(l) - 1;
  const title = name?.trim() || `Home on a ${l.plot.width} x ${l.plot.depth} ft plot`;
  const rows: (string | number)[][] = [
    ['Quote for building work'],
    ['Home', /^[=+\-@]/.test(title) ? `'${title}` : title], // a name is never a formula
    ['Plot', `${l.plot.width} x ${l.plot.depth} ft`],
    ['Storeys', up ? `Ground + ${up}` : 'Ground only'],
    ['Built-up area', `${Math.round(e.builtUp)} sq ft`],
    ['Finish', FINISH[prices.quality]],
    [],
    ['Contractor', ''],
    ['Phone', ''],
    ['Date', ''],
    [],
    ['Please fill in the Rate column, for material and labour together and without GST. The amounts add up by themselves.'],
    ['Quantities are measured from the plan. If you measure differently, write your figure over ours and say so in the notes.'],
    [],
    ['Part', 'Item', 'Quantity', 'Unit', 'Rate (Rs)', 'Amount (Rs)', 'Brand, grade or notes'],
  ];
  const first = rows.length + 1; // spreadsheet rows count from 1
  const priced = (part: string, item: string, qty: number | string, unit: string) => {
    const n = rows.length + 1;
    rows.push([part, item, qty, unit, '', `=C${n}*E${n}`, '']);
  };
  for (const g of GROUPS) for (const x of e.lines) if (x.group === g && x.unit !== '%') priced(g, x.label, x.qty, x.unit);
  for (let i = 0; i < 4; i++) priced('Anything missing', '', '', '');
  const last = rows.length;
  rows.push([]);
  const work = rows.length + 1;
  rows.push(['', 'Total for the work', '', '', '', `=SUM(F${first}:F${last})`]);
  rows.push(['', 'GST, if you charge it', '', '%', '', `=F${work}*E${work + 1}/100`]);
  rows.push(['', 'Total to pay', '', '', '', `=F${work}+F${work + 1}`]);
  rows.push(
    [],
    ['Please also answer'],
    ['How many months will the work take?', ''],
    ['How much do you need in advance?', ''],
    ['At which stages do you want to be paid, and how much at each?', ''],
    ['Which steel, cement and brick will you use?', ''],
    ['What is not in your price?', ''],
    ['Who pays if material prices rise during the work?', ''],
    ['How long will you repair faults for free after handover?', ''],
    ['Until which date does this quote hold?', ''],
  );
  return csvOf(rows);
}
