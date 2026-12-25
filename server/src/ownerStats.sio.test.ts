/**
 * «დღის სტატისტიკა» and «ქოინების კონტროლი»: only the owner, Tbilisi day boundaries, the coin source map and the
 * «საეჭვო» rules. The database parts need LIVE_TEST_DATABASE_URL.
 *   npx tsx --test src/ownerStats.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const DB = process.env.LIVE_TEST_DATABASE_URL;
if (DB) process.env.DATABASE_URL = DB;
else process.env.DATABASE_URL ??= 'postgres://nobody:none@127.0.0.1:1/none';
const skip = DB ? false : 'no LIVE_TEST_DATABASE_URL';

const S = await import('./ownerStats.js');
const C = await import('./services/coinSources.js');

const P = 'os-', OWNER = P + 'owner', ADMIN = P + 'admin', A = P + 'a', B = P + 'b', G = 'guest_os';
// A day far from anything other tests write, so the windows hold only these rows.
const NOW = Date.parse('2031-05-10T12:00:00+04:00');
const at = (s: string) => Date.parse(`2031-05-${s}+04:00`);
let sql: any, http: HttpServer, io: Server, port: number;
const socks: ClientSocket[] = [];

async function clean() {
  await sql`DELETE FROM coin_transactions WHERE player_id LIKE ${P + '%'}`;
  await sql`DELETE FROM player_days WHERE day LIKE '2031-%' OR player_id LIKE ${P + '%'}`;
  await sql`DELETE FROM play_match_players WHERE match_key LIKE ${P + '%'}`;
  await sql`DELETE FROM play_matches WHERE match_key LIKE ${P + '%'}`;
  await sql`DELETE FROM reports WHERE id LIKE ${P + '%'}`;
  await sql`DELETE FROM players WHERE id LIKE ${P + '%'} OR id = ${G}`;
}
before(async () => {
  if (!DB) return;
  const db = await import('./db.js');
  await db.initializeDatabase();
  sql = db.sql;
  await (await import('./services/playLog.js')).ensurePlaySchema();
  await clean();
  const add = (id: string, joined: number, level: string | null = null, seen = joined) => sql`
    INSERT INTO players (id, username, avatar, email, joined_at, last_seen_at, is_moderator, moderator_level, granted_mod_level, coins)
    VALUES (${id}, ${id}, 'x', ${id + '@secret.test'}, ${joined}, ${seen}, ${level ? 1 : 0}, ${level}, ${level}, 100)`;
  await add(OWNER, at('10T00:00:00'), 'owner');
  await add(ADMIN, at('01T10:00:00'), 'admin');
  await add(A, at('09T23:59:59'), null, at('10T08:00:00'));   // yesterday, and back today
  await add(B, at('09T00:00:00'), null, at('09T01:00:00'));   // yesterday, not back
  await add(G, at('10T00:00:00'));                             // a guest is not a registration
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = String(socket.handshake.auth?.uid ?? ''); S.registerOwnerStats(socket); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  socks.forEach(s => s.close()); io?.close(); http?.close();
  if (sql) await clean();
  setTimeout(() => process.exit(0), 100).unref();
});

const phone = async (uid: string) => {
  const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] });
  socks.push(s); await new Promise<void>(r => s.on('connect', () => r())); return s;
};

test('a Tbilisi day turns at 20:00 UTC', () => {
  assert.equal(S.dayKey(Date.parse('2031-05-09T19:59:59Z')), '2031-05-09');
  assert.equal(S.dayKey(Date.parse('2031-05-09T20:00:00Z')), '2031-05-10');
  assert.equal(S.dayStart(NOW), at('10T00:00:00'));
  assert.deepEqual(S.windowOf('yesterday', NOW), { from: at('09T00:00:00'), to: at('10T00:00:00') });
  assert.deepEqual(S.windowOf('week', NOW), { from: at('04T00:00:00'), to: at('11T00:00:00') });
});

test('every place in the server that writes coins is classified in Georgian', () => {
  // How many ledger writes / grant calls each file has. A new one: add its description to coinSources.ts and to the
  // examples below, then raise the number here.
  const SITES: Record<string, number> = {
    'index.ts': 3, 'services/coinService.ts': 12, 'services/xpCore.ts': 1, 'services/newYearCalendar.ts': 1,
    'services/giftService.ts': 1, 'services/perkService.ts': 1, 'services/logicExamService.ts': 1, 'services/logicService.ts': 1,
    'services/referralService.ts': 2, 'services/trickOrTreatService.ts': 2, 'services/mergeService.ts': 2, 'socket.ts': 2,
  };
  const root = dirname(fileURLToPath(import.meta.url));
  const found: Record<string, number> = {};
  for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts') || f.endsWith('.test.ts')) continue;
    const n = (readFileSync(join(root, f), 'utf8').match(/INSERT INTO coin_transactions|(?<!function )\b(grantCoins|deductCoins|recordTransaction)\(/g) ?? []).length;
    if (n) found[f.replaceAll('\\', '/')] = n;
  }
  assert.deepEqual(found, SITES, 'a coin write was added or removed: see the note above SITES');

  const made: Array<[string, string, string?]> = [
    ['nyc_2031-01-01_x', 'საახალწლო კალენდარი · 1 იანვარი', 'ny'], ['lvl_x_9', 'ლეველი 9 — ჯილდო', 'level'],
    ['ag_seal_ab_c', 'არისტოკრატის ბეჭედი — ჯილდო გლეხს', 'seal'], ['1', 'Referral bonus — invited a new player', 'invite'],
    ['1', 'Referral bonus — joined via invite link', 'invite'], ['1', 'Purchase rc_app_store coins_500 (123)', 'purchase'],
    ['1', 'Profile completion bonus (avatar + banner)', 'profile'], ['1', 'Weekly leaderboard #1 reward', 'weekly'],
    ['1', 'King of Games 2031-04 #1', 'king'], ['1', 'Clan League #1 — X', 'clan'], ['1', 'ლოგიკის გამოცდა', 'logic_exam'],
    ['1', 'ლოგიკის აკადემია', 'logic'], ['1', 'ტკბილეული თუ ხრიკი — კანფეტის გადაცვლა', 'candy'],
    ['1', 'ტკბილეული თუ ხრიკი — სეზონის #1 ადგილი', 'candy_season'],
  ];
  for (const [id, description, source] of made) {
    const c = C.classifyCoin({ id, type: 'grant', amount: 5, description, admin: false });
    assert.deepEqual([c.source, c.flow], [source, 'made'], description);
    assert.match(c.label, /[ა-ჰ]/);
  }
  const rest = (type: string, amount: number, description: string, admin = false) => C.classifyCoin({ id: '1', type, amount, description, admin }).source;
  assert.equal(rest('daily_reward', 50, 'Daily reward (+25% magnet)'), 'daily');
  assert.equal(rest('grant', 50, 'Daily reward', true), 'admin', 'what an owner typed does not disguise a grant');
  assert.equal(rest('gift_received', 50, 'ეთერის საჩუქრები (50 ქოინი)'), 'live_in');
  assert.equal(rest('refund', 50, 'Refund for tx 1'), 'refund');
  assert.equal(rest('gift_sent', -5, 'Sent gift: x → y'), 'gift');
  assert.equal(rest('deduct', -5, 'Purchased cosmetic: Gold'), 'shop');
  assert.equal(rest('deduct', -5, 'Perk: VIP'), 'perk');
  assert.equal(rest('deduct', -5, 'Merge Evolution — x'), 'merge');
  assert.equal(rest('deduct', -5, 'x', true), 'removed');
  assert.equal(rest('grant', 5, 'something new'), 'other');
});

test('the suspicious rules, at and under their thresholds', () => {
  let i = 0;
  const row = (playerId: string, description: string, amount: number, when: number, over: Partial<{ id: string; admin: boolean }> = {}) =>
    ({ playerId, id: String(i++), type: 'grant', amount, description, admin: false, at: when, ...over });
  const why = (rows: ReturnType<typeof row>[]) => S.suspicious(rows, new Map([['lord_1', 'ლორდი']])).flatMap(f => f.reasons);
  assert.equal(why([row('p', 'Weekly leaderboard #1 reward', 1999, NOW)]).length, 0);
  assert.match(why([row('p', 'Weekly leaderboard #1 reward', 2000, NOW)])[0]!, /2000 ქოინი \(ზღვარი 2000\)/);
  assert.equal(why([row('p', 'Weekly leaderboard #1 reward', 1500, at('09T23:59:59')), row('p', 'Weekly leaderboard #2 reward', 1500, at('10T00:00:00'))]).length, 0, 'two days');
  assert.equal(why([row('p', 'Purchase x y (1)', 9000, NOW)]).length, 0, 'bought coins');
  const seals = (n: number) => Array.from({ length: n }, (_, k) => row('p', 'ბეჭედი', 1, NOW, { id: `ag_seal_game${k}_lord_1` }));
  assert.equal(why(seals(4)).length, 0);
  assert.match(why(seals(5))[0]!, /5 ბეჭედი .*ლორდი/);
  const levels = (n: number) => Array.from({ length: n }, (_, k) => row('p', 'ლეველი', 100, NOW, { id: `lvl_p_${k}` }));
  assert.equal(why(levels(4)).length, 0);
  assert.match(why(levels(5))[0]!, /5 ლეველის/);
  const invites = (gap: number) => [0, 1, 2].map(k => row('p', 'Referral bonus — invited a new player', 250, NOW + k * gap));
  assert.equal(why(invites(31 * 60_000)).length, 0);
  assert.match(why(invites(30 * 60_000))[0]!, /3 მოწვევის/);
  assert.match(why([row('p', 'x', 10, NOW, { admin: true })])[0]!, /ადმინის გაცემა: 10 ქოინი/);
});

test('days, returns and owners in the numbers', { skip }, async () => {
  const match = async (key: string, when: number, ids: string[]) => {
    await sql`INSERT INTO play_matches (match_key, game, at) VALUES (${P + key}, 'uno', ${when})`;
    for (const id of ids) await sql`INSERT INTO play_match_players (match_key, player_id) VALUES (${P + key}, ${id})`;
  };
  await S.ownerStats(NOW, []); // makes the play tables
  await match('y', at('09T23:59:59'), [A, B]);
  await match('t', at('10T00:00:00'), [A, B]);
  await match('o', at('10T01:00:00'), [OWNER]);
  await S.noteActive(B, at('09T12:00:00')); await S.noteActive(B, at('09T13:00:00')); await S.noteActive(OWNER, at('09T12:00:00'));
  await sql`INSERT INTO reports (id, reporter_id, reporter_name, reported_id, reported_name, reason, created_at)
            VALUES (${P + 'r'}, ${A}, 'a', ${B}, 'b', 'spam', ${at('10T00:00:00')}), (${P + 'r2'}, ${OWNER}, 'o', ${B}, 'b', 'spam', ${at('10T00:00:00')})`;
  const s = await S.ownerStats(NOW, [OWNER, G]);
  const { today, yesterday } = s.periods;
  assert.equal(s.online, 1, 'the owner is not counted');
  assert.equal(today.registrations, 0, 'owner and guest are not registrations');
  assert.equal(yesterday.registrations, 2);
  assert.deepEqual(today.games, [{ title: 'UNO', count: 1 }]);
  assert.deepEqual(yesterday.games, [{ title: 'UNO', count: 1 }]);
  assert.deepEqual(today.busiest, { hour: 0, players: 2 });
  assert.equal(yesterday.busiest!.hour, 23);
  assert.equal(today.reports.total, 1);
  assert.deepEqual(s.returned, { came: 1, of: 2 });
  // recording began before these invented days, so yesterday is known: B, written once
  assert.equal(yesterday.active, 1);
  assert.equal(today.active, 2, 'A by last seen, the guest by being online');
  // and a day from before anybody was written down is not shown as nobody
  const [since] = await sql`SELECT at FROM stats_since WHERE id = 'player_days'`;
  const fresh = await S.ownerStats(Number(since.at), []);
  assert.equal(fresh.periods.yesterday.active, null);
  assert.equal(fresh.periods.week.activeSince, Number(since.at));
});

test('coins by source, without owners', { skip }, async () => {
  const tx = (id: string, pid: string, amount: number, description: string, when: number, grantedBy: string | null = null, type = amount > 0 ? 'grant' : 'deduct') => sql`
    INSERT INTO coin_transactions (id, player_id, type, amount, balance_before, balance_after, description, granted_by, created_at)
    VALUES (${id}, ${pid}, ${type}, ${amount}, 0, ${amount}, ${description}, ${grantedBy}, ${when})`;
  await tx(`lvl_${A}_8`, A, 100, 'ლეველი 8 — ჯილდო', at('10T00:00:00'));
  await tx(P + '1', A, 500, 'საჩუქარი', at('10T01:00:00'), OWNER);
  await tx(P + '2', A, -30, 'Perk: VIP', at('10T02:00:00'));
  await tx(P + '3', B, 40, 'ლოგიკის აკადემია', at('09T23:59:59'), B);
  await tx(P + '4', OWNER, 999, 'Owner grant', at('10T02:00:00'), OWNER);
  const day = await S.coinOverview('today', NOW);
  assert.equal(day.madeTotal, 600);
  assert.deepEqual(day.made.map(l => [l.source, l.coins]), [['admin', 500], ['level', 100]]);
  assert.equal(day.spentTotal, 30);
  assert.deepEqual(day.top.map(t => [t.playerId, t.coins]), [[A, 600]]);
  assert.deepEqual(day.flags.map(f => f.playerId), [A]);
  const week = await S.coinOverview('week', NOW);
  assert.equal(week.madeTotal, 640);
  assert.ok(week.circulation >= 400 && week.ownersHold >= 100);
  const ledger = await S.coinLedger(A);
  assert.equal(ledger.rows.length, 3);
  assert.equal(ledger.rows[0]!.label, 'უპირატესობები');
  assert.ok(!JSON.stringify([day, week, ledger]).includes('secret.test'), 'no address anywhere');
});

test('only the owner is answered', { skip }, async () => {
  const owner = await phone(OWNER);
  for (const uid of [ADMIN, A, '']) {
    const s = await phone(uid);
    for (const [ev, data] of [['owner:stats', {}], ['owner:coins', { period: 'week' }], ['owner:coins_ledger', { playerId: A }]] as const) {
      assert.deepEqual(await s.emitWithAck(ev, data), { ok: false, error: 'Owner only.' }, `${uid} ${ev}`);
    }
  }
  for (const [ev, data] of [['owner:stats', {}], ['owner:coins', {}], ['owner:coins_ledger', { playerId: A }]] as const) {
    const r = await owner.emitWithAck(ev, data);
    assert.equal(r.ok, true, `${ev}: ${JSON.stringify(r)}`);
  }
});
