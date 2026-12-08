import { describe, expect, it } from 'vitest';
import { applyRuleGuards, extraEntrances, groundFloorOnly, parseHeuristic } from './heuristic';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';

const BRIEF = '15x35 north-facing 2BHK, G+1 with pooja room, no car parking, no lawn. No room on ground floor just a big hall bathroom and staircase there will be 2 entries one on north and one in west';
const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };

describe('floor and entrance wishes in a brief', () => {
  it('reads which rooms stay on the ground floor', () => {
    expect([...groundFloorOnly(BRIEF)!].sort()).toEqual(['bathroom', 'living', 'staircase']);
    expect([...groundFloorOnly('G+1 house, ground floor only hall and kitchen')!].sort()).toEqual(['kitchen', 'living']);
    expect(groundFloorOnly('30x40 east-facing 3BHK, G+1')).toBeNull();
  });

  it('reads extra entrances, leaving out the road side', () => {
    expect(extraEntrances(BRIEF, 'N')).toEqual(['W']);
    expect(extraEntrances('north-facing 2BHK with a side door on the east', 'N')).toEqual(['E']);
    expect(extraEntrances('30x40 east-facing 2BHK', 'E')).toEqual([]);
  });

  it('puts the hall and bathroom downstairs and every other room up, with no dining room', () => {
    const req = parseHeuristic(BRIEF, base);
    expect(req.plot).toMatchObject({ width: 15, depth: 35, roadSide: 'N', floors: 2 });
    expect(req.entrances).toEqual(['W']);
    const living = req.rooms.find((r) => r.type === 'living')!;
    expect(living).toMatchObject({ floor: 0, size: 'large' });
    expect(req.rooms.find((r) => r.type === 'bathroom')?.floor).toBe(0);
    for (const r of req.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom' || r.type === 'pooja')) expect(r.floor).toBe(1);
    expect(req.rooms.some((r) => r.type === 'dining')).toBe(false);
  });

  it('applies the same wishes to the model’s reading', () => {
    const rules = parseHeuristic(BRIEF, base);
    const llm = { ...rules, entrances: undefined, rooms: rules.rooms.map(({ floor: _f, ...r }) => r) };
    const req = applyRuleGuards(BRIEF, llm, rules);
    expect(req.entrances).toEqual(['W']);
    expect(req.rooms.filter((r) => r.floor === 0).map((r) => r.type).sort()).toEqual(['bathroom', 'living']);
  });

  it('plans a ground floor of hall, bathroom and stair with doors on the north and west', () => {
    const c = requirementsToConstraints(parseHeuristic(BRIEF, base));
    const [l] = solve(c, 1, 120);
    const g = l.floors[0];
    expect(new Set(g.rooms.map((r) => r.type))).toEqual(new Set(['living', 'bathroom', 'staircase']));
    const up = l.floors[1].rooms.map((r) => r.type);
    expect(up.filter((t) => t === 'bedroom' || t === 'master_bedroom')).toHaveLength(2);
    const ext = g.doors.filter((d) => d.external);
    expect(ext).toHaveLength(2);
    expect(ext.some((d) => d.orientation === 'v' && Math.abs(d.x - l.building.x) < 0.3)).toBe(true); // in the west wall
    expect(ext.some((d) => d.main && d.orientation === 'h' && Math.abs(d.y - l.building.y) < 0.3)).toBe(true); // main door on the road (north) wall
  });

  it('still keeps one bedroom downstairs in a G+1 when the brief says nothing about floors', () => {
    const c = requirementsToConstraints(parseHeuristic('30x50 east-facing 3BHK, G+1', base));
    expect(c.rooms.filter((r) => (r.type === 'bedroom' || r.type === 'master_bedroom') && r.floor === 0)).toHaveLength(1);
  });

  it('in a G+2, puts the kitchen and pooja on the first floor and the bedrooms on the second', () => {
    const req = parseHeuristic(BRIEF.replace('G+1', 'G+2'), base);
    expect(req.plot.floors).toBe(3);
    const floorOf = (t: string) => req.rooms.filter((r) => r.type === t).map((r) => r.floor);
    expect(floorOf('kitchen')).toEqual([1]);
    expect(floorOf('pooja')).toEqual([1]);
    expect([...floorOf('master_bedroom'), ...floorOf('bedroom')]).toEqual([2, 2]);
  });

  it('in a G+2, every upper room opens off the stair’s lounge or passage, never through a bedroom', () => {
    const [l] = solve(requirementsToConstraints(parseHeuristic(BRIEF.replace('G+1', 'G+2'), base)), 1, 150);
    expect(l.issues.filter((i) => ['unreachable', 'walk-through', 'over-capacity'].includes(i.code))).toEqual([]);
    expect(l.floors[1].rooms.map((r) => r.type)).toEqual(expect.arrayContaining(['kitchen', 'pooja', 'living', 'staircase']));
    expect(l.floors[2].rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom')).toHaveLength(2);
  });
});
