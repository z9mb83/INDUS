'use client';

import { useMemo, useState, type ReactNode, useDeferredValue } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, RotateCcw, Sparkles } from 'lucide-react';
import { Choice, Field } from '../project/ProjectWizard';
import { seatsGuests } from '@/lib/venue/compact';
import { programFor } from '@/lib/venue/furnish';
import { briefSummary, lakh } from '@/lib/venue/program';
import { CUISINES, CUISINE_LABEL, VENUE_TYPES, VENUES, defaultBrief, type VenueBrief, type VenueType } from '@/lib/venue/types';

const STEPS = ['Site', 'Concept', 'Seating', 'Kitchen', 'Guests & parking', 'Money', 'Rules & anything specific'];
const SIDES = { N: 'North', E: 'East', S: 'South', W: 'West' } as const;
type Side = keyof typeof SIDES;
const ROAD_WIDTHS = [6, 9, 12, 18, 24, 30];
const SIZE_PRESETS: [string, number, number][] = [
  ['Kiosk', 12, 15],
  ['Small shop', 20, 40],
  ['Café', 30, 50],
  ['Restaurant', 65, 95],
  ['Large plot', 80, 120],
];
const CITIES = ['Generic India', 'Mumbai', 'Delhi', 'Bengaluru', 'Pune', 'Hyderabad', 'Chennai', 'Kolkata', 'Ahmedabad'];
const MIX_LABEL: Record<keyof VenueBrief['seating']['mix'], string> = { two: '2-seaters', four: '4-seaters', six: '6-seaters', booth: 'Booths', bar: 'Bar stools', high: 'High tables', communal: 'Communal' };
const SERVICE: [VenueBrief['concept']['service'], string][] = [
  ['table', 'Table service'],
  ['counter', 'Order at counter'],
  ['self', 'Self-service'],
  ['buffet', 'Buffet'],
  ['delivery', 'Delivery only'],
];
const HOURS: [VenueBrief['concept']['hours'][number], string][] = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
  ['all_day', 'All day'],
];

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink/30'}`}
    >
      {on && <Check className="h-3 w-3 text-accent" />}
      {children}
    </button>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-xs font-medium text-ink-2">{children}</p>;
}

function YesNo({ value, onChange, yes = 'Yes', no = 'No' }: { value: boolean; onChange: (v: boolean) => void; yes?: string; no?: string }) {
  return (
    <div className="flex gap-1.5">
      <Choice on={value} onClick={() => onChange(true)}>
        {yes}
      </Choice>
      <Choice on={!value} onClick={() => onChange(false)}>
        {no}
      </Choice>
    </div>
  );
}

/** A number, or an "automatic" choice (null): "as many as fit", "the legal minimum", "tell me". */
function AutoOr({ auto, value, onChange, fallback, field }: { auto: string; value: number | null; onChange: (n: number | null) => void; fallback: number; field: (v: number, set: (n: number) => void) => ReactNode }) {
  return (
    <div className="flex flex-wrap items-stretch gap-1.5">
      <Choice on={value === null} onClick={() => onChange(null)}>
        {auto}
      </Choice>
      <div className="min-w-[9rem] flex-1">{field(value ?? fallback, (n) => onChange(n))}</div>
    </div>
  );
}

/** Switch venue type: take that venue's typical concept, seating, kitchen and money; keep the site, rules and notes. */
export function withVenue(b: VenueBrief, venue: VenueType): VenueBrief {
  const d = defaultBrief(venue);
  return { ...d, site: b.site, rules: b.rules, notes: b.notes };
}

