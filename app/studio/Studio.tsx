'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Download, Loader2, RotateCcw } from 'lucide-react';
import PlanView from '../components/PlanView';
import PlotForm, { type FormState } from '../components/PlotForm';
import AgentTrace, { type TraceStep } from '../components/AgentTrace';
import ReviewPanel from '../components/ReviewPanel';
import type { AgentEvent, Citation, Constraints, Layout, Requirements } from '@/lib/schema';
import { downloadJson, downloadPng, downloadSvg } from '../components/exporters';

interface Message {
  role: 'user' | 'agent' | 'error';
  text: string;
}

const EXAMPLES = [
  '30x40 east-facing 2BHK, kitchen in southeast, bigger lawn',
  '40x60 north-facing 3BHK with pooja room and study, attached bathrooms',
  '30x50 west-facing 4BHK duplex, 2 car parking separate from lawn',
];

const REFINE_EXAMPLES = ['Make the lawn bigger', 'Move the kitchen to the north-west', 'Living room more spacious', 'Add a study'];

export default function Studio() {
  const params = useSearchParams();
  const [form, setForm] = useState<FormState>({ width: 30, depth: 40, roadSide: 'E', floors: 1 });
  const [input, setInput] = useState(params.get('prompt') ?? '');
  const [messages, setMessages] = useState<Message[]>([]);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [busy, setBusy] = useState(false);
  const [requirements, setRequirements] = useState<Requirements | null>(null);
  const [constraints, setConstraints] = useState<Constraints | null>(null);
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const [citations, setCitations] = useState<Citation[]>([]);
  const [variant, setVariant] = useState(0);
  const [floor, setFloor] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [showFurniture, setShowFurniture] = useState(true);
  const [provider, setProvider] = useState<{ label: string; configured: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setProvider)
      .catch(() => setProvider(null));
  }, []);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const hasPlan = layouts.length > 0;
  const layout = layouts[variant];

  const onEvent = useCallback((ev: AgentEvent) => {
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
    } else if (ev.type === 'result') {
      setRequirements(ev.requirements);
      setConstraints(ev.constraints);
      setLayouts(ev.layouts);
      setCitations(ev.citations);
      setVariant(0);
      setFloor(0);
      setForm({
        width: ev.requirements.plot.width,
        depth: ev.requirements.plot.depth,
        roadSide: ev.requirements.plot.roadSide,
        floors: ev.requirements.plot.floors,
      });
      setMessages((m) => [...m, { role: 'agent', text: ev.explanation }]);
    } else if (ev.type === 'error') {
      setMessages((m) => [...m, { role: 'error', text: ev.message }]);
    }
  }, []);

  async function run(text: string, mode: 'plan' | 'refine') {
    const prompt = text.trim();
    if (!prompt || busy) return;
    setBusy(true);
    setInput('');
    setTrace([]);
    setMessages((m) => [...m, { role: 'user', text: prompt }]);
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, prompt, form, requirements: mode === 'refine' ? requirements : undefined, constraints: mode === 'refine' ? constraints : undefined }),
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
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setLayouts([]);
    setRequirements(null);
    setConstraints(null);
    setCitations([]);
    setMessages([]);
    setTrace([]);
  }

  const submit = () => run(input, hasPlan ? 'refine' : 'plan');

  return (
    <div className="flex min-h-screen flex-col lg:h-screen">
      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-md bg-ink font-display text-paper">I</div>
          <span className="font-display text-lg tracking-tight">INDUS</span>
          <span className="hidden text-sm text-ink-3 sm:inline">Studio</span>
        </Link>
        <div className="flex items-center gap-3 text-xs">
          {provider && (
            <span className={`rounded-full border px-2.5 py-1 ${provider.configured ? 'border-line text-ink-2' : 'border-warn/40 text-warn'}`} title="LLM serving the agents">
              {provider.label}
              {!provider.configured && ' · key missing, using rules'}
            </span>
          )}
          {hasPlan && (
            <button onClick={reset} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-ink-2 hover:border-ink/30" disabled={busy}>
              <RotateCcw className="h-3 w-3" /> New plan
            </button>
          )}
        </div>
      </header>

      <div className="grid flex-1 gap-0 lg:min-h-0 lg:grid-cols-[340px_minmax(0,1fr)_320px]">
        {/* Left: brief + chat */}
        <aside className="flex flex-col border-line bg-card lg:min-h-0 lg:border-r">
          <div className="border-b border-line p-4">
            <PlotForm value={form} onChange={setForm} disabled={busy || hasPlan} />
            {hasPlan && <p className="mt-2 text-xs text-ink-3">Plot is locked for refinements. Start a new plan to change it.</p>}
          </div>
          <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-4 lg:min-h-0">
            {messages.length === 0 && (
              <div>
                <p className="text-sm text-ink-2">Describe your home. Mention rooms, directions, lawn, parking or anything you care about.</p>
                <div className="mt-3 space-y-2">
                  {EXAMPLES.map((e) => (
                    <button key={e} onClick={() => setInput(e)} className="block w-full rounded-lg border border-line bg-paper px-3 py-2 text-left text-sm text-ink-2 hover:border-accent hover:text-ink">
                      {e}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === 'user'
                    ? 'ml-8 rounded-2xl rounded-br-sm bg-ink px-3.5 py-2.5 text-sm text-paper'
                    : m.role === 'error'
                      ? 'mr-4 rounded-2xl rounded-bl-sm border border-err/30 bg-err/5 px-3.5 py-2.5 text-sm text-err'
                      : 'mr-4 rounded-2xl rounded-bl-sm border border-line bg-paper px-3.5 py-2.5 text-sm leading-relaxed text-ink'
                }
              >
                {m.text}
              </div>
            ))}
            {busy && (
              <div className="mr-4 flex items-center gap-2 rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-ink-2">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> Agents are working…
              </div>
            )}
            <div ref={chatEnd} />
          </div>
          <div className="border-t border-line p-3">
            {hasPlan && !busy && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {REFINE_EXAMPLES.map((e) => (
                  <button key={e} onClick={() => run(e, 'refine')} className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-2 hover:border-accent hover:text-accent">
                    {e}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-xl border border-line bg-paper p-2 focus-within:border-ink/40">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={2}
                placeholder={hasPlan ? 'Ask for a change, e.g. “bigger lawn, smaller parking”' : 'e.g. 3BHK with pooja room, kitchen in southeast, bigger lawn'}
                className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-1 text-sm outline-none placeholder:text-ink-3"
                disabled={busy}
              />
              <button
                onClick={submit}
                disabled={busy || !input.trim()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent text-white hover:bg-accent-2 disabled:bg-ink-3/40"
                aria-label={hasPlan ? 'Refine plan' : 'Generate plan'}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </aside>

        {/* Centre: plan */}
        <main className="flex min-h-[60vh] flex-col lg:min-h-0">
          {hasPlan && layout ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-card/60 px-4 py-2">
                <div className="flex gap-1">
                  {layouts.map((l, i) => (
                    <button
                      key={l.id}
                      onClick={() => setVariant(i)}
                      className={`rounded-lg px-3 py-1.5 text-sm ${i === variant ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-paper-2'}`}
                    >
                      {l.name} <span className={`ml-1 font-mono text-xs ${i === variant ? 'text-paper/70' : 'text-ink-3'}`}>{l.scores.overall}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-2">
                    <input type="checkbox" checked={showFurniture} onChange={(e) => setShowFurniture(e.target.checked)} className="accent-[#c2552d]" />
                    Furniture
                  </label>
                  {layout.floors.length > 1 && (
                    <div className="flex rounded-lg border border-line p-0.5">
                      {layout.floors.map((f) => (
                        <button key={f.level} onClick={() => setFloor(f.level)} className={`rounded-md px-2.5 py-1 text-xs ${floor === f.level ? 'bg-accent text-white' : 'text-ink-2'}`}>
                          {f.level === 0 ? 'Ground' : `Floor ${f.level}`}
                        </button>
                      ))}
                    </div>
                  )}
                  <ExportMenu
                    onSvg={() => svgRef.current && downloadSvg(svgRef.current, `indus-${layout.id}-f${floor}.svg`)}
                    onPng={() => svgRef.current && downloadPng(svgRef.current, `indus-${layout.id}-f${floor}.png`)}
                    onJson={() => downloadJson({ requirements, constraints, layout, citations }, `indus-${layout.id}.json`)}
                  />
                </div>
              </div>
              <div className="blueprint-grid relative flex-1 p-3 lg:min-h-0">
                <div className="mx-auto h-full max-h-[78vh] lg:max-h-none">
                  <PlanView ref={svgRef} layout={layout} floor={Math.min(floor, layout.floors.length - 1)} highlight={hover} onHover={setHover} showFurniture={showFurniture} />
                </div>
                <p className="absolute bottom-2 left-3 text-xs text-ink-3">{layout.strategy} · footprint {Math.round(layout.builtArea)} sq ft</p>
              </div>
            </>
          ) : (
            <div className="blueprint-grid grid flex-1 place-items-center p-8">
              <div className="max-w-md text-center">
                <h1 className="font-display text-3xl tracking-tight">{busy ? 'Drafting your home…' : 'Your plan appears here'}</h1>
                <p className="mt-2 text-sm text-ink-2">
                  {busy
                    ? 'Agents are reading your request, searching the rules and laying out candidates.'
                    : 'Set the plot on the left, describe what you want and press enter. You will get three variants to compare and refine.'}
                </p>
              </div>
            </div>
          )}
        </main>

        {/* Right: review */}
        <aside className="scrollbar-thin space-y-5 border-line bg-card p-4 lg:min-h-0 lg:overflow-y-auto lg:border-l">
          {layout && <ReviewPanel layout={layout} citations={citations} onHoverRoom={setHover} />}
          <AgentTrace steps={trace} busy={busy} />
        </aside>
      </div>
    </div>
  );
}

function ExportMenu({ onSvg, onPng, onJson }: { onSvg: () => void; onPng: () => void; onJson: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2 hover:border-ink/30">
        <Download className="h-3.5 w-3.5" /> Export
      </button>
      {open && (
        <div className="absolute right-0 z-10 mt-1 w-32 overflow-hidden rounded-lg border border-line bg-card shadow-lg" onMouseLeave={() => setOpen(false)}>
          {[
            ['PNG image', onPng],
            ['SVG drawing', onSvg],
            ['JSON data', onJson],
          ].map(([label, fn]) => (
            <button
              key={label as string}
              onClick={() => {
                (fn as () => void)();
                setOpen(false);
              }}
              className="block w-full px-3 py-2 text-left text-xs hover:bg-paper-2"
            >
              {label as string}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
