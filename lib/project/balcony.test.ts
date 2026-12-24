import { describe, expect, it } from 'vitest';
import type { Rect } from '../schema';
import { plateToDxf, projectCsv, siteToDxf } from '../export/project-dxf';
import { layoutToDxf } from '../export/dxf';
import { interior } from '../solver/furniture';
import { applyAdjust, describeAdjust, heuristicAdjust, keepAsked } from './adjust';
import { balconySqft } from './balcony';
import { solveProject } from './massing';
import { DEFAULT_AMENITIES, DEFAULT_BALCONY, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA } from './regs';
import { M_PER_FT, type Box, type ProjectInput, type UnitPlan } from './types';
import { flatRooms, planNextUnit, planUnit, planUnits, siteBalconies, suiteRooms, type Job } from './units';

const base = (over: Partial<ProjectInput> = {}): ProjectInput => ({
  land: { width: 150, depth: 135, roads: [{ side: 'N', width: 18 }] },
  flats: DEFAULT_FLATS,
  amenities: DEFAULT_AMENITIES,
  parking: 'stilt+basement',
  rules: GENERIC_INDIA,
  money: DEFAULT_MONEY,
  balcony: DEFAULT_BALCONY,
  ...over,
});
const hits = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.02;

describe('balconies on a flat', () => {
  const sizes: [number, number, number, number][] = [
    [0, 4.45, 9.5, 1],
    [1, 7.2, 7.7, 1],
    [2, 9.3, 10.5, 1],
    [3, 12.74, 10.5, 2],
    [4, 22.3, 10.5, 2],
    [9, 17, 10.5, 2], // duplex suite
  ];
  it.each(sizes)('%i bedrooms, %f x %f m', (n, w, h, count) => {
    for (const [entry, side] of [['S', 'N'], ['N', 'S']] as const) {
      const suite = n === 9;
      const job: Job = { key: '', label: 'f', carpet: 0, box: { x: 0, y: 0, w, h }, entry, levels: suite ? 2 : 1, open: [side], rooms: suite ? suiteRooms(4) : flatRooms(n), balcony: { depth: 5, bhk: suite ? 4 : n } };
      const { plan } = planUnit(job);
      const all = plan.floors.flatMap((f) => (f.balconies ?? []).map((b) => ({ f, b })));
      expect(all.length).toBe(count);
      // What is drawn is what the area statement counts.
      expect(Math.abs(all.reduce((s, { b }) => s + b.w * b.h, 0) - balconySqft(suite ? 4 : n, base()))).toBeLessThan(2);
      for (const { f, b } of all) {
        const room = f.rooms.find((r) => r.id === b.roomId)!;
        expect(['living', 'master_bedroom']).toContain(room.type);
        // Outside the flat, on the side away from the corridor, in front of its own room.
        expect(side === 'N' ? b.y + b.h : b.y).toBeCloseTo(side === 'N' ? plan.building.y : plan.building.y + plan.building.h, 1);
        expect(b.x).toBeGreaterThanOrEqual(room.x - 0.02);
        expect(b.x + b.w).toBeLessThanOrEqual(room.x + room.w + 0.02);
        const door = f.doors.find((d) => d.kind === 'sliding' && d.into === room.id)!;
        expect(door.width).toBeGreaterThanOrEqual(3);
        expect(door.x - door.width / 2).toBeGreaterThanOrEqual(b.x - 0.02);
        expect(door.x + door.width / 2).toBeLessThanOrEqual(b.x + b.w + 0.02);
        // Nothing stands in the way of the door, and no window shares its place.
        const inner = interior(room, plan.building);
        const way = { x: door.x - door.width / 2, y: side === 'N' ? inner.y : inner.y + inner.h - 2.4, w: door.width, h: 2.4 };
        for (const it of f.furniture.filter((x) => x.roomId === room.id && x.kind !== 'decor')) expect(hits(it, way), `${n} ${it.kind}`).toBe(false);
        for (const win of f.windows.filter((x) => x.roomId === room.id && x.orientation === 'h')) expect(Math.abs(win.x - door.x)).toBeGreaterThanOrEqual((win.width + door.width) / 2);
        const kinds = f.furniture.filter((x) => x.roomId === room.id).map((x) => x.kind);
        expect(kinds.some((k) => (room.type === 'living' ? k.startsWith('sofa') : k.startsWith('bed_')))).toBe(true);
      }
    }
  });
});

