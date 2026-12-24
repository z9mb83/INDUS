'use client';

import { NumberInput } from '../ui';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { DEFAULT_AMENITIES, DEFAULT_BALCONY, DEFAULT_FLATS, DEFAULT_MONEY, DEFAULT_SHOPS, DEFAULT_SUITES, FLAT_PRESETS, GENERIC_INDIA } from '@/lib/project/regs';
import { M2_PER_ACRE, M_PER_FT, SQFT_PER_M2, type FlatType, type ParkingMode, type ProjectInput } from '@/lib/project/types';

export interface ProjectSetup {
  input: ProjectInput; // land in metres
  unit: 'm' | 'ft';
  byCount: boolean;
  notes: string;
}

export const DEFAULT_PROJECT: ProjectSetup = {
  input: {
    land: { width: 150, depth: 135, roads: [{ side: 'N', width: 18 }] },
    flats: DEFAULT_FLATS,
    amenities: DEFAULT_AMENITIES,
    parking: 'stilt+basement',
    rules: GENERIC_INDIA,
    money: DEFAULT_MONEY,
    balcony: DEFAULT_BALCONY,
  },
  unit: 'm',
  byCount: false,
  notes: '',
};

const STEPS = ['Land', 'Flat mix', 'Suites & shops', 'Amenities & parking', 'Money', 'Rules', 'Anything specific'];
const SIDES = { N: 'North', E: 'East', S: 'South', W: 'West' } as const;
const LAND_PRESETS: [number, number, number][] = [
  [1, 64, 63],
  [2.5, 100, 101],
  [5, 150, 135],
  [10, 210, 193],
];
const ROAD_WIDTHS = [9, 12, 18, 24, 30, 45];
const PARKING: [ParkingMode, string, string][] = [
  ['stilt+basement', 'Stilt + basement', 'Cars under the towers, the rest below ground'],
  ['basement', 'Basement only', 'All parking below ground; towers start at ground floor'],
  ['stilt', 'Stilt only', 'Cars under the towers, no digging'],
  ['surface', 'Open (surface) only', 'Cheapest; uses land near the gate'],
];

/** One line a person can read, also the brief shown in the conversation. */
export function setupSummary(s: ProjectSetup): string {
  const i = s.input;
  const acres = (i.land.width * i.land.depth) / M2_PER_ACRE;
  const dims = s.unit === 'ft' ? `${Math.round(i.land.width / M_PER_FT)} × ${Math.round(i.land.depth / M_PER_FT)} ft` : `${i.land.width} × ${i.land.depth} m`;
  const roads = i.land.roads.map((r) => `${r.width} m road on the ${SIDES[r.side].toLowerCase()}`).join(', ');
  const mix = i.flats.map((f) => `${s.byCount ? `${f.count ?? 0} × ` : `${f.share ?? 0}% `}${f.label} of ${f.carpet.toLocaleString('en-IN')} sq ft`).join(', ');
  const am = Object.entries(i.amenities)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(', ');
  const suites = i.suites?.perTower ? ` ${i.suites.perTower} duplex suites per tower of ${i.suites.carpet.toLocaleString('en-IN')} sq ft.` : '';
  const shops = i.shops?.on ? ` Shopping block, ${i.shops.sharePct}% of FSI, shops of ${i.shops.minShop}–${i.shops.maxShop} sq ft${i.shops.anchor ? ` and a ${i.shops.anchor.toLocaleString('en-IN')} sq ft anchor store` : ''}.` : '';
  return `${acres.toFixed(2)} acres (${dims}), ${roads}. ${mix}.${i.balcony ? ` Balconies ${i.balcony.depth} ft deep.` : ''}${suites}${shops}${i.floors ? ` ${i.floors} floors.` : ''}${i.towers ? ` ${i.towers} towers.` : ''} ${PARKING.find((p) => p[0] === i.parking)?.[1]} parking${am ? `; ${am}` : ''}. Sale rate ₹${i.money.saleRate.toLocaleString('en-IN')}/sq ft.${s.notes.trim() ? ` ${s.notes.trim()}` : ''}`;
}

