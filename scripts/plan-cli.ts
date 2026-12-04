// Runs the full agent pipeline from the terminal:
//   npm run plan:cli -- "30x40 east facing 3BHK duplex, kitchen southeast, bigger lawn"
import { runPlan } from '../lib/agents/graph';

const prompt = process.argv.slice(2).join(' ') || '30x40 east facing 2BHK, kitchen in southeast, bigger lawn';
const t0 = Date.now();
runPlan(
  { mode: 'plan', prompt, form: { width: 30, depth: 40, roadSide: 'E', floors: 1 } },
  (ev) => {
    const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(5);
    if (ev.type === 'step') console.log(`${s}s ${ev.node.padEnd(8)} ${ev.status.padEnd(5)} ${ev.detail ?? ''}`);
    if (ev.type === 'result') {
      console.log(`\nprovider: ${ev.provider}`);
      for (const l of ev.layouts) console.log(`${l.name}: ${JSON.stringify(l.scores)} issues=${l.issues.length}`);
      console.log(`\n${ev.explanation}`);
      console.log(`\ncitations: ${ev.citations.map((c) => c.id).join(', ')}`);
    }
  },
).catch((e) => {
  console.error(e);
  process.exit(1);
});
