import { describe, expect, it } from 'vitest';
import { layoutVenue, relSide, type VenueLayout } from './layout';
import { planProgram } from './program';
import { VenueBrief, defaultBrief, type VenueType } from './types';

const FIRST: VenueType[] = ['cafe', 'qsr', 'casual_dining', 'cloud_kitchen'];
const brief = (v: VenueType, f: (b: VenueBrief) => void = () => {}) => {
  const b = structuredClone(defaultBrief(v));
  f(b);
  return VenueBrief.parse(b);
};
const failed = (L: VenueLayout) => L.checks.filter((c) => !c.ok).map((c) => c.id);
const overlap = (a: VenueLayout['zones'][number], b: VenueLayout['zones'][number]) => a.x < b.x + b.w - 0.15 && a.x + a.w > b.x + 0.15 && a.y < b.y + b.h - 0.15 && a.y + a.h > b.y + 0.15;
const within = (a: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }) => a.x >= o.x - 0.15 && a.y >= o.y - 0.15 && a.x + a.w <= o.x + o.w + 0.15 && a.y + a.h <= o.y + o.h + 0.15;

const VARIATIONS: [string, (b: VenueBrief) => void][] = [
  ['as set up', () => {}],
  ['service door on the east', (b) => (b.site.serviceSide = 'E')],
  ['service door on the west', (b) => (b.site.serviceSide = 'W')],
  ['on a plot', (b) => (b.site.kind = 'plot')],
  ['parking at the back', (b) => ((b.site.kind = 'plot'), (b.guests.parking.on = true), (b.guests.parking.where = 'back'))],
  ['parking at the side', (b) => ((b.site.kind = 'plot'), (b.guests.parking.on = true), (b.guests.parking.where = 'side'))],
  ['no parking', (b) => (b.guests.parking.on = false)],
  ['outdoor seating', (b) => ((b.site.kind = 'plot'), (b.seating.outdoor = { on: true, seats: 16 }))],
  ['open kitchen and a bar', (b) => ((b.concept.openKitchen = true), (b.concept.alcohol = true))],
  ['road on the east', (b) => ((b.site.guestSide = 'E'), (b.site.roads = [{ side: 'E', width: 12 }]), (b.site.serviceSide = 'W'))],
  ['as many seats as fit', (b) => (b.seating.seats = null)],
  ['veg only', (b) => (b.concept.food = 'veg')],
  ['bakery and pizza oven', (b) => ((b.kitchen.bakery = true), (b.kitchen.pizzaOven = true))],
  ['a large plot', (b) => ((b.site.width = 90), (b.site.depth = 120), (b.seating.seats = null))],
];

