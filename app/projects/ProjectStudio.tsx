'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Redo2, RotateCw, Undo2 } from 'lucide-react';
import type { Citation } from '@/lib/schema';
import type { ProjectEvent } from '@/lib/agents/project-graph';
import { floorsLabel } from '@/lib/project/massing';
import { fmtInr } from '@/lib/project/regs';
import type { ProjectInput, ProjectLayout } from '@/lib/project/types';
import { cleanName, type RecentRow } from '@/lib/recents';
import { PROJECT_KEY, loadProject, projectTitle, projects, type Msg, type PVersion, type SavedProject } from '../components/project/store';
import SavedName from '../components/SavedName';
import RecentList, { SetupNotice } from '../components/RecentList';
import { newId } from '../components/sessions';
import PlanCanvas from '../components/PlanCanvas';
import AgentTrace, { type TraceStep } from '../components/AgentTrace';
import ProgressTimeline, { recordDuration, type Stage } from '../components/ProgressTimeline';
import { LiveCursors } from '../components/LiveAgents';
import { Prose, StudioHeader, useChatScroll } from '../components/ui';
import { useMode } from '../components/mode/ModeToggle';
import { Composer, ExportMenu } from '../components/StudioParts';
import { downloadJson, downloadPng, downloadSvg, downloadText } from '../components/exporters';
import SitePlanView from '../components/project/SitePlanView';
import FloorPlateView, { type PlateLevel } from '../components/project/FloorPlateView';
import ShopBlockView from '../components/project/ShopBlockView';
import PlanView from '../components/PlanView';
import { planNextUnit, planUnits } from '@/lib/project/units';
import type { UnitPlan } from '@/lib/project/types';
import FeasibilityPanel from '../components/project/FeasibilityPanel';
import ProjectBuild from '../components/project/ProjectBuild';
import Site3D from '../components/project/Site3D';
import Plate3D from '../components/project/Plate3D';
import Shops3D from '../components/project/Shops3D';
import House3D from '../components/landing/House3D';
import LiveSearch from '../components/LiveSearch';
import type { Attempt, Tally } from '@/lib/search';
import ProjectWizard, { DEFAULT_PROJECT, setupSummary, type ProjectSetup } from '../components/project/ProjectWizard';

/** Change chips; the shops and suites chips offer the opposite of what the option already has. */
const changesFor = (l?: { areas: { balconySqft?: number }; shops?: unknown; towers: { suites?: unknown }[] }) => [
  'Add one more tower',
  'Park in the middle',
  l?.shops ? 'No shops' : 'Add a shopping block',
  l?.towers.some((t) => t.suites) ? 'No suites' : '2 duplex suites per tower',
  l?.areas.balconySqft ? 'No balconies' : 'Add balconies',
  'Bigger master bedroom in 3BHK',
];
const STAGES: Stage[] = [
  { key: 'read', nodes: ['parse'], title: 'Reading the land and flat mix', hint: '' },
  { key: 'rules', nodes: ['retrieve'], title: 'Looking up FSI, setback and fire rules', hint: '' },
  { key: 'mass', nodes: ['solve', 'review', 'critic'], title: 'Placing towers, parking and park', hint: '' },
  { key: 'units', nodes: ['units'], title: 'Planning the rooms in each flat', hint: '' },
  { key: 'explain', nodes: ['explain'], title: 'Writing the feasibility summary', hint: '' },
];

