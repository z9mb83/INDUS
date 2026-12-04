'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Columns3, Download, History, Library, Loader2, Pencil, Play, Plus, Redo2, Undo2, X } from 'lucide-react';
import type { FormState } from '../components/PlotForm';
import PlanView from '../components/PlanView';
import PlanCanvas from '../components/PlanCanvas';
import RoomDetails from '../components/RoomDetails';
import PlotForm from '../components/PlotForm';
import AgentTrace, { type TraceStep } from '../components/AgentTrace';
import ProgressTimeline, { recordDuration } from '../components/ProgressTimeline';
import ReviewPanel from '../components/ReviewPanel';
import AgentBuild, { CatalogPanel } from '../components/AgentBuild';
import { DraftBoard, LiveCursors } from '../components/LiveAgents';
import SetupWizard, { DEFAULT_SETUP, briefFrom, setupFromPrompt, setupFromRequirements, type Setup } from '../components/SetupWizard';
import type { AgentEvent, Layout } from '@/lib/schema';
import { downloadDxf, downloadJson, downloadPng, downloadSvg } from '../components/exporters';
import { deleteSession, latestSession, listSessions, loadSession, newId, saveSession, timeAgo, titleFor, type ChatMessage, type Session, type Version } from '../components/sessions';

const REFINE_EXAMPLES = ['Make the lawn bigger', 'Move the kitchen to the north-west', 'Living room more spacious', 'Add a study'];

