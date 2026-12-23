import { hash, type MergeResult, type Recent } from './recents';

/** One file holding the saved work of all three studios. */
export const KINDS = ['homes', 'projects', 'venues'] as const;
export type Kind = (typeof KINDS)[number];
type Source = { all: () => Recent<unknown>[]; merge: (items: unknown[]) => MergeResult };
export type Sources = Record<Kind, Source>;

const APP = 'indus-backup';
const VERSION = 1;

/** The file's text, or null when there is nothing saved. */
export function writeBackup(from: Sources, now = new Date()): { text: string; count: number } | null {
  const items = Object.fromEntries(KINDS.map((k) => [k, from[k].all()])) as Record<Kind, Recent<unknown>[]>;
  const count = KINDS.reduce((s, k) => s + items[k].length, 0);
  if (!count) return null;
  return { text: JSON.stringify({ app: APP, version: VERSION, savedAt: now.toISOString(), check: hash(JSON.stringify(items)), items }), count };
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

const count = (n: number, k: Kind) => `${n} ${n === 1 ? k.slice(0, -1) : k}`;

export function describeRestore(r: Record<Kind, MergeResult>): string {
  const sum = (f: keyof MergeResult) => KINDS.reduce((s, k) => s + r[k][f], 0);
  const added = KINDS.filter((k) => r[k].added).map((k) => count(r[k].added, k));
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
