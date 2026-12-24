import { describe, expect, it } from 'vitest';
import { roofScene } from '../../app/components/iso/home';
import { parseHeuristic } from '../agents/heuristic';
import { layoutToDxf } from '../export/dxf';
import type { Layout, Rect } from '../schema';
import { requirementsToConstraints } from './constraints';
import { solve } from './layout';
import { isRoof, roofOf } from './roof';

const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
const plans = (t: string): Layout[] => solve(requirementsToConstraints(parseHeuristic(t, base)), 3, 60);
const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;

describe('the roof', () => {
  const homes = ['30x40 west-facing 3BHK, G+2, 1 car parking, balconies', '40x60 north-facing 4BHK, G+1', '15x35 east-facing 2BHK, G+1', '20x50 south-facing 3BHK, G+1, 1 car parking'].flatMap(plans);

  it('has a stair room over the stair, with a door onto the terrace where the last flight ends', () => {
    expect(homes.length).toBeGreaterThan(8);
    for (const l of homes) {
      const { inner, area, stair, level } = roofOf(l);
      expect(stair).toBeDefined();
      const { outer, inside: room, tank, door } = stair!;
      expect(inside(outer, l.building)).toBe(true);
      expect(inside(tank, room)).toBe(true);
      expect(area).toBeGreaterThan(0);
      expect(area).toBeLessThan(inner.w * inner.h);
      expect(l.floors[level - 1].rooms.some((r) => r.id === stair!.id)).toBe(true);
      expect(door, `${l.plot.width}x${l.plot.depth} ${l.name}`).toBeDefined();
      const d = door!;
      const flat = d.orientation === 'h';
      // The opening lies within one wall of the room, and the open leaf stays on the terrace.
      const [mid, lo, hi] = flat ? [d.x, room.x, room.x + room.w] : [d.y, room.y, room.y + room.h];
      expect(mid - d.width / 2).toBeGreaterThanOrEqual(lo);
      expect(mid + d.width / 2).toBeLessThanOrEqual(hi);
      const tip = (flat ? d.y : d.x) + d.swing * (0.75 + d.width);
      const [a, b] = flat ? [inner.y, inner.y + inner.h] : [inner.x, inner.x + inner.w];
      expect(tip).toBeGreaterThanOrEqual(a - 0.01);
      expect(tip).toBeLessThanOrEqual(b + 0.01);
      // Beside the last steps, not at the half landing.
      const lying = room.w >= room.h;
      expect(lying ? d.x - room.x : d.y - room.y).toBeLessThan(2);
    }
  });

  it('is the same in 3D', () => {
    const l = homes[0];
    const s = roofScene(l);
    expect(s.cabin[0].r).toEqual(roofOf(l).stair!.outer);
    expect(s.top[1].r).toEqual(roofOf(l).stair!.tank);
    expect(s.door).toBeDefined();
  });

  it('is in the CAD file as the drawing after the last floor', () => {
    const l = homes[0];
    const n = l.floors.length;
    expect(isRoof(l, n - 1)).toBe(false);
    expect(isRoof(l, n)).toBe(true);
    const dxf = layoutToDxf(l, n);
    for (const t of ['ROOF PLAN', 'OPEN TERRACE', 'STAIR ROOM', 'WATER TANK', `PARAPET 3'-0" HIGH`, 'BALCONY BELOW']) expect(dxf).toContain(t);
    expect(dxf).not.toMatch(/NaN|Infinity|undefined|KITCHEN|LAWN/);
    expect(dxf.match(/\r\nARC\r\n/g)).toHaveLength(1);
    expect(dxf).toMatch(/\r\nDN\r\n/);
    expect(dxf).not.toMatch(/\r\nUP\r\n/);
    expect(layoutToDxf(l, n, 'mm')).toContain('PARAPET 914 mm HIGH');
    // The floors below go up to it.
    expect(layoutToDxf(l, n - 1)).toMatch(/\r\nUP\r\n/);
    expect(layoutToDxf(l, n - 1)).not.toContain('ROOF PLAN');
  });

  it('is only a terrace on a single-storey home, and a flat has none', () => {
    const [low] = plans('30x40 east-facing 2BHK, 1 car parking');
    expect(roofOf(low).stair).toBeUndefined();
    const dxf = layoutToDxf(low, 1);
    expect(dxf).toContain('OPEN TERRACE');
    expect(dxf).not.toContain('STAIR ROOM');
    const flat = layoutToDxf(low, 1, 'mm', new Date(), 'CORRIDOR');
    expect(flat).not.toContain('ROOF PLAN');
    expect(flat).toContain('CORRIDOR');
  });

  it('takes the place of a floor planned as an open terrace', () => {
    const l = homes[0];
    const open = { ...l, floors: l.floors.map((f, k) => (k < 2 ? f : { ...f, rooms: [f.rooms.find((r) => r.type === 'staircase')!, { ...f.rooms[0], id: 'terrace-2-0' }] })) };
    expect(isRoof(open, 2)).toBe(true);
    expect(roofOf(open).level).toBe(2);
    expect(layoutToDxf(open, 2)).toContain('ROOF PLAN');
  });
});
