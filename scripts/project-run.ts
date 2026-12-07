import { runProject } from '../lib/agents/project-graph';
import { DEFAULT_AMENITIES, DEFAULT_FLATS, DEFAULT_MONEY, GENERIC_INDIA } from '../lib/project/regs';

/** Run the builder agent pipeline once: npx tsx scripts/project-run.ts "notes or change" */
const prompt = process.argv[2] ?? 'park in the middle, G+14';
runProject(
  {
    mode: 'plan',
    prompt,
    input: { land: { width: 150, depth: 135, roads: [{ side: 'N', width: 18 }] }, flats: DEFAULT_FLATS, amenities: DEFAULT_AMENITIES, parking: 'stilt+basement', rules: GENERIC_INDIA, money: DEFAULT_MONEY },
  },
  (ev) => {
    if (ev.type === 'step') console.log(`[${ev.node}] ${ev.status}${ev.detail ? `: ${ev.detail}` : ''}`);
    else if (ev.type === 'result') console.log(`RESULT ${ev.layouts.map((l) => `${l.name}: ${l.strategy}`).join(' | ')}\n${ev.explanation}`);
    else if (ev.type === 'error') console.log('ERROR', ev.message);
  },
);
