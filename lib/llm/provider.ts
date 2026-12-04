import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { z } from 'zod';

/**
 * One switch for the whole app: LLM_PROVIDER=groq | openrouter | ollama.
 * All three serve free, open-weight models; no OpenAI account is needed
 * (the OpenAI client is only used because OpenRouter speaks its API).
 */
export type ProviderName = 'groq' | 'openrouter' | 'ollama';

export function providerName(): ProviderName {
  const p = (process.env.LLM_PROVIDER ?? '').toLowerCase();
  if (p === 'groq' || p === 'openrouter' || p === 'ollama') return p;
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return 'ollama';
}

export function providerLabel(): string {
  const p = providerName();
  if (p === 'groq') return `Groq · ${process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'}`;
  if (p === 'openrouter') return `OpenRouter · ${process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free'}`;
  return `Ollama · ${process.env.OLLAMA_MODEL || 'qwen2.5:3b'}`;
}

/**
 * Per-call time limit. Hosted models answer in seconds; a hung call must not eat the 60 s serverless budget,
 * because the run makes up to four calls and still has to stream a result. Local Ollama on a CPU is slower.
 */
export function defaultTimeoutMs(): number {
  const env = Number(process.env.LLM_TIMEOUT_MS);
  if (env > 0) return env;
  return providerName() === 'ollama' ? 90000 : 12000;
}

export async function getModel(opts: { json?: boolean; temperature?: number } = {}): Promise<BaseChatModel> {
  const temperature = opts.temperature ?? 0.2;
  const p = providerName();
  if (p === 'groq') {
    const { ChatGroq } = await import('@langchain/groq');
    if (!process.env.GROQ_API_KEY) throw new Error('GROQ_API_KEY is not set');
    return new ChatGroq({
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      apiKey: process.env.GROQ_API_KEY,
      temperature,
      maxRetries: 1,
    }) as unknown as BaseChatModel;
  }
  if (p === 'openrouter') {
    const { ChatOpenAI } = await import('@langchain/openai');
    if (!process.env.OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY is not set');
    return new ChatOpenAI({
      model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
      apiKey: process.env.OPENROUTER_API_KEY,
      temperature,
      maxRetries: 1,
      configuration: { baseURL: 'https://openrouter.ai/api/v1' },
    }) as unknown as BaseChatModel;
  }
  const { ChatOllama } = await import('@langchain/ollama');
  return new ChatOllama({
    model: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    temperature,
    format: opts.json ? 'json' : undefined,
  }) as unknown as BaseChatModel;
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content))
    return content.map((p) => (typeof p === 'string' ? p : (p as { text?: string }).text ?? '')).join('');
  return String(content ?? '');
}

/** Pull the first balanced JSON object out of a model reply (handles ```json fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const src = fenced ? fenced[1] : text;
  const start = src.indexOf('{');
  if (start < 0) throw new Error('No JSON object in model reply');
  let depth = 0;
  let inStr = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(src.slice(start, i + 1));
  }
  throw new Error('Unbalanced JSON in model reply');
}

/**
 * Ask the model for JSON matching a zod schema. Works with any provider (no
 * tool-calling needed, which small local models handle poorly): the reply is
 * parsed and validated, and one retry is made with the validation error.
 */
export async function invokeJson<T>(schema: z.ZodType<T>, system: string, user: string, timeoutMs = defaultTimeoutMs()): Promise<T> {
  const model = await getModel({ json: true, temperature: 0.1 });
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const messages = [
      new SystemMessage(`${system}\n\nReply with ONE JSON object only. No prose, no markdown.`),
      new HumanMessage(attempt === 0 ? user : `${user}\n\nYour previous reply was invalid: ${lastError}\nFix it and reply with valid JSON only.`),
    ];
    const reply = await withTimeout(model.invoke(messages), timeoutMs);
    try {
      const parsed = schema.safeParse(extractJson(contentText(reply.content)));
      if (parsed.success) return parsed.data;
      lastError = parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
    } catch (e) {
      lastError = (e as Error).message;
    }
  }
  throw new Error(`Model returned invalid JSON: ${lastError}`);
}

export async function invokeText(system: string, user: string, timeoutMs = defaultTimeoutMs()): Promise<string> {
  const model = await getModel({ temperature: 0.4 });
  const reply = await withTimeout(model.invoke([new SystemMessage(system), new HumanMessage(user)]), timeoutMs);
  return contentText(reply.content).trim();
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`LLM call timed out after ${ms / 1000}s`)), ms))]);
}
