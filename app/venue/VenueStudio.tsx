'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Armchair, Car, Check, Pencil, Plus, Route, Users, X } from 'lucide-react';
import ModeToggle, { useMode } from '../components/mode/ModeToggle';
import VenueWizard from '../components/venue/VenueWizard';
import VenuePlan from '../components/venue/VenuePlan';
import { planVenue } from '@/lib/venue/furnish';
import { EQUIPMENT_BY_ID, EQUIP_GROUPS } from '@/lib/venue/equipment';
import { briefSummary, lakh, planProgram } from '@/lib/venue/program';
import { VenueBrief, ZONES, defaultBrief, type ZoneGroup } from '@/lib/venue/types';

const KEY = 'indus-venue';
interface Saved {
  brief: VenueBrief;
  planned: boolean;
}

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (!s) return null;
    const brief = VenueBrief.safeParse(s.brief);
    return brief.success ? { brief: brief.data, planned: !!s.planned } : null;
  } catch {
    return null;
  }
}

const GROUP_LABEL: Record<ZoneGroup, string> = { front: 'Front of house', kitchen: 'Kitchen', back: 'Back of house', site: 'Outside' };
const GROUP_TONE: Record<ZoneGroup, string> = { front: 'bg-accent', kitchen: 'bg-[#e0962a]', back: 'bg-[#7c8a83]', site: 'bg-[#b9c4bd]' };

