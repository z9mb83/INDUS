'use client';

import { useMemo, useRef, useState } from 'react';
import { Scale, Upload, X } from 'lucide-react';
import { GROUPS, type Estimate } from '@/lib/cost/estimate';
import { compareQuotes, readQuote, USUAL_GST, type Cell, type Quote } from '@/lib/cost/quotes';
import { readSheet, SheetError } from '@/lib/cost/sheet';
import { fmtInr } from '@/lib/project/regs';

const MAX = 6;
const n0 = (n: number) => Math.round(n).toLocaleString('en-IN');
const FLAGS: Record<NonNullable<Cell['flag']>, [string, string]> = {
  high: ['high', 'text-warn'],
  low: ['low', 'text-warn'],
  blank: ['not priced', 'text-err'],
  included: ['included', 'text-ink-3'],
};

/** Quote sheets that contractors sent back, side by side. They are read here and kept only while the page is open. */
export default function QuotesDialog({ estimate }: { estimate: Estimate }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [quotes, setQuotes] = useState<{ id: number; quote: Quote }[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const nextId = useRef(0);
  const c = useMemo(() => compareQuotes(estimate, quotes.map((q) => q.quote)), [estimate, quotes]);

  const add = async (files: File[]) => {
    const wrong: string[] = [];
    const read: { id: number; quote: Quote }[] = [];
    for (const f of files) {
      if (quotes.length + read.length >= MAX) {
        wrong.push(`${f.name}: only ${MAX} quotes fit side by side. Remove one first.`);
        continue;
      }
      try {
        read.push({ id: nextId.current++, quote: readQuote(await readSheet(new Uint8Array(await f.arrayBuffer())), f.name) });
      } catch (err) {
        wrong.push(`${f.name}: ${err instanceof SheetError ? err.message : 'This file could not be read.'}`);
      }
    }
    setQuotes((now) => [...now, ...read].slice(0, MAX));
    setProblems(wrong);
  };

  const best = c.quotes[c.best];
  const next = best && Math.min(...c.quotes.filter((q) => q !== best && !q.partial).map((q) => q.total));
  const lead = best && next ? (next - best.total) / next : 0;
  const cols = c.quotes.length;

  return (
    <>
      <button onClick={() => dialog.current?.showModal()} className="tap mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-accent">
        <Scale className="h-3.5 w-3.5" /> Compare quotes{cols ? ` (${cols})` : ''}
      </button>
      <dialog
        ref={dialog}
        aria-label="Compare quotes"
        onClick={(ev) => ev.target === ev.currentTarget && ev.currentTarget.close()}
        className="m-auto max-h-[90dvh] w-[min(64rem,calc(100vw-1rem))] overflow-hidden rounded-xl border border-line bg-popover p-0 text-ink shadow-2xl backdrop:bg-black/60"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line p-4">
            <div>
              <h2 className="font-display text-xl leading-tight">Compare quotes</h2>
              <p className="mt-1 text-xs text-ink-2">Add the quote sheets that contractors filled in and sent back.</p>
            </div>
            <button onClick={() => dialog.current?.close()} aria-label="Close" className="tap grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-paper-2">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <input
              ref={input}
              type="file"
              multiple
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Quote sheets"
              className="hidden"
              onChange={(ev) => {
                const files = [...(ev.target.files ?? [])];
                ev.target.value = ''; // so the same file can be chosen again after a correction
                void add(files);
              }}
            />
            <button onClick={() => input.current?.click()} disabled={cols >= MAX} className="tap inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-ink/90 disabled:opacity-40">
              <Upload className="h-3.5 w-3.5" /> Add quote sheets
            </button>
            <p className="mt-2 text-[11px] leading-snug text-ink-3">Excel (.xlsx) or CSV, up to {MAX}. The files are not sent anywhere, and are forgotten when you close or reload the page.</p>
            {problems.length > 0 && (
              <ul role="alert" className="mt-2 space-y-1 text-xs text-err">
                {problems.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            )}

            {cols > 0 && (
              <>
                {best && (
                  <p className="mt-4 text-sm leading-snug">
                    <b>{best.quote.name}</b> is the lowest for the same work, at {fmtInr(best.total)}
                    {lead < 0.03 ? ', but only just: choose on quality, time and terms.' : `, ${fmtInr(next! - best.total)} less than the next.`}
                    {best.unsure && ' Clear up the questions about it below before you rely on this.'}
                  </p>
                )}
                {cols === 1 && <p className="mt-4 text-xs text-ink-2">Add one more to see which is lower.</p>}

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-left align-bottom">
                      <tr>
                        <th className="sticky left-0 min-w-28 bg-popover py-2 pr-3 text-[11px] font-normal text-ink-3">For the same work</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-normal text-ink-3">Our guide</th>
                        {c.quotes.map((q, i) => (
                          <th key={quotes[i].id} className="min-w-24 max-w-40 px-3 py-2 text-right font-semibold">
                            <span className="block break-words">{q.quote.name}</span>
                            <button onClick={() => setQuotes((now) => now.filter((x) => x.id !== quotes[i].id))} aria-label={`Remove ${q.quote.name}`} className="tap text-[11px] font-normal text-ink-3 underline hover:text-ink">
                              Remove
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="text-right font-mono">
                      <tr className="border-t-2 border-line text-sm font-semibold">
                        <th scope="row" className="sticky left-0 bg-popover py-2 pr-3 text-left font-sans">Total, with GST</th>
                        <td className="px-3 py-2">{fmtInr(c.work * (1 + USUAL_GST / 100))}</td>
                        {c.quotes.map((q, i) => (
                          <td key={quotes[i].id} className={`px-3 py-2 ${i === c.best ? 'text-ok' : ''}`}>
                            {fmtInr(q.total)}
                            {i === c.best && <span className="block font-sans text-[11px] font-normal">lowest</span>}
                            {q.partial && <span className="block font-sans text-[11px] font-normal text-err">too many blanks to rank</span>}
                          </td>
                        ))}
                      </tr>
                      <Row label="Their own total" cells={c.quotes.map((q) => fmtInr(q.stated))} />
                      <Row label="GST" guide={`${USUAL_GST}%`} cells={c.quotes.map((q) => `${+q.gst.toFixed(2)}%`)} titles={c.quotes.map((q) => (q.quote.gst === null ? 'left blank, assumed' : ''))} />
                      {c.quotes.some((q) => q.filled > 0) && <Row label="Blanks, at our guide price" cells={c.quotes.map((q) => (q.filled ? fmtInr(q.filled) : '–'))} />}
                      {c.quotes.some((q) => q.extras.length) && (
                        <Row label="Extra work they added" cells={c.quotes.map((q) => (q.extras.length ? `${fmtInr(q.extras.reduce((s, x) => s + x.amount, 0))}` : '–'))} titles={c.quotes.map((q) => q.extras.map((x) => x.item).join(', '))} />
                      )}
                    </tbody>
                    {GROUPS.filter((g) => c.items.some((x) => x.group === g)).map((g) => (
                      <tbody key={g} className="text-right font-mono">
                        <tr>
                          <th colSpan={cols + 2} scope="rowgroup" className="kicker pb-1 pt-4 text-left">
                            <span className="sticky left-0">{g}</span>
                          </th>
                        </tr>
                        {c.items
                          .filter((x) => x.group === g)
                          .map((x) => (
                            <tr key={x.id} className="border-t border-line/60 align-top">
                              <th scope="row" className="sticky left-0 max-w-28 bg-popover py-1.5 pr-3 text-left font-sans font-normal sm:max-w-none">{x.label}</th>
                              <td className="px-3 py-1.5 text-ink-3">{n0(x.amount)}</td>
                              {c.quotes.map((q, i) => {
                                const cell = q.cells[x.id]!;
                                const [word, color] = cell.flag ? FLAGS[cell.flag] : ['', ''];
                                return (
                                  <td key={quotes[i].id} className="px-3 py-1.5">
                                    {cell.amount !== null && cell.flag !== 'included' && n0(cell.amount)}
                                    {word && <span className={`block font-sans text-[11px] ${color}`}>{word}</span>}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                      </tbody>
                    ))}
                  </table>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  Every quote is worked out at our quantities, and a blank is filled with our guide price, so that a sheet with gaps does not look cheap. Prices of single items are before GST. Our guide leaves out fees and the reserve. High and low are against {cols >= 3 ? 'the middle of the quotes' : 'our guide'}, and only where the gap is big enough to matter.
                </p>

                <h3 className="kicker mt-5">What to ask</h3>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {c.quotes.map((q, i) => (
                    <div key={quotes[i].id} className="rounded-md border border-line p-3 text-xs leading-relaxed">
                      <p className="font-semibold">{q.quote.name}</p>
                      {q.ask.length ? (
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-2">
                          {q.ask.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-ink-2">Nothing stands out.</p>
                      )}
                      {q.quote.answers.some((x) => x.a) && (
                        <dl className="mt-2 space-y-1 border-t border-line/60 pt-2">
                          {q.quote.answers
                            .filter((x) => x.a)
                            .map((x) => (
                              <div key={x.q}>
                                <dt className="text-ink-3">{x.q}</dt>
                                <dd className="break-words">{x.a}</dd>
                              </div>
                            ))}
                        </dl>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-2">The lowest price is not always the best choice. See homes each contractor has finished, and speak to their owners, before you decide.</p>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

function Row({ label, guide, cells, titles }: { label: string; guide?: string; cells: string[]; titles?: string[] }) {
  return (
    <tr className="border-t border-line/60 text-ink-2">
      <th scope="row" className="sticky left-0 max-w-28 bg-popover py-1.5 pr-3 text-left font-sans font-normal sm:max-w-none">{label}</th>
      <td className="px-3 py-1.5 text-ink-3">{guide}</td>
      {cells.map((t, i) => (
        <td key={i} className="px-3 py-1.5">
          {t}
          {titles?.[i] && <span className="block break-words font-sans text-[11px] text-ink-3">{titles[i]}</span>}
        </td>
      ))}
    </tr>
  );
}
