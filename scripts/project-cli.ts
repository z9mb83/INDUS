import { solveProject } from '../lib/project/massing';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA, fmtInr } from '../lib/project/regs';
import type { ProjectInput } from '../lib/project/types';

/** Quick look at the builder-mode solver: npx tsx scripts/project-cli.ts [width m] [depth m] [counts] */
const [w = '150', d = '135', mode = 'share'] = process.argv.slice(2);
const input: ProjectInput = {
  land: { width: +w, depth: +d, roads: [{ side: 'N', width: 18 }] },
  flats: mode === 'count' ? [
    { id: '2bhk', label: '2BHK', bhk: 2, carpet: 1050, count: 240 },
    { id: '3bhk', label: '3BHK', bhk: 3, carpet: 1450, count: 160 },
  ] : DEFAULT_FLATS,
  amenities: DEFAULT_AMENITIES,
  parking: 'stilt+basement',
  rules: GENERIC_INDIA,
  money: DEFAULT_MONEY,
};
const t0 = performance.now();
const res = solveProject(input);
console.log(`solved in ${Math.round(performance.now() - t0)} ms`);
for (const l of res) {
  const a = l.areas;
  console.log(`\n${l.name}: ${l.strategy}  score ${l.scores.overall} (mix ${l.scores.mix} fsi ${l.scores.fsi} profit ${l.scores.profit} open ${l.scores.open})`);
  console.log(`  flats ${a.totalFlats}: ${a.flats.map((f) => `${f.built}×${f.label}`).join(', ')}  FSI ${(a.proposedFsiM2 / a.landM2).toFixed(2)}  coverage ${(a.coveragePct * 100).toFixed(0)}%  parking ${a.ecsProvided}/${a.ecsRequired} (${a.basementLevels} bsmt)`);
  console.log(`  plate ${l.towers[0].plate.length}×${l.towers[0].plate.depth} m eff ${l.towers[0].plate.efficiency}  lifts ${l.towers[0].plate.core.lifts}`);
  console.log(`  cost ${fmtInr(l.money.totalCost)} revenue ${fmtInr(l.money.revenue)} profit ${fmtInr(l.money.profit)} (${(l.money.margin * 100).toFixed(1)}%) break-even ₹${Math.round(l.money.breakEvenRate)}/sq ft`);
  for (const c of l.checks.filter((c) => !c.ok)) console.log(`  ✕ ${c.label}: ${c.detail}`);
}
