import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES } from './items';

describe('decor catalog', () => {
  it('is large, with unique ids', () => {
    const ids = CATALOG.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CATALOG.length).toBeGreaterThanOrEqual(250);
  });

  it('fills every group, and every item is in a known group', () => {
    for (const c of CATALOG) expect(CATEGORIES).toContain(c.category);
    for (const g of CATEGORIES) expect(CATALOG.filter((c) => c.category === g).length).toBeGreaterThanOrEqual(5);
  });

  it('has sensible sizes and placement rules', () => {
    for (const c of CATALOG) {
      // Rugs laid under a piece take that piece's size (0 x 0 here).
      if (c.spot !== 'under') expect(c.w > 0 && c.h > 0 && c.w <= 8 && c.h <= 8, c.id).toBe(true);
      if (['under', 'on', 'beside'].includes(c.spot)) expect(c.anchor?.length, c.id).toBeGreaterThan(0);
      if (c.spot === 'yard') expect(c.rooms, c.id).toEqual(['lawn']);
    }
  });
});
