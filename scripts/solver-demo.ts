// Prints solver output for a prompt without any LLM: npx tsx scripts/solver-demo.ts "30x40 east facing 3BHK"
import { parseHeuristic } from '../lib/agents/heuristic';
import { requirementsToConstraints } from '../lib/solver/constraints';
import { solve } from '../lib/solver/layout';

const prompt = process.argv.slice(2).join(' ') || '30x40 east facing 2BHK, kitchen in southeast, bigger lawn';
const req = parseHeuristic(prompt, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' });
const c = requirementsToConstraints(req);
for (const l of solve(c)) {
  console.log(`\n${l.name} (${l.strategy}) scores ${JSON.stringify(l.scores)}`);
  console.log(`building ${JSON.stringify(l.building)} open ${l.open.map((o) => `${o.kind}:${Math.round(o.area)}`).join(' ')}`);
  for (const f of l.floors) {
    console.log(` floor ${f.level}: doors ${f.doors.length}`);
    for (const r of f.rooms)
      console.log(`  ${r.label.padEnd(26)} ${r.w.toFixed(1)}x${r.h.toFixed(1)} = ${Math.round(r.area)} sqft  want ${r.direction ?? '-'} got ${r.actualDirection}`);
  }
  for (const i of l.issues) console.log(`  [${i.severity}] ${i.message}`);
}
