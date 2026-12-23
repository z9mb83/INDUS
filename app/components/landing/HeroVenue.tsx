'use client';

import { useState } from 'react';
import type { VenueLayout } from '@/lib/venue/layout';
import type { Furnished } from '@/lib/venue/furnish';
import Venue3D from '../venue/Venue3D';
import VenuePlan from '../venue/VenuePlan';

/** A real restaurant from the planner, as a 3D cut-away or the drawn plan. */
export default function HeroVenue({ layout, furnished }: { layout: VenueLayout; furnished: Furnished }) {
  const [view, setView] = useState<'3d' | 'plan'>('3d');
  return (
    <figure>
      <div className="mb-3 flex items-center justify-between gap-3">
        <figcaption className="text-left text-sm text-ink-2">
          {furnished.seats.placed} seats on a {layout.plot.W} × {layout.plot.D} ft plot
        </figcaption>
        <div className="inline-flex shrink-0 rounded-full border border-line bg-paper p-0.5 text-xs" role="group" aria-label="3D model or plan">
          {(
            [
              ['3d', '3D view'],
              ['plan', 'Plan'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={`rounded-full px-3 py-1.5 font-medium transition-colors ${view === k ? 'btn-lux' : 'text-ink-2 hover:text-ink'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === '3d' ? (
        <Venue3D layout={layout} furnished={furnished} runKey="hero" build={false} roadLabel="ROAD" />
      ) : (
        <div className="paper mx-auto max-w-2xl overflow-hidden rounded-xl">
          <VenuePlan layout={layout} furnished={furnished} guestSide="N" />
        </div>
      )}
    </figure>
  );
}
