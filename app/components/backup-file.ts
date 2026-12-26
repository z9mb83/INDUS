import { BACKUP_EVENT, SNOOZE, backupPrices, describeRestore, markDownloaded, markRestored, readBackup, reminder, writeBackup, type Mark } from '@/lib/backup';
import { joinPrices } from '@/lib/cost/estimate';
import { downloadText } from './exporters';
import { adoptOldProject, projects } from './project/store';
import { PRICES_EVENT, savedPrices, savePrices } from './prices';
import { homes } from './sessions';
import { adoptOldVenue, venues } from './venue/store';

/** Work saved before the lists existed joins them first, even if its studio has not been opened since. */
function sources() {
  adoptOldProject();
  adoptOldVenue();
  return { homes, projects, venues };
}

const MARK = 'indus:backup';
function mark(): Mark {
  try {
    const m = JSON.parse(localStorage.getItem(MARK) ?? 'null') as Mark | null;
    if (m && Array.isArray(m.signs)) return m;
  } catch {
    /* unreadable: as if never backed up */
  }
  return { signs: [] };
}
function setMark(m: Mark) {
  try {
    localStorage.setItem(MARK, JSON.stringify(m));
  } catch {
    /* storage full: the reminder comes back sooner */
  }
  window.dispatchEvent(new Event(BACKUP_EVENT));
}

export const backupDue = () => reminder(mark(), sources(), Date.now());
export const snoozeBackup = () => setMark({ ...mark(), snooze: Date.now() + SNOOZE });

/** Returns how many saved plans the file holds. */
export function downloadBackup(): number {
  const now = new Date();
  const b = writeBackup(sources(), now, savedPrices());
  if (!b) return 0;
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  downloadText(b.text, `indus-backup-${day}.json`, 'application/json');
  setMark(markDownloaded(sources(), now.getTime()));
  return b.count;
}

export function restoreBackup(text: string): string {
  const into = sources();
  const from = backupPrices(text); // before anything is added: it refuses a damaged file
  const work = readBackup(text, into);
  const joined = from && joinPrices(savedPrices(), from);
  const kept = !!joined && savePrices(joined.prices);
  if (kept) window.dispatchEvent(new Event(PRICES_EVENT));
  const done = describeRestore(work, kept ? joined.added : 0);
  setMark(markRestored(mark(), text, into));
  return done;
}