export default function VenueStudio() {
  useMode('hospitality');
  const [brief, setBrief] = useState<VenueBrief>(() => defaultBrief('casual_dining'));
  const [planned, setPlanned] = useState(false);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  // Once planned, the whole pipeline runs: program → layout → equipment, seats and parking (the seats are the ones that really fit).
  const venue = useMemo(() => (planned ? planVenue(brief) : null), [brief, planned]);
  const pr = useMemo(() => venue?.program ?? planProgram(brief), [venue, brief]);
  const layout = venue?.layout ?? null;
  const furnished = venue?.furnished ?? null;
  const checks = layout ? [...layout.checks, ...(furnished?.checks ?? [])] : [];
  const [showFlow, setShowFlow] = useState(true);
  const [showItems, setShowItems] = useState(true);

  useEffect(() => {
    const s = load();
    if (s) {
      setBrief(s.brief);
      setPlanned(s.planned);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ brief, planned } satisfies Saved));
    } catch {
      /* private mode */
    }
  }, [brief, planned, ready]);

  const plan = () => {
    setPlanned(true);
    setEditing(false);
    window.scrollTo({ top: 0 });
  };
  const fresh = () => {
    setBrief(defaultBrief('casual_dining'));
    setPlanned(false);
    setEditing(false);
  };

  const showWizard = !planned || editing;
  const total = pr.zones.reduce((s, z) => s + z.sqft, 0) || 1;
  const kitByGroup = EQUIP_GROUPS.map((g) => ({ g, items: pr.kit.map((id) => EQUIPMENT_BY_ID.get(id)!).filter((x) => x.group === g) })).filter((x) => x.items.length);
  const tier = brief.money.fitout === 'economy' ? 0 : brief.money.fitout === 'standard' ? 1 : 2;
  // Where each kit item ended up on the plan.
  const whereIs = (id: string): { text: string; lost?: boolean } | null => {
    if (!furnished) return null;
    const placed = furnished.items.find((i) => i.ref === id);
    if (placed) return { text: `${ZONES[placed.zone].label}, ${placed.w} × ${placed.h} ft` };
    const lost = furnished.unplaced.find((u) => u.ref === id);
    if (lost) return { text: `Did not fit: ${lost.reason}`, lost: true };
    if (furnished.fitted.includes(id)) return { text: 'On a counter, wall or overhead' };
    return null;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-chrome-line bg-chrome px-5 text-on-chrome">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="font-display text-2xl tracking-[0.2em]">INDUS</span>
          </Link>
          <span className="hidden items-center gap-2 border-l border-chrome-line pl-3 text-[10px] uppercase tracking-[0.28em] text-chrome-accent sm:inline-flex">Venue studio</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ModeToggle />
          {planned && !editing && (
            <button onClick={fresh} className="btn-lux inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold">
              <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New venue</span>
            </button>
          )}
        </div>
      </header>

      {!ready ? (
        <div className="flex-1" />
      ) : showWizard ? (
        <main className="flex flex-1 items-start justify-center bg-paper px-3 py-6 md:items-center">
          <VenueWizard value={brief} onChange={setBrief} onGenerate={plan} onCancel={editing ? () => setEditing(false) : undefined} editing={editing} />
        </main>
      ) : (
        <main className="min-w-0 flex-1 bg-paper px-4 py-6 md:px-8">
          <div className="mx-auto max-w-5xl space-y-5">
            <section className="rounded-xl border border-line bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="kicker">Your brief</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{briefSummary(brief, pr)}</p>
                </div>
                <button onClick={() => setEditing(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm text-ink-2 hover:border-ink/30 hover:text-ink">
                  <Pencil className="h-3.5 w-3.5" /> Edit the brief
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  [pr.seats ? `${pr.seats}` : '—', pr.seats ? `seats${pr.outdoorSeats ? ` + ${pr.outdoorSeats} outside` : ''}` : 'no dining room'],
                  [`${pr.coversPerDay}`, pr.seats ? 'guests a day' : 'orders a day'],
                  [`₹${lakh(pr.money.setup)}`, 'setup cost'],
                  [pr.money.paybackMonths ? `${pr.money.paybackMonths} mo` : '—', 'payback'],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-lg bg-paper-2 px-3 py-2.5">
                    <p className="font-display text-2xl text-ink">{v}</p>
                    <p className="text-xs text-ink-3">{l}</p>
                  </div>
                ))}
              </div>
            </section>

            {layout && (
              <section className="rounded-xl border border-line bg-card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="font-display text-2xl">Floor plan</h2>
                  <div className="flex items-center gap-3 text-xs text-ink-3">
                    <span className="font-mono">
                      {layout.plot.W} × {layout.plot.D} ft · building {layout.building.w} × {layout.building.h} ft
                    </span>
                    <button onClick={() => setShowItems((f) => !f)} aria-pressed={showItems} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${showItems ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2'}`}>
                      <Armchair className="h-3.5 w-3.5" /> Furniture
                    </button>
                    <button onClick={() => setShowFlow((f) => !f)} aria-pressed={showFlow} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${showFlow ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2'}`}>
                      <Route className="h-3.5 w-3.5" /> Flow
                    </button>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <div className="min-w-0">
                    <div className="overflow-hidden rounded-lg border border-line bg-paper">
                      <VenuePlan layout={layout} furnished={furnished} showItems={showItems} guestSide={brief.site.guestSide} showFlow={showFlow} roadLabel={`Road · ${{ N: 'north', E: 'east', S: 'south', W: 'west' }[brief.site.guestSide]} · ${brief.site.roads[0].width} m`} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
                      {(
                        [
                          ['#e6efe9', 'Front of house'],
                          ['#fbe9c8', 'Kitchen'],
                          ['#e3e6e3', 'Back of house'],
                          ['#f1f2ee', 'Outside'],
                        ] as const
                      ).map(([c, l]) => (
                        <span key={l} className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm border border-ink/20" style={{ background: c }} /> {l}
                        </span>
                      ))}
                      {showItems && furnished && (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm border border-[#a4621c] bg-[#f4c98f]" /> Cooking line
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-4 rounded-sm border border-dashed border-[#a4621c]" /> Hood overhead
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm border border-[#5f8798] bg-[#d8e7ee]" /> Cold
                          </span>
                        </>
                      )}
                      {showFlow && (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-0.5 w-4 bg-accent" /> Food: receiving → {pr.seats ? 'dining' : 'pickup'}
                          </span>
                          {layout.dishRoute.length > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-0 w-4 border-t-2 border-dashed border-[#8a6d3b]" /> Dirty dishes
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    {furnished && (
                      <div className="mb-4 grid grid-cols-2 gap-2 text-xs">
                        {pr.seats > 0 && (
                          <div className="rounded-lg bg-paper-2 px-3 py-2">
                            <p className="flex items-center gap-1.5 font-medium text-ink">
                              <Armchair className="h-3.5 w-3.5 text-accent" /> {furnished.seats.placed} seats
                            </p>
                            <ul className="mt-1 space-y-0.5 text-ink-3">
                              {Object.entries(furnished.seats.byType)
                                .filter(([, n]) => n > 0)
                                .map(([t, n]) => (
                                  <li key={t} className="flex justify-between gap-2">
                                    <span className="truncate">{t}</span>
                                    <span className="font-mono">{n}</span>
                                  </li>
                                ))}
                              {furnished.seats.privateDining > 0 && (
                                <li className="flex justify-between gap-2">
                                  <span>Private dining</span>
                                  <span className="font-mono">{furnished.seats.privateDining}</span>
                                </li>
                              )}
                              {furnished.seats.outdoor > 0 && (
                                <li className="flex justify-between gap-2">
                                  <span>Outside</span>
                                  <span className="font-mono">{furnished.seats.outdoor}</span>
                                </li>
                              )}
                            </ul>
                          </div>
                        )}
                        <div className="rounded-lg bg-paper-2 px-3 py-2">
                          <p className="flex items-center gap-1.5 font-medium text-ink">
                            <Car className="h-3.5 w-3.5 text-accent" /> Parking
                          </p>
                          <p className="mt-1 text-ink-3">
                            {furnished.parking.carsWanted || furnished.parking.twoWheelersWanted ? (
                              <>
                                {furnished.parking.cars} of {furnished.parking.carsWanted} cars
                                <br />
                                {furnished.parking.twoWheelers} of {furnished.parking.twoWheelersWanted} two-wheelers
                              </>
                            ) : (
                              pr.parking.note
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                    <p className="kicker mb-2">
                      Checks · {checks.filter((c) => c.ok).length} of {checks.length} met
                    </p>
                    <ul className="space-y-2">
                      {checks.map((c) => (
                        <li key={c.id} className="flex gap-2 text-sm">
                          <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${c.ok ? 'bg-accent text-white' : 'bg-[#f3d9b5] text-[#7a4a0c]'}`}>{c.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}</span>
                          <span className="min-w-0">
                            <span className="font-medium text-ink">{c.label}</span>
                            <span className="block text-xs text-ink-3">{c.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 text-[11px] text-ink-3">The ground floor. Kitchen rooms are sized from their equipment; the hood (dashed) hangs over the cooking line. Hover an item for its name and size.</p>
                  </div>
                </div>
              </section>
            )}

            {pr.warnings.length > 0 && (
              <section className="rounded-xl border border-[#e8c58a] bg-[#fdf6e7] p-4">
                <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[#7a4a0c]">
                  <AlertTriangle className="h-4 w-4" /> To look at
                </p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-[#7a4a0c]">
                  {pr.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </section>
            )}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="rounded-xl border border-line bg-card p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-2xl">Space program</h2>
                  <p className="font-mono text-xs text-ink-3">
                    {pr.usable.toLocaleString('en-IN')} sq ft usable of {pr.footprint.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-paper-2">
                  {(['front', 'kitchen', 'back', 'site'] as const).map((g) => {
                    const a = pr.zones.filter((z) => ZONES[z.zone].group === g).reduce((s, z) => s + z.sqft, 0);
                    return a ? <span key={g} className={GROUP_TONE[g]} style={{ width: `${(a / total) * 100}%` }} title={`${GROUP_LABEL[g]}: ${a} sq ft`} /> : null;
                  })}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {(['front', 'kitchen', 'back', 'site'] as const).map((g) => {
                    const zs = pr.zones.filter((z) => ZONES[z.zone].group === g);
                    if (!zs.length) return null;
                    return (
                      <div key={g}>
                        <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-2">
                          <span className={`h-2 w-2 rounded-full ${GROUP_TONE[g]}`} /> {GROUP_LABEL[g]}
                          <span className="ml-auto font-mono text-ink-3">{zs.reduce((s, z) => s + z.sqft, 0).toLocaleString('en-IN')}</span>
                        </p>
                        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs">
                          {zs.map((z) => (
                            <div key={z.zone} className="contents">
                              <dt className="truncate text-ink-2">{ZONES[z.zone].label}</dt>
                              <dd className="text-right font-mono text-ink-3">{z.sqft.toLocaleString('en-IN')}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 grid gap-2 text-xs text-ink-2 sm:grid-cols-2">
                  <p className="flex items-start gap-1.5 rounded-lg bg-paper-2 px-3 py-2">
                    <Users className="mt-px h-3.5 w-3.5 shrink-0 text-accent" />
                    Washrooms: men {pr.washrooms.men}, women {pr.washrooms.women}, accessible {pr.washrooms.accessible}, staff {pr.washrooms.staff}
                  </p>
                  <p className="flex items-start gap-1.5 rounded-lg bg-paper-2 px-3 py-2">
                    <Car className="mt-px h-3.5 w-3.5 shrink-0 text-accent" />
                    {pr.parking.cars || pr.parking.twoWheelers ? `${pr.parking.cars} cars, ${pr.parking.twoWheelers} two-wheelers. ` : ''}
                    {pr.parking.note}
                  </p>
                </div>
              </section>

              <section className="rounded-xl border border-line bg-card p-5">
                <h2 className="font-display text-2xl">Money</h2>
                <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
                  {(
                    [
                      ['Kitchen and bar equipment', pr.money.equipment],
                      ['Interiors and services', pr.money.fitout],
                      ['Furniture', pr.money.furniture],
                      ['Licences', pr.money.licences],
                      ['Contingency (10%)', pr.money.contingency],
                    ] as const
                  ).map(([l, n]) => (
                    <div key={l} className="contents">
                      <dt className="text-ink-2">{l}</dt>
                      <dd className="text-right font-mono text-ink-2">₹{lakh(n)}</dd>
                    </div>
                  ))}
                  <dt className="border-t border-line pt-1 font-medium text-ink">Setup cost</dt>
                  <dd className="border-t border-line pt-1 text-right font-mono font-medium text-ink">₹{lakh(pr.money.setup)}</dd>
                  <dt className="mt-2 text-ink-2">Revenue a month</dt>
                  <dd className="mt-2 text-right font-mono text-ink-2">₹{lakh(pr.money.revenue)}</dd>
                  <dt className="text-ink-2">Running cost a month</dt>
                  <dd className="text-right font-mono text-ink-2">₹{lakh(pr.money.running)}</dd>
                  <dt className="font-medium text-ink">Profit a month</dt>
                  <dd className={`text-right font-mono font-medium ${pr.money.profit >= 0 ? 'text-ink' : 'text-err'}`}>
                    {pr.money.profit < 0 ? '−' : ''}₹{lakh(Math.abs(pr.money.profit))}
                  </dd>
                  <dt className="text-ink-2">Break-even</dt>
                  <dd className="text-right font-mono text-ink-2">{pr.money.breakEvenPerDay ?? '—'} a day</dd>
                </dl>
                <p className="mt-3 text-[11px] text-ink-3">Indicative, from typical Indian rates for a {brief.money.fitout} fit-out. Edit the brief to use your own numbers.</p>
              </section>
            </div>

            <section className="rounded-xl border border-line bg-card p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-2xl">Equipment schedule</h2>
                <p className="font-mono text-xs text-ink-3">
                  {pr.kit.length} items · ₹{lakh(pr.money.equipment)}
                </p>
              </div>
              <p className="mt-1 text-xs text-ink-3">Picked from the cuisines, the menu size and your answers{furnished ? ', with where each piece went' : ''}.</p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {kitByGroup.map(({ g, items }) => (
                  <div key={g}>
                    <p className="mb-1 text-xs font-medium text-ink-2">{g}</p>
                    <ul className="space-y-0.5 text-xs">
                      {items.map((x) => {
                        const where = whereIs(x.id);
                        return (
                          <li key={x.id} className="flex justify-between gap-2">
                            <span className="min-w-0">
                              <span className="block truncate text-ink-2">{x.name}</span>
                              {where && <span className={`block truncate text-[11px] ${where.lost ? 'text-[#a4621c]' : 'text-ink-3'}`}>{where.text}</span>}
                            </span>
                            <span className="shrink-0 font-mono text-ink-3">₹{lakh(x.cost[tier])}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  );
}
