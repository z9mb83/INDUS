import { Annotation, END, START, StateGraph, type LangGraphRunnableConfig } from '@langchain/langgraph';
import type { Citation } from '../schema';
import { watcher, type SearchEvent } from '../search';
import { retrieve } from '../rag/retrieve';
import { invokeJson, invokeText, providerLabel } from '../llm/provider';
import { ProjectAdjust, applyAdjust, describeAdjust, heuristicAdjust, isEmptyAdjust, keepAsked } from '../project/adjust';
import { floorsLabel, solveProject } from '../project/massing';
import { fmtInr } from '../project/regs';
import { planUnits } from '../project/units';
import type { ProjectInput, ProjectLayout } from '../project/types';

/**
 * Builder-mode pipeline (LangGraph):
 *
 *   parse -> retrieve -> solve -> review --(not compliant, first try)--> critic -> solve
 *                                       \--(ok)--> explain -> END
 *
 * The models only read requests and write explanations. Towers, areas and money
 * come from the deterministic project solver. Every model step has a rule-based
 * fallback, so a project is produced without any API key.
 */

export interface ProjectRun {
  mode: 'plan' | 'refine';
  prompt: string; // the brief's notes, or the change request
  input: ProjectInput; // the wizard's answers, or the current project's input when refining
  towersNow?: number; // refine: towers in the current best option
}

export type ProjectEvent =
  | { type: 'step'; node: string; status: 'start' | 'done' | 'error'; detail?: string }
  | { type: 'result'; input: ProjectInput; layouts: ProjectLayout[]; citations: Citation[]; explanation: string; changes: string[]; provider: string }
  | { type: 'error'; message: string }
  | SearchEvent;

const State = Annotation.Root({
  run: Annotation<ProjectRun>,
  input: Annotation<ProjectInput | undefined>,
  citations: Annotation<Citation[]>({ reducer: (_, b) => b, default: () => [] }),
  layouts: Annotation<ProjectLayout[]>({ reducer: (_, b) => b, default: () => [] }),
  attempts: Annotation<number>({ reducer: (_, b) => b, default: () => 0 }),
  changes: Annotation<string[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  explanation: Annotation<string>({ reducer: (_, b) => b, default: () => '' }),
});
type S = typeof State.State;

const step = (c: LangGraphRunnableConfig, node: string, status: 'start' | 'done' | 'error', detail?: string) => c.writer?.({ type: 'step', node, status, detail } satisfies ProjectEvent);
const shortErr = (e: unknown) => ((e as Error)?.message ?? String(e)).slice(0, 140);

const ADJUST_SYSTEM = `You turn a property developer's request about a residential project into a JSON change.
Fields (all optional, leave out anything not asked for):
towers (exact tower count), addTowers (+/- towers), floors (residential floors; "G+15" means 16),
layout ("back" | "middle" | "side": where the central park goes), openSpaceFactor (1.5 = bigger park, 0.7 = smaller),
flats: [{bhk, factor (more=1.4, fewer=0.6, none=0), count, addCount, carpet (sq ft)}],
parking ("basement" | "stilt" | "stilt+basement" | "surface"),
amenities {clubhouse, pool, play, jogging: true/false},
money {saleRate, buildRate, landRate, parkingPrice} in rupees per sq ft (parkingPrice per car space),
rules {baseFsi, premiumFsi, maxHeight (m), maxCoverage (0-1), openSpacePct},
suites {perTower (0, 2 or 4 duplex suites on the top two floors of each tower), carpet (sq ft over both levels), bhk},
shops {on (shopping block at the road front), sharePct (commercial share of FSI, %), sizeFactor (bigger shops=1.5, smaller=0.7), anchor (supermarket sq ft, 0 = none), floors (1-3)},
balcony {on (true/false), depth (ft, 3-8), deeper (+1 = deeper, -1 = shallower), over (metres balconies may hang over the setback, 0-2; 2 if allowed without a figure, 0 = keep them out)},
rooms: [{room ("master_bedroom" | "bedroom" | "living" | "kitchen" | "dining" | "bathroom"), size ("small" | "medium" | "large"), bhk (which flat type; 9 = the suites; leave out for all)}].
Only include what the request clearly asks for. Numbers must be plain numbers.`;

const EXPLAIN_SYSTEM = `You are an Indian real-estate feasibility consultant. In 4 to 6 short sentences of plain English, explain the recommended option for this group-housing project to the developer: the arrangement, why it uses the land well, the flat count against what they wanted, any duplex suites and shopping block, parking, and the money (profit, margin, break-even rate). Mention one risk or thing to check with the local authority. No headings, no bullet points, no markdown.`;

/** Merge the model's reading with the rule-based one; the rules win where the model missed or garbled something. */
async function readChange(text: string): Promise<{ adj: ProjectAdjust; source: string }> {
  const rules = heuristicAdjust(text);
  try {
    const llm = keepAsked(await invokeJson(ProjectAdjust, ADJUST_SYSTEM, `Request: ${text}`), text);
    return { adj: { ...llm, ...Object.fromEntries(Object.entries(rules).filter(([, v]) => v !== undefined)) }, source: 'agent' };
  } catch (e) {
    return { adj: rules, source: `rules (model unavailable: ${shortErr(e)})` };
  }
}

async function parseNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const { run } = state;
  step(config, 'parse', 'start', run.mode === 'refine' ? 'Reading your change' : 'Reading the land, flat mix and your notes');
  if (!run.prompt.trim()) {
    step(config, 'parse', 'done', summarize(run.input));
    return { input: run.input };
  }
  const { adj, source } = await readChange(run.prompt);
  const input = applyAdjust(run.input, adj, run.towersNow);
  const changes = describeAdjust(adj);
  step(config, 'parse', 'done', isEmptyAdjust(adj) ? `${summarize(input)}. No layout changes found in “${run.prompt.slice(0, 60)}”.` : `${source === 'agent' ? '' : `Using ${source}. `}${changes.join(', ')}`);
  return { input, changes };
}

