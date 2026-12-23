import { describe, expect, it } from 'vitest';
import { createRecents } from './recents';

interface Data {
  versions: string[];
}
function setup(limit = Infinity, max = 3) {
  const m = new Map<string, string>();
  const store = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
  const recents = createRecents<Data>({
    key: 'k',
    max,
    parse: (d) => (Array.isArray((d as Data)?.versions) ? (d as Data) : null),
    shrink: (d) => (d.versions.length > 1 ? { versions: d.versions.slice(1) } : null),
    store: () => store,
  });
  const save = (id: string, versions = [id]) => recents.save({ id, title: `T ${id}`, updatedAt: 1, data: { versions } });
  return { m, recents, save };
}
const ids = (r: ReturnType<typeof setup>['recents']) => r.list().map((x) => x.id);

describe('recent list', () => {
  it('keeps earlier work when something new is saved, newest first', () => {
    const { recents, save } = setup();
    save('a');
    save('b');
    expect(ids(recents)).toEqual(['b', 'a']);
    save('a', ['a', 'a2']);
    expect(ids(recents)).toEqual(['a', 'b']);
    expect(recents.load('a')?.data.versions).toEqual(['a', 'a2']);
  });

  it('keeps only the newest few, and deletes on request', () => {
    const { recents, save } = setup();
    ['a', 'b', 'c', 'd'].forEach((x) => save(x));
    expect(ids(recents)).toEqual(['d', 'c', 'b']);
    recents.remove('c');
    expect(ids(recents)).toEqual(['d', 'b']);
  });

  it('gives up undo history before dropping any saved work', () => {
    const { recents, save } = setup(330);
    save('a', ['x'.repeat(80), 'y'.repeat(80)]);
    expect(save('b', ['z'.repeat(80)])).toBe(true);
    expect(ids(recents)).toEqual(['b', 'a']);
    expect(recents.load('a')?.data.versions).toEqual(['y'.repeat(80)]);
    expect(save('c', ['w'.repeat(80)])).toBe(true);
    expect(ids(recents)).toEqual(['c', 'b']);
  });

  it('reports work too large to save and leaves the rest alone', () => {
    const { recents, save } = setup(200);
    save('a');
    expect(save('big', ['x'.repeat(500)])).toBe(false);
    expect(ids(recents)).toEqual(['a']);
  });

  it('survives damaged storage, and hides but keeps items it cannot open', () => {
    const { m, recents, save } = setup();
    m.set('k', '{oops');
    expect(ids(recents)).toEqual([]);
    m.set('k', JSON.stringify([{ id: 'odd', title: 'Odd', updatedAt: 1, data: {} }]));
    save('a');
    expect(ids(recents)).toEqual(['a']);
    expect(m.get('k')).toContain('odd');
  });
});
