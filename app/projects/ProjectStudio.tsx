'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Pencil, Play, Plus, Redo2, Undo2 } from 'lucide-react';
import type { Citation } from '@/lib/schema';
import type { ProjectEvent } from '@/lib/agents/project-graph';
import { floorsLabel } from '@/lib/project/massing';
import { fmtInr } from '@/lib/project/regs';
import type { ProjectInput, ProjectLayout } from '@/lib/project/types';
import PlanCanvas from '../components/PlanCanvas';
import AgentTrace, { type TraceStep } from '../components/AgentTrace';
import ProgressTimeline, { recordDuration, type Stage } from '../components/ProgressTimeline';
import { LiveCursors } from '../components/LiveAgents';
import { Composer, ExportMenu } from '../components/StudioParts';
import { downloadJson, downloadPng, downloadSvg, downloadText } from '../components/exporters';
import SitePlanView from '../components/project/SitePlanView';
import FloorPlateView from '../components/project/FloorPlateView';
import FeasibilityPanel from '../components/project/FeasibilityPanel';
import ProjectBuild from '../components/project/ProjectBuild';
import LiveSearch from '../components/LiveSearch';
import type { Attempt, Tally } from '@/lib/search';
import ProjectWizard, { DEFAULT_PROJECT, setupSummary, type ProjectSetup } from '../components/project/ProjectWizard';

interface PVersion {
  prompt: string;
  at: number;
  input: ProjectInput;
  layouts: ProjectLayout[];
  citations: Citation[];
  explanation: string;
}
interface Msg {
  role: 'user' | 'agent' | 'error';
  text: string;
  brief?: boolean;
}
interface Saved {
  setup: ProjectSetup;
  versions: PVersion[];
  current: number;
  messages: Msg[];
}

const KEY = 'indus:project';
const CHANGES = ['Add one more tower', 'Park in the middle', 'More 3BHK', 'Raise sale rate to 9000'];
const STAGES: Stage[] = [
  { key: 'read', nodes: ['parse'], title: 'Reading the land and flat mix', hint: '' },
  { key: 'rules', nodes: ['retrieve'], title: 'Looking up FSI, setback and fire rules', hint: '' },
  { key: 'mass', nodes: ['solve', 'review', 'critic'], title: 'Placing towers, parking and park', hint: '' },
  { key: 'explain', nodes: ['explain'], title: 'Writing the feasibility summary', hint: '' },
];

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return s && Array.isArray(s.versions) ? s : null;
  } catch {
    return null;
  }
}

