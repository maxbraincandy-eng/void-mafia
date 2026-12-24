/**
 * «⏰ დაგეგმვა»: nothing before the time, exactly once, after a restart too, not from a muted or banned account, and only the
 * sender's to change. The clock is handed in.
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/scheduledDm.db.test.ts
 *
 * It works in a schema of its own.
 */
import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';
import postgres from 'postgres';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the scheduled message tests';
const SCHEMA = 'scheduled_dm_test';
if (url) process.env.DATABASE_URL = `${url}${url.includes('?') ? '&' : '?'}search_path=${SCHEMA}`;

let db: typeof import('./db.js');
let S: typeof import('./services/scheduledDmService.js');
let D: typeof import('./services/dmService.js');
let W: typeof import('./scheduledDmSocket.js');

const NOW = Date.parse('2026-12-24T12:00:00+04:00');
const MIDNIGHT = Date.parse('2027-01-01T00:00:00+04:00');
const ANN = 'sd_ann', BOB = 'sd_bob', CAT = 'sd_cat', DAN = 'sd_dan';
const VOICE = { maxChars: 10_000, maxSeconds: 60, fx: (f: string) => (f === 'tenor' ? f : null) };
const CLIP = 'data:audio/webm;base64,AAAA';

before(async () => {
  if (!url) return;
  const admin = postgres(url, { onnotice: () => {} });
  await admin.unsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await admin.unsafe(`CREATE SCHEMA ${SCHEMA}`);
  await admin.end({ timeout: 1 });
  db = await import('./db.js'); await db.initializeDatabase();
  S = await import('./services/scheduledDmService.js');
  D = await import('./services/dmService.js');
  W = await import('./scheduledDmSocket.js');
});
after(async () => {
  if (!url) return;
  await db.sql.unsafe(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await db.sql.end({ timeout: 1 });
});
beforeEach(async () => {
  if (!url) return;
  for (const t of ['players', 'follows', 'friendships', 'conversations', 'direct_messages', 'scheduled_dms', 'scheduled_dm_clips', 'mutes', 'bans']) await db.sql`DELETE FROM ${db.sql(t)}`;
  for (const id of [ANN, BOB, CAT, DAN, 'guest_x']) await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${id}, '🎩', 1, 1)`;
  await db.sql`INSERT INTO follows (follower_id, following_id, created_at) VALUES (${ANN}, ${BOB}, 1)`;
  await db.sql`INSERT INTO friendships (id, from_id, to_id, status, created_at) VALUES ('f1', ${CAT}, ${ANN}, 'accepted', 1)`;
});

const seen: Array<{ kind: 'sent' | 'failed'; to: string }> = [];
const announce = { sent: (d: { receiverId: string }) => { seen.push({ kind: 'sent', to: d.receiverId }); }, failed: (f: { receiverId: string }) => { seen.push({ kind: 'failed', to: f.receiverId }); } };
const run = (now: number) => S.deliverDue(announce, now);
const messages = async () => await db.sql`SELECT * FROM direct_messages ORDER BY created_at` as any[];
const conversations = async () => await db.sql`SELECT * FROM conversations` as any[];
const text = (to: string[], sendAt = MIDNIGHT, extra: object = {}) => S.createScheduled(ANN, { to, type: 'text', text: 'გილოცავ!', sendAt, ...extra }, VOICE, NOW);

test('the recipient has nothing before the time, and the message arrives marked', { skip }, async () => {
  const r = await text([BOB]);
  assert.deepEqual(r, { count: 1, sendAt: MIDNIGHT, names: [BOB] });
  assert.equal(await run(MIDNIGHT - 1), 0);
  assert.equal((await messages()).length, 0);
  assert.equal((await conversations()).length, 0, 'not even an empty chat');
  assert.equal((await S.listScheduled(BOB)).length, 0, 'only the sender is ever told');
  assert.equal(await run(MIDNIGHT), 1);
  const [c] = await conversations();
  assert.equal(c.last_message, 'გილოცავ!');
  assert.equal(await D.getTotalUnread(BOB), 1);
  const [m] = await D.getMessages(c.id, BOB);
  assert.equal(m!.scheduled, 'newyear');
  assert.equal(m!.senderId, ANN);
  assert.equal(m!.createdAt, MIDNIGHT);
  assert.equal((await S.listScheduled(ANN, MIDNIGHT)).length, 0);
  await text([BOB], NOW + 60_000);
  await run(NOW + 60_000);
  assert.equal((await messages()).find(x => x.created_at == NOW + 60_000).scheduled, 'later');
});

test('exactly once, however many runners there are', { skip }, async () => {
  await text([BOB, CAT]);
  seen.length = 0;
  const counts = await Promise.all(Array.from({ length: 5 }, () => run(MIDNIGHT)));
  await run(MIDNIGHT + 60_000);
  assert.equal(counts.reduce((a, b) => a + b, 0), 2);
  assert.equal((await messages()).length, 2);
  assert.deepEqual(seen.map(s => s.to).sort(), [BOB, CAT]);
});

test('what fell due while the server was down goes out at the next start', { skip }, async () => {
  await text([BOB], NOW + 60_000);
  assert.equal(await run(NOW + 3 * 86_400_000), 1);
});

test('muted or banned at send time: not delivered, and the sender is told why', { skip }, async () => {
  await text([BOB]);
  await db.sql`INSERT INTO mutes (id, player_id, muted_by, muted_by_name, reason, issued_at, expires_at, active) VALUES ('m1', ${ANN}, 'x', 'x', '', 1, ${Date.now() + 3_600_000}, 1)`;
  seen.length = 0;
  assert.equal(await run(MIDNIGHT), 0);
  assert.equal((await messages()).length, 0);
  assert.deepEqual(seen, [{ kind: 'failed', to: BOB }]);
  const [f] = await S.listScheduled(ANN, MIDNIGHT);
  assert.equal(f!.status, 'failed'); assert.match(f!.reason, /დადუმებული/);
  await assert.rejects(text([BOB]), /დადუმებული/, 'and nothing new is taken');
  await db.sql`DELETE FROM mutes`;
  assert.equal(await run(MIDNIGHT + 1000), 0, 'a failed one is not sent later');
  await S.cancelScheduled(ANN, f!.id);
  await text([BOB]);
  await db.sql`INSERT INTO bans (id, player_id, banned_by, banned_by_name, reason, issued_at, expires_at, active) VALUES ('b1', ${ANN}, 'x', 'x', '', 1, ${Date.now() + 3_600_000}, 1)`;
  assert.equal(await run(MIDNIGHT), 0);
});

test('the sender edits, moves and cancels until it is sent; nobody else can', { skip }, async () => {
  await text([BOB]);
  const [p] = await S.listScheduled(ANN, NOW);
  await assert.rejects(S.updateScheduled(BOB, p!.id, { text: 'x' }, NOW));
  await assert.rejects(S.cancelScheduled(BOB, p!.id));
  await assert.rejects(S.updateScheduled(ANN, p!.id, { sendAt: NOW - 1 }, NOW), /გავიდა/);
  await S.updateScheduled(ANN, p!.id, { text: 'ახალი ტექსტი', sendAt: NOW + 120_000 }, NOW);
  assert.equal(await run(NOW + 119_999), 0);
  assert.equal(await run(NOW + 120_000), 1);
  assert.equal((await messages())[0].text, 'ახალი ტექსტი');
  await assert.rejects(S.updateScheduled(ANN, p!.id, { text: 'გვიან' }, NOW + 121_000), /უკვე/);
  await assert.rejects(S.cancelScheduled(ANN, p!.id), /უკვე/);
  await text([BOB]);
  await S.cancelScheduled(ANN, (await S.listScheduled(ANN, NOW))[0]!.id);
  assert.equal(await run(MIDNIGHT), 0);
});

test('who, how many and when', { skip }, async () => {
  await assert.rejects(text([DAN]), /მიჰყვები/);
  await assert.rejects(text([ANN]), /აირჩიე/);
  await assert.rejects(text([]), /აირჩიე/);
  await assert.rejects(text([BOB], NOW), /გავიდა/);
  await assert.rejects(text([BOB], NOW + 400 * 86_400_000), /ერთი წლით/);
  await assert.rejects(S.createScheduled(ANN, { to: [BOB], text: '  ', sendAt: MIDNIGHT }, VOICE, NOW), /ტექსტი/);
  await assert.rejects(S.createScheduled('guest_x', { to: [BOB], text: 'a', sendAt: MIDNIGHT }, VOICE, NOW), /რეგისტრირებული/);
  await assert.rejects(text(Array.from({ length: 21 }, (_, i) => `x${i}`)), /20/);
  // the chat it was opened in is allowed, once there is a chat
  await assert.rejects(text([DAN], MIDNIGHT, { chatWith: DAN }), /მიჰყვები/);
  await D.getOrCreateConversation(ANN, DAN);
  assert.equal((await text([DAN, BOB], MIDNIGHT, { chatWith: DAN })).count, 2);
  for (let i = 2; i < S.SCHEDULE_LIMITS.pending; i++) await text([BOB]);
  await assert.rejects(text([BOB]), /ძალიან ბევრია/);
});

test('one voice greeting to several friends keeps one clip, and drops it when all are gone', { skip }, async () => {
  await S.createScheduled(ANN, { to: [BOB, CAT], type: 'voice', audioData: CLIP, duration: 4.5, fx: 'tenor', sendAt: MIDNIGHT }, VOICE, NOW);
  const clips = async () => (await db.sql`SELECT id FROM scheduled_dm_clips` as any[]).length;
  assert.equal(await clips(), 1);
  assert.equal((await S.listScheduled(ANN, NOW))[0]!.text, '', 'the list does not carry the sound');
  assert.equal(await run(MIDNIGHT), 2);
  const all = await messages();
  assert.deepEqual(all.map(m => [m.type, m.text, m.audio_fx]), [['voice', CLIP, 'tenor'], ['voice', CLIP, 'tenor']]);
  assert.equal(await clips(), 0);
});

test('over the socket: scheduled, then delivered like any message (popup when online, push when not)', { skip }, async () => {
  const events: Array<[string, string]> = [], pushed: string[] = [];
  const deps = {
    ok: (data: unknown) => ({ ok: true, data }), err: (error: string) => ({ ok: false, error }), voiceRules: async () => VOICE,
    emitTo: (userId: string, event: string) => { events.push([userId, event]); return userId !== CAT; },
    push: async (userId: string) => { pushed.push(userId); }, senderCard: async () => ({ username: 'Ann', avatar: '' }),
  };
  const handlers = new Map<string, (...a: any[]) => void>();
  W.registerScheduledDmHandlers({ data: { profileId: ANN }, on: (e: string, f: any) => handlers.set(e, f) }, deps);
  const call = (e: string, ...a: unknown[]) => new Promise<any>(done => handlers.get(e)!(...a, done));
  assert.deepEqual((await call('dm:schedule_people')).data.map((p: any) => p.id), [BOB, CAT]);
  const at = Date.now() + 31_000;
  assert.equal((await call('dm:schedule_create', { to: [BOB, CAT], text: 'ჰეი', sendAt: at })).ok, true);
  assert.equal((await call('dm:schedule_list')).data.length, 2);
  await S.deliverDue(W.announcer(deps), at);
  assert.deepEqual(events.filter(e => e[1] === 'dm:new_message').map(e => e[0]).sort(), [BOB, CAT]);
  assert.equal(events.filter(e => e[1] === 'dm:schedule_sent' && e[0] === ANN).length, 2);
  assert.deepEqual(pushed, [CAT]);
});
