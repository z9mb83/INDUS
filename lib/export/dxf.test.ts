import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { plotSize } from '../solver/geometry';
import { layoutToDxf } from './dxf';

const [layout] = solve(requirementsToConstraints(parseHeuristic('40x60 north facing 3BHK with pooja room and study, 1 car parking', { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })));

interface Entity {
  type: string;
  g: Map<number, string[]>;
}

/** Minimal DXF reader: group code / value pairs -> entities of the ENTITIES section. */
function entities(dxf: string): Entity[] {
  const lines = dxf.split(/\r?\n/);
  const out: Entity[] = [];
  let inEntities = false;
  let cur: Entity | null = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]);
    const v = lines[i + 1];
    if (code === 2 && v === 'ENTITIES') inEntities = true;
    if (!inEntities) continue;
    if (code === 0) {
      if (cur) out.push(cur);
      if (v === 'ENDSEC') break;
      cur = { type: v, g: new Map() };
    } else cur?.g.set(code, [...(cur.g.get(code) ?? []), v]);
  }
  return out;
}
const num = (e: Entity, c: number) => Number(e.g.get(c)![0]);

describe('DXF export', () => {
  const dxf = layoutToDxf(layout, 0, 'in', new Date('2026-01-01'));
  const ents = entities(dxf);

  it('is a well-formed R12 file', () => {
    const lines = dxf.trimEnd().split(/\r\n/);
    expect(lines.length % 2).toBe(0);
    for (let i = 0; i < lines.length; i += 2) expect(Number.isInteger(Number(lines[i]))).toBe(true);
    expect(dxf).toContain('AC1009');
    expect(lines.at(-1)).toBe('EOF');
    expect(dxf).not.toMatch(/NaN|Infinity|undefined/);
    for (const layer of ['A-WALL', 'A-DOOR', 'A-GLAZ', 'A-FURN', 'A-ANNO-DIMS']) expect(ents.some((e) => e.g.get(8)?.[0] === layer)).toBe(true);
  });

  it('draws the plot at its exact size in inches', () => {
    const { W, D } = plotSize(layout.plot);
    const plot = ents.findIndex((e) => e.type === 'POLYLINE' && e.g.get(8)?.[0] === 'A-PLOT');
    const verts = ents.slice(plot + 1, plot + 5).map((v) => [num(v, 10), num(v, 20)]);
    const xs = verts.map((v) => v[0]);
    const ys = verts.map((v) => v[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(W * 12, 3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(D * 12, 3);
    expect(dxf).toContain(`PLOT 40'-0"`);
    expect(dxf).toContain(`PLOT 60'-0"`);
  });

  it('leaves every doorway open in the wall lines and draws one swing arc per leaf', () => {
    const f = layout.floors[0];
    const walls = ents.filter((e) => e.type === 'LINE' && e.g.get(8)?.[0] === 'A-WALL');
    const D = plotSize(layout.plot).D;
    for (const d of f.doors) {
      // The door's centre point on the wall must not lie on any wall line.
      const px = d.x * 12;
      const py = (D - d.y) * 12;
      const hit = walls.some((l) => {
        const [x1, y1, x2, y2] = [num(l, 10), num(l, 20), num(l, 11), num(l, 21)];
        const len = Math.hypot(x2 - x1, y2 - y1);
        const cross = Math.abs((x2 - x1) * (y1 - py) - (x1 - px) * (y2 - y1)) / len;
        const t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / (len * len);
        return cross < d.width * 12 * 0.2 && t > 0.001 && t < 0.999 && len > 2;
      });
      expect(hit, `wall line crosses ${d.kind} door at ${d.x},${d.y}`).toBe(false);
    }
    const leaves = f.doors.reduce((n, d) => n + (d.kind === 'double' ? 2 : d.kind === 'single' ? 1 : 0), 0);
    expect(ents.filter((e) => e.type === 'ARC')).toHaveLength(leaves);
    for (const a of ents.filter((e) => e.type === 'ARC')) {
      const sweep = (((num(a, 51) - num(a, 50)) % 360) + 360) % 360;
      expect(sweep).toBeCloseTo(90, 0);
    }
  });

  it('labels every room with its clear size, in mm for the metric file', () => {
    const metric = layoutToDxf(layout, 0, 'mm');
    for (const r of layout.floors[0].rooms) expect(dxf).toContain(r.label.replace(/^Bath \((.*)\)$/, 'Bath').toUpperCase());
    expect(metric).toContain('PLOT 12192 mm');
    expect(metric).toMatch(/\n2\r?\n/);
  });
});
