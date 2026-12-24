import { describe, expect, it } from 'vitest';
import { homeScene, STOREY, storeyShell } from '../app/components/iso/home';
import { parseHeuristic } from './agents/heuristic';
import type { Layout } from './schema';
import { requirementsToConstraints } from './solver/constraints';
import { solve } from './solver/layout';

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
      const { blocks, slabs } = storeyShell(l, k);
      expect(new Set(blocks.map((b) => b.key)).size).toBe(blocks.length);
      const walls = blocks.filter((b) => !b.key.startsWith(`s${k}b`));
      expect(Math.min(...walls.map((b) => b.z0))).toBe(k * STOREY);
      // Every foot of the outline is filled from floor to slab.
      const columns = new Map<string, number>();
      for (const b of walls) columns.set(b.key.replace(/:\d+$/, ''), (columns.get(b.key.replace(/:\d+$/, '')) ?? 0) + b.z1 - b.z0);
      for (const h of columns.values()) expect(h).toBeCloseTo(STOREY - 0.7);
      expect(columns.size).toBe(2 * Math.ceil(l.building.w - 0.05) + 2 * Math.ceil(l.building.h - 0.05));
      expect(walls.length).toBeGreaterThan(columns.size); // openings split some of them
      expect(slabs.length).toBe(k ? 1 + (l.floors[1].balconies?.length ?? 0) : 0);
    }
  });

  it('can leave the furniture out', () => {
    const empty = homeScene(l, 0, { furniture: false });
    expect(empty.blocks.length).toBeLessThan(homeScene(l, 0).blocks.length);
    expect(empty.cars).toHaveLength(homeScene(l, 0).cars.length);
  });
});