/** Empty land to scale while the agents work, so their cursors have somewhere to work. */
function LandDraft({ input, steps, svgRef }: { input: ProjectInput; steps: TraceStep[]; svgRef: React.RefObject<SVGSVGElement | null> }) {
  const main = input.land.roads[0].side;
  const [W, D] = main === 'N' || main === 'S' ? [input.land.width, input.land.depth] : [input.land.depth, input.land.width];
  const pad = Math.max(10, Math.max(W, D) * 0.07);
  const fs = Math.max(1.6, Math.max(W, D) / 70);
  return (
    <div className="relative h-full w-full">
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${D + 2 * pad}`} className="h-full w-full p-4">
        <rect x={0} y={0} width={W} height={D} fill="#fbfaf6" stroke="#1a1f2e" strokeWidth={0.35} strokeDasharray="3 1 0.6 1" />
        <text x={W / 2} y={-fs} textAnchor="middle" fontSize={fs} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
          {W} m
        </text>
        <text x={-fs} y={D / 2} textAnchor="middle" fontSize={fs} fill="#4a5160" transform={`rotate(-90 ${-fs} ${D / 2})`} style={{ fontFamily: 'var(--font-mono)' }}>
          {D} m
        </text>
        {steps.some((s) => s.node === 'solve') && <rect x={W * 0.1} y={D * 0.1} width={W * 0.8} height={D * 0.8} fill="none" stroke="#9aa0ab" strokeWidth={0.25} strokeDasharray="2 1.4" className="pulse-dot" />}
      </svg>
      <LiveCursors svg={svgRef} plot={{ width: W, depth: D, roadSide: 'N' }} steps={steps} />
    </div>
  );
}

export default function ProjectStudio() {
  const [setup, setSetup] = useState<ProjectSetup>(DEFAULT_PROJECT);
  const [versions, setVersions] = useState<PVersion[]>([]);
  const [current, setCurrent] = useState(0);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [option, setOption] = useState(0);
  const [view, setView] = useState<string>('site'); // 'site' or a tower id
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [build, setBuild] = useState<{ layout: ProjectLayout; key: number } | null>(null);
  const [placed, setPlaced] = useState<Set<string>>(new Set());
  const [text, setText] = useState('');
  // The live search: real attempts from the solver while the agents work, until the canvas has shown them all.
  const [search, setSearch] = useState<{ attempts: Attempt[]; tallies: Tally[]; finished: boolean; land: ProjectInput['land'] } | null>(null);
  const [provider, setProvider] = useState<{ label: string; configured: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const draftRef = useRef<SVGSVGElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('new') ? null : load();
    if (s) {
      setSetup(s.setup);
      setVersions(s.versions);
      setCurrent(Math.min(s.current, s.versions.length - 1));
      setMessages(s.messages);
    }
    loaded.current = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => setProvider({ label: h.label ?? 'model', configured: !!h.configured }))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ setup, versions, current, messages } satisfies Saved));
    } catch {
      /* storage full */
    }
  }, [setup, versions, current, messages]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const version = versions[current];
  const layout = version?.layouts[Math.min(option, version.layouts.length - 1)];
  const hasPlan = !!layout;
  const building = !!build && build.layout === layout && view === 'site';
  const focus = building || !!search;
  const status = [...trace].reverse().find((s) => s.status === 'running')?.detail;
  const tower = layout?.towers.find((t) => t.id === view);
  const plates = useMemo(() => {
    // One entry per distinct typical floor.
    const seen = new Map<string, string>();
    for (const t of layout?.towers ?? []) {
      const sig = JSON.stringify(t.perFloor) + t.plate.length;
      if (!seen.has(sig)) seen.set(sig, t.id);
    }
    return [...seen.values()];
  }, [layout]);

  function startBuild(l: ProjectLayout) {
    setView('site');
    setSelected(null);
    setPlaced(new Set());
    setBuild({ layout: l, key: Date.now() });
  }

  async function run(mode: 'plan' | 'refine', prompt: string) {
    if (busy) return;
    const base = mode === 'refine' ? version?.input : setup.input;
    if (!base) return;
    const t0 = Date.now();
    setBusy(true);
    setStartedAt(t0);
    setTrace([]);
    setText('');
    setEditing(false);
    setSelected(null);
    setMessages((m) => [...m, mode === 'plan' ? { role: 'user', text: setupSummary(setup), brief: true } : { role: 'user', text: prompt }]);
    setBuild(null);
    setView('site');
    setSearch({ attempts: [], tallies: [], finished: false, land: base.land });
    let got = false;
    const onEvent = (ev: ProjectEvent) => {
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
      } else if (ev.type === 'result') {
        got = true;
        const v: PVersion = { prompt, at: Date.now(), input: ev.input, layouts: ev.layouts, citations: ev.citations, explanation: ev.explanation };
        setVersions((vs) => {
          const kept = mode === 'refine' ? vs.slice(0, current + 1) : vs;
          setCurrent(kept.length);
          return [...kept, v];
        });
        setSetup((s) => ({ ...s, input: ev.input }));
        setOption(0);
        setSearch((s) => s && { ...s, finished: true });
        setMessages((m) => [...m, { role: 'agent', text: ev.explanation }]);
        recordDuration(`project:${ev.provider}`, Date.now() - t0);
      } else if (ev.type === 'error') setMessages((m) => [...m, { role: 'error', text: ev.message }]);
    };
    try {
      const res = await fetch('/api/project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, prompt, input: base, towersNow: mode === 'refine' ? layout?.towers.length : undefined }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(err.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) onEvent(JSON.parse(line) as ProjectEvent);
        }
      }
      if (!got) throw new Error('The connection closed before the project was ready. Please try again.');
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: (e as Error).message }]);
    } finally {
      setBusy(false);
      if (!got) setSearch(null);
    }
  }

  function newProject() {
    setVersions([]);
    setCurrent(0);
    setMessages([]);
    setTrace([]);
    setBuild(null);
    setSetup(DEFAULT_PROJECT);
    setEditing(false);
  }

  const base = layout ? `indus-${layout.name.replace(/\s+/g, '-').toLowerCase()}` : 'indus-project';
  const wizardScreen = (
    <div className="blueprint-grid flex min-h-[80vh] flex-1 flex-col gap-4 p-4 md:flex-row lg:min-h-0 lg:p-6">
      <div className="flex min-h-0 items-start justify-center md:w-[34rem] md:shrink-0">
        <ProjectWizard key={editing ? 'edit' : 'new'} value={setup} onChange={setSetup} onGenerate={() => run('plan', setup.notes)} onCancel={editing ? () => setEditing(false) : undefined} editing={editing} />
      </div>
      <div className="relative min-h-[45vh] flex-1 overflow-hidden rounded-lg border border-line bg-card/50 shadow-sm">
        <div className="absolute inset-0">
          <LandDraft input={setup.input} steps={[]} svgRef={draftRef} />
        </div>
        <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-ink-3">Your land to scale · road on the {({ N: 'north', E: 'east', S: 'south', W: 'west' } as const)[setup.input.land.roads[0].side]}</p>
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
            <Building2 className="h-3 w-3 text-accent" /> For builders
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Link href="/studio" className="hidden rounded-md px-2.5 py-1 text-ink-2 hover:bg-paper-2 hover:text-ink sm:inline">
            Family homes →
          </Link>
          {provider && (
            <span className={`hidden rounded-md border bg-card px-2.5 py-1 lg:inline ${provider.configured ? 'border-line text-ink-2' : 'border-warn/40 text-warn'}`}>
              {provider.label}
              {!provider.configured && ' · key missing, using rules'}
            </span>
          )}
          {hasPlan && (
            <button onClick={newProject} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-2 disabled:opacity-50">
              <Plus className="h-3.5 w-3.5" /> New project
            </button>
          )}
        </div>
      </header>

      <div className={focus ? 'grid flex-1 lg:grid-rows-[calc(100vh-3.5rem)] xl:min-h-0' : 'grid flex-1 gap-0 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)_auto] xl:min-h-0 xl:grid-rows-1 xl:grid-cols-[300px_minmax(0,1fr)_340px]'}>
        {!focus && (
          <aside className="flex flex-col border-line bg-paper lg:min-h-0 lg:border-r">
            {hasPlan && (
              <div className="panel m-3 mb-0 shrink-0">
                <h2 className="kicker">Project</h2>
                <p className="mt-1 font-display text-2xl leading-tight">{layout.areas.totalFlats.toLocaleString('en-IN')} flats</p>
                <p className="text-xs text-ink-2">
                  {layout.towers.length} towers · {floorsLabel(layout.floors, layout.stilt)} · {(layout.areas.landM2 / 4046.86).toFixed(2)} acres
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-center">
                  <div className="rounded-md bg-paper px-1 py-1.5">
                    <div className="font-mono text-sm">{(layout.areas.proposedFsiM2 / layout.areas.landM2).toFixed(2)}</div>
                    <div className="text-[10px] text-ink-3">FSI used</div>
                  </div>
                  <div className="rounded-md bg-paper px-1 py-1.5">
                    <div className={`font-mono text-sm ${layout.money.profit < 0 ? 'text-err' : ''}`}>{fmtInr(layout.money.profit)}</div>
                    <div className="text-[10px] text-ink-3">profit</div>
                  </div>
                </div>
              </div>
            )}
            <div className="scrollbar-thin mt-3 max-h-[45vh] flex-1 space-y-3 overflow-y-auto border-t border-line p-3 lg:max-h-none lg:min-h-0">
              {messages.length === 0 && !busy && <p className="text-sm leading-relaxed text-ink-2">Describe the land and the flats you want. The agents work out how many towers fit, how tall, where the park and parking go, and whether it makes money.</p>}
              {messages.length > 0 && <p className="kicker px-1 pt-1">Conversation</p>}
              {messages.map((m, k) =>
                m.role === 'user' ? (
                  <div key={k} className="ml-6">
                    <div className="rounded-lg border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-sm text-ink">
                      {m.brief && <span className="kicker mb-1 block">Your brief</span>}
                      {m.text}
                    </div>
                    {m.brief && hasPlan && k === messages.map((x) => !!x.brief).lastIndexOf(true) && (
                      <div className="mt-1 flex justify-end">
                        <button onClick={() => setEditing(true)} disabled={busy} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-ink-3 hover:bg-paper-2 hover:text-ink disabled:opacity-40">
                          <Pencil className="h-3 w-3" /> Edit project
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div key={k} className={m.role === 'error' ? 'mr-4 rounded-lg border border-err/30 bg-err/5 px-3.5 py-2.5 text-sm text-err' : 'panel mr-4 px-3.5 py-2.5 text-sm leading-relaxed text-ink'}>
                    {m.text}
                  </div>
                ),
              )}
              <div ref={chatEnd} />
            </div>
          </aside>
        )}

        <main className="flex min-h-[75vh] flex-col lg:min-h-0">
          {search ? (
            <div className="blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                {(() => {
                  const main = search.land.roads[0].side;
                  const [W, D] = main === 'N' || main === 'S' ? [search.land.width, search.land.depth] : [search.land.depth, search.land.width];
                  return <LiveSearch W={W} D={D} unit="m" road={main} attempts={search.attempts} tallies={search.tallies} status={status} finished={search.finished} onCaughtUp={() => setSearch(null)} />;
                })()}
              </div>
              <div className="absolute right-3 top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider ? `project:${provider.label}` : undefined} compact title={versions.length > 1 || hasPlan ? 'Updating the project' : 'Planning your project'} stages={STAGES} />
              </div>
            </div>
          ) : editing && hasPlan && !busy ? (
            wizardScreen
          ) : hasPlan && layout ? (
            <>
              {!building && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-3 py-2">
                  <div className="flex items-center gap-1">
                    {version.layouts.map((l, k) => (
                      <button
                        key={l.id}
                        onClick={() => {
                          setOption(k);
                          setSelected(null);
                          if (view !== 'site') setView('site');
                        }}
                        className={`rounded-md px-3 py-1.5 text-sm ${k === option ? 'border border-line bg-card font-medium text-ink shadow-sm' : 'border border-transparent text-ink-2 hover:bg-paper-2'}`}
                      >
                        {l.name} <span className={`ml-1 font-mono text-xs ${k === option ? 'text-accent-2' : 'text-ink-3'}`}>{Math.max(0, l.scores.overall)}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-md border border-line bg-card p-0.5 text-xs">
                      <button onClick={() => setView('site')} className={`rounded px-2.5 py-1 ${view === 'site' ? 'bg-accent text-white' : 'text-ink-2'}`}>
                        Site plan
                      </button>
                      {plates.map((id) => (
                        <button key={id} onClick={() => setView(id)} className={`rounded px-2.5 py-1 ${view === id ? 'bg-accent text-white' : 'text-ink-2'}`}>
                          {layout.towers.find((t) => t.id === id)?.label} floor
                        </button>
                      ))}
                    </div>
                    <button onClick={() => startBuild(layout)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink-2 hover:border-ink/30 disabled:opacity-40" title="Animate this option being drawn, piece by piece">
                      <Play className="h-3.5 w-3.5" /> Replay drawing
                    </button>
                    <div className="flex items-center rounded-md border border-line bg-card text-xs">
                      <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={busy || current === 0} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="Undo">
                        <Undo2 className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1 font-mono text-ink-3">
                        v{current + 1}/{versions.length}
                      </span>
                      <button onClick={() => setCurrent((c) => Math.min(versions.length - 1, c + 1))} disabled={busy || current >= versions.length - 1} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="Redo">
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ExportMenu
                      items={[
                        { group: 'Report', label: 'Feasibility (CSV)', hint: 'Areas, flats, money', fn: async () => downloadText((await import('@/lib/export/project-dxf')).projectCsv(layout), `${base}-feasibility.csv`, 'text/csv') },
                        { label: 'Print / save as PDF', hint: 'This page', fn: () => window.print() },
                        { group: 'CAD drawing (DXF, mm)', label: 'Site plan', hint: 'All towers', fn: async () => downloadText((await import('@/lib/export/project-dxf')).siteToDxf(layout), `${base}-site.dxf`, 'application/dxf') },
                        ...layout.towers
                          .filter((t) => plates.includes(t.id))
                          .map((t) => ({ label: `${t.label} typical floor`, hint: `${t.plate.flats.length} flats`, fn: async () => downloadText((await import('@/lib/export/project-dxf')).plateToDxf(t), `${base}-${t.id.toLowerCase()}-floor.dxf`, 'application/dxf') })),
                        { group: 'Image', label: 'PNG', hint: 'As shown', fn: () => svgRef.current && downloadPng(svgRef.current, `${base}-${view}.png`) },
                        { label: 'SVG', hint: 'Vector, as shown', fn: () => svgRef.current && downloadSvg(svgRef.current, `${base}-${view}.svg`) },
                        { group: 'Data', label: 'JSON', hint: 'Inputs and all options', fn: () => downloadJson({ input: version.input, options: version.layouts }, `${base}.json`) },
                      ]}
                    />
                  </div>
                </div>
              )}
              <div className="blueprint-grid relative flex-1 lg:min-h-0">
                <PlanCanvas
                  resetKey={`${current}-${option}-${view}`}
                  overlay={
                    <>
                      {building && <ProjectBuild key={build!.key} svg={svgRef} layout={layout} onPlaced={(k) => setPlaced((p) => new Set(p).add(k))} onDone={() => setBuild(null)} />}
                      {!building && view === 'site' && <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-ink-3">{layout.strategy} · click a tower to see its floor</p>}
                    </>
                  }
                >
                  <div className={`h-full w-full p-3 transition-[opacity,padding] duration-300 ${busy ? 'opacity-40' : ''} ${building ? 'pl-64' : ''}`}>
                    {view === 'site' || !tower ? (
                      <SitePlanView
                        ref={svgRef}
                        layout={layout}
                        placed={building ? placed : undefined}
                        selected={selected}
                        onSelect={(id) => {
                          if (id && id === selected) setView(id);
                          setSelected(id);
                        }}
                      />
                    ) : (
                      <FloorPlateView ref={svgRef} tower={tower} />
                    )}
                  </div>
                </PlanCanvas>
              </div>
              {!building && (
                <div className="rise border-t border-line bg-paper px-3 py-3">
                  <div className="mx-auto max-w-3xl">
                    {!busy && (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="kicker mr-1">Want changes?</span>
                        {CHANGES.map((c) => (
                          <button key={c} onClick={() => run('refine', c)} className="rounded-md border border-line bg-card px-2.5 py-1 text-xs text-ink-2 hover:border-accent hover:bg-accent-soft hover:text-ink">
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                    <Composer value={text} onChange={setText} onSubmit={() => text.trim() && run('refine', text.trim())} busy={busy} placeholder="Describe a change, e.g. “two more floors, no pool, sale rate 8,500”" label="Change project" />
                  </div>
                </div>
              )}
            </>
          ) : busy ? (
            <div className="blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                <LandDraft input={setup.input} steps={trace} svgRef={draftRef} />
              </div>
              <div className="absolute right-3 top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider ? `project:${provider.label}` : undefined} compact title="Planning your project" stages={STAGES} />
              </div>
            </div>
          ) : (
            wizardScreen
          )}
        </main>

        {!focus && (
          <aside className="scrollbar-thin space-y-3 border-t border-line bg-paper p-3 lg:col-span-2 xl:col-span-1 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0">
            {layout && (
              <FeasibilityPanel
                layout={layout}
                citations={version.citations}
                onSelectTower={(id) => {
                  setSelected(id);
                  setView(id);
                }}
              />
            )}
            <div className="panel">
              <AgentTrace steps={trace} busy={busy} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
