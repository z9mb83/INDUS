'use client';

import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { BACKUP_EVENT, type Reminder } from '@/lib/backup';

/** Above a new setup, when some saved plans are not in any backup. `watch` changes when the saved work does. */
export default function BackupReminder({ watch }: { watch: string }) {
  const [due, setDue] = useState<Reminder | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () =>
      import('./backup-file')
        .then((m) => live && setDue(m.backupDue()))
        .catch(() => {}); // offline: the reminder can wait
    void check();
    window.addEventListener(BACKUP_EVENT, check);
    return () => {
      live = false;
      window.removeEventListener(BACKUP_EVENT, check);
    };
  }, [watch]);

  const box = 'mb-3 flex w-full max-w-xl shrink-0 items-start gap-2 rounded-lg border border-line bg-card px-3 py-2 text-xs leading-relaxed text-ink-2';
  if (done && !due)
    return (
      <p role="status" className={box}>
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /> Backup downloaded. Keep the file somewhere other than this browser.
      </p>
    );
  if (!due) return null;
  const n = due.count;
  return (
    <div role="status" className={box}>
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        {n === 1 ? '1 saved plan is' : `${n} saved plans are`} {due.last ? `new or changed since your last backup on ${new Date(due.last).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'only in this browser, with no backup'}.
        <div className="mt-1 flex flex-wrap gap-x-4">
          <button
            type="button"
            onClick={async () => {
              const m = await import('./backup-file');
              if (m.downloadBackup()) setDone(true);
            }}
            className="tap py-1 text-left font-medium text-ink underline decoration-accent underline-offset-4 hover:text-accent"
          >
            Download backup
          </button>
          <button type="button" onClick={async () => (await import('./backup-file')).snoozeBackup()} className="tap py-1 text-left text-ink-3 hover:text-ink">
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
