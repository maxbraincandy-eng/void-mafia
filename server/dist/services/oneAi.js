/**
 * აზაზელი — the optional "ამბავი": the SERVER asks an AI for a short spooky story about the game, at the end of a
 * game. The keys are only read from the environment here and go nowhere else (never logged); the game never waits for,
 * or depends on, this.
 *
 * Providers, tried in this order, each with the keys the repo already uses elsewhere (see ai/*Provider.ts): ANTHROPIC_API_KEY,
 * GROQ_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, and last OPENROUTER_API_KEY (the Hermes default, a free model that may not manage
 * Georgian: its answer is validated like any other). The first provider with a key that gives a VALID story wins; one that fails
 * (after its attempts) hands over to the next.
 *
 * The reply must be strict JSON {"story": "..."} and is validated; an API error (429, 5xx, 529 "overloaded", a dropped
 * connection) is tried 3 times per provider with exponential backoff, and then there is simply no story.
 */
import { AI } from './oneStrings.js';
import { rankGroqModels } from '../ai/groqProvider.js';
export const AI_ATTEMPTS = 3;
export const AI_BACKOFF_MS = 1000;
export const aiModel = () => process.env.ONE_NIGHT_AI_MODEL?.trim() || 'claude-sonnet-5-5';
/** The chain, best first, and the environment variable each one reads. */
export const AI_PROVIDERS = [
    { id: 'anthropic', env: 'ANTHROPIC_API_KEY' }, { id: 'groq', env: 'GROQ_API_KEY' }, { id: 'gemini', env: 'GEMINI_API_KEY' },
    { id: 'openai', env: 'OPENAI_API_KEY' }, { id: 'openrouter', env: 'OPENROUTER_API_KEY' },
];
const envKeys = () => Object.fromEntries(AI_PROVIDERS.map(p => [p.id, (process.env[p.env] ?? '').trim()]));
/** The providers that have a key, in the order they are tried. */
export const aiProviders = (keys = envKeys()) => AI_PROVIDERS.filter(p => !!keys[p.id]?.trim()).map(p => p.id);
export const aiAvailable = () => aiProviders().length > 0;
/** The model's answer -> a story, or null if it is not strict JSON with a sensible Georgian text of 3-8 sentences. */
export function parseStory(raw) {
    const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    let v;
    try {
        v = JSON.parse(text);
    }
    catch {
        return null;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v))
        return null;
    const story = v.story;
    if (typeof story !== 'string')
        return null;
    const s = story.replace(/\s+/g, ' ').trim();
    if (s.length < 60 || s.length > 1400)
        return null;
    const letters = s.replace(/[^\p{L}]/gu, '');
    const georgian = (s.match(/[Ⴀ-ჿ]/g) ?? []).length;
    if (letters.length === 0 || georgian / letters.length < 0.5)
        return null;
    const sentences = s.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
    return sentences >= 3 && sentences <= 8 ? s : null;
}
const retryable = (status) => status === 429 || status === 529 || status >= 500;
/** One HTTP call. A 400/404 is "this model is not for this key" (the next model is tried), another 4xx is the end of this provider. */
async function post(f, url, headers, body, pick) {
    try {
        const res = await f(url, { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers }, signal: AbortSignal.timeout(30000) });
        if (res.ok)
            return { kind: 'ok', story: parseStory(pick(await res.json())) };
        const why = `HTTP ${res.status}`;
        if (retryable(res.status))
            return { kind: 'retry', why };
        return res.status === 400 || res.status === 404 ? { kind: 'model', why } : { kind: 'fatal', why };
    }
    catch (e) {
        return { kind: 'retry', why: e?.name === 'TimeoutError' ? 'timeout' : 'network' };
    }
}
const openAiText = (j) => String(j?.choices?.[0]?.message?.content ?? '');
const userText = (input, intro = AI.userIntro) => `${intro}\n${JSON.stringify(input)}`;
/** The same preference the Hermes helper uses for Groq (ai/groqProvider.ts), applied to what the key can reach. */
async function groqModels(f, key) {
    const pin = process.env.GROQ_MODEL?.trim();
    let found = [];
    try {
        const res = await f('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) });
        if (res.ok)
            found = rankGroqModels((await res.json()).data?.map(m => String(m.id ?? '')) ?? []);
    }
    catch { /* the listing is a convenience */ }
    const list = [...(pin ? [pin] : []), ...found.slice(0, 3)];
    return list.length ? [...new Set(list)] : ['llama-3.3-70b-versatile'];
}
async function targetOf(id, key, f, pr) {
    const chat = (json) => (model, input) => JSON.stringify({
        model, max_tokens: 900, temperature: 0.8, ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: pr.system }, { role: 'user', content: userText(input, pr.intro) }],
    });
    const pin = (v, def) => [...new Set([...(v?.trim() ? [v.trim()] : []), ...def])];
    switch (id) {
        case 'anthropic':
            return {
                url: 'https://api.anthropic.com/v1/messages', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, models: [aiModel()],
                build: (model, input) => JSON.stringify({ model, max_tokens: 700, system: pr.system, messages: [{ role: 'user', content: userText(input, pr.intro) }] }),
                pick: j => (j?.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join(''),
            };
        case 'groq':
            return { url: 'https://api.groq.com/openai/v1/chat/completions', headers: { authorization: `Bearer ${key}` }, models: await groqModels(f, key), build: chat(true), pick: openAiText };
        case 'gemini':
            return { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', headers: { authorization: `Bearer ${key}` }, models: pin(process.env.GEMINI_MODEL, ['gemini-2.0-flash', 'gemini-2.5-flash']), build: chat(true), pick: openAiText };
        case 'openai':
            return { url: 'https://api.openai.com/v1/chat/completions', headers: { authorization: `Bearer ${key}` }, models: pin(process.env.OPENAI_MODEL, ['gpt-4o-mini']), build: chat(true), pick: openAiText };
        case 'openrouter':
            return { url: 'https://openrouter.ai/api/v1/chat/completions', headers: { authorization: `Bearer ${key}`, 'x-title': 'Void Mafia' }, models: pin(process.env.OPENROUTER_MODEL, ['meta-llama/llama-3.1-8b-instruct:free']), build: chat(false), pick: openAiText };
    }
}
/** One provider: up to AI_ATTEMPTS calls with exponential backoff; a model the key cannot use moves on to the next model. A story or null. */
async function askProvider(id, key, input, d) {
    const t = await targetOf(id, key, d.f, d.pr);
    let mi = 0;
    for (let attempt = 0; attempt < AI_ATTEMPTS; attempt++) {
        const r = await post(d.f, t.url, t.headers, t.build(t.models[mi], input), t.pick);
        if (r.kind === 'ok') {
            if (!r.story)
                d.log(`[one-ai] ${id}: the answer was not a valid story`);
            return r.story;
        }
        d.log(`[one-ai] ${id}: ${r.why}${attempt < AI_ATTEMPTS - 1 && r.kind !== 'fatal' ? ' — trying again' : ''}`);
        if (r.kind === 'fatal')
            return null;
        if (r.kind === 'model') {
            if (mi + 1 >= t.models.length)
                return null;
            mi++;
            continue;
        }
        if (attempt < AI_ATTEMPTS - 1)
            await d.sleep(d.base * 2 ** attempt);
    }
    return null;
}
/**
 * The story, or null (no key, errors after the attempts of every provider, or answers that are not valid). Never throws.
 * `deps.keys` (tests) replaces the environment; `deps.apiKey` is the Anthropic key alone (the provider is then the only one).
 */
export async function generateStory(input, deps = {}) {
    const keys = deps.keys ?? (deps.apiKey !== undefined ? { anthropic: deps.apiKey } : envKeys());
    const d = {
        f: deps.fetchImpl ?? fetch, sleep: deps.sleep ?? ((ms) => new Promise(r => setTimeout(r, ms))), base: deps.backoffMs ?? AI_BACKOFF_MS,
        log: deps.log ?? ((m) => console.warn(m)),
        pr: { system: deps.system ?? AI.system, intro: deps.userIntro ?? AI.userIntro },
    };
    for (const id of aiProviders(keys)) {
        try {
            const story = await askProvider(id, keys[id].trim(), input, d);
            if (story)
                return story;
        }
        catch (e) {
            d.log(`[one-ai] ${id}: ${e?.name ?? 'error'}`);
        }
    }
    return null;
}
//# sourceMappingURL=oneAi.js.map