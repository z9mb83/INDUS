import { describe, expect, it } from 'vitest';
import { buildSequence } from './sequence';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { parseHeuristic } from '../agents/heuristic';

const req = parseHeuristic('40x60 north facing 3BHK with study, 1 car parking and a big lawn', { plot: { width: 40, depth: 60, roadSide: 'N', floors: 1 }, vastu: 'off' });
const [layout] = solve(requirementsToConstraints(req), 1, 40);

describe('build sequence', () => {
  it('places every room, opening, open space and piece exactly once, at the solver position', () => {
    const f = layout.floors[0];
    const seq = buildSequence(layout, 0);
    const placed = Object.values(seq.queues).flat();
    expect(placed.length).toBe(f.rooms.length + f.doors.length + f.windows.length + f.furniture.length + layout.open.length + layout.site.length);
    expect(seq.total).toBe(placed.length);
    expect(new Set(placed.map((p) => p.key)).size).toBe(placed.length);
    for (const p of placed) {
      const n = Number(p.key.slice(1));
      if (p.key.startsWith('r:')) expect(p.rect).toBe(f.rooms.find((r) => `r:${r.id}` === p.key));
      else if (p.key[0] === 'o') expect(p.rect).toBe(layout.open[n]);
      else if (p.key[0] === 'd') expect(p.at).toEqual({ x: f.doors[n].x, y: f.doors[n].y });
      else if (p.key[0] === 'w') expect(p.at).toEqual({ x: f.windows[n].x, y: f.windows[n].y });
      else expect(p.item).toBe(p.key[0] === 's' ? layout.site[n] : f.furniture[n]);
    }
  });

  it('has each agent build its rooms before their doors, windows and furniture', () => {
    for (const q of Object.values(buildSequence(layout, 0).queues)) {
      const lastRoom = q.map((p) => p.action === 'draw').lastIndexOf(true);
      const firstOther = q.findIndex((p) => p.action === 'drop');
      if (lastRoom >= 0 && firstOther >= 0) expect(lastRoom).toBeLessThan(firstOther);
    }
  });

  it('puts flower pots on the site', () => {
    expect(layout.site.some((s) => s.kind === 'planter')).toBe(true);
  });

  it('gives beds to the bedroom agent, the car to the site agent, and lists only used kinds', () => {
    const seq = buildSequence(layout, 0);
    expect(seq.queues.bedrooms?.some((p) => p.tool.startsWith('bed_'))).toBe(true);
    expect(seq.queues.site?.some((p) => p.tool === 'car')).toBe(true);
    const used = new Set(Object.values(seq.queues).flat().map((p) => p.tool));
    expect(new Set(seq.palette)).toEqual(used);
  });
});
