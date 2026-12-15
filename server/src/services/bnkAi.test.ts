/**
 * ბუნკერი — the AI: strict JSON, 3 tries with exponential backoff (429/5xx/529 and bad answers included), then the caller's fallback.
 * The HTTP call is stubbed; the key travels only in the header.
 *
 *   npx tsx --test src/services/bnkAi.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { generateScenario, generateEpilogue, aiModel, aiAvailable, AI_ATTEMPTS, type EpilogueInput } from './bnkAi.js';

const SC = { catastrophe: { title: 'ნაცრის წვიმა', description: 'უზარმაზარი ვულკანი ღამით ააფეთქდა. ცა რამდენიმე საათში ნაცრით დაიფარა. ქალაქები წყვდიადშია და გზები დაკეტილია. ხალხი სასოწარკვეთილი თავშესაფარს ეძებს.', outside: 'გარეთ ცივა, ჰაერი მძიმეა და საჭმელი თითქმის აღარსად არის.' }, years: 3, bunker: { size: 'საშუალო, 300 კვადრატული მეტრი', supplies: 'კონსერვები ორი წლისთვის', facilities: ['გენერატორი', 'სამედიცინო ოთახი'], problem: 'ვენტილაცია ხშირად ფუჭდება' } };
const EPI = 'ბუნკერის კარი დაიხურა და ჯგუფმა ახალი ცხოვრება დაიწყო. ექიმმა პირველივე კვირას მოაწესრიგა სამედიცინო ოთახი. ფერმერმა თესლები მიწისქვეშა ბაღში დათესა. ელექტრიკოსმა გენერატორი გამართა. ზამთარი რთული იყო, მაგრამ ყველას გაუძლო. ხუთი წლის შემდეგ ისინი პირველად გავიდნენ გარეთ.';
const INPUT: EpilogueInput = { catastrophe: { title: 'x', description: 'y', outside: 'z' }, years: 2, bunker: SC.bunker, capacity: 2, survivors: [{ name: 'ნინო', cards: { პროფესია: 'ექიმი' } }], eliminated: [{ name: 'გიო', round: 2, cards: { პროფესია: 'ბლოგერი' } }] };
const reply = (text: string, status = 200) => new Response(JSON.stringify(status === 200 ? { content: [{ type: 'text', text }] } : { error: { type: 'overloaded_error' } }), { status, headers: { 'content-type': 'application/json' } });
const sleeps: number[] = [];
const deps = (fetchImpl: any) => ({ fetchImpl, apiKey: 'k-test-secret', sleep: async (ms: number) => { sleeps.push(ms); }, backoffMs: 100 });

test('a good answer: the key is only in the x-api-key header, the model comes from the env, the prompt is Georgian JSON-only', async () => {
  sleeps.length = 0;
  let seen: any;
  const f = async (url: string, init: any) => { seen = { url, init }; return reply(JSON.stringify(SC)); };
  const sc = await generateScenario(deps(f));
  assert.equal(sc?.years, 3);
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen.init.headers['x-api-key'], 'k-test-secret');
  assert.ok(!seen.init.body.includes('k-test-secret'));
  const body = JSON.parse(seen.init.body);
  assert.equal(body.model, aiModel());
  assert.match(body.system, /JSON/);
  assert.match(body.system, /ქართულად/);
  assert.deepEqual(sleeps, []);
  process.env.BUNKER_AI_MODEL = 'claude-test-9'; assert.equal(aiModel(), 'claude-test-9'); delete process.env.BUNKER_AI_MODEL;
});

test('529 (overloaded), 429 and 5xx: three tries, waits of 100 and 200 ms, then null', async () => {
  sleeps.length = 0;
  let calls = 0;
  assert.equal(await generateScenario(deps(async () => { calls++; return reply('', 529); })), null);
  assert.equal(calls, AI_ATTEMPTS);
  assert.deepEqual(sleeps, [100, 200]);
  calls = 0; sleeps.length = 0;
  assert.equal(await generateScenario(deps(async () => { calls++; return reply('', 429); })), null);
  assert.equal(calls, 3);
});

test('an overloaded API that recovers: the second try is used', async () => {
  sleeps.length = 0;
  let calls = 0;
  const sc = await generateScenario(deps(async () => (++calls === 1 ? reply('', 529) : reply(JSON.stringify(SC)))));
  assert.ok(sc); assert.equal(calls, 2); assert.deepEqual(sleeps, [100]);
});

test('an answer that is not valid strict JSON is tried again, and fails after three', async () => {
  sleeps.length = 0;
  let calls = 0;
  assert.equal(await generateScenario(deps(async () => { calls++; return reply('Here is your catastrophe: ...'); })), null);
  assert.equal(calls, 3);
});

test('a dropped connection is tried again; a 4xx (bad key) is not', async () => {
  sleeps.length = 0;
  let calls = 0;
  assert.ok(await generateScenario(deps(async () => { if (++calls < 3) throw new Error('socket hang up'); return reply(JSON.stringify(SC)); })));
  assert.equal(calls, 3);
  calls = 0;
  assert.equal(await generateScenario(deps(async () => { calls++; return reply('', 401); })), null);
  assert.equal(calls, 1);
});

test('no key: nothing is asked at all', async () => {
  let called = false;
  assert.equal(await generateScenario({ fetchImpl: (async () => { called = true; return reply(''); }) as any, apiKey: '' }), null);
  assert.equal(called, false);
  const was = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  assert.equal(aiAvailable(), false);
  if (was) process.env.ANTHROPIC_API_KEY = was;
});

test('the epilogue: the cards go in the prompt as data, the answer must name every eliminated player; otherwise null', async () => {
  sleeps.length = 0;
  let sent: any;
  const ok = JSON.stringify({ epilogue: EPI, verdict: 'ნაწილობრივ გადარჩნენ', eliminated: { გიო: 'გიო ბლოგს გარეთაც აგრძელებს.' } });
  const e = await generateEpilogue(INPUT, deps(async (_u: string, init: any) => { sent = JSON.parse(init.body); return reply(ok); }));
  assert.equal(e?.verdict, 'partly');
  assert.match(sent.messages[0].content, /ბლოგერი/);
  assert.match(sent.system, /გადარჩნენ/);
  const bad = JSON.stringify({ epilogue: EPI, verdict: 'გადარჩნენ', eliminated: {} });
  assert.equal(await generateEpilogue(INPUT, deps(async () => reply(bad))), null);
});
