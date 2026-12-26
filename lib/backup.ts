import { readPrices, type Prices } from './cost/estimate';
import { hash, type MergeResult, type Recent } from './recents';

/** One file holding the saved work of all three studios, and the person's building rates. */
export const KINDS = ['homes', 'projects', 'venues'] as const;
export type Kind = (typeof KINDS)[number];
type Source = { all: () => Recent<unknown>[]; merge: (items: unknown[]) => MergeResult; sign: (data: unknown) => string | null };
export type Sources = Record<Kind, Source>;

const APP = 'indus-backup';
const VERSION = 1;

/** The file's text, or null when there is nothing saved. */
export function writeBackup(from: Sources, now = new Date(), prices: Prices | null = null): { text: string; count: number } | null {
  const items = Object.fromEntries(KINDS.map((k) => [k, from[k].all()])) as Record<Kind, Recent<unknown>[]>;
  const count = KINDS.reduce((s, k) => s + items[k].length, 0);
  if (!count) return null;
  return { text: JSON.stringify({ app: APP, version: VERSION, savedAt: now.toISOString(), check: hash(JSON.stringify(items)), ...(prices && { prices, pricesCheck: hash(JSON.stringify(prices)) }), items }), count };
}

/** The building rates in a backup; null when it has none, as in older ones. Throws when they were damaged. */
export function backupPrices(text: string): Prices | null {
  let f: { prices?: unknown; pricesCheck?: unknown } | null;
  try {
    f = JSON.parse(text);
  } catch {
    return null; // `readBackup` says what is wrong with the file
  }
  if (!f?.prices) return null;
  const raw = JSON.stringify(f.prices);
  if (f.pricesCheck !== hash(raw)) throw new Error('This INDUS backup is damaged or was edited, so nothing was added.');
  return readPrices(raw);
}

/** Add a backup's work to what is saved here. Throws with a message for the user when the file is not usable. */
export function readBackup(text: string, into: Sources): Record<Kind, MergeResult> {
  let f: { app?: unknown; version?: unknown; check?: unknown; items?: Record<string, unknown> } | null;
  try {
    f = JSON.parse(text);
  } catch {
    throw new Error('This file is not an INDUS backup, or it is damaged.');
  }
  if (f?.app !== APP || !f.items || typeof f.items !== 'object') throw new Error('This file is not an INDUS backup.');
  if (typeof f.version !== 'number' || f.version > VERSION) throw new Error('This backup was made by a newer version of INDUS. Refresh the page and try again.');
  // Plans are drawn straight from the file, so an edited or cut-off one is refused rather than half loaded.
  if (f.check !== hash(JSON.stringify(f.items))) throw new Error('This backup is damaged or was edited, so nothing was added.');
  const items = f.items;
  return Object.fromEntries(KINDS.map((k) => [k, into[k].merge(Array.isArray(items[k]) ? (items[k] as unknown[]) : [])])) as Record<Kind, MergeResult>;
}

/** What is known to be in a backup file. Kept by content, because opening a plan changes its date but not its work. */
export interface Mark {
  at?: number; // last download
  snooze?: number; // no reminder before this
  signs: string[];
}
export interface Reminder {
  count: number;
  last?: number;
}
export const BACKUP_EVENT = 'indus-backup';
const DAY = 86400e3;
export const SNOOZE = 3 * DAY;

const signsOf = (s: Sources, items: Record<Kind, Recent<unknown>[]>) => KINDS.flatMap((k) => (Array.isArray(items[k]) ? items[k] : []).flatMap((x) => s[k].sign(x?.data) ?? []));
const saved = (s: Sources) => Object.fromEntries(KINDS.map((k) => [k, s[k].all()])) as Record<Kind, Recent<unknown>[]>;

export const markDownloaded = (s: Sources, now: number): Mark => ({ at: now, signs: signsOf(s, saved(s)) });

/** Work that came out of a backup file is already safe in it. */
export function markRestored(m: Mark, text: string, s: Sources): Mark {
  return { ...m, signs: [...new Set([...m.signs, ...signsOf(s, JSON.parse(text).items)])] };
}

/** Saved plans that no backup holds, unless one was made in the last day or the user asked to wait. */
export function reminder(m: Mark, s: Sources, now: number): Reminder | null {
  if (now < Math.max(m.snooze ?? 0, (m.at ?? -Infinity) + DAY)) return null;
  const safe = new Set(m.signs);
  const count = signsOf(s, saved(s)).filter((x) => !safe.has(x)).length;
  return count ? { count, last: m.at } : null;
}

const count = (n: number, k: Kind) => `${n} ${n === 1 ? k.slice(0, -1) : k}`;

export function describeRestore(r: Record<Kind, MergeResult>, rates = 0): string {
  const sum = (f: keyof MergeResult) => KINDS.reduce((s, k) => s + r[k][f], 0);
  const added = KINDS.filter((k) => r[k].added).map((k) => count(r[k].added, k));
  if (rates) added.push(`${rates} building ${rates === 1 ? 'rate' : 'rates'}`);
  const full = KINDS.filter((k) => r[k].full).map((k) => count(r[k].full, k));
  return [
    added.length ? `Added ${added.join(', ')}.` : 'Nothing new to add.',
    sum('same') && `${sum('same')} already here.`,
    full.length && `No room for ${full.join(', ')}: delete some saved work, then restore again.`,
    sum('bad') && `${sum('bad')} could not be read.`,
  ]
    .filter(Boolean)
    .join(' ');
}
