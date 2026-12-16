/**
 * აზაზელი — the optional "ამბავი": the SERVER asks Claude for a short spooky story about the game, at the end of a
 * game. The key is only read from the environment here and goes nowhere else; the game never waits for, or depends on, this.
 *
 * The reply must be strict JSON {"story": "..."} and is validated; an API error (429, 5xx, 529 "overloaded", a dropped
 * connection) is tried 3 times with exponential backoff, and then there is simply no story.
 */
import { AI } from './oneStrings.js';

export const AI_ATTEMPTS = 3;
export const AI_BACKOFF_MS = 1000;
export const aiModel = (): string => process.env.ONE_NIGHT_AI_MODEL?.trim() || 'claude-sonnet-5-5';
export const aiAvailable = (): boolean => !!process.env.ANTHROPIC_API_KEY?.trim();

export interface StoryInput {
  players: Array<{ name: string; role: string; expelledOnDay: number | null; wasPossessedWhenExpelled: boolean | null; possessedAtNights: number[] }>;
  nights: Array<Record<string, unknown>>;
  days: Array<Record<string, unknown>>;
  demonTrails: string[][];
  winner: string;
  winners: string[];
}

export interface AiDeps { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; apiKey?: string; backoffMs?: number }

/** The model's answer -> a story, or null if it is not strict JSON with a sensible Georgian text of 3-8 sentences. */
export function parseStory(raw: string): string | null {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const story = (v as { story?: unknown }).story;
  if (typeof story !== 'string') return null;
  const s = story.replace(/\s+/g, ' ').trim();
  if (s.length < 60 || s.length > 1400) return null;
  const letters = s.replace(/[^\p{L}]/gu, '');
  const georgian = (s.match(/[Ⴀ-ჿ]/g) ?? []).length;
  if (letters.length === 0 || georgian / letters.length < 0.5) return null;
  const sentences = s.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
  return sentences >= 3 && sentences <= 8 ? s : null;
}

const retryable = (status: number): boolean => status === 429 || status === 529 || status >= 500;

/** The story, or null (no key, errors after the attempts, or an answer that is not valid). Never throws. */
export async function generateStory(input: StoryInput, deps: AiDeps = {}): Promise<string | null> {
  const key = (deps.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '').trim();
  if (!key) return null;
  const f = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const base = deps.backoffMs ?? AI_BACKOFF_MS;
  const body = JSON.stringify({
    model: aiModel(), max_tokens: 700, system: AI.system,
    messages: [{ role: 'user', content: `${AI.userIntro}\n${JSON.stringify(input)}` }],
  });
  for (let attempt = 0; attempt < AI_ATTEMPTS; attempt++) {
    try {
      const res = await f('https://api.anthropic.com/v1/messages', {
        method: 'POST', body,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
        const text = (data.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('');
        return parseStory(text);
      }
      if (!retryable(res.status)) return null;
    } catch { /* a dropped connection is tried again */ }
    if (attempt < AI_ATTEMPTS - 1) await sleep(base * 2 ** attempt);
  }
  return null;
}
