import { describe, expect, it } from 'vitest';
import { CUISINE_STATIONS, EQUIP_GROUPS, EQUIPMENT, EQUIPMENT_BY_ID, suits } from './equipment';
import { CUISINES, VENUE_TYPES, VENUES, VenueBrief, ZONES, defaultBrief } from './types';

describe('venue briefs', () => {
  it('gives every venue type a valid default brief', () => {
    for (const v of VENUE_TYPES) {
      const b = defaultBrief(v);
      expect(() => VenueBrief.parse(b), v).not.toThrow();
      expect(b.concept.venue).toBe(v);
    }
  });

  it('has no dining room in a cloud kitchen, and seats everywhere that dines', () => {
    expect(defaultBrief('cloud_kitchen').seating.seats).toBe(0);
    expect(defaultBrief('cloud_kitchen').concept.service).toBe('delivery');
    for (const v of VENUE_TYPES.filter((x) => VENUES[x].sqftPerSeat[0] > 0)) expect(defaultBrief(v).seating.seats, v).toBeGreaterThan(0);
  });

  it('keeps seating mixes at 100% wherever there is a dining room', () => {
    for (const v of VENUE_TYPES) {
      const m = defaultBrief(v).seating.mix;
      const total = Object.values(m).reduce((s, n) => s + n, 0);
      expect(total, v).toBe(VENUES[v].sqftPerSeat[0] > 0 ? 100 : 0);
    }
  });

  it('starts with cafés, quick service, casual dining and cloud kitchens', () => {
    expect(VENUE_TYPES.filter((v) => VENUES[v].first)).toEqual(['cafe', 'qsr', 'casual_dining', 'cloud_kitchen']);
  });
});

describe('equipment inventory', () => {
  it('has about 200 items with unique ids', () => {
    const ids = EQUIPMENT.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(EQUIPMENT.length).toBeGreaterThanOrEqual(200);
  });

  it('fills every group', () => {
    for (const g of EQUIP_GROUPS) expect(EQUIPMENT.filter((x) => x.group === g).length, g).toBeGreaterThanOrEqual(8);
  });

  it('has sensible sizes, prices and zones', () => {
    for (const x of EQUIPMENT) {
      expect(x.w > 0 && x.d > 0 && x.w <= 16 && x.d <= 12, x.id).toBe(true);
      expect(x.clear, x.id).toBeGreaterThanOrEqual(0);
      expect(x.cost[0] <= x.cost[1] && x.cost[1] <= x.cost[2], x.id).toBe(true);
      expect(ZONES[x.zone], x.id).toBeDefined();
    }
  });

  it('puts every cooking-line item under a hood, fuelled by gas or power', () => {
    for (const x of EQUIPMENT.filter((i) => i.spot === 'hood_line')) {
      expect(x.hood, x.id).toBe(true);
      // A clay tandoor and a wood-fired oven burn charcoal or wood.
      if (!['tandoor-clay', 'pizza-wood'].includes(x.id)) expect((x.gasKw ?? 0) + (x.powerKw ?? 0), x.id).toBeGreaterThan(0);
    }
  });

  it('gives powered items a supply phase, and water-fed items a drain where they spill', () => {
    for (const x of EQUIPMENT) if (x.powerKw) expect([1, 3], x.id).toContain(x.phase);
    for (const x of EQUIPMENT.filter((i) => i.group === 'Washing' && i.water)) expect(x.drain, x.id).toBe(true);
  });

  it('gives tables their seats', () => {
    const tables = EQUIPMENT.filter((x) => x.group === 'Seating' && /table|booth|banquette|ledge|lounge/i.test(x.name) && !/staff/i.test(x.name));
    for (const t of tables) expect(t.seats, t.id).toBeGreaterThan(0);
  });

  it('equips every cuisine with real items that suit it', () => {
    for (const c of CUISINES) {
      expect(CUISINE_STATIONS[c].length, c).toBeGreaterThan(0);
      for (const id of CUISINE_STATIONS[c]) {
        const x = EQUIPMENT_BY_ID.get(id);
        expect(x, `${c}: ${id}`).toBeDefined();
        expect(!x!.cuisines || x!.cuisines.includes(c), `${c}: ${id}`).toBe(true);
      }
    }
  });

  it('filters by venue and menu', () => {
    const wok = EQUIPMENT_BY_ID.get('range-wok-2')!;
    expect(suits(wok, 'casual_dining', ['chinese'])).toBe(true);
    expect(suits(wok, 'casual_dining', ['south_indian'])).toBe(false);
    expect(suits(EQUIPMENT_BY_ID.get('round-10')!, 'cafe', ['cafe'])).toBe(false);
  });
});
