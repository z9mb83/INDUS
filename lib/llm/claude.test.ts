import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// A fake Claude whose replies each test scripts, and a fake local model for the fallback.
const claudeReplies: (object | (() => never))[] = [];
const claudeCalls: Record<string, unknown>[] = [];
const freeCalls: string[] = [];

vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  const real = await importOriginal<typeof import('@anthropic-ai/sdk')>();
  class FakeAnthropic extends real.default {
    constructor(opts: ConstructorParameters<typeof real.default>[0]) {
      super(opts);
      (this as unknown as { beta: unknown }).beta = {
        messages: {
          create: async (body: Record<string, unknown>) => {
            claudeCalls.push(body);
            const next = claudeReplies.shift();
            if (typeof next === 'function') return next();
            return next;
          },
        },
      };
    }
  }
  return { ...real, default: FakeAnthropic };
});

vi.mock('@langchain/ollama', () => ({
  ChatOllama: class {
    async invoke(messages: { content: string }[]) {
      freeCalls.push(messages.map((m) => m.content).join('\n'));
      return { content: '{"floors":1}' };
    }
  },
}));

const Anthropic = (await import('@anthropic-ai/sdk')).default;
const { claudeStatus, resetClaudeState } = await import('./claude');
const { invokeJson, invokeText, providerLabel, withLlmBudget } = await import('./provider');

const Schema = z.object({ floors: z.number() });
const reply = (text: string) => ({
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  content: [{ type: 'text', text }],
  usage: { input_tokens: 1000, output_tokens: 500 },
});
const apiError = (status: number, message: string) => () => {
  throw Anthropic.APIError.generate(status, { type: 'error', error: { type: 'x', message } }, message, new Headers());
};

beforeEach(() => {
  vi.stubEnv('LLM_PROVIDER', 'ollama');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
});
afterEach(() => {
  claudeReplies.length = 0;
  claudeCalls.length = 0;
  freeCalls.length = 0;
  resetClaudeState();
  vi.unstubAllEnvs();
});

describe('Claude first, free models as the fallback', () => {
  it('answers with Claude when it is available, and says so', async () => {
    claudeReplies.push(reply('{"floors":3}'));
    await withLlmBudget(45000, async () => {
      expect(await invokeJson(Schema, 'sys', 'user')).toEqual({ floors: 3 });
      expect(providerLabel()).toBe('Claude Opus 5.5');
    });
    expect(freeCalls).toHaveLength(0);
    expect(claudeCalls[0]).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low' }, fallbacks: 'default' });
  });

  it('falls back in the same call when the credit runs out, then rests Claude', async () => {
    claudeReplies.push(apiError(400, 'Your credit balance is too low to access the Anthropic API.'));
    await withLlmBudget(45000, async () => {
      expect(await invokeJson(Schema, 'sys', 'user')).toEqual({ floors: 1 });
      expect(providerLabel()).toMatch(/^Ollama/);
    });
    expect(claudeStatus()).toMatchObject({ available: false, reason: 'out of credit' });
    await invokeText('sys', 'again');
    expect(claudeCalls).toHaveLength(1); // not asked again while resting
    expect(freeCalls).toHaveLength(2);
  });

  it('rests only briefly when Claude is busy', async () => {
    claudeReplies.push(apiError(529, 'Overloaded'));
    expect(await invokeJson(Schema, 'sys', 'user')).toEqual({ floors: 1 });
    expect(claudeStatus()).toMatchObject({ available: false, reason: 'Anthropic is busy' });
  });

  it('keeps trying Claude after a one-off failure such as a timeout', async () => {
    claudeReplies.push(() => {
      throw new Anthropic.APIConnectionTimeoutError();
    });
    claudeReplies.push(reply('{"floors":2}'));
    expect(await invokeJson(Schema, 'sys', 'one')).toEqual({ floors: 1 });
    expect(await invokeJson(Schema, 'sys', 'two')).toEqual({ floors: 2 });
    expect(claudeCalls).toHaveLength(2);
  });

  it('stops for the day at the spending cap', async () => {
    vi.stubEnv('CLAUDE_DAILY_USD', '0.01');
    claudeReplies.push(reply('{"floors":3}')); // 1000 in + 500 out on Opus 5.5 = $0.014
    expect(await invokeJson(Schema, 'sys', 'one')).toEqual({ floors: 3 });
    expect(await invokeJson(Schema, 'sys', 'two')).toEqual({ floors: 1 });
    expect(claudeCalls).toHaveLength(1);
    expect(claudeStatus().reason).toMatch(/daily cap/);
  });

  it('never calls Claude without a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await invokeJson(Schema, 'sys', 'user')).toEqual({ floors: 1 });
    expect(claudeCalls).toHaveLength(0);
  });

  it('skips Claude when too little time is left for a fallback after it', async () => {
    vi.stubEnv('LLM_PROVIDER', 'openrouter');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    await withLlmBudget(12000, async () => {
      await expect(invokeJson(Schema, 'sys', 'user')).rejects.toThrow();
    });
    expect(claudeCalls).toHaveLength(0);
  });
});
