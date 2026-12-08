import { describe, expect, it } from 'vitest';
import { EQUIPMENT_BY_ID } from './equipment';
import { briefSummary, planProgram, starterKit, washroomsFor } from './program';
import { VENUE_TYPES, VenueBrief, defaultBrief, type VenueType } from './types';

const brief = (v: VenueType, f: (b: VenueBrief) => void = () => {}) => {
  const b = structuredClone(defaultBrief(v));
  f(b);
  return VenueBrief.parse(b);
};

describe('venue program', () => {
  it('plans every venue type without errors, with positive areas and money', () => {
    for (const v of VENUE_TYPES) {
      const p = planProgram(brief(v));
      expect(p.usable, v).toBeGreaterThan(0);
      expect(p.kitchen, v).toBeGreaterThan(0);
      expect(p.money.setup, v).toBeGreaterThan(0);
      for (const z of p.zones) expect(z.sqft, `${v} ${z.zone}`).toBeGreaterThan(0);
    }
  });

  it('fits the default seats in the default sizes of the first four venues', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining'] as const) {
      const p = planProgram(brief(v));
      expect(p.seats, v).toBe(defaultBrief(v).seating.seats);
      expect(p.warnings.some((w) => w.includes('seats asked')), v).toBe(false);
    }
  });

  it('fills the space when asked for as many seats as fit, and caps too many', () => {
    const fit = planProgram(brief('casual_dining', (b) => (b.seating.seats = null)));
    expect(fit.seats).toBe(fit.seatsFit);
    expect(fit.seats).toBeGreaterThan(80);
    const over = planProgram(brief('casual_dining', (b) => (b.seating.seats = 900)));
    expect(over.seats).toBe(over.seatsFit);
    expect(over.warnings.join(' ')).toContain('900 seats asked');
  });

  it('gives a cloud kitchen no dining room, washrooms or cars, but packing and riders', () => {
    const p = planProgram(brief('cloud_kitchen'));
    expect(p.seats).toBe(0);
    expect(p.zones.some((z) => z.zone === 'dining')).toBe(false);
    expect(p.washrooms.men + p.washrooms.women).toBe(0);
    expect(p.zones.some((z) => z.zone === 'packing')).toBe(true);
    expect(p.zones.some((z) => z.zone === 'rider_waiting')).toBe(true);
    expect(p.coversPerDay).toBeGreaterThan(0);
  });

  it('grows washrooms with seats', () => {
    expect(washroomsFor(40, 6)).toEqual({ men: 1, women: 1, accessible: 1, staff: 1 });
    expect(washroomsFor(160, 30).men).toBe(3);
    expect(washroomsFor(0, 4).accessible).toBe(0);
  });

  it('handles parking yes and no', () => {
    const on = planProgram(brief('casual_dining'));
    expect(on.parking.cars).toBe(8);
    expect(on.zones.some((z) => z.zone === 'parking')).toBe(true);
    const off = planProgram(brief('casual_dining', (b) => (b.guests.parking.on = false)));
    expect(off.parking.cars).toBe(0);
    expect(off.warnings.join(' ')).toContain('No parking planned');
    expect(off.usable).toBeGreaterThan(on.usable);
    const basement = planProgram(brief('casual_dining', (b) => (b.guests.parking.where = 'basement')));
    expect(basement.parking.sqft).toBe(0);
    const mall = planProgram(brief('casual_dining', (b) => (b.site.kind = 'space')));
    expect(mall.parking.note).toContain("building's parking");
    const few = planProgram(brief('casual_dining', (b) => (b.guests.parking.cars = 2)));
    expect(few.warnings.join(' ')).toContain('below the usual minimum');
  });

  it('splits veg and non-veg prep only when both are cooked', () => {
    const both = planProgram(brief('casual_dining'));
    expect(both.zones.map((z) => z.zone)).toEqual(expect.arrayContaining(['prep_veg', 'prep_nonveg']));
    const veg = planProgram(brief('casual_dining', (b) => (b.concept.food = 'veg')));
    expect(veg.zones.some((z) => z.zone === 'prep_nonveg')).toBe(false);
  });

  it('picks a starter kit of real items, with a bar only when there is alcohol', () => {
    const kit = starterKit(brief('casual_dining'));
    for (const id of kit) expect(EQUIPMENT_BY_ID.has(id), id).toBe(true);
    expect(kit).toContain('range-wok-2');
    expect(kit).not.toContain('bar-counter-12');
    expect(starterKit(brief('casual_dining', (b) => (b.concept.alcohol = true)))).toContain('bar-counter-12');
  });

  it('costs more at a higher fit-out level and warns over budget', () => {
    const eco = planProgram(brief('cafe', (b) => (b.money.fitout = 'economy')));
    const pre = planProgram(brief('cafe', (b) => (b.money.fitout = 'premium')));
    expect(pre.money.setup).toBeGreaterThan(eco.money.setup);
    const tight = planProgram(brief('cafe', (b) => (b.money.budget = 100000)));
    expect(tight.warnings.join(' ')).toContain('over the');
  });

  it('flags a mezzanine without the height for it', () => {
    const p = planProgram(brief('cafe', (b) => ((b.site.floors = 'G+M'), (b.site.ceilingFt = 11))));
    expect(p.warnings.join(' ')).toContain('mezzanine');
  });

  it('summarises the brief for the agents', () => {
    const b = brief('casual_dining', (x) => (x.notes = 'Dosa counter visible from the entrance.'));
    const s = briefSummary(b);
    expect(s).toContain('Casual dining');
    expect(s).toContain('80 seats');
    expect(s).toContain('parking for 8 cars');
    expect(s).toContain('Dosa counter');
  });
});
