'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, Download, Loader2, Pencil, Upload, X } from 'lucide-react';
import type { RecentRow } from '@/lib/recents';
import BackupReminder from './BackupReminder';
import { NameInput } from './SavedName';
import { timeAgo } from './sessions';

const MAX_FILE = 30 * 1024 * 1024;

interface Props {
  heading: string;
  rows: RecentRow[];
  max: number;
  onOpen: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  /** The saved work changed: read it again. */
  onRestored: () => void;
}

/** Above a new setup: that saving it would push out the oldest work, or else that some work has no backup. */
export function SetupNotice({ rows, max }: { rows: RecentRow[]; max: number }) {
  if (rows.length < max) return <BackupReminder watch={rows.map((r) => r.id).join()} />;
  return (
    <p role="status" className="mb-3 flex w-full max-w-xl shrink-0 items-start gap-2 rounded-lg border border-warn/40 bg-card px-3 py-2 text-xs leading-relaxed text-ink-2">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
      <span className="min-w-0">
        All {max} saved places are used. Making a new one removes the oldest, <span className="break-words font-medium text-ink">{rows[rows.length - 1].title}</span>. To keep it, download a backup or delete another one, at the bottom of step 1.
      </span>
    </p>
  );
}

/** Earlier work, shown on the first setup step. Deleting takes a second tap, because it cannot be undone. */
export default function RecentList({ heading, rows, max, onOpen, onRename, onDelete, onRestored }: Props) {
  const [asking, setAsking] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  return (
    <div className="border-t border-line pt-3">
      {rows.length > 0 && (
        <>
          <h3 className="kicker">{heading}</h3>
          <ul className="mt-1.5 max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center">
                {naming === r.id ? (
                  <NameInput
                    value={r.title}
                    className="m-1.5 flex-1"
                    onDone={(n) => {
                      setNaming(null);
                      if (n !== null) onRename(r.id, n);
                    }}
                  />
                ) : (
                  <>
                    <button type="button" onClick={() => onOpen(r.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left hover:bg-paper">
                      <span className="block truncate text-xs" title={r.title}>
                        {r.title}
                      </span>
                      <span className="block font-mono text-[10px] text-ink-3">{timeAgo(r.updatedAt)}</span>
                    </button>
                    <button type="button" onClick={() => setNaming(r.id)} className="tap grid shrink-0 place-items-center px-2 py-2 text-ink-3 hover:text-ink" aria-label={`Rename ${r.title}`}>
                      <Pencil className="h-3 w-3" />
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
                      <button type="button" onClick={() => setAsking(r.id)} className="tap grid shrink-0 place-items-center px-2 py-2 text-ink-3 hover:text-err" aria-label={`Delete ${r.title}`}>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-ink-3">Your last {max} are kept in this browser.</p>
        </>
      )}
      <Backup onRestored={onRestored} />
    </div>
  );
}

/** One file with all saved homes, projects and venues, to keep safe or open on another device. */
function Backup({ onRestored }: { onRestored: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: boolean } | null>(null);

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      setSaid({ text: await job() });
    } catch (e) {
      setSaid({ text: (e as Error).message || 'That did not work. Please try again.', error: true });
    }
    setBusy(false);
  };
  const download = () =>
    run(async () => {
      const n = (await import('./backup-file')).downloadBackup();
      return n ? `Downloaded a backup of ${n} saved ${n === 1 ? 'plan' : 'plans'}.` : 'There is nothing saved to back up yet.';
    });
  const restore = (f: File) =>
    run(async () => {
      if (f.size > MAX_FILE) throw new Error('This file is too large to be an INDUS backup.');
      const text = await f.text();
      const done = (await import('./backup-file')).restoreBackup(text);
      onRestored();
      return done;
    });

  const cls = 'tap inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-ink-2 hover:border-ink/30 hover:text-ink disabled:opacity-50';
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={download} disabled={busy} className={cls}>
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />} Download backup
        </button>
        <button type="button" onClick={() => file.current?.click()} disabled={busy} className={cls}>
          <Upload className="h-3 w-3" /> Restore backup
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ''; // so the same file can be picked again
            if (f) void restore(f);
          }}
        />
      </div>
      <p role="status" className={`mt-1.5 text-[11px] ${said?.error ? 'text-err' : said ? 'text-ink-2' : 'text-ink-3'}`}>
        {said?.text ?? 'One file with all your homes, projects, venues and building rates, for safekeeping or another device.'}
      </p>
    </div>
  );
}
