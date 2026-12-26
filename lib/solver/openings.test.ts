import { describe, expect, it } from 'vitest';
import { storeyShell } from '../../app/components/iso/home';
import { parseHeuristic } from '../agents/heuristic';
import { layoutToDxf } from '../export/dxf';
import type { Layout } from '../schema';
import { requirementsToConstraints } from './constraints';
import { solve } from './layout';
import { LINTEL, markSpot, openingsCsv, openingsOf } from './openings';

const plan = (t: string): Layout => solve(requirementsToConstraints(parseHeuristic(t, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })), 1, 50)[0];

describe('the door and window list', () => {
  const l = plan('30x40 west-facing 3BHK, G+2, 1 car parking, balconies');
  const o = openingsOf(l);

  it('counts every door and window once, and the one to the terrace', () => {
    const planned = l.floors.reduce((n, f) => n + f.doors.length + f.windows.length, 0);
    expect(o.levels).toEqual(['Ground', 'Floor 1', 'Floor 2', 'Roof']);
    expect(o.types.reduce((n, t) => n + t.total, 0)).toBe(planned + 1);
    l.floors.forEach((f, i) => {
      expect(o.marks[i].doors).toHaveLength(f.doors.length);
      expect(o.marks[i].windows).toHaveLength(f.windows.length);
    });
    expect(o.marks[3].doors).toHaveLength(1);
    expect(new Set(o.types.map((t) => t.mark)).size).toBe(o.types.length);
  });

  it('gives the same mark to the same type and size only', () => {
    const by = new Map(o.types.map((t) => [t.mark, t]));
    l.floors.forEach((f, i) => {
      f.doors.forEach((d, k) => {
        const t = by.get(o.marks[i].doors[k])!;
        expect(Math.abs(t.width - d.width)).toBeLessThan(1 / 24 + 1e-6);
        expect(t.mark.replace(/\d+/, '')).toBe(d.kind === 'sliding' ? 'SD' : d.kind === 'opening' ? 'O' : 'D');
      });
      f.windows.forEach((w, k) => {
        const t = by.get(o.marks[i].windows[k])!;
        expect(Math.abs(t.width - w.width)).toBeLessThan(1 / 24 + 1e-6);
        expect(t.type).toBe(w.kind === 'window' ? 'Window' : 'Ventilator');
        expect(t.sill! + t.height).toBe(LINTEL);
      });
    });
    expect(o.types[0].type).toMatch(/^Main door/);
    expect(o.types[0]).toMatchObject({ mark: 'D1', total: 1 });
  });

  it('writes the marks in the CAD file, on their own layer, and not on a flat', () => {
    l.floors.forEach((f, i) => {
      const dxf = layoutToDxf(l, i);
      const n = f.doors.length + f.windows.length;
      expect(dxf.match(/\r\nTEXT\r\n8\r\nA-ANNO-MARK\r\n/g)).toHaveLength(n);
    });
    expect(layoutToDxf(l, 3).match(/\r\nTEXT\r\n8\r\nA-ANNO-MARK\r\n/g)).toHaveLength(1);
    expect(layoutToDxf(l, 0, 'mm', new Date(), 'CORRIDOR')).not.toMatch(/\r\nTEXT\r\n8\r\nA-ANNO-MARK/);
  });

  it('puts window marks outside the house and door marks clear of the wall', () => {
    const { x, y, w, h } = l.building;
    for (const f of l.floors) {
      for (const win of f.windows) {
        const [a, b] = markSpot(win);
        expect(a < x || a > x + w || b < y || b > y + h).toBe(true);
      }
      for (const d of f.doors.filter((q) => q.kind !== 'opening')) {
        const [a, b] = markSpot(d);
        expect(Math.hypot(a - d.x, b - d.y)).toBeGreaterThan(1);
      }
    }
  });

  it('is a spreadsheet too', () => {
    const rows = openingsCsv(o).split('\r\n');
    expect(rows[0]).toContain('Mark,Type,');
    expect(rows[0]).toContain('Ground,Floor 1,Floor 2,Roof,Total,Rooms');
    expect(rows[1]).toContain('D1,"Main door');
    expect(rows).toHaveLength(o.types.length + 4);
  });

  it('is what the 3D view shows: small high windows in the bathrooms', () => {
    const k = l.floors.findIndex((f) => f.windows.some((w) => w.kind === 'ventilator'));
    expect(k).toBeGreaterThanOrEqual(0);
    expect(storeyShell(l, k).walls.some((b) => Math.abs(b.z0 - (k * 10 + 5)) < 1.6 && b.z1 - b.z0 === 2)).toBe(true);
  });
});
