import { describe, expect, it } from 'vitest';
import { briefFrom, DEFAULT_SETUP, setupFromPrompt, setupFromRequirements } from '../setup';
import { layoutToDxf } from '../export/dxf';
import type { BalconyWish, Layout, Side } from '../schema';
import { requirementsToConstraints } from '../solver/constraints';
import { interior } from '../solver/furniture';
import { plotSize } from '../solver/geometry';
import { solve } from '../solver/layout';
import { applyBalcony, readBalcony } from './balcony-wish';
import { parseHeuristic, refineHeuristic } from './heuristic';

const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
const ask = (t: string, now?: BalconyWish, side: Side = 'E') => applyBalcony(readBalcony(t).read!, now, side).balcony;
const plan = (t: string, n = 120) => {
  const c = requirementsToConstraints(parseHeuristic(t, base));
  return { c, l: solve(c, 1, n)[0] };
};
const hung = (l: Layout) => l.floors.flatMap((f) => (f.balconies ?? []).map((b) => ({ b, f, room: f.rooms.find((r) => r.id === b.roomId)! })));

describe('reading balcony requests', () => {
  it('reads how many, how deep, off what and where', () => {
    expect(ask('add a balcony')).toEqual({ depth: 4, count: 1 });
    expect(ask('add balconies')).toEqual({ depth: 4 });
    expect(ask('two 5 ft deep balconies')).toEqual({ depth: 5, count: 2 });
    expect(ask('Add a balcony off the master bedroom')).toEqual({ depth: 4, rooms: ['master_bedroom'] });
    expect(ask('balcony for the master bedroom and living room')).toEqual({ depth: 4, rooms: ['master_bedroom', 'living'] });
    for (const t of ['give each bedroom a balcony', 'balcony in every bedroom', 'all bedrooms should have balconies', 'balconies off the bedrooms'])
      expect(ask(t), t).toEqual({ depth: 4, rooms: ['master_bedroom', 'bedroom'], every: true });
    expect(ask('balcony at the back')).toEqual({ depth: 4, count: 1, sides: ['rear'] });
    expect(ask('balcony on the west side')).toEqual({ depth: 4, count: 1, sides: ['rear'] });
    expect(ask('no balcony')).toBeUndefined();
  });

  it('changes the balconies there are', () => {
    const one = { depth: 4, count: 1 };
    expect(ask('make the balcony 5 ft deep', one)).toEqual({ depth: 5, count: 1 });
    expect(ask('make the balcony bigger', one)).toEqual({ depth: 5, count: 1 });
    expect(ask('add another balcony', one)).toEqual({ depth: 4, count: 2 });
    expect(ask('move the balcony to the back', one)).toEqual({ depth: 4, count: 1, sides: ['rear'] });
    expect(ask('add a balcony off the living room', { depth: 4, rooms: ['master_bedroom'] })).toEqual({ depth: 4, rooms: ['master_bedroom', 'living'] });
    expect(ask('no balcony off the living room', { depth: 4, rooms: ['master_bedroom', 'living'] })).toEqual({ depth: 4, rooms: ['master_bedroom'] });
    expect(ask('remove the balcony', one)).toBeUndefined();
    expect(applyBalcony(readBalcony('10 ft balcony').read!, undefined, 'E')).toMatchObject({ balcony: { depth: 6 }, notes: [expect.stringContaining('3 to 6 ft')] });
    expect(applyBalcony(readBalcony('balcony on the north side').read!, undefined, 'E').notes).toHaveLength(1);
  });

  it('takes nothing else for a balcony, and no balcony for something else', () => {
    expect(readBalcony('bigger lawn, add study')).toEqual({ rest: 'bigger lawn, add study' });
    expect(readBalcony('bigger lawn, add a balcony').rest).toBe('bigger lawn');
    expect(readBalcony('add a balcony').rest).toBe('');
    expect(readBalcony('no lawn and a balcony')).toMatchObject({ read: { on: true }, rest: 'no lawn' });
    expect(readBalcony('add a balcony off the kitchen, kitchen in south-east').rest).toBe('kitchen in south-east');
    expect(refineHeuristic('add a balcony off the master bedroom').addRooms).toEqual([]);
    const req = parseHeuristic('30x40 east-facing 3BHK, G+1, balcony off the living room on the west', base);
    expect(req.rooms.find((r) => r.type === 'living')!.direction).toBeUndefined();
    expect(req.balcony).toEqual({ depth: 4, rooms: ['living'], sides: ['rear'] });
    expect(parseHeuristic('30x40 3BHK, G+1', base).balcony).toBeUndefined();
  });

  it('goes through the setup questions and back', () => {
    const s = { ...DEFAULT_SETUP, floors: 2, bhk: 3 };
    for (const balcony of ['none', 'one', 'all'] as const) {
      const req = parseHeuristic(briefFrom({ ...s, balcony }), base);
      expect(setupFromRequirements(req).balcony).toBe(balcony);
    }
    expect(briefFrom({ ...s, floors: 1, balcony: 'one' })).not.toContain('balcon');
    const back = setupFromPrompt('30x40 east-facing 3BHK, G+1, balcony off the master bedroom');
    expect(parseHeuristic(briefFrom(back), base).balcony).toEqual({ depth: 4, rooms: ['master_bedroom'] });
  });
});

