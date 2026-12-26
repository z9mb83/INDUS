'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, X } from 'lucide-react';
import type { Layout } from '@/lib/schema';
import { CITIES, CITY_IDS, DEFAULT_PRICES, estimate, estimateCsv, GROUPS, MAX_RATE, NOT_INCLUDED, QUALITIES, SMALL, SPREAD, type City, type Prices } from '@/lib/cost/estimate';
import { fmtInr } from '@/lib/project/regs';
import { downloadText } from './exporters';
import { PRICES_EVENT, savedPrices, savePrices } from './prices';
import { NumberInput } from './ui';

const n0 = (n: number) => Math.round(n).toLocaleString('en-IN');

/** What the home would cost to build, by part; the full list opens over the page, with every rate open to change. */
export default function CostPanel({ layout, file }: { layout: Layout; file: string }) {
  const [prices, setPrices] = useState<Prices>(DEFAULT_PRICES);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const read = () => setPrices(savedPrices() ?? DEFAULT_PRICES);
    read();
    window.addEventListener(PRICES_EVENT, read);
    return () => window.removeEventListener(PRICES_EVENT, read);
  }, []);
  const change = (p: Prices) => {
    setPrices(p);
    savePrices(p); // if that fails, the rates still hold until the page is closed
  };
  const e = useMemo(() => estimate(layout, prices), [layout, prices]);
  const most = Math.max(...e.groups.map((g) => g.amount));
  const own = Object.keys(prices.own).length;

  const finish = (
    <div className="flex rounded-md border border-line bg-card p-0.5" role="group" aria-label="Finish">
      {QUALITIES.map((q) => (
        <button key={q} onClick={() => change({ ...prices, quality: q })} aria-pressed={prices.quality === q} className={`tap flex-1 rounded-md px-2 py-1 text-xs capitalize ${prices.quality === q ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
          {q}
        </button>
      ))}
    </div>
  );
  const city = (
    <select value={prices.city} onChange={(ev) => change({ ...prices, city: ev.target.value as City })} aria-label="City" className="tap w-full rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink">
      {CITY_IDS.map((c) => (
        <option key={c} value={c} className="bg-popover">
          {CITIES[c][0]}
        </option>
      ))}
    </select>
  );
  const range = `${fmtInr(e.low)} to ${fmtInr(e.high)}`;

  return (
    <section className="panel">
      <div className="flex items-end justify-between gap-2">
        <h2 className="kicker">Cost to build</h2>
        <span className="font-display text-2xl leading-none">{fmtInr(e.total)}</span>
      </div>
      <p className="mt-1 text-xs text-ink-2">
        A guide: likely {range}. The house alone is about ₹{n0(e.perSqft)} per sq ft.
      </p>
      <div className="mt-3 space-y-2">
        {city}
        {finish}
      </div>
      <div className="mt-3 space-y-2">
        {e.groups.map((g) => (
          <div key={g.name}>
            <div className="flex justify-between text-xs">
              <span className="text-ink-2">{g.name}</span>
              <span className="font-mono">{fmtInr(g.amount)}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-paper-2">
              <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(100 * g.amount) / most}%` }} />
            </div>
          </div>
        ))}
      </div>
      <button onClick={() => dialog.current?.showModal()} className="tap mt-3 w-full rounded-md border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-accent">
        See the list and change rates{own ? ` (${own} yours)` : ''}
      </button>
      <p className="mt-2 text-[11px] leading-snug text-ink-3">Not included: {NOT_INCLUDED}.</p>

      <dialog
        ref={dialog}
        aria-label="Cost to build"
        onClick={(ev) => ev.target === ev.currentTarget && ev.currentTarget.close()}
        className="m-auto max-h-[90dvh] w-[min(46rem,calc(100vw-1rem))] overflow-hidden rounded-xl border border-line bg-popover p-0 text-ink shadow-2xl backdrop:bg-black/60"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <div className="border-b border-line p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl leading-tight">Cost to build: {fmtInr(e.total)}</h2>
                <p className="mt-1 text-xs text-ink-2">
                  {layout.name} · {n0(e.builtUp)} sq ft built · likely {range}
                </p>
              </div>
              <button onClick={() => dialog.current?.close()} aria-label="Close" className="tap grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-paper-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {city}
              {finish}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-popover text-left text-[11px] text-ink-3">
                <tr>
                  <th className="py-2 font-normal">Item</th>
                  <th className="hidden py-2 pr-3 text-right font-normal sm:table-cell">Quantity</th>
                  <th className="py-2 text-right font-normal">Rate, ₹</th>
                  <th className="py-2 pl-3 text-right font-normal">Amount</th>
                </tr>
              </thead>
              {GROUPS.filter((g) => e.lines.some((x) => x.group === g)).map((g) => (
                <tbody key={g}>
                  <tr>
                    <th colSpan={4} scope="rowgroup" className="kicker pb-1 pt-3 text-left">
                      {g}
                    </th>
                  </tr>
                  {e.lines
                    .filter((x) => x.group === g)
                    .map((x) => {
                      const share = x.unit === '%';
                      const amount = share ? 'of the work above' : `${n0(x.qty)} ${x.unit}`;
                      return (
                        <tr key={x.id} className="border-t border-line/60">
                          <td className="py-1.5 pr-2">
                            {x.label}
                            <span className="block text-ink-3 sm:hidden">{amount}</span>
                          </td>
                          <td className="hidden whitespace-nowrap py-1.5 pr-3 text-right font-mono text-ink-2 sm:table-cell">{amount}</td>
                          <td className="w-28 py-1.5 text-right">
                            <span className={`field inline-flex items-center rounded-md border bg-card ${x.own ? 'border-accent' : 'border-line'}`}>
                              <NumberInput
                                value={x.rate}
                                onChange={(rate) => change({ ...prices, own: { ...prices.own, [x.id]: rate } })}
                                max={share ? 100 : MAX_RATE}
                                step={share ? 0.5 : 1}
                                label={`Rate for ${x.label}${share ? ', percent' : `, rupees per ${x.unit}`}`}
                                className="w-20 bg-transparent px-2 py-1 text-right font-mono outline-none"
                              />
                              {share && <span className="pr-2 text-ink-3">%</span>}
                            </span>
                          </td>
                          <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono">{n0(x.amount)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              ))}
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  <td className="py-2">Total</td>
                  <td className="hidden sm:table-cell" />
                  <td />
                  <td className="whitespace-nowrap py-2 pl-3 text-right font-mono">{n0(e.total)}</td>
                </tr>
              </tfoot>
            </table>
            <p className="mt-2 text-xs leading-relaxed text-ink-2">
              Quantities are measured from this plan. Rates include material, labour and the contractor&apos;s margin; they are typical 2026 figures, not quotes, and real prices are often {SPREAD * 100}% higher or lower. The city moves all of them up or down by a rough step; if yours is not listed, pick one with similar prices. Put in your own contractor&apos;s rates for a closer figure.
              {e.builtUp < SMALL && ' A small home costs more per sq ft, because the kitchen, bathrooms and tanks are shared over less area.'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-3">Not included: {NOT_INCLUDED}.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
            <button onClick={() => change({ ...prices, own: {} })} disabled={!own} className="tap inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-ink-2 hover:bg-paper-2 disabled:opacity-40">
              <RotateCcw className="h-3.5 w-3.5" /> Undo my rates
            </button>
            <button onClick={() => downloadText(estimateCsv(e, prices), `${file}-cost.csv`, 'text/csv')} className="tap inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-ink/90">
              <Download className="h-3.5 w-3.5" /> Spreadsheet
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
