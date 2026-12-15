/**
 * ბუნკერი — the AI, SERVER-SIDE only: the catastrophe + bunker at the start and the epilogue at the end. The key is read
 * from the environment here and goes nowhere else. The game never depends on it: an API error (429, 5xx, 529 "overloaded",
 * a dropped connection) or an answer that is not valid strict JSON is tried 3 times with exponential backoff, and then
 * the caller uses its fallback (one of ten written scenarios; a rule-based epilogue).
 */
import { AI } from './bnkStrings.js';
import { parseScenario, parseEpilogue, type Scenario, type Epilogue } from './bnkCore.js';

export const AI_ATTEMPTS = 3;
export const AI_BACKOFF_MS = 1000;
export const aiModel = (): string => process.env.BUNKER_AI_MODEL?.trim() || 'claude-sonnet-5-5';
export const aiAvailable = (): boolean => !!process.env.ANTHROPIC_API_KEY?.trim();

export interface AiDeps { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; apiKey?: string; backoffMs?: number; timeoutMs?: number }

const retryable = (status: number): boolean => status === 429 || status === 529 || status >= 500;

/** The model's text for a prompt, parsed by `parse` (null = not valid); up to AI_ATTEMPTS tries. Null when none worked. Never throws. */
async function ask<T>(system: string, user: string, maxTokens: number, parse: (text: string) => T | null, deps: AiDeps): Promise<T | null> {
  const key = (deps.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '').trim();
  if (!key) return null;
  const f = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const base = deps.backoffMs ?? AI_BACKOFF_MS;
  const body = JSON.stringify({ model: aiModel(), max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] });
  for (let attempt = 0; attempt < AI_ATTEMPTS; attempt++) {
    try {
      const res = await f('https://api.anthropic.com/v1/messages', {
        method: 'POST', body,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        signal: AbortSignal.timeout(deps.timeoutMs ?? 16_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
        const text = (data.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('');
        const v = parse(text);
        if (v) return v;
      } else if (!retryable(res.status)) return null;
    } catch { /* a dropped connection or a timeout is tried again */ }
    if (attempt < AI_ATTEMPTS - 1) await sleep(base * 2 ** attempt);
  }
  return null;
}

export const generateScenario = (deps: AiDeps = {}): Promise<Scenario | null> => ask(AI.setupSystem, AI.setupUser, 1200, parseScenario, deps);

export interface EpilogueInput {
  catastrophe: { title: string; description: string; outside: string };
  years: number;
  bunker: Scenario['bunker'];
  capacity: number;
  survivors: Array<{ name: string; cards: Record<string, string> }>;
  eliminated: Array<{ name: string; round: number; cards: Record<string, string> }>;
}
export const generateEpilogue = (input: EpilogueInput, deps: AiDeps = {}): Promise<Epilogue | null> =>
  ask(AI.epilogueSystem, `${AI.epilogueIntro}\n${JSON.stringify(input)}`, 1800, t => parseEpilogue(t, input.eliminated.map(e => e.name)), deps);
