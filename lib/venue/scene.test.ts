import { describe, expect, it } from 'vitest';
import { planVenue } from './furnish';
import { crewAt, venueScene, WALL_H } from './scene';
import { defaultBrief, type VenueType } from './types';

const FIRST: VenueType[] = ['cafe', 'qsr', 'casual_dining', 'cloud_kitchen'];

describe('the venue in 3D, built by the agents', () => {
  it('has a step for every item each agent places, and each item appears only when its agent gets there', () => {
    for (const v of FIRST) {
      const { layout, furnished } = planVenue(defaultBrief(v));
      const s = venueScene(layout, furnished, 0);
      const ground = furnished.items.filter((i) => !i.floor);
      expect(s.steps.filter((x) => x.crew === 'equipment').length, v).toBe(ground.filter((i) => i.kind === 'equipment').length);
      expect(s.steps.filter((x) => x.crew === 'seating').length, v).toBe(ground.filter((i) => i.kind === 'table' || i.kind === 'stool').length);
      expect(s.steps.filter((x) => x.crew === 'parking').length, v).toBe(ground.filter((i) => i.kind === 'car' || i.kind === 'bike').length);
      for (const it of ground.filter((i) => i.kind === 'equipment')) {
        const step = s.steps.find((x) => x.key === `equipment-${it.id}`)!;
        const block = s.blocks.find((b) => b.key === `e-${it.id}`)!;
        expect(block.start!, `${v}: ${it.name}`).toBeGreaterThan(step.at);
        expect(block.z1, it.name).toBeGreaterThan(0);
      }
      expect(s.duration, v).toBeLessThan(9);
    }
  });

  it('hangs the hood over the cooking line, above the walls', () => {
    const { layout, furnished } = planVenue(defaultBrief('casual_dining'));
    const s = venueScene(layout, furnished, 0);
    const hoods = s.blocks.filter((b) => b.key.startsWith('hood'));
    expect(hoods.length).toBe(furnished.hoods.length);
    for (const h of hoods) expect(h.z0).toBeGreaterThan(WALL_H);
    const lastBurner = Math.max(...s.steps.filter((x) => furnished.items.find((i) => `equipment-${i.id}` === x.key)?.hood).map((x) => x.at));
    for (const h of hoods) expect(h.start!).toBeGreaterThan(lastBurner);
  });

  it('leaves the guest door open in the shop front and glazes it', () => {
    const { layout, furnished } = planVenue(defaultBrief('cafe'));
    const s = venueScene(layout, furnished, 0);
    const door = layout.doors.find((d) => d.kind === 'guest')!;
    const walls = s.blocks.filter((b) => b.key.startsWith('w'));
    const inDoor = walls.filter((b) => Math.abs(b.r.y + b.r.h / 2 - door.y) < 0.5 && Math.abs(b.r.x + b.r.w / 2 - door.x) < door.width / 2 - 0.3);
    expect(inDoor).toEqual([]);
    expect(walls.some((b) => b.key.endsWith('g'))).toBe(true);
  });

  it('moves each agent from item to item, and stops when done', () => {
    const { layout, furnished } = planVenue(defaultBrief('qsr'));
    const s = venueScene(layout, furnished, 0);
    const mid = crewAt(s, 'equipment', 2)!;
    expect(mid.done).toBe(false);
    expect(mid.i).toBeGreaterThan(0);
    expect(crewAt(s, 'equipment', s.duration)!.done).toBe(true);
    expect(crewAt(s, 'parking', 2)).toBeNull(); // a space in a building has no parking to place
  });

  it('builds the upper floor with its tables and no kitchen', () => {
    const b = structuredClone(defaultBrief('cafe'));
    b.site.floors = 'G+1';
    const { layout, furnished } = planVenue(b);
    const s = venueScene(layout, furnished, 1);
    expect(s.steps.some((x) => x.crew === 'equipment')).toBe(false);
    expect(s.steps.filter((x) => x.crew === 'seating').length).toBe(furnished.items.filter((i) => i.floor && i.kind === 'table').length);
    expect(s.labels.map((l) => l.text)).toContain('STAIR');
  });
});
