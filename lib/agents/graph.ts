import { Annotation, END, START, StateGraph, type LangGraphRunnableConfig } from '@langchain/langgraph';
import { Adjustments, type AgentEvent, type Citation, type Constraints, type Layout, type Requirements } from '../schema';
import { applyAdjustments, requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { retrieve } from '../rag/retrieve';
import { invokeJson, invokeText, providerLabel } from '../llm/provider';
import { explicitPlot, parseHeuristic, refineHeuristic } from './heuristic';
import { ParsedLoose, normalizeParsed } from './normalize';
import {
  ADJUST_SYSTEM,
  CRITIC_SYSTEM,
  EXPLAIN_SYSTEM,
  PARSE_SYSTEM,
  adjustUser,
  criticUser,
  explainUser,
  parseUser,
} from './prompts';
import { ROOM_DEFAULTS } from '../solver/rules';

/**
 * INDUS agent pipeline (LangGraph):
 *
 *   parse -> retrieve -> plan -> solve -> review --(problems, < 2 tries)--> critic -> solve
 *                                              \--(ok)--> explain -> END
 *
 * LLM nodes (parse, plan, critic, explain) produce structured JSON that code
 * validates and applies; geometry always comes from the deterministic solver.
 * Every LLM node has a rule-based fallback, so a plan is produced even when no
 * model is reachable.
 */

export interface PlanInput {
  mode: 'plan' | 'refine';
  prompt: string; // initial description, or the refinement message
  form: { width: number; depth: number; roadSide: 'N' | 'E' | 'S' | 'W'; floors: number; vastu?: Requirements['vastu'] };
  requirements?: Requirements; // refine: from the previous run
  constraints?: Constraints; // refine: from the previous run
}

const State = Annotation.Root({
  input: Annotation<PlanInput>,
  requirements: Annotation<Requirements | undefined>,
  constraints: Annotation<Constraints | undefined>,
  citations: Annotation<Citation[]>({ reducer: (_, b) => b, default: () => [] }),
  layouts: Annotation<Layout[]>({ reducer: (_, b) => b, default: () => [] }),
  best: Annotation<{ layouts: Layout[]; constraints: Constraints } | undefined>,
  attempts: Annotation<number>({ reducer: (_, b) => b, default: () => 0 }),
  changes: Annotation<string[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  explanation: Annotation<string>({ reducer: (_, b) => b, default: () => '' }),
});
type S = typeof State.State;

function emit(config: LangGraphRunnableConfig, ev: AgentEvent) {
  config.writer?.(ev);
}

function step(config: LangGraphRunnableConfig, node: string, status: 'start' | 'done' | 'error', detail?: string) {
  emit(config, { type: 'step', node, status, detail });
}

const shortErr = (e: unknown) => ((e as Error)?.message ?? String(e)).slice(0, 140);

async function parseNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const { input } = state;
  if (input.mode === 'refine' && input.requirements) {
    step(config, 'parse', 'done', 'Keeping requirements from the current plan');
    return { requirements: input.requirements };
  }
  step(config, 'parse', 'start', 'Reading your request');
  const base = parseHeuristic(input.prompt, { plot: input.form, vastu: 'off' });
  try {
    const raw = await invokeJson(ParsedLoose, PARSE_SYSTEM, parseUser(input.prompt, input.form));
    let req = normalizeParsed(raw, base);
    // Guard against a small model miscounting an explicit "NBHK".
    const bhk = input.prompt.match(/(\d)\s*bhk/i);
    const beds = req.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length;
    if (bhk && Number(bhk[1]) !== beds) req = { ...req, rooms: base.rooms };
    // Only trust lawn/parking values the user actually talked about. Phase 1 plans without Vastu.
    if (!/car|parking|garage|vehicle/i.test(input.prompt)) req = { ...req, parkingCars: base.parkingCars, parkingSeparateFromLawn: base.parkingSeparateFromLawn };
    if (!/lawn|garden|green|yard/i.test(input.prompt)) req = { ...req, lawn: base.lawn };
    // Dimensions, road side and floors written in the prompt are read by rules, not trusted to the model.
    req = { ...req, plot: { ...req.plot, ...explicitPlot(input.prompt) }, vastu: 'off' };
    const summary = summarizeReq(req);
    step(config, 'parse', 'done', summary);
    return { requirements: req };
  } catch (e) {
    step(config, 'parse', 'done', `LLM unavailable (${shortErr(e)}); used the rule-based parser. ${summarizeReq(base)}`);
    return { requirements: base };
  }
}

function summarizeReq(r: Requirements): string {
  const counts = new Map<string, number>();
  for (const room of r.rooms) counts.set(ROOM_DEFAULTS[room.type].label, (counts.get(ROOM_DEFAULTS[room.type].label) ?? 0) + 1);
  const rooms = [...counts].map(([k, v]) => (v > 1 ? `${v} ${k}s` : k)).join(', ');
  return `${r.plot.width}x${r.plot.depth} ft, road ${r.plot.roadSide}, ${r.plot.floors} floor(s): ${rooms}; lawn ${r.lawn}, ${r.parkingCars} car(s)`;
}

async function retrieveNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'retrieve', 'start', 'Searching NBC room sizes, bylaws and planning norms');
  const req = state.requirements!;
  const types = [...new Set(req.rooms.map((r) => ROOM_DEFAULTS[r.type].label))];
  const queries = [
    state.input.mode === 'refine' ? state.input.prompt : req.wishes.join('. ') || state.input.prompt,
    `${types.join(', ')} placement zoning adjacency privacy`,
    `minimum room sizes ${types.slice(0, 4).join(' ')}`,
    `setbacks parking lawn ${req.plot.width}x${req.plot.depth} plot road ${req.plot.roadSide}`,
  ].filter(Boolean);
  const { citations, mode } = await retrieve(queries, 7);
  step(config, 'retrieve', 'done', `${citations.length} rules found (${mode === 'hybrid' ? 'embeddings + keywords' : 'keywords'})`);
  return { citations };
}