function summarize(i: ProjectInput) {
  const acres = (i.land.width * i.land.depth) / 4046.86;
  const mix = i.flats.map((f) => (f.count ? `${f.count} × ${f.label}` : `${f.share}% ${f.label}`) + ` (${f.carpet} sq ft)`).join(', ');
  return `${acres.toFixed(2)} acres, ${i.land.roads.length} road${i.land.roads.length > 1 ? 's' : ''}; ${mix}`;
}

async function retrieveNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'retrieve', 'start', 'Looking up FSI, setbacks, fire and parking rules');
  const i = state.input!;
  const { citations, mode } = await retrieve(
    [
      'group housing FSI FAR premium ground coverage',
      'setbacks by building height distance between towers',
      'fire tender access high-rise staircases lifts',
      'parking equivalent car spaces basement stilt',
      `recreational open space park ${i.amenities.pool ? 'swimming pool clubhouse' : ''}`,
      'carpet built-up super built-up area feasibility',
      ...(i.shops?.on ? ['mixed use commercial shops FSI share parking per 100 sq m'] : []),
      ...(i.suites?.perTower ? ['duplex penthouse units top floors internal stair'] : []),
    ],
    8,
  );
  step(config, 'retrieve', 'done', `${citations.length} rules found (${mode === 'hybrid' ? 'embeddings + keywords' : 'keywords'})`);
  return { citations };
}

async function solveNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'solve', 'start', state.attempts ? 'Re-running the massing with the review fixes' : 'Trying tower counts, heights, floor plates and park positions');
  const watch = watcher((e) => config.writer?.(e), state.attempts + 1, 6);
  const layouts = solveProject(state.input!, 3, watch);
  const tally = watch.done();
  if (!layouts.length) {
    step(config, 'solve', 'error', 'No arrangement fits this land; try fewer floors, a smaller park or a different flat size');
    return { layouts, attempts: state.attempts + 1 };
  }
  const t = layouts[0];
  step(config, 'solve', 'done', `Tried ${tally.tried} layouts, ${tally.passed} passed every rule. ${t.name}: ${t.towers.length} tower${t.towers.length > 1 ? 's' : ''} of ${floorsLabel(t.floors, t.stilt)}, ${t.areas.totalFlats} flats, score ${t.scores.overall}`);
  return { layouts, attempts: state.attempts + 1 };
}

const fails = (l?: ProjectLayout) => (l ? l.checks.filter((c) => c.hard && !c.ok) : []);

