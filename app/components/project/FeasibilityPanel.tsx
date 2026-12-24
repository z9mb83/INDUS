'use client';

import { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { Citation } from '@/lib/schema';
import { fmtInr } from '@/lib/project/regs';
import { SQFT_PER_M2, type ProjectLayout } from '@/lib/project/types';

const sqft = (m2: number) => Math.round(m2 * SQFT_PER_M2).toLocaleString('en-IN');
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="py-1 pr-2 text-ink-2">{k}</td>
      <td className={`py-1 text-right font-mono ${strong ? 'font-semibold text-ink' : ''}`}>{v}</td>
    </tr>
  );
}

export default function FeasibilityPanel({ layout: l, citations, onSelectTower }: { layout: ProjectLayout; citations: Citation[]; onSelectTower?: (id: string) => void }) {
  const [openCite, setOpenCite] = useState<string | null>(null);
  const a = l.areas;
  const m = l.money;
  const fails = l.checks.filter((c) => !c.ok);
  const scores: [string, number][] = [
    ['Flat mix', l.scores.mix],
    ['FSI used', l.scores.fsi],
    ['Profit', l.scores.profit],
    ['Open space', l.scores.open],
  ];
  return (
    <div className="space-y-3">
      <section className="panel">
        <div className="flex items-end justify-between">
          <h2 className="kicker">{l.name} score</h2>
          <span className="font-display text-3xl leading-none">
            {Math.max(0, l.scores.overall)}
            <span className="text-base text-ink-3">/100</span>
          </span>
        </div>
        <p className="mt-1 text-xs text-ink-2">{l.strategy}</p>
        <div className="mt-3 space-y-2">
          {scores.map(([k, v]) => (
            <div key={k}>
              <div className="flex justify-between text-xs">
                <span className="text-ink-2">{k}</span>
                <span className="font-mono">{v}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-paper-2">
                <div className={`h-1.5 rounded-full ${v >= 80 ? 'bg-ok' : v >= 50 ? 'bg-warn' : 'bg-err'}`} style={{ width: `${Math.max(2, v)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2 className="kicker mb-2">
          Rule checks <span className="font-normal normal-case tracking-normal text-ink-3">· {fails.length ? `${fails.length} not met` : 'all met'}</span>
        </h2>
        <ul className="space-y-1.5">
          {l.checks.map((c) => (
            <li key={c.label} className="flex gap-2 text-xs">
              {c.ok ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-err" />}
              <span>
                <span className="font-medium">{c.label}</span>
                <span className="block text-ink-3">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2 className="kicker mb-2">
          Flats <span className="font-normal normal-case tracking-normal text-ink-3">· {a.totalFlats.toLocaleString('en-IN')} in {l.towers.length} towers</span>
        </h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-ink-3">
              <th className="pb-1 font-normal">Type</th>
              <th className="pb-1 text-right font-normal">Carpet</th>
              {!!a.balconySqft && <th className="pb-1 text-right font-normal">Balcony</th>}
              <th className="pb-1 text-right font-normal">Wanted</th>
              <th className="pb-1 text-right font-normal">Built</th>
            </tr>
          </thead>
          <tbody>
            {a.flats.map((f) => (
              <tr key={f.typeId} className="border-t border-line/60">
                <td className="py-1">{f.label}</td>
                <td className="py-1 text-right font-mono text-ink-2">{f.carpet.toLocaleString('en-IN')}</td>
                {!!a.balconySqft && <td className="py-1 text-right font-mono text-ink-2">{f.balcony ?? 0}</td>}
                <td className="py-1 text-right font-mono text-ink-2">{f.wanted}</td>
                <td className={`py-1 text-right font-mono ${f.built < f.wanted ? 'text-err' : ''}`}>{f.built}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-2 space-y-0.5">
          {l.towers.map((t) => (
            <li key={t.id}>
              <button onClick={() => onSelectTower?.(t.id)} className="flex w-full justify-between rounded px-1 py-0.5 text-left text-xs hover:bg-paper">
                <span>{t.label}</span>
                <span className="font-mono text-ink-3">
                  {Object.entries(t.perFloor)
                    .map(([id, n]) => `${n}×${a.flats.find((f) => f.typeId === id)?.label ?? id}`)
                    .join(' ')}{' '}
                  /floor
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2 className="kicker mb-2">Area statement</h2>
        <table className="w-full text-xs">
          <tbody>
            <Row k="Land" v={`${sqft(a.landM2)} sq ft · ${(a.landM2 / 4046.86).toFixed(2)} ac`} />
            <Row k="FSI allowed (base + premium)" v={`${sqft(a.permissibleFsiM2)} sq ft`} />
            <Row k="FSI proposed" v={`${sqft(a.proposedFsiM2)} sq ft · ${(a.proposedFsiM2 / a.landM2).toFixed(2)}`} strong />
            <Row k="Premium FSI used" v={`${sqft(a.premiumUsedM2)} sq ft`} />
            <Row k="Ground coverage" v={pct(a.coveragePct)} />
            <Row k="Open space (park)" v={`${sqft(a.openSpaceM2)} sq ft`} />
            <Row k="Carpet area (all flats)" v={`${Math.round(a.carpetSqft).toLocaleString('en-IN')} sq ft`} />
            {!!a.balconySqft && <Row k="Balconies (outside carpet and FSI)" v={`${Math.round(a.balconySqft).toLocaleString('en-IN')} sq ft`} />}
            <Row k="Saleable (super built-up)" v={`${Math.round(a.saleableSqft).toLocaleString('en-IN')} sq ft`} strong />
            <Row k="Parking needed" v={`${a.ecsRequired} cars`} />
            <Row k="Parking provided" v={`${a.ecsSurface} open · ${a.ecsStilt} stilt · ${a.ecsBasement} basement`} />
            {a.basementLevels > 0 && <Row k="Basement" v={`${a.basementLevels} level${a.basementLevels > 1 ? 's' : ''} · ${sqft(a.basementM2)} sq ft`} />}
            {a.suites && <Row k="Duplex suites" v={`${a.suites.count} × ${a.suites.carpet.toLocaleString('en-IN')} sq ft`} />}
            {a.commercial && (
              <>
                <Row k="Shops" v={`${a.commercial.shops} · ${Math.round(a.commercial.carpetSqft).toLocaleString('en-IN')} sq ft carpet`} />
                <Row k="Commercial share of FSI" v={`${a.commercial.sharePct.toFixed(1)}%`} />
                <Row k="Shop parking" v={`${a.commercial.ecsRequired} cars (in the total above)`} />
              </>
            )}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <div className="flex items-end justify-between">
          <h2 className="kicker">Money</h2>
          <span className={`font-display text-2xl leading-none ${m.profit < 0 ? 'text-err' : ''}`}>{fmtInr(m.profit)}</span>
        </div>
        <p className="mt-0.5 text-right text-[11px] text-ink-3">profit · {pct(m.margin)} margin</p>
        <table className="mt-2 w-full text-xs">
          <tbody>
            <Row k="Land" v={fmtInr(m.land)} />
            {m.breakdown.map((b) => (
              <Row key={b.label} k={b.label} v={fmtInr(b.amount)} />
            ))}
            {m.premiumFsi > 0 && <Row k="Premium FSI" v={fmtInr(m.premiumFsi)} />}
            <Row k="Approvals" v={fmtInr(m.approvals)} />
            <Row k="Design, marketing, finance" v={fmtInr(m.soft)} />
            <Row k="Total cost" v={fmtInr(m.totalCost)} strong />
            <Row k="Revenue" v={fmtInr(m.revenue)} strong />
            {m.shopRevenue > 0 && (
              <>
                <Row k="  from flats and suites" v={fmtInr(m.flatRevenue)} />
                <Row k="  from shops" v={fmtInr(m.shopRevenue)} />
              </>
            )}
            <Row k="Cost per saleable sq ft" v={`₹${Math.round(m.costPerSqft).toLocaleString('en-IN')}`} />
            <Row k={m.shopRevenue > 0 ? 'Break-even flat rate' : 'Break-even sale rate'} v={`₹${Math.round(m.breakEvenRate).toLocaleString('en-IN')}/sq ft`} strong />
          </tbody>
        </table>
        <div className="mt-3 grid grid-cols-3 gap-1 text-center text-[11px]">
          {m.sensitivity.map((s, k) => (
            <div key={s.label} className={`rounded-md border px-1 py-1.5 ${k === 1 ? 'border-accent bg-accent-soft' : 'border-line'}`}>
              <div className="text-ink-3">{s.label}</div>
              <div className="font-mono text-ink-2">₹{Math.round(s.saleRate).toLocaleString('en-IN')}</div>
              <div className={`font-mono font-semibold ${s.profit < 0 ? 'text-err' : 'text-ink'}`}>{fmtInr(s.profit)}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink-3">At your rates. GST, stamp duty, escalation and financing over time are not included.</p>
      </section>

      {citations.length > 0 && (
        <section className="panel">
          <h2 className="kicker mb-2">Rules applied</h2>
          <ol className="space-y-1">
            {citations.map((c, i) => (
              <li key={c.id} className="rounded-md bg-paper">
                <button onClick={() => setOpenCite(openCite === c.id ? null : c.id)} className="flex w-full items-start gap-2 px-2.5 py-1.5 text-left text-xs">
                  <span className="font-mono text-ink-3">[{i + 1}]</span>
                  <span className="flex-1">{c.title.split(' > ').pop()}</span>
                  <ChevronDown className={`mt-0.5 h-3 w-3 shrink-0 text-ink-3 transition ${openCite === c.id ? 'rotate-180' : ''}`} />
                </button>
                {openCite === c.id && <p className="px-2.5 pb-2 text-xs leading-relaxed text-ink-2">{c.text}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
