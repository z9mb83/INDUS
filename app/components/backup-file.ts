import { describeRestore, readBackup, writeBackup } from '@/lib/backup';
import { downloadText } from './exporters';
import { adoptOldProject, projects } from './project/store';
import { homes } from './sessions';
import { adoptOldVenue, venues } from './venue/store';

/** Work saved before the lists existed joins them first, even if its studio has not been opened since. */
function sources() {
  adoptOldProject();
  adoptOldVenue();
  return { homes, projects, venues };
}

/** Returns how many saved plans the file holds. */
export function downloadBackup(): number {
  const now = new Date();
  const b = writeBackup(sources(), now);
  if (!b) return 0;
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  downloadText(b.text, `indus-backup-${day}.json`, 'application/json');
  return b.count;
}

export function restoreBackup(text: string): string {
  return describeRestore(readBackup(text, sources()));
}
