import { z } from 'zod';
import { runProject, type ProjectEvent } from '@/lib/agents/project-graph';
import { ProjectInput } from '@/lib/project/types';
import { withLlmBudget } from '@/lib/llm/provider';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({
  mode: z.enum(['plan', 'refine']),
  prompt: z.string().max(2000).default(''),
  input: ProjectInput,
  towersNow: z.number().int().min(1).max(60).optional(),
});

/** Builder mode: streams agent progress as NDJSON, ending with a result or error event. */
export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') : 'Invalid JSON body';
    return Response.json({ error: msg }, { status: 400 });
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: ProjectEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      try {
        // Model calls share 45 s, leaving room within maxDuration (60 s) for solving and streaming.
        await withLlmBudget(45000, () => runProject(body, send));
      } catch (e) {
        send({ type: 'error', message: (e as Error).message ?? 'Project planner failed' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}
