import { describe, expect, it } from 'vitest';
import { explainVenue } from './explain';
import { planVenue } from './furnish';
import { defaultBrief } from './types';

describe('the explainer', () => {
  it('says what was planned, in numbers that match the plan', () => {
    const b = defaultBrief('casual_dining');
    const p = planVenue(b);
    const e = explainVenue(b, p);
    expect(e.summary).toContain(`${p.furnished.seats.placed} seats`);
    expect(e.summary).toContain('under');
    expect(e.risks.length).toBeGreaterThan(0);
  });

  it('explains a seat shortfall and lists the failed checks', () => {
    const b = structuredClone(defaultBrief('cafe'));
    b.seating.seats = 120;
    b.guests.parking.on = false;
    b.site.kind = 'plot';
    const p = planVenue(b);
    const e = explainVenue(b, p, ['veg only']);
    expect(e.tradeoffs.join(' ')).toContain('120 seats were asked for');
    expect(e.tradeoffs[0]).toBe('From your notes: veg only.');
    for (const c of [...p.layout.checks, ...p.furnished.checks].filter((x) => !x.ok)) expect(e.risks.some((r) => r.startsWith(c.label))).toBe(true);
  });

  it('explains a delivery kitchen without seats', () => {
    const b = defaultBrief('cloud_kitchen');
    expect(explainVenue(b, planVenue(b)).summary).toContain('pickup counter');
  });
});
