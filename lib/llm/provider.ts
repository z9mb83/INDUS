import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { z } from 'zod';

/**
 * One switch for the whole app: LLM_PROVIDER=groq | openrouter | ollama.
 * A hosted provider is only used when its key is set; otherwise any provider that has a key is.
 * All three serve free, open-weight models; no OpenAI account is needed
 * (the OpenAI client is only used because OpenRouter speaks its API).
 */
export type ProviderName = 'groq' | 'openrouter' | 'ollama';

export function providerName(): ProviderName {
  const p = (process.env.LLM_PROVIDER ?? '').toLowerCase();
  const groq = !!process.env.GROQ_API_KEY;
  const openrouter = !!process.env.OPENROUTER_API_KEY;
  if (p === 'ollama') return 'ollama';
  // A hosted provider named without its key would only ever fall back to rules: use one that has a key.
  if ((p === 'groq' && groq) || (p === 'openrouter' && openrouter)) return p;
  if (groq) return 'groq';
  if (openrouter) return 'openrouter';
  if (p === 'groq' || p === 'openrouter') return p; // reported as not configured
  return 'ollama';
}

/**
 * Free OpenRouter models come and go. The app asks for a short list and OpenRouter
 * moves to the next one when a model is retired, rate-limited or down.
 * OPENROUTER_MODEL, when set, is tried first.
 */
export const OPENROUTER_FREE_MODELS = ['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-lightning:free'];

export function openRouterModels(): string[] {
  const chosen = process.env.OPENROUTER_MODEL?.trim();
  return [...new Set([...(chosen ? [chosen] : []), ...OPENROUTER_FREE_MODELS])].slice(0, 3);
}

export function providerLabel(): string {
  const p = providerName();
  if (p === 'groq') return `Groq · ${process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'}`;
  if (p === 'openrouter') return `OpenRouter · ${openRouterModels()[0]}`;
  return `Ollama · ${process.env.OLLAMA_MODEL || 'qwen2.5:3b'}`;
}

/**
 * Per-call time limit. A hung call must not eat the 60 s serverless budget, because a run makes up to
 * four calls and still has to stream a result. Free OpenRouter models are slower than Groq; local
 * Ollama on a CPU is slowest.
 */
export function defaultTimeoutMs(): number {
  const env = Number(process.env.LLM_TIMEOUT_MS);
  if (env > 0) return env;
  const p = providerName();
  return p === 'ollama' ? 90000 : p === 'openrouter' ? 20000 : 12000;
}

/**
 * One time budget shared by all model calls of a request, so slow calls cannot together run past the
 * serverless limit: each call gets at most what is left, and calls stop once too little remains.
 */
const budget = new AsyncLocalStorage<{ deadline: number }>();

export function withLlmBudget<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  // Local Ollama runs on your own machine, with no serverless limit (and needs minutes on a CPU).
  if (providerName() === 'ollama') return fn();
  return budget.run({ deadline: Date.now() + ms }, fn);
}

/** The time limit for the next call: the per-call limit, cut to what the request has left. */
export function callTimeoutMs(perCall = defaultTimeoutMs()): number {
  const b = budget.getStore();
  if (!b) return perCall;
  const left = b.deadline - Date.now();
  if (left < 4000) throw new Error('time budget for this request is used up');
  return Math.min(perCall, left);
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
    const models = openRouterModels();
    return new ChatOpenAI({
      model: models[0],
      apiKey: process.env.OPENROUTER_API_KEY,
      temperature,
      maxRetries: 1,
      maxTokens: 1200, // the longest reply (the design rationale) is a few paragraphs
      // OpenRouter's fallback list; no hidden "thinking" before answering, which costs many seconds.
      modelKwargs: { models, reasoning: { enabled: false } },
      configuration: { baseURL: 'https://openrouter.ai/api/v1', defaultHeaders: { 'X-Title': 'INDUS' } },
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
export async function invokeJson<T>(schema: z.ZodType<T>, system: string, user: string, timeoutMs?: number): Promise<T> {
  const model = await getModel({ json: true, temperature: 0.1 });
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const messages = [
      new SystemMessage(`${system}\n\nReply with ONE JSON object only. No prose, no markdown.`),
      new HumanMessage(attempt === 0 ? user : `${user}\n\nYour previous reply was invalid: ${lastError}\nFix it and reply with valid JSON only.`),
    ];
    const reply = await withTimeout(model.invoke(messages), callTimeoutMs(timeoutMs));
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

export async function invokeText(system: string, user: string, timeoutMs?: number): Promise<string> {
  const model = await getModel({ temperature: 0.4 });
  const reply = await withTimeout(model.invoke([new SystemMessage(system), new HumanMessage(user)]), callTimeoutMs(timeoutMs));
  return contentText(reply.content).trim();
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`LLM call timed out after ${ms / 1000}s`)), ms))]);
}
