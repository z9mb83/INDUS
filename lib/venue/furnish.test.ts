import { describe, expect, it } from 'vitest';
import { EQUIPMENT_BY_ID } from './equipment';
import { furnishVenue, planVenue, type PlacedItem } from './furnish';
import { layoutVenue } from './layout';
import { BAY, parkingPlan, planProgram, starterKit } from './program';
import { defaultBrief, type VenueBrief, type VenueType } from './types';
import { applyVenueAdjust, heuristicVenueAdjust } from './adjust';

const FIRST: VenueType[] = ['cafe', 'qsr', 'casual_dining', 'cloud_kitchen'];
const brief = (v: VenueType, f: (b: VenueBrief) => void = () => {}) => {
  const b = structuredClone(defaultBrief(v));
  f(b);
  return b;
};
const inside = (a: PlacedItem, r: { x: number; y: number; w: number; h: number }) => a.x >= r.x - 0.05 && a.y >= r.y - 0.05 && a.x + a.w <= r.x + r.w + 0.05 && a.y + a.h <= r.y + r.h + 0.05;
const overlap = (a: PlacedItem, b: PlacedItem) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.15 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.15;

describe('equipment, seating and parking agents', () => {
  it('meets every check for the first four venues as set up', () => {
    for (const v of FIRST) {
      const { layout, furnished } = planVenue(brief(v));
      const failed = [...layout.checks, ...furnished.checks].filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`);
      expect(failed, v).toEqual([]);
    }
  });

  it('puts every burner under the hood, in one line on a wall', () => {
    for (const v of FIRST) {
      const { furnished } = planVenue(brief(v));
      const burners = furnished.items.filter((i) => i.hood);
      expect(burners.length, v).toBeGreaterThan(0);
      for (const it of burners) expect(furnished.hoods.some((h) => inside(it, h)), `${v}: ${it.name}`).toBe(true);
      expect(furnished.checks.find((c) => c.id === 'under_hood')?.ok, v).toBe(true);
    }
  });

  it('keeps equipment inside its room, clear of other equipment', () => {
    for (const v of FIRST) {
      const { layout, furnished } = planVenue(brief(v));
      const eq = furnished.items.filter((i) => i.kind === 'equipment');
      for (const it of eq) expect(layout.zones.some((z) => z.zone === it.zone && inside(it, z)), `${v}: ${it.name}`).toBe(true);
      for (let i = 0; i < eq.length; i++) for (let j = i + 1; j < eq.length; j++) expect(overlap(eq[i], eq[j]), `${v}: ${eq[i].name} / ${eq[j].name}`).toBe(false);
    }
  });

  it('sizes kitchen rooms from their equipment', () => {
    const pr = planProgram(brief('casual_dining'));
    const hot = pr.zones.find((z) => z.zone === 'hot_line')!;
    expect(hot.sqft).toBeGreaterThanOrEqual(pr.fit.hot_line!.area);
    // The hot line is long enough for its cooking items in one run.
    const line = starterKit(brief('casual_dining')).map((id) => EQUIPMENT_BY_ID.get(id)!).filter((x) => x.zone === 'hot_line' && x.hood);
    expect(pr.fit.hot_line!.len).toBeGreaterThanOrEqual(line.reduce((s, x) => s + x.w, 0));
  });

  it('meets the seat target, or plans for the seats that fit and says so', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining'] as const) {
      const b = brief(v);
      const { program, furnished } = planVenue(b);
      expect(furnished.seats.placed, v).toBeGreaterThanOrEqual(b.seating.seats!);
      expect(furnished.checks.find((c) => c.id === 'seat_target')?.ok, v).toBe(true);
      expect(program.seats, v).toBe(b.seating.seats);
    }
    // Too many asked for the room: the plan uses what fits, and the warnings say how many were asked.
    const b = brief('cafe', (x) => (x.seating.seats = 120));
    const { program, furnished } = planVenue(b);
    expect(furnished.seats.placed).toBeGreaterThanOrEqual(program.seats);
    expect(program.seats).toBeLessThan(120);
    expect(program.warnings.join(' ')).toContain('120 seats asked');
  });

  it('seats guests at an accessible table on a 4 ft aisle', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining'] as const) {
      const { furnished } = planVenue(brief(v));
      expect(furnished.items.some((i) => i.accessible), v).toBe(true);
      expect(furnished.checks.find((c) => c.id === 'accessible_route')?.ok, v).toBe(true);
    }
  });

  it('puts bar stools along the bar counter when there is a bar', () => {
    const { furnished } = planVenue(brief('casual_dining', (b) => ((b.concept.alcohol = true), (b.seating.mix.bar = 10))));
    expect(furnished.items.some((i) => i.ref.startsWith('bar-counter'))).toBe(true);
    expect(furnished.items.filter((i) => i.kind === 'stool').length).toBeGreaterThan(0);
  });

  it('draws parking bays when parking is on, and flags the shortfall when it is off', () => {
    const on = planVenue(brief('casual_dining'));
    expect(on.furnished.parking.cars).toBe(on.program.parking.cars);
    expect(on.furnished.parking.twoWheelers).toBe(on.program.parking.twoWheelers);
    const lot = on.layout.zones.find((z) => z.zone === 'parking')!;
    for (const car of on.furnished.items.filter((i) => i.kind === 'car')) {
      expect(inside(car, lot)).toBe(true);
      expect(Math.max(car.w, car.h)).toBeCloseTo(BAY.d, 0);
    }
    expect(on.furnished.checks.find((c) => c.id === 'parking')?.ok).toBe(true);

    const off = planVenue(brief('casual_dining', (b) => (b.guests.parking.on = false)));
    expect(off.furnished.items.some((i) => i.kind === 'car')).toBe(false);
    const flag = off.furnished.checks.find((c) => c.id === 'parking')!;
    expect(flag.ok).toBe(false);
    expect(flag.detail).toContain('usual minimum');
  });

  it('lays parking out with real bays and a drive aisle away from the road', () => {
    expect(parkingPlan(70, 8, 0, true).depth).toBeCloseTo(BAY.d, 1); // one row, nosing in from the road
    expect(parkingPlan(70, 8, 0, false).depth).toBeCloseTo(BAY.d + BAY.aisle, 1);
    expect(parkingPlan(40, 8, 0, false).rows.filter((r) => r.kind === 'car').length).toBe(2);
  });

  it('places parking at the back and the side too', () => {
    for (const where of ['back', 'side'] as const) {
      const { furnished } = planVenue(brief('casual_dining', (b) => (b.guests.parking.where = where)));
      expect(furnished.parking.cars, where).toBeGreaterThan(0);
      expect(furnished.parking.cars, where).toBe(furnished.parking.carsWanted);
    }
  });

  it('gives a cloud kitchen no tables and only one tandoor', () => {
    const b = brief('cloud_kitchen');
    const pr = planProgram(b);
    const F = furnishVenue(b, layoutVenue(b, pr), pr);
    expect(F.items.some((i) => i.kind === 'table')).toBe(false);
    expect(pr.kit.filter((id) => id.startsWith('tandoor')).length).toBeLessThanOrEqual(1);
    expect(starterKit(brief('cloud_kitchen', (x) => (x.concept.alcohol = true))).some((id) => id.startsWith('bar-counter'))).toBe(false);
  });

  it('keeps the most seats that fit when too many are asked, instead of collapsing', () => {
    const { program, furnished } = planVenue(brief('casual_dining', (b) => (b.seating.seats = 140)));
    expect(program.seats).toBeGreaterThanOrEqual(75);
    expect(furnished.seats.placed).toBeGreaterThanOrEqual(program.seats);
  });

  it('seats guests upstairs on a first floor, up a stair by the entrance', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining'] as const) {
      const b = brief(v, (x) => ((x.site.floors = 'G+1'), (x.site.lift = true)));
      const { layout, furnished, program } = planVenue(b);
      expect(layout.upper?.kind, v).toBe('first');
      expect(furnished.seats.upstairs, v).toBeGreaterThan(0);
      expect(furnished.seats.placed, v).toBeGreaterThanOrEqual(program.seats);
      // The first floor is built only as big as its seats need, not a mostly empty whole slab.
      const U = layout.upper!.rect;
      expect(U.w * U.h, v).toBeLessThan(layout.building.w * layout.building.h * 0.85);
      const upDining = layout.zones.filter((z) => z.floor && z.zone === 'dining').reduce((t, z) => t + z.w * z.h, 0);
      expect(upDining / furnished.seats.upstairs, v).toBeLessThan(80);
      const stairs = layout.zones.filter((z) => z.zone === 'stair');
      expect(stairs.length, v).toBe(2);
      expect({ ...stairs[1], id: '', floor: undefined }).toEqual({ ...stairs[0], id: '', floor: undefined });
      // Washrooms upstairs stack over the ones below.
      const up = layout.zones.find((z) => z.floor && z.zone === 'washroom_men')!;
      const down = layout.zones.find((z) => !z.floor && z.zone === 'washroom_men')!;
      expect([up.x, up.y], v).toEqual([down.x, down.y]);
      // No equipment upstairs; the accessible table stays on the ground floor.
      expect(furnished.items.some((i) => i.floor && i.kind === 'equipment'), v).toBe(false);
      expect(furnished.items.find((i) => i.accessible)?.floor, v).toBeUndefined();
      // From 50 people, one stair is not enough (fire.test.ts); nothing else is wrong.
      const failed = [...layout.checks, ...furnished.checks].filter((c) => !c.ok && c.id !== 'fire_exits').map((c) => c.id);
      expect(failed, v).toEqual([]);
      // Tables upstairs sit on the upper floor's dining room.
      for (const t of furnished.items.filter((i) => i.floor)) expect(layout.zones.some((z) => z.floor && z.zone === 'dining' && inside(t, z)), v).toBe(true);
    }
  });

  it('puts a mezzanine over the front of house, clear of the kitchen', () => {
    const b = brief('qsr', (x) => ((x.site.floors = 'G+M'), (x.site.ceilingFt = 16)));
    const { layout, furnished } = planVenue(b);
    const U = layout.upper!;
    expect(U.kind).toBe('mezzanine');
    expect(U.rect.w * U.rect.h).toBeLessThan(layout.building.w * layout.building.h * 0.7);
    for (const k of layout.zones.filter((z) => !z.floor && (z.zone === 'hot_line' || z.zone === 'tandoor'))) expect(Math.min(k.x + k.w, U.rect.x + U.rect.w) - Math.max(k.x, U.rect.x) > 0.5 && Math.min(k.y + k.h, U.rect.y + U.rect.h) - Math.max(k.y, U.rect.y) > 0.5).toBe(false);
    expect(furnished.seats.upstairs).toBeGreaterThan(0);
    expect(furnished.checks.find((c) => c.id === 'upper_floor')?.ok).toBe(true);
    // A low ceiling: no mezzanine, and the warning says why.
    const low = planVenue(brief('qsr', (x) => ((x.site.floors = 'G+M'), (x.site.ceilingFt = 12))));
    expect(low.layout.upper).toBeNull();
    expect(low.program.warnings.join(' ')).toContain('14 ft');
  });

  it('furnishes in a few milliseconds', () => {
    const t = Date.now();
    for (const v of FIRST) planVenue(brief(v));
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

describe('seats as asked', () => {
  const withBarAndRoom = () => {
    let b = brief('casual_dining');
    b = applyVenueAdjust(b, heuristicVenueAdjust('add a bar'));
    return applyVenueAdjust(b, heuristicVenueAdjust('add a private dining room for 10 guests'));
  };

  it('seats the whole private party, at one long table when the room takes it', () => {
    const { furnished } = planVenue(withBarAndRoom());
    expect(furnished.seats.privateDining).toBe(10);
    expect(furnished.items.filter((i) => i.zone === 'private_dining')).toHaveLength(1);
  });

  it('counts bar stools in the target instead of adding them on top', () => {
    const { furnished } = planVenue(withBarAndRoom());
    expect(furnished.seats.byType['Bar stool']).toBeGreaterThan(0);
    expect(furnished.seats.placed).toBeGreaterThanOrEqual(80);
    expect(furnished.seats.placed).toBeLessThanOrEqual(82);
  });

  it('spreads a roomy row of tables away from the wall instead of leaving a band empty', () => {
    const { layout, furnished } = planVenue(withBarAndRoom());
    const main = layout.zones.filter((z) => z.zone === 'dining').sort((p, q) => q.w * q.h - p.w * p.h)[0];
    const tops = furnished.items.filter((i) => i.kind === 'table' && i.zone === 'dining' && !i.floor && i.y >= main.y - 0.1 && i.y + i.h <= main.y + main.h + 0.1);
    const nearTop = Math.min(...tops.map((t) => t.y)) - main.y;
    expect(nearTop).toBeGreaterThan(0.5); // the row along the front wall moved in from it
    for (const a of tops) for (const c of tops) if (a !== c) expect(overlap(a, c)).toBe(false);
  });
});
