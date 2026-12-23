'use client';

import { useEffect, useState } from 'react';
import { Check, CircleAlert, Loader2 } from 'lucide-react';
import type { TraceStep } from './AgentTrace';

/** The stages a user sees, in order; agent nodes map onto them. */
export type Stage = { key: string; nodes: string[]; title: string; hint: string };

const STAGES: Stage[] = [
  { key: 'read', nodes: ['parse'], title: 'Reading your request', hint: 'Plot, rooms, directions, lawn and parking' },
  { key: 'rules', nodes: ['retrieve'], title: 'Looking up building rules', hint: 'Room sizes, setbacks and planning norms' },
  { key: 'plan', nodes: ['plan'], title: 'Planning the layout', hint: 'Which rooms go where and what sits next to what' },
  { key: 'draw', nodes: ['solve', 'review', 'critic'], title: 'Drawing and checking 300 options', hint: 'Walls, doors, windows, furniture, then rule checks' },
  { key: 'explain', nodes: ['explain'], title: 'Writing the explanation', hint: 'Why the best plan looks the way it does' },
];

const KEY = 'indus:durations';

/** Remember how long runs take with each model, to show an honest estimate next time. */
export function recordDuration(provider: string, ms: number) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
    all[provider] = all[provider] ? Math.round(all[provider] * 0.6 + ms * 0.4) : ms;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable */
  }
}

function expectedMs(provider: string | undefined): number {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
    if (provider && all[provider]) return all[provider];
  } catch {
    /* ignore */
  }
  return provider?.startsWith('Ollama') ? 100_000 : 15_000;
}

function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export default function ProgressTimeline({ steps, startedAt, provider, compact = false, title = 'Updating the plan', stages = STAGES }: { steps: TraceStep[]; startedAt: number; provider?: string; compact?: boolean; title?: string; stages?: Stage[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const elapsed = now - startedAt;
  const expected = expectedMs(provider);
  const stageState = stages.map((s) => {
    const mine = steps.filter((x) => s.nodes.includes(x.node));
    if (!mine.length) return { ...s, status: 'pending' as const, detail: undefined };
    const running = mine.some((x) => x.status === 'running');
    const err = mine.some((x) => x.status === 'error');
    return { ...s, status: err ? ('error' as const) : running ? ('running' as const) : ('done' as const), detail: mine.at(-1)?.detail };
  });
  // Phones have room for one step: the one being worked on.
  const nowKey = (stageState.find((s) => s.status === 'running') ?? stageState.find((s) => s.status === 'pending') ?? stageState[stageState.length - 1])?.key;
  const doneCount = stageState.filter((s) => s.status === 'done').length;
  // Blend stage progress with elapsed time so the bar keeps moving during long LLM calls, but never claims 100%.
  const pct = Math.min(96, Math.max((doneCount / stages.length) * 100, (elapsed / expected) * 90));
  const remaining = expected - elapsed;

  return (
    <div className={compact ? 'w-full md:w-80 rounded-xl border border-line bg-card/95 p-4 shadow-lg backdrop-blur' : 'w-full max-w-md'}>
      {!compact && <h2 className="font-display text-3xl tracking-tight">Drafting your home…</h2>}
      <div className={`${compact ? '' : 'mt-4'} flex items-baseline justify-between text-xs text-ink-2`}>
        <span className="font-medium text-ink">{compact ? title : `${doneCount} of ${stages.length} steps`}</span>
        <span className="font-mono">
          {fmt(elapsed)}
          {remaining > 1500 ? ` · about ${fmt(remaining)} left` : elapsed > expected ? ' · almost there' : ''}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-2">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <ol className={compact ? 'mt-3 md:mt-4 md:space-y-2.5' : 'mt-4 space-y-2.5'}>
        {stageState.map((s) => (
          <li key={s.key} className={`gap-2.5 ${compact && s.key !== nowKey ? 'hidden md:flex' : 'flex'}`}>
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center">
              {s.status === 'running' ? (
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
              ) : s.status === 'done' ? (
                <Check className="h-4 w-4 text-ok" />
              ) : s.status === 'error' ? (
                <CircleAlert className="h-4 w-4 text-err" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-line" />
              )}
            </span>
            <div className="min-w-0 text-left">
              <p className={`text-sm ${s.status === 'pending' ? 'text-ink-3' : 'text-ink'}`}>{s.title}</p>
              {!compact && <p className="truncate text-xs text-ink-3">{s.status === 'done' && s.detail ? s.detail : s.hint}</p>}
            </div>
          </li>
        ))}
      </ol>
      {!compact && provider?.startsWith('Ollama') && <p className="mt-4 text-xs text-ink-3">Running on a local model ({provider}). On the hosted version with Groq this takes a few seconds.</p>}
    </div>
  );
}
