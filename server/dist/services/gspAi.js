/**
 * ჭორიანი სოფელი — the optional "🎙 მთხრობელის შეჯამება": at the end of a game the SERVER asks an AI for a short, funny recap of what really
 * happened. It reuses Azazel's provider chain (oneAi.ts: Anthropic -> Groq -> Gemini -> OpenAI -> OpenRouter, strict JSON {"story": "..."},
 * 3 tries with backoff each, validated Georgian text of 3-8 sentences); only the prompt is its own. The game never waits for it, and
 * the keys are only read from the environment there. During the game itself only templates are used — no AI.
 */
import { AI } from './gspStrings.js';
import { generateStory, aiAvailable, aiProviders } from './oneAi.js';
export { aiAvailable, aiProviders };
/** The recap, or null (no key, errors after the attempts of every provider, or answers that are not valid). Never throws. */
export const generateRecap = (input, deps = {}) => generateStory(input, { system: AI.system, userIntro: AI.userIntro, ...deps });
//# sourceMappingURL=gspAi.js.map