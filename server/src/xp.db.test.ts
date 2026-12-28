/**
 * XP, level coins and the public id backfill against a real database, in a schema of its own (dropped afterwards).
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/xp.db.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import postgres from 'postgres';
import { setPrivateRoomsAllowed } from './services/tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the XP tests';
const schema = `xpt_${process.pid}_${Date.now().toString(36)}`;
if (url) process.env.DATABASE_URL = `${url}${url.includes('?') ? '&' : '?'}search_path=${schema}`;

let db: typeof import('./db.js');
let L: typeof import('./services/legacyService.js');
let G: typeof import('./services/gameXp.js');
let K: typeof import('./services/kingStats.js');
let P: typeof import('./services/playerService.js');
let X: typeof import('./services/xpCore.js');
let TH: readonly number[];
const notices: Array<{ user: string; level: number; coins: number }> = [];
let n = 0;

before(async () => {
  if (!url) return;
  const admin = postgres(url, { onnotice: () => {} });
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  await admin.end();
  db = await import('./db.js');
  await db.initializeDatabase();
  L = await import('./services/legacyService.js');
  G = await import('./services/gameXp.js');
  K = await import('./services/kingStats.js');
  P = await import('./services/playerService.js');
  X = await import('./services/xpCore.js');
  TH = (await import('./services/levels.js')).LEVEL_THRESHOLDS;
  X.setLevelRewardNotifier((user, r) => notices.push({ user, level: r.level, coins: r.coins }));
});

after(async () => {
  if (!url) return;
  await db.sql.unsafe(`DROP SCHEMA ${schema} CASCADE`);
  await db.sql.end({ timeout: 1 });
});

/** A player with this much XP, who never heard of level coins unless `mark` says so. */
async function player(xp = 0, mark: number | null = null): Promise<string> {
  const id = `u${++n}_${schema}`;
  const { getLevel } = await import('./services/levels.js');
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, xp, level, level_reward_paid)
    VALUES (${id}, ${id}, '🙂', ${Date.now()}, ${Date.now()}, ${xp}, ${getLevel(xp)}, ${mark})`;
  return id;
}
async function state(id: string) {
  const [p] = await db.sql`SELECT xp, level, coins, level_reward_paid AS mark FROM players WHERE id = ${id}`;
  const rows = await db.sql`SELECT id, amount, description, balance_after FROM coin_transactions WHERE player_id = ${id} ORDER BY balance_after`;
  return { xp: Number(p!.xp), level: Number(p!.level), coins: Number(p!.coins), mark: p!.mark === null ? null : Number(p!.mark), rows };
}
const give = (userId: string, amount: number) => L.award({ userId, source: 'uno', amount });
const settle = () => new Promise(r => setTimeout(r, 400));

test('public ids: start-up with some given and some missing goes on after the highest', { skip }, async () => {
  const add = (id: string, pid: number | null, joined: number) =>
    db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, public_id) VALUES (${id}, ${id}, '🙂', ${joined}, ${joined}, ${pid})`;
  // The ones without an id joined first: numbering from 1 gave them 1 and 2, which are taken.
  await add('pid_old1', null, 1); await add('pid_old2', null, 2);
  await add('pid_a', 1, 10); await add('pid_b', 2, 11); await add('pid_c', 7, 12);
  await db.initializeDatabase();
  const ids = async () => (await db.sql`SELECT id, public_id FROM players WHERE id LIKE 'pid\\_%' ORDER BY public_id`).map(r => [r.id, Number(r.public_id)]);
  assert.deepEqual(await ids(), [['pid_a', 1], ['pid_b', 2], ['pid_c', 7], ['pid_old1', 8], ['pid_old2', 9]]);
  // Sign-ups afterwards continue the count, also two at once.
  const made = await Promise.all(['pid_new1', 'pid_new2', 'pid_new3'].map(id => P.getOrCreatePlayer(id, id)));
  assert.deepEqual(made.map(p => p.publicId).sort(), [10, 11, 12]);
  await db.initializeDatabase();
});

test('levels below 8 pay nothing; every new one from 8 pays 100, with its ledger row', { skip }, async () => {
  const id = await player();
  await give(id, TH[7]! - 1);
  assert.deepEqual({ ...(await state(id)), rows: 0 }, { xp: TH[7]! - 1, level: 7, coins: 0, mark: 7, rows: 0 });
  notices.length = 0;
  await give(id, 1);
  let s = await state(id);
  assert.equal(s.coins, 100);
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0]!.id, `lvl_${id}_8`);
  assert.equal(s.rows[0]!.description, 'ლეველი 8 — ჯილდო');
  assert.deepEqual(notices, [{ user: id, level: 8, coins: 100 }]);
  await give(id, TH[10]! - TH[7]!);      // three levels at once
  s = await state(id);
  assert.equal(s.level, 11);
  assert.equal(s.coins, 400);
  assert.deepEqual(s.rows.map(r => Number(r.balance_after)), [100, 200, 300, 400]);
  await give(id, 5);
  assert.equal((await state(id)).coins, 400);
});

