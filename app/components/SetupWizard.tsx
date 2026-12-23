'use client';

import { NumberInput } from './ui';
import { useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import type { Requirements } from '@/lib/schema';
import { parseHeuristic } from '@/lib/agents/heuristic';

export type Extra = 'pooja' | 'study' | 'store' | 'utility';
export interface Setup {
  width: number;
  depth: number;
  roadSide: 'N' | 'E' | 'S' | 'W';
  floors: number;
  bhk: number;
  extras: Extra[];
  cars: number;
  lawn: 'none' | 'small' | 'big';
  notes: string;
}

export const DEFAULT_SETUP: Setup = { width: 30, depth: 40, roadSide: 'E', floors: 1, bhk: 2, extras: [], cars: 1, lawn: 'small', notes: '' };

const EXTRA_LABEL: Record<Extra, string> = { pooja: 'Pooja room', study: 'Study', store: 'Store room', utility: 'Utility' };
const SIDE_NAME = { N: 'north', E: 'east', S: 'south', W: 'west' } as const;

/** The brief the agents read. Plot size and facing also go as form fields; the text carries rooms, parking, lawn and notes. */
export function briefFrom(s: Setup): string {
  const extras = s.extras.map((e) => EXTRA_LABEL[e].toLowerCase());
  const withExtras = extras.length ? ` with ${extras.length > 1 ? `${extras.slice(0, -1).join(', ')} and ${extras.at(-1)}` : extras[0]}` : '';
  const floors = s.floors > 1 ? `, G+${s.floors - 1}` : '';
  const parking = s.cars ? `${s.cars} car parking` : 'no car parking';
  const lawn = s.lawn === 'none' ? 'no lawn' : `${s.lawn} lawn`;
  const n = s.notes.trim();
  const notes = n ? `. ${n[0].toUpperCase()}${n.slice(1)}` : '';
  return `${s.width}x${s.depth} ${SIDE_NAME[s.roadSide]}-facing ${s.bhk}BHK${floors}${withExtras}, ${parking}, ${lawn}${notes}`;
}

/** Answers that would give back an existing plan, for editing plans made before the setup questions existed. */
export function setupFromRequirements(req: Requirements, notes = ''): Setup {
  const has = (t: string) => req.rooms.some((r) => r.type === t);
  return {
    width: req.plot.width,
    depth: req.plot.depth,
    roadSide: req.plot.roadSide,
    floors: req.plot.floors,
    bhk: Math.max(1, Math.min(5, req.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length)),
    extras: (['pooja', 'study', 'store', 'utility'] as Extra[]).filter((e) => has(e)),
    cars: req.parkingCars,
    lawn: req.lawn === 'none' ? 'none' : req.lawn === 'large' ? 'big' : 'small',
    notes,
  };
}

/**
 * Answers from a free-text prompt (the landing page examples): sizes, facing, rooms, parking and lawn fill the steps,
 * and only the parts the steps cannot hold (directions, adjacency, "attached", ...) stay as notes.
 */
export function setupFromPrompt(prompt: string, base: Setup = DEFAULT_SETUP): Setup {
  const req = parseHeuristic(prompt, { plot: { width: base.width, depth: base.depth, roadSide: base.roadSide, floors: base.floors }, vastu: 'off' });
  const covered = /\d+\s*[x×]\s*\d+|facing|bhk|parking|lawn|duplex|g\s*\+\s*\d|\bfloors?\b|pooja|study|store|utility/i;
  const keep = /separate|next to|away|near|attached|\bin (the )?(north|south|east|west)|corner|beside|facing the/i;
  const notes = prompt
    .split(/[,.;]+/)
    .map((x) => x.trim())
    .filter((x) => x && (!covered.test(x) || keep.test(x)))
    .join(', ');
  return setupFromRequirements(req, notes);
}

const SIZES: [number, number][] = [
  [30, 40],
  [30, 50],
  [40, 60],
  [50, 80],
  [60, 90],
];

const STEPS = ['Plot size', 'Road side', 'Floors', 'Rooms', 'Anything specific?'];

function Choice({ on, onClick, children, wide = false }: { on: boolean; onClick: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-xl border px-3 py-2.5 text-sm transition ${wide ? 'text-left' : ''} ${on ? 'border-accent bg-accent-soft text-ink shadow-sm' : 'border-line bg-card text-ink-2 hover:border-ink/30'}`}
    >
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-ink-2">{label}</p>
      {children}
    </div>
  );
}

/**
 * Step-by-step setup: plot size, road side, floors, rooms, then free text for anything specific.
 * Every step has a default, and "Generate" is available from the first step.
 */
export default function SetupWizard({
  value,
  onChange,
  onGenerate,
  onCancel,
  startStep = 0,
  editing = false,
  footer,
}: {
  value: Setup;
  onChange: (s: Setup) => void;
  onGenerate: () => void;
  onCancel?: () => void;
  startStep?: number;
  editing?: boolean;
  footer?: ReactNode;
}) {
  const [step, setStep] = useState(startStep);
  const widthRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Setup>) => onChange({ ...value, ...patch });
  const last = step === STEPS.length - 1;
  const customSize = !SIZES.some(([w, d]) => w === value.width && d === value.depth);

  return (
    <div className="flex max-h-full w-full max-w-md flex-col rounded-lg border border-line bg-card shadow-lg md:h-[36rem]">
      <div className="border-b border-line px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <p className="kicker">
            {editing ? 'Edit your brief' : 'New plan'} · step {step + 1} of {STEPS.length}
          </p>
          {onCancel && (
            <button onClick={onCancel} className="-my-1 -mr-2 rounded-md px-2 py-1.5 text-xs text-ink-3 hover:bg-paper-2 hover:text-ink">
              Cancel
            </button>
          )}
        </div>
        <div className="flex gap-1">
          {STEPS.map((s, i) => (
            <button key={s} onClick={() => setStep(i)} title={s} aria-label={`Go to ${s}`} aria-current={i === step ? 'step' : undefined} className="group flex h-7 flex-1 items-center rounded">
              <span className={`h-1.5 w-full rounded-full transition ${i <= step ? 'bg-accent' : 'bg-paper-2 group-hover:bg-line'}`} />
            </button>
          ))}
        </div>
        <h2 className="mt-1 font-display text-3xl tracking-tight">{STEPS[step]}</h2>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {step === 0 && (
          <>
            <p className="text-sm text-ink-2">Width is along the road (frontage), depth goes back from it, in feet.</p>
            <div className="grid grid-cols-3 gap-2">
              {SIZES.map(([w, d]) => (
                <Choice key={`${w}x${d}`} on={value.width === w && value.depth === d} onClick={() => set({ width: w, depth: d })}>
                  <span className="font-mono">
                    {w}×{d}
                  </span>
                  <span className="block text-[11px] text-ink-3">{w * d} sq ft</span>
                </Choice>
              ))}
              <Choice on={customSize} onClick={() => widthRef.current?.select()}>
                Custom
                <span className="block text-[11px] text-ink-3">any size</span>
              </Choice>
            </div>
            <div className="flex items-center gap-2">
              {(['width', 'depth'] as const).map((k) => (
                <label key={k} className="field flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1.5">
                  <span className="text-xs text-ink-3">{k === 'width' ? 'Width' : 'Depth'}</span>
                  <NumberInput inputRef={k === 'width' ? widthRef : undefined} value={value[k]} onChange={(n) => set({ [k]: n })} min={15} max={300} className="w-full min-w-0 bg-transparent text-right font-mono text-sm outline-none" />
                  <span className="text-xs text-ink-3">ft</span>
                </label>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <p className="text-sm text-ink-2">Which side of the plot faces the road? The main entry, lawn and parking go on that side.</p>
            <div className="mx-auto grid w-60 grid-cols-3 grid-rows-3 gap-2">
              {(['N', 'W', 'E', 'S'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => set({ roadSide: s })}
                  aria-pressed={value.roadSide === s}
                  className={`rounded-xl border py-3 text-sm font-medium transition ${s === 'N' ? 'col-start-2 row-start-1' : s === 'W' ? 'col-start-1 row-start-2' : s === 'E' ? 'col-start-3 row-start-2' : 'col-start-2 row-start-3'} ${value.roadSide === s ? 'border-accent bg-accent text-on-accent shadow-sm' : 'border-line bg-card text-ink-2 hover:border-ink/30'}`}
                >
                  {SIDE_NAME[s][0].toUpperCase() + SIDE_NAME[s].slice(1)}
                </button>
              ))}
              <div className="col-start-2 row-start-2 grid place-items-center rounded-lg border-2 border-dashed border-ink/25 text-[10px] text-ink-3">plot</div>
            </div>
          </>
        )}

        {step === 2 && (
          <div className="grid gap-2">
            {[
              [1, 'Ground only (G)', 'Single storey'],
              [2, 'G+1', 'Two floors with a staircase'],
              [3, 'G+2', 'Three floors'],
            ].map(([n, t, d]) => (
              <Choice key={n} wide on={value.floors === n} onClick={() => set({ floors: n as number })}>
                <span className="font-medium text-ink">{t}</span>
                <span className="block text-xs text-ink-3">{d}</span>
              </Choice>
            ))}
          </div>
        )}

        {step === 3 && (
          <>
            <Row label="Bedrooms">
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Choice key={n} on={value.bhk === n} onClick={() => set({ bhk: n })}>
                    {n} BHK
                  </Choice>
                ))}
              </div>
            </Row>
            <Row label="Extra rooms">
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(EXTRA_LABEL) as Extra[]).map((e) => {
                  const on = value.extras.includes(e);
                  return (
                    <button
                      key={e}
                      onClick={() => set({ extras: on ? value.extras.filter((x) => x !== e) : [...value.extras, e] })}
                      aria-pressed={on}
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs transition ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink/30'}`}
                    >
                      {on && <Check className="h-3 w-3 text-accent" />}
                      {EXTRA_LABEL[e]}
                    </button>
                  );
                })}
              </div>
            </Row>
            <Row label="Car parking">
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((n) => (
                  <Choice key={n} on={value.cars === n} onClick={() => set({ cars: n })}>
                    {n === 0 ? 'None' : `${n} car${n > 1 ? 's' : ''}`}
                  </Choice>
                ))}
              </div>
            </Row>
            <Row label="Lawn">
              <div className="grid grid-cols-3 gap-1.5">
                {(['none', 'small', 'big'] as const).map((l) => (
                  <Choice key={l} on={value.lawn === l} onClick={() => set({ lawn: l })}>
                    {l === 'none' ? 'No lawn' : l === 'small' ? 'Small' : 'Big'}
                  </Choice>
                ))}
              </div>
            </Row>
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-sm text-ink-2">Directions, rooms next to each other, sizes, anything else. Optional.</p>
            <textarea
              value={value.notes}
              onChange={(e) => set({ notes: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onGenerate();
              }}
              rows={4}
              autoFocus
              aria-label="Specific requirements"
              placeholder="e.g. kitchen in the south-east, master bedroom away from the road, attached bathrooms"
              className="w-full resize-none rounded-xl border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
            <div className="rounded-xl bg-paper-2 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
              <span className="font-medium text-ink">The agents will read: </span>
              {briefFrom(value)}
            </div>
          </>
        )}
        {step === 0 && footer}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
        <button onClick={() => setStep((s) => s - 1)} disabled={step === 0} className="inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 disabled:invisible">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="flex items-center gap-2">
          {!last && (
            <button onClick={onGenerate} className="rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-paper-2" title="Use the defaults for the remaining steps">
              Generate now
            </button>
          )}
          {last ? (
            <button onClick={onGenerate} className="inline-flex items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-medium text-on-accent shadow-sm hover:bg-accent-2">
              <Sparkles className="h-4 w-4" /> {editing ? 'Regenerate plan' : 'Generate plan'}
            </button>
          ) : (
            <button onClick={() => setStep((s) => s + 1)} className="inline-flex items-center gap-1 rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent shadow-sm hover:bg-accent-2">
              Next <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
