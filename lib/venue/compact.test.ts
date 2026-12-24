import { describe, expect, it } from 'vitest';
import { FEW_SEATS } from './compact';
import { gaveUpText, venueProblems } from './explain';
import { chairRects, planVenue } from './furnish';
import { applyVenueAdjust, heuristicVenueAdjust, readBrief } from './adjust';
import { menuChoice } from './menu';
import { defaultBrief, VenueBrief as VenueBriefShape, type VenueBrief, type VenueType } from './types';

const at = (v: VenueType, width: number, depth: number, kind: 'plot' | 'space', f: (b: VenueBrief) => void = () => {}) => {
  const b = structuredClone(defaultBrief(v));
  Object.assign(b.site, { width, depth, kind });
  f(b);
  return b;
};

describe('booths', () => {
  it('keep their benches inside the building', () => {
    for (const b of [at('casual_dining', 30, 50, 'space'), at('casual_dining', 70, 100, 'plot', (x) => ((x.seating.seats = 300), (x.guests.parking.on = false)))]) {
      const { furnished, layout } = planVenue(b);
      const booths = furnished.items.filter((i) => i.ref.startsWith('booth'));
      expect(booths.length).toBeGreaterThan(0);
      const B = layout.building;
      for (const it of booths)
        for (const r of chairRects(it)) {
          expect(r.x).toBeGreaterThanOrEqual(Math.max(it.x, B.x) - 0.11);
          expect(r.x + r.w).toBeLessThanOrEqual(Math.min(it.x + it.w, B.x + B.w) + 0.11);
          expect(r.y).toBeGreaterThanOrEqual(Math.max(it.y, B.y) - 0.11);
          expect(r.y + r.h).toBeLessThanOrEqual(Math.min(it.y + it.h, B.y + B.h) + 0.11);
        }
    }
  });
});

