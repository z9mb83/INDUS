'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, RotateCcw, X } from 'lucide-react';
import type { Layout } from '@/lib/schema';
import { checkBudget, parseBudget, sayBudget } from '@/lib/cost/budget';
import { CITIES, CITY_IDS, estimate, estimateCsv, GROUPS, MAX_RATE, notIncluded, QUALITIES, shareOf, SMALL, SPREAD, type City, type Prices } from '@/lib/cost/estimate';
import { quoteCsv } from '@/lib/cost/quote';
import { paymentPlan, runsOutAt, type PaymentPlan } from '@/lib/cost/stages';
import { fmtInr } from '@/lib/project/regs';
import { downloadText } from './exporters';
import { usePrices } from './prices';
import QuotesDialog from './QuotesDialog';
import { NumberInput } from './ui';

const n0 = (n: number) => Math.round(n).toLocaleString('en-IN');

/** What the home would cost to build, by part; the full list opens over the page, with every rate open to change. */
export default function CostPanel({ layout, file, name, brief }: { layout: Layout; file: string; name?: string; brief?: string }) {
  const [prices, change] = usePrices();
  const dialog = useRef<HTMLDialogElement>(null);
  const e = useMemo(() => estimate(layout, prices), [layout, prices]);
  const plan = useMemo(() => paymentPlan(layout, e), [layout, e]);
  const [view, setView] = useState<'list' | 'plan'>('list');
  const [summary, setSummary] = useState<'idle' | 'busy' | 'failed'>('idle');
  const print = async () => {
    setSummary('busy');
    try {
      await (await import('./costSheet')).downloadCostSheet(layout, prices, { name, brief }, `${file}-cost.pdf`);
      setSummary('idle');
    } catch {
      setSummary('failed');
    }
  };
  const show = (v: typeof view) => {
    setView(v);
    dialog.current?.showModal();
  };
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
  const gst = (
    <div className="text-xs">
      <label className="tap flex cursor-pointer items-center gap-2 text-ink-2">
        <input type="checkbox" checked={!!prices.gst} onChange={(ev) => change({ ...prices, gst: ev.target.checked || undefined })} className="accent-[var(--c-accent)]" />
        Add GST{prices.gst ? ` (${e.lines.find((x) => x.id === 'gst')?.rate}%)` : ''}
      </label>
      <p className="mt-0.5 text-[11px] leading-snug text-ink-3">For a contractor who bills materials and labour together. Leave it off if you buy the materials yourself, or if your rates already include it.</p>
    </div>
  );
  const range = `${fmtInr(e.low)} to ${fmtInr(e.high)}`;

  return (
    <section className="panel">
      <div className="flex items-end justify-between gap-2">
        <h2 className="kicker">Cost to build</h2>
        <span className="font-display text-2xl leading-none">{fmtInr(e.total)}</span>
      </div>
      <p className="mt-1 text-xs text-ink-2">
        A guide: likely {range}. The house alone is about ₹{n0(e.perSqft)} per sq ft{prices.gst ? ' before GST' : ''}.
      </p>
      <div className="mt-3 space-y-2">
        {city}
        {finish}
        {gst}
      </div>
      <Budget layout={layout} prices={prices} onChange={change} />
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
      <button onClick={() => show('plan')} className="tap mt-3 w-full rounded-md border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-accent">
        See the payment plan
      </button>
      <button onClick={() => show('list')} className="tap mt-2 w-full rounded-md border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-accent">
        See the list and change rates{own ? ` (${own} yours)` : ''}
      </button>
      <button onClick={() => downloadText(quoteCsv(layout, prices, name), `${file}-quote-sheet.csv`, 'text/csv')} className="tap mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-accent">
        <Download className="h-3.5 w-3.5" /> Quote sheet for contractors
      </button>
      <p className="mt-1 text-[11px] leading-snug text-ink-3">The same list with the prices blank, to compare quotes fairly. Your rates and budget are not in it.</p>
      <QuotesDialog estimate={e} />
      <p className="mt-2 text-[11px] leading-snug text-ink-3">Not included: {notIncluded(prices.gst)}.</p>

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
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {city}
              {finish}
              <div className="sm:col-span-2">{gst}</div>
            </div>
            <div className="mt-3 flex rounded-md border border-line bg-card p-0.5" role="group" aria-label="What to show">
              {([['list', 'List and rates'], ['plan', 'Payment plan']] as const).map(([v, label]) => (
                <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`tap flex-1 rounded-md px-2 py-1 text-xs ${view === v ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                  {label}
                </button>
              ))}
            </div>
            {view === 'plan' ? <Plan plan={plan} total={e.total} gst={!!prices.gst} budget={prices.budget} /> : (<>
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
                      const amount = share ? shareOf(x.id) : `${n0(x.qty)} ${x.unit}`;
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
            </>)}
            <p className="mt-1 text-xs leading-relaxed text-ink-3">Not included: {notIncluded(prices.gst)}.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
            {own > 0 && (
              <button onClick={() => change({ ...prices, own: {} })} className="tap inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-ink-2 hover:bg-paper-2">
                <RotateCcw className="h-3.5 w-3.5" /> Undo my rates
              </button>
            )}
            <div className="ml-auto flex gap-2">
              <button onClick={() => downloadText(estimateCsv(e, prices, plan), `${file}-cost.csv`, 'text/csv')} className="tap inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs text-ink hover:border-accent">
                <Download className="h-3.5 w-3.5" /> Spreadsheet
              </button>
              <button onClick={print} disabled={summary === 'busy'} className="tap inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-ink/90 disabled:opacity-60">
                <FileText className="h-3.5 w-3.5" /> Summary PDF
              </button>
            </div>
            {summary === 'failed' && (
              <p role="alert" className="w-full text-right text-xs text-err">
                The summary could not be made. Try again, or use the spreadsheet.
              </p>
            )}
          </div>
        </div>
      </dialog>
    </section>
  );
}

/** How much is needed at each stage of the building work. */
function Plan({ plan, total, gst, budget }: { plan: PaymentPlan; total: number; gst: boolean; budget?: number }) {
  const end = budget ? runsOutAt(plan, budget) : -1;
  return (
    <>
      {budget && plan.stages.length > 0 && (
        <p className={`mt-3 text-xs leading-snug ${end >= 0 ? 'text-err' : 'text-ink-2'}`}>
          {end >= 0
            ? `Your budget of ${sayBudget(budget)} runs out during stage ${end + 1}, ${plan.stages[end].name.toLowerCase()}.`
            : budget < total
              ? `Your budget of ${sayBudget(budget)} covers every stage, but not all of the reserve.`
              : `Your budget of ${sayBudget(budget)} covers every stage and the reserve.`}
        </p>
      )}
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-popover text-left text-[11px] text-ink-3">
          <tr>
            <th className="py-2 font-normal">Stage</th>
            <th className="py-2 pl-3 text-right font-normal">Amount</th>
            <th className="py-2 pl-3 text-right font-normal">So far</th>
          </tr>
        </thead>
        <tbody>
          {plan.stages.map((s, i) => (
            <tr key={s.name} className="border-t border-line/60 align-top">
              <td className="py-2 pr-2">
                {i + 1}. {s.name}
                <span className="block text-[11px] leading-snug text-ink-3">{s.work}</span>
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-right font-mono">
                {fmtInr(s.amount)}
                <span className="block text-[11px] text-ink-3">{Math.round((100 * s.amount) / total)}%</span>
              </td>
              <td className={`whitespace-nowrap py-2 pl-3 text-right font-mono ${end >= 0 && i >= end ? 'text-err' : 'text-ink-2'}`}>{fmtInr(s.sofar)}</td>
            </tr>
          ))}
          {plan.reserve > 0 && (
            <tr className="border-t border-line/60 align-top">
              <td className="py-2 pr-2">
                Reserve for surprises
                <span className="block text-[11px] leading-snug text-ink-3">Keep it aside. It is not owed at any stage.</span>
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-right font-mono">
                {fmtInr(plan.reserve)}
                <span className="block text-[11px] text-ink-3">{Math.round((100 * plan.reserve) / total)}%</span>
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-right font-mono text-ink-2">{fmtInr(total)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-line font-semibold">
            <td className="py-2">Total</td>
            <td className="whitespace-nowrap py-2 pl-3 text-right font-mono">{fmtInr(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-xs leading-relaxed text-ink-2">
        Each amount is the cost of the work in that stage{gst ? ', with GST' : ''}. Contractors often ask for an advance; agree the stages in writing, and pay for each one once it is done and checked. A bank pays a home loan out in its own stages, after its own checks, so ask for its list before you sign.
      </p>
    </>
  );
}

/** What there is to spend: whether this home fits, and if not, what would bring it down. */
function Budget({ layout, prices, onChange }: { layout: Layout; prices: Prices; onChange: (p: Prices) => void }) {
  const { budget } = prices;
  const [text, setText] = useState('');
  useEffect(() => setText(budget ? sayBudget(budget) : ''), [budget]);
  const v = useMemo(() => (budget ? checkBudget(layout, prices, budget) : null), [layout, prices, budget]);
  const unclear = text.trim() !== '' && parseBudget(text) === null;
  const commit = () => {
    const n = parseBudget(text);
    if (n === null && text.trim() !== '') return; // left as typed, with the hint
    setText(n ? sayBudget(n) : '');
    if (n !== (budget ?? null)) onChange({ ...prices, budget: n ?? undefined });
  };
  return (
    <div className="mt-3 border-t border-line/60 pt-3 text-xs">
      <label className="flex items-center justify-between gap-2">
        <span className="shrink-0 text-ink-2">Your budget</span>
        <span className="field flex w-36 items-center rounded-md border border-line bg-card pl-2.5">
          <span className="text-ink-3">₹</span>
          <input
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            onBlur={commit}
            onKeyDown={(ev) => ev.key === 'Enter' && commit()}
            placeholder="60 lakh"
            aria-invalid={unclear}
            aria-describedby="budget-says"
            className="w-full min-w-0 bg-transparent px-1.5 py-1.5 text-right outline-none placeholder:text-ink-3"
          />
        </span>
      </label>
      <div id="budget-says" role="status">
        {unclear ? (
          <p className="mt-1.5 text-ink-3">Write it like 60 lakh or 1.2 crore.</p>
        ) : v?.state === 'fits' ? (
          <p className="mt-1.5 text-ok">Fits your budget, even if prices come out high.</p>
        ) : v?.state === 'tight' ? (
          <p className="mt-1.5 text-warn">Fits, with {fmtInr(v.left)} to spare. If prices come out high it could go over.</p>
        ) : v ? (
          <p className="mt-1.5 text-err">About {fmtInr(-v.left)} over your budget.</p>
        ) : null}
        {!unclear && v && v.state !== 'over' && !prices.gst && <p className="mt-1 text-[11px] leading-snug text-ink-3">GST is not counted in this.</p>}
      </div>
      {!unclear && v && v.savings.length > 0 && (
        <>
          <p className="mt-2 text-ink-2">What would bring it down:</p>
          <ul className="mt-1 divide-y divide-line/60">
            {v.savings.map((s) => {
              const finish = s.id === 'basic' || s.id === 'standard' ? s.id : null;
              return (
                <li key={s.id} className="py-1.5">
                  <div className="flex justify-between gap-2">
                    <span>
                      {s.label}
                      {s.enough && <span className="text-ok"> · enough</span>}
                    </span>
                    <span className="shrink-0 font-mono">−{fmtInr(s.saves)}</span>
                  </div>
                  {s.note && <p className="text-[11px] leading-snug text-ink-3">{s.note}</p>}
                  {finish && (
                    <button onClick={() => onChange({ ...prices, quality: finish })} className="tap text-[11px] text-accent-2 underline underline-offset-2">
                      Use this finish
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!v.savings.some((s) => s.enough) && (
            <p className="mt-1 text-ink-2">
              {v.lowest <= (budget ?? 0) ? `No one change is enough, but all of them together come to about ${fmtInr(v.lowest)}, inside your budget.` : `Even all of them together come to about ${fmtInr(v.lowest)}. This budget needs a smaller home: fewer rooms, or a smaller built-up area.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
