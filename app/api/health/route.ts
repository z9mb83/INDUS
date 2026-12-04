import { providerLabel, providerName } from '@/lib/llm/provider';

export const dynamic = 'force-dynamic';

export function GET() {
  const p = providerName();
  const configured = p === 'ollama' || (p === 'groq' ? !!process.env.GROQ_API_KEY : !!process.env.OPENROUTER_API_KEY);
  return Response.json({ provider: p, label: providerLabel(), configured });
}