test('once per level, however many awards land together, and across restarts and lost XP', { skip }, async () => {
  const id = await player(TH[7]! - 100);
  await Promise.all(Array.from({ length: 40 }, () => give(id, 50)));
  let s = await state(id);
  assert.equal(s.xp, TH[7]! + 1900);
  assert.equal(s.coins, (s.level - 7) * 100);
  assert.equal(s.rows.length, s.level - 7);
  await db.initializeDatabase();
  await give(id, 1);
  assert.equal((await state(id)).coins, s.coins);
  await P.addXP(id, -3000);
  await P.addXP(id, 3000);
  assert.equal((await state(id)).coins, s.coins);
});

test('the migration marks what a player already had and pays none of it', { skip }, async () => {
  const veteran = await player(TH[19]! + 5);   // level 20 before coins existed
  const rookie = await player(120);
  await db.initializeDatabase();
  assert.deepEqual([(await state(veteran)).mark, (await state(veteran)).coins], [20, 0]);
  assert.deepEqual([(await state(rookie)).mark, (await state(rookie)).coins], [7, 0]);
  await give(veteran, TH[20]! - TH[19]!);
  assert.equal((await state(veteran)).coins, 100);
  // Never marked (made after start-up): what they hold before the award is the baseline.
  const late = await player(TH[11]!);
  await give(late, TH[12]! - TH[11]!);
  assert.equal((await state(late)).coins, 100);
});

test('every path pays: addXP, a finished party game, the King conversion — and a backfill never does', { skip }, async () => {
  const a = await player(TH[7]! - 1);
  await P.addXP(a, 1);
  assert.equal((await state(a)).coins, 100);

  const GP = await import('./services/gameProgressService.js');
  const b = await player(TH[7]! - 5);
  await GP.recordCompletion({ sessionId: 's-b', game: 'uno', userId: b, outcome: 'win', completedAt: Date.now() });
  assert.equal((await state(b)).coins, 100);

  const c = await player(TH[7]! - 3);
  await K.awardKing({ userId: c, game: 'ice', place: 1 });
  assert.equal((await state(c)).coins, 100);

  await K.ensureSchema();
  const d = await player(0, 7);
  await db.sql`INSERT INTO king_points (player_id, season, points, games, wins, by_game, updated_at)
    VALUES (${d}, 'all', 3000, 100, 50, ${JSON.stringify({ ice: 3000 })}, ${Date.now()})`;
  await K.backfillKingXp();
  let s = await state(d);
  assert.equal(s.xp, 9000);
  assert.ok(s.level > 10 && s.mark === s.level);
  assert.deepEqual([s.coins, s.rows.length], [0, 0]);
  await K.backfillKingXp();
  await give(d, TH[s.level]! - s.xp);
  assert.equal((await state(d)).coins, 100, 'the next new level is paid');
});

test('runs: a guest gets nothing, a run pays once, twelve an hour, and the switched-off daily cap works', { skip }, async () => {
  assert.equal(await G.awardRun({ userId: 'no-such-socket', game: 'sensei', outcome: 'win', ref: 'g' }), 0);
  const id = await player();
  assert.equal(await G.awardRun({ userId: id, game: 'sensei', outcome: 'win', ref: 'r1' }), 20);
  assert.equal(await G.awardRun({ userId: id, game: 'sensei', outcome: 'win', ref: 'r1' }), 0);
  assert.equal(await G.awardRun({ userId: id, game: 'skittles', outcome: 'played', ref: 'r2' }), 5);
  const many = await Promise.all(Array.from({ length: 30 }, (_, i) => G.awardRun({ userId: id, game: 'noir', outcome: 'win', ref: `m${i}` })));
  assert.equal(many.filter(Boolean).length, G.RUN_AWARDS_PER_HOUR - 2);
  assert.equal(await G.awardRun({ userId: id, game: 'noir', outcome: 'win', ref: 'later', now: Date.now() + 3_601_000 }), 20);
  const capped = await player();
  assert.equal(await G.awardRun({ userId: capped, game: 'word', outcome: 'win', ref: 'a' }, 25), 20);
  assert.equal(await G.awardRun({ userId: capped, game: 'word', outcome: 'win', ref: 'b' }, 25), 5);
  assert.equal(await G.awardRun({ userId: capped, game: 'word', outcome: 'win', ref: 'c' }, 25), 0);
});