describe('restaurants in small spaces', () => {
  it('keeps a dining room in a 30 × 50 ft restaurant, and says what it gave up', () => {
    const b = at('casual_dining', 30, 50, 'space');
    const p = planVenue(b);
    expect(p.furnished.seats.placed).toBeGreaterThanOrEqual(18);
    expect(p.furnished.unplaced).toEqual([]);
    expect(p.program.coversPerDay).toBeGreaterThan(0);
    expect(gaveUpText(p)).toContain(`To make room for ${p.furnished.seats.placed} seats`);
    expect(gaveUpText(p)!.match(/the menu is/g)).toHaveLength(1);
    expect(b.kitchen.menu).toBe('large'); // the user's own answers are not rewritten
    expect(p.brief.kitchen.menu).not.toBe('large');
  });

  it('seats guests in every venue type from 40 × 50 ft', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining', 'fine_dining', 'bar', 'banquet'] as VenueType[])
      for (const kind of ['plot', 'space'] as const) expect(planVenue(at(v, 40, 50, kind)).program.seats, `${v} ${kind}`).toBeGreaterThanOrEqual(FEW_SEATS);
  });

  it('never drops separate veg prep, a cuisine, or cars the user asked for', () => {
    const p = planVenue(at('casual_dining', 40, 50, 'plot', (b) => (b.guests.parking.cars = 2)));
    expect(p.brief.concept).toEqual(defaultBrief('casual_dining').concept);
    expect(p.brief.guests.parking.cars).toBe(2);
    expect(p.brief.guests.parking.on).toBe(true);
  });

  it('gives up nothing when there is room, or when few seats were asked for', () => {
    expect(planVenue(defaultBrief('casual_dining')).gaveUp).toEqual([]);
    expect(planVenue(at('cafe', 30, 50, 'space', (b) => (b.seating.seats = 10))).gaveUp).toEqual([]);
    expect(planVenue(at('cloud_kitchen', 20, 30, 'space')).gaveUp).toEqual([]);
  });

  it('says plainly when the space is too small, with a size that really works', () => {
    const b = at('casual_dining', 20, 30, 'space');
    const p = planVenue(b);
    expect(p.program.seats).toBe(0);
    expect(p.gaveUp).toEqual([]);
    const first = venueProblems(p)[0];
    expect(first.label).toBe('This space is too small for a casual dining restaurant');
    const [, w, d] = first.detail.match(/About (\d+) × (\d+) ft would hold 20/)!;
    expect(planVenue(at('casual_dining', +w, +d, 'space')).program.seats).toBeGreaterThanOrEqual(FEW_SEATS * 2);
  });

  it('keeps the menu and its staff when asked, for fewer seats', () => {
    for (const kind of ['plot', 'space'] as const)
      for (const [w, d] of [[30, 50], [40, 50], [40, 60]]) {
        const b = at('casual_dining', w, d, kind, (x) => (x.kitchen.keepMenu = true));
        const kept = planVenue(b);
        const free = planVenue(at('casual_dining', w, d, kind));
        expect(kept.brief.kitchen.menu).toBe('large');
        expect(kept.brief.kitchen.staffPerShift).toBe(b.kitchen.staffPerShift);
        expect(gaveUpText(kept) ?? '').not.toContain('menu');
        // On a plot, the parking may go instead, which can free more seats than the menu did.
        if (kind === 'space') expect(kept.program.seats).toBeLessThanOrEqual(free.program.seats);
      }
  });

  it('offers a smaller menu when keeping it leaves no dining room', () => {
    const p = planVenue(at('casual_dining', 30, 40, 'space', (x) => (x.kitchen.keepMenu = true)));
    expect(venueProblems(p)[0].detail).toContain('let the menu be smaller');
  });

  it('opens venues saved before the choice existed', () => {
    const old = structuredClone(defaultBrief('casual_dining')) as { kitchen: { keepMenu?: boolean } };
    delete old.kitchen.keepMenu;
    expect(VenueBriefShape.parse(old).kitchen.keepMenu).toBe(false);
  });

  it('understands the choice in plain words', () => {
    const says = (t: string, b = defaultBrief('casual_dining')) => applyVenueAdjust(b, heuristicVenueAdjust(t)).kitchen;
    for (const t of ['keep my large menu', 'keep the menu', "don't shrink the menu", 'I want a large menu']) expect(says(t), t).toMatchObject({ menu: 'large', keepMenu: true });
    expect(says('keep the menu small').keepMenu).toBe(false);
    expect(says('small menu')).toMatchObject({ menu: 'small', keepMenu: false });
    expect(says('let the menu shrink', at('casual_dining', 30, 50, 'space', (x) => (x.kitchen.keepMenu = true)))).toMatchObject({ menu: 'large', keepMenu: false });
  });

  it('offers the choice beside the plan, and its numbers come true', () => {
    const b = at('casual_dining', 40, 50, 'space');
    const now = planVenue(b);
    const keep = menuChoice(b, now)!;
    expect(keep).toMatchObject({ kept: false, menu: 'large' });
    const p = planVenue(keep.brief!);
    expect(keep.gives).toContain(`${p.furnished.seats.placed} seats`);
    const back = menuChoice(keep.brief!, p)!;
    expect(back.kept).toBe(true);
    expect(planVenue(back.brief!).program.seats).toBe(now.program.seats);
    // Nothing to choose when nothing was cut, or when the notes already decide.
    expect(menuChoice(defaultBrief('casual_dining'), planVenue(defaultBrief('casual_dining')))).toBeNull();
    const noted = { ...b, notes: 'keep my large menu' };
    expect(menuChoice(noted, planVenue(readBrief(noted).brief))).toBeNull();
  });

  it('offers a medium menu when a large one leaves no tables', () => {
    const b = at('casual_dining', 30, 50, 'space', (x) => (x.site.floors = 'G+1'));
    const c = menuChoice(b, planVenue(b))!;
    expect(c).toMatchObject({ asked: 'large', menu: 'medium' });
    const p = planVenue(c.brief!);
    expect(p.brief.kitchen.menu).toBe('medium');
    expect(p.furnished.seats.placed).toBeGreaterThan(0);
  });
});
