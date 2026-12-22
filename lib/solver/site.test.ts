import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../agents/heuristic';
import { applyAdjustments, requirementsToConstraints } from './constraints';
import { computeSite } from './site';
import { Adjustments } from '../schema';

const lawnOf = (c: ReturnType<typeof requirementsToConstraints>) =>
  computeSite(c).open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0);
const bigger = (f: number): Adjustments => Adjustments.parse({ lawnFactor: f });

describe('refine: a bigger lawn', () => {
  // A 30x40 east-facing plot with parking: the small lawn (80 sq ft) fits easily, 200 does not.
  const base = { plot: { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 }, vastu: 'off' as const };
  const c = requirementsToConstraints(parseHeuristic('30x40 east-facing 2BHK, 1 car parking, small lawn', base));

  it('never draws a smaller lawn, even when the factor asks for more than fits', () => {
    // Also with the lawn kept apart from the parking, as on the live site: 80 -> 63 sq ft before the fix.
    for (const cc of [c, { ...c, parkingSeparateFromLawn: true }]) {
      const before = lawnOf(cc);
      for (const f of [1.2, 1.5, 2, 2.5, 3]) {
        const after = lawnOf(applyAdjustments(cc, bigger(f)));
        expect(after, `x${f}, separate=${!!cc.parkingSeparateFromLawn}`).toBeGreaterThan(before);
      }
    }
  });

  it('settles on the largest lawn that fits and says so', () => {
    const big = applyAdjustments(c, bigger(2.5)); // 80 -> 200 asked, as the live model did
    expect(lawnOf(big)).toBeGreaterThanOrEqual(big.lawnArea - 1);
    expect(computeSite(big).issues.some((i) => i.code === 'lawn-reduced')).toBe(false);
    expect(big.notes.some((n) => /most this plot allows/.test(n))).toBe(true);
  });
});
