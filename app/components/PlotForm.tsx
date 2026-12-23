import type { Side } from '@/lib/schema';

export interface FormState {
  width: number;
  depth: number;
  roadSide: Side;
  floors: number;
}

const ROAD: Record<Side, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };

/** The plot in a glance. It comes from the brief, so it is changed there, not here. */
export default function PlotSummary({ value }: { value: FormState }) {
  return (
    <div>
      <h2 className="kicker">Plot</h2>
      <p className="mt-1 font-display text-2xl leading-tight">
        {value.width} × {value.depth} ft
      </p>
      <p className="mt-0.5 text-xs text-ink-2">
        {Math.round(value.width * value.depth).toLocaleString('en-IN')} sq ft · road on the {ROAD[value.roadSide]} · {value.floors === 1 ? 'ground floor only' : `G+${value.floors - 1}`}
      </p>
    </div>
  );
}