export default function Studio() {
  const params = useSearchParams();
  const [sessionId, setSessionId] = useState(newId);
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
  const [provider, setProvider] = useState<{ label: string; configured: boolean } | null>(null);
  // Agent cursors replaying the build of a fresh plan: rooms, openings, furniture and decor dragged in from the toolbar.
  const [build, setBuild] = useState<{ layout: Layout; floor: number; key: number } | null>(null);
  const [placed, setPlaced] = useState<Set<string>>(new Set());
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [recent, setRecent] = useState<ReturnType<typeof listSessions>>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const draftRef = useRef<SVGSVGElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  const version = versions[current];
  const layouts = version?.layouts ?? [];
  const hasPlan = layouts.length > 0;
  const layout: Layout | undefined = layouts[Math.min(variant, layouts.length - 1)];
  const floorIdx = layout ? Math.min(floor, layout.floors.length - 1) : 0;

  // ---- persistence: restore the last plan on load (unless a new prompt came in the URL), autosave after changes ----
  const restore = useCallback((s: Session) => {
    setEditing(false);
    setSessionId(s.id);
    setCreatedAt(s.createdAt);
    setForm(s.form);
    setMessages(s.messages);
    setVersions(s.versions);
    setCurrent(s.current);
    setVariant(0);
    setFloor(0);
    setSelected(null);
    setCompare(false);
    setTrace([]);
  }, []);

  useEffect(() => {
    const id = params.get('session');
    const s = id ? loadSession(id) : params.get('prompt') || params.get('new') ? undefined : latestSession();
    if (s) restore(s);
    setRecent(listSessions());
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

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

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
    const onEvent = (ev: AgentEvent) => {
      if (ev.type === 'step') {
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
        startBuild(ev.layouts[0]);
        if (mode === 'plan') setForm({ width: ev.requirements.plot.width, depth: ev.requirements.plot.depth, roadSide: ev.requirements.plot.roadSide, floors: ev.requirements.plot.floors });
        setMessages((m) => [...m, { role: 'agent', text: ev.explanation }]);
        if (ev.provider) recordDuration(ev.provider, Date.now() - t0);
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
    setCreatedAt(Date.now());
    setVersions([]);
    setCurrent(-1);
    setMessages([]);
    setTrace([]);
    setSelected(null);
    setCompare(false);
    setRecent(listSessions());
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
  const fileBase = layout ? `indus-${layout.name.replace(/\s+/g, '-').toLowerCase()}-${floorIdx === 0 ? 'ground' : `floor${floorIdx}`}` : 'indus';
  const others = useMemo(() => recent.filter((r) => r.id !== sessionId), [recent, sessionId]);
  const building = !!build && build.layout === layout && build.floor === floorIdx && !compare;
  // The brief the current plans came from: the latest one marked as a brief (old sessions: the first user message).
  const briefIdx = useMemo(() => {
    const marked = messages.map((m) => !!m.brief).lastIndexOf(true);
    return marked >= 0 ? marked : messages.findIndex((m) => m.role === 'user');
  }, [messages]);

  const setupScreen = (
    <div className="blueprint-grid flex min-h-[80vh] flex-1 flex-col gap-4 p-4 md:flex-row lg:min-h-0 lg:p-6">
      <div className="flex min-h-0 items-start justify-center md:w-[26rem] md:shrink-0">
        <SetupWizard
          key={editing ? 'edit' : 'new'}
          value={setup}
          onChange={setSetup}
          onGenerate={generateFromSetup}
          onCancel={editing ? cancelEdit : undefined}
          editing={editing}
          startStep={!editing && params.get('prompt') ? 4 : 0}
          footer={
            !editing && others.length > 0 ? (
              <div className="border-t border-line pt-3">
                <h3 className="kicker">Or open a recent plan</h3>
                <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-lg border border-line">
                  {others.slice(0, 4).map((r) => (
                    <li key={r.id} className="group flex items-center">
                      <button
                        onClick={() => {
                          const s = loadSession(r.id);
                          if (s) restore(s);
                        }}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-paper"
                      >
                        <span className="truncate text-xs">{r.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-ink-3">{timeAgo(r.updatedAt)}</span>
                      </button>
                      <button
                        onClick={() => {
                          deleteSession(r.id);
                          setRecent(listSessions());
                        }}
                        className="px-2 text-ink-3 opacity-0 hover:text-err group-hover:opacity-100"
                        aria-label={`Delete ${r.title}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : undefined
          }
        />
      </div>
      <div className="relative min-h-[45vh] flex-1 overflow-hidden rounded-lg border border-line bg-card/50 shadow-sm">
        <div className="absolute inset-0">
          <DraftBoard plot={form} steps={[]} svgRef={draftRef} />
        </div>
        <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-ink-3">
          Your plot to scale · {form.width}×{form.depth} ft · {form.width * form.depth} sq ft
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col xl:h-screen">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line/70 bg-paper/85 px-5 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-md bg-ink font-display text-lg text-paper">I</div>
            <span className="font-display text-2xl tracking-tight">INDUS</span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-0.5 text-xs text-ink-2 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Studio
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {provider && (
            <span className={`hidden rounded-md border bg-card px-2.5 py-1 sm:inline ${provider.configured ? 'border-line text-ink-2' : 'border-warn/40 text-warn'}`} title="Model serving the agents">
              {provider.label}
              {!provider.configured && ' · key missing, using rules'}
            </span>
          )}
          {hasPlan && (
            <button onClick={newPlan} className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-2 disabled:opacity-50" disabled={busy}>
              <Plus className="h-3.5 w-3.5" /> New plan
            </button>
          )}
        </div>
      </header>

      <div className="grid flex-1 gap-0 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)_auto] xl:min-h-0 xl:grid-rows-1 xl:grid-cols-[320px_minmax(0,1fr)_320px]">
        {/* Left: plot, conversation, refinements */}
        <aside className="flex flex-col border-line bg-paper lg:min-h-0 lg:border-r">
          <div className="panel m-3 mb-0 shrink-0">
            <PlotForm value={form} onChange={setForm} disabled={busy || (hasPlan && !editing)} />
            {hasPlan && !editing && <p className="mt-2 text-xs text-ink-3">The plot comes from your brief. Use “Edit brief” below to change it.</p>}
          </div>
          <div className="scrollbar-thin mt-3 max-h-[45vh] flex-1 space-y-3 overflow-y-auto border-t border-line p-3 lg:max-h-none lg:min-h-0">
            {messages.length > 0 && <p className="kicker px-1 pt-1">Conversation</p>}
            {messages.length === 0 && !busy && (
              <p className="text-sm leading-relaxed text-ink-2">Answer the questions in the middle; the plot appears to scale as you go. The agents then design the home floor by floor.</p>
            )}
            {messages.map((m, i) =>
              i === briefIdx && hasPlan ? (
                <div key={i} className="ml-8">
                  <div className={`rounded-lg px-3.5 py-2.5 text-sm ${editing ? 'border border-accent bg-card text-ink ring-2 ring-accent/20' : 'border border-accent/25 bg-accent-soft text-ink'}`}>
                    <span className="kicker mb-1 block">Your brief</span>
                    {m.text}
                  </div>
                  <div className="mt-1 flex justify-end">
                    <button
                      onClick={() => (editing ? cancelEdit() : editBrief(m))}
                      disabled={busy}
                      className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-ink-3 hover:bg-paper-2 hover:text-ink disabled:opacity-40"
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
                  className={
                    m.role === 'user'
                      ? 'ml-8 rounded-lg border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-sm text-ink'
                      : m.role === 'error'
                        ? 'mr-4 rounded-lg border border-err/30 bg-err/5 px-3.5 py-2.5 text-sm text-err'
                        : 'panel mr-4 px-3.5 py-2.5 text-sm leading-relaxed text-ink'
                  }
                >
                  {m.text}
                </div>
              ),
            )}
            {busy && hasPlan && (
              <div className="panel mr-4 flex items-center gap-2 px-3.5 py-2.5 text-sm text-ink-2">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> Updating the plan…
              </div>
            )}
            <div ref={chatEnd} />
          </div>
        </aside>

        {/* Centre: start, progress, plan or compare */}
        <main className="flex min-h-[75vh] flex-col lg:min-h-0">
          {editing && hasPlan && !busy ? (
            setupScreen
          ) : hasPlan && layout ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-3 py-2">
                <div className="flex items-center gap-1">
                  {layouts.map((l, i) => (
                    <button
                      key={l.id}
                      onClick={() => {
                        setVariant(i);
                        setSelected(null);
                        setCompare(false);
                      }}
                      className={`rounded-md px-3 py-1.5 text-sm ${i === variant && !compare ? 'border border-line bg-card font-medium text-ink shadow-sm' : 'border border-transparent text-ink-2 hover:bg-paper-2'}`}
                    >
                      {l.name} <span className={`ml-1 font-mono text-xs ${i === variant && !compare ? 'text-accent-2' : 'text-ink-3'}`}>{l.scores.overall}</span>
                    </button>
                  ))}
                  <button
                    onClick={() => setCompare((c) => !c)}
                    className={`ml-1 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${compare ? 'bg-accent text-white' : 'border border-line bg-card text-ink-2 hover:border-ink/30'}`}
                    title="See the three variants side by side"
                  >
                    <Columns3 className="h-3.5 w-3.5" /> Compare
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {layout.floors.length > 1 && (
                    <div className="flex rounded-md border border-line bg-card p-0.5">
                      {layout.floors.map((f) => (
                        <button
                          key={f.level}
                          onClick={() => {
                            setFloor(f.level);
                            setSelected(null);
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs ${floorIdx === f.level ? 'bg-accent text-white' : 'text-ink-2'}`}
                        >
                          {f.level === 0 ? 'Ground' : `Floor ${f.level}`}
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-2">
                    <input type="checkbox" checked={showFurniture} onChange={(e) => setShowFurniture(e.target.checked)} className="accent-[#5f7a68]" />
                    Furniture
                  </label>
                  <button
                    onClick={() => startBuild(layout)}
                    disabled={busy || building}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink-2 hover:border-ink/30 disabled:opacity-40"
                    title="Watch the agents build this plan again"
                  >
                    <Play className="h-3.5 w-3.5" /> Watch build
                  </button>
                  <button
                    onClick={() => setCatalogOpen((o) => !o)}
                    disabled={building}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs disabled:opacity-40 ${catalogOpen ? 'bg-accent text-white' : 'border border-line bg-card text-ink-2 hover:border-ink/30'}`}
                    title="Everything the agents can place"
                  >
                    <Library className="h-3.5 w-3.5" /> Catalog
                  </button>
                  <Versions versions={versions} current={current} onGo={goTo} disabled={busy} />
                  <ExportMenu
                    items={[
                      { group: 'CAD drawing (DXF)', label: 'Feet & inches', hint: 'AutoCAD architectural units', fn: () => downloadDxf(layout, floorIdx, 'in', `${fileBase}.dxf`) },
                      { label: 'Millimetres', hint: 'Metric CAD', fn: () => downloadDxf(layout, floorIdx, 'mm', `${fileBase}-mm.dxf`) },
                      { group: 'Image', label: 'PNG', hint: 'As shown', fn: () => svgRef.current && downloadPng(svgRef.current, `${fileBase}.png`) },
                      { label: 'Blueprint PNG', hint: 'White on blue', fn: () => svgRef.current && downloadPng(svgRef.current, `${fileBase}-blueprint.png`, true) },
                      { label: 'SVG', hint: 'Vector, as shown', fn: () => svgRef.current && downloadSvg(svgRef.current, `${fileBase}.svg`) },
                      { label: 'Blueprint SVG', hint: 'Vector, white on blue', fn: () => svgRef.current && downloadSvg(svgRef.current, `${fileBase}-blueprint.svg`, true) },
                      { group: 'Data', label: 'JSON', hint: 'Rooms, doors, scores', fn: () => downloadJson({ requirements: version.requirements, constraints: version.constraints, layout, citations: version.citations }, `${fileBase}.json`) },
                    ]}
                  />
                </div>
              </div>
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
                <div className="blueprint-grid relative flex-1 lg:min-h-0">
                  <PlanCanvas
                    resetKey={`${current}-${variant}-${floorIdx}`}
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
                            onSkip={() => setBuild(null)}
                            title={layout.floors.length > 1 ? `Building the ${['ground', 'first', 'second', 'third'][floorIdx] ?? `level ${floorIdx}`} floor (${floorIdx + 1} of ${layout.floors.length})` : 'Agents are building'}
                          />
                        )}
                        {catalogOpen && !building && <CatalogPanel layout={layout} onClose={() => setCatalogOpen(false)} />}
                        {selected && !building && <RoomDetails layout={layout} floor={floorIdx} roomId={selected} onClose={() => setSelected(null)} />}
                        {busy && <LiveCursors svg={svgRef} plot={layout.plot} steps={trace} />}
                        {busy && (
                          <div className="absolute left-1/2 top-3 -translate-x-1/2">
                            <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider?.label} compact />
                          </div>
                        )}
                        {!selected && !building && <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-ink-3">{layout.strategy} · footprint {Math.round(layout.builtArea)} sq ft · click a room for details, scroll to zoom, drag to pan</p>}
                      </>
                    }
                  >
                    <div className={`h-full w-full p-3 transition-[opacity,padding] duration-300 ${busy ? 'opacity-40' : ''} ${building || catalogOpen ? 'pl-60' : ''}`}>
                      <PlanView
                        ref={svgRef}
                        layout={layout}
                        floor={floorIdx}
                        highlight={hover}
                        onHover={setHover}
                        showFurniture={showFurniture}
                        placed={building ? placed : undefined}
                        selected={selected}
                        onSelect={(id) => setSelected((s) => (s === id ? null : id))}
                      />
                    </div>
                  </PlanCanvas>
                </div>
              )}
              {!building && (
                <div className="rise border-t border-line bg-paper px-3 py-3">
                  <div className="mx-auto max-w-3xl">
                    {!busy && (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="kicker mr-1">Want changes?</span>
                        {REFINE_EXAMPLES.map((e) => (
                          <button key={e} onClick={() => run(e, 'refine')} className="rounded-md border border-line bg-card px-2.5 py-1 text-xs text-ink-2 hover:border-accent hover:bg-accent-soft hover:text-ink">
                            {e}
                          </button>
                        ))}
                      </div>
                    )}
                    <Composer value={input} onChange={setInput} onSubmit={submit} busy={busy} placeholder="Describe a change, e.g. “bigger lawn, kitchen next to dining, add a balcony”" label="Refine plan" />
                  </div>
                </div>
              )}
            </>
          ) : busy ? (
            <div className="blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                <DraftBoard plot={form} steps={trace} svgRef={draftRef} />
              </div>
              <div className="absolute right-3 top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider?.label} compact title="Drafting your home" />
              </div>
            </div>
          ) : (
            setupScreen
          )}
        </main>

        {/* Right: review and agent trace */}
        <aside className="scrollbar-thin space-y-3 border-t border-line bg-paper p-3 lg:col-span-2 xl:col-span-1 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0">
          {layout && <ReviewPanel layout={layout} citations={version.citations} onHoverRoom={setHover} onSelectRoom={(id) => {
                const lv = layout.floors.findIndex((f) => f.rooms.some((r) => r.id === id));
                if (lv >= 0) setFloor(lv);
                setCompare(false);
                setSelected(id);
              }}
            />}
          <div className="panel">
            <AgentTrace steps={trace} busy={busy} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function Composer({ value, onChange, onSubmit, busy, placeholder, label, big = false }: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean; placeholder: string; label: string; big?: boolean }) {
  return (
    <div className={`flex items-end gap-2 rounded-lg bg-card p-2 shadow-sm ${big ? '' : 'border border-line focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15'}`}>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSubmit();
          }
        }}
        rows={big ? 3 : 2}
        placeholder={placeholder}
        aria-label={label}
        className={`max-h-48 flex-1 resize-none bg-transparent px-1.5 outline-none placeholder:text-ink-3 ${big ? 'min-h-[76px] text-base' : 'min-h-[44px] text-sm'}`}
        disabled={busy}
        autoFocus={big}
      />
      <button
        onClick={onSubmit}
        disabled={busy || !value.trim()}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent font-medium text-white hover:bg-accent-2 disabled:bg-ink-3/40 ${big ? 'h-10 px-4 text-sm' : 'h-9 w-9'}`}
        aria-label={label}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : big ? <>{label} <ArrowUp className="h-4 w-4" /></> : <ArrowUp className="h-4 w-4" />}
      </button>
    </div>
  );
}

function CompareGrid({ layouts, floor, onPick }: { layouts: Layout[]; floor: number; onPick: (i: number) => void }) {
  return (
    <div className="blueprint-grid grid flex-1 gap-3 overflow-y-auto p-3 lg:min-h-0 lg:grid-cols-3">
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
            <div className="grid grid-cols-4 gap-1 text-center text-[10px] text-ink-3">
              {(
                [
                  ['placement', 'Zoning'],
                  ['adjacency', 'Access'],
                  ['proportions', 'Sizes'],
                  ['spaceUse', 'Space'],
                ] as const
              ).map(([k, n]) => (
                <div key={k} className="rounded bg-paper py-1">
                  <div className="font-mono text-xs text-ink">{l.scores[k]}</div>
                  {n}
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-2">{issues.length ? `${issues.length} thing${issues.length > 1 ? 's' : ''} to review: ${issues[0].message}` : 'All rule checks pass.'}</p>
            <span className="mt-2 text-xs font-medium text-accent opacity-0 group-hover:opacity-100">Open this variant →</span>
          </button>
        );
      })}
    </div>
  );
}

function Versions({ versions, current, onGo, disabled }: { versions: Version[]; current: number; onGo: (i: number) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  if (versions.length === 0) return null;
  return (
    <div className="relative flex items-center rounded-lg border border-line">
      <button onClick={() => onGo(current - 1)} disabled={disabled || current <= 0} className="grid h-7 w-7 place-items-center text-ink-2 hover:bg-paper-2 disabled:text-ink-3/50" title="Undo last change (Ctrl+Z)" aria-label="Undo">
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => setOpen((o) => !o)} className="inline-flex h-7 items-center gap-1 border-x border-line px-2 text-xs text-ink-2 hover:bg-paper-2" title="Version history">
        <History className="h-3.5 w-3.5" /> v{current + 1}/{versions.length}
      </button>
      <button onClick={() => onGo(current + 1)} disabled={disabled || current >= versions.length - 1} className="grid h-7 w-7 place-items-center text-ink-2 hover:bg-paper-2 disabled:text-ink-3/50" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
        <Redo2 className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-72 overflow-hidden rounded-lg border border-line bg-card shadow-lg" onMouseLeave={() => setOpen(false)}>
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

interface ExportItem {
  group?: string;
  label: string;
  hint: string;
  fn: () => void;
}

function ExportMenu({ items }: { items: ExportItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-paper hover:bg-ink/90">
        <Download className="h-3.5 w-3.5" /> Export
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-60 overflow-hidden rounded-lg border border-line bg-card py-1 shadow-lg" onMouseLeave={() => setOpen(false)}>
          {items.map((it) => (
            <div key={it.label}>
              {it.group && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-ink-3">{it.group}</p>}
              <button
                onClick={() => {
                  it.fn();
                  setOpen(false);
                }}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-paper-2"
              >
                <span>{it.label}</span>
                <span className="text-[11px] text-ink-3">{it.hint}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