export default function VenueWizard({ value, onChange, onGenerate, onCancel, editing = false, footer }: { value: VenueBrief; onChange: (b: VenueBrief) => void; onGenerate: () => void; onCancel?: () => void; editing?: boolean; footer?: ReactNode }) {
  const [step, setStep] = useState(0);
  const b = value;
  // Follows a moment behind, so typing stays quick.
  const later = useDeferredValue(b);
  const pr = useMemo(() => programFor(later), [later]);
  const last = step === STEPS.length - 1;
  const set = <K extends keyof VenueBrief>(k: K, patch: Partial<VenueBrief[K]>) => onChange({ ...b, [k]: { ...(b[k] as object), ...patch } });
  const site = b.site;
  const c = b.concept;
  const se = b.seating;
  const k = b.kitchen;
  const g = b.guests;
  const m = b.money;
  const dines = VENUES[c.venue].sqftPerSeat[0] > 0 && c.service !== 'delivery';
  const mixTotal = Object.values(se.mix).reduce((s, n) => s + n, 0);
  const roadSides = site.roads.map((r) => r.side);

  return (
    <div className="flex max-h-full w-full max-w-xl flex-col rounded-lg border border-line bg-card shadow-lg md:h-[42rem]">
      <div className="border-b border-line px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <p className="kicker">
            {editing ? 'Edit the venue' : 'New venue'} · step {step + 1} of {STEPS.length}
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
            <div>
              <Label>Where</Label>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {(
                  [
                    ['plot', 'Standalone plot', 'Your own building, with room outside'],
                    ['space', 'Space in a building', 'A shop, a floor or a mall unit'],
                    ['builder_shop', 'Shop in an INDUS project', 'Coming later'],
                  ] as const
                ).map(([kind, t, d]) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={kind === 'builder_shop'}
                    onClick={() => set('site', { kind })}
                    aria-pressed={site.kind === kind}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${site.kind === kind ? 'border-accent bg-accent-soft text-ink shadow-sm' : 'border-line bg-card text-ink-2 hover:border-ink/30'}`}
                  >
                    <span className="font-medium text-ink">{t}</span>
                    <span className="block text-xs text-ink-3">{d}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>Size (frontage along the road × depth back from it)</Label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {SIZE_PRESETS.map(([t, w, d]) => (
                  <Choice key={t} on={site.width === w && site.depth === d} onClick={() => set('site', { width: w, depth: d })}>
                    <span className="text-xs font-medium">{t}</span>
                    <span className="block font-mono text-[10px] text-ink-3">
                      {w}×{d} ft
                    </span>
                  </Choice>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Frontage" suffix="ft" value={site.width} min={8} max={600} onChange={(n) => set('site', { width: Math.max(8, n) })} />
                <Field label="Depth" suffix="ft" value={site.depth} min={8} max={600} onChange={(n) => set('site', { depth: Math.max(8, n) })} />
              </div>
              <p className="mt-2 rounded-md bg-paper-2 px-3 py-2 font-mono text-xs text-ink-2">
                {(site.width * site.depth).toLocaleString('en-IN')} sq ft · {Math.round(site.width * site.depth * 0.0929).toLocaleString('en-IN')} m²
              </p>
            </div>
            <div>
              <Label>Roads touching it (the first is the main road)</Label>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(SIDES) as Side[]).map((s) => {
                  const idx = site.roads.findIndex((r) => r.side === s);
                  const on = idx >= 0;
                  return (
                    <button
                      key={s}
                      onClick={() => {
                        if (!on) set('site', { roads: [...site.roads, { side: s, width: 9 }] });
                        else if (idx > 0) {
                          const roads = site.roads.filter((r) => r.side !== s);
                          set('site', { roads, guestSide: roads.some((r) => r.side === site.guestSide) ? site.guestSide : roads[0].side });
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink/30'}`}
                    >
                      {on && <Check className="h-3 w-3 text-accent" />}
                      {SIDES[s]}
                      {idx === 0 && <span className="text-[10px] text-accent-2">· main</span>}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {ROAD_WIDTHS.map((w) => (
                  <Choice key={w} on={site.roads[0].width === w} onClick={() => set('site', { roads: [{ ...site.roads[0], width: w }, ...site.roads.slice(1)] })}>
                    <span className="font-mono text-xs">{w} m</span>
                  </Choice>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Guest entrance</Label>
                <div className="flex flex-wrap gap-1.5">
                  {roadSides.map((s) => (
                    <Choice key={s} on={site.guestSide === s} onClick={() => set('site', { guestSide: s })}>
                      {SIDES[s]}
                    </Choice>
                  ))}
                </div>
              </div>
              <div>
                <Label>Separate service entrance</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Choice on={site.serviceSide === null} onClick={() => set('site', { serviceSide: null })}>
                    Not possible
                  </Choice>
                  {(Object.keys(SIDES) as Side[])
                    .filter((s) => s !== site.guestSide)
                    .map((s) => (
                      <Choice key={s} on={site.serviceSide === s} onClick={() => set('site', { serviceSide: s })}>
                        {SIDES[s]}
                      </Choice>
                    ))}
                </div>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Floors</Label>
                <div className="flex gap-1.5">
                  {(['G', 'G+M', 'G+1'] as const).map((f) => (
                    <Choice key={f} on={site.floors === f} onClick={() => set('site', { floors: f })}>
                      {f === 'G' ? 'Ground' : f === 'G+M' ? 'G + mezzanine' : 'G + 1'}
                    </Choice>
                  ))}
                </div>
                {site.floors !== 'G' && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-ink-2">
                    Lift <YesNo value={site.lift} onChange={(lift) => set('site', { lift })} />
                  </div>
                )}
                {site.floors === 'G+1' && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-ink-2">
                    Second stair (fire exit) <YesNo value={site.fireStairs} onChange={(fireStairs) => set('site', { fireStairs })} />
                  </div>
                )}
              </div>
              <div>
                <Label>Ceiling height</Label>
                <Field label="Floor to ceiling" suffix="ft" value={site.ceilingFt} min={8} max={30} step={0.5} onChange={(n) => set('site', { ceilingFt: Math.max(8, n) })} />
                <p className="mt-1 text-[11px] text-ink-3">Drives the exhaust ducts, and whether a mezzanine fits (about 14 ft).</p>
              </div>
            </div>
            {site.kind === 'space' && (
              <div>
                <Label>Already in the space</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Toggle on={site.existing.gas} onClick={() => set('site', { existing: { ...site.existing, gas: !site.existing.gas } })}>
                    Gas line
                  </Toggle>
                  <Toggle on={site.existing.drain} onClick={() => set('site', { existing: { ...site.existing, drain: !site.existing.drain } })}>
                    Drain point
                  </Toggle>
                  <Toggle on={site.existing.exhaust} onClick={() => set('site', { existing: { ...site.existing, exhaust: !site.existing.exhaust } })}>
                    Exhaust shaft
                  </Toggle>
                </div>
              </div>
            )}
          </>
        )}

        {step === 0 && footer}
        {step === 1 && (
          <>
            <div>
              <Label>Venue type (fills in typical answers for the next steps)</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {VENUE_TYPES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!VENUES[v].first}
                    onClick={() => c.venue !== v && onChange(withVenue(b, v))}
                    aria-pressed={c.venue === v}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${c.venue === v ? 'border-accent bg-accent-soft text-ink shadow-sm' : 'border-line bg-card text-ink-2 hover:border-ink/30'}`}
                  >
                    <span className="font-medium text-ink">{VENUES[v].label}</span>
                    {!VENUES[v].first && <span className="ml-1.5 text-[10px] uppercase tracking-wider text-ink-3">later</span>}
                    <span className="block text-xs text-ink-3">{VENUES[v].blurb}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>Cuisine (pick any)</Label>
              <div className="flex flex-wrap gap-1.5">
                {CUISINES.map((cu) => {
                  const on = c.cuisines.includes(cu);
                  return (
                    <Toggle
                      key={cu}
                      on={on}
                      onClick={() => {
                        const cuisines = on ? c.cuisines.filter((x) => x !== cu) : [...c.cuisines, cu];
                        if (cuisines.length) set('concept', { cuisines });
                      }}
                    >
                      {CUISINE_LABEL[cu]}
                    </Toggle>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Food</Label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['veg', 'Veg only'],
                    ['nonveg', 'Non-veg'],
                    ['both', 'Both'],
                  ] as const
                ).map(([f, t]) => (
                  <Choice key={f} on={c.food === f} onClick={() => set('concept', { food: f })}>
                    {t}
                  </Choice>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.food === 'both' && (
                  <Toggle on={c.separateVegNonveg} onClick={() => set('concept', { separateVegNonveg: !c.separateVegNonveg })}>
                    Separate veg and non-veg kitchens
                  </Toggle>
                )}
                <Toggle on={c.jain} onClick={() => set('concept', { jain: !c.jain })}>
                  Jain kitchen
                </Toggle>
              </div>
            </div>
            <div>
              <Label>Service style</Label>
              <div className="flex flex-wrap gap-1.5">
                {SERVICE.map(([s, t]) => (
                  <Choice key={s} on={c.service === s} onClick={() => set('concept', { service: s })}>
                    {t}
                  </Choice>
                ))}
              </div>
            </div>
            <div>
              <Label>Hours</Label>
              <div className="flex flex-wrap gap-1.5">
                {HOURS.map(([h, t]) => {
                  const on = c.hours.includes(h);
                  return (
                    <Toggle
                      key={h}
                      on={on}
                      onClick={() => {
                        const hours = h === 'all_day' ? ['all_day' as const] : on ? c.hours.filter((x) => x !== h) : [...c.hours.filter((x) => x !== 'all_day'), h];
                        if (hours.length) set('concept', { hours });
                      }}
                    >
                      {t}
                    </Toggle>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Alcohol (adds a bar and the licence rules)</Label>
                <YesNo value={c.alcohol} onChange={(alcohol) => set('concept', { alcohol })} />
              </div>
              <div>
                <Label>Open (live) kitchen</Label>
                <YesNo value={c.openKitchen} onChange={(openKitchen) => set('concept', { openKitchen })} />
              </div>
            </div>
          </>
        )}

        {step === 2 &&
          (dines ? (
            <>
              <div>
                <Label>Seats</Label>
                <AutoOr auto="As many as fit" value={se.seats} fallback={pr.seatsFit || 40} onChange={(seats) => set('seating', { seats })} field={(v, s) => <Field label="Seats" value={v} max={2000} onChange={(n) => s(Math.round(n))} />} />
                <p className="mt-1.5 text-xs text-ink-3">About {pr.seatsFit} fit in this space with this kitchen. Wheelchair-accessible seating is always included.</p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-xs font-medium text-ink-2">
                    Seating mix <span className={`font-mono ${mixTotal === 100 ? 'text-ink-3' : 'text-warn'}`}>· {mixTotal}%</span>
                  </p>
                  <button onClick={() => set('seating', { mix: defaultBrief(c.venue).seating.mix })} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-3 hover:bg-paper-2 hover:text-ink">
                    <RotateCcw className="h-3 w-3" /> Typical
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(MIX_LABEL) as (keyof typeof MIX_LABEL)[]).map((key) => (
                    <Field key={key} label={MIX_LABEL[key]} suffix="%" value={se.mix[key]} max={100} step={5} onChange={(n) => set('seating', { mix: { ...se.mix, [key]: Math.round(n) } })} />
                  ))}
                </div>
                {mixTotal !== 100 && <p className="mt-1.5 text-xs text-warn">The mix adds up to {mixTotal}%; the seating agent will scale it to 100%.</p>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Private dining room</Label>
                  <YesNo value={se.privateDining.on} onChange={(on) => set('seating', { privateDining: { on, seats: on && !se.privateDining.seats ? 12 : se.privateDining.seats } })} />
                  {se.privateDining.on && (
                    <div className="mt-2">
                      <Field label="Seats" value={se.privateDining.seats} max={80} onChange={(n) => set('seating', { privateDining: { on: true, seats: Math.round(n) } })} />
                    </div>
                  )}
                </div>
                <div>
                  <Label>Outdoor seating{site.kind !== 'plot' ? ' (needs a plot)' : ''}</Label>
                  <YesNo value={se.outdoor.on} onChange={(on) => set('seating', { outdoor: { on, seats: on && !se.outdoor.seats ? 16 : se.outdoor.seats } })} />
                  {se.outdoor.on && (
                    <div className="mt-2">
                      <Field label="Seats" value={se.outdoor.seats} max={400} onChange={(n) => set('seating', { outdoor: { on: true, seats: Math.round(n) } })} />
                    </div>
                  )}
                </div>
                <div>
                  <Label>Waiting area</Label>
                  <YesNo value={se.waiting} onChange={(waiting) => set('seating', { waiting })} />
                </div>
                <div>
                  <Label>Table turns per meal</Label>
                  <Field label="Turns" value={se.turnsPerMeal} min={0.5} max={6} step={0.1} onChange={(n) => set('seating', { turnsPerMeal: Math.max(0.5, n) })} />
                </div>
              </div>
            </>
          ) : (
            <p className="rounded-lg bg-paper-2 px-4 py-3 text-sm text-ink-2">
              {c.service === 'delivery' ? 'Delivery only' : VENUES[c.venue].label}: no dining room to seat. The space goes to the kitchen, packing and rider waiting.
            </p>
          ))}

        {step === 3 && (
          <>
            <div>
              <Label>Kitchen type</Label>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {(
                  [
                    ['full', 'Full kitchen', 'Everything cooked here'],
                    ['finishing', 'Finishing kitchen', 'Food made elsewhere, finished here'],
                    ['central', 'Central kitchen', 'Supplies other outlets'],
                  ] as const
                ).map(([t, l, d]) => (
                  <Choice key={t} wide on={k.type === t} onClick={() => set('kitchen', { type: t })}>
                    <span className="font-medium text-ink">{l}</span>
                    <span className="block text-xs text-ink-3">{d}</span>
                  </Choice>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Menu size</Label>
                <div className="flex gap-1.5">
                  {(['small', 'medium', 'large'] as const).map((s) => (
                    <Choice key={s} on={k.menu === s} onClick={() => set('kitchen', { menu: s })}>
                      {s[0].toUpperCase() + s.slice(1)}
                    </Choice>
                  ))}
                </div>
                {k.menu !== 'small' && seatsGuests(b) && (
                  <div className="mt-2">
                    <Toggle on={k.keepMenu} onClick={() => set('kitchen', { keepMenu: !k.keepMenu })}>
                      Keep my {k.menu} menu
                    </Toggle>
                    <p className="mt-1.5 text-xs text-ink-3">In a small space, INDUS may shrink the menu and its staff to fit more seats. Keep it and fewer may fit.</p>
                  </div>
                )}
              </div>
              <div>
                <Label>Staff per shift</Label>
                <Field label="Staff" value={k.staffPerShift} min={1} max={200} onChange={(n) => set('kitchen', { staffPerShift: Math.max(1, Math.round(n)) })} />
              </div>
            </div>
            <div>
              <Label>Specialist equipment</Label>
              <div className="flex flex-wrap gap-1.5">
                <Toggle on={k.tandoor} onClick={() => set('kitchen', { tandoor: !k.tandoor })}>
                  Tandoor
                </Toggle>
                <Toggle on={k.bakery} onClick={() => set('kitchen', { bakery: !k.bakery })}>
                  In-house bakery
                </Toggle>
                <Toggle on={k.pizzaOven} onClick={() => set('kitchen', { pizzaOven: !k.pizzaOven })}>
                  Pizza oven
                </Toggle>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>Cold storage</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Choice on={k.coldStore === 'walk_in'} onClick={() => set('kitchen', { coldStore: 'walk_in' })}>
                    Walk-in room
                  </Choice>
                  <Choice on={k.coldStore === 'reach_in'} onClick={() => set('kitchen', { coldStore: 'reach_in' })}>
                    Reach-in fridges
                  </Choice>
                </div>
              </div>
              <div>
                <Label>Dishwashing</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Choice on={k.dishwash === 'machine'} onClick={() => set('kitchen', { dishwash: 'machine' })}>
                    Machine
                  </Choice>
                  <Choice on={k.dishwash === 'manual'} onClick={() => set('kitchen', { dishwash: 'manual' })}>
                    By hand
                  </Choice>
                </div>
              </div>
              <div>
                <Label>Gas</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Choice on={k.gas === 'lpg'} onClick={() => set('kitchen', { gas: 'lpg' })}>
                    LPG cylinders
                  </Choice>
                  <Choice on={k.gas === 'piped'} onClick={() => set('kitchen', { gas: 'piped' })}>
                    Piped gas
                  </Choice>
                </div>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Delivery (packing, pickup shelf, rider waiting)</Label>
                <YesNo value={k.delivery} onChange={(delivery) => set('kitchen', { delivery })} />
              </div>
              <div>
                <Label>Wet and dry garbage room</Label>
                <YesNo value={k.garbageRoom} onChange={(garbageRoom) => set('kitchen', { garbageRoom })} />
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <Label>Parking</Label>
              {site.kind !== 'plot' ? (
                <p className="rounded-lg bg-paper-2 px-3 py-2 text-xs text-ink-2">A space in a building uses the building&apos;s parking. INDUS notes it and does not draw it.</p>
              ) : (
                <>
                  <YesNo value={g.parking.on} onChange={(on) => set('guests', { parking: { ...g.parking, on } })} />
                  {g.parking.on ? (
                    <div className="mt-3 space-y-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <p className="mb-1 text-[11px] text-ink-3">Cars (usual minimum {pr.parking.carsMin})</p>
                          <AutoOr auto="Minimum" value={g.parking.cars} fallback={pr.parking.carsMin} onChange={(cars) => set('guests', { parking: { ...g.parking, cars } })} field={(v, s) => <Field label="Cars" value={v} max={500} onChange={(n) => s(Math.round(n))} />} />
                        </div>
                        <div>
                          <p className="mb-1 text-[11px] text-ink-3">Two-wheelers (usual minimum {pr.parking.twoWheelersMin})</p>
                          <AutoOr auto="Minimum" value={g.parking.twoWheelers} fallback={pr.parking.twoWheelersMin} onChange={(twoWheelers) => set('guests', { parking: { ...g.parking, twoWheelers } })} field={(v, s) => <Field label="Bikes" value={v} max={1000} onChange={(n) => s(Math.round(n))} />} />
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] text-ink-3">Where</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(['front', 'side', 'back', 'basement'] as const).map((w) => (
                            <Choice key={w} on={g.parking.where === w} onClick={() => set('guests', { parking: { ...g.parking, where: w } })}>
                              {w[0].toUpperCase() + w.slice(1)}
                            </Choice>
                          ))}
                        </div>
                      </div>
                      <Toggle on={g.parking.valet} onClick={() => set('guests', { parking: { ...g.parking, valet: !g.parking.valet } })}>
                        Valet drop-off
                      </Toggle>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-ink-3">{pr.parking.note}</p>
                  )}
                </>
              )}
            </div>
            {dines && (
              <div>
                <Label>Washrooms (from the seats)</Label>
                <p className="rounded-md bg-paper-2 px-3 py-2 font-mono text-xs text-ink-2">
                  Men {pr.washrooms.men} · women {pr.washrooms.women} · accessible {pr.washrooms.accessible} · staff {pr.washrooms.staff}
                </p>
              </div>
            )}
            <div>
              <Label>Extras</Label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['babyChanging', 'Baby changing'],
                    ['smoking', 'Smoking area'],
                    ['kidsPlay', "Kids' play corner"],
                    ['stage', 'Live music / stage'],
                    ['signage', 'Front signage'],
                    ['menuBoard', 'Outdoor menu board'],
                  ] as const
                ).map(([key, t]) => (
                  <Toggle key={key} on={g[key]} onClick={() => set('guests', { [key]: !g[key] })}>
                    {t}
                  </Toggle>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <div>
              <Label>Budget</Label>
              <AutoOr auto="Tell me what it costs" value={m.budget === null ? null : m.budget / 1e5} fallback={Math.round(pr.money.setup / 1e5)} onChange={(n) => set('money', { budget: n === null ? null : n * 1e5 })} field={(v, s) => <Field label="Budget" suffix="₹ lakh" value={v} step={5} onChange={s} />} />
            </div>
            <div>
              <Label>Fit-out level (equipment brands, finishes and furniture)</Label>
              <div className="flex flex-wrap gap-1.5">
                {(['economy', 'standard', 'premium'] as const).map((f) => (
                  <Choice key={f} on={m.fitout === f} onClick={() => set('money', { fitout: f })}>
                    {f[0].toUpperCase() + f.slice(1)}
                  </Choice>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field label="Average bill" suffix="₹/head" value={m.avgBill} step={50} max={20000} onChange={(n) => set('money', { avgBill: n })} />
              <Field label="Occupancy" suffix="%" value={m.occupancyPct} max={100} step={5} onChange={(n) => set('money', { occupancyPct: n })} />
              <Field label="Food cost" suffix="%" value={m.foodCostPct} max={100} onChange={(n) => set('money', { foodCostPct: n })} />
              <Field label="Staff (0 = estimate)" suffix="₹/mo" value={m.staffCostPerMonth} step={10000} onChange={(n) => set('money', { staffCostPerMonth: n })} />
            </div>
            <div>
              <Label>Rent</Label>
              <AutoOr auto="Owned, no rent" value={m.rentPerMonth} fallback={Math.round(site.width * site.depth * 80)} onChange={(rentPerMonth) => set('money', { rentPerMonth })} field={(v, s) => <Field label="Rent" suffix="₹/mo" value={v} step={5000} onChange={s} />} />
            </div>
            <div className="rounded-lg border border-line bg-paper px-3 py-2.5 text-xs text-ink-2">
              <p className="kicker mb-1.5">Estimate</p>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 font-mono">
                <dt>Kitchen and bar equipment</dt>
                <dd className="text-right">₹{lakh(pr.money.equipment)}</dd>
                <dt>Interiors and services</dt>
                <dd className="text-right">₹{lakh(pr.money.fitout)}</dd>
                <dt>Furniture</dt>
                <dd className="text-right">₹{lakh(pr.money.furniture)}</dd>
                <dt>Licences</dt>
                <dd className="text-right">₹{lakh(pr.money.licences)}</dd>
                <dt>Contingency (10%)</dt>
                <dd className="text-right">₹{lakh(pr.money.contingency)}</dd>
                <dt className="font-medium text-ink">Setup cost</dt>
                <dd className="text-right font-medium text-ink">₹{lakh(pr.money.setup)}</dd>
                <dt className="mt-1.5">Revenue a month ({pr.coversPerDay} {dines ? 'guests' : 'orders'} a day)</dt>
                <dd className="mt-1.5 text-right">₹{lakh(pr.money.revenue)}</dd>
                <dt>Running cost a month</dt>
                <dd className="text-right">₹{lakh(pr.money.running)}</dd>
                <dt className="font-medium text-ink">Profit a month</dt>
                <dd className={`text-right font-medium ${pr.money.profit >= 0 ? 'text-ink' : 'text-err'}`}>{pr.money.profit < 0 ? '−' : ''}₹{lakh(Math.abs(pr.money.profit))}</dd>
                <dt>Break-even</dt>
                <dd className="text-right">{pr.money.breakEvenPerDay ?? '—'} a day</dd>
                <dt>Payback</dt>
                <dd className="text-right">{pr.money.paybackMonths ? `${pr.money.paybackMonths} months` : 'not at these numbers'}</dd>
              </dl>
              <p className="mt-1.5 font-sans text-[11px] text-ink-3">Indicative, from typical rates. Change the numbers above to yours.</p>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <div>
              <Label>City or state (picks the local rules)</Label>
              <div className="flex flex-wrap gap-1.5">
                {CITIES.map((city) => (
                  <Choice key={city} on={b.rules.city === city} onClick={() => set('rules', { city })}>
                    {city}
                  </Choice>
                ))}
              </div>
            </div>
            <div>
              <Label>Vastu</Label>
              <div className="flex flex-wrap gap-1.5">
                {(['off', 'soft', 'strict'] as const).map((v) => (
                  <Choice key={v} on={b.rules.vastu === v} onClick={() => set('rules', { vastu: v })}>
                    {v === 'off' ? 'Off' : v === 'soft' ? 'Soft (where it costs nothing)' : 'Strict (burners south-east)'}
                  </Choice>
                ))}
              </div>
            </div>
            <div>
              <Label>Anything specific (optional)</Label>
              <textarea
                value={b.notes}
                onChange={(e) => onChange({ ...b, notes: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onGenerate();
                }}
                rows={3}
                aria-label="Anything specific"
                placeholder="e.g. dosa counter visible from the entrance, Jain kitchen separate, space for 2 delivery brands"
                className="w-full resize-none rounded-lg border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-accent"
              />
            </div>
            <div className="rounded-lg bg-paper-2 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
              <span className="font-medium text-ink">The agents will read: </span>
              {briefSummary(b, pr)}
            </div>
          </>
        )}
      </div>

      {/* Live estimate: changes as you type. */}
      <div className="border-t border-line bg-paper px-5 py-2 text-[11px] text-ink-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono">
          {dines && (
            <span>
              <span className="text-ink">{pr.seats}</span> seats{pr.seatsFit > pr.seats ? ` (${pr.seatsFit} fit)` : ''}
            </span>
          )}
          <span>
            kitchen <span className="text-ink">{pr.kitchen.toLocaleString('en-IN')}</span> sq ft
          </span>
          <span>
            setup <span className="text-ink">₹{lakh(pr.money.setup)}</span>
          </span>
          <span>payback {pr.money.paybackMonths ? <span className="text-ink">{pr.money.paybackMonths} mo</span> : '—'}</span>
        </div>
        {pr.warnings.length > 0 && (
          <p className="mt-0.5 flex items-start gap-1 text-warn" title={pr.warnings.join('\n')}>
            <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
            <span className="line-clamp-1">{pr.warnings[0]}</span>
            {pr.warnings.length > 1 && <span className="shrink-0">+{pr.warnings.length - 1}</span>}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
        <button onClick={() => setStep((s) => s - 1)} disabled={step === 0} className="inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 disabled:invisible">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="flex items-center gap-2">
          {!last && (
            <button onClick={onGenerate} className="rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-paper-2" title="Use the defaults for the remaining steps">
              Plan now
            </button>
          )}
          {last ? (
            <button onClick={onGenerate} className="inline-flex items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-medium text-on-accent shadow-sm hover:bg-accent-2">
              <Sparkles className="h-4 w-4" /> {editing ? 'Re-plan the venue' : 'Plan the venue'}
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