async function planNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const { input } = state;
  const refine = input.mode === 'refine' && input.constraints;
  step(config, 'plan', 'start', refine ? 'Turning your change into constraints' : 'Building the room graph and constraints');
  const base = refine ? input.constraints! : requirementsToConstraints(state.requirements!);
  const wishes = refine ? input.prompt : state.requirements!.wishes.join('. ');
  if (!wishes.trim()) {
    step(config, 'plan', 'done', `${base.rooms.length} rooms, ${base.required.length} required and ${base.forbidden.length} forbidden adjacencies`);
    return { constraints: base };
  }
  let adj: Adjustments;
  let source = 'LLM';
  try {
    adj = await invokeJson(Adjustments, ADJUST_SYSTEM, adjustUser(base, wishes, state.citations, !refine));
    if (!refine) {
      // Sizes, directions, lawn and parking were already captured by the parse step.
      adj = { ...adj, weightMultipliers: adj.weightMultipliers.filter((w) => !/lawn|garden|parking/i.test(w.target)), lawnFactor: undefined, parkingCars: undefined, addRooms: [], removeRooms: [] };
    }
  } catch (e) {
    adj = refine ? refineHeuristic(wishes) : Adjustments.parse({});
    source = `rules (LLM unavailable: ${shortErr(e)})`;
  }
  const constraints = applyAdjustments(base, adj);
  const changes = describeAdjustments(adj);
  step(config, 'plan', 'done', changes.length ? `${source}: ${changes.join(' ')}` : `${constraints.rooms.length} rooms, ${constraints.required.length} required adjacencies`);
  return { constraints, changes };
}

function describeAdjustments(a: Adjustments): string[] {
  const out: string[] = [];
  for (const w of a.weightMultipliers) out.push(`${w.target} ${w.factor > 1 ? 'larger' : 'smaller'} (x${w.factor}).`);
  for (const d of a.directions) out.push(`${d.target} -> ${d.direction}.`);
  for (const [x, y] of a.requireAdjacent) out.push(`${x} next to ${y}.`);
  for (const [x, y] of a.forbidAdjacent) out.push(`${x} away from ${y}.`);
  if (a.lawnFactor !== undefined) out.push(`Lawn x${a.lawnFactor}.`);
  if (a.parkingCars !== undefined) out.push(`Parking for ${a.parkingCars} car(s).`);
  if (a.parkingSeparateFromLawn) out.push('Parking separated from lawn.');
  for (const r of a.addRooms) out.push(`Added ${r.type}.`);
  for (const r of a.removeRooms) out.push(`Removed ${r}.`);
  return out;
}

async function solveNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'solve', 'start', state.attempts ? 'Re-solving with the review fixes' : 'Generating, furnishing and scoring 300 candidate layouts');
  const layouts = solve(state.constraints!);
  const top = layouts[0];
  const prevBest = state.best?.layouts[0];
  const best = !prevBest || top.scores.overall >= prevBest.scores.overall ? { layouts, constraints: state.constraints! } : state.best!;
  step(config, 'solve', 'done', `Best: ${top.name} scores ${top.scores.overall}/100${prevBest && best !== state.best ? ` (was ${prevBest.scores.overall})` : prevBest ? ` (kept earlier ${prevBest.scores.overall})` : ''}`);
  return { layouts, best, attempts: state.attempts + 1 };
}

