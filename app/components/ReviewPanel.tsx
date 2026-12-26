'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Citation, Layout } from '@/lib/schema';

const SCORE_LABELS: [keyof Layout['scores'], string][] = [
  ['placement', 'Zoning & placement'],
  ['adjacency', 'Adjacency & access'],
  ['proportions', 'Sizes & proportions'],
  ['spaceUse', 'Space use'],
  ['daylight', 'Daylight'],
];

function tone(v: number) {
  return v >= 80 ? 'bg-ok' : v >= 60 ? 'bg-warn' : 'bg-err';
}

export default function ReviewPanel({ layout, citations, onHoverRoom, onSelectRoom, children }: { layout: Layout; citations: Citation[]; onHoverRoom: (id: string | null) => void; onSelectRoom?: (id: string) => void; /** Shown under the checks. */ children?: ReactNode }) {
  const [openCite, setOpenCite] = useState<string | null>(null);
  const issues = layout.issues.filter((i) => i.severity !== 'info');
  const notes = layout.issues.filter((i) => i.severity === 'info');
  const rooms = layout.floors.flatMap((f) => f.rooms.filter((r) => !r.id.includes('@')));
  const total = rooms.reduce((s, r) => s + r.area, 0);
  return (
    <div className="space-y-3">
      <section className="panel">
        <div className="flex items-end justify-between">
          <h2 className="kicker">{layout.name} score</h2>
          <span className="font-display text-3xl leading-none">
            {layout.scores.overall}
            <span className="text-base text-ink-3">/100</span>
          </span>
        </div>
        <div className="mt-3 space-y-2">
          {SCORE_LABELS.map(([k, label]) => [k, label, layout.scores[k]] as const).map(([k, label, v]) => v !== undefined && (
            <div key={k}>
              <div className="flex justify-between text-xs">
                <span className="text-ink-2">{label}</span>
                <span className="font-mono">{v}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-paper-2">
                <div className={`h-1.5 rounded-full ${tone(v)}`} style={{ width: `${v}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2 className="kicker mb-2">Checks {issues.length ? <span className="font-normal normal-case tracking-normal text-ink-3">· {issues.length} to review</span> : null}</h2>
        {issues.length === 0 ? (
          <p className="text-xs text-ok">All rule checks pass.</p>
        ) : (
          <ul className="space-y-1.5">
            {issues.map((i, k) => (
              <li
                key={k}
                onMouseEnter={() => onHoverRoom(i.rooms?.[0] ?? null)}
                onClick={() => i.rooms?.[0] && onSelectRoom?.(i.rooms[0])}
                onMouseLeave={() => onHoverRoom(null)}
                className={`rounded-md border-l-2 bg-paper px-2.5 py-1.5 text-xs leading-snug ${i.severity === 'error' ? 'border-err' : 'border-warn'}`}
              >
                {i.message}
              </li>
            ))}
          </ul>
        )}
        {notes.map((n, k) => (
          <p key={k} className="mt-1.5 text-xs text-ink-3">
            {n.message}
          </p>
        ))}
      </section>

      {children}

      <section className="panel">
        <h2 className="kicker mb-2">Rooms <span className="font-normal normal-case tracking-normal text-ink-3">· {Math.round(total)} sq ft</span></h2>
        <table className="w-full text-xs">
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id} onMouseEnter={() => onHoverRoom(r.id)} onMouseLeave={() => onHoverRoom(null)} onClick={() => onSelectRoom?.(r.id)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-paper">
                <td className="py-1 pr-2">{r.label}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-2">
                  {r.w.toFixed(1)}×{r.h.toFixed(1)}
                </td>
                <td className="py-1 text-right font-mono text-ink-3">{r.actualDirection}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
