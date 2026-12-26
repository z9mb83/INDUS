'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns3, History, Library, Loader2, Pencil, Plus, Redo2, RotateCw, Undo2 } from 'lucide-react';
import PlanView from '../components/PlanView';
import House3D from '../components/landing/House3D';
import PlanCanvas from '../components/PlanCanvas';
import RoomDetails from '../components/RoomDetails';
import PlotSummary, { type FormState } from '../components/PlotForm';
import { Prose, StudioHeader, useChatScroll, useDismiss } from '../components/ui';
import AgentTrace, { type TraceStep } from '../components/AgentTrace';
import ProgressTimeline, { recordDuration } from '../components/ProgressTimeline';
import CostPanel from '../components/CostPanel';
import { usePrices } from '../components/prices';
import ReviewPanel from '../components/ReviewPanel';
import AgentBuild, { CatalogPanel } from '../components/AgentBuild';
import LiveSearch from '../components/LiveSearch';
import type { Attempt, Tally } from '@/lib/search';
import { plotSize } from '@/lib/solver/geometry';
import { DraftBoard, LiveCursors } from '../components/LiveAgents';
import SetupWizard, { DEFAULT_SETUP, briefFrom, setupFromPrompt, setupFromRequirements, type Setup } from '../components/SetupWizard';
import type { AgentEvent, Layout } from '@/lib/schema';
import { CITIES, compareCosts, estimate } from '@/lib/cost/estimate';
import { fmtInr } from '@/lib/project/regs';
import { openingsCsv, openingsOf } from '@/lib/solver/openings';
import { isTerrace } from '@/lib/solver/roof';
import { downloadDxf, downloadJson, downloadPng, downloadSvg, downloadText } from '../components/exporters';
import { useMode } from '../components/mode/ModeToggle';
import { Composer, ExportMenu } from '../components/StudioParts';
import RecentList, { SetupNotice } from '../components/RecentList';
import SavedName from '../components/SavedName';
import { cleanName, type RecentRow } from '@/lib/recents';
import { homes, latestSession, loadSession, newId, saveSession, timeAgo, titleFor, type ChatMessage, type Session, type Version } from '../components/sessions';

const REFINE_EXAMPLES = ['Make the lawn bigger', 'Move the kitchen to the north-west', 'Living room more spacious', 'Add a study'];