describe('balconies on a house', () => {
  const HOMES = ['30x40 east-facing 3BHK, G+1, 1 car parking, small lawn', '40x60 west-facing 4BHK, G+1, 2 car parking, big lawn', '20x40 south-facing 2BHK, G+1, no car parking, no lawn', '30x50 north-facing 3BHK, G+1, 1 car parking, small lawn'];

  it('hangs them upstairs, inside the setbacks, with a door clear of furniture, on any side', () => {
    const walls = new Set<Side>();
    for (const home of HOMES)
      for (const wish of ['balconies', 'balcony at the back']) {
        const { c, l } = plan(`${home}, ${wish}`);
        const { W, D } = plotSize(c.plot);
        const { front, rear } = c.setbacks;
        const keep = { N: 0, E: 0, S: 0, W: 0 };
        keep[c.plot.roadSide] = front;
        keep[({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[c.plot.roadSide]] = rear;
        expect(hung(l).length, `${home}, ${wish}`).toBeGreaterThan(0);
        expect(l.floors[0].balconies).toBeUndefined();
        for (const { b, f, room } of hung(l)) {
          walls.add(b.side);
          expect(Math.min(b.x - keep.W, b.y - keep.N, W - keep.E - b.x - b.w, D - keep.S - b.y - b.h)).toBeGreaterThanOrEqual(-0.05);
          const B = l.building;
          expect(Math.min(B.x + B.w, b.x + b.w) - Math.max(B.x, b.x) > 0.05 && Math.min(B.y + B.h, b.y + b.h) - Math.max(B.y, b.y) > 0.05).toBe(false);
          const doors = f.doors.filter((d) => d.kind === 'sliding' && d.into === room.id);
          expect(doors).toHaveLength(1);
          const [d] = doors;
          const i = interior(room, B);
          const lying = b.side === 'N' || b.side === 'S';
          expect(d.orientation).toBe(lying ? 'h' : 'v');
          const at = lying ? d.x : d.y;
          expect(at - d.width / 2).toBeGreaterThanOrEqual((lying ? b.x : b.y) - 0.05);
          expect(at + d.width / 2).toBeLessThanOrEqual((lying ? b.x + b.w : b.y + b.h) + 0.05);
          const z = lying
            ? { x: d.x - d.width / 2, y: b.side === 'N' ? i.y : i.y + i.h - 2.4, w: d.width, h: 2.4 }
            : { x: b.side === 'W' ? i.x : i.x + i.w - 2.4, y: d.y - d.width / 2, w: 2.4, h: d.width };
          for (const q of f.furniture.filter((q) => q.kind !== 'decor'))
            expect(Math.min(q.x + q.w, z.x + z.w) - Math.max(q.x, z.x) > 0.05 && Math.min(q.y + q.h, z.y + z.h) - Math.max(q.y, z.y) > 0.05, q.kind).toBe(false);
        }
        expect(layoutToDxf(l, 1, 'mm')).toContain('BALCONY');
      }
    expect([...walls].sort()).toEqual(['E', 'N', 'S', 'W']);
  });

  it('leaves the rooms as they were when there is space in front', () => {
    const rooms = (l: Layout) => l.floors.map((f) => f.rooms.map((r) => [r.id, r.x, r.y, r.w, r.h]));
    const was = plan(HOMES[1]).l;
    const now = plan(`${HOMES[1]}, a balcony`).l;
    expect(rooms(now)).toEqual(rooms(was));
    expect(now.scores).toEqual(was.scores);
    expect(hung(now)).toHaveLength(1);
  });

  it('gives a named room its balcony, at the back when the front would spoil the plan', () => {
    const { l } = plan(`${HOMES[1]}, balcony off the master bedroom`, 200);
    expect(hung(l).map((x) => x.room.type)).toEqual(['master_bedroom']);
    expect(hung(l)[0].b.side).toBe('E');
    expect(l.scores.overall).toBeGreaterThan(85);
  });

  it('says when the house moves back for it, and why a single floor gets none', () => {
    const tight = plan(`${HOMES[2]}, a balcony`).l;
    expect(tight.issues.find((i) => i.code === 'balcony-room')?.message).toContain('4 ft shorter');
    const low = plan('30x40 east-facing 2BHK, a balcony').l;
    expect(hung(low)).toHaveLength(0);
    expect(low.issues.find((i) => i.code === 'balcony')?.message).toContain('G+1');
    expect(low.building).toEqual(plan('30x40 east-facing 2BHK').l.building);
  });
});
