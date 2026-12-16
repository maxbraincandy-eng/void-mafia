/**
 * აზაზელი — the optional story: strict JSON, validation, 3 tries with backoff, and no story when it fails. The HTTP call is stubbed.
 *
 *   npx tsx --test src/services/oneAi.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { generateStory, parseStory, aiAvailable, aiProviders, aiModel, AI_ATTEMPTS, AI_PROVIDERS, type StoryInput } from './oneAi.js';
import { rankGroqModels } from '../ai/groqProvider.js';

const INPUT: StoryInput = {
  players: [{ name: 'გიო', role: 'მოქალაქე', expelledOnDay: 1, wasPossessedWhenExpelled: true, possessedAtNights: [0, 1] }],
  nights: [{ ღამე: 1, ეგზორცისტმა_დაიცვა: 'ნინო' }], days: [{ დღე: 1, გააძევეს: 'გიო', იყო_შეპყრობილი: true }], demonTrails: [['გიო', 'გიო']], winner: 'ხალხმა გაიმარჯვა', winners: ['გიო'],
};
const STORY = 'ღამით სანთლები ჩაქრა და აზაზელი ახალ სხეულს დაეძებდა. დილით ყველა ერთმანეთს ეჭვით უყურებდა. ეგზორცისტმა ნინო დაიცვა და ბოროტება სხვაგან გადავიდა. ბოლოს ხალხმა ხმა მისცა და გიო გააძევეს, ბნელი კი სამუდამოდ გაქრა.';
const reply = (text: string, status = 200) => new Response(JSON.stringify(status === 200 ? { content: [{ type: 'text', text }] } : { error: { type: 'overloaded_error' } }), { status, headers: { 'content-type': 'application/json' } });
const sleeps: number[] = [];
const deps = (fetchImpl: any) => ({ fetchImpl, apiKey: 'k-test', sleep: async (ms: number) => { sleeps.push(ms); }, backoffMs: 100, log: () => {} });

test('a good answer is the story; the key travels only in the header, the model from the env', async () => {
  sleeps.length = 0;
  let seen: any;
  const f = async (url: string, init: any) => { seen = { url, init }; return reply(JSON.stringify({ story: STORY })); };
  assert.equal(await generateStory(INPUT, deps(f)), STORY);
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen.init.headers['x-api-key'], 'k-test');
  assert.ok(!seen.init.body.includes('k-test'));
  assert.equal(JSON.parse(seen.init.body).model, aiModel());
  assert.deepEqual(sleeps, []);
  process.env.ONE_NIGHT_AI_MODEL = 'claude-test-9'; assert.equal(aiModel(), 'claude-test-9'); delete process.env.ONE_NIGHT_AI_MODEL;
});

test('an overloaded API (529) or any 5xx is tried 3 times with exponential backoff, then no story', async () => {
  sleeps.length = 0;
  let calls = 0;
  const f = async () => { calls++; return reply('', 529); };
  assert.equal(await generateStory(INPUT, deps(f)), null);
  assert.equal(calls, AI_ATTEMPTS); assert.deepEqual(sleeps, [100, 200]);
});

test('it recovers when a later attempt succeeds; a network error is an API error too', async () => {
  sleeps.length = 0;
  let calls = 0;
  const f = async () => { calls++; if (calls === 1) throw new Error('socket hang up'); if (calls === 2) return reply('', 500); return reply(JSON.stringify({ story: STORY })); };
  assert.equal(await generateStory(INPUT, deps(f)), STORY);
  assert.equal(calls, 3); assert.deepEqual(sleeps, [100, 200]);
});

test('a client error (401, 400) is not retried', async () => {
  let calls = 0;
  const f = async () => { calls++; return reply('', 401); };
  assert.equal(await generateStory(INPUT, deps(f)), null);
  assert.equal(calls, 1);
});

test('invalid answers give no story: not JSON, wrong shape, too short, not Georgian, a wall of text', async () => {
  for (const text of ['not json', '[]', '{"story": 5}', '{"story": "მოკლე."}', JSON.stringify({ story: 'It was a dark night. Everyone slept. Then a demon came. He took a body. Nobody noticed at all anything.' }), JSON.stringify({ story: 'ა. '.repeat(400) })]) {
    let calls = 0;
    const f = async () => { calls++; return reply(text); };
    assert.equal(await generateStory(INPUT, deps(f)), null, text.slice(0, 30));
    assert.equal(calls, 1, 'a bad answer is not retried');
  }
  assert.equal(parseStory('```json\n' + JSON.stringify({ story: STORY }) + '\n```'), STORY, 'a fenced block is still strict JSON inside');
});

const clearKeys = (): Record<string, string | undefined> => { const was: Record<string, string | undefined> = {}; for (const p of AI_PROVIDERS) { was[p.env] = process.env[p.env]; delete process.env[p.env]; } return was; };
const restoreKeys = (was: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };

test('without any key nothing is called, and the flag is false', async () => {
  const was = clearKeys();
  let calls = 0;
  assert.equal(aiAvailable(), false);
  assert.deepEqual(aiProviders(), []);
  assert.equal(await generateStory(INPUT, { fetchImpl: (async () => { calls++; return reply(''); }) as any, log: () => {} }), null);
  assert.equal(calls, 0);
  restoreKeys(was);
});

test('aiAvailable is true when ANY provider has a key (and only the keys that exist are in the chain, in order)', () => {
  const was = clearKeys();
  for (const p of AI_PROVIDERS) {
    process.env[p.env] = '  key-' + p.id + '  ';
    assert.equal(aiAvailable(), true, p.env);
    assert.deepEqual(aiProviders(), [p.id]);
    delete process.env[p.env];
  }
  process.env.OPENAI_API_KEY = 'o'; process.env.GROQ_API_KEY = 'g'; process.env.ANTHROPIC_API_KEY = '   ';
  assert.deepEqual(aiProviders(), ['groq', 'openai'], 'order is Anthropic, Groq, Gemini, OpenAI, OpenRouter; a blank key is no key');
  restoreKeys(was);
});

/** An OpenAI-style answer (Groq, Gemini, OpenAI, OpenRouter). */
const chatReply = (text: string, status = 200) => new Response(JSON.stringify(status === 200 ? { choices: [{ message: { content: text } }] } : { error: 'x' }), { status, headers: { 'content-type': 'application/json' } });
const GOOD = JSON.stringify({ story: STORY });

