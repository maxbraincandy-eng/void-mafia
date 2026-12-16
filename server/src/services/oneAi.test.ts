/**
 * აზაზელი — the optional story: strict JSON, validation, 3 tries with backoff, and no story when it fails. The HTTP call is stubbed.
 *
 *   npx tsx --test src/services/oneAi.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { generateStory, parseStory, aiAvailable, aiModel, AI_ATTEMPTS, type StoryInput } from './oneAi.js';

const INPUT: StoryInput = {
  players: [{ name: 'გიო', role: 'მოქალაქე', expelledOnDay: 1, wasPossessedWhenExpelled: true, possessedAtNights: [0, 1] }],
  nights: [{ ღამე: 1, ეგზორცისტმა_დაიცვა: 'ნინო' }], days: [{ დღე: 1, გააძევეს: 'გიო', იყო_შეპყრობილი: true }], demonTrails: [['გიო', 'გიო']], winner: 'ხალხმა გაიმარჯვა', winners: ['გიო'],
};
const STORY = 'ღამით სანთლები ჩაქრა და აზაზელი ახალ სხეულს დაეძებდა. დილით ყველა ერთმანეთს ეჭვით უყურებდა. ეგზორცისტმა ნინო დაიცვა და ბოროტება სხვაგან გადავიდა. ბოლოს ხალხმა ხმა მისცა და გიო გააძევეს, ბნელი კი სამუდამოდ გაქრა.';
const reply = (text: string, status = 200) => new Response(JSON.stringify(status === 200 ? { content: [{ type: 'text', text }] } : { error: { type: 'overloaded_error' } }), { status, headers: { 'content-type': 'application/json' } });
const sleeps: number[] = [];
const deps = (fetchImpl: any) => ({ fetchImpl, apiKey: 'k-test', sleep: async (ms: number) => { sleeps.push(ms); }, backoffMs: 100 });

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

test('without a key nothing is called', async () => {
  const had = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  let calls = 0;
  assert.equal(aiAvailable(), false);
  assert.equal(await generateStory(INPUT, { fetchImpl: (async () => { calls++; return reply(''); }) as any }), null);
  assert.equal(calls, 0);
  if (had) process.env.ANTHROPIC_API_KEY = had;
});
