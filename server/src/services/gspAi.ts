/**
 * ჭორიანი სოფელი — the optional "🎙 მთხრობელის შეჯამება": at the end of a game the SERVER asks an AI for a short, funny recap of what really
 * happened. It reuses Azazel's provider chain (oneAi.ts: Anthropic -> Groq -> Gemini -> OpenAI -> OpenRouter, strict JSON {"story": "..."},
 * 3 tries with backoff each, validated Georgian text of 3-8 sentences); only the prompt is its own. The game never waits for it, and
 * the keys are only read from the environment there. During the game itself only templates are used — no AI.
 */
import { AI } from './gspStrings.js';
import { generateStory, aiAvailable, aiProviders, type AiDeps } from './oneAi.js';

export { aiAvailable, aiProviders };

export interface RecapInput {
  players: Array<{ name: string; role: string; expelledOnDay: number | null }>;
  nights: Array<Record<string, unknown>>;
  days: Array<Record<string, unknown>>;
  winner: string;
  winners: string[];
}

/** The recap, or null (no key, errors after the attempts of every provider, or answers that are not valid). Never throws. */
export const generateRecap = (input: RecapInput, deps: AiDeps = {}): Promise<string | null> =>
  generateStory(input, { system: AI.system, userIntro: AI.userIntro, ...deps });