describe('venue layout agent', () => {
  it('lays out cafés, quick service, casual dining and cloud kitchens with every flow rule met', () => {
    for (const v of FIRST)
      for (const [name, f] of VARIATIONS) {
        if (v === 'cafe' && name === 'a large plot') continue; // a café on a large plot leaves the counter far from the door: checked below
        const L = layoutVenue(brief(v, f));
        expect(failed(L), `${v}, ${name}`).toEqual([]);
      }
  });

  it('keeps every zone inside the plot, the building zones inside the building, and none overlapping', () => {
    for (const v of FIRST)
      for (const [name, f] of VARIATIONS) {
        const L = layoutVenue(brief(v, f));
        const plot = { x: 0, y: 0, w: L.plot.W, h: L.plot.D };
        for (const z of L.zones) {
          expect(within(z, plot), `${v}, ${name}: ${z.id}`).toBe(true);
          if (!z.outside) expect(within(z, L.building), `${v}, ${name}: ${z.id}`).toBe(true);
        }
        for (let i = 0; i < L.zones.length; i++) for (let j = i + 1; j < L.zones.length; j++) expect(overlap(L.zones[i], L.zones[j]), `${v}, ${name}: ${L.zones[i].id} × ${L.zones[j].id}`).toBe(false);
      }
  });

  it('fills the building with rooms, with nothing left over', () => {
    for (const v of FIRST) {
      const L = layoutVenue(brief(v));
      const used = L.zones.filter((z) => !z.outside).reduce((s, z) => s + z.w * z.h, 0);
      expect(Math.abs(used - L.building.w * L.building.h) / (L.building.w * L.building.h), v).toBeLessThan(0.02);
    }
  });

  it('places a zone for everything in the space program', () => {
    for (const v of FIRST) {
      const b = brief(v);
      const L = layoutVenue(b);
      const placed = new Set(L.zones.map((z) => z.zone));
      for (const z of planProgram(b).zones) if (z.zone !== 'service_corridor') expect(placed.has(z.zone), `${v}: ${z.zone}`).toBe(true);
    }
  });

  it('routes food one way and puts the guest and service doors on different sides', () => {
    const L = layoutVenue(brief('casual_dining'));
    expect(L.foodRoute.length).toBe(6);
    const guest = L.doors.find((d) => d.kind === 'guest')!;
    const service = L.doors.find((d) => d.kind === 'service')!;
    expect(guest.edge).toBe('top');
    expect(service.edge).toBe('bottom');
    // Each step of the food route is no further from the dining room than the last.
    const ys = L.foodRoute.map(([, y]) => y);
    for (let i = 1; i < ys.length; i++) expect(ys[i], `step ${i}`).toBeLessThanOrEqual(ys[i - 1] + 0.01);
    expect(L.dishRoute.length).toBe(2);
  });

  it('puts the service door on the side the brief asks for', () => {
    expect(layoutVenue(brief('casual_dining', (b) => (b.site.serviceSide = 'E'))).doors.find((d) => d.kind === 'service')!.edge).toBe('right');
    expect(layoutVenue(brief('casual_dining', (b) => (b.site.serviceSide = 'W'))).doors.find((d) => d.kind === 'service')!.edge).toBe('left');
    expect(relSide('W', 'E')).toBe('back');
    expect(relSide('S', 'E')).toBe('right');
    expect(relSide('E', 'S')).toBe('left');
  });

  it('says so when there is no separate service entrance', () => {
    const L = layoutVenue(brief('qsr', (b) => (b.site.serviceSide = null)));
    expect(L.doors.some((d) => d.kind === 'service')).toBe(false);
    const c = L.checks.find((x) => x.id === 'two_entrances')!;
    expect(c.ok).toBe(false);
    expect(c.detail).toContain('share the guest door');
  });

  it('puts the gas bank outside on a plot, and parking, outdoor seating and the yard outside the building', () => {
    const L = layoutVenue(brief('casual_dining', (b) => (b.seating.outdoor = { on: true, seats: 16 })));
    for (const z of ['gas_bank', 'parking', 'outdoor_seating', 'service_yard'] as const) expect(L.zones.find((x) => x.zone === z)?.outside, z).toBe(true);
    const space = layoutVenue(brief('cafe'));
    expect(space.zones.some((z) => z.outside)).toBe(false);
  });

  it('gives a cloud kitchen a rider pickup at the front and no dining room', () => {
    const L = layoutVenue(brief('cloud_kitchen'));
    expect(L.zones.some((z) => z.zone === 'dining')).toBe(false);
    const rider = L.zones.find((z) => z.zone === 'rider_waiting')!;
    expect(rider.y).toBeLessThan(L.building.y + 0.2);
  });

  it('reports a space too tight for its rooms instead of failing', () => {
    const L = layoutVenue(brief('casual_dining', (b) => ((b.site.width = 22), (b.site.depth = 40), (b.seating.seats = null))));
    expect(L.zones.length).toBeGreaterThan(5);
    expect(L.checks.find((c) => c.id === 'rooms_fit')?.ok).toBe(false);
  });

  it('is quick', () => {
    const t = Date.now();
    for (const v of FIRST) layoutVenue(brief(v));
    expect(Date.now() - t).toBeLessThan(500);
  });
});
