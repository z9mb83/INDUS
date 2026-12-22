'use client';

import { useState } from 'react';
import type { Layout } from '@/lib/schema';
import { plotSize } from '@/lib/solver/geometry';
import PlanView from './PlanView';
import House3D from './landing/House3D';

/** Same proportions as PlanView's viewBox (8 ft margin each side), so the drawing fills its frame. */
const frame = (l: Layout) => {
  const { W, D } = plotSize(l.plot);
  return { aspectRatio: `${W + 16} / ${D + 16}` };
};

/** Hero drawing: a real plan produced by the solver at build time. */
export function HeroPlan({ layout, prompt, bare = false }: { layout: Layout; prompt: string; bare?: boolean }) {
  const [furniture, setFurniture] = useState(true);
  return (
    <figure className={bare ? '' : 'rounded-2xl border border-line bg-card p-3 shadow-[0_20px_60px_-30px_rgba(31,36,48,0.35)]'}>
      <div className="flex items-center justify-between px-1 pb-2">
        <figcaption className="truncate pr-3 text-xs text-ink-2">“{prompt}”</figcaption>
        <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] text-accent-2">{layout.scores.overall}/100</span>
      </div>
      <div className="paper w-full rounded-xl" style={frame(layout)}>
        <PlanView layout={layout} floor={0} showFurniture={furniture} />
      </div>
      <label className="mt-2 flex cursor-pointer items-center gap-1.5 px-1 text-xs text-ink-3">
        <input type="checkbox" checked={furniture} onChange={(e) => setFurniture(e.target.checked)} className="accent-[var(--c-accent)]" />
        Show furniture
      </label>
    </figure>
  );
}

/** The hero card: the same home as a 3D cut-away (default) or as the drawn plan. */
export function HeroHome({ layout, prompt }: { layout: Layout; prompt: string }) {
  const [view, setView] = useState<'3d' | 'plan'>('3d');
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <div className="inline-flex rounded-full border border-line bg-paper p-0.5 text-xs">
          {(
            [
              ['3d', '3D view'],
              ['plan', 'Plan'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={`rounded-full px-3 py-1 font-medium transition-colors ${view === k ? 'btn-lux' : 'text-ink-2 hover:text-ink'}`}>
              {label}
            </button>
          ))}
        </div>
        <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] text-accent-2">{layout.scores.overall}/100</span>
      </div>
      {view === '3d' ? (
        <figure>
          <figcaption className="truncate px-1 pb-1 text-xs text-ink-2">“{prompt}”</figcaption>
          <House3D layout={layout} className="w-full" />
        </figure>
      ) : (
        <HeroPlan layout={layout} prompt={prompt} bare />
      )}
    </div>
  );
}

/** Before / after a plain-English refinement. */
export function RefineDemo({ before, after, change }: { before: Layout; after: Layout; change: string }) {
  const [showAfter, setShowAfter] = useState(true);
  const lawn = (l: Layout) => Math.round(l.open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0));
  const shown = showAfter ? after : before;
  return (
    <div className="grid items-center gap-8 md:grid-cols-[1fr_1.1fr]">
      <div>
        <p className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.32em] text-accent"><span className="h-px w-8 bg-accent/50" />Refine</p>
        <h3 className="mt-6 font-display text-5xl leading-[1.02]">Change it <em className="glow-text pr-1">by asking.</em></h3>
        <p className="mt-6 text-lg leading-relaxed text-ink-2">
          Ask in plain English. The planning agent turns your words into changes and the solver redraws the house, keeping everything you did not ask to change.
          Every version is saved.
        </p>
        <div className="mt-6 inline-flex rounded-full border border-line bg-card p-1 text-sm">
          <button onClick={() => setShowAfter(false)} className={`rounded-full px-4 py-1.5 ${!showAfter ? 'bg-ink text-paper' : 'text-ink-2'}`}>
            Before
          </button>
          <button onClick={() => setShowAfter(true)} className={`rounded-full px-4 py-1.5 ${showAfter ? 'bg-ink text-paper' : 'text-ink-2'}`}>
            After “{change}”
          </button>
        </div>
        <dl className="mt-6 grid max-w-sm grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-line bg-card p-3">
            <dt className="text-xs text-ink-3">Lawn</dt>
            <dd className="font-mono text-lg">{lawn(shown)} sq ft</dd>
          </div>
          <div className="rounded-xl border border-line bg-card p-3">
            <dt className="text-xs text-ink-3">Score</dt>
            <dd className="font-mono text-lg">{shown.scores.overall}/100</dd>
          </div>
        </dl>
      </div>
      <div className="paper w-full rounded-2xl border border-line bg-card p-3" style={frame(shown)}>
        <PlanView layout={shown} floor={0} showFurniture />
      </div>
    </div>
  );
}
