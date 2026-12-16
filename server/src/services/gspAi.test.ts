/**
 * ჭორიანი სოფელი — the optional recap reuses Azazel's provider chain with its own prompt: strict JSON, validation, retries, fallback. The HTTP call is stubbed.
 *
 *   npx tsx --test src/services/gspAi.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { generateRecap, aiAvailable, type RecapInput } from './gspAi.js';
import { generateStory } from './oneAi.js';
import { AI } from './gspStrings.js';
import { AI as ONE_AI } from './oneStrings.js';

const INPUT: RecapInput = {
  players: [{ name: 'გიო', role: 'ჭორიკანა', expelledOnDay: 1 }], nights: [{ ღამე: 1, ჭორები: [{ ჭორიკანა: 'გიო', ჭორი: 'ნინო ღამით მაცივარს ესაუბრება და პასუხს ელოდება.', გაიგეს: ['დათო'] }] }],
  days: [{ დღე: 1, გააძევეს: 'გიო', იყო_ჭორიკანა: true }], winner: 'სოფელმა გაიმარჯვა', winners: ['ნინო'],
};
const STORY = 'პირველ ღამეს გიომ ნინოს შესახებ სასაცილო ჭორი გაავრცელა და დათო გაჩუმდა. დღისით სოფელი დიდხანს კამათობდა. ბოლოს ყველამ გიოს მისცა ხმა. ასე დასრულდა ჭორების ღამე და სოფელმა გაიმარჯვა.';
const ok = (text: string) => new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200, headers: { 'content-type': 'application/json' } });
const deps = (fetchImpl: any, extra: object = {}) => ({ fetchImpl, apiKey: 'k-test', sleep: async () => {}, backoffMs: 1, log: () => {}, ...extra });

test('the recap is asked with ITS OWN prompt (not Azazel\'s), the real history, and the key only in the header', async () => {
  let seen: any;
  const f = async (url: string, init: any) => { seen = { url, init }; return ok(JSON.stringify({ story: STORY })); };
  assert.equal(await generateRecap(INPUT, deps(f)), STORY);
  const body = JSON.parse(seen.init.body);
  assert.equal(body.system, AI.system); assert.notEqual(body.system, ONE_AI.system);
  assert.ok(body.messages[0].content.startsWith(AI.userIntro));
  assert.ok(body.messages[0].content.includes('ნინო ღამით მაცივარს'));
  assert.equal(seen.init.headers['x-api-key'], 'k-test'); assert.ok(!seen.init.body.includes('k-test'));
});

test('Azazel\'s own story still uses Azazel\'s prompt (the shared helper did not change it)', async () => {
  let body: any;
  const f = async (_u: string, init: any) => { body = JSON.parse(init.body); return ok(JSON.stringify({ story: STORY })); };
  await generateStory({ x: 1 }, deps(f));
  assert.equal(body.system, ONE_AI.system);
});

test('retries 3 times with backoff on 5xx, falls through to the next provider, and gives null when everything fails; invalid JSON is not a recap', async () => {
  let calls = 0;
  const f = async () => { calls++; return new Response('{}', { status: 529 }); };
  assert.equal(await generateRecap(INPUT, deps(f)), null);
  assert.equal(calls, 3);
  const order: string[] = [];
  const f2 = async (url: string) => { order.push(new URL(url).host); return url.includes('anthropic') ? new Response('{}', { status: 500 }) : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ story: STORY }) } }] }), { status: 200 }); };
  const r = await generateRecap(INPUT, { fetchImpl: f2 as any, keys: { anthropic: 'a', openai: 'o' }, sleep: async () => {}, backoffMs: 1, log: () => {} });
  assert.equal(r, STORY);
  assert.ok(order[0]!.includes('anthropic') && order.at(-1)!.includes('openai'));
  for (const bad of ['not json', '{"story": 5}', '{"story": "მოკლე."}']) assert.equal(await generateRecap(INPUT, deps(async () => ok(bad))), null);
});

test('no key = no recap and the game is told it is off', async () => {
  for (const k of ['ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[k];
  assert.equal(aiAvailable(), false);
  assert.equal(await generateRecap(INPUT, { sleep: async () => {}, log: () => {}, fetchImpl: (async () => { throw new Error('no network expected'); }) as any }), null);
});
