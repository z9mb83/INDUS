import { z } from 'zod';
import { runPlan } from '@/lib/agents/graph';
import { Constraints, Requirements, Side, VastuLevel, type AgentEvent } from '@/lib/schema';
import { withLlmBudget } from '@/lib/llm/provider';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({
  mode: z.enum(['plan', 'refine']),
  prompt: z.string().trim().min(3).max(2000),
  form: z.object({
    width: z.number().min(15).max(300),
    depth: z.number().min(15).max(300),
    roadSide: Side,
    floors: z.number().int().min(1).max(4),
    vastu: VastuLevel.default('off'), // Phase 1: always off

  }),
  requirements: Requirements.optional(),
  constraints: Constraints.optional(),
});

/** Streams agent progress as NDJSON: one AgentEvent per line, ending with a result or error event. */
export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') : 'Invalid JSON body';
    return Response.json({ error: msg }, { status: 400 });
  }
  if (body.mode === 'refine' && (!body.requirements || !body.constraints)) {
    return Response.json({ error: 'refine needs the previous requirements and constraints' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: AgentEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      try {
        // Model calls share 45 s, leaving room within maxDuration (60 s) for solving and streaming.
        await withLlmBudget(45000, () => runPlan(body, send));
      } catch (e) {
        send({ type: 'error', message: (e as Error).message ?? 'Planner failed' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}
