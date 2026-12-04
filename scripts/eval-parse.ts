// Live check of the requirements agent: npx tsx --env-file-if-exists=.env.local scripts/eval-parse.ts
// Compares what the LLM extracts (before any rule guards) with what the rule-based parser extracts,
// against hand-written expectations. Needs the configured LLM provider to be reachable.
import { applyRuleGuards, parseHeuristic } from '../lib/agents/heuristic';
import { normalizeParsed, ParsedLoose } from '../lib/agents/normalize';
import { PARSE_SYSTEM, parseUser } from '../lib/agents/prompts';
import { invokeJson, providerLabel } from '../lib/llm/provider';
import type { Requirements } from '../lib/schema';

interface Expect {
  width?: number;
  depth?: number;
  roadSide?: string;
  floors?: number;
  bedrooms?: number;
  has?: string[];
  kitchenDir?: string;
  cars?: number;
}

const CASES: [string, Expect][] = [
  ['30x40 east facing 2BHK, kitchen in southeast, bigger lawn', { width: 30, depth: 40, roadSide: 'E', floors: 1, bedrooms: 2, kitchenDir: 'SE' }],
  ['40x60 north-facing 3BHK with pooja room and study, attached bathrooms, 1 car parking', { width: 40, depth: 60, roadSide: 'N', bedrooms: 3, has: ['pooja', 'study'], cars: 1 }],
  ['30x50 west-facing 4BHK duplex, 2 car parking separate from lawn', { width: 30, depth: 50, roadSide: 'W', floors: 2, bedrooms: 4, cars: 2 }],
  ['I have a 25 by 45 plot, road on the south. Need three bedrooms, a store room and a utility area.', { width: 25, depth: 45, bedrooms: 3, has: ['store', 'utility'] }],
  ['G+1 house on 35x70 facing west, 2 bedrooms downstairs... actually make it 3BHK total, with a home office', { width: 35, depth: 70, roadSide: 'W', floors: 2, bedrooms: 3, has: ['study'] }],
  ['small 1BHK for my parents, 20x30, east facing, no parking needed', { width: 20, depth: 30, roadSide: 'E', bedrooms: 1, cars: 0 }],
];

const form = { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 };

function score(r: Requirements, e: Expect): string[] {
  const wrong: string[] = [];
  const beds = r.rooms.filter((x) => x.type === 'bedroom' || x.type === 'master_bedroom').length;
  if (e.width !== undefined && r.plot.width !== e.width) wrong.push(`width ${r.plot.width}`);
  if (e.depth !== undefined && r.plot.depth !== e.depth) wrong.push(`depth ${r.plot.depth}`);
  if (e.roadSide && r.plot.roadSide !== e.roadSide) wrong.push(`road ${r.plot.roadSide}`);
  if (e.floors !== undefined && r.plot.floors !== e.floors) wrong.push(`floors ${r.plot.floors}`);
  if (e.bedrooms !== undefined && beds !== e.bedrooms) wrong.push(`bedrooms ${beds}`);
  for (const t of e.has ?? []) if (!r.rooms.some((x) => x.type === t)) wrong.push(`missing ${t}`);
  if (e.kitchenDir && r.rooms.find((x) => x.type === 'kitchen')?.direction !== e.kitchenDir) wrong.push(`kitchen ${r.rooms.find((x) => x.type === 'kitchen')?.direction}`);
  if (e.cars !== undefined && r.parkingCars !== e.cars) wrong.push(`cars ${r.parkingCars}`);
  return wrong;
}

async function main() {
  console.log(`LLM: ${providerLabel()}`);
  let llmOk = 0;
  let ruleOk = 0;
  let bothOk = 0;
  let ms = 0;
  for (const [prompt, e] of CASES) {
    const base = parseHeuristic(prompt, { plot: form, vastu: 'off' });
    const rule = score(base, e);
    if (!rule.length) ruleOk++;
    const t = performance.now();
    let llm: string[];
    let both: string[];
    try {
      const raw = await invokeJson(ParsedLoose, PARSE_SYSTEM, parseUser(prompt, form), 180000);
      const req = normalizeParsed(raw, base);
      llm = score(req, e);
      both = score(applyRuleGuards(prompt, req, base), e);
    } catch (err) {
      llm = [`error: ${(err as Error).message.slice(0, 80)}`];
      both = rule; // the pipeline falls back to the rules
    }
    const dt = performance.now() - t;
    ms += dt;
    if (!llm.length) llmOk++;
    if (!both.length) bothOk++;
    console.log(`\n"${prompt}"\n  LLM  (${(dt / 1000).toFixed(1)}s): ${llm.length ? llm.join(', ') : 'all correct'}\n  rules: ${rule.length ? rule.join(', ') : 'all correct'}\n  LLM + rule guards (what the app uses): ${both.length ? both.join(', ') : 'all correct'}`);
  }
  console.log(`\nFully correct: LLM alone ${llmOk}/${CASES.length}, rules alone ${ruleOk}/${CASES.length}, LLM + guards ${bothOk}/${CASES.length}; avg LLM time ${(ms / CASES.length / 1000).toFixed(1)}s`);
}

main();
