import { describe, expect, it } from 'vitest';
import { FEW_SEATS } from './compact';
import { gaveUpText, venueProblems } from './explain';
import { chairRects, planVenue } from './furnish';
import { defaultBrief, type VenueBrief, type VenueType } from './types';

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
});