/** Empty land to scale while the agents work, so their cursors have somewhere to work. */
function LandDraft({ input, steps, svgRef }: { input: ProjectInput; steps: TraceStep[]; svgRef: React.RefObject<SVGSVGElement | null> }) {
  const main = input.land.roads[0].side;
  const [W, D] = main === 'N' || main === 'S' ? [input.land.width, input.land.depth] : [input.land.depth, input.land.width];
  const pad = Math.max(10, Math.max(W, D) * 0.07);
  const fs = Math.max(1.6, Math.max(W, D) / 70);
  // Every road, on its side, between the plot and the edge of the drawing.
  const band = pad * 0.5;
  const gap = pad * 0.2;
  const roads = input.land.roads.map((r) => {
    const across = r.side === 'N' || r.side === 'S';
    const b = across ? { x: -pad, y: r.side === 'N' ? -gap - band : D + gap, w: W + 2 * pad, h: band } : { x: r.side === 'W' ? -gap - band : W + gap, y: -pad, w: band, h: D + 2 * pad };
    return { ...r, across, b, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  });
  return (
    <div className="relative h-full w-full">
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${D + 2 * pad}`} className="h-full w-full p-4">
        <rect x={0} y={0} width={W} height={D} fill="#fbfaf6" stroke="#1a1f2e" strokeWidth={0.35} strokeDasharray="3 1 0.6 1" />
        {roads.map((r) => (
          <g key={r.side}>
            <rect x={r.b.x} y={r.b.y} width={r.b.w} height={r.b.h} fill="#dedbd4" />
            <text x={r.cx} y={r.cy} textAnchor="middle" dominantBaseline="middle" fontSize={fs} letterSpacing={fs * 0.2} fill="#5b6070" transform={r.across ? undefined : `rotate(-90 ${r.cx} ${r.cy})`} style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}>
              {r.width} M ROAD
            </text>
          </g>
        ))}
        <text x={W / 2} y={fs * 1.8} textAnchor="middle" fontSize={fs} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
          {W} m
        </text>
        <text x={fs * 1.8} y={D / 2} textAnchor="middle" fontSize={fs} fill="#4a5160" transform={`rotate(-90 ${fs * 1.8} ${D / 2})`} style={{ fontFamily: 'var(--font-mono)' }}>
          {D} m
        </text>
        {steps.some((s) => s.node === 'solve') && <rect x={W * 0.1} y={D * 0.1} width={W * 0.8} height={D * 0.8} fill="none" stroke="#9aa0ab" strokeWidth={0.25} strokeDasharray="2 1.4" className="pulse-dot" />}
      </svg>
      <LiveCursors svg={svgRef} plot={{ width: W, depth: D, roadSide: 'N' }} steps={steps} />
    </div>
  );
}

const SIDE = { N: 'north', S: 'south', E: 'east', W: 'west' } as const;

/** Every flat plan in the option: one card per flat type and size, with its entrance variants. */
const balconyOf = (u: UnitPlan) => Math.round(u.plan.floors.flatMap((f) => f.balconies ?? []).reduce((s, b) => s + b.w * b.h, 0));

function UnitGallery({ units, onOpen }: { units: UnitPlan[]; onOpen: (key: string) => void }) {
  const groups = new Map<string, UnitPlan[]>();
  for (const u of units) {
    const k = `${u.label}|${u.carpet}|${Math.round(u.wFt * u.dFt)}`;
    groups.set(k, [...(groups.get(k) ?? []), u]);
  }
  return (
    <div className="paper blueprint-grid flex-1 overflow-y-auto p-4 lg:min-h-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl">Flat plans</h2>
        <p className="text-xs text-ink-3">Rooms drawn inside each flat&apos;s real footprint · click a plan to open it</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
        {[...groups.values()].map((list) => {
          const u = list[0];
          const best = Math.max(...list.map((x) => x.plan.scores.overall));
          return (
            <div key={u.key} className="panel flex flex-col gap-2 p-3">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{u.label}</span>
                  <span className="rounded bg-paper px-1.5 py-0.5 font-mono text-[11px] text-ink-2">score {best}</span>
                </div>
                <p className="text-xs text-ink-2">
                  {u.carpet.toLocaleString('en-IN')} sq ft{balconyOf(u) ? ` + ${balconyOf(u)} sq ft balcony` : ''}{u.levels > 1 ? ' · 2 levels' : ''} · {Math.round(u.wFt)} × {Math.round(u.dFt)} ft
                </p>
              </div>
              <button onClick={() => onOpen(u.key)} className={`grid gap-1.5 rounded-md border border-line bg-paper p-1.5 transition-colors hover:border-accent ${u.levels > 1 ? 'grid-cols-2' : ''}`}>
                {Array.from({ length: u.levels }, (_, lv) => (
                  <div key={lv} className="relative" style={{ aspectRatio: u.levels > 1 ? '1' : `${Math.max(0.8, Math.min(1.6, u.wFt / u.dFt))}` }}>
                    <PlanView layout={u.plan} floor={lv} compact roadLabel="CORRIDOR" />
                    {u.levels > 1 && <span className="absolute left-1 top-1 rounded bg-card/90 px-1 text-[10px] text-ink-3">{lv ? 'Upper' : 'Lower'}</span>}
                  </div>
                ))}
              </button>
              {list.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {list.map((x) => (
                    <button key={x.key} onClick={() => onOpen(x.key)} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2 hover:border-accent hover:text-ink">
                      {x.open?.length > 1 ? `Corner, ${x.open.map((s) => SIDE[s]).join(' and ')} light` : `Middle, ${SIDE[x.open?.[0] ?? 'N']} light`} · {x.plan.scores.overall}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ProjectStudio() {
  useMode('commercial');
  const [projectId, setProjectId] = useState(newId);
  const [name, setName] = useState(''); // the user's own name for it
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const [setup, setSetup] = useState<ProjectSetup>(DEFAULT_PROJECT);
  const [versions, setVersions] = useState<PVersion[]>([]);
  const [current, setCurrent] = useState(0);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [option, setOption] = useState(0);
  const [view, setView] = useState<string>('site'); // 'site' or a tower id
  // 3D model (built live by the agents) or the measured drawing; `turn` walks the 3D camera round the site.
  const [dim, setDim] = useState<'3d' | 'plan'>('3d');
  const [turn, setTurn] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [unitFloor, setUnitFloor] = useState(0);
  const [editing, setEditing] = useState(false);
  const [build, setBuild] = useState<{ layout: ProjectLayout; key: number } | null>(null);
  const [placed, setPlaced] = useState<Set<string>>(new Set());
  const [text, setText] = useState('');
  // The live search: real attempts from the solver while the agents work, until the canvas has shown them all.
  const [search, setSearch] = useState<{ attempts: Attempt[]; tallies: Tally[]; finished: boolean; land: ProjectInput['land'] } | null>(null);
  const [provider, setProvider] = useState<{ label: string; configured: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const draftRef = useRef<SVGSVGElement>(null);
  const [ready, setReady] = useState(false); // nothing is shown until a saved plan has been looked for, so the empty setup never flashes

  useEffect(() => {
    const s = loadProject(!!new URLSearchParams(window.location.search).get('new'));
    if (s && 'saved' in s) restore(s.id, s.saved, s.name);
    else if (s) setSetup(s.setup);
    setRecent(projects.list());
    setReady(true);
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => setProvider({ label: h.label ?? 'model', configured: !!h.configured }))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify(versions.length ? { openId: projectId } : { setup }));
    } catch {
      /* storage full */
    }
    if (!versions.length) return;
    // Unit plans are large and quick to redraw, so they are not stored.
    const slim = versions.map((v) => ({ ...v, layouts: v.layouts.map(({ units: _u, ...l }) => l) }));
    projects.save({ id: projectId, title: projectTitle(versions[Math.min(current, versions.length - 1)]), updatedAt: Date.now(), data: { setup, versions: slim, current, messages } });
  }, [projectId, setup, versions, current, messages, ready]);
  const chat = useChatScroll(messages.length, busy);

  const version = versions[current];
  const layout = version?.layouts[Math.min(option, version.layouts.length - 1)];
  const hasPlan = !!layout;
  const building = !!build && build.layout === layout && view === 'site';
  // The side panels only appear once there is a plan to talk about; the wizard and the live search get the full width.
  const focus = building || !!search || !hasPlan || (editing && !busy);
  const status = [...trace].reverse().find((s) => s.status === 'running')?.detail;
  const tower = layout?.towers.find((t) => t.id === view.split(':')[0]);
  const plateLevel: PlateLevel = view.endsWith(':lower') ? 'lower' : view.endsWith(':upper') ? 'upper' : 'typical';
  const suiteTower = layout?.towers.find((t) => t.suites);
  // Unit plans: from the agents for the recommended option, otherwise drawn here when first needed.
  const needUnits = !!layout && view !== 'site' && !view.startsWith('shops');
  const [drawn, setDrawn] = useState<ProjectLayout | null>(null); // the option whose flat plans are ready for the site views
  const unitCache = useMemo(() => new Map<string, UnitPlan>(), [version]);
  const units = useMemo(() => {
    if (!layout || !version || !(needUnits || layout.units || drawn === layout)) return undefined;
    const list = layout.units ?? planUnits(layout, version.input, unitCache);
    return new Map(list.map((u) => [u.key, u]));
  }, [layout, version, needUnits, unitCache, drawn]);
  // The site views show balconies, which come from the flat plans: draw those one at a time so the screen stays responsive.
  const wantBalconies = view === 'site' && !building && !!layout?.areas.balconySqft && !layout.units && drawn !== layout;
  useEffect(() => {
    if (!wantBalconies || !layout || !version) return;
    let timer = 0;
    const step = () => {
      if (planNextUnit(layout, version.input, unitCache)) timer = window.setTimeout(step, 40);
      else setDrawn(layout);
    };
    timer = window.setTimeout(step, 400);
    return () => window.clearTimeout(timer);
  }, [wantBalconies, layout, version, unitCache]);
  /** The flat plans for a download, drawn now if this option's have not been opened yet. */
  const unitsNow = () => units ?? (layout && version ? new Map((layout.units ?? planUnits(layout, version.input, unitCache)).map((u) => [u.key, u])) : undefined);
  const unit = view.startsWith('unit:') ? units?.get(view.slice(5)) : undefined;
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
        const served = ev.provider;
        if (served) setProvider((p) => p && { ...p, label: `Answered by ${served}` });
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

  function restore(id: string, s: SavedProject, called = '') {
    setProjectId(id);
    setName(called);
    setSetup(s.setup);
    setVersions(s.versions);
    setCurrent(Math.min(s.current, s.versions.length - 1));
    setMessages(s.messages);
    setOption(0);
    setView('site');
    setSelected(null);
    setTrace([]);
    setSearch(null);
    setBuild(null);
    setEditing(false);
  }

  function newProject() {
    setProjectId(newId());
    setName('');
    setRecent(projects.list());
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
      <div className="flex min-h-0 flex-col items-center md:w-[34rem] md:shrink-0">
        {!editing && <SetupNotice rows={recent.filter((r) => r.id !== projectId)} max={projects.max} />}
        <ProjectWizard key={editing ? 'edit' : 'new'} value={setup} onChange={setSetup} onGenerate={() => run('plan', setup.notes)} onCancel={editing ? () => setEditing(false) : undefined} editing={editing} footer={editing ? undefined : (
          <RecentList
            heading="Or open a recent project"
            rows={recent.filter((r) => r.id !== projectId)}
            max={projects.max}
            onOpen={(id) => {
              const s = projects.load(id);
              if (s) restore(id, s.data, s.name);
            }}
            onRename={(id, n) => {
              projects.rename(id, n);
              setRecent(projects.list());
            }}
            onRestored={() => setRecent(projects.list())}
            onDelete={(id) => {
              projects.remove(id);
              setRecent(projects.list());
            }}
          />
        )} />
      </div>
      <div className="paper relative min-h-[45vh] flex-1 overflow-hidden rounded-lg border border-line shadow-sm">
        <div className="absolute inset-0">
          <LandDraft input={setup.input} steps={[]} svgRef={draftRef} />
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 right-3 rounded bg-paper/85 px-2 py-1 text-xs text-ink-3">Your land to scale · road on the {({ N: 'north', E: 'east', S: 'south', W: 'west' } as const)[setup.input.land.roads[0].side]}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col xl:h-screen">
      <StudioHeader
        name="Builder studio"
        saved={version && <SavedName key={projectId} title={name || projectTitle(version)} onRename={(n) => projects.rename(projectId, n) && setName(cleanName(n))} />}
        provider={provider}
        action={
          hasPlan && (
            <button onClick={newProject} aria-label="New project" disabled={busy} className="btn-lux tap inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-50">
              <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New project</span>
            </button>
          )
        }
      />

      <div className={`${ready ? '' : 'invisible '}${focus ? 'grid flex-1 grid-cols-[minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)] xl:min-h-0' : 'grid flex-1 grid-cols-[minmax(0,1fr)] gap-0 lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[calc(100vh-3.5rem)_auto] xl:min-h-0 xl:grid-rows-1 xl:grid-cols-[280px_minmax(0,1fr)_320px]'}`}>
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
            <div ref={chat} className="mt-3 flex-1 space-y-3 border-t border-line p-3 lg:min-h-0 lg:overflow-y-auto">
              {messages.length === 0 && !busy && <p className="text-sm leading-relaxed text-ink-2">Describe the land and the flats you want. The agents work out how many towers fit, how tall, where the park and parking go, and whether it makes money.</p>}
              {messages.length > 0 && <p className="kicker px-1 pt-1">Conversation</p>}
              {messages.map((m, k) =>
                m.role === 'user' ? (
                  <div key={k} data-msg className="ml-6">
                    <div className="rounded-lg border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-sm text-ink">
                      {m.brief && <span className="kicker mb-1 block">Your brief</span>}
                      {m.text}
                    </div>
                    {m.brief && hasPlan && k === messages.map((x) => !!x.brief).lastIndexOf(true) && (
                      <div className="mt-1 flex justify-end">
                        <button onClick={() => setEditing(true)} disabled={busy} className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-ink-3 hover:bg-paper-2 hover:text-ink disabled:opacity-40">
                          <Pencil className="h-3 w-3" /> Edit project
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div key={k} data-msg className={m.role === 'error' ? 'mr-4 rounded-lg border border-err/30 bg-err/5 px-3.5 py-2.5 text-sm text-err' : 'panel mr-4 px-3.5 py-2.5 text-sm leading-relaxed text-ink'}>
                    <Prose text={m.text} />
                  </div>
                ),
              )}
            </div>
          </aside>
        )}

        <main className={`flex min-h-[75vh] min-w-0 flex-col lg:min-h-0 ${hasPlan ? 'order-first lg:order-none' : ''}`}>
          {search ? (
            <div className="paper blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                {(() => {
                  const main = search.land.roads[0].side;
                  const [W, D] = main === 'N' || main === 'S' ? [search.land.width, search.land.depth] : [search.land.depth, search.land.width];
                  return <LiveSearch W={W} D={D} unit="m" road={main} attempts={search.attempts} tallies={search.tallies} status={status} finished={search.finished} onCaughtUp={() => setSearch(null)} />;
                })()}
              </div>
              <div className="absolute inset-x-3 bottom-3 md:inset-x-auto md:bottom-auto md:right-3 md:top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider ? `project:${provider.label}` : undefined} compact title={versions.length > 1 || hasPlan ? 'Updating the project' : 'Planning your project'} stages={STAGES} />
              </div>
            </div>
          ) : editing && hasPlan && !busy ? (
            wizardScreen
          ) : hasPlan && layout ? (
            <>
              {!building && (
                <div className="space-y-1.5 border-b border-line bg-paper px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1 overflow-x-auto" role="group" aria-label="Project options">
                    <span className="mr-1 hidden text-xs text-ink-3 sm:inline">Option</span>
                    {version.layouts.map((l, k) => (
                      <button
                        key={l.id}
                        onClick={() => {
                          setOption(k);
                          setSelected(null);
                          if (view !== 'site') setView('site');
                        }}
                        aria-pressed={k === option}
                        aria-label={`${l.name}, score ${Math.max(0, l.scores.overall)}`}
                        className={`tap whitespace-nowrap rounded-md px-2.5 py-1 text-sm ${k === option ? 'border border-accent/50 bg-accent-soft font-medium text-ink' : 'border border-transparent text-ink-2 hover:bg-paper-2'}`}
                      >
                        {l.name.replace(/^Option /, '')} <span className={`ml-1 font-mono text-xs ${k === option ? 'text-accent-2' : 'text-ink-3'}`}>{Math.max(0, l.scores.overall)}</span>
                      </button>
                    ))}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                    <div className="flex items-center rounded-md border border-line bg-card text-xs">
                      <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={busy || current === 0} className="tap grid place-items-center px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="Undo">
                        <Undo2 className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1 font-mono text-ink-3">
                        v{current + 1}/{versions.length}
                      </span>
                      <button onClick={() => setCurrent((c) => Math.min(versions.length - 1, c + 1))} disabled={busy || current >= versions.length - 1} className="tap grid place-items-center px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="Redo">
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ExportMenu
                      items={[
                        { group: 'Report', label: 'Feasibility (CSV)', hint: 'Areas, flats, money', fn: async () => downloadText((await import('@/lib/export/project-dxf')).projectCsv(layout), `${base}-feasibility.csv`, 'text/csv') },
                        { label: 'Print / save as PDF', hint: 'This page', fn: () => window.print() },
                        { group: 'CAD drawing (DXF, mm)', label: 'Site plan', hint: 'All towers', fn: async () => downloadText((await import('@/lib/export/project-dxf')).siteToDxf(layout, unitsNow()), `${base}-site.dxf`, 'application/dxf') },
                        ...layout.towers
                          .filter((t) => plates.includes(t.id))
                          .map((t) => ({ label: `${t.label} typical floor`, hint: `${t.plate.flats.length} flats`, fn: async () => downloadText((await import('@/lib/export/project-dxf')).plateToDxf(t, 'typical', unitsNow()), `${base}-${t.id.toLowerCase()}-floor.dxf`, 'application/dxf') })),
                        ...(suiteTower
                          ? (['lower', 'upper'] as const).map((lv) => ({
                              label: `Suite floor, ${lv} level`,
                              hint: suiteTower.label,
                              fn: async () => downloadText((await import('@/lib/export/project-dxf')).plateToDxf(suiteTower, lv, unitsNow()), `${base}-suites-${lv}.dxf`, 'application/dxf'),
                            }))
                          : []),
                        ...(layout.shops ? [{ label: 'Shopping block', hint: `${layout.shops.shops} shops`, fn: async () => downloadText((await import('@/lib/export/project-dxf')).shopsToDxf(layout.shops!), `${base}-shops.dxf`, 'application/dxf') }] : []),
                        ...(unit
                          ? [
                              {
                                label: `${unit.label} flat plan`,
                                hint: unit.levels > 1 ? `level ${unitFloor + 1}` : 'Furnished',
                                fn: async () => downloadText((await import('@/lib/export/dxf')).layoutToDxf(unit.plan, unitFloor, 'mm', undefined, 'CORRIDOR'), `${base}-${unit.label.replace(/\s+/g, '-').toLowerCase()}-plan.dxf`, 'application/dxf'),
                              },
                            ]
                          : []),
                        { group: 'Image', label: 'PNG', hint: 'As shown', fn: () => svgRef.current && downloadPng(svgRef.current, `${base}-${view}.png`) },
                        { label: 'SVG', hint: 'Vector, as shown', fn: () => svgRef.current && downloadSvg(svgRef.current, `${base}-${view}.svg`) },
                        { group: 'Data', label: 'JSON', hint: 'Inputs and all options', fn: () => downloadJson({ input: version.input, options: version.layouts }, `${base}.json`) },
                      ]}
                    />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <div className="flex min-w-0 max-w-full shrink overflow-x-auto rounded-md border border-line bg-card p-0.5 text-xs whitespace-nowrap">
                      <button onClick={() => setView('site')} className={`tap rounded px-2.5 py-1 ${view === 'site' ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                        Site plan
                      </button>
                      {plates.map((id) => (
                        <button key={id} onClick={() => setView(id)} className={`tap rounded px-2.5 py-1 ${view === id ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                          {layout.towers.find((t) => t.id === id)?.label} floor
                        </button>
                      ))}
                      {suiteTower && (
                        <button onClick={() => setView(`${suiteTower.id}:lower`)} className={`tap rounded px-2.5 py-1 ${view.startsWith(`${suiteTower.id}:`) ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                          Suite floors
                        </button>
                      )}
                      {layout.shops && (
                        <button onClick={() => setView('shops:ground')} className={`tap rounded px-2.5 py-1 ${view.startsWith('shops') ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                          Shops
                        </button>
                      )}
                      <button
                        onClick={() => setView('units')}
                        className={`tap rounded px-2.5 py-1 ${view === 'units' || view.startsWith('unit:') ? 'bg-accent text-on-accent' : 'text-ink-2'}`}
                      >
                        Flat plans
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <div className="flex rounded-md border border-line bg-card p-0.5 text-xs" role="group" aria-label="Drawing or 3D model">
                        {(
                          [
                            ['3d', '3D'],
                            ['plan', 'Plan'],
                          ] as const
                        ).map(([k, label]) => (
                          <button key={k} onClick={() => setDim(k)} aria-pressed={dim === k} className={`tap rounded px-2.5 py-1 ${dim === k ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                      {dim === '3d' && view !== 'units' && (
                        <button onClick={() => setTurn((t) => (t + 1) % 4)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-ink-3 hover:bg-paper-2 hover:text-ink" title="Walk round to the next side">
                          <RotateCw className="h-3.5 w-3.5" /> Turn
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {view === 'units' ? (
                <UnitGallery units={[...(units?.values() ?? [])]} onOpen={(k) => { setUnitFloor(0); setView(`unit:${k}`); }} />
              ) : (
              <div className="paper blueprint-grid relative flex-1 lg:min-h-0">
                <PlanCanvas
                  resetKey={`${current}-${option}-${view}`}
                  overlay={
                    <>
                      {building && dim === 'plan' && <ProjectBuild key={build!.key} svg={svgRef} layout={layout} onPlaced={(k) => setPlaced((p) => new Set(p).add(k))} onDone={() => setBuild(null)} />}
                      {!building && view === 'site' && <p className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-13rem)] truncate rounded bg-paper/85 px-2 py-1 text-xs text-ink-3"><span className="sm:hidden">Tap a tower to see a floor</span><span className="hidden sm:inline">{layout.strategy} · click a tower or the shops to see a floor</span></p>}
                      {(plateLevel !== 'typical' || view.startsWith('shops') || unit) && (
                        <div className="absolute left-3 top-3 flex items-center gap-2">
                          {unit && (
                            <button onClick={() => setView('units')} className="rounded-md border border-line bg-card px-2.5 py-1 text-xs text-ink-2 shadow-sm hover:text-ink">
                              ← All flat plans
                            </button>
                          )}
                          <div className="flex rounded-md border border-line bg-card p-0.5 text-xs shadow-sm">
                            {(unit
                              ? unit.levels > 1
                                ? [['Lower level', 0], ['Upper level', 1]]
                                : []
                              : view.startsWith('shops')
                                ? [['Ground floor', 'shops:ground'], ...(layout.shops && layout.shops.floors > 1 ? [['Upper floors', 'shops:upper']] : [])]
                                : [['Lower level', `${tower?.id}:lower`], ['Upper level', `${tower?.id}:upper`]]
                            ).map(([label, v]) => {
                              const on = unit ? unitFloor === v : view === v;
                              return (
                                <button key={String(v)} onClick={() => (unit ? setUnitFloor(v as number) : setView(v as string))} className={`tap rounded px-2.5 py-1 ${on ? 'bg-accent text-on-accent' : 'text-ink-2'}`}>
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {tower && !unit && plateLevel === 'typical' && <p className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-13rem)] truncate rounded bg-paper/85 px-2 py-1 text-xs text-ink-3"><span className="sm:hidden">Tap a flat to open it</span><span className="hidden sm:inline">Click a flat to open its plan · scroll to zoom</span></p>}
                    </>
                  }
                >
                  <div className={`h-full w-full p-3 pb-14 transition-[opacity,padding] duration-300 ${busy ? 'opacity-40' : ''} ${building && dim === 'plan' ? 'pt-40 sm:pl-64 sm:pt-3' : ''}`}>
                    {unit && dim === '3d' ? (
                      <House3D key={`${unit.key}-${unitFloor}`} ref={svgRef} layout={unit.plan} floor={unitFloor} turn={turn} roadLabel="CORRIDOR" start="now" className="h-full w-full" />
                    ) : unit ? (
                      <PlanView ref={svgRef} layout={unit.plan} floor={unitFloor} roadLabel="CORRIDOR" />
                    ) : view.startsWith('shops') && layout.shops && dim === '3d' ? (
                      <Shops3D ref={svgRef} shops={layout.shops} level={view === 'shops:upper' ? 'upper' : 'ground'} turn={turn} />
                    ) : view.startsWith('shops') && layout.shops ? (
                      <ShopBlockView ref={svgRef} shops={layout.shops} level={view === 'shops:upper' ? 'upper' : 'ground'} />
                    ) : dim === '3d' && (view === 'site' || !tower) ? (
                      <Site3D
                        ref={svgRef}
                        layout={layout} units={units}
                        turn={turn}
                        animate={building}
                        runKey={build?.key}
                        onDone={() => setBuild(null)}
                        onTower={(id) => setView(id)}
                        onShops={() => setView('shops:ground')}
                      />
                    ) : dim === '3d' && tower ? (
                      <Plate3D
                        ref={svgRef}
                        tower={tower}
                        level={plateLevel}
                        units={units}
                        turn={turn}
                        onOpenUnit={(k) => {
                          setUnitFloor(plateLevel === 'upper' ? 1 : 0);
                          setView(`unit:${k}`);
                        }}
                      />
                    ) : view === 'site' || !tower ? (
                      <SitePlanView
                        ref={svgRef}
                        layout={layout} units={units}
                        placed={building ? placed : undefined}
                        selected={selected}
                        onSelect={(id) => {
                          if (id && id === selected) setView(id === 'shops' ? 'shops:ground' : id);
                          setSelected(id);
                        }}
                      />
                    ) : (
                      <FloorPlateView
                        ref={svgRef}
                        tower={tower}
                        level={plateLevel}
                        units={units}
                        onOpenUnit={(k) => {
                          setUnitFloor(plateLevel === 'upper' ? 1 : 0);
                          setView(`unit:${k}`);
                        }}
                      />
                    )}
                  </div>
                </PlanCanvas>
              </div>
              )}
              {!building && (
                <div className="rise border-t border-line bg-paper px-3 py-2">
                  <div className="mx-auto max-w-3xl space-y-1.5">
                    {!busy && (
                      <div className="scroll-row items-center gap-1.5 py-0.5">
                        <span className="kicker mr-0.5 shrink-0">Try</span>
                        {changesFor(layout).map((c) => (
                          <button key={c} onClick={() => run('refine', c)} className="tap shrink-0 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-2 hover:border-accent hover:bg-accent-soft hover:text-ink">
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                    <Composer compact value={text} onChange={setText} onSubmit={() => text.trim() && run('refine', text.trim())} busy={busy} placeholder="e.g. “two more floors, no pool”" label="Change project" />
                  </div>
                </div>
              )}
            </>
          ) : busy ? (
            <div className="paper blueprint-grid relative min-h-[60vh] flex-1 lg:min-h-0">
              <div className="absolute inset-0">
                <LandDraft input={setup.input} steps={trace} svgRef={draftRef} />
              </div>
              <div className="absolute inset-x-3 bottom-3 md:inset-x-auto md:bottom-auto md:right-3 md:top-3">
                <ProgressTimeline steps={trace} startedAt={startedAt} provider={provider ? `project:${provider.label}` : undefined} compact title="Planning your project" stages={STAGES} />
              </div>
            </div>
          ) : (
            wizardScreen
          )}
        </main>

        {!focus && (
          <aside className="space-y-3 border-t border-line bg-paper p-3 lg:col-span-2 xl:col-span-1 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0">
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
