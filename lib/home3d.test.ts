import { describe, expect, it } from 'vitest';
import { homeScene, roofScene, STOREY, storeyShell } from '../app/components/iso/home';
import { parseHeuristic } from './agents/heuristic';
import type { Layout } from './schema';
import { requirementsToConstraints } from './solver/constraints';
import { solve } from './solver/layout';
import { isTerrace, roofLevel } from './solver/roof';

const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, base)), 1, 60)[0];

describe('a house in 3D', () => {
  const l = plan('30x40 west-facing 3BHK, G+2, 1 car parking, small lawn, balconies');

  it('stands an upper floor and its balconies on the storeys below, with the garden on the ground', () => {
    const flat = homeScene(l, 1);
    const up = homeScene(l, 1, { lift: STOREY });
    expect(l.floors[1].balconies?.length).toBeGreaterThan(0);
    expect(up.blocks.map((b) => [b.key, b.z0, b.z1])).toEqual(flat.blocks.map((b) => [b.key, b.z0 + STOREY, b.z1 + STOREY]));
    expect(up.slabs).toHaveLength(1 + l.floors[1].balconies!.length);
    expect(Math.max(...up.slabs.map((b) => b.z1))).toBe(STOREY);
    expect(flat.slabs).toHaveLength(0);
    expect(flat.cars).toHaveLength(0);
    expect(up.cars.length).toBeGreaterThan(0);
    expect(Math.max(...up.cars.map((b) => b.z1), ...up.greens.map((g) => g.h))).toBeLessThan(STOREY);
    const where = (s: typeof up) => s.cars.map((b) => [b.r, b.z0, b.z1]);
    expect(where(up)).toEqual(where(homeScene(l, 0)));
  });

  it('closes each storey below: walls all round, up to the next slab, with its windows, doors and balconies', () => {
    for (const k of [0, 1]) {
      const { walls, balconies, slabs } = storeyShell(l, k);
      expect(new Set(walls.map((b) => b.key)).size).toBe(walls.length);
      expect(Math.min(...walls.map((b) => b.z0))).toBe(k * STOREY);
      // The whole outline is filled from floor to slab, with nothing twice.
      const face = walls.reduce((n, b) => n + (b.key[2] === 'h' ? b.r.w : b.r.h) * (b.z1 - b.z0), 0);
      const { w, h } = l.building;
      expect(face).toBeCloseTo(2 * (w + h) * (STOREY - 0.7), 0);
      expect(walls.length).toBeGreaterThan(4); // openings split some of them
      expect(balconies.length > 0).toBe(!!l.floors[k].balconies?.length);
      expect(slabs.length).toBe(k ? 1 + (l.floors[1].balconies?.length ?? 0) : 0);
    }
  });

  it('can leave the furniture out', () => {
    const empty = homeScene(l, 0, { furniture: false });
    expect(empty.blocks.length).toBeLessThan(homeScene(l, 0).blocks.length);
    expect(empty.cars).toHaveLength(homeScene(l, 0).cars.length);
  });

  it('draws the stair with steps: up to the landing and on, or down where it ends', () => {
    const stair = l.floors[0].rooms.find((r) => r.type === 'staircase')!;
    const steps = homeScene(l, 0).blocks.filter((b) => b.key.startsWith('hst'));
    expect(steps.length).toBeGreaterThan(6);
    for (const b of steps) {
      expect(Math.min(b.r.x - stair.x, b.r.y - stair.y, stair.x + stair.w - b.r.x - b.r.w, stair.y + stair.h - b.r.y - b.r.h)).toBeGreaterThanOrEqual(0);
      expect(b.z1).toBeGreaterThan(b.z0);
    }
    const tops = steps.map((b) => b.z1);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(tops[tops.length - 1]).toBeLessThan(4.5); // under the cut, like the walls
    const last = homeScene(l, 2);
    expect(last.blocks.some((b) => b.key.startsWith('hst'))).toBe(false);
    expect(last.floors.some((f) => f.key.startsWith('hst'))).toBe(true);
    expect(homeScene(l, 2, { stairs: 'up' }).blocks.some((b) => b.key.startsWith('hst'))).toBe(true);
  });

  it('puts a terrace on the roof: a parapet all round and a cabin over the stair', () => {
    const B = l.building;
    const { rim, cabin, door, top } = roofScene(l);
    expect(roofLevel(l)).toBe(3);
    expect([...rim, ...cabin].every((b) => b.z0 === 3 * STOREY)).toBe(true);
    expect(cabin).toHaveLength(1);
    expect(door).toBeDefined();
    expect(top.length).toBe(2);
    // Parapet and cabin walls together go round the whole roof.
    const c = cabin[0].r;
    const on = (a: number, b: number) => Math.abs(a - b) < 0.3;
    const covered = rim.reduce((n, b) => n + Math.max(b.r.w, b.r.h), 0) + (on(c.y, B.y) ? c.w : 0) + (on(c.y + c.h, B.y + B.h) ? c.w : 0) + (on(c.x, B.x) ? c.h : 0) + (on(c.x + c.w, B.x + B.w) ? c.h : 0);
    expect(Math.abs(covered - 2 * (B.w + B.h))).toBeLessThan(0.1);
  });

  it('has no cabin on a single-storey house, and takes a floor planned as a terrace for the roof', () => {
    const low = plan('30x40 east-facing 2BHK, 1 car parking');
    expect(roofLevel(low)).toBe(1);
    expect(roofScene(low).cabin).toHaveLength(0);
    const open = { ...l, floors: l.floors.map((f, k) => (k < 2 ? f : { ...f, rooms: [f.rooms.find((r) => r.type === 'staircase')!, { ...f.rooms[0], id: 'terrace-2-0' }] })) };
    expect(isTerrace(open, 2)).toBe(true);
    expect(roofLevel(open)).toBe(2);
    expect(roofScene(open).cabin[0].z0).toBe(2 * STOREY);
  });
});
