import { describe, expect, it } from 'vitest';
import { NEEDS_DAYLIGHT } from '../solver/daylight';
import { sharedWall } from '../solver/geometry';
import { flatRooms, planUnit, type Job } from './units';

const flat = (w: number, bhk: number, entry: 'N' | 'S', open: Job['open'], h = 10.5) =>
  planUnit({ key: 't', label: `${bhk}BHK`, carpet: 0, box: { x: 0, y: 0, w, h }, entry, levels: 1, open, rooms: flatRooms(bhk) });

describe('flats of three bedrooms and more', () => {
  // Widths of flats of 1,200, 1,450, 1,750, 2,100 and 2,400 sq ft on a tower floor.
  const cases = [[3, 12.74], [3, 15.4], [4, 18.6], [4, 22.3], [4, 25.48]] as const;
  it.each(cases)('%iBHK, %f m wide: rooms are lit, connected and in the right company', (bhk, w) => {
    for (const [entry, open] of [['N', ['S']], ['S', ['N']], ['S', ['N', 'E']], ['N', ['S', 'W']]] as ['N' | 'S', Job['open']][]) {
      const { plan } = flat(w, bhk, entry, open);
      const [f] = plan.floors;
      const { w: W, h: H } = plan.building;
      // Only a kitchen between two other flats may go without a window, and the plan says so.
      const faults = plan.issues.filter((i) => i.severity !== 'info' && !(i.code === 'no-window' && i.rooms?.[0] === 'kitchen-1'));
      expect(faults).toEqual([]);
      expect(f.rooms.filter((r) => r.type.endsWith('bedroom'))).toHaveLength(bhk);
      for (const r of f.rooms) {
        if (NEEDS_DAYLIGHT.has(r.type)) expect(f.windows.some((x) => x.roomId === r.id), r.label).toBe(true);
        const bath = f.rooms.find((b) => b.id === `bath-${r.id}`);
        if (bath) expect(sharedWall(r, bath)?.length ?? 0).toBeGreaterThanOrEqual(3);
        // Floor that is over goes to rooms people use, not to a huge store or foyer.
        if (r.type === 'store') expect(r.w * r.h, r.label).toBeLessThanOrEqual(76);
        if (r.label === 'Foyer') expect(r.w * r.h).toBeLessThanOrEqual(151);
        if (r.label === 'Dressing') expect(f.doors.filter((d) => d.into === r.id)).toHaveLength(1);
        for (const q of f.rooms) if (q.id > r.id) expect(Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x) > 0.05 && Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y) > 0.05, `${r.id} ${q.id}`).toBe(false);
      }
      expect(Math.abs(f.rooms.reduce((s, r) => s + r.w * r.h, 0) - W * H)).toBeLessThan(W * H * 0.005);
      expect(plan.scores.overall).toBeGreaterThanOrEqual(90);
    }
  });

  it('squarer 3BHK flats put the kitchen behind the dining room', () => {
    for (const [entry, open] of [['N', ['S']], ['S', ['N', 'E']]] as ['N' | 'S', Job['open']][]) {
      const { plan } = flat(12.4, 3, entry, open, 13);
      const rooms = plan.floors[0].rooms;
      const by = (id: string) => rooms.find((r) => r.id === id)!;
      expect(plan.issues.filter((i) => i.severity !== 'info' && !(i.code === 'no-window' && i.rooms?.[0] === 'kitchen-1'))).toEqual([]);
      expect(sharedWall(by('dining-1'), by('kitchen-1'))?.length ?? 0).toBeGreaterThanOrEqual(3);
      expect(sharedWall(by('dining-1'), by('living-1'))?.length ?? 0).toBeGreaterThanOrEqual(3);
      expect(plan.scores.overall).toBeGreaterThanOrEqual(90);
    }
  });

  it('scores placement by bedrooms and shared baths opening off a passage', () => {
    const { plan } = flat(15.4, 3, 'N', ['S']);
    const rooms = plan.floors[0].rooms;
    const quiet = rooms.filter((r) => r.type.endsWith('bedroom') || r.id === 'bathroom-1');
    const off = quiet.filter((r) => rooms.some((h) => h.type === 'hallway' && (sharedWall(h, r)?.length ?? 0) >= 3));
    expect(plan.scores.placement).toBe(Math.round((off.length / quiet.length) * 100));
  });

  it('gives a studio a bed to sleep in and a sofa to sit on, clear of each other and of the doors', () => {
    for (const [w, h] of [[4.1, 10.5], [4.45, 9.5], [4.59, 8.5], [5.5, 8], [4.9, 8.5]])
      for (const [entry, open] of [['N', ['S']], ['S', ['N', 'E']], ['S', ['N', 'W']], ['N', ['S', 'W']]] as ['N' | 'S', Job['open']][]) {
        const [f] = flat(w, 0, entry, open, h).plan.floors;
        const room = f.rooms.find((r) => r.type === 'living')!;
        const mine = f.furniture.filter((x) => x.roomId === room.id);
        const bed = mine.find((x) => x.kind.startsWith('bed_'));
        expect(bed, `${w} ${entry} ${open}`).toBeDefined();
        // The front door opens into the foyer, not the kitchen.
        expect(f.rooms.find((r) => r.id === f.doors.find((d) => d.main)?.into)?.label, `${w} ${entry} ${open}`).toBe('Foyer');
        for (const kind of ['sofa2', 'wardrobe']) expect(mine.some((x) => x.kind === kind), `${kind} ${w} ${entry} ${open}`).toBe(true);
        // The bed is in the half by the window.
        const mid = bed!.y + bed!.h / 2 - room.y;
        expect(entry === 'S' ? mid < room.h / 2 + 0.5 : mid > room.h / 2 - 0.5).toBe(true);
        for (const q of mine) if (q !== bed && q.kind !== 'decor') expect(Math.min(bed!.x + bed!.w, q.x + q.w) - Math.max(bed!.x, q.x) > 0.02 && Math.min(bed!.y + bed!.h, q.y + q.h) - Math.max(bed!.y, q.y) > 0.02, q.kind).toBe(false);
      }
  });

  it('does not mark a studio down for having no passage', () => {
    expect(flat(4.59, 0, 'N', ['S'], 8.5).plan.scores.placement).toBe(100);
  });
});

