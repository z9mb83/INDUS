import { describe, expect, it } from 'vitest';
import { applyVenueAdjust, describeVenueAdjust, heuristicVenueAdjust, keepVenueAsked, readBrief, type VenueAdjust } from './adjust';
import { planVenue } from './furnish';
import { defaultBrief } from './types';

const H = heuristicVenueAdjust;

describe('reading plain-language venue edits', () => {
  it('reads the examples from the plan', () => {
    expect(H('add 20 seats')).toEqual({ addSeats: 20 });
    expect(H('Add a bar')).toEqual({ alcohol: true });
    expect(H('no parking')).toEqual({ parking: { on: false } });
    expect(H('make it veg only')).toEqual({ food: 'veg' });
    expect(H('move the tandoor to the open kitchen')).toEqual({ openKitchen: true, tandoor: true });
  });

  it('reads seats, parking, floors and rooms', () => {
    expect(H('make it 120 seats')).toEqual({ seats: 120 });
    expect(H('remove 10 seats')).toEqual({ addSeats: -10 });
    expect(H('as many seats as fit')).toEqual({ seatsMax: true });
    expect(H('12 cars and 30 two-wheelers, parking at the back')).toEqual({ parking: { cars: 12, twoWheelers: 30, on: true, where: 'back' } });
    expect(H('add a mezzanine').floors).toBe('G+M');
    expect(H('seating upstairs with a lift')).toMatchObject({ floors: 'G+1', lift: true });
    expect(H('private dining room for 16')).toEqual({ privateDining: { on: true, seats: 16 } });
    expect(H('20 outdoor seats')).toEqual({ outdoor: { on: true, seats: 20 } });
    expect(H('40 x 60 ft')).toEqual({ size: { width: 40, depth: 60 } });
    expect(H('more booths, no high tables').mix).toEqual({ more: ['booth'], none: ['high'] });
    expect(H('more 4 seaters')).toEqual({ mix: { more: ['four'] } });
  });

  it('reads cuisines, kitchen and money', () => {
    expect(H('add chinese and pizza')).toMatchObject({ cuisines: { add: ['chinese', 'pizza'] }, pizzaOven: true });
    expect(H('no chinese').cuisines).toEqual({ remove: ['chinese'] });
    expect(H('no delivery')).toEqual({ delivery: false });
    expect(H('piped gas and a walk-in')).toEqual({ gas: 'piped', coldStore: 'walk_in' });
    expect(H('premium fit-out, ₹900 a head')).toEqual({ fitout: 'premium', avgBill: 900 });
    expect(H('rent 2 lakh')).toEqual({ rentPerMonth: 200000 });
  });

  it('finds nothing in requests it cannot act on', () => {
    expect(describeVenueAdjust(H('dosa counter visible from the entrance'))).toEqual([]);
    expect(describeVenueAdjust(H('make it nicer'))).toEqual([]);
  });

  it("drops a model's guesses the request did not ask for", () => {
    const model: VenueAdjust = { addSeats: 20, alcohol: true, parking: { on: true, cars: 9 }, fitout: 'premium', seats: 100 };
    expect(keepVenueAsked(model, 'add 20 seats')).toEqual({ addSeats: 20 });
    expect(keepVenueAsked(model, 'add a bar and parking')).toEqual({ alcohol: true, parking: { on: true } });
    // A guessed cuisine the request does not name is dropped; a named one stays.
    expect(keepVenueAsked({ cuisines: { add: ['bakery', 'south_indian'] } }, 'dosa counter by the door')).toEqual({ cuisines: { add: ['south_indian'] } });
    expect(keepVenueAsked({ cuisines: { add: ['bakery'] } }, 'dosa counter by the door')).toEqual({});
    // What the live model read into it: a dosa counter is not counter service.
    expect(keepVenueAsked({ cuisines: { add: ['south_indian'] }, service: 'counter' }, 'dosa counter by the door')).toEqual({ cuisines: { add: ['south_indian'] } });
    expect(keepVenueAsked({ service: 'counter' }, 'switch to counter service')).toEqual({ service: 'counter' });
  });
});

describe('applying venue edits', () => {
  const b = defaultBrief('casual_dining');

  it('changes only what was asked', () => {
    const n = applyVenueAdjust(b, H('add 20 seats'), 80);
    expect(n.seating.seats).toBe(100);
    expect({ ...n, seating: { ...n.seating, seats: 80 } }).toEqual(b);
  });

  it('turns parking off and on, adds a bar with stools, and goes veg', () => {
    expect(applyVenueAdjust(b, H('no parking')).guests.parking.on).toBe(false);
    const bar = applyVenueAdjust(b, H('add a bar'));
    expect(bar.concept.alcohol).toBe(true);
    expect(bar.seating.mix.bar).toBeGreaterThan(0);
    const veg = applyVenueAdjust({ ...b, concept: { ...b.concept, separateVegNonveg: true } }, H('make it veg only'));
    expect(veg.concept.food).toBe('veg');
    expect(veg.concept.separateVegNonveg).toBe(false);
  });

  it('re-plans from the edit: a bar appears, parking goes, seats grow', () => {
    const before = planVenue(b);
    const bar = planVenue(applyVenueAdjust(b, H('add a bar')));
    expect(bar.layout.zones.some((z) => z.zone === 'bar')).toBe(true);
    expect(before.layout.zones.some((z) => z.zone === 'bar')).toBe(false);
    const noPark = planVenue(applyVenueAdjust(b, H('no parking')));
    expect(noPark.layout.zones.some((z) => z.zone === 'parking')).toBe(false);
    expect(noPark.layout.building.h).toBeGreaterThan(before.layout.building.h);
  });

  it('reads the notes in the brief as changes, the same every time', () => {
    const withNotes = { ...b, notes: 'Veg only, and a mezzanine please. Dosa counter by the door.' };
    const r1 = readBrief(withNotes);
    const r2 = readBrief(withNotes);
    expect(r1.changes).toEqual(['veg only', 'a mezzanine']);
    expect(r1.brief.concept.food).toBe('veg');
    expect(r1.brief.site.floors).toBe('G+M');
    expect(r2.brief).toEqual(r1.brief);
  });
});
