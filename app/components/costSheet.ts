import type { Layout } from '@/lib/schema';
import { CITIES, estimate, notIncluded, SPREAD, type Prices } from '@/lib/cost/estimate';
import { paymentPlan } from '@/lib/cost/stages';
import { A4, pdfOf } from '@/lib/export/pdf';
import { fmtInr } from '@/lib/project/regs';
import { roofLevel } from '@/lib/solver/roof';
import { save } from './exporters';
import { FONT, GREY, INK, page, put, wrap, type Ctx } from './sheetText';

const PX = 11.8; // pixels per millimetre: 300 dpi
const X0 = 16;
const X1 = A4.w - 16;
const FAINT = '#d5d8de';

/** Written out for paper: ₹6.1 lakh, not ₹6.1 L. */
const inr = (n: number) => fmtInr(n).replace(/ L$/, ' lakh').replace(/ Cr$/, ' crore');

/**
 * What the home costs, on one A4 page to print or send. The budget is left out on purpose: whoever is
 * quoting for the work should not learn from this page what there is to spend.
 */
export function costSheet(l: Layout, prices: Prices, info: { name?: string; brief?: string }): Uint8Array<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4.w * PX);
  canvas.height = Math.round(A4.h * PX);
  const c = canvas.getContext('2d');
  if (!c) throw new Error('This browser cannot draw the page.');
  c.scale(PX, PX); // from here on, millimetres
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, A4.w, A4.h);

  const e = estimate(l, prices);
  const { stages, reserve } = paymentPlan(l, e);
  const plot = `${l.plot.width} × ${l.plot.depth} ft`;
  const name = info.name?.trim() || `Home on a ${plot} plot`;
  const up = roofLevel(l) - 1;
  const own = e.lines.filter((x) => x.own).length;
  const right = (text: string, x: number, y: number, size: number, opts = {}) => {
    c.textAlign = 'right';
    put(c, text, x, y, size, opts);
    c.textAlign = 'left';
  };

  // What it is.
  put(c, 'COST TO BUILD', X0, 20, 3, { bold: true, color: GREY });
  right(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), X1, 20, 3.2, { color: GREY });
  let y = wrap(c, name, X0, 29, 7.5, X1 - X0, 2, { bold: true });
  if (info.brief?.trim() && info.brief.trim() !== name) y = wrap(c, info.brief, X0, y - 2.5, 3.4, X1 - X0, 2, { color: GREY });
  y += 2;
  const facts: [string, string][] = [
    ['PLOT', plot],
    ['STOREYS', up ? `Ground + ${up}` : 'Ground only'],
    ['BUILT-UP AREA', `${Math.round(e.builtUp).toLocaleString('en-IN')} sq ft`],
    ['FINISH', prices.quality[0].toUpperCase() + prices.quality.slice(1)],
    ['PRICES FOR', prices.city === 'average' ? 'India, average' : CITIES[prices.city][0]],
  ];
  const w = (X1 - X0) / facts.length;
  facts.forEach(([a, b], i) => {
    put(c, a, X0 + i * w, y, 2.4, { color: GREY });
    put(c, b, X0 + i * w, y + 5.5, 3.9, { bold: true, max: w - 3 });
  });

  // What it costs.
  y += 12;
  c.fillStyle = '#f4f5f7';
  c.fillRect(X0, y, X1 - X0, 24);
  put(c, inr(e.total), X0 + 6, y + 15.5, 11, { bold: true });
  right(`Likely ${inr(e.low)} to ${inr(e.high)}`, X1 - 6, y + 10.5, 4, { bold: true });
  const gst = e.lines.find((x) => x.id === 'gst');
  right(gst ? `Includes ${inr(gst.amount)} of GST, at ${gst.rate}%` : 'GST is not included', X1 - 6, y + 17, 3.4, { color: GREY });
  y += 35;

  // When it is needed.
  heading(c, 'PAYMENT PLAN', y);
  right('AMOUNT', X1 - 30, y, 2.4, { color: GREY });
  right('SO FAR', X1, y, 2.4, { color: GREY });
  y += 2.5;
  const rows = [...stages.map((s, i) => ({ ...s, name: `${i + 1}. ${s.name}` })), ...(reserve ? [{ name: 'Reserve for surprises', work: 'Keep aside; not owed at any stage', amount: reserve, sofar: e.total }] : [])];
  const h = Math.min(8.6, 104 / (rows.length + 1)); // a tall building's rows close up, to stay on the page
  const size = Math.min(3.7, h * 0.45);
  for (const r of rows) {
    const base = y + h * 0.64;
    put(c, r.name, X0, base, size, { bold: true, max: 53 });
    // A long description is written smaller, then over two lines.
    const fits = [0.86, 0.76].find((k) => {
      c.font = `400 ${size * k}px ${FONT}`;
      return c.measureText(r.work).width <= 66;
    });
    if (fits) put(c, r.work, X0 + 55, base, size * fits, { color: GREY });
    else wrap(c, r.work, X0 + 55, y + h * 0.42, size * 0.76, 66, 2, { color: GREY });
    right(inr(r.amount), X1 - 30, base, size, { bold: true });
    right(inr(r.sofar), X1, base, size, { color: GREY });
    y += h;
    rule(c, y, FAINT, 0.2);
  }
  put(c, 'Total', X0, y + h * 0.7, size * 1.08, { bold: true });
  right(inr(e.total), X1 - 30, y + h * 0.7, size * 1.08, { bold: true });
  y += h + 9;

  // Where it goes, in two columns.
  heading(c, 'WHERE THE MONEY GOES', y);
  y += 2.5;
  const half = (X1 - X0 - 10) / 2;
  const deep = Math.ceil(e.groups.length / 2);
  e.groups.forEach((g, i) => {
    const x = X0 + (i < deep ? 0 : half + 10);
    const base = y + (i % deep) * 6 + 4.5;
    put(c, g.name, x, base, 3.4);
    right(inr(g.amount), x + half, base, 3.4, { bold: true });
  });
  y += deep * 6 + 9;

  // What to know before relying on it.
  heading(c, 'PLEASE NOTE', y);
  y += 7.5;
  const notes = [
    `Not included: ${notIncluded(prices.gst)}.`,
    `This is a guide, not a quote. Quantities are measured from the plan. ${own ? `${own} of the ${e.lines.length} rates ${own === 1 ? 'is' : 'are'} the owner's own; the rest` : 'Rates'} are typical 2026 figures, and real prices are commonly ${SPREAD * 100}% higher or lower.`,
    'The stages show what the work costs. A contractor or a bank may divide the payments differently.',
  ];
  for (const n of notes) y = wrap(c, n, X0, y, 3.1, X1 - X0, 3, { color: GREY }) + 1.2;
  put(c, 'Made with INDUS. Check with a licensed architect or engineer before construction.', X0, A4.h - 11, 2.8, { color: GREY });

  return pdfOf([page(canvas)], `${name} - cost to build`, A4);
}

export function downloadCostSheet(l: Layout, prices: Prices, info: { name?: string; brief?: string }, file: string) {
  save(new Blob([costSheet(l, prices, info)], { type: 'application/pdf' }), file);
}

function rule(c: Ctx, y: number, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(X0, y);
  c.lineTo(X1, y);
  c.stroke();
}

function heading(c: Ctx, text: string, y: number) {
  put(c, text, X0, y, 2.8, { bold: true, color: GREY });
  rule(c, y + 2.5, INK, 0.3);
}
