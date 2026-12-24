import { describe, expect, it } from 'vitest';
import { planVenue } from '../venue/furnish';
import { venueScene } from '../venue/scene';
import { defaultBrief, type VenueType } from '../venue/types';
import { cannotHide, drawOrder, makeOrbit, mix, nextQuarter, orbitBox } from './orbit';

describe('the turning camera', () => {
  it('matches the four fixed views at the quarter turns', () => {
    // The iso engine's own formula: u to the camera's right, w away from it.
    const [W, D] = [70, 100];
    const local: ((x: number, y: number) => [number, number])[] = [(x, y) => [W - x, D - y], (x, y) => [D - y, x], (x, y) => [x, y], (x, y) => [y, W - x]];
    local.forEach((uv, i) => {
      const o = makeOrbit(W, D, i * 90);
      const old = (x: number, y: number, z: number) => {
        const [u, v] = uv(x, y);
        return [(u - v) * Math.cos(Math.PI / 6), (u + v) * 0.7 - z * 0.92];
      };
      const [mx, my] = old(W / 2, D / 2, 0);
      for (const [x, y, z] of [[0, 0, 0], [70, 0, 0], [70, 100, 5], [12, 44, 9]]) {
        expect(o.at(x, y, z)[0]).toBeCloseTo(old(x, y, z)[0] - mx, 1);
        expect(o.at(x, y, z)[1]).toBeCloseTo(old(x, y, z)[1] - my, 1);
      }
    });
  });

  it('never draws a piece over one that should hide it, from any side', () => {
    for (const v of ['cafe', 'qsr', 'casual_dining', 'cloud_kitchen', 'fine_dining', 'bar', 'banquet', 'food_court'] as VenueType[]) {
      const { layout, furnished } = planVenue(defaultBrief(v));
      const { blocks } = venueScene(layout, furnished, 0);
      for (const near of [{ x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }] as const) {
        const order = drawOrder(blocks, near);
        expect(order.length).toBe(blocks.length);
        let wrong = 0;
        for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (cannotHide(order[j], order[i], near) && !cannotHide(order[i], order[j], near)) wrong++;
        expect(wrong, `${v} ${near.x} ${near.y}`).toBe(0);
      }
    }
  });

  it('keeps the plan inside the drawing at every angle', () => {
    const [x, y, w, h] = orbitBox(30, 90, [{ x: -6, y: -9, w: 42, h: 8 }], 12);
    for (let t = 0; t < 360; t += 7)
      for (const [cx, cy, z] of [[0, 0, 12], [30, 90, 0], [30, 0, 12], [0, 90, 0], [-6, -9, 0]]) {
        const [px, py] = makeOrbit(30, 90, t).at(cx, cy, z);
        expect(px).toBeGreaterThanOrEqual(x);
        expect(px).toBeLessThanOrEqual(x + w);
        expect(py).toBeGreaterThanOrEqual(y);
        expect(py).toBeLessThanOrEqual(y + h);
      }
  });

  it('steps to the next clean view and mixes colours', () => {
    expect([nextQuarter(0, 1), nextQuarter(0, -1), nextQuarter(40, 1), nextQuarter(40, -1), nextQuarter(-10, 1)].map((n) => n + 0)).toEqual([90, -90, 90, 0, 0]);
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});
