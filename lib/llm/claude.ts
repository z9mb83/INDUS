import Anthropic from '@anthropic-ai/sdk';

/**
 * Claude, tried before the free models when ANTHROPIC_API_KEY is set.
 *
 * Billing: this is a direct Messages API call through the official SDK, the route the Max plan's
 * monthly promotional credit pays for. The key must come from the Console organization that credit
 * sits in. Never route this through the claude CLI or the Agent SDK: those bill as Claude Code.
 *
 * When Claude can't answer, the caller moves on to the free models, and Claude rests for a while:
 * an hour when the credit has run out or the key is refused, a minute when it is busy. It also stops
 * for the day once CLAUDE_DAILY_USD is spent, so a public site can't drain the month's credit.
 * These counters live in the server's memory, so on Vercel they are per warm instance: a rough guard.
 */
export const CLAUDE_MODEL = 'claude-opus-5-5';
export const CLAUDE_LABEL = 'Claude Opus 5.5';
const USD_PER_TOKEN = { input: 4 / 1e6, output: 20 / 1e6, cacheWrite: 5 / 1e6, cacheRead: 0.2 / 1e6 };

const state = { offUntil: 0, offReason: '', day: '', spentUsd: 0 };

export function claudeKey(): string | undefined {
  return process.env.ANTHROPIC_API_KEY?.trim() || undefined;
}

export function claudeDailyCapUsd(): number {
  const raw = process.env.CLAUDE_DAILY_USD?.trim();
  const v = Number(raw);
  return raw && Number.isFinite(v) && v >= 0 ? v : 3;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function spentToday(): number {
  if (state.day !== today()) {
    state.day = today();
    state.spentUsd = 0;
  }
  return state.spentUsd;
}

/** Whether Claude should be tried now, and if not, why (for the health check). */
export function claudeStatus(): { configured: boolean; available: boolean; reason?: string; spentTodayUsd: number; capUsd: number } {
  const configured = !!claudeKey() && process.env.CLAUDE_DISABLED !== '1';
  const spent = spentToday();
  const cap = claudeDailyCapUsd();
  const base = { configured, spentTodayUsd: Math.round(spent * 1000) / 1000, capUsd: cap };
  if (!configured) return { ...base, available: false, reason: claudeKey() ? 'turned off' : 'no ANTHROPIC_API_KEY' };
  if (Date.now() < state.offUntil) return { ...base, available: false, reason: state.offReason };
  if (spent >= cap) return { ...base, available: false, reason: `daily cap of $${cap} reached` };
  return { ...base, available: true };
}

function restFor(ms: number, reason: string) {
  state.offUntil = Date.now() + ms;
  state.offReason = reason;
}

/** Test hook: forget rests and spending. */
export function resetClaudeState() {
  Object.assign(state, { offUntil: 0, offReason: '', day: '', spentUsd: 0 });
}

/** One Claude call. Returns the reply text, or throws so the caller can fall back. */
export async function askClaude(system: string, user: string, timeoutMs: number): Promise<string> {
  const apiKey = claudeKey();
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  // Pass the key and the address explicitly so no other credential or proxy in the environment is used.
  const client = new Anthropic({ apiKey, authToken: null, baseURL: 'https://api.anthropic.com', maxRetries: 0, timeout: timeoutMs });
  try {
    const res = await client.beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 8000,
      // Low effort keeps each call within the few seconds a plan request can spare.
      output_config: { effort: 'low' },
      // If Claude declines on safety grounds, the API re-runs the request on a suitable model itself.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: user }],
    });
    const u = res.usage;
    const cost =
      u.input_tokens * USD_PER_TOKEN.input +
      u.output_tokens * USD_PER_TOKEN.output +
      (u.cache_creation_input_tokens ?? 0) * USD_PER_TOKEN.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * USD_PER_TOKEN.cacheRead;
    spentToday();
    state.spentUsd += cost;
    console.log(`[claude] ${res.model} in=${u.input_tokens} out=${u.output_tokens} ~$${cost.toFixed(4)} today ~$${state.spentUsd.toFixed(3)}`);
    if (res.stop_reason === 'refusal') throw new Error('Claude declined this request');
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    if (!text) throw new Error(`Claude returned no text (stop: ${res.stop_reason})`);
    return text;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) restFor(3600_000, 'key refused');
    else if (e instanceof Anthropic.PaymentRequiredError) restFor(3600_000, 'out of credit');
    else if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) restFor(3600_000, 'out of credit');
    else if (e instanceof Anthropic.NotFoundError) restFor(3600_000, 'model not found');
    else if (e instanceof Anthropic.RateLimitError) restFor(60_000, 'rate limited');
    else if (e instanceof Anthropic.APIError && typeof e.status === 'number' && e.status >= 500) restFor(30_000, 'Anthropic is busy');
    console.warn(`[claude] falling back: ${(e as Error).message.slice(0, 200)}`);
    throw e;
  }
}