async function reviewNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const f = fails(state.layouts[0]);
  const soft = state.layouts[0]?.checks.filter((c) => !c.hard && !c.ok) ?? [];
  step(config, 'review', 'done', f.length ? `${f.length} rule${f.length > 1 ? 's' : ''} not met: ${f.map((c) => c.label).join(', ')}` : soft.length ? `All rules met. Note: ${soft.map((c) => c.detail).join('; ')}` : 'All rules met');
  return {};
}

function reviewRoute(state: S): 'critic' | 'units' {
  return state.layouts.length && fails(state.layouts[0]).length && state.attempts < 2 ? 'critic' : 'units';
}

/** Fixes for the usual reasons a project fails, tried once. */
async function criticNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'critic', 'start', 'Review agent is looking for a fix');
  const i = state.input!;
  const labels = new Set(fails(state.layouts[0]).map((c) => c.label));
  const adj: ProjectAdjust = {};
  if (labels.has('Parking') || labels.has('Basement levels')) adj.parking = i.parking === 'surface' ? 'stilt+basement' : i.parking === 'stilt' || i.parking === 'basement' ? 'stilt+basement' : undefined;
  if (labels.has('Recreational open space')) adj.layout = 'auto';
  if (labels.has('Commercial share') && i.shops) adj.shops = { sharePct: Math.max(0, Math.floor((i.rules.maxCommercialPct ?? 20) * 0.9)) };
  const next = applyAdjust({ ...i, floors: labels.has('Height') ? undefined : i.floors, towers: labels.has('FSI within the limit') || labels.has('Ground coverage') ? undefined : i.towers }, adj);
  const changes = describeAdjust(adj);
  if (next.floors !== i.floors) changes.push('let INDUS choose the floors');
  if (next.towers !== i.towers) changes.push('let INDUS choose the tower count');
  step(config, 'critic', 'done', changes.length ? `Trying: ${changes.join(', ')}` : 'No safe fix found; showing the closest option with its failed checks');
  return { input: changes.length ? next : i, changes: changes.map((c) => `Review: ${c}`), attempts: changes.length ? state.attempts : 99 };
}

/** Rooms inside every flat and suite of the recommended option, drawn by the family-home planner. */
async function unitsNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  const [top, ...rest] = state.layouts;
  if (!top) return {};
  step(config, 'units', 'start', 'Planning the rooms inside each flat');
  let round = 10;
  const units = planUnits(top, state.input!, new Map(), (job) => {
    const W = Math.round((job.box.w / 0.3048) * 10) / 10;
    const D = Math.round((job.box.h / 0.3048) * 10) / 10;
    return watcher((e) => config.writer?.(e), round++, 10, {
      title: `Flat plan · ${job.label} · ${job.carpet.toLocaleString('en-IN')} sq ft${job.levels > 1 ? ' over 2 levels' : ''}`,
      frame: { W, D, unit: 'ft', road: job.entry }, // the planner's plot is the flat itself, entered from the corridor
    });
  });
  step(config, 'units', 'done', `${units.length} flat plan${units.length > 1 ? 's' : ''}: ${[...new Set(units.map((u) => u.label))].join(', ')}`);
  return { layouts: [{ ...top, units }, ...rest] };
}

