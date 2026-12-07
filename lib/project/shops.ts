import { SQFT_PER_M2, type Box, type ProjectRules, type Shops } from './types';

/**
 * The shopping block in its own frame: x along the road, y away from it, shop
 * fronts at y = 0. One row of shops faces the road with a service corridor behind;
 * an anchor store takes one end of the ground floor; with upper floors, a core
 * (stair, lift, toilets) sits in the middle of the row.
 */

export const SHOP_CORRIDOR = 2.5; // m, service corridor behind the shops
export const SHOP_CORE_W = 7; // m, stair, lift and toilets
export const SHOP_LOT_DEPTH = 11; // m, one row of 5 m bays and a 6 m aisle
export const SHOP_FLOOR_H = 4.5; // m, retail floor to floor
const CARPET_TO_BUILT = 1.1; // shops have few inner walls

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface ShopPlan {
  length: number;
  depth: number;
  shopDepth: number;
  floors: number;
  corridor: Box;
  core?: Box;
  ground: { box: Box; label: string; carpet: number; anchor?: boolean }[];
  upper: { box: Box; label: string; carpet: number }[];
  grossM2: number;
  carpetSqft: number;
  shops: number;
}

/** Shop depth from the largest shop: deep enough to be useful, not so deep the back is dark. */
export const shopDepthFor = (s: Shops) => (s.maxShop > 1200 || s.anchor > 0 ? 14 : s.maxShop > 600 ? 12 : 10);

/** Lay out a block of about `targetM2` gross over `s.floors` floors, no longer than `maxLength`. */
export function makeShopBlock(targetM2: number, maxLength: number, s: Shops): ShopPlan | null {
  const shopDepth = shopDepthFor(s);
  const depth = shopDepth + SHOP_CORRIDOR;
  const floors = s.floors;
  const length = r2(Math.min(maxLength, Math.max(18, targetM2 / (floors * depth))));
  if (length < 18) return null;
  const core = floors > 1 ? { x: r2(length / 2 - SHOP_CORE_W / 2), y: 0, w: SHOP_CORE_W, h: r2(depth) } : undefined;
  const widthOf = (sqft: number) => (sqft * CARPET_TO_BUILT) / SQFT_PER_M2 / shopDepth;
  const carpetOf = (w: number) => Math.round(((w * shopDepth) / CARPET_TO_BUILT) * SQFT_PER_M2);
  const sizes = s.maxShop > s.minShop ? [s.minShop, (s.minShop + s.maxShop) / 2, s.maxShop] : [s.minShop];

  // Fill a stretch of the row with shops cycling through the sizes; the last one takes what is left.
  const fill = (x0: number, x1: number, prefix: string, start: number) => {
    const out: { box: Box; label: string; carpet: number }[] = [];
    let x = x0;
    let i = 0;
    const minW = widthOf(s.minShop);
    while (x1 - x >= minW * 0.6) {
      let w = widthOf(sizes[i % sizes.length]);
      if (x1 - x - w < minW * 0.6) w = x1 - x; // absorb a sliver at the end
      out.push({ box: { x: r2(x), y: 0, w: r2(w), h: shopDepth }, label: `${prefix}-${String(start + out.length + 1).padStart(2, '0')}`, carpet: carpetOf(w) });
      x += w;
      i++;
    }
    return out;
  };
  const stretches = core ? [[0, core.x], [core.x + core.w, length]] : [[0, length]];

  const ground: ShopPlan['ground'] = [];
  let anchorEnd = 0;
  if (s.anchor > 0) {
    const w = Math.min(widthOf(s.anchor), (core ? core.x : length) * 0.8);
    if (w >= 8) {
      ground.push({ box: { x: 0, y: 0, w: r2(w), h: shopDepth }, label: 'Anchor store', carpet: carpetOf(w), anchor: true });
      anchorEnd = w;
    }
  }
  for (const [a, b] of stretches) {
    const from = Math.max(a, anchorEnd);
    if (b - from > 1) ground.push(...fill(from, b, 'G', ground.filter((g) => !g.anchor).length));
  }
  const upper: ShopPlan['upper'] = [];
  for (const [a, b] of stretches) upper.push(...fill(a, b, 'F', upper.length));

  const carpetSqft = ground.reduce((t, g) => t + g.carpet, 0) + upper.reduce((t, u) => t + u.carpet, 0) * (floors - 1);
  return {
    length,
    depth: r2(depth),
    shopDepth,
    floors,
    corridor: { x: 0, y: shopDepth, w: length, h: SHOP_CORRIDOR },
    core,
    ground,
    upper: floors > 1 ? upper : [],
    grossM2: r2(length * depth * floors),
    carpetSqft,
    shops: ground.length + (floors > 1 ? upper.length * (floors - 1) : 0),
  };
}

/** Car spaces the shops need. */
export const shopEcs = (grossM2: number, rules: ProjectRules) => Math.ceil((grossM2 / 100) * (rules.shopEcsPer100 ?? 2));
