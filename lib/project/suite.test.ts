import { describe, expect, it } from 'vitest';
import { NEEDS_DAYLIGHT } from '../solver/daylight';
import { sharedWall } from '../solver/geometry';
import { planUnit, suiteRooms, type Job } from './units';

const suite = (w: number, bhk: number, entry: 'N' | 'S', open: Job['open'], rooms = suiteRooms(bhk)) =>
  planUnit({ key: 't', label: 'Duplex suite', carpet: 0, box: { x: 0, y: 0, w, h: 10.5 }, entry, levels: 2, open, rooms });

describe('duplex suites', () => {
  // 11.15 m is a suite made of one 2BHK slot on each level, 26.55 m the widest the planner joins up.
  const cases = [3, 4, 5, 6].flatMap((bhk) => [11.15, 15.4, 22.3, 26.55].filter((w) => w > 12 || bhk <= 4).map((w) => [bhk, w] as const));
  it.each(cases)('%iBHK, %f m wide: light, baths and circulation all work', (bhk, w) => {
    for (const [entry, open] of [['N', ['S']], ['S', ['N', 'E']]] as ['N' | 'S', Job['open']][]) {
      const { plan } = suite(w, bhk, entry, open);
      const all = plan.floors.flatMap((f) => f.rooms);
      expect(all.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom')).toHaveLength(bhk);
      expect(plan.issues.filter((i) => i.severity !== 'info')).toEqual([]);
      for (const f of plan.floors) {
        for (const r of f.rooms) {
          if (NEEDS_DAYLIGHT.has(r.type) && r.label !== 'Home theatre') expect(f.windows.some((x) => x.roomId === r.id), r.label).toBe(true);
          const bath = f.rooms.find((b) => b.id === `bath-${r.id}`);
          if (r.type.endsWith('bedroom')) expect(sharedWall(r, bath!)?.length ?? 0).toBeGreaterThanOrEqual(3);
        }
        // The rooms fill the floor exactly: no gaps and no overlaps.
        const { w: W, h: H } = plan.building;
        expect(Math.abs(f.rooms.reduce((s, r) => s + r.w * r.h, 0) - W * H)).toBeLessThan(W * H * 0.005);
        for (const r of f.rooms) {
          expect(r.x).toBeGreaterThanOrEqual(-0.02);
          expect(r.x + r.w).toBeLessThanOrEqual(W + 0.02);
          for (const q of f.rooms) if (q.id > r.id) expect(Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x) > 0.05 && Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y) > 0.05, `${r.id} ${q.id}`).toBe(false);
        }
      }
      // One stair, in the same place on both levels.
      const [a, b] = plan.floors.map((f) => f.rooms.find((r) => r.type === 'staircase')!);
      expect(a.h).toBeGreaterThanOrEqual(9.9); // long enough for two comfortable flights
      expect([a.x, a.y, a.w, a.h]).toEqual([b.x, b.y, b.w, b.h]);
    }
  });

  it('scores space use by how much floor passages take, not by garden space', () => {
    const { plan } = suite(15.4, 4, 'N', ['S']);
    const all = plan.floors.flatMap((f) => f.rooms);
    const lost = all.filter((r) => r.type === 'hallway').reduce((s, r) => s + r.w * r.h, 0) / all.reduce((s, r) => s + r.w * r.h, 0);
    expect(plan.scores.spaceUse).toBe(Math.round(100 - Math.max(0, lost - 0.1) * 300));
    expect(plan.scores.overall).toBeGreaterThanOrEqual(88);
  });

  it('listens to size wishes', () => {
    const size = (s: 'small' | 'large') => {
      const { plan } = suite(22.3, 4, 'N', ['S'], suiteRooms(4).map((r) => (r.type === 'master_bedroom' ? { ...r, size: s } : r)));
      return plan.floors[1].rooms.find((r) => r.type === 'master_bedroom')!.w;
    };
    expect(size('large')).toBeGreaterThan(size('small'));
  });
});