async function explainNode(state: S, config: LangGraphRunnableConfig): Promise<Partial<S>> {
  step(config, 'explain', 'start', 'Writing the feasibility summary');
  const t = state.layouts[0];
  if (!t) return { explanation: 'No arrangement fits this land with these rules.' };
  const a = t.areas;
  const facts = [
    `Land ${Math.round(a.landM2 * 10.7639).toLocaleString('en-IN')} sq ft. ${t.strategy}.`,
    `Flats: ${a.flats.map((f) => `${f.built} × ${f.label} (wanted ${f.wanted})`).join(', ')}; total ${a.totalFlats}.`,
    `FSI used ${(a.proposedFsiM2 / a.landM2).toFixed(2)} of ${((a.permissibleFsiM2) / a.landM2).toFixed(2)}; coverage ${Math.round(a.coveragePct * 100)}%.`,
    `Parking ${a.ecsProvided} of ${a.ecsRequired} needed, ${a.basementLevels} basement level(s).`,
    a.balconySqft ? `Balconies ${state.input!.balcony?.depth} ft deep, ${a.balconySqft.toLocaleString('en-IN')} sq ft in all, not counted in FSI (city rules differ).` : '',
    a.suites ? `Duplex suites: ${a.suites.count} of about ${a.suites.carpet} sq ft on the top two floors.` : '',
    a.commercial ? `Shopping block: ${a.commercial.shops} shops, ${Math.round(a.commercial.carpetSqft)} sq ft carpet, ${a.commercial.sharePct.toFixed(1)}% of the built area; shop sales ${fmtInr(t.money.shopRevenue)}.` : '',
    t.units?.length ? `Flat plans drawn: ${[...new Set(t.units.map((u) => u.label))].join(', ')}.` : '',
    `Cost ${fmtInr(t.money.totalCost)}, revenue ${fmtInr(t.money.revenue)}, profit ${fmtInr(t.money.profit)} (${(t.money.margin * 100).toFixed(1)}%), break-even ₹${Math.round(t.money.breakEvenRate).toLocaleString('en-IN')}/sq ft.`,
    `Checks not met: ${fails(t).map((c) => c.detail).join('; ') || 'none'}.`,
  ]
    .filter(Boolean)
    .join('\n');
  try {
    const text = await invokeText(EXPLAIN_SYSTEM, `Developer's notes: ${state.run.prompt || '(none)'}\n${facts}`);
    step(config, 'explain', 'done', 'Done');
    return { explanation: text };
  } catch (e) {
    step(config, 'explain', 'done', `Template summary (model unavailable: ${shortErr(e)})`);
    const f = fails(t);
    return {
      explanation:
        `${t.name} puts ${t.strategy.replace(/^(\d+)/, '$1')}. It gives ${a.totalFlats} flats (${a.flats.map((x) => `${x.built} × ${x.label}`).join(', ')}) and uses FSI ${(a.proposedFsiM2 / a.landM2).toFixed(2)} of the ${(a.permissibleFsiM2 / a.landM2).toFixed(2)} allowed. ` +
        (a.suites ? `The top two floors hold ${a.suites.count} duplex suites of about ${a.suites.carpet.toLocaleString('en-IN')} sq ft. ` : '') +
        (a.commercial ? `A shopping block of ${a.commercial.shops} shops faces the road and sells for ${fmtInr(t.money.shopRevenue)}. ` : '') +
        `Parking needs ${a.ecsRequired} car spaces${a.basementLevels ? ` with ${a.basementLevels} basement level${a.basementLevels > 1 ? 's' : ''}` : ''}. ` +
        `At your rates the project costs ${fmtInr(t.money.totalCost)} and earns ${fmtInr(t.money.revenue)}, a profit of ${fmtInr(t.money.profit)} (${(t.money.margin * 100).toFixed(1)}%); it breaks even at ₹${Math.round(t.money.breakEvenRate).toLocaleString('en-IN')} per sq ft. ` +
        (f.length ? `Not yet compliant: ${f.map((c) => c.label.toLowerCase()).join(', ')}.` : 'Confirm FSI, setbacks and parking norms with your local authority before going further.'),
    };
  }
}

export function buildProjectGraph() {
  return new StateGraph(State)
    .addNode('parse', parseNode)
    .addNode('retrieve', retrieveNode)
    .addNode('solve', solveNode)
    .addNode('review', reviewNode)
    .addNode('critic', criticNode)
    .addNode('units', unitsNode)
    .addNode('explain', explainNode)
    .addEdge(START, 'parse')
    .addEdge('parse', 'retrieve')
    .addEdge('retrieve', 'solve')
    .addEdge('solve', 'review')
    .addConditionalEdges('review', reviewRoute, { critic: 'critic', units: 'units' })
    .addEdge('critic', 'solve')
    .addEdge('units', 'explain')
    .addEdge('explain', END)
    .compile();
}

export async function runProject(run: ProjectRun, onEvent: (ev: ProjectEvent) => void): Promise<void> {
  const graph = buildProjectGraph();
  let final: S | undefined;
  const stream = await graph.stream({ run }, { streamMode: ['custom', 'values'], recursionLimit: 30 });
  for await (const [mode, chunk] of stream as AsyncIterable<[string, unknown]>) {
    if (mode === 'custom') onEvent(chunk as ProjectEvent);
    else final = chunk as S;
  }
  if (!final?.layouts.length) throw new Error('No arrangement fits this land with these rules. Try fewer floors, smaller flats or a smaller park.');
  onEvent({ type: 'result', input: final.input!, layouts: final.layouts, citations: final.citations, explanation: final.explanation, changes: final.changes, provider: providerLabel() });
}