export function Choice({ on, onClick, children, wide = false }: { on: boolean; onClick: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-lg border px-3 py-2 text-sm transition ${wide ? 'text-left' : ''} ${on ? 'border-accent bg-accent-soft text-ink shadow-sm' : 'border-line bg-card text-ink-2 hover:border-ink/30'}`}
    >
      {children}
    </button>
  );
}

export function Field({ label, suffix, value, onChange, step = 1, min = 0, max, wide }: { label: string; suffix?: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; wide?: boolean }) {
  return (
    <label className={`field flex items-center gap-1.5 rounded-md border border-line bg-paper px-2.5 py-1.5 ${wide ? 'col-span-2' : ''}`}>
      <span className="shrink-0 text-xs text-ink-3">{label}</span>
      <NumberInput value={value} onChange={onChange} min={min} max={max} step={step} className="w-full min-w-0 bg-transparent text-right font-mono text-sm outline-none" />
      {suffix && <span className="shrink-0 text-xs text-ink-3">{suffix}</span>}
    </label>
  );
}

export default function ProjectWizard({ value, onChange, onGenerate, onCancel, editing = false, footer }: { value: ProjectSetup; onChange: (s: ProjectSetup) => void; onGenerate: () => void; onCancel?: () => void; editing?: boolean; footer?: ReactNode }) {
  const [step, setStep] = useState(0);
  const i = value.input;
  const setIn = (patch: Partial<ProjectInput>) => onChange({ ...value, input: { ...i, ...patch } });
  const last = step === STEPS.length - 1;
  const u = value.unit === 'ft' ? M_PER_FT : 1;
  const landM2 = i.land.width * i.land.depth;
  const main = i.land.roads[0];

  const setFlat = (k: number, patch: Partial<FlatType>) => setIn({ flats: i.flats.map((f, j) => (j === k ? { ...f, ...patch } : f)) });
  const setByCount = (byCount: boolean) =>
    onChange({
      ...value,
      byCount,
      input: { ...i, flats: i.flats.map((f) => (byCount ? { ...f, share: undefined, count: f.count ?? Math.round((f.share ?? 50) * 2) } : { ...f, count: undefined, share: f.share ?? 50 })) },
    });

  return (
    <div className="flex max-h-full w-full max-w-xl flex-col rounded-lg border border-line bg-card shadow-lg md:h-[40rem]">
      <div className="border-b border-line px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <p className="kicker">
            {editing ? 'Edit the project' : 'New project'} · step {step + 1} of {STEPS.length}
          </p>
          {onCancel && (
            <button onClick={onCancel} className="-my-1 -mr-2 rounded-md px-2 py-1.5 text-xs text-ink-3 hover:bg-paper-2 hover:text-ink">
              Cancel
            </button>
          )}
        </div>
        <div className="flex gap-1">
          {STEPS.map((s, k) => (
            <button key={s} onClick={() => setStep(k)} title={s} aria-label={`Go to ${s}`} aria-current={k === step ? 'step' : undefined} className="group flex h-7 flex-1 items-center rounded">
              <span className={`h-1.5 w-full rounded-full transition ${k <= step ? 'bg-accent' : 'bg-paper-2 group-hover:bg-line'}`} />
            </button>
          ))}
        </div>
        <h2 className="mt-1 font-display text-3xl tracking-tight">{STEPS[step]}</h2>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {step === 0 && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-sm text-ink-2">Frontage runs along the main road, depth goes back from it.</p>
              <div className="flex rounded-md border border-line bg-card p-0.5 text-xs">
                {(['m', 'ft'] as const).map((k) => (
                  <button key={k} onClick={() => onChange({ ...value, unit: k })} aria-pressed={value.unit === k} className={`rounded px-2.5 py-1.5 ${value.unit === k ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                    {k === 'm' ? 'metres' : 'feet'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LAND_PRESETS.map(([ac, w, d]) => (
                <Choice key={ac} on={i.land.width === w && i.land.depth === d} onClick={() => setIn({ land: { ...i.land, width: w, depth: d } })}>
                  <span className="font-medium">{ac} acre{ac > 1 ? 's' : ''}</span>
                  <span className="block font-mono text-[11px] text-ink-3">{value.unit === 'ft' ? `${Math.round(w / M_PER_FT)}×${Math.round(d / M_PER_FT)} ft` : `${w}×${d} m`}</span>
                </Choice>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Frontage" suffix={value.unit} value={Math.round((i.land.width / u) * 10) / 10} onChange={(n) => setIn({ land: { ...i.land, width: Math.max(20, Math.min(2000, n * u)) } })} />
              <Field label="Depth" suffix={value.unit} value={Math.round((i.land.depth / u) * 10) / 10} onChange={(n) => setIn({ land: { ...i.land, depth: Math.max(20, Math.min(2000, n * u)) } })} />
            </div>
            <p className="rounded-md bg-paper-2 px-3 py-2 font-mono text-xs text-ink-2">
              {(landM2 / M2_PER_ACRE).toFixed(2)} acres · {Math.round(landM2 * SQFT_PER_M2).toLocaleString('en-IN')} sq ft · {Math.round(landM2).toLocaleString('en-IN')} m²
            </p>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Roads touching the land (tap to add a corner road; the first is the main entry)</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(SIDES) as (keyof typeof SIDES)[]).map((s) => {
                  const idx = i.land.roads.findIndex((r) => r.side === s);
                  const on = idx >= 0;
                  return (
                    <button
                      key={s}
                      onClick={() => {
                        if (!on) setIn({ land: { ...i.land, roads: [...i.land.roads, { side: s, width: 12 }] } });
                        else if (idx > 0) setIn({ land: { ...i.land, roads: i.land.roads.filter((r) => r.side !== s) } });
                      }}
                      onDoubleClick={() => on && setIn({ land: { ...i.land, roads: [i.land.roads[idx], ...i.land.roads.filter((_, k) => k !== idx)] } })}
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink/30'}`}
                      title={on && idx > 0 ? 'Tap to remove, double-tap to make it the main entry' : undefined}
                    >
                      {on && <Check className="h-3 w-3 text-accent" />}
                      {SIDES[s]}
                      {idx === 0 && <span className="text-[10px] text-accent-2">· main</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Main road width</p>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {ROAD_WIDTHS.map((w) => (
                  <Choice key={w} on={main.width === w} onClick={() => setIn({ land: { ...i.land, roads: [{ ...main, width: w }, ...i.land.roads.slice(1)] } })}>
                    <span className="font-mono text-xs">{w} m</span>
                  </Choice>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-sm text-ink-2">Which flats, how big (RERA carpet), and how many.</p>
              <div className="flex rounded-md border border-line bg-card p-0.5 text-xs">
                <button onClick={() => setByCount(false)} className={`rounded px-2 py-0.5 ${!value.byCount ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                  % share
                </button>
                <button onClick={() => setByCount(true)} className={`rounded px-2 py-0.5 ${value.byCount ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                  exact count
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {i.flats.map((f, k) => (
                <div key={k} className="grid grid-cols-[7.5rem_1fr_1fr_auto] items-center gap-1.5">
                  <select
                    value={FLAT_PRESETS.find((p) => p.label === f.label)?.label ?? f.label}
                    onChange={(e) => {
                      const p = FLAT_PRESETS.find((x) => x.label === e.target.value)!;
                      setFlat(k, { label: p.label, bhk: p.bhk, carpet: p.carpet, id: `${p.label.toLowerCase()}-${k}` });
                    }}
                    className="rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none"
                  >
                    {FLAT_PRESETS.map((p) => (
                      <option key={p.label}>{p.label}</option>
                    ))}
                  </select>
                  <Field label="Carpet" suffix="sq ft" value={f.carpet} min={250} max={8000} step={25} onChange={(n) => setFlat(k, { carpet: n })} />
                  {value.byCount ? (
                    <Field label="Flats" value={f.count ?? 0} max={5000} onChange={(n) => setFlat(k, { count: Math.round(n) })} />
                  ) : (
                    <Field label="Share" suffix="%" value={f.share ?? 0} max={100} onChange={(n) => setFlat(k, { share: n })} />
                  )}
                  <button onClick={() => i.flats.length > 1 && setIn({ flats: i.flats.filter((_, j) => j !== k) })} disabled={i.flats.length <= 1} className="p-1.5 text-ink-3 hover:text-err disabled:opacity-30" aria-label={`Remove ${f.label}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            {i.flats.length < 8 && (
              <button
                onClick={() => {
                  const used = new Set(i.flats.map((f) => f.label));
                  const p = FLAT_PRESETS.find((x) => !used.has(x.label)) ?? FLAT_PRESETS[2];
                  setIn({ flats: [...i.flats, { id: `${p.label.toLowerCase()}-${i.flats.length}`, label: p.label, bhk: p.bhk, carpet: p.carpet, ...(value.byCount ? { count: 40 } : { share: 20 }) }] });
                }}
                className="inline-flex items-center gap-1 rounded-md border border-dashed border-line px-3 py-1.5 text-xs text-ink-2 hover:border-accent hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" /> Add a flat type
              </button>
            )}
            {!value.byCount && <p className="text-xs text-ink-3">With shares, INDUS fits as many flats as the FSI allows in this mix.</p>}
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Balconies</p>
              <div className="flex flex-wrap gap-1.5">
                <Choice on={!i.balcony} onClick={() => setIn({ balcony: undefined })}>
                  None
                </Choice>
                {[4, 5, 6].map((d) => (
                  <Choice key={d} on={i.balcony?.depth === d} onClick={() => setIn({ balcony: { depth: d } })}>
                    {d} ft deep
                  </Choice>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-ink-3">One off the living room, and one off the master bedroom from 3BHK up. Kept outside carpet area and FSI, with their own building cost. If your city lets them hang over the setback, set how far in the Rules step.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-2">Floors</p>
                <div className="flex gap-1.5">
                  <Choice on={!i.floors} onClick={() => setIn({ floors: undefined })}>
                    INDUS decides
                  </Choice>
                  <Field label="" value={i.floors ?? 15} min={2} max={80} onChange={(n) => setIn({ floors: Math.round(n) })} />
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-2">Towers</p>
                <div className="flex gap-1.5">
                  <Choice on={!i.towers} onClick={() => setIn({ towers: undefined })}>
                    INDUS decides
                  </Choice>
                  <Field label="" value={i.towers ?? 3} min={1} max={40} onChange={(n) => setIn({ towers: Math.round(n) })} />
                </div>
              </div>
            </div>
          </>
        )}

        {step === 2 &&
          (() => {
            const su = i.suites ?? DEFAULT_SUITES;
            const sh = i.shops ?? DEFAULT_SHOPS;
            return (
              <>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-2">Duplex suites on the top two floors of each tower</p>
                  <div className="flex flex-wrap gap-1.5">
                    {([0, 2, 4] as const).map((n) => (
                      <Choice key={n} on={su.perTower === n} onClick={() => setIn({ suites: { ...su, perTower: n } })}>
                        {n === 0 ? 'None' : `${n} per tower`}
                      </Choice>
                    ))}
                  </div>
                  {su.perTower > 0 && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <Field label="Size" suffix="sq ft" value={su.carpet} min={1500} max={12000} step={100} onChange={(n) => setIn({ suites: { ...su, carpet: n } })} />
                      <Field label="Bedrooms" value={su.bhk} min={3} max={6} onChange={(n) => setIn({ suites: { ...su, bhk: Math.round(n) } })} />
                      <Field label="Price above flats" suffix="%" value={su.premiumPct} max={100} onChange={(n) => setIn({ suites: { ...su, premiumPct: n } })} />
                    </div>
                  )}
                  <p className="mt-1.5 text-xs text-ink-3">Each suite joins corner flats on both levels and gets its own stair. Towers need at least 5 floors.</p>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-2">Shopping block at the road front</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Choice on={!sh.on} onClick={() => setIn({ shops: { ...sh, on: false } })}>
                      No shops
                    </Choice>
                    <Choice on={sh.on} onClick={() => setIn({ shops: { ...sh, on: true } })}>
                      Add a shopping block
                    </Choice>
                  </div>
                  {sh.on && (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs text-ink-2">Floors</span>
                        {[1, 2, 3].map((n) => (
                          <Choice key={n} on={sh.floors === n} onClick={() => setIn({ shops: { ...sh, floors: n } })}>
                            {n === 1 ? 'G' : `G+${n - 1}`}
                          </Choice>
                        ))}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <Field label="Share of total FSI" suffix="%" value={sh.sharePct} max={40} onChange={(n) => setIn({ shops: { ...sh, sharePct: n } })} />
                        <Field label="Anchor store (0 = none)" suffix="sq ft" value={sh.anchor} max={60000} step={500} onChange={(n) => setIn({ shops: { ...sh, anchor: n } })} />
                        <Field label="Smallest shop" suffix="sq ft" value={sh.minShop} min={100} max={5000} step={25} onChange={(n) => setIn({ shops: { ...sh, minShop: n, maxShop: Math.max(n, sh.maxShop) } })} />
                        <Field label="Largest shop" suffix="sq ft" value={sh.maxShop} min={100} max={10000} step={25} onChange={(n) => setIn({ shops: { ...sh, maxShop: Math.max(n, sh.minShop) } })} />
                        <Field label="Shop sale rate" suffix="₹/sq ft" value={sh.saleRate} step={250} onChange={(n) => setIn({ shops: { ...sh, saleRate: n } })} />
                        <Field label="Shop build rate" suffix="₹/sq ft" value={sh.buildRate} step={50} onChange={(n) => setIn({ shops: { ...sh, buildRate: n } })} />
                      </div>
                      <p className="mt-1.5 text-xs text-ink-3">Shops face the main road with customer parking in front and their own gate; residents drive past to their own entrance. All shops are sold.</p>
                    </>
                  )}
                </div>
              </>
            );
          })()}

        {step === 3 && (
          <>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Amenities</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['clubhouse', 'Clubhouse'],
                    ['pool', 'Swimming pool'],
                    ['park', 'Central park'],
                    ['play', "Kids' play area"],
                    ['jogging', 'Jogging track'],
                  ] as const
                ).map(([k, label]) => {
                  const on = i.amenities[k];
                  return (
                    <button
                      key={k}
                      onClick={() => setIn({ amenities: { ...i.amenities, [k]: !on } })}
                      aria-pressed={on}
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2 hover:border-ink/30'}`}
                    >
                      {on && <Check className="h-3 w-3 text-accent" />}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">Parking</p>
              <div className="grid gap-1.5">
                {PARKING.map(([k, t, d]) => (
                  <Choice key={k} wide on={i.parking === k} onClick={() => setIn({ parking: k })}>
                    <span className="font-medium text-ink">{t}</span>
                    <span className="block text-xs text-ink-3">{d}</span>
                  </Choice>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-sm text-ink-2">Your rates, in rupees. INDUS never guesses market prices; change these to your city.</p>
            <div className="grid grid-cols-2 gap-2">
              <Field wide label="Sale rate (super built-up)" suffix="₹/sq ft" value={i.money.saleRate} step={100} onChange={(n) => setIn({ money: { ...i.money, saleRate: n } })} />
              <Field label="Land" suffix="₹/sq ft" value={i.money.landRate} step={100} onChange={(n) => setIn({ money: { ...i.money, landRate: n } })} />
              <Field label="Towers" suffix="₹/sq ft" value={i.money.buildRate} step={50} onChange={(n) => setIn({ money: { ...i.money, buildRate: n } })} />
              <Field label="Basement/stilt" suffix="₹/sq ft" value={i.money.basementRate} step={50} onChange={(n) => setIn({ money: { ...i.money, basementRate: n } })} />
              <Field label="Clubhouse" suffix="₹/sq ft" value={i.money.clubRate} step={50} onChange={(n) => setIn({ money: { ...i.money, clubRate: n } })} />
              <Field label="Site works" suffix="₹/sq ft land" value={i.money.siteRate} step={25} onChange={(n) => setIn({ money: { ...i.money, siteRate: n } })} />
              <Field label="Premium FSI" suffix="₹/sq ft" value={i.money.premiumRate} step={100} onChange={(n) => setIn({ money: { ...i.money, premiumRate: n } })} />
              <Field label="Parking sold" suffix="₹/car" value={i.money.parkingPrice} step={50000} onChange={(n) => setIn({ money: { ...i.money, parkingPrice: n } })} />
              <Field label="Approvals" suffix="% of build" value={i.money.approvalsPct} max={30} step={0.5} onChange={(n) => setIn({ money: { ...i.money, approvalsPct: n } })} />
              <Field wide label="Design, marketing, finance" suffix="% of build" value={i.money.softPct} max={40} step={0.5} onChange={(n) => setIn({ money: { ...i.money, softPct: n } })} />
            </div>
            <p className="rounded-md bg-paper-2 px-3 py-2 text-xs text-ink-2">
              Land cost at this rate: <span className="font-mono">₹{((landM2 * SQFT_PER_M2 * i.money.landRate) / 1e7).toFixed(2)} Cr</span>
            </p>
          </>
        )}

        {step === 5 && (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-ink-2">Generic India defaults (NBC 2016 and the Model Building Bye-Laws). Change them to your city&apos;s rules.</p>
              <button onClick={() => setIn({ rules: GENERIC_INDIA })} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-3 hover:bg-paper-2 hover:text-ink">
                <RotateCcw className="h-3 w-3" /> Defaults
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Base FSI" value={i.rules.baseFsi} step={0.05} min={0.2} max={10} onChange={(n) => setIn({ rules: { ...i.rules, baseFsi: n } })} />
              <Field label="Premium FSI" value={i.rules.premiumFsi} step={0.05} max={10} onChange={(n) => setIn({ rules: { ...i.rules, premiumFsi: n } })} />
              <Field label="Ground coverage" suffix="%" value={Math.round(i.rules.maxCoverage * 100)} min={5} max={80} onChange={(n) => setIn({ rules: { ...i.rules, maxCoverage: n / 100 } })} />
              <Field label="Max height" suffix="m" value={i.rules.maxHeight} min={10} max={250} onChange={(n) => setIn({ rules: { ...i.rules, maxHeight: n } })} />
              <Field label="Floor to floor" suffix="m" value={i.rules.floorHeight} step={0.05} min={2.8} max={4.5} onChange={(n) => setIn({ rules: { ...i.rules, floorHeight: n } })} />
              <Field label="Open space" suffix="% of land" value={i.rules.openSpacePct} max={40} onChange={(n) => setIn({ rules: { ...i.rules, openSpacePct: n } })} />
              <Field label="Visitor parking" suffix="%" value={i.rules.visitorPct} max={30} onChange={(n) => setIn({ rules: { ...i.rules, visitorPct: n } })} />
              <Field label="Basements up to" value={i.rules.maxBasements} max={5} onChange={(n) => setIn({ rules: { ...i.rules, maxBasements: Math.round(n) } })} />
              <Field label="Gap between towers ≥" suffix="m" value={i.rules.minTowerGap} min={3} max={30} onChange={(n) => setIn({ rules: { ...i.rules, minTowerGap: n } })} />
              <Field label="Balcony over setback" suffix="m" value={i.rules.balconyOver ?? 0} max={2} step={0.1} onChange={(n) => setIn({ rules: { ...i.rules, balconyOver: n } })} />
              <Field label="Fire road" suffix="m" value={i.rules.fireRoad} min={3.5} max={12} step={0.5} onChange={(n) => setIn({ rules: { ...i.rules, fireRoad: n } })} />
              <Field label="Built-up ÷ carpet" value={i.rules.wallFactor} min={1} max={1.5} step={0.01} onChange={(n) => setIn({ rules: { ...i.rules, wallFactor: n } })} />
              <Field label="Saleable ÷ carpet" value={i.rules.superFactor} min={1} max={1.8} step={0.01} onChange={(n) => setIn({ rules: { ...i.rules, superFactor: n } })} />
              <Field label="Commercial up to" suffix="% of FSI" value={i.rules.maxCommercialPct ?? 20} max={100} onChange={(n) => setIn({ rules: { ...i.rules, maxCommercialPct: n } })} />
              <Field label="Shop parking" suffix="cars/100 m²" value={i.rules.shopEcsPer100 ?? 2} max={10} step={0.5} onChange={(n) => setIn({ rules: { ...i.rules, shopEcsPer100: n } })} />
            </div>
            <div className="rounded-md bg-paper-2 px-3 py-2 text-xs leading-relaxed text-ink-2">
              <p>
                <span className="font-medium text-ink">Setbacks by height: </span>
                {i.rules.setbacks.map(([h, s]) => (h > 999 ? `above, ${s} m` : `≤${h} m: ${s} m`)).join(' · ')}
              </p>
              <p className="mt-1">
                <span className="font-medium text-ink">Car spaces per flat: </span>
                {i.rules.parking.map(([c, e]) => (c > 9999 ? `larger: ${e}` : `≤${c} sq ft: ${e}`)).join(' · ')}
              </p>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <p className="text-sm text-ink-2">Anything the agents should know. Optional.</p>
            <textarea
              value={value.notes}
              onChange={(e) => onChange({ ...value, notes: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onGenerate();
              }}
              rows={4}
              autoFocus
              aria-label="Anything specific"
              placeholder="e.g. park in the middle, keep towers to G+15, no pool"
              className="w-full resize-none rounded-lg border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
            <div className="rounded-lg bg-paper-2 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
              <span className="font-medium text-ink">The agents will read: </span>
              {setupSummary(value)}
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
              Plan now
            </button>
          )}
          {last ? (
            <button onClick={onGenerate} className="inline-flex items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-medium text-on-accent shadow-sm hover:bg-accent-2">
              <Sparkles className="h-4 w-4" /> {editing ? 'Re-plan project' : 'Plan the project'}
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
