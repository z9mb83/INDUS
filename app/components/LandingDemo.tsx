'use client';

import { useState } from 'react';
import type { Layout } from '@/lib/schema';
import { plotSize } from '@/lib/solver/geometry';
import PlanView from './PlanView';

/** Same proportions as PlanView's viewBox (8 ft margin each side), so the drawing fills its frame. */
const frame = (l: Layout) => {
  const { W, D } = plotSize(l.plot);
  return { aspectRatio: `${W + 16} / ${D + 16}` };
};

/** Hero drawing: a real plan produced by the solver at build time. */
export function HeroPlan({ layout, prompt }: { layout: Layout; prompt: string }) {
  const [furniture, setFurniture] = useState(true);
  return (
    <figure className="rounded-2xl border border-line bg-card p-3 shadow-[0_20px_60px_-30px_rgba(31,36,48,0.35)]">
      <div className="flex items-center justify-between px-1 pb-2">
        <figcaption className="truncate pr-3 text-xs text-ink-2">“{prompt}”</figcaption>
        <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] text-accent-2">{layout.scores.overall}/100</span>
      </div>
      <div className="w-full" style={frame(layout)}>
        <PlanView layout={layout} floor={0} showFurniture={furniture} />
      </div>
      <label className="mt-2 flex cursor-pointer items-center gap-1.5 px-1 text-xs text-ink-3">
        <input type="checkbox" checked={furniture} onChange={(e) => setFurniture(e.target.checked)} className="accent-[#5f7a68]" />
        Show furniture
      </label>
    </figure>
  );
}

/** Before / after a plain-English refinement. */
export function RefineDemo({ before, after, change }: { before: Layout; after: Layout; change: string }) {
  const [showAfter, setShowAfter] = useState(true);
  const lawn = (l: Layout) => Math.round(l.open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0));
  const shown = showAfter ? after : before;
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h2 className="font-display text-3xl tracking-tight">Change it by asking.</h2>
        <p className="mt-3 text-ink-2">
          Every plan can be refined in plain English. The planning agent turns your words into changes to the room graph, and the solver redraws the house, keeping
          everything you did not ask to change. Every version is saved, so you can step back at any time.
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
      <div className="w-full rounded-2xl border border-line bg-card p-3" style={frame(shown)}>
        <PlanView layout={shown} floor={0} showFurniture />
      </div>
    </div>
  );
}
