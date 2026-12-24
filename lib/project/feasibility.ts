import { SQFT_PER_M2, type AreaStatement, type Money, type MoneyStatement } from './types';

export interface MoneyExtras {
  suitePremiumPct?: number; // suites sell this much above the flats' rate
  shopSaleRate?: number; // per sq ft saleable
  shopBuildRate?: number; // per sq ft built-up
}

/**
 * Cost, revenue and profit from the area statement and the builder's own rates.
 * Residential saleable area (flats and suites) sells at the flat rate, suites at a
 * premium on it; shops sell at their own rate. The ±10% rows move every sale price.
 */
export function computeMoney(a: AreaStatement, m: Money, clubM2: number, ecsSold: number, x: MoneyExtras = {}): MoneyStatement {
  const sq = (m2: number) => m2 * SQFT_PER_M2;
  const landSqft = sq(a.landM2);
  const shopM2 = a.commercial?.grossM2 ?? 0;
  const towerM2 = a.builtUpM2 - clubM2 - shopM2;
  const breakdown = [
    { label: 'Towers', amount: sq(towerM2) * m.buildRate },
    { label: 'Balconies', amount: (a.balconySqft ?? 0) * m.buildRate },
    { label: 'Shopping block', amount: sq(shopM2) * (x.shopBuildRate ?? m.buildRate) },
    { label: 'Clubhouse', amount: sq(clubM2) * m.clubRate },
    { label: 'Basement & stilt parking', amount: sq(a.basementM2 + a.stiltM2) * m.basementRate },
    { label: 'Roads, landscape & services', amount: landSqft * m.siteRate },
  ].filter((b) => b.amount > 0);
  const construction = breakdown.reduce((s, b) => s + b.amount, 0);
  const land = landSqft * m.landRate;
  const premiumFsi = sq(a.premiumUsedM2) * m.premiumRate;
  const approvals = (construction * m.approvalsPct) / 100;
  const soft = (construction * m.softPct) / 100;
  const totalCost = land + construction + premiumFsi + approvals + soft;
  const parkingRevenue = ecsSold * m.parkingPrice;

  const suiteSal = a.suites?.saleableSqft ?? 0;
  const flatSal = a.saleableSqft - suiteSal;
  const suiteK = 1 + (x.suitePremiumPct ?? 0) / 100;
  const shopSal = a.commercial?.saleableSqft ?? 0;
  const shopRate = x.shopSaleRate ?? 0;
  // Residential revenue per rupee of the flat rate.
  const resPerRate = flatSal + suiteSal * suiteK;

  const at = (f: number) => {
    const res = resPerRate * m.saleRate * f;
    const shop = shopSal * shopRate * f;
    const revenue = res + shop + parkingRevenue;
    const profit = revenue - totalCost;
    return { res, shop, revenue, profit, margin: revenue > 0 ? profit / revenue : 0 };
  };
  const base = at(1);
  return {
    land,
    construction,
    breakdown,
    premiumFsi,
    approvals,
    soft,
    totalCost,
    revenue: base.revenue,
    flatRevenue: base.res,
    shopRevenue: base.shop,
    parkingRevenue,
    profit: base.profit,
    margin: base.margin,
    costPerSqft: a.saleableSqft + shopSal > 0 ? totalCost / (a.saleableSqft + shopSal) : 0,
    // The flat rate at which profit is zero, with suites and shops at their usual prices.
    breakEvenRate: resPerRate > 0 ? Math.max(0, (totalCost - parkingRevenue - base.shop) / resPerRate) : 0,
    sensitivity: [-0.1, 0, 0.1].map((d) => {
      const r = at(1 + d);
      return { label: d === 0 ? 'Your rates' : `${d > 0 ? '+' : '−'}10%`, saleRate: m.saleRate * (1 + d), profit: r.profit, margin: r.margin };
    }),
  };
}
