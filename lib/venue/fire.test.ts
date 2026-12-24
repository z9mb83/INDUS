import { describe, expect, it } from 'vitest';
import { applyVenueAdjust, heuristicVenueAdjust } from './adjust';
import { fireChoice } from './fire';
import { chairRects, planVenue, type VenuePlan } from './furnish';
import { firePlan, stairSizes } from './stairs';
import { defaultBrief, VenueBrief as VenueBriefShape, type VenueBrief } from './types';

const at = (width: number, depth: number, f: (b: VenueBrief) => void = () => {}, kind: 'plot' | 'space' = 'space') => {
  const b = structuredClone(defaultBrief('casual_dining'));
  Object.assign(b.site, { width, depth, kind, floors: 'G+1' });
  f(b);
  return b;
};
const two = (b: VenueBrief) => void (b.site.fireStairs = true);
const exits = (p: VenuePlan) => p.furnished.checks.find((c) => c.id === 'fire_exits');
type R = { x: number; y: number; w: number; h: number };
const over = (a: R, b: R) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.25 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.25;

describe('fire exits', () => {
  it('sizes a stair for the height it climbs', () => {
    const s = stairSizes(at(30, 50));
    // 13 ft up at 150 mm a step is 27 steps: two flights 5 ft wide, side by side, with a landing.
    expect(s.double.w).toBeCloseTo(10.5);
    expect(s.double.len).toBeGreaterThan(17);
    expect(s.straight.w).toBeCloseTo(5.5);
    expect(s.straight.len).toBeGreaterThan(28);
    expect(stairSizes(at(30, 50, (b) => (b.seating.seats = 200))).straight.w).toBeGreaterThan(6.5); // 2 m from 150 people
  });

  it('asks for a second stair from 50 people, and only with a first floor', () => {
    const p = planVenue(at(30, 50));
    expect(exits(p)).toMatchObject({ ok: false });
    expect(exits(p)!.detail).toContain('two stairs');
    expect(exits(planVenue(at(30, 50, (b) => (b.seating.seats = 30))))).toMatchObject({ ok: true });
    expect(exits(planVenue(at(40, 60, (b) => (b.site.floors = 'G'))))).toBeUndefined();
  });

  it('draws two full-size stairs, far apart, with a way out to the road', () => {
    for (const [w, d] of [[40, 50], [40, 60], [50, 80]]) {
      const p = planVenue(at(w, d, two));
      const name = `${w}x${d}`;
      expect(exits(p), name).toMatchObject({ ok: true });
      expect(p.furnished.seats.upstairs, name).toBeGreaterThan(0);
      const L = p.layout;
      const size = firePlan(p.brief, L.building.h);
      for (const floor of [undefined, 1] as const) {
        const here = L.zones.filter((z) => z.floor === floor && !z.outside);
        const guest = here.find((z) => z.zone === 'stair')!;
        const fire = here.find((z) => z.zone === 'fire_stair')!;
        expect(guest.w, name).toBeCloseTo(size.guest.w, 0);
        expect(guest.h, name).toBeCloseTo(size.guest.len, 0);
        expect(fire.h, name).toBeCloseTo(size.fire.len, 0);
        here.forEach((a, i) => here.slice(i + 1).forEach((c) => expect(over(a, c), `${name}: ${a.id} over ${c.id}`).toBe(false)));
        // Every part of the floor is drawn.
        const slab = floor ? L.upper!.rect : L.building;
        expect(here.reduce((t, z) => t + z.w * z.h, 0) / (slab.w * slab.h), `${name} floor ${floor ?? 0}`).toBeGreaterThan(0.985);
        // Nothing stands in the stairs or in front of the fire stair's door.
        const clear = here.filter((z) => ['stair', 'fire_stair', 'fire_exit'].includes(z.zone));
        for (const it of p.furnished.items.filter((i) => i.floor === floor)) for (const r of [it, ...chairRects(it)]) for (const z of clear) expect(over(r, z), `${name}: ${it.name} in ${z.id}`).toBe(false);
      }
      const door = L.doors.find((x) => x.kind === 'exit')!;
      const out = L.zones.find((z) => z.zone === 'fire_exit' && !z.floor)!;
      expect(door.edge).toBe('top');
      expect(door.x > out.x && door.x < out.x + out.w).toBe(true);
    }
  });

  it('offers the second stair, and the way back', () => {
    const b = at(40, 50);
    const now = planVenue(b);
    const add = fireChoice(b, now)!;
    expect(add).toMatchObject({ on: false });
    const p = planVenue(add.brief!);
    expect(add.gives).toContain(`${p.furnished.seats.placed} seats`);
    const back = fireChoice(add.brief!, p)!;
    expect(back.on).toBe(true);
    expect(back.brief!.site.fireStairs).toBe(false);
  });

  it('offers fewer seats too, and only that where two stairs leave no room', () => {
    const b = at(30, 50);
    const c = fireChoice(b, planVenue(b))!;
    expect(c.brief).toBeNull();
    expect(c.why).toContain('no room');
    const p = planVenue(c.fewer!.brief);
    expect(p.furnished.seats.placed + p.brief.kitchen.staffPerShift).toBeLessThan(50);
    expect(exits(p)).toMatchObject({ ok: true });
    const q = structuredClone(defaultBrief('qsr')); // whole tables seat one more than asked here
    Object.assign(q.site, { width: 40, depth: 60, kind: 'space', floors: 'G+1' });
    expect(fireChoice(q, planVenue(q))!.fewer).toBeDefined();
    expect(fireChoice(c.fewer!.brief, p)).toBeNull(); // settled: nothing more to choose
  });

  it('understands it in plain words, and opens old saved venues', () => {
    const says = (t: string, on = false) => applyVenueAdjust(at(30, 50, (b) => (b.site.fireStairs = on)), heuristicVenueAdjust(t)).site.fireStairs;
    for (const t of ['add a second stair', 'two staircases please', 'add a fire exit', 'emergency stairs']) expect(says(t), t).toBe(true);
    for (const t of ['only one stair', 'remove the second stair', 'no fire stair']) expect(says(t, true), t).toBe(false);
    const old = structuredClone(at(30, 50)) as unknown as { site: { fireStairs?: boolean } };
    delete old.site.fireStairs;
    expect(VenueBriefShape.parse(old).site.fireStairs).toBe(false);
  });
});
