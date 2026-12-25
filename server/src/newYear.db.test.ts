/**
 * New Year: the calendar's claim rules across Tbilisi midnights (the clock is handed in), the 31 December frame, and the
 * official party (written once, on air at its time, open until 02:00 without a speaker).
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/newYear.db.test.ts
 *
 * It works in a schema of its own, so the other database tests never see its party or its calendar.
 */
import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';
import postgres from 'postgres';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the New Year tests';
const SCHEMA = 'newyear_test';
if (url) process.env.DATABASE_URL = `${url}${url.includes('?') ? '&' : '?'}search_path=${SCHEMA}`;

let db: typeof import('./db.js');
let C: typeof import('./services/newYearCalendar.js');
let P: typeof import('./services/newYearParty.js');
let S: typeof import('./services/eventService.js');
let R: typeof import('./services/eventRoom.js');
let H: typeof import('./eventSocket.js');
let N: typeof import('./newYearSocket.js');

/** a moment in Tbilisi */
const at = (s: string): number => Date.parse(`${s}+04:00`);
const ANN = 'ny_ann', BOB = 'ny_bob', OWNER = 'ny_owner', LATER_OWNER = 'ny_owner2';

before(async () => {
  if (!url) return;
  const admin = postgres(url, { onnotice: () => {} });
  await admin.unsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await admin.unsafe(`CREATE SCHEMA ${SCHEMA}`);
  await admin.end({ timeout: 1 });
  db = await import('./db.js'); await db.initializeDatabase();
  C = await import('./services/newYearCalendar.js');
  P = await import('./services/newYearParty.js');
  S = await import('./services/eventService.js');
  R = await import('./services/eventRoom.js');
  H = await import('./eventSocket.js');
  N = await import('./newYearSocket.js');
});
after(async () => {
  if (!url) return;
  await db.sql.unsafe(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await db.sql.end({ timeout: 1 });
});

const person = async (id: string, level: string | null = null, joined = 1000) => {
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, moderator_level, coins) VALUES (${id}, ${id}, '🎩', ${joined}, ${joined}, ${level}, 100)`;
};
beforeEach(async () => {
  if (!url) return;
  for (const t of ['players', 'coin_transactions', 'ny_calendar_claims', 'community_events', 'community_event_participants', 'community_event_attendance']) await db.sql`DELETE FROM ${db.sql(t)}`;
  await db.sql`DELETE FROM app_settings WHERE key = ${C.NY_CALENDAR.startKey}`;
  R._resetLiveRooms(); H._resetEventSocket();
  await person(ANN); await person(BOB);
});

const coins = async (id: string) => Number((await db.sql`SELECT coins FROM players WHERE id = ${id}` as any[])[0].coins);
const ledger = async (id: string) => await db.sql`SELECT amount, description, balance_after FROM coin_transactions WHERE player_id = ${id} ORDER BY created_at` as any[];

test('the calendar starts the first day the code runs, and that day is written once', { skip }, async () => {
  assert.equal(await C.calendarStart(at('2026-11-30T12:00:00')), null, 'before the season nothing is written');
  assert.equal(await C.calendarStart(at('2026-12-24T23:59:59')), '2026-12-24');
  assert.equal(await C.calendarStart(at('2026-12-28T10:00:00')), '2026-12-24', 'a later day does not move it');
  const s = await C.calendarState(ANN, at('2026-12-26T10:00:00'));
  assert.equal(s.active, true);
  assert.equal(s.boxes[0]!.day, '2026-12-24');
  assert.equal(s.boxes.at(-1)!.day, '2027-01-14');
  assert.equal(s.boxes.length, 22);
  assert.deepEqual(s.boxes.slice(0, 4).map(b => b.state), ['missed', 'missed', 'today', 'locked']);
  assert.equal(s.boxes[2]!.coins, null, 'an ordinary box keeps its surprise');
  assert.equal(s.boxes.find(b => b.day === '2026-12-31')!.coins, 50);
  assert.equal((await C.calendarState(ANN, at('2027-01-15T00:00:00'))).active, false);
});

test('a box opens only on its own Tbilisi day, to the second', { skip }, async () => {
  await C.calendarStart(at('2026-12-24T12:00:00'));
  // 23:59:59 in Tbilisi is still the 24th (19:59:59 UTC)
  await assert.rejects(C.openBox(ANN, '2026-12-25', at('2026-12-24T23:59:59')), /თავის დღეს/);
  assert.equal((await C.openBox(ANN, '2026-12-24', at('2026-12-24T23:59:59'))).coins, 10);
  await assert.rejects(C.openBox(ANN, '2026-12-24', at('2026-12-25T00:00:00')), /თავის დღეს/, 'yesterday is gone');
  assert.equal((await C.openBox(ANN, '2026-12-25', at('2026-12-25T00:00:00'))).coins, 20);
  await assert.rejects(C.openBox(ANN, '2027-01-15', at('2027-01-15T00:00:00')), /დახურულია/);
  await assert.rejects(C.openBox(ANN, undefined, at('2026-12-26T12:00:00')), /თავის დღეს/);
  assert.equal(await coins(ANN), 130);
  assert.deepEqual((await ledger(ANN)).map(r => [Number(r.amount), r.description]), [[10, 'საახალწლო კალენდარი · 24 დეკემბერი'], [20, 'საახალწლო კალენდარი · 25 დეკემბერი']]);
  assert.equal((await C.calendarState(ANN, at('2026-12-25T12:00:00'))).boxes[1]!.state, 'opened');
});

test('many taps at once pay once', { skip }, async () => {
  const now = at('2026-12-24T12:00:00');
  const all = await Promise.all(Array.from({ length: 8 }, () => C.openBox(ANN, '2026-12-24', now)));
  assert.equal(all.filter(r => !r.already).length, 1);
  assert.equal(await coins(ANN), 110);
  assert.equal((await ledger(ANN)).length, 1);
});

test('guests, bots and nobody get no boxes', { skip }, async () => {
  await person('guest_1');
  const now = at('2026-12-24T12:00:00');
  for (const id of ['guest_1', 'bot_1', '']) await assert.rejects(C.openBox(id, '2026-12-24', now));
  await assert.rejects(C.openBox('ny_nobody', '2026-12-24', now));
  assert.equal((await C.calendarState('guest_1', now)).eligible, false);
  assert.equal(await coins('guest_1'), 100);
});

test('31 December gives the frame once, keeps what was there, and 1 and 14 January give 100', { skip }, async () => {
  await db.sql`UPDATE players SET cosmetics = ${JSON.stringify({ equippedFrame: 'frame_gold', unlockedItems: ['frame_gold'] })} WHERE id = ${ANN}`;
  await C.calendarStart(at('2026-12-24T12:00:00'));
  const r = await C.openBox(ANN, '2026-12-31', at('2026-12-31T23:59:00'));
  assert.equal(r.coins, 50); assert.equal(r.frame, 'frame_ny_calendar_2027');
  assert.equal((await C.openBox(ANN, '2026-12-31', at('2026-12-31T23:59:30'))).already, true);
  const cos = JSON.parse((await db.sql`SELECT cosmetics FROM players WHERE id = ${ANN}` as any[])[0].cosmetics);
  assert.deepEqual(cos, { equippedFrame: 'frame_gold', unlockedItems: ['frame_gold', 'frame_ny_calendar_2027'] });
  assert.equal((await C.openBox(ANN, '2027-01-01', at('2027-01-01T00:00:00'))).coins, 100);
  assert.equal((await C.openBox(ANN, '2027-01-14', at('2027-01-14T23:59:59'))).coins, 100);
});

test('what one account can get in all', { skip }, async () => {
  let total = 0;
  for (let t = at('2026-12-24T12:00:00'); t <= at('2027-01-14T12:00:00'); t += 86_400_000) total += (await C.openBox(ANN, C.tbilisiDay(t), t)).coins;
  assert.equal(total, 580);
});

test('the socket takes the day from the phone and the clock from the server', { skip }, async () => {
  const handlers = new Map<string, (...a: any[]) => void>();
  const sent: unknown[] = [];
  N.registerNewYearHandlers({ data: { profileId: null }, on: (e: string, f: any) => handlers.set(e, f), emit: (...a: unknown[]) => { sent.push(a); } }, { ok: d => ({ ok: true, data: d }), err: error => ({ ok: false, error }) });
  const call = (e: string, ...a: unknown[]) => new Promise<any>(done => handlers.get(e)!(...a, done));
  assert.ok(Math.abs((await call('ny:time')).data.now - Date.now()) < 2000);
  assert.equal((await call('ny:open', { day: '2026-12-31' })).ok, false);
  assert.equal(sent.length, 0);
});

// ── the party ──
const emitted: string[] = [];
const io = { emit: (e: string) => { emitted.push(e); return true; }, to: () => ({ emit: () => true }), socketsLeave: () => {} } as any;
const deps = { ok: (d: unknown) => d, err: (m: string) => m, notify: async () => {}, followerIds: async () => [], silencedBecause: async () => null, blockedText: () => false, report: async () => {}, evictVoice: () => {}, videoMode: () => 'sfu' as const, voiceP2P: () => false, unseen: () => false };
const party = async () => await db.sql`SELECT * FROM community_events WHERE id = ${P.NY_PARTY.id}` as any[];

test('with no owner account there is no party, and nothing breaks', { skip }, async () => {
  assert.equal(await P.ensureNewYearParty(at('2026-12-24T12:00:00')), 'no_owner');
  await H.runNewYearParty(io, at('2026-12-31T23:40:00'));
  assert.equal((await party()).length, 0);
});

test('the party is written once, hosted by the first owner, and the banner tells a week ahead', { skip }, async () => {
  await person(LATER_OWNER, 'owner', 5000); await person(OWNER, 'owner', 2000);
  assert.equal(await P.ensureNewYearParty(at('2026-11-20T12:00:00')), 'out_of_season');
  const all = await Promise.all(Array.from({ length: 6 }, () => P.ensureNewYearParty(at('2026-12-24T12:00:00'))));
  assert.equal(all.filter(x => x === 'created').length, 1);
  const rows = await party();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].created_by, OWNER);
  assert.equal(Number(rows[0].event_at), Date.parse('2026-12-31T19:30:00Z'), '23:30 in Tbilisi');
  assert.equal(P.NY_PARTY.midnight, Date.parse('2026-12-31T20:00:00Z'));
  assert.equal((await S.eventSummary(at('2026-12-25T12:00:00'))).next?.id, P.NY_PARTY.id);
  assert.equal((await S.eventSummary(at('2026-12-22T12:00:00'))).next?.id, P.NY_PARTY.id, 'every scheduled meetup is counted, however far ahead');
  await assert.rejects(S.startEvent(OWNER, P.NY_PARTY.id, at('2026-12-28T12:00:00')), /23:30/, 'an early tap does not spend the night');
  // the owner cancels: it stays cancelled
  await S.cancelEvent(OWNER, P.NY_PARTY.id, false);
  assert.equal(await P.ensureNewYearParty(at('2026-12-30T12:00:00')), 'exists');
  await H.runNewYearParty(io, at('2026-12-31T23:40:00'));
  assert.equal((await party())[0].status, 'cancelled');
});

test('it goes on air at 23:30 by itself and stays open without a speaker until 02:00', { skip }, async () => {
  await person(OWNER, 'owner');
  await H.runNewYearParty(io, at('2026-12-31T23:29:40'));
  assert.equal((await party())[0].status, 'scheduled');
  await H.runNewYearParty(io, at('2026-12-31T23:30:00'));
  assert.equal((await party())[0].status, 'live');
  // no host for hours: an ordinary event would be over after ten minutes
  for (const t of ['2026-12-31T23:30:05', '2026-12-31T23:55:00', '2027-01-01T00:30:00', '2027-01-01T01:59:40']) {
    await H.runEventTick(io, deps, at(t));
    assert.equal((await party())[0].status, 'live', t);
  }
  const room = R.getLiveRoom(P.NY_PARTY.id)!;
  assert.deepEqual(R.enterRoom(room, { id: ANN, name: 'Ann', avatar: '', avatarUrl: null }, { socketId: 's1', now: at('2027-01-01T01:59:50') }), { ok: true });
  assert.deepEqual(R.raiseHand(room, ANN, true), { ok: true });
  await H.runEventTick(io, deps, at('2027-01-01T02:00:00'));
  assert.equal((await party())[0].status, 'ended');
  await H.runNewYearParty(io, at('2027-01-01T01:00:00'));
  assert.equal((await party())[0].status, 'ended', 'it does not start again');
});

test('other live events still end when their speaker is gone', { skip }, async () => {
  const now = at('2026-12-31T23:30:00');
  const e = await S.createEvent(ANN, { title: 'ლექცია', eventAt: now }, { now });
  await S.startEvent(ANN, e.id, now);
  await H.runEventTick(io, deps, now);
  await H.runEventTick(io, deps, now + R.EVENT_LIMITS.hostGraceMs);
  assert.equal((await S.getEventRow(e.id))!.status, 'ended');
});
