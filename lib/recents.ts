/** Saved work in the browser: a short list per studio, newest first. */
export interface Recent<T> {
  id: string;
  title: string;
  updatedAt: number;
  data: T;
}
export type RecentRow = Omit<Recent<unknown>, 'data'>;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface Options<T> {
  key: string;
  max: number;
  /** Check stored data; null means it can no longer be opened. */
  parse: (data: unknown) => T | null;
  /** A smaller copy for when the browser is out of space, or null when it cannot shrink. */
  shrink?: (data: T) => T | null;
  store?: () => Store;
}

export function createRecents<T>({ key, max, parse, shrink, store = () => localStorage }: Options<T>) {
  const read = (): Recent<unknown>[] => {
    try {
      const all = JSON.parse(store().getItem(key) ?? '[]');
      return Array.isArray(all) ? all.filter((x) => x && typeof x.id === 'string') : [];
    } catch {
      return [];
    }
  };
  const open = (x: Recent<unknown>): Recent<T> | null => {
    const data = parse(x.data);
    return data && { ...x, data };
  };
  return {
    /** Everything that can still be opened, without its data. */
    list: (): RecentRow[] => read().flatMap((x) => (open(x) ? [{ id: x.id, title: x.title, updatedAt: x.updatedAt }] : [])),
    load: (id: string): Recent<T> | null => {
      const x = read().find((r) => r.id === id);
      return x ? open(x) : null;
    },
    /** Save as the newest. Out of space, the oldest items lose undo history first; only then are the oldest dropped. */
    save(item: Recent<T>): boolean {
      const all: Recent<unknown>[] = [item, ...read().filter((x) => x.id !== item.id)].slice(0, max);
      for (;;) {
        try {
          store().setItem(key, JSON.stringify(all));
          return true;
        } catch {
          let smaller = false;
          for (let i = all.length - 1; i >= 0 && !smaller; i--) {
            const data = parse(all[i].data);
            const less = data && shrink?.(data);
            if (less) {
              all[i] = { ...all[i], data: less };
              smaller = true;
            }
          }
          if (smaller) continue;
          if (all.length === 1) return false;
          all.pop();
        }
      }
    },
    remove(id: string) {
      try {
        store().setItem(key, JSON.stringify(read().filter((x) => x.id !== id)));
      } catch {
        /* private mode */
      }
    },
  };
}