test('each provider is called the way its API wants it: URL, auth header, model, JSON mode; the key is never in the body', async () => {
  const seen: Record<string, any> = {};
  const f = async (url: string, init: any) => {
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'whisper-large-v3' }, { id: 'llama-3.1-8b-instant' }, { id: 'llama-3.3-70b-versatile' }, { id: 'playai-tts' }] }), { status: 200 });
    seen[url] = { init, body: JSON.parse(init.body) };
    return chatReply(GOOD);
  };
  const cases: Array<[string, string, string, (b: any) => void]> = [
    ['groq', 'https://api.groq.com/openai/v1/chat/completions', 'Bearer kg', b => { assert.equal(b.model, 'llama-3.3-70b-versatile', 'the best chat model the key can reach'); assert.deepEqual(b.response_format, { type: 'json_object' }); }],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'Bearer kgem', b => assert.equal(b.model, 'gemini-2.0-flash')],
    ['openai', 'https://api.openai.com/v1/chat/completions', 'Bearer ko', b => assert.equal(b.model, 'gpt-4o-mini')],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions', 'Bearer kor', b => assert.equal(b.response_format, undefined)],
  ];
  const keyOf: Record<string, string> = { groq: 'kg', gemini: 'kgem', openai: 'ko', openrouter: 'kor' };
  for (const [id, url, auth, check] of cases) {
    assert.equal(await generateStory(INPUT, { ...deps(f), keys: { [id]: keyOf[id] } }), STORY, id);
    const call = seen[url]; assert.ok(call, id + ' called');
    assert.equal(call.init.headers.authorization, auth);
    assert.equal(call.body.messages[0].role, 'system'); assert.ok(call.body.messages[1].content.includes('გიო'));
    assert.ok(!call.init.body.includes(keyOf[id]!), 'the key is only in the header');
    check(call.body);
  }
  assert.equal(await generateStory(INPUT, { ...deps(f), keys: { gemini: 'k' } }), STORY);
  process.env.GEMINI_MODEL = 'gemini-pinned'; await generateStory(INPUT, { ...deps(f), keys: { gemini: 'k' } });
  assert.equal(seen['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'].body.model, 'gemini-pinned'); delete process.env.GEMINI_MODEL;
});

test('the chain: a provider that fails (3 tries) or answers rubbish hands over to the next; the first valid story wins and later providers are not called', async () => {
  sleeps.length = 0;
  const calls: string[] = [];
  const f = async (url: string) => {
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }), { status: 200 });
    calls.push(new URL(url).hostname);
    if (url.includes('anthropic')) return reply('', 529);
    if (url.includes('groq')) return chatReply('not json at all');
    if (url.includes('generativelanguage')) return chatReply(GOOD);
    throw new Error('should not be reached: ' + url);
  };
  const logs: string[] = [];
  const got = await generateStory(INPUT, { ...deps(f), log: m => logs.push(m), keys: { anthropic: 'a', groq: 'g', gemini: 'm', openai: 'o' } });
  assert.equal(got, STORY);
  assert.deepEqual(calls, ['api.anthropic.com', 'api.anthropic.com', 'api.anthropic.com', 'api.groq.com', 'generativelanguage.googleapis.com'], 'Anthropic 3 times, Groq once (bad answers are not retried), then Gemini');
  assert.deepEqual(sleeps, [100, 200], 'exponential backoff between the attempts of the one that was overloaded');
  assert.ok(logs.length >= 2 && logs.every(l => !/\b(a|g|m|o)\b-?key/.test(l) && !l.includes('"a"')), 'logs name the provider and the reason only');
});

test('every provider failing gives no story (the game goes on without it); a network error and a 401 are handled per provider', async () => {
  sleeps.length = 0;
  let n = 0;
  const f = async (url: string) => { if (url.endsWith('/models')) throw new Error('offline'); n++; if (url.includes('openai.com')) return chatReply('', 401); throw new Error('socket hang up'); };
  assert.equal(await generateStory(INPUT, { ...deps(f), keys: { groq: 'g', openai: 'o' } }), null);
  assert.equal(n, AI_ATTEMPTS + 1, 'Groq (network error) 3 times with the fallback model, OpenAI (401) once');
});

test('a model the key cannot use (404) moves on to the next model of the same provider', async () => {
  const used: string[] = [];
  const f = async (url: string, init: any) => {
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'openai/gpt-oss-120b' }] }), { status: 200 });
    const model = JSON.parse(init.body).model; used.push(model);
    return model === 'llama-3.3-70b-versatile' ? chatReply('', 404) : chatReply(GOOD);
  };
  assert.equal(await generateStory(INPUT, { ...deps(f), keys: { groq: 'g' } }), STORY);
  assert.deepEqual(used, ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b']);
});

test('rankGroqModels: chat models only, the preferred first (the helper Hermes uses)', () => {
  assert.deepEqual(rankGroqModels(['whisper-large-v3', 'llama-3.1-8b-instant', 'playai-tts', 'llama-3.3-70b-versatile', '']), ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']);
});
