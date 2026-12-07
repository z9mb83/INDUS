import { SQFT_PER_M2, type AreaStatement, type Money, type MoneyStatement } from './types';

/** Cost, revenue and profit from the area statement and the builder's own rates. */
export function computeMoney(a: AreaStatement, m: Money, clubM2: number, ecsSold: number): MoneyStatement {
  const sq = (m2: number) => m2 * SQFT_PER_M2;
  const landSqft = sq(a.landM2);
  const towerM2 = a.builtUpM2 - clubM2;
  const breakdown = [
    { label: 'Towers', amount: sq(towerM2) * m.buildRate },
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
  const at = (rate: number) => {
    const revenue = a.saleableSqft * rate + parkingRevenue;
    const profit = revenue - totalCost;
    return { revenue, profit, margin: revenue > 0 ? profit / revenue : 0 };
  };
  const base = at(m.saleRate);
  return {
    land,
    construction,
    breakdown,
    premiumFsi,
    approvals,
    soft,
    totalCost,
    revenue: base.revenue,
    flatRevenue: a.saleableSqft * m.saleRate,
    parkingRevenue,
    profit: base.profit,
    margin: base.margin,
    costPerSqft: a.saleableSqft > 0 ? totalCost / a.saleableSqft : 0,
    breakEvenRate: a.saleableSqft > 0 ? Math.max(0, (totalCost - parkingRevenue) / a.saleableSqft) : 0,
    sensitivity: [-0.1, 0, 0.1].map((d) => {
      const r = at(m.saleRate * (1 + d));
      return { label: d === 0 ? 'Your rate' : `${d > 0 ? '+' : '−'}10%`, saleRate: m.saleRate * (1 + d), profit: r.profit, margin: r.margin };
    }),
  };
}
