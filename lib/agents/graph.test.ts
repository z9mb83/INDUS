import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentEvent } from '../schema';

// The LLM layer is replaced per test: either "down" (every call throws) or scripted by system prompt.
type JsonFn = (schema: unknown, system: string, user: string) => Promise<unknown>;
const llm = { json: null as JsonFn | null, text: null as ((system: string, user: string) => Promise<string>) | null, calls: [] as string[] };
vi.mock('../llm/provider', () => ({
  providerLabel: () => 'test-model',
  invokeJson: (schema: unknown, system: string, user: string) => {
    llm.calls.push(system.slice(0, 40));
    if (!llm.json) return Promise.reject(new Error('connect ECONNREFUSED'));
    // Like the real invokeJson: validate and fill defaults with the zod schema.
    return llm.json(schema, system, user).then((v) => (schema as { parse: (x: unknown) => unknown }).parse(v));
  },
  invokeText: (system: string, user: string) => {
    llm.calls.push(system.slice(0, 40));
    if (!llm.text) return Promise.reject(new Error('connect ECONNREFUSED'));
    return llm.text(system, user);
  },
}));

process.env.RAG_MODE = 'bm25'; // keep tests fast and offline
const { runPlan } = await import('./graph');
const P = await import('./prompts');

type Step = Extract<AgentEvent, { type: 'step' }>;
type Result = Extract<AgentEvent, { type: 'result' }>;

async function run(input: Parameters<typeof runPlan>[0]) {
  const events: AgentEvent[] = [];
  await runPlan(input, (e) => events.push(e));
  const steps = events.filter((e): e is Step => e.type === 'step');
  const result = events.find((e): e is Result => e.type === 'result');
  return { events, steps, result: result!, order: steps.filter((s) => s.status === 'done').map((s) => s.node) };
}

const form = { width: 30, depth: 40, roadSide: 'E' as const, floors: 1 };

beforeEach(() => {
  llm.json = null;
  llm.text = null;
  llm.calls = [];
});

describe('agent pipeline (LangGraph)', () => {
  it('still produces three plans when no LLM is reachable, using the rule fallbacks', async () => {
    const { steps, result, order, events } = await run({ mode: 'plan', prompt: '40x60 north facing 3BHK with pooja room', form });
    expect(order.slice(0, 5)).toEqual(['parse', 'retrieve', 'plan', 'solve', 'review']);
    expect(order.at(-1)).toBe('explain');
    expect(events.at(-1)?.type).toBe('result');
    expect(steps.find((s) => s.node === 'parse' && s.status === 'done')?.detail).toMatch(/rule-based parser/);
    expect(result.layouts).toHaveLength(3);
    expect(result.requirements.plot).toMatchObject({ width: 40, depth: 60, roadSide: 'N' });
    expect(result.citations.length).toBeGreaterThan(0);
    expect(result.explanation).toMatch(/Variant A/);
    // Without a model the critic cannot help, so the loop must not spin.
    expect(order.filter((n) => n === 'solve').length).toBeLessThanOrEqual(2);
  });

  it('uses the LLM at every step and runs the critic loop when the plan has problems', async () => {
    llm.json = async (_schema, system) => {
      if (system === P.PARSE_SYSTEM)
        return { plot: { width: 20, depth: 30, roadSide: 'E', floors: 1 }, rooms: [{ type: 'living' }, { type: 'kitchen' }, { type: 'dining' }, { type: 'master_bedroom', attachedBath: true }, { type: 'bedroom' }, { type: 'bedroom' }, { type: 'bedroom' }], lawn: 'medium', parkingCars: 1 };
      if (system === P.ADJUST_SYSTEM) return { weightMultipliers: [], directions: [{ target: 'kitchen', direction: 'SE' }] };
      if (system === P.CRITIC_SYSTEM) return { weightMultipliers: [{ target: 'living', factor: 0.8 }] };
      throw new Error(`unexpected system prompt ${system.slice(0, 30)}`);
    };
    llm.text = async () => 'A compact plan with the kitchen in the south-east.';
    // A 4BHK on 20x30 cannot fit: the review must flag it and call the critic.
    const { order, result, steps } = await run({ mode: 'plan', prompt: '20x30 east facing 4BHK, kitchen in southeast', form });
    expect(order).toContain('critic');
    expect(order.filter((n) => n === 'solve')).toHaveLength(2); // initial solve + one re-solve after review
    expect(steps.find((s) => s.node === 'critic' && s.status === 'done')?.detail).toMatch(/living smaller/);
    expect(result.explanation).toBe('A compact plan with the kitchen in the south-east.');
    expect(result.layouts[0].issues.some((i) => i.code === 'over-capacity')).toBe(true);
    // The model is consulted for parse, plan, critic and explain.
    expect(new Set(llm.calls).size).toBe(4);
  });

  it('refines an existing plan without re-reading the original request', async () => {
    const first = await run({ mode: 'plan', prompt: '40x60 north facing 3BHK, small lawn', form });
    const lawnBefore = first.result.layouts[0].open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0);
    const { steps, result } = await run({
      mode: 'refine',
      prompt: 'make the lawn bigger',
      form,
      requirements: first.result.requirements,
      constraints: first.result.constraints,
    });
    expect(steps.find((s) => s.node === 'parse')?.detail).toMatch(/Keeping requirements/);
    expect(steps.find((s) => s.node === 'plan' && s.status === 'done')?.detail).toMatch(/Lawn x/);
    const lawnAfter = result.layouts[0].open.filter((o) => o.kind === 'lawn').reduce((s, o) => s + o.area, 0);
    expect(lawnAfter).toBeGreaterThan(lawnBefore);
    // Same house: rooms requested in the first run are all still there.
    expect(result.constraints.rooms.map((r) => r.id).sort()).toEqual(first.result.constraints.rooms.map((r) => r.id).sort());
  });

  it('ignores planning-agent rules about rooms the user never mentioned', async () => {
    llm.json = async (_schema, system) => {
      if (system === P.PARSE_SYSTEM) throw new Error('use rules');
      if (system === P.ADJUST_SYSTEM)
        return {
          directions: [{ target: 'kitchen', direction: 'SE' }, { target: 'Living Room', direction: 'N' }],
          requireAdjacent: [['Living Room', 'Bathroom'], ['Living Room', 'Bedroom 1']],
          forbidAdjacent: [['Living Room', 'Dining'], ['Living Room', 'Bedroom 1']],
        };
      return {};
    };
    llm.text = async () => 'ok';
    const { steps, result } = await run({ mode: 'plan', prompt: '30x50 west facing 3BHK, kitchen in southeast', form });
    const plan = steps.find((s) => s.node === 'plan' && s.status === 'done')!.detail!;
    expect(plan).toMatch(/kitchen -> SE/i);
    expect(plan).not.toMatch(/Living Room/);
    expect(result.layouts[0].scores.adjacency).toBeGreaterThan(50);
  });});