describe('balconies in a project', () => {
  const input = base({ suites: { perTower: 2, carpet: 4000, bhk: 4, premiumPct: 20 } });
  const layouts = solveProject(input);
  /** The tower with its balconies on both long sides. */
  const reach = (t: (typeof layouts)[0]['towers'][0], d: number): Box => (t.rotated ? { x: t.box.x - d, y: t.box.y, w: t.box.w + 2 * d, h: t.box.h } : { x: t.box.x, y: t.box.y - d, w: t.box.w, h: t.box.h + 2 * d });

  it('keeps them off the fire road, the park and the gaps between towers', () => {
    const d = 5 * M_PER_FT;
    for (const l of layouts) {
      const boxes = l.towers.map((t) => reach(t, d));
      for (const b of boxes) for (const o of [...l.fireRoad, ...l.park]) expect(hits(b, o)).toBe(false);
      const gap = Math.max(GENERIC_INDIA.minTowerGap, l.setback);
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
          const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
          expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(gap - 0.05);
        }),
      );
    }
  });

  it('lets them hang over the setback only when the city allows it, with the fire road still clear', () => {
    const d = 5 * M_PER_FT;
    const off = (l: (typeof layouts)[0]) => Math.min(...l.towers.map((t) => reach(t, d)).flatMap((b) => [b.x, b.y, l.land.W - b.x - b.w, l.land.D - b.y - b.h]));
    let used = 0;
    for (const side of ['N', 'E', 'S', 'W'] as const)
      for (const [width, depth] of [[100, 101], [45, 140], [150, 135]]) {
        const land = { width, depth, roads: [{ side, width: 18 }] };
        for (const l of solveProject(base({ land }))) expect(off(l)).toBeGreaterThanOrEqual(l.setback - 0.05);
        for (const l of solveProject(base({ land, rules: { ...GENERIC_INDIA, balconyOver: 1.2 } }))) {
          // Towers stay inside the setback line; balconies pass it by 1.2 m at most.
          for (const t of l.towers) expect(Math.min(t.box.x, t.box.y, l.land.W - t.box.x - t.box.w, l.land.D - t.box.y - t.box.h)).toBeGreaterThanOrEqual(l.setback - 0.05);
          expect(off(l)).toBeGreaterThanOrEqual(l.setback - 1.25);
          if (off(l) < l.setback - 0.1) used++;
          for (const o of l.fireRoad) {
            for (const t of l.towers) expect(hits(reach(t, d), o)).toBe(false);
            expect(Math.min(o.x, o.y, l.land.W - o.x - o.w, l.land.D - o.y - o.h)).toBeGreaterThanOrEqual(-0.01);
            expect(Math.min(o.w, o.h)).toBeCloseTo(GENERIC_INDIA.fireRoad, 1);
          }
          const boxes = l.towers.map((t) => reach(t, d));
          boxes.forEach((a, i) =>
            boxes.slice(i + 1).forEach((b) => expect(Math.hypot(Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)), Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h)))).toBeGreaterThanOrEqual(l.setback - 0.05)),
          );
        }
      }
    expect(used).toBeGreaterThan(0);
  });

  it('wins back flats on a narrow site when allowed over the setback', () => {
    const at = (balconyOver: number) => solveProject(base({ land: { width: 45, depth: 140, roads: [{ side: 'N', width: 12 }] }, rules: { ...GENERIC_INDIA, balconyOver } }))[0];
    expect(at(2).areas.totalFlats).toBeGreaterThan(at(0).areas.totalFlats);
    expect(at(2).checks.find((c) => c.label === 'Balconies')!.detail).toContain('over the setback');
    expect(at(0).checks.find((c) => c.label === 'Balconies')!.detail).not.toContain('setback');
  });

  it('does not cost a compact site its flats', () => {
    // The tower stands between the entry road and the park here: the balconies use part of the strip beside the park.
    const at = (over: Partial<ProjectInput>) => solveProject(base({ land: { width: 100, depth: 101, roads: [{ side: 'N', width: 12 }] }, ...over }))[0];
    const l = at({});
    expect(l.areas.totalFlats).toBe(at({ balcony: undefined }).areas.totalFlats);
    for (const t of l.towers) for (const o of [...l.park, ...l.fireRoad]) expect(hits(reach(t, 5 * M_PER_FT + 0.9), { ...o })).toBe(false);
  });

  it('counts them apart from carpet and FSI, with their own cost', () => {
    const a = layouts[0].areas;
    expect(a.balconySqft).toBe(a.flats.reduce((s, f) => s + f.built * f.balcony!, 0));
    expect(a.saleableSqft).toBeCloseTo(a.carpetSqft * GENERIC_INDIA.superFactor, 3);
    expect(layouts[0].money.breakdown.find((b) => b.label === 'Balconies')!.amount).toBeCloseTo(a.balconySqft! * DEFAULT_MONEY.buildRate, 3);
    expect(layouts[0].checks.find((c) => c.label === 'Balconies')!.ok).toBe(true);
    const plain = solveProject({ ...input, balcony: undefined })[0];
    expect(plain.areas.balconySqft).toBeUndefined();
    expect(plain.checks.some((c) => c.label === 'Balconies')).toBe(false);
  });

  it('puts them in the downloads', () => {
    const l = layouts[0];
    const units = planUnits(l, input);
    const map = new Map(units.map((u) => [u.key, u]));
    expect(projectCsv({ ...l, units })).toContain('Balcony (Master)');
    expect(plateToDxf(l.towers[0], 'typical', map).split('P-BALCONY').length).toBeGreaterThan(8);
    expect(plateToDxf(l.towers[0], 'lower', map).split('P-BALCONY').length).toBeGreaterThan(8);
    expect(layoutToDxf(units[0].plan, 0, 'mm')).toContain('BALCONY');
  });

  it('stands them against their towers on the site, whichever way the tower is turned', () => {
    const turned = new Set<boolean>();
    for (const side of ['N', 'E'] as const) {
      const asked = base({ land: { width: 150, depth: 135, roads: [{ side, width: 18 }] }, suites: { perTower: 2, bhk: 4, carpet: 2200, premiumPct: 15 } });
      const l = solveProject(asked)[0];
      const cache = new Map<string, UnitPlan>();
      while (planNextUnit(l, asked, cache));
      expect([...cache.keys()].sort()).toEqual(planUnits(l, asked, cache).map((u) => u.key).sort());
      const d = 5 * M_PER_FT;
      for (const t of l.towers) {
        turned.add(t.rotated);
        for (const level of ['typical', 'lower', 'upper'] as const) {
          const all = siteBalconies(t, level, cache);
          expect(all.length).toBeGreaterThan(0);
          // Every ordinary flat keeps its balcony on both suite floors, not only on the floors below.
          expect(all.length).toBeGreaterThanOrEqual((level === 'typical' ? t.plate : t.suites![level]).flats.filter((f) => f.typeId !== 'suite').length);
          for (const b of all) {
            // Off the long walls only, touching the tower, within the depth kept free and clear of everything else.
            expect(t.rotated ? b.w : b.h).toBeCloseTo(d, 2);
            expect(hits(b, t.box)).toBe(false);
            expect(hits({ x: b.x - 0.1, y: b.y - 0.1, w: b.w + 0.2, h: b.h + 0.2 }, t.box)).toBe(true);
            const r = reach(t, d);
            expect(Math.min(b.x - r.x, b.y - r.y, r.x + r.w - b.x - b.w, r.y + r.h - b.y - b.h)).toBeGreaterThanOrEqual(-0.02);
            for (const o of [...l.fireRoad, ...l.park]) expect(hits(b, o)).toBe(false);
          }
          all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(hits(a, b)).toBe(false)));
        }
      }
      expect(siteToDxf(l, cache).split('P-BALCONY').length).toBeGreaterThan(siteToDxf(l).split('P-BALCONY').length + 8);
    }
    expect(turned.size).toBe(2);
  });

  it('still plans a site too tight for them, and says so', () => {
    const tight = base({ land: { width: 64, depth: 63, roads: [{ side: 'N', width: 12 }] } });
    const [l] = solveProject(tight);
    // Left out means left out of the flat plans too.
    expect(planUnits(l, tight).some((u) => u.plan.floors.some((f) => f.balconies?.length))).toBe(false);
    const c = l.checks.find((x) => x.label === 'Balconies')!;
    expect(c.ok).toBe(false);
    expect(c.detail).toContain('left out');
    expect(l.areas.balconySqft).toBeUndefined();
  });
});

