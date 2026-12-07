import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// A fake ChatOllama whose replies each test scripts in advance.
const replies: (string | (() => Promise<never>))[] = [];
const seen: string[] = [];
vi.mock('@langchain/ollama', () => ({
  ChatOllama: class {
    async invoke(messages: { content: string }[]) {
      seen.push(messages.map((m) => m.content).join('\n'));
      const next = replies.shift();
      if (typeof next === 'function') return next();
      return { content: next ?? '' };
    }
  },
}));

const { callTimeoutMs, extractJson, invokeJson, openRouterModels, OPENROUTER_FREE_MODELS, providerName, withLlmBudget } = await import('./provider');

afterEach(() => {
  replies.length = 0;
  seen.length = 0;
  vi.unstubAllEnvs();
});

describe('extractJson', () => {
  it('reads a bare object', () => expect(extractJson('{"a":1}')).toEqual({ a: 1 }));
  it('reads a ```json fence surrounded by chatter', () =>
    expect(extractJson('Sure! Here it is:\n```json\n{"a":{"b":[1,2]}}\n```\nHope that helps.')).toEqual({ a: { b: [1, 2] } }));
  it('ignores braces inside strings', () => expect(extractJson('x {"s":"a } b { c","n":2} trailing }')).toEqual({ s: 'a } b { c', n: 2 }));
  it('handles escaped quotes', () => expect(extractJson('{"s":"he said \\"hi\\" }"}')).toEqual({ s: 'he said "hi" }' }));
  it('takes the first object when there are two', () => expect(extractJson('{"a":1} {"b":2}')).toEqual({ a: 1 }));
  it('throws without an object', () => expect(() => extractJson('no json here')).toThrow(/No JSON/));
  it('throws on a cut-off reply', () => expect(() => extractJson('{"a": {"b": 1}')).toThrow(/Unbalanced/));
});

describe('invokeJson', () => {
  const Schema = z.object({ floors: z.number().int().min(1) });

  it('returns validated data on the first good reply', async () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    replies.push('{"floors": 2}');
    await expect(invokeJson(Schema, 'sys', 'user')).resolves.toEqual({ floors: 2 });
    expect(seen).toHaveLength(1);
  });

  it('retries once, telling the model what was wrong', async () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    replies.push('{"floors": "two"}', '{"floors": 2}');
    await expect(invokeJson(Schema, 'sys', 'user')).resolves.toEqual({ floors: 2 });
    expect(seen).toHaveLength(2);
    expect(seen[1]).toMatch(/previous reply was invalid: floors/);
  });

  it('gives up after two bad replies so the caller can fall back to rules', async () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    replies.push('not json', '{"floors": 0}');
    await expect(invokeJson(Schema, 'sys', 'user')).rejects.toThrow(/invalid JSON/);
  });

  it('times out a hung model', async () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    replies.push(() => new Promise<never>(() => {}));
    await expect(invokeJson(Schema, 'sys', 'user', 50)).rejects.toThrow(/timed out/);
  });
});

describe('providerName', () => {
  it('honours LLM_PROVIDER', () => {
    vi.stubEnv('LLM_PROVIDER', 'openrouter');
    expect(providerName()).toBe('openrouter');
  });
  it('uses the provider that has a key when LLM_PROVIDER names one without', () => {
    vi.stubEnv('LLM_PROVIDER', 'groq');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubEnv('OPENROUTER_API_KEY', 'test');
    expect(providerName()).toBe('openrouter');
  });
  it('keeps Ollama when asked for it, keys or not', () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    vi.stubEnv('OPENROUTER_API_KEY', 'test');
    expect(providerName()).toBe('ollama');
  });
  it('picks Groq when only a Groq key is set', () => {
    vi.stubEnv('LLM_PROVIDER', '');
    vi.stubEnv('GROQ_API_KEY', 'test');
    expect(providerName()).toBe('groq');
  });
  it('defaults to Ollama with nothing configured', () => {
    vi.stubEnv('LLM_PROVIDER', '');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    expect(providerName()).toBe('ollama');
  });
});

describe('openRouterModels', () => {
  it('tries the chosen model first, then free fallbacks, at most three', () => {
    vi.stubEnv('OPENROUTER_MODEL', 'meta-llama/llama-3.3-70b-instruct:free');
    expect(openRouterModels()).toEqual(['meta-llama/llama-3.3-70b-instruct:free', ...OPENROUTER_FREE_MODELS.slice(0, 2)]);
  });
  it('uses the free list when nothing is chosen, without repeats', () => {
    vi.stubEnv('OPENROUTER_MODEL', OPENROUTER_FREE_MODELS[1]);
    const list = openRouterModels();
    expect(new Set(list).size).toBe(list.length);
    vi.stubEnv('OPENROUTER_MODEL', '');
    expect(openRouterModels()).toEqual(OPENROUTER_FREE_MODELS);
  });
});

describe('request time budget', () => {
  it('uses the per-call limit outside a request', () => expect(callTimeoutMs(20000)).toBe(20000));
  it('cuts a call to what the request has left', async () => {
    vi.stubEnv('LLM_PROVIDER', 'openrouter');
    await withLlmBudget(10000, async () => {
      const ms = callTimeoutMs(20000);
      expect(ms).toBeLessThanOrEqual(10000);
      expect(ms).toBeGreaterThan(9000);
    });
  });
  it('stops calling once too little time is left', async () => {
    vi.stubEnv('LLM_PROVIDER', 'openrouter');
    await withLlmBudget(2000, async () => expect(() => callTimeoutMs(20000)).toThrow(/budget/));
  });
  it('never limits local Ollama', async () => {
    vi.stubEnv('LLM_PROVIDER', 'ollama');
    await withLlmBudget(1000, async () => expect(callTimeoutMs(90000)).toBe(90000));
  });
});