function reviewRoute(state: S): 'critic' | 'explain' {
  const top = state.best!.layouts[0];
  const serious = top.issues.filter((i) => i.severity === 'error' || i.code.startsWith('adjacency') || i.code === 'unreachable');
  return serious.length && state.attempts < 2 ? 'critic' : 'explain';
}

async function reviewNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const top = state.best!.layouts[0];
  const n = top.issues.filter((i) => i.severity !== 'info').length;
  step(config, 'review', 'done', n ? `${n} issue(s): ${top.issues.filter((i) => i.severity !== 'info').slice(0, 2).map((i) => i.message).join(' ')}` : 'All rule checks pass');
  return {};
}

async function criticNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'critic', 'start', 'Asking the review agent for fixes');
  const base = state.best!.constraints;
  try {
    const raw = await invokeJson(Adjustments, CRITIC_SYSTEM, criticUser(base, state.best!.layouts[0], state.citations));
    const adj: Adjustments = { ...raw, addRooms: [], removeRooms: [], lawnFactor: undefined, parkingCars: undefined };
    const changes = describeAdjustments(adj);
    step(config, 'critic', 'done', changes.length ? changes.join(' ') : 'No changes proposed');
    return { constraints: applyAdjustments(base, adj), changes: changes.map((c) => `Review: ${c}`) };
  } catch (e) {
    step(config, 'critic', 'done', `Skipped (LLM unavailable: ${shortErr(e)})`);
    return { constraints: base, attempts: 99 };
  }
}

async function explainNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'explain', 'start', 'Writing the design rationale');
  const top = state.best!.layouts[0];
  const request = state.input.prompt;
  try {
    const text = await invokeText(EXPLAIN_SYSTEM, explainUser(request, top, state.citations, state.changes));
    step(config, 'explain', 'done', 'Done');
    return { explanation: text };
  } catch (e) {
    step(config, 'explain', 'done', `Template summary (LLM unavailable: ${shortErr(e)})`);
    const kitchen = top.floors[0].rooms.find((r) => r.type === 'kitchen');
    const living = top.floors[0].rooms.find((r) => r.type === 'living');
    return {
      explanation: `${top.name} fits ${top.floors.reduce((s, f) => s + f.rooms.length, 0)} rooms on a ${top.plot.width}x${top.plot.depth} ft plot with an overall score of ${top.scores.overall}/100.` +
        (living ? ` The living room sits in the ${living.actualDirection} part of the house.` : '') +
        (kitchen ? ` The kitchen is in the ${kitchen.actualDirection} zone.` : '') +
        ` ${top.issues.filter((i) => i.severity !== 'info').length} issue(s) are listed in the review panel.`,
    };
  }
}

export function buildGraph() {
  return new StateGraph(State)
    .addNode('parse', parseNode)
    .addNode('retrieve', retrieveNode)
    .addNode('plan', planNode)
    .addNode('solve', solveNode)
    .addNode('review', reviewNode)
    .addNode('critic', criticNode)
    .addNode('explain', explainNode)
    .addEdge(START, 'parse')
    .addEdge('parse', 'retrieve')
    .addEdge('retrieve', 'plan')
    .addEdge('plan', 'solve')
    .addEdge('solve', 'review')
    .addConditionalEdges('review', reviewRoute, { critic: 'critic', explain: 'explain' })
    .addEdge('critic', 'solve')
    .addEdge('explain', END)
    .compile();
}

/** Run the graph, forwarding progress events, and finish with a result event. */
export async function runPlan(input: PlanInput, onEvent: (ev: AgentEvent) => void): Promise<void> {
  const graph = buildGraph();
  let final: S | undefined;
  const stream = await graph.stream({ input }, { streamMode: ['custom', 'values'], recursionLimit: 30 });
  for await (const [mode, chunk] of stream as AsyncIterable<[string, unknown]>) {
    if (mode === 'custom') onEvent(chunk as AgentEvent);
    else final = chunk as S;
  }
  if (!final?.best) throw new Error('Planner finished without a layout');
  onEvent({
    type: 'result',
    requirements: final.requirements!,
    constraints: final.best.constraints,
    layouts: final.best.layouts,
    citations: final.citations,
    explanation: final.explanation,
    provider: providerLabel(),
  });
}