describe('studios, 1BHK and 2BHK flats', () => {
  // Bedrooms, width and depth in metres, at the sizes towers usually give them.
  const cases = [[0, 4.59, 8.5], [0, 5.5, 8], [1, 5.8, 10.5], [1, 6.56, 8.5], [1, 7.2, 7.7], [1, 7.9, 8.5], [2, 8.1, 10.5], [2, 9.15, 9.14], [2, 11.15, 10.5], [2, 10.1, 11.9]] as const;
  it.each(cases)('%iBHK of %f x %f m: private, connected and without waste', (bhk, w, h) => {
    for (const [entry, open] of [['N', ['S']], ['S', ['N']], ['S', ['N', 'E']], ['N', ['S', 'W']]] as ['N' | 'S', Job['open']][]) {
      const { plan } = flat(w, bhk, entry, open, h);
      const [f] = plan.floors;
      const { w: W, h: H } = plan.building;
      expect(plan.issues.filter((i) => i.severity !== 'info' && !(i.code === 'no-window' && i.rooms?.[0] === 'kitchen-1'))).toEqual([]);
      expect(f.rooms.filter((r) => r.type.endsWith('bedroom'))).toHaveLength(bhk);
      expect(f.rooms.filter((r) => r.type === 'bathroom')).toHaveLength(bhk ? 2 : 1);
      expect(Math.abs(f.rooms.reduce((s, r) => s + r.w * r.h, 0) - W * H)).toBeLessThan(W * H * 0.005);
      // A store or utility room is there to tidy up what is over, not to swallow a room's worth of floor.
      for (const r of f.rooms) if (r.type === 'store' || r.type === 'utility') expect(r.w * r.h).toBeLessThanOrEqual(75);
      expect(plan.scores.placement).toBe(100);
      expect(plan.scores.overall).toBeGreaterThanOrEqual(92);
    }
  });
});
