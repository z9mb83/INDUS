'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { StudioHeader } from '../components/ui';
import { AlertTriangle, Armchair, Car, Check, Layers, Loader2, MessageSquareText, Pencil, Plus, RotateCw, Route, Undo2, Users, X } from 'lucide-react';
import { useAccent, useMode } from '../components/mode/ModeToggle';
import VenueWizard from '../components/venue/VenueWizard';
import VenuePlan from '../components/venue/VenuePlan';
import Venue3D from '../components/venue/Venue3D';
import { planVenue } from '@/lib/venue/furnish';
import { VenueAdjust, applyVenueAdjust, describeVenueAdjust, heuristicVenueAdjust, readBrief } from '@/lib/venue/adjust';
import { explainVenue } from '@/lib/venue/explain';
import { EQUIPMENT_BY_ID, EQUIP_GROUPS } from '@/lib/venue/equipment';
import { briefSummary, lakh, planProgram } from '@/lib/venue/program';
import { createRecents, type RecentRow } from '@/lib/recents';
import RecentList from '../components/RecentList';
import { newId } from '../components/sessions';
import { VENUES, VenueBrief, ZONES, defaultBrief, type ZoneGroup } from '@/lib/venue/types';

const KEY = 'indus-venue'; // what is open now: the brief, and which saved venue it is
const MAX_VENUES = 12;
const venues = createRecents<VenueBrief>({ key: 'indus:venues', max: MAX_VENUES, parse: (d) => VenueBrief.safeParse(d).data ?? null });
interface Saved {
  id: string;
  brief: VenueBrief;
  planned: boolean;
}

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    if (!s) return null;
    const brief = VenueBrief.safeParse(s.brief);
    return brief.success ? { id: s.id ?? newId(), brief: brief.data, planned: !!s.planned } : null;
  } catch {
    return null;
  }
}

const EXAMPLES = ['add 20 seats', 'add a bar', 'no parking', 'make it veg only', 'add a mezzanine', 'move the tandoor to the open kitchen'];

const GROUP_LABEL: Record<ZoneGroup, string> = {
  front: 'Front of house',
  kitchen: 'Kitchen',
  back: 'Back of house',
  site: 'Outside',
};
const GROUP_TONE: Record<ZoneGroup, string> = {
  front: 'bg-accent',
  kitchen: 'bg-[#e0962a]',
  back: 'bg-[#7c8a83]',
  site: 'bg-[#b9c4bd]',
};

