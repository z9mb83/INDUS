'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { RecentRow } from '@/lib/recents';
import { timeAgo } from './sessions';

/** Earlier work, shown on the first setup step. Deleting takes a second tap, because it cannot be undone. */
export default function RecentList({ heading, rows, max, onOpen, onDelete }: { heading: string; rows: RecentRow[]; max: number; onOpen: (id: string) => void; onDelete: (id: string) => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  if (!rows.length) return null;
  return (
    <div className="border-t border-line pt-3">
      <h3 className="kicker">{heading}</h3>
      <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-lg border border-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center">
            <button type="button" onClick={() => onOpen(r.id)} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-paper">
              <span className="truncate text-xs" title={r.title}>
                {r.title}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-ink-3">{timeAgo(r.updatedAt)}</span>
            </button>
            {asking === r.id ? (
              <button
                type="button"
                autoFocus
                onBlur={() => setAsking(null)}
                onKeyDown={(e) => e.key === 'Escape' && setAsking(null)}
                onClick={() => {
                  setAsking(null);
                  onDelete(r.id);
                }}
                className="tap shrink-0 px-2.5 text-xs font-medium text-err hover:underline"
                aria-label={`Delete ${r.title} for good`}
              >
                Delete?
              </button>
            ) : (
              <button type="button" onClick={() => setAsking(r.id)} className="tap grid shrink-0 place-items-center px-2 text-ink-3 hover:text-err" aria-label={`Delete ${r.title}`}>
                <X className="h-3 w-3" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-ink-3">Your last {max} are kept in this browser.</p>
    </div>
  );
}