export default function Studio() {
  useMode('residential');
  const params = useSearchParams();
  const [sessionId, setSessionId] = useState(newId);
  const [name, setName] = useState(''); // the user's own name for it
  const [createdAt, setCreatedAt] = useState(() => Date.now());
  // Setup answers; the plot part of them is the form the API reads. A prompt from the landing page prefills the steps.
  const [setup, setSetup] = useState<Setup>(() => (params.get('prompt') ? setupFromPrompt(params.get('prompt')!) : DEFAULT_SETUP));
  const form: FormState = useMemo(() => ({ width: setup.width, depth: setup.depth, roadSide: setup.roadSide, floors: setup.floors }), [setup]);
  const setForm = useCallback((f: FormState) => setSetup((s) => ({ ...s, ...f })), []);
  // Setup questions over an existing plan, to edit its brief.
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [current, setCurrent] = useState(-1);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [variant, setVariant] = useState(0);
  const [floor, setFloor] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [showFurniture, setShowFurniture] = useState(true);
  const [showMarks, setShowMarks] = useState(false); // door and window marks on the plan
  // The measured drawing or the 3D house; `turn` walks the 3D camera round it a quarter at a time.
  const [dim, setDim] = useState<'plan' | '3d'>('plan');
  const [turn, setTurn] = useState(0);
  const [outside, setOutside] = useState(false); // instead of one floor: in 3D the finished house, on the plan its roof
  const [provider, setProvider] = useState<{ label: string; configured: boolean } | null>(null);
  // Agent cursors replaying the build of a fresh plan: rooms, openings, furniture and decor dragged in from the toolbar.
  const [build, setBuild] = useState<{ layout: Layout; floor: number; key: number } | null>(null);
  const [placed, setPlaced] = useState<Set<string>>(new Set());
  const [catalogOpen, setCatalogOpen] = useState(false);
  // The live search: real candidate plans from the solver, shown until the canvas has caught up with the result.
  const [search, setSearch] = useState<{ attempts: Attempt[]; tallies: Tally[]; finished: boolean; plot: { width: number; depth: number; roadSide: 'N' | 'E' | 'S' | 'W' } } | null>(null);
  const [ready, setReady] = useState(false); // nothing is shown until a saved plan has been looked for, so the empty setup never flashes
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const draftRef = useRef<SVGSVGElement>(null);

  const version = versions[current];
  const layouts = version?.layouts ?? [];
  const hasPlan = layouts.length > 0;
  const layout: Layout | undefined = layouts[Math.min(variant, layouts.length - 1)];
  const floorIdx = layout ? Math.min(floor, layout.floors.length - 1) : 0;

  // ---- persistence: restore the last plan on load (unless a new prompt came in the URL), autosave after changes ----
  const restore = useCallback((s: Session) => {
    setEditing(false);
    setSessionId(s.id);
    setName(s.name ?? '');
    setCreatedAt(s.createdAt);
    setForm(s.form);
    setMessages(s.messages);
    setVersions(s.versions);
    setCurrent(s.current);
    setVariant(0);
    setFloor(0);
    setOutside(false);
    setSelected(null);
    setCompare(false);
    setTrace([]);
  }, []);

  useEffect(() => {
    const id = params.get('session');
    const s = id ? loadSession(id) : params.get('prompt') || params.get('new') ? undefined : latestSession();
    if (s) restore(s);
    setRecent(homes.list());
    setReady(true);
    fetch('/api/health')
      .then((r) => r.json())
      .then(setProvider)
      .catch(() => setProvider(null));
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!versions.length) return;
    saveSession({ id: sessionId, title: titleFor(versions[0].prompt), createdAt, updatedAt: Date.now(), form, messages, versions, current });
  }, [sessionId, createdAt, form, messages, versions, current]);

  const chat = useChatScroll(messages.length, busy);

  // ---- running the agents ----
  async function run(text: string, mode: 'plan' | 'refine', opts: { edited?: boolean; setup?: Setup } = {}) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const base = version;
    const t0 = Date.now();
    setBusy(true);
    setStartedAt(t0);
    setInput('');
    setTrace([]);
    setSelected(null);
    setCompare(false);
    setEditing(false);
    setMessages((m) => [...m, { role: 'user', text: opts.edited ? `Edited brief: ${prompt}` : prompt, ...(mode === 'plan' ? { brief: true, setup: opts.setup } : {}) }]);
    let gotResult = false;
    setBuild(null);
    const plot0 = mode === 'refine' && base ? base.requirements.plot : form;
    setSearch({ attempts: [], tallies: [], finished: false, plot: { width: plot0.width, depth: plot0.depth, roadSide: plot0.roadSide } });
    const onEvent = (ev: AgentEvent) => {
      if (ev.type === 'attempt') setSearch((s) => s && { ...s, attempts: [...s.attempts, ev.a] });
      else if (ev.type === 'tally') setSearch((s) => s && { ...s, tallies: [...s.tallies, ev.t] });
      else if (ev.type === 'step') {
        setTrace((t) => {
          const next = [...t];
          if (ev.status === 'start') next.push({ node: ev.node, status: 'running', detail: ev.detail });
          else {
            const idx = next.map((s) => s.node).lastIndexOf(ev.node);
            if (idx >= 0 && next[idx].status === 'running') next[idx] = { node: ev.node, status: ev.status, detail: ev.detail };
            else next.push({ node: ev.node, status: ev.status, detail: ev.detail });
          }
          return next;
        });
      } else if (ev.type === 'plot') {
        setSearch((s) => s && { ...s, plot: { width: ev.plot.width, depth: ev.plot.depth, roadSide: ev.plot.roadSide } });
        if (mode === 'plan') setForm({ width: ev.plot.width, depth: ev.plot.depth, roadSide: ev.plot.roadSide, floors: ev.plot.floors });
      } else if (ev.type === 'result') {
        gotResult = true;
        const v: Version = { prompt, at: Date.now(), requirements: ev.requirements, constraints: ev.constraints, layouts: ev.layouts, citations: ev.citations, explanation: ev.explanation };
        // A change made from an older version replaces the versions after it, like undo in an editor.
        setVersions((vs) => {
          // An edited brief keeps the earlier versions, so undo goes back to the plan before the edit.
          const kept = mode === 'refine' ? vs.slice(0, current + 1) : opts.edited ? vs : [];
          setCurrent(kept.length);
          return [...kept, v];
        });
        setVariant(0);
        setFloor(0);
        setOutside(false);
        setSearch((s) => s && { ...s, finished: true });
        if (mode === 'plan') setForm({ width: ev.requirements.plot.width, depth: ev.requirements.plot.depth, roadSide: ev.requirements.plot.roadSide, floors: ev.requirements.plot.floors });
        setMessages((m) => [...m, { role: 'agent', text: ev.explanation }]);
        if (ev.provider) {
          recordDuration(ev.provider, Date.now() - t0);
          // Show which model actually answered: Claude, or the free fallback.
          const served = ev.provider;
          setProvider((p) => p && { ...p, label: `Answered by ${served}` });
        }
      } else if (ev.type === 'error') {
        setMessages((m) => [...m, { role: 'error', text: ev.message }]);
      }
    };
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, prompt, form, requirements: mode === 'refine' ? base?.requirements : undefined, constraints: mode === 'refine' ? base?.constraints : undefined }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(err.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) onEvent(JSON.parse(line) as AgentEvent);
        }
      }
      if (!gotResult) throw new Error('The connection closed before the plan was ready. Please try again.');
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: (e as Error).message }]);
    } finally {
      setBusy(false);
      if (!gotResult) setSearch(null);
    }
  }

  /** Agents build the plan floor by floor, starting with the site and the ground floor. */
  function startBuild(l: Layout | undefined, fl = 0) {
    if (!l || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setPlaced(new Set());
    setCatalogOpen(false);
    setSelected(null);
    setFloor(fl);
    setBuild({ layout: l, floor: fl, key: Date.now() });
  }

  /** The live search has caught up: the agents now build the chosen variant, before the others are shown. */
  function handOver() {
    setSearch(null);
    if (versions[current]?.layouts[0]) startBuild(versions[current].layouts[0]);
  }

  function nextFloor() {
    if (!build) return;
    const n = build.floor + 1;
    if (n < build.layout.floors.length) startBuild(build.layout, n);
    else setBuild(null);
  }

  /** Reopen the setup questions with the answers behind the current plan. */
  function editBrief(m: ChatMessage) {
    const notes = m.text.replace(/^Edited brief: /, '');
    setSetup(m.setup ?? (version ? setupFromPrompt(notes, setupFromRequirements(version.requirements)) : setup));
    setBuild(null);
    setCatalogOpen(false);
    setSelected(null);
    setEditing(true);
  }

  function generateFromSetup() {
    run(briefFrom(setup), 'plan', { edited: hasPlan, setup });
  }

  /** Leave the brief editor and put the plot fields back to the plan's plot. */
  function cancelEdit() {
    setEditing(false);
    const p = version?.requirements.plot;
    if (p) setForm({ width: p.width, depth: p.depth, roadSide: p.roadSide, floors: p.floors });
  }

  function newPlan() {
    setEditing(false);
    setSetup(DEFAULT_SETUP);
    setSessionId(newId());
    setName('');
    setCreatedAt(Date.now());
    setVersions([]);
    setCurrent(-1);
    setMessages([]);
    setTrace([]);
    setSelected(null);
    setCompare(false);
    setRecent(homes.list());
  }

  const goTo = useCallback(
    (i: number) => {
      if (i < 0 || i >= versions.length || i === current) return;
      setCurrent(i);
      setVariant(0);
      setSelected(null);
      // Stepping through history replaces the previous "Showing version" note instead of stacking them.
      setMessages((m) => {
        const note: ChatMessage = { role: 'note', text: `Showing version ${i + 1}: “${versions[i].prompt}”` };
        const last = m.at(-1);
        return last?.role === 'note' && last.text.startsWith('Showing version') ? [...m.slice(0, -1), note] : [...m, note];
      });
    },
    [versions, current],
  );

  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z for undo/redo, outside text fields.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || busy) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      e.preventDefault();
      goTo(e.shiftKey ? current + 1 : current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, current, busy]);

  const submit = () => run(input, hasPlan ? 'refine' : 'plan');
  const others = useMemo(() => recent.filter((r) => r.id !== sessionId), [recent, sessionId]);
  const building = !!build && build.layout === layout && build.floor === floorIdx && !compare;
  const solid = dim === '3d' && !building; // the agents build on the drawing
  // A floor planned as an open terrace is already drawn as the roof.
  const hasRoof = !!layout && !compare && !building && (solid || !layout.floors.some((_, i) => isTerrace(layout, i)));
  const onTop = outside && hasRoof;
  const fromOutside = solid && onTop;
  const planFloor = onTop ? layout.floors.length : floorIdx; // one past the last floor is the roof
  const planName = layout ? `indus-${layout.name.replace(/\s+/g, '-').toLowerCase()}` : 'indus';
  const fileBase = layout ? `${planName}-${onTop ? 'roof' : floorIdx === 0 ? 'ground' : `floor${floorIdx}`}` : planName;
  const imageBase = fromOutside ? `${planName}-outside` : `${fileBase}${solid ? '-3d' : ''}`;
  // The side panels only appear once there is a plan; the setup questions and the live search get the full width.
  const focus = building || !!search || (!hasPlan && !busy) || (editing && hasPlan && !busy);
  const status = [...trace].reverse().find((s) => s.status === 'running')?.detail;
  // The brief the current plans came from: the latest one marked as a brief (old sessions: the first user message).
  const briefIdx = useMemo(() => {
    const marked = messages.map((m) => !!m.brief).lastIndexOf(true);
    return marked >= 0 ? marked : messages.findIndex((m) => m.role === 'user');
  }, [messages]);

  const setupScreen = (
    <div className="blueprint-grid flex min-h-[80vh] flex-1 flex-col gap-4 p-4 md:flex-row lg:min-h-0 lg:p-6">
      <div className="flex min-h-0 flex-col items-center md:w-[26rem] md:shrink-0">
        {!editing && <SetupNotice rows={others} max={homes.max} />}
        <SetupWizard
          key={editing ? 'edit' : 'new'}
          value={setup}
          onChange={setSetup}
          onGenerate={generateFromSetup}
          onCancel={editing ? cancelEdit : undefined}
          editing={editing}
          startStep={!editing && params.get('prompt') ? 4 : 0}
          footer={
            editing ? undefined : (
              <RecentList
                heading="Or open a recent plan"
                rows={others}
                max={homes.max}
                onOpen={(id) => {
                  const s = loadSession(id);
                  if (s) restore(s);
                }}
                onRename={(id, n) => {
                  homes.rename(id, n);
                  setRecent(homes.list());
                }}
                onRestored={() => setRecent(homes.list())}
                onDelete={(id) => {
                  homes.remove(id);
                  setRecent(homes.list());
                }}
              />
            )
          }
        />
      </div>
      <div className="paper relative min-h-[45vh] flex-1 overflow-hidden rounded-lg border border-line shadow-sm">
        <div className="absolute inset-0">
          <DraftBoard plot={form} steps={[]} svgRef={draftRef} />
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 right-3 rounded bg-paper/85 px-2 py-1 text-xs text-ink-3">
          Your plot to scale · {form.width}×{form.depth} ft · {form.width * form.depth} sq ft
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col xl:h-screen">
      <StudioHeader
        name="Family studio"
        saved={hasPlan && <SavedName key={sessionId} title={name || titleFor(versions[0].prompt)} onRename={(n) => homes.rename(sessionId, n) && setName(cleanName(n))} />}
        provider={provider}
        action={
          hasPlan && (
            <button onClick={newPlan} aria-label="New plan" className="btn-lux tap inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-50" disabled={busy}>
              <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New plan</span>
            </button>
          )
        }
      />

      <div className={`${ready ? '' : 'invisible '}${focus ? 'grid flex-1 grid-cols-[minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)] xl:min-h-0' : 'grid flex-1 grid-cols-[minmax(0,1fr)] gap-0 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)_auto] xl:min-h-0 xl:grid-rows-1 xl:grid-cols-[320px_minmax(0,1fr)_320px]'}`}>
        {/* Left: plot, conversation, refinements. Hidden while the agents build, so only the build shows. */}
        {!focus && (
        <aside className="flex flex-col border-line bg-paper lg:min-h-0 lg:border-r">
          <div className="panel m-3 mb-0 shrink-0">
            <PlotSummary value={form} />
          </div>
          <div ref={chat} className="mt-3 flex-1 space-y-3 border-t border-line p-3 lg:min-h-0 lg:overflow-y-auto">
            {messages.length > 0 && <p className="kicker px-1 pt-1">Conversation</p>}
            {messages.length === 0 && !busy && (
              <p className="text-sm leading-relaxed text-ink-2">Answer the questions; the plot appears to scale as you go. The agents then design the home floor by floor.</p>
            )}
            {messages.map((m, i) =>
              i === briefIdx && hasPlan ? (
                <div key={i} data-msg className="ml-8">
                  <div className={`rounded-lg px-3.5 py-2.5 text-sm ${editing ? 'border border-accent bg-card text-ink ring-2 ring-accent/20' : 'border border-accent/25 bg-accent-soft text-ink'}`}>
                    <span className="kicker mb-1 block">Your brief</span>
                    {m.text}
                  </div>
                  <div className="mt-1 flex justify-end">
                    <button
                      onClick={() => (editing ? cancelEdit() : editBrief(m))}
                      disabled={busy}
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-ink-3 hover:bg-paper-2 hover:text-ink disabled:opacity-40"
                    >
                      <Pencil className="h-3 w-3" /> {editing ? 'Editing… cancel' : 'Edit brief'}
                    </button>
                  </div>
                </div>
              ) : m.role === 'note' ? (
                <p key={i} className="text-center text-[11px] text-ink-3">
                  {m.text}
                </p>
              ) : (
                <div
                  key={i}
                  data-msg
                  className={
                    m.role === 'user'
                      ? 'ml-8 rounded-lg border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-sm text-ink'
                      : m.role === 'error'
                        ? 'mr-4 rounded-lg border border-err/30 bg-err/5 px-3.5 py-2.5 text-sm text-err'
                        : 'panel mr-4 px-3.5 py-2.5 text-sm leading-relaxed text-ink'
                  }
                >
                  {m.role === 'user' ? m.text : <Prose text={m.text} />}
                </div>
              ),
            )}
            {busy && hasPlan && (
              <div className="panel mr-4 flex items-center gap-2 px-3.5 py-2.5 text-sm text-ink-2">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> Updating the plan…
              </div>
            )}
          </div>
        </aside>
        )}

        {/* Centre: start, progress, plan or compare */}
        <main className={`flex min-h-[75vh] min-w-0 flex-col lg:min-h-0 ${hasPlan ? 'order-first lg:order-none' : ''}`}>
          {search ? (
            <div className="paper blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                {(() => {
                  const { W, D } = plotSize(search.plot);
                  return <LiveSearch W={W} D={D} unit="ft" road={search.plot.roadSide} attempts={search.attempts} tallies={search.tallies} status={status} finished={search.finished} onCaughtUp={handOver} />;
                })()}
              </div>
              <div className="absolute inset-x-3 bottom-3 md:inset-x-auto md:bottom-auto md:right-3 md:top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider?.label} compact title={hasPlan ? 'Updating your plan' : 'Drafting your home'} />
              </div>
            </div>
          ) : editing && hasPlan && !busy ? (
            setupScreen
          ) : hasPlan && layout ? (
            <>
              {!building && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-paper px-3 py-2">
                <div className="flex items-center gap-1" role="group" aria-label="Plan variants">
                  <span className="mr-1 hidden text-xs text-ink-3 sm:inline">Variant</span>
                  {layouts.map((l, i) => (
                    <button
                      key={l.id}
                      onClick={() => {
                        setVariant(i);
                        setSelected(null);
                        setCompare(false);
                      }}
                      aria-pressed={i === variant && !compare}
                      aria-label={`${l.name}, score ${l.scores.overall}`}
                      className={`tap rounded-md px-3 py-1.5 text-sm ${i === variant && !compare ? 'border border-accent/50 bg-accent-soft font-medium text-ink' : 'border border-transparent text-ink-2 hover:bg-paper-2'}`}
                    >
                      {l.name.replace(/^Variant /, '')} <span className={`ml-1 font-mono text-xs ${i === variant && !compare ? 'text-accent-2' : 'text-ink-3'}`}>{l.scores.overall}</span>
                    </button>
                  ))}
                  <button
                    onClick={() => setCompare((c) => !c)}
                    aria-pressed={compare}
                    aria-label="Compare"
                    className={`tap ml-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${compare ? 'bg-accent text-on-accent' : 'border border-line bg-card text-ink-2 hover:border-ink/30'}`}
                    title="See the three variants side by side"
                  >
                    <Columns3 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Compare</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!compare && (
                    <div className="flex rounded-md border border-line bg-card p-0.5" role="group" aria-label="Drawing or 3D view">
                      {(['plan', '3d'] as const).map((k) => (
                        <button key={k} onClick={() => setDim(k)} aria-pressed={dim === k} className={`tap rounded-md px-2.5 py-1 text-xs ${dim === k ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                          {k === 'plan' ? 'Plan' : '3D'}
                        </button>
                      ))}
                    </div>
                  )}
                  {!compare && dim === '3d' && (
                    <button onClick={() => setTurn((t) => (t + 1) % 4)} className="tap inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink-2 hover:border-ink/30" title="Walk round to the next side" aria-label="Turn">
                      <RotateCw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Turn</span>
                    </button>
                  )}
                  {(layout.floors.length > 1 || hasRoof) && (
                    <div className="flex rounded-md border border-line bg-card p-0.5">
                      {layout.floors.map((f) => (
                        <button
                          key={f.level}
                          onClick={() => {
                            setFloor(f.level);
                            setOutside(false);
                            setSelected(null);
                          }}
                          aria-pressed={!onTop && floorIdx === f.level}
                          className={`tap rounded-md px-2.5 py-1 text-xs ${!onTop && floorIdx === f.level ? 'bg-accent text-on-accent' : 'text-ink-2'}`}
                        >
                          {f.level === 0 ? 'Ground' : `Floor ${f.level}`}
                        </button>
                      ))}
                      {hasRoof && (
                        <button
                          onClick={() => {
                            setOutside(true);
                            setSelected(null);
                          }}
                          aria-pressed={onTop}
                          className={`tap rounded-md px-2.5 py-1 text-xs ${onTop ? 'bg-accent text-on-accent' : 'text-ink-2'}`}
                          title={solid ? 'The finished house, with its roof terrace' : 'The roof terrace, stair room and water tank'}
                        >
                          {solid ? 'Outside' : 'Roof'}
                        </button>
                      )}
                    </div>
                  )}
                  <label className="tap flex cursor-pointer items-center gap-1.5 text-xs text-ink-2">
                    <input type="checkbox" checked={showFurniture} onChange={(e) => setShowFurniture(e.target.checked)} className="accent-[var(--c-accent)]" />
                    Furniture
                  </label>
                  {!solid && !compare && (
                    <label className="tap flex cursor-pointer items-center gap-1.5 text-xs text-ink-2" title="Number the doors and windows, as in the list under Export">
                      <input type="checkbox" checked={showMarks} onChange={(e) => setShowMarks(e.target.checked)} className="accent-[var(--c-accent)]" />
                      Door numbers
                    </label>
                  )}
                  <button
                    onClick={() => setCatalogOpen((o) => !o)}
                    disabled={building}
                    aria-pressed={catalogOpen}
                    aria-label="Furniture catalog"
                    className={`tap inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs disabled:opacity-40 ${catalogOpen ? 'bg-accent text-on-accent' : 'border border-line bg-card text-ink-2 hover:border-ink/30'}`}
                    title="Everything the agents can place"
                  >
                    <Library className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Catalog</span>
                  </button>
                  <Versions versions={versions} current={current} onGo={goTo} disabled={busy} />
                  <ExportMenu
                    items={[
                      {
                        group: 'Whole set',
                        label: 'PDF, all drawings',
                        hint: 'A3, to scale',
                        fn: async () => (await import('../components/drawingSet')).downloadSet(layout, { name, brief: messages[briefIdx]?.text.replace(/^Edited brief: /, ''), furniture: showFurniture }, `${planName}-drawings.pdf`),
                      },
                      {
                        label: 'Door and window list',
                        hint: 'Spreadsheet (CSV)',
                        fn: () => downloadText(openingsCsv(openingsOf(layout)), `${planName}-doors-windows.csv`, 'text/csv'),
                      },
                      { group: `CAD drawing (DXF)${onTop ? ', roof plan' : ''}`, label: 'Feet & inches', hint: 'AutoCAD architectural units', fn: () => downloadDxf(layout, planFloor, 'in', `${fileBase}.dxf`) },
                      { label: 'Millimetres', hint: 'Metric CAD', fn: () => downloadDxf(layout, planFloor, 'mm', `${fileBase}-mm.dxf`) },
                      { group: 'Image', label: 'PNG', hint: 'As shown', fn: () => svgRef.current && downloadPng(svgRef.current, `${imageBase}.png`) },
                      ...(solid && !compare ? [] : [{ label: 'Blueprint PNG', hint: 'White on blue', fn: () => svgRef.current && downloadPng(svgRef.current, `${fileBase}-blueprint.png`, true) }]),
                      { label: 'SVG', hint: 'Vector, as shown', fn: () => svgRef.current && downloadSvg(svgRef.current, `${imageBase}.svg`) },
                      ...(solid && !compare ? [] : [{ label: 'Blueprint SVG', hint: 'Vector, white on blue', fn: () => svgRef.current && downloadSvg(svgRef.current, `${fileBase}-blueprint.svg`, true) }]),
                      { group: 'Data', label: 'JSON', hint: 'Rooms, doors, scores', fn: () => downloadJson({ requirements: version.requirements, constraints: version.constraints, layout, citations: version.citations }, `${fileBase}.json`) },
                    ]}
                  />
                </div>
              </div>
              )}
              {compare ? (
                <CompareGrid
                  layouts={layouts}
                  floor={floorIdx}
                  onPick={(i) => {
                    setVariant(i);
                    setCompare(false);
                  }}
                />
              ) : (
                <div className="paper blueprint-grid relative flex-1 lg:min-h-0">
                  <PlanCanvas
                    resetKey={`${current}-${variant}-${onTop ? 'top' : floorIdx}-${dim}`}
                    overlay={
                      <>
                        {building && (
                          <AgentBuild
                            key={build!.key}
                            svg={svgRef}
                            layout={layout}
                            floor={floorIdx}
                            onPlaced={(k) => setPlaced((p) => new Set(p).add(k))}
                            onDone={nextFloor}
                            title={layout.floors.length > 1 ? `Building the ${['ground', 'first', 'second', 'third'][floorIdx] ?? `level ${floorIdx}`} floor (${floorIdx + 1} of ${layout.floors.length})` : 'Agents are building'}
                          />
                        )}
                        {catalogOpen && !building && <CatalogPanel layout={layout} onClose={() => setCatalogOpen(false)} />}
                        {selected && !building && <RoomDetails layout={layout} floor={onTop ? layout.floors.length - 1 : floorIdx} roomId={selected} onClose={() => setSelected(null)} />}
                        {!selected && !building && <p className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-13rem)] truncate rounded bg-paper/85 px-2 py-1 text-xs text-ink-3"><span className="sm:hidden">{onTop ? 'Pinch to zoom' : 'Tap a room · pinch to zoom'}</span><span className="hidden sm:inline">{layout.strategy} · footprint {Math.round(layout.builtArea)} sq ft{onTop ? ' · ' : ' · click a room for details, '}scroll to zoom, drag to pan</span></p>}
                      </>
                    }
                  >
                    <div className={`h-full w-full p-3 pb-14 transition-[opacity,padding] duration-300 ${busy ? 'opacity-40' : ''} ${building ? 'pt-40 sm:pl-64 sm:pt-3' : catalogOpen ? 'sm:pl-60' : ''}`}>
                      {solid ? (
                        <House3D
                          key={`${current}-${variant}`}
                          ref={svgRef}
                          layout={layout}
                          floor={floorIdx}
                          turn={turn}
                          start="now"
                          stacked
                          outside={fromOutside}
                          furniture={showFurniture}
                          marked={[hover, selected]}
                          onSelect={(id) => setSelected((s) => (s === id ? null : id))}
                          className="h-full w-full"
                        />
                      ) : (
                      <PlanView
                        ref={svgRef}
                        layout={layout}
                        floor={planFloor}
                        marks={showMarks}
                        highlight={hover}
                        onHover={setHover}
                        showFurniture={showFurniture}
                        placed={building ? placed : undefined}
                        selected={selected}
                        onSelect={(id) => setSelected((s) => (s === id ? null : id))}
                      />
                      )}
                    </div>
                  </PlanCanvas>
                </div>
              )}
              {!building && (
                <div className="rise border-t border-line bg-paper px-3 py-3">
                  <div className="mx-auto max-w-3xl">
                    {!busy && (
                      <div className="scroll-row mb-2 items-center gap-1.5">
                        <span className="kicker mr-1 shrink-0">Try</span>
                        {REFINE_EXAMPLES.filter((e) => !/lawn/i.test(e) || layout?.open.some((o) => o.kind === 'lawn')).map((e) => (
                          <button key={e} onClick={() => run(e, 'refine')} className="tap shrink-0 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-2 hover:border-accent hover:bg-accent-soft hover:text-ink">
                            {e}
                          </button>
                        ))}
                      </div>
                    )}
                    <Composer value={input} onChange={setInput} onSubmit={submit} busy={busy} placeholder="Describe a change, e.g. “bigger lawn, add a balcony”" label="Refine plan" />
                  </div>
                </div>
              )}
            </>
          ) : busy ? (
            <div className="paper blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                <DraftBoard plot={form} steps={trace} svgRef={draftRef} />
              </div>
              <div className="absolute inset-x-3 bottom-3 md:inset-x-auto md:bottom-auto md:right-3 md:top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider?.label} compact title="Drafting your home" />
              </div>
            </div>
          ) : (
            setupScreen
          )}
        </main>

        {/* Right: review and agent trace (after the build) */}
        {!focus && (
        <aside className="space-y-3 border-t border-line bg-paper p-3 lg:col-span-2 xl:col-span-1 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0">
          {layout && <ReviewPanel layout={layout} citations={version.citations} onHoverRoom={setHover} onSelectRoom={(id) => {
                const lv = layout.floors.findIndex((f) => f.rooms.some((r) => r.id === id));
                if (lv >= 0) setFloor(lv);
                setOutside(false);
                setCompare(false);
                setSelected(id);
              }}
            >
              <CostPanel key={sessionId} layout={layout} file={planName} name={name} brief={messages[briefIdx]?.text.replace(/^Edited brief: /, '')} />
            </ReviewPanel>}
          <div className="panel">
            <AgentTrace steps={trace} busy={busy} />
          </div>
        </aside>
        )}
      </div>
    </div>
  );
}

function CompareGrid({ layouts, floor, onPick }: { layouts: Layout[]; floor: number; onPick: (i: number) => void }) {
  const [prices] = usePrices();
  const costs = useMemo(() => layouts.map((l) => estimate(l, prices)), [layouts, prices]);
  const against = compareCosts(costs.map((c) => c.total));
  return (
    <div className="paper blueprint-grid grid flex-1 gap-3 overflow-y-auto p-3 lg:min-h-0 lg:grid-cols-3">
      {layouts.map((l, i) => {
        const issues = l.issues.filter((x) => x.severity !== 'info');
        return (
          <button key={l.id} onClick={() => onPick(i)} className="group flex min-h-[320px] flex-col rounded-lg border border-line bg-card p-3 text-left shadow-sm hover:border-accent">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-lg">{l.name}</span>
              <span className="font-display text-2xl">
                {l.scores.overall}
                <span className="text-sm text-ink-3">/100</span>
              </span>
            </div>
            <p className="text-xs text-ink-3">
              {l.strategy} · {Math.round(l.builtArea)} sq ft footprint
            </p>
            <div className="my-2 min-h-0 flex-1">
              <PlanView layout={l} floor={Math.min(floor, l.floors.length - 1)} showFurniture compact />
            </div>
            <div className="grid grid-cols-5 gap-1 text-center text-[10px] text-ink-3">
              {(
                [
                  ['placement', 'Zoning'],
                  ['adjacency', 'Access'],
                  ['proportions', 'Sizes'],
                  ['spaceUse', 'Space'],
                  ['daylight', 'Light'],
                ] as const
              ).map(([k, n]) => (
                <div key={k} className="rounded bg-paper py-1">
                  <div className="font-mono text-xs text-ink">{l.scores[k] ?? '–'}</div>
                  {n}
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-line/60 pt-2 text-xs">
              <span className="text-ink-3">
                Cost to build, {prices.quality}
                {prices.city !== 'average' && `, ${CITIES[prices.city][0]}`}
                {prices.gst && ', with GST'}
              </span>
              <span className="shrink-0 text-right font-mono text-sm text-ink">{fmtInr(costs[i].total)}</span>
            </div>
            {layouts.length > 1 && (
              <p className="flex justify-between gap-2 text-[11px] text-ink-3">
                <span>{Math.round(costs[i].builtUp).toLocaleString('en-IN')} sq ft built</span>
                <span className={against[i] === 'lowest' ? 'text-ok' : ''}>{against[i] === 'lowest' ? 'Lowest cost' : against[i] === 'same' ? (against.includes('lowest') ? 'Close to the lowest' : 'About the same') : `${fmtInr(against[i])} more`}</span>
              </p>
            )}
            {!!prices.budget && <p className={`text-[11px] ${costs[i].total > prices.budget ? 'text-err' : 'text-ok'}`}>{costs[i].total > prices.budget ? `${fmtInr(costs[i].total - prices.budget)} over your budget` : 'Inside your budget'}</p>}
            <p className="mt-2 text-xs text-ink-2">{issues.length ? `${issues.length} thing${issues.length > 1 ? 's' : ''} to review: ${issues[0].message}` : 'All rule checks pass.'}</p>
            <span className="mt-2 text-xs font-medium text-accent">Open this variant →</span>
          </button>
        );
      })}
    </div>
  );
}

function Versions({ versions, current, onGo, disabled }: { versions: Version[]; current: number; onGo: (i: number) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  if (versions.length === 0) return null;
  return (
    <div ref={box} className="relative flex items-center rounded-lg border border-line">
      <button onClick={() => onGo(current - 1)} disabled={disabled || current <= 0} className="tap grid h-7 w-7 place-items-center text-ink-2 hover:bg-paper-2 disabled:text-ink-3/50" title="Undo last change (Ctrl+Z)" aria-label="Undo">
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Version ${current + 1} of ${versions.length}, show history`} className="tap inline-flex h-7 items-center gap-1 border-x border-line px-2 text-xs text-ink-2 hover:bg-paper-2" title="Version history">
        <History className="h-3.5 w-3.5" /> v{current + 1}/{versions.length}
      </button>
      <button onClick={() => onGo(current + 1)} disabled={disabled || current >= versions.length - 1} className="tap grid h-7 w-7 place-items-center text-ink-2 hover:bg-paper-2 disabled:text-ink-3/50" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
        <Redo2 className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 max-h-[60vh] w-72 max-w-[80vw] overflow-y-auto rounded-lg border border-line bg-popover shadow-2xl">
          <p className="border-b border-line px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Versions</p>
          {versions.map((v, i) => (
            <button
              key={i}
              disabled={disabled}
              onClick={() => {
                onGo(i);
                setOpen(false);
              }}
              className={`flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-paper-2 ${i === current ? 'bg-accent-soft/60' : ''}`}
            >
              <span className="font-mono text-ink-3">v{i + 1}</span>
              <span className="flex-1">
                <span className="line-clamp-2">{v.prompt}</span>
                <span className="text-ink-3">
                  best {v.layouts[0]?.scores.overall}/100 · {timeAgo(v.at)}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