export default function VenueStudio() {
  useMode('hospitality');
  const accent = useAccent(); // the drawing's own colour, so the legend matches it
  const [brief, setBrief] = useState<VenueBrief>(() => defaultBrief('casual_dining'));
  const [planned, setPlanned] = useState(false);
  const [venueId, setVenueId] = useState(newId);
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  // The brief reader applies the notes; then the whole pipeline runs: program → layout → equipment, seats and parking (the seats are the ones that really fit).
  const read = useMemo(() => readBrief(brief), [brief]);
  const venue = useMemo(() => (planned ? planVenue(read.brief) : null), [read, planned]);
  const pr = useMemo(() => venue?.program ?? planProgram(read.brief), [venue, read]);
  const explanation = useMemo(() => (venue ? explainVenue(read.brief, venue, read.changes) : null), [venue, read]);
  const layout = venue?.layout ?? null;
  const furnished = venue?.furnished ?? null;
  const checks = layout ? [...layout.checks, ...(furnished?.checks ?? [])] : [];
  const [showFlow, setShowFlow] = useState(true);
  const [showItems, setShowItems] = useState(true);
  const [floor, setFloor] = useState<0 | 1>(0);
  // The 3D view, and the agents' build: it plays when a plan is made.
  const [dim, setDim] = useState<'3d' | 'plan'>('3d');
  const [turn, setTurn] = useState(0);
  const [runKey, setRunKey] = useState(0);
  const upper = layout?.upper ?? null;
  const shownFloor: 0 | 1 = upper ? floor : 0;
  // Plain-language edits, with undo.
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{
    text: string;
    changes: string[];
    source: string;
  } | null>(null);
  const [history, setHistory] = useState<VenueBrief[]>([]);
  const askRef = useRef<HTMLInputElement>(null);

  const venueTitle = `${VENUES[brief.concept.venue].label} ${brief.site.width}×${brief.site.depth} ft · ${pr.seats ? `${pr.seats} seats` : 'no dining room'}`;

  useEffect(() => {
    const s = load();
    if (s) {
      setVenueId(s.id);
      setBrief(s.brief);
      setPlanned(s.planned);
    }
    setRecent(venues.list());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ id: venueId, brief, planned } satisfies Saved));
    } catch {
      /* private mode */
    }
    if (planned) venues.save({ id: venueId, title: venueTitle, updatedAt: Date.now(), data: brief });
  }, [venueId, venueTitle, brief, planned, ready]);

  const plan = () => {
    setPlanned(true);
    setDim('3d');
    setFloor(0);
    setRunKey((k) => k + 1);
    setEditing(false);
    window.scrollTo({ top: 0 });
  };
  const fresh = () => {
    setVenueId(newId());
    setRecent(venues.list());
    setBrief(defaultBrief('casual_dining'));
    setPlanned(false);
    setEditing(false);
    setHistory([]);
    setSaid(null);
  };

  const openVenue = (id: string) => {
    const s = venues.load(id);
    if (!s) return;
    setVenueId(id);
    setBrief(s.data);
    setPlanned(true);
    setFloor(0);
    setHistory([]);
    setSaid(null);
    window.scrollTo({ top: 0 });
  };

  // Read a change: a free model if the server has one (guarded so it only changes what was asked), else the rules here.
  const change = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    let adj: VenueAdjust = heuristicVenueAdjust(t);
    let source = 'rules';
    // The rules read the common requests instantly; the model is asked only when they find nothing.
    if (describeVenueAdjust(adj).length === 0)
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 15000);
        const res = await fetch('/api/venue/adjust', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: t }),
          signal: ctl.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const j = await res.json();
          const parsed = VenueAdjust.safeParse(j.adjust);
          if (parsed.success) ((adj = parsed.data), (source = j.source ?? 'rules'));
        }
      } catch {
        /* offline or slow: the rules' reading stands */
      }
    const changes = describeVenueAdjust(adj);
    if (changes.length) {
      setHistory((h) => [...h.slice(-19), brief]);
      setBrief(applyVenueAdjust(brief, adj, furnished?.seats.placed ?? pr.seats));
      setAsk('');
    }
    setSaid({ text: t, changes, source });
    setBusy(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void change(ask);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setBrief(prev);
    setSaid(null);
  };

  const showWizard = !planned || editing;
  const total = pr.zones.reduce((s, z) => s + z.sqft, 0) || 1;
  const kitByGroup = EQUIP_GROUPS.map((g) => ({
    g,
    items: pr.kit.map((id) => EQUIPMENT_BY_ID.get(id)!).filter((x) => x.group === g),
  })).filter((x) => x.items.length);
  const tier = brief.money.fitout === 'economy' ? 0 : brief.money.fitout === 'standard' ? 1 : 2;
  // Where each kit item ended up on the plan.
  const whereIs = (id: string): { text: string; lost?: boolean } | null => {
    if (!furnished) return null;
    const placed = furnished.items.find((i) => i.ref === id);
    if (placed)
      return {
        text: `${ZONES[placed.zone].label}, ${placed.w} × ${placed.h} ft`,
      };
    const lost = furnished.unplaced.find((u) => u.ref === id);
    if (lost) return { text: `Did not fit: ${lost.reason}`, lost: true };
    if (furnished.fitted.includes(id)) return { text: 'On a counter, wall or overhead' };
    return null;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <StudioHeader
        name="Venue studio"
        action={
          planned && !editing && (
            <button onClick={fresh} aria-label="New venue" className="btn-lux tap inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold">
              <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New venue</span>
            </button>
          )
        }
      />

      {!ready ? (
        <div className="flex-1" />
      ) : showWizard ? (
        <main className="blueprint-grid flex flex-1 flex-col gap-4 p-4 lg:flex-row lg:p-6">
          <div className="flex items-start justify-center lg:w-[36rem] lg:shrink-0">
            <VenueWizard value={brief} onChange={setBrief} onGenerate={plan} onCancel={editing ? () => setEditing(false) : undefined} editing={editing} footer={editing ? undefined : (
              <RecentList
                heading="Or open a recent venue"
                rows={recent.filter((r) => r.id !== venueId)}
                max={MAX_VENUES}
                onOpen={openVenue}
                onDelete={(id) => {
                  venues.remove(id);
                  setRecent(venues.list());
                }}
              />
            )} />
          </div>
          <DraftVenue brief={brief} />
        </main>
      ) : (
        <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-6">
          <div className="mx-auto max-w-7xl space-y-5">
            <section className="rounded-xl border border-line bg-card p-5">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                <div className="min-w-0 max-w-4xl">
                  <p className="kicker">Your brief</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{briefSummary(brief, pr)}</p>
                </div>
                <button onClick={() => setEditing(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm text-ink-2 hover:border-ink/30 hover:text-ink">
                  <Pencil className="h-3.5 w-3.5" /> Edit the brief
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  // The seats actually drawn (tables and bar stools), with private dining and outdoor seats named apart.
                  [pr.seats ? `${furnished?.seats.placed ?? pr.seats}` : '—', pr.seats ? `seats${furnished?.seats.privateDining ? ` + ${furnished.seats.privateDining} private` : ''}${(furnished?.seats.outdoor ?? pr.outdoorSeats) ? ` + ${furnished?.seats.outdoor ?? pr.outdoorSeats} outside` : ''}` : 'no dining room'],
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
              <form onSubmit={submit} className="mt-4 border-t border-line pt-4">
                <label htmlFor="venue-change" className="kicker flex items-center gap-1.5">
                  <MessageSquareText className="h-3.5 w-3.5" /> Change something
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="venue-change"
                    ref={askRef}
                    value={ask}
                    onChange={(e) => setAsk(e.target.value)}
                    placeholder="e.g. add 20 seats, no parking"
                    maxLength={500}
                    className="min-w-0 flex-1 rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                  />
                  <button type="submit" disabled={busy || !ask.trim()} className="btn-lux inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-50">
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Re-plan
                  </button>
                  {history.length > 0 && (
                    <button type="button" onClick={undo} title="Undo the last change" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-3 py-2 text-sm text-ink-2 hover:border-ink/30 hover:text-ink">
                      <Undo2 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Undo</span>
                    </button>
                  )}
                </div>
                {said ? (
                  <p className={`mt-2 text-xs ${said.changes.length ? 'text-ink-2' : 'text-warn'}`} role="status">
                    {said.changes.length ? (
                      <>
                        <Check className="mr-1 inline h-3.5 w-3.5 text-accent" />
                        Re-planned with {said.changes.join(', ')}. Everything else stays as it was.
                      </>
                    ) : (
                      <>No plan change found in “{said.text}”. Try one of the examples below, or edit the brief.</>
                    )}
                  </p>
                ) : null}
                <div className="scroll-row mt-2 gap-1.5">
                  {EXAMPLES.map((x) => (
                    <button key={x} type="button" onClick={() => void change(x)} disabled={busy} className="tap shrink-0 rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:border-accent hover:text-ink disabled:opacity-50">
                      {x}
                    </button>
                  ))}
                </div>
              </form>
            </section>

            {layout && (
              <section className="rounded-xl border border-line bg-card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="font-display text-2xl">Floor plan</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3 sm:gap-3">
                    <span className="hidden font-mono sm:inline">
                      {layout.plot.W} × {layout.plot.D} ft · building {layout.building.w} × {layout.building.h} ft
                    </span>
                    {upper && (
                      <span className="inline-flex overflow-hidden rounded-md border border-line" role="group" aria-label="Floor">
                        {(
                          [
                            [0, 'Ground'],
                            [1, upper.kind === 'mezzanine' ? 'Mezzanine' : 'First floor'],
                          ] as const
                        ).map(([f, l]) => (
                          <button key={f} onClick={() => setFloor(f)} aria-pressed={shownFloor === f} className={`tap inline-flex items-center gap-1 px-2 py-1 ${shownFloor === f ? 'bg-accent-soft text-ink' : 'text-ink-2'}`}>
                            {f === 1 && <Layers className="h-3.5 w-3.5" />} {l}
                          </button>
                        ))}
                      </span>
                    )}
                    <span className="inline-flex overflow-hidden rounded-md border border-line" role="group" aria-label="Drawing or 3D model">
                      {(
                        [
                          ['3d', '3D'],
                          ['plan', 'Plan'],
                        ] as const
                      ).map(([k, l]) => (
                        <button key={k} onClick={() => setDim(k)} aria-pressed={dim === k} className={`tap px-3 py-1 ${dim === k ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                          {l}
                        </button>
                      ))}
                    </span>
                    {dim === '3d' && (
                      <button onClick={() => setTurn((x) => (x + 1) % 4)} title="Walk round to the next side" className="tap inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-ink-2 hover:text-ink">
                        <RotateCw className="h-3.5 w-3.5" /> Turn
                      </button>
                    )}
                    {dim === 'plan' && (
                      <>
                        <button
                          onClick={() => setShowItems((f) => !f)}
                          aria-pressed={showItems}
                          className={`tap inline-flex items-center gap-1 rounded-md border px-2 py-1 ${showItems ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2'}`}
                        >
                          <Armchair className="h-3.5 w-3.5" /> Furniture
                        </button>
                        <button onClick={() => setShowFlow((f) => !f)} aria-pressed={showFlow} className={`tap inline-flex items-center gap-1 rounded-md border px-2 py-1 ${showFlow ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-2'}`}>
                          <Route className="h-3.5 w-3.5" /> Flow
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <div className="min-w-0 lg:sticky lg:top-20 lg:self-start">
                    {dim === '3d' ? (
                      <div className="rounded-lg border border-line bg-paper p-2">
                        <Venue3D layout={layout} furnished={furnished} floor={shownFloor} turn={turn} runKey={runKey} roadLabel={`ROAD · ${{ N: 'NORTH', E: 'EAST', S: 'SOUTH', W: 'WEST' }[brief.site.guestSide]}`} />
                      </div>
                    ) : (
                      <>
                        <div className="paper overflow-hidden rounded-lg border border-line bg-paper">
                          <VenuePlan
                            layout={layout}
                            floor={shownFloor}
                            furnished={furnished}
                            showItems={showItems}
                            guestSide={brief.site.guestSide}
                            showFlow={showFlow}
                            roadLabel={`Road · ${{ N: 'north', E: 'east', S: 'south', W: 'west' }[brief.site.guestSide]} · ${brief.site.roads[0].width} m`}
                          />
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
                                <span className="h-0.5 w-4" style={{ background: accent }} /> Food: receiving → {pr.seats ? 'dining' : 'pickup'}
                              </span>
                              {layout.dishRoute.length > 0 && (
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-0 w-4 border-t-2 border-dashed border-[#8a6d3b]" /> Dirty dishes
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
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
                                    <span className="shrink-0 font-mono">{n} seats</span>
                                  </li>
                                ))}
                              {furnished.seats.upstairs > 0 && (
                                <li className="flex justify-between gap-2 border-t border-line/60 pt-0.5">
                                  <span>Of these, {upper?.kind === 'mezzanine' ? 'on the mezzanine' : 'upstairs'}</span>
                                  <span className="font-mono">{furnished.seats.upstairs}</span>
                                </li>
                              )}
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
                          <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${c.ok ? 'bg-accent text-on-accent' : 'bg-warn/20 text-warn'}`}>{c.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}</span>
                          <span className="min-w-0">
                            <span className="font-medium text-ink">{c.label}</span>
                            <span className="block text-xs text-ink-3">{c.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 text-[11px] text-ink-3">
                      {shownFloor === 1 && upper ? `The ${upper.kind === 'mezzanine' ? 'mezzanine (dashed edge: railing)' : 'first floor'}, over a faint ground floor; the stair comes up by the entrance.` : 'The ground floor.'} Kitchen rooms are sized
                      from their equipment; the hood (dashed) hangs over the cooking line. Hover an item for its name and size.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {explanation && (
              <section className="rounded-xl border border-line bg-card p-5">
                <h2 className="font-display text-2xl">What INDUS planned</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{explanation.summary}</p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {explanation.tradeoffs.length > 0 && (
                    <div>
                      <p className="kicker mb-1.5">Trade-offs</p>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
                        {explanation.tradeoffs.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="rounded-lg border border-warn/30 bg-warn/5 p-4">
                    <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-warn">
                      <AlertTriangle className="h-4 w-4" /> To check
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2 marker:text-warn">
                      {explanation.risks.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                </div>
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
                            <div key={`${z.zone}-${z.floor ?? 0}`} className="contents">
                              <dt className="truncate text-ink-2">
                                {ZONES[z.zone].label}
                                {z.floor ? <span className="text-ink-3"> · {pr.upper?.kind === 'mezzanine' ? 'mezzanine' : 'upstairs'}</span> : null}
                              </dt>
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
              <p className="mt-1 text-xs text-ink-3">
                Picked from the cuisines, the menu size and your answers
                {furnished ? ', with where each piece went' : ''}.
              </p>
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
                              {where && <span className={`block truncate text-[11px] ${where.lost ? 'text-warn' : 'text-ink-3'}`}>{where.text}</span>}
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

/** The venue as answered so far, drawn to scale beside the questions. */
function DraftVenue({ brief }: { brief: VenueBrief }) {
  // Follows a moment behind, so typing in the setup stays quick.
  const later = useDeferredValue(brief);
  const draft = useMemo(() => {
    try {
      const b = readBrief(later).brief;
      return { b, ...planVenue(b) };
    } catch {
      return null;
    }
  }, [later]);
  return (
    <figure className="paper flex min-h-[45vh] flex-1 flex-col rounded-lg border border-line p-3 shadow-sm lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)] lg:self-start">
      <div className="min-h-0 flex-1 [&>svg]:h-full [&>svg]:w-full">
        {draft?.layout ? (
          <VenuePlan layout={draft.layout} furnished={draft.furnished} guestSide={draft.b.site.guestSide} showFlow={false} />
        ) : (
          <p className="grid h-full place-items-center p-6 text-center text-sm text-ink-3">No layout fits these answers yet. Try a larger size or fewer seats.</p>
        )}
      </div>
      <figcaption className="pt-2 text-xs text-ink-3">
        A live draft from your answers so far · {later.site.width} × {later.site.depth} ft
      </figcaption>
    </figure>
  );
}
