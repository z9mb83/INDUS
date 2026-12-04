// Stress test for the solver without any LLM: npx tsx scripts/fuzz-solver.ts [count]
// Generates random plots and requests, then checks the invariants a buildable plan must meet.
import { parseHeuristic } from '../lib/agents/heuristic';
import { requirementsToConstraints } from '../lib/solver/constraints';
import { solve } from '../lib/solver/layout';
import { inside, overlaps, mulberry32, plotSize } from '../lib/solver/geometry';
import { interior } from '../lib/solver/furniture';
import type { Layout } from '../lib/schema';
import { CATALOG_BY_ID } from '../lib/catalog/items';

const N = Number(process.argv[2] ?? 120);
const rnd = mulberry32(7);
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];

const hard = new Map<string, string[]>(); // invariant -> failing prompts (must never happen)
const soft = new Map<string, number>(); // warning code -> count (quality signals)
const fail = (k: string, p: string) => hard.set(k, [...(hard.get(k) ?? []), p]);
let scores: number[] = [];
const overCapacity = new Set<string>();
let ms = 0;

function check(l: Layout, prompt: string) {
  // On plots too small for the request, undersized rooms are expected and reported to the user.
  const tight = l.issues.some((i) => i.code === 'over-capacity' || i.code === 'plot-too-small');
  if (tight) overCapacity.add(prompt);
  const plotRect = { x: 0, y: 0, w: plotSize(l.plot).W, h: plotSize(l.plot).D };
  if (!inside(l.building, plotRect)) fail('building outside plot', prompt);
  for (const o of l.open) if (overlaps(o, l.building) || !inside(o, plotRect)) fail('open space overlaps house or leaves plot', prompt);
  for (const s of l.site) if (!inside(s, plotRect) || overlaps(s, l.building)) fail('site item outside plot or on the house', prompt);
  for (let i = 0; i < l.site.length; i++) for (let j = i + 1; j < l.site.length; j++) if (overlaps(l.site[i], l.site[j])) fail('site items overlap', prompt);
  for (const f of l.floors) {
    const area = f.rooms.reduce((s, r) => s + r.w * r.h, 0);
    if (Math.abs(area - l.building.w * l.building.h) > 1) fail('rooms do not fill the footprint', prompt);
    for (let i = 0; i < f.rooms.length; i++) {
      if (!inside(f.rooms[i], l.building)) fail('room outside building', prompt);
      for (let j = i + 1; j < f.rooms.length; j++) if (overlaps(f.rooms[i], f.rooms[j])) fail('rooms overlap', prompt);
    }
    for (const it of f.furniture) {
      const room = f.rooms.find((r) => r.id === it.roomId);
      if (!room || !inside(it, interior(room, l.building))) fail('furniture outside its room', prompt);
    }
    // Rugs lie under furniture and lamps/vases stand on it by design.
    const layered = (x: (typeof f.furniture)[number]) => x.kind === 'decor' && ['under', 'on'].includes(CATALOG_BY_ID.get(x.item ?? '')?.spot ?? '');
    const free = f.furniture.filter((x) => x.kind !== 'sink_kitchen' && x.kind !== 'hob' && !layered(x));
    for (let i = 0; i < free.length; i++)
      for (let j = i + 1; j < free.length; j++) if (overlaps(free[i], free[j])) fail('furniture overlaps', prompt);
    if (f.level === 0 && !f.doors.some((d) => d.main)) fail('no main door', prompt);
    for (const it of f.furniture) if (it.kind === 'decor' && !CATALOG_BY_ID.has(it.item ?? '')) fail('unknown catalog item', prompt);
    if (!tight) for (const r of f.rooms) if (Math.min(r.w, r.h) < 3) fail('room thinner than 3 ft', prompt);
  }
  if (l.floors.length > 1) {
    const st = l.floors.map((f) => f.rooms.find((r) => r.type === 'staircase'));
    if (st.some((s) => !s)) fail('staircase missing on a floor', prompt);
    else if (st.some((s) => s!.x !== st[0]!.x || s!.y !== st[0]!.y || s!.w !== st[0]!.w || s!.h !== st[0]!.h)) fail('staircase not stacked', prompt);
  }
  if (!tight) for (const i of l.issues) soft.set(i.code ?? i.severity, (soft.get(i.code ?? i.severity) ?? 0) + 1);
}

for (let n = 0; n < N; n++) {
  const w = pick([20, 25, 30, 30, 35, 40, 40, 50, 60]);
  const d = pick([30, 40, 40, 45, 50, 60, 70, 80]);
  const side = pick(['north', 'south', 'east', 'west']);
  const bhk = pick([1, 2, 2, 3, 3, 4, 5]);
  const floors = pick(['', '', '', ' duplex', ' G+2']);
  const extras = [rnd() < 0.4 ? 'pooja room' : '', rnd() < 0.3 ? 'study' : '', rnd() < 0.2 ? 'store' : '', rnd() < 0.3 ? 'attached bathrooms' : '', rnd() < 0.4 ? `${pick([1, 2])} car parking` : '', rnd() < 0.3 ? 'big lawn' : '', rnd() < 0.3 ? `kitchen in ${pick(['southeast', 'northwest', 'east'])}` : ''].filter(Boolean);
  const prompt = `${w}x${d} ${side} facing ${bhk}BHK${floors}${extras.length ? ', ' + extras.join(', ') : ''}`;
  const t = performance.now();
  let layouts: Layout[];
  try {
    layouts = solve(requirementsToConstraints(parseHeuristic(prompt, { plot: { width: 30, depth: 40, roadSide: 'E', floors: 1 }, vastu: 'off' })));
  } catch (e) {
    fail(`crash: ${(e as Error).message}`, prompt);
    continue;
  }
  ms += performance.now() - t;
  if (layouts.length === 0) fail('no layout', prompt);
  for (const l of layouts) check(l, prompt);
  if (layouts[0]) scores.push(layouts[0].scores.overall);
}

scores = scores.sort((a, b) => a - b);
console.log(`${N} prompts, avg solve ${(ms / N).toFixed(0)} ms`);
console.log(`best-variant score: min ${scores[0]}, median ${scores[Math.floor(scores.length / 2)]}, max ${scores.at(-1)}`);
console.log(`${overCapacity.size} prompts asked for more rooms than the plot holds (reported to the user as an error).`);
console.log(hard.size ? 'INVARIANT FAILURES:' : 'All invariants held.');
for (const [k, v] of hard) console.log(`  ${k}: ${v.length}x  e.g. "${v[0]}"`);
console.log('Warnings on plots that fit the request (all variants):');
for (const [k, v] of [...soft].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
process.exit(hard.size ? 1 : 0);
