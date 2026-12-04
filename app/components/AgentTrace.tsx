'use client';

import { Check, CircleAlert, Loader2 } from 'lucide-react';

export interface TraceStep {
  node: string;
  status: 'running' | 'done' | 'error';
  detail?: string;
}

const NAMES: Record<string, string> = {
  parse: 'Requirements agent',
  retrieve: 'Rule retrieval (RAG)',
  plan: 'Planning agent',
  solve: 'Layout solver',
  review: 'Rule checker',
  critic: 'Review agent',
  explain: 'Explainer',
};

export default function AgentTrace({ steps, busy }: { steps: TraceStep[]; busy: boolean }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">Agent activity</h2>
      {steps.length === 0 ? (
        <p className="text-xs text-ink-3">{busy ? 'Starting…' : 'Each agent step shows up here while the plan is generated.'}</p>
      ) : (
        <ol className="relative space-y-3 border-l border-line pl-4">
          {steps.map((s, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[23px] top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-card">
                {s.status === 'running' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                ) : s.status === 'error' ? (
                  <CircleAlert className="h-3.5 w-3.5 text-err" />
                ) : (
                  <Check className="h-3.5 w-3.5 text-ok" />
                )}
              </span>
              <p className="text-xs font-medium">{NAMES[s.node] ?? s.node}</p>
              {s.detail && <p className="mt-0.5 text-xs leading-snug text-ink-2">{s.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