describe('asking for balconies', () => {
  const read = (t: string, from = base()) => applyAdjust(from, heuristicAdjust(t)).balcony?.depth;
  it('adds, removes and resizes them', () => {
    expect(read('add balconies', base({ balcony: undefined }))).toBe(5);
    expect(read('Add a balcony to every flat', base({ balcony: undefined }))).toBe(5);
    expect(read('No balconies')).toBeUndefined();
    expect(read('remove all the balconies')).toBeUndefined();
    expect(read('6 ft balconies')).toBe(6);
    expect(read('make the balconies 4 feet deep')).toBe(4);
    expect(read('balconies 1.5 m deep')).toBe(5);
    expect(read('bigger balconies')).toBe(6);
    expect(read('smaller balconies')).toBe(4);
    expect(read('one more tower')).toBe(5);
  });
  it('reads the setback rule apart from the depth', () => {
    const both = (t: string, from = base()) => {
      const n = applyAdjust(from, heuristicAdjust(t));
      return [n.balcony?.depth, n.rules.balconyOver];
    };
    const none = base({ balcony: undefined });
    expect(both('let balconies hang over the setback')).toEqual([5, 2]);
    expect(both('Balconies over the setback', none)).toEqual([5, 2]);
    expect(both('balconies can go 1.2 m into the setback')).toEqual([5, 1.2]);
    expect(both('add 6 ft balconies over the setback by 1 m', none)).toEqual([6, 1]);
    expect(both('balconies over the setback by up to 4 ft')).toEqual([5, 1.22]);
    expect(both('no pool, balconies over the setback')).toEqual([5, 2]);
    const on = base({ rules: { ...GENERIC_INDIA, balconyOver: 1.5 } });
    expect(both('keep the balconies out of the setback', on)).toEqual([5, 0]);
    expect(both('no balconies over the setback', on)).toEqual([5, 0]);
    expect(both('keep the balconies inside the setback', none)).toEqual([undefined, 0]);
    expect(both('6 ft balconies', on)).toEqual([6, 1.5]);
    expect(describeAdjust(heuristicAdjust('let balconies hang over the setback'))).toEqual(['balconies allowed over the setback']);
  });
  it('reads nothing else into them, and drops a model’s guess', () => {
    expect(Object.keys(heuristicAdjust('add balconies'))).toEqual(['balcony']);
    expect(describeAdjust(heuristicAdjust('6 ft balconies'))).toEqual(['balconies 6 ft deep']);
    expect(keepAsked({ balcony: { depth: 7 } }, 'one more tower')).toEqual({});
  });
});
