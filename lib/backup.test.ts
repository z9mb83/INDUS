import { describe, expect, it } from 'vitest';
import { SNOOZE, backupPrices, describeRestore, markDownloaded, markRestored, readBackup, reminder, writeBackup, type Sources } from './backup';
import { createRecents } from './recents';

interface Data {
  v: string;
}
function browser(max = 3, limit = Infinity) {
  const m = new Map<string, string>();
  const store = () => ({
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  });
  const parse = (d: unknown) => (typeof (d as Data)?.v === 'string' ? (d as Data) : null);
  const make = (key: string) => createRecents<Data>({ key, max, parse, store });
  // Homes are stored flat, like the real ones.
  const homes = createRecents<Data>({
    key: 'homes',
    max,
    parse,
    store,
    pack: ({ data, ...x }) => ({ ...x, ...data }),
    unpack: (raw) => {
      const { id, title, name, updatedAt, ...data } = raw as { id: string; title: string; name?: string; updatedAt: number };
      return { id, title, name, updatedAt, data };
    },
  });
  return { m, homes, projects: make('projects'), venues: make('venues') };
}
const item = (id: string, updatedAt = 1, v = id) => ({ id, title: `T ${id}`, updatedAt, data: { v } });
const file = (s: Sources) => writeBackup(s)!.text;

describe('renaming', () => {
  it('keeps the name when the work is saved again, and an empty name restores the title', () => {
    for (const r of [browser().homes, browser().projects]) {
      r.save(item('a'));
      expect(r.rename('a', '  My   place ')).toBe(true);
      r.save({ ...item('a', 2, 'changed'), title: 'New title' });
      expect(r.list()[0].title).toBe('My place');
      expect(r.load('a')?.data).toEqual({ v: 'changed' });
      r.rename('a', ' ');
      expect(r.list()[0].title).toBe('New title');
      expect(r.rename('gone', 'x')).toBe(false);
    }
  });
});

describe('backup', () => {
  it('moves everything, names included, to another browser', () => {
    const a = browser();
    a.homes.save(item('h'));
    a.homes.rename('h', 'Family home');
    a.projects.save(item('p'));
    a.venues.save(item('v'));
    const b = browser();
    const r = readBackup(file(a), b);
    expect(describeRestore(r)).toBe('Added 1 home, 1 project, 1 venue.');
    expect(b.homes.list()[0].title).toBe('Family home');
    expect(b.homes.load('h')?.data).toEqual({ v: 'h' });
    expect(writeBackup(browser())).toBeNull();
  });

  it('carries the building rates, and does without them in older files', () => {
    const a = browser();
    a.homes.save(item('h'));
    const prices = { quality: 'premium', city: 'pune', own: { floor: 200 } } as const;
    const text = writeBackup(a, new Date(), prices)!.text;
    expect(backupPrices(text)).toEqual(prices);
    const r = readBackup(text, browser());
    expect(describeRestore(r, 1)).toBe('Added 1 home, 1 building rate.');
    expect(backupPrices(file(a))).toBeNull();
    expect(backupPrices('not a file')).toBeNull();
    expect(() => backupPrices(text.replace('"floor":200', '"floor":900'))).toThrow(/damaged/);
  });

  it('changes nothing when restored over the same work, and never overwrites newer work', () => {
    const a = browser();
    a.projects.save(item('p'));
    const text = file(a);
    expect(readBackup(text, a).projects).toMatchObject({ added: 0, same: 1 });
    a.projects.save(item('p', 9, 'edited here'));
    expect(readBackup(text, a).projects.added).toBe(1);
    expect(a.projects.list().map((x) => x.title)).toEqual(['T p', 'T p (backup)']);
    expect(a.projects.load('p')?.data.v).toBe('edited here');
    expect(readBackup(text, a).projects).toMatchObject({ added: 0, same: 1 });
  });

  it('does not push saved work out when the list or the browser is full', () => {
    const a = browser();
    ['x', 'y', 'z'].forEach((i) => a.venues.save(item(i)));
    const b = browser();
    b.venues.save(item('mine'));
    const r = readBackup(file(a), b);
    expect(r.venues).toMatchObject({ added: 2, full: 1 });
    expect(b.venues.load('mine')).not.toBeNull();
    expect(describeRestore(r)).toContain('No room for 1 venue');
    const small = browser(3, 80);
    small.venues.save(item('mine'));
    expect(small.venues.list()).toHaveLength(1);
    expect(readBackup(file(a), small).venues).toMatchObject({ added: 0, full: 3 });
    expect(small.venues.list()).toHaveLength(1);
  });

  it('refuses other files, damaged ones and newer ones without changing anything', () => {
    const a = browser();
    a.projects.save(item('p'));
    const text = file(a);
    const b = browser();
    for (const bad of ['', 'null', '[]', '{"a":1}', text.slice(0, -9), text.replace('T p', 'T q'), text.replace('"version":1', '"version":2')]) expect(() => readBackup(bad, b)).toThrow(/INDUS|damaged/);
    expect(b.m.size).toBe(0);
  });
});

describe('backup reminder', () => {
  const T = 1e12;
  const DAY = 86400e3;
  const later = T + 2 * DAY;

  it('counts work that no backup holds, and only that', () => {
    const a = browser();
    expect(reminder({ signs: [] }, a, T)).toBeNull(); // nothing saved, nothing to say
    a.homes.save(item('h'));
    a.venues.save(item('v'));
    expect(reminder({ signs: [] }, a, T)).toEqual({ count: 2, last: undefined });
    const m = markDownloaded(a, T);
    expect(reminder(m, a, later)).toBeNull();
    a.homes.save(item('h', later)); // opened again: new date, same work
    a.homes.rename('h', 'Mine');
    a.venues.remove('v');
    expect(reminder(m, a, later)).toBeNull();
    a.homes.save(item('h', later, 'changed'));
    a.projects.save(item('p'));
    expect(reminder(m, a, later)).toEqual({ count: 2, last: T });
  });

  it('stays quiet for a day after a backup, and while snoozed', () => {
    const a = browser();
    a.homes.save(item('h'));
    const m = markDownloaded(a, T);
    a.homes.save(item('new'));
    expect(reminder(m, a, T + DAY - 1)).toBeNull();
    expect(reminder(m, a, T + DAY)?.count).toBe(1);
    const s = { ...m, snooze: later + SNOOZE };
    expect(reminder(s, a, later + SNOOZE - 1)).toBeNull();
    expect(reminder(s, a, later + SNOOZE)?.count).toBe(1);
  });

  it('knows restored work is already in the file, but not other work here', () => {
    const a = browser();
    a.homes.save(item('h'));
    a.projects.save(item('p'));
    const text = file(a);
    const b = browser();
    b.projects.save(item('p', 5, 'edited here'));
    readBackup(text, b); // adds h, and p as a copy beside the edited one
    expect(b.projects.list()).toHaveLength(2);
    expect(reminder(markRestored({ signs: [] }, text, b), b, T)?.count).toBe(1);
  });
});