test('a guest keeps earning XP as before, and is never paid level coins', { skip }, async () => {
  const id = `guest_${schema}`;
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, 'g', '🙂', 1, 1)`;
  assert.equal((await give(id, 99_999)).awarded, true);
  assert.equal(await G.awardRun({ userId: id, game: 'sensei', outcome: 'win', ref: 'g1' }), 20);
  const s = await state(id);
  assert.ok(s.xp >= 99_999 && s.level > 8, 'the XP and the levels are theirs');
  assert.deepEqual([s.coins, s.rows.length], [0, 0], 'no coins: a guest account costs nothing to make');
});

// ── The games themselves ────────────────────────────────────────────────────

/** A socket as the handlers see it: what they registered can be called. */
function fake(profileId: string | null, id = profileId ?? 'guest') {
  const handlers = new Map<string, (...a: any[]) => unknown>();
  const socket: any = {
    id: `s-${id}`, data: { profileId }, on: (e: string, fn: any) => handlers.set(e, fn), use: () => {},
    join: () => {}, leave: () => {}, emit: () => {}, to: () => ({ emit: () => {}, volatile: { emit: () => {} } }),
  };
  const call = (event: string, data?: unknown) => new Promise<any>(res => {
    const out = handlers.get(event)!(data, res);
    Promise.resolve(out).then(() => setTimeout(() => res(undefined), 300));
  });
  const send = async (event: string, data?: unknown) => { await handlers.get(event)!(data); await settle(); };
  return { socket, call, send };
}
const io: any = { to: () => ({ emit: () => {}, volatile: { emit: () => {} } }), emit: () => {}, on: () => {}, sockets: { sockets: new Map(), adapter: { rooms: new Map() } } };
const xpOf = async (id: string) => (await state(id)).xp;

test('solo:start / solo:finish: believed only when plausible', { skip }, async () => {
  const { registerSoloXpHandlers } = await import('./soloXp.js');
  G._resetRuns();
  const id = await player();
  const me = fake(id);
  registerSoloXpHandlers(me.socket);
  const run = (await me.call('solo:start', { game: 'skittles' })).data.runId;
  assert.equal((await me.call('solo:finish', { runId: run, won: true })).data.xp, 0, 'finished the moment it began');
  const old = G.startRun(id, 'skittles', Date.now() - 60_000)!;
  assert.equal((await me.call('solo:finish', { runId: old, won: true })).data.xp, 20);
  assert.equal((await me.call('solo:finish', { runId: old, won: true })).data.xp, 0);
  const guest = fake(null);
  registerSoloXpHandlers(guest.socket);
  assert.equal((await guest.call('solo:start', { game: 'skittles' })).data.runId, null);
});

test('სიტყვა and დებილების ტესტი pay from the server’s own result', { skip }, async () => {
  const W = await import('./services/wordService.js');
  const { solutionFor } = await import('./services/wordBank.js');
  const { registerWordHandlers } = await import('./word.js');
  const id = await player();
  const me = fake(id);
  registerWordHandlers(io, me.socket);
  const today = (await W.getState(id)).puzzle;
  await me.call('word:guess', { guess: solutionFor(today) });
  await settle();
  assert.equal(await xpOf(id), 20);
  await me.call('word:guess', { guess: solutionFor(today) });
  await settle();
  assert.equal(await xpOf(id), 20, 'one word a day');

  const { registerDumbHandlers } = await import('./dumbTest.js');
  const d = await player();
  const sitter = fake(d);
  registerDumbHandlers(io, sitter.socket);
  const sit = async (waitMs: number) => {
    const test_ = (await sitter.call('dumb:start', {})).data;
    const real = Date.now;
    Date.now = () => real() + waitMs;
    try { await sitter.call('dumb:submit', { answers: test_.questions.map((q: any) => ({ questionId: q.id, optionId: q.options[0].id })), durationMs: waitMs }); await settle(); }
    finally { Date.now = real; }
  };
  await sit(1000);
  assert.equal(await xpOf(d), 0, 'clicked through');
  await sit(60_000);
  assert.ok([5, 20].includes(await xpOf(d)));
});

test('checkers and ludo: nothing for a game given up at once, against oneself, or with a computer player', { skip }, async () => {
  const { payCheckers } = await import('./checkers.js');
  const { payLudo } = await import('./ludo.js');
  const [a, b] = [await player(), await player()];
  const long = { startedAt: Date.now() - 600_000, moves: 30 };
  payCheckers({ startedAt: Date.now(), moves: 30 }, { profileId: a }, { profileId: b }, 'forfeit');
  payCheckers({ ...long, moves: 2 }, { profileId: a }, { profileId: b }, 'forfeit');
  payCheckers(long, { profileId: a }, { profileId: a }, 'loss');
  const sides = (extra: object = {}) => ({ red: { profileId: a }, blue: { profileId: b }, ...extra });
  payLudo({ ...long, startedAt: Date.now() - 30_000, players: sides() }, 'red');
  payLudo({ ...long, players: sides({ green: { isBot: true } }) }, 'red');
  await settle();
  assert.deepEqual([await xpOf(a), await xpOf(b)], [0, 0]);
  payCheckers(long, { profileId: a }, { profileId: b }, 'loss');
  payLudo({ ...long, players: sides() }, 'blue');
  await settle();
  assert.deepEqual([await xpOf(a), await xpOf(b)], [20 + 8, 5 + 25]);
});

test('a finished party game with a computer player at the table pays no XP', { skip }, async () => {
  const GP = await import('./services/gameProgressService.js');
  const [a, b, c] = [await player(), await player(), await player()];
  const run = async (id: string, seats: Array<{ userId: string; won: boolean; present: boolean }>) => {
    const adapter = { game: 'uno', minMs: 0, playing: (m: any) => m.status === 'active', completed: () => true, seats: () => seats };
    const m: any = { id, hostId: 'h', status: 'active' };
    GP.trackCompletion(adapter, m);
    m.status = 'finished';
    GP.trackCompletion(adapter, m);
    await settle();
  };
  await run('bots', [{ userId: a, won: true, present: true }, { userId: 'bot_x', won: false, present: true }, { userId: b, won: false, present: true }]);
  assert.deepEqual([await xpOf(a), await xpOf(b)], [0, 0]);
  await run('left', [{ userId: b, won: true, present: true }, { userId: c, won: false, present: true }, { userId: a, won: false, present: false }]);
  assert.equal(await xpOf(a), 0, 'who left gets nothing');
  assert.ok((await xpOf(b)) > 0 && (await xpOf(c)) > 0);
});

test('სენსეი together: a cleared level pays both once; not at once, not in a private room', { skip }, async () => {
  const S = await import('./services/senseiCoopService.js');
  const { registerSenseiCoopHandlers } = await import('./senseiCoop.js');
  const { setPrivacy } = await import('./services/tablePrivacy.js');
  for (const closed of [false, true]) {
    const [a, b] = [await player(), await player()];
    const [host, mate] = [fake(a), fake(b)];
    registerSenseiCoopHandlers(io, host.socket);
    registerSenseiCoopHandlers(io, mate.socket);
    const room = S.createRoom(a, host.socket.id, 'a');
    S.joinRoom(room.code, b, mate.socket.id, 'b');
    if (closed) setPrivacy(room, a, { isPrivate: true });
    assert.ok(S.startRound(room.id, a));
    const done = { matchId: room.id, sync: { done: { items: 1, time: 50 }, full: true } };
    await host.send('sensei:sync', done);
    assert.equal(await xpOf(a), 0, 'a level cleared in no time');
    room.startedAt = Date.now() - 60_000;
    await host.send('sensei:sync', done);
    await mate.send('sensei:sync', done);
    assert.deepEqual([await xpOf(a), await xpOf(b)], closed ? [0, 0] : [20, 20]);
    S._reset();
  }
});

test('Deathrun: a round that was run pays winners and the rest, once', { skip }, async () => {
  const D = await import('./services/deathrunService.js');
  const { registerDeathrunHandlers } = await import('./deathrun.js');
  const [a, b] = [await player(), await player()];
  const socks = new Map([[a, fake(a)], [b, fake(b)]]);
  for (const s of socks.values()) registerDeathrunHandlers(io, s.socket);
  const m = D.createMatch(a, socks.get(a)!.socket.id, 'a', {});
  D.joinMatch(m.id, b, socks.get(b)!.socket.id, 'b');
  assert.ok(D.startRound(m));
  D.beginRun(m);
  m.startedAt = Date.now() - 45_000;
  const runner = m.players.find(p => p.role === 'runner')!.userId;
  const death = runner === a ? b : a;
  await socks.get(runner)!.send('deathrun:died', { matchId: m.id });
  await socks.get(runner)!.send('deathrun:died', { matchId: m.id });
  assert.deepEqual([await xpOf(death), await xpOf(runner)], [20, 5]);
});
