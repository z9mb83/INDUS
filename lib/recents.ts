/** Saved work in the browser: a short list per studio, newest first. */
export interface Recent<T> {
  id: string;
  title: string;
  /** What the user called it; the title is worked out from the plan. */
  name?: string;
  updatedAt: number;
  data: T;
}
export interface RecentRow {
  id: string;
  title: string; // the user's name for it, if it has one
  updatedAt: number;
}
export interface MergeResult {
  added: number;
  same: number; // already here, unchanged
  full: number; // no room left
  bad: number; // could not be read
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Raw = { id: string; name?: string };

export const MAX_NAME = 60;
export const cleanName = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);

interface Options<T> {
  key: string;
  max: number;
  /** Check stored data; null means it can no longer be opened. */
  parse: (data: unknown) => T | null;
  /** A smaller copy for when the browser is out of space, or null when it cannot shrink. */
  shrink?: (data: T) => T | null;
  /** For a list stored in another shape. */
  pack?: (item: Recent<T>) => object;
  unpack?: (raw: object) => Recent<unknown>;
  store?: () => Store;
}

/** Same content whatever order its fields were written in. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}

export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

export type Recents<T> = ReturnType<typeof createRecents<T>>;

export function createRecents<T>({ key, max, parse, shrink, pack = (x) => x, unpack = (x) => x as Recent<unknown>, store = () => localStorage }: Options<T>) {
  const read = (): Raw[] => {
    try {
      const all = JSON.parse(store().getItem(key) ?? '[]');
      return Array.isArray(all) ? all.filter((x) => x && typeof x.id === 'string') : [];
    } catch {
      return [];
    }
  };
  const write = (all: Raw[]): boolean => {
    try {
      store().setItem(key, JSON.stringify(all));
      return true;
    } catch {
      return false;
    }
  };
  const open = (raw: Raw): Recent<T> | null => {
    const x = unpack(raw);
    const data = parse(x.data);
    return data && { ...x, data };
  };
  const packed = (x: Recent<T>) => pack(x) as Raw;

  return {
    max,
    /** Everything that can still be opened, without its data. */
    list: (): RecentRow[] =>
      read().flatMap((raw) => {
        const x = open(raw);
        return x ? [{ id: x.id, title: x.name || x.title, updatedAt: x.updatedAt }] : [];
      }),
    load: (id: string): Recent<T> | null => {
      const x = read().find((r) => r.id === id);
      return x ? open(x) : null;
    },
    /** Save as the newest, keeping its name. Out of space, the oldest items lose undo history first; only then are the oldest dropped. */
    save(item: Recent<T>): boolean {
      const old = read();
      const name = item.name ?? old.find((x) => x.id === item.id)?.name;
      const all = [packed({ ...item, name }), ...old.filter((x) => x.id !== item.id)].slice(0, max);
      for (;;) {
        if (write(all)) return true;
        let smaller = false;
        for (let i = all.length - 1; i >= 0 && !smaller; i--) {
          const x = open(all[i]);
          const data = x && shrink?.(x.data);
          if (x && data) {
            all[i] = packed({ ...x, data });
            smaller = true;
          }
        }
        if (smaller) continue;
        if (all.length === 1) return false;
        all.pop();
      }
    },
    /** An empty name goes back to the worked-out title. */
    rename(id: string, name: string): boolean {
      const all = read();
      if (!all.some((x) => x.id === id)) return false;
      return write(all.map((x) => (x.id === id ? { ...x, name: cleanName(name) || undefined } : x)));
    },
    remove(id: string) {
      write(read().filter((x) => x.id !== id));
    },
    /** A short mark for some content, the same however and wherever it was saved; null when it cannot be read. */
    sign: (data: unknown): string | null => {
      const d = parse(data);
      return d && hash(canonical(d));
    },
    /** Everything that can be opened, for a backup. */
    all: (): Recent<T>[] => read().flatMap((x) => open(x) ?? []),
    /** Add items from a backup. Nothing here is overwritten or dropped: a copy that differs is added beside the original. */
    merge(items: unknown[]): MergeResult {
      const out: MergeResult = { added: 0, same: 0, full: 0, bad: 0 };
      let all = read();
      for (const it of items) {
        const x = it as Recent<unknown> | null;
        const data = x && typeof x.id === 'string' && typeof x.title === 'string' && Number.isFinite(x.updatedAt) ? parse(x.data) : null;
        if (!x || !data) {
          out.bad++;
          continue;
        }
        const next: Recent<T> = { id: x.id, title: x.title, name: typeof x.name === 'string' ? cleanName(x.name) || undefined : undefined, updatedAt: x.updatedAt, data };
        const mine = all.find((r) => r.id === x.id);
        if (mine) {
          const text = canonical(data);
          const here = open(mine);
          const copyId = `${x.id}-${hash(text)}`; // the same file restored twice finds its own copy
          if ((here && canonical(here.data) === text) || all.some((r) => r.id === copyId)) {
            out.same++;
            continue;
          }
          next.id = copyId;
          const tail = ' (backup)';
          next.name = (next.name || next.title).slice(0, MAX_NAME - tail.length) + tail;
        }
        const at = (r: Raw) => unpack(r).updatedAt ?? 0;
        const grown = [...all, packed(next)].sort((a, b) => at(b) - at(a));
        if (all.length >= max || !write(grown)) out.full++;
        else {
          all = grown;
          out.added++;
        }
      }
      return out;
    },
  };
}
