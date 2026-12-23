/**
 * «არისტოკრატები და გლეხები» against a real PostgreSQL: the seal's one coin, the owner's recordings, and who may make them.
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/ag.db.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the db checks';
if (url) process.env.DATABASE_URL = url;

const P = 'agdb_';
let db: typeof import('./db.js');
let coins: typeof import('./services/coinService.js');
let clips: typeof import('./services/agClips.js');
let S: typeof import('./services/agService.js');
let H: typeof import('./ag.js');
let http: HttpServer, io: Server, base: string;
const socks: ClientSocket[] = [];

async function player(n: string, level: string | null = null) {
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, coins) VALUES (${P + n}, ${n}, '🌾', ${Date.now()}, ${Date.now()}, 10)`;
  if (level) await db.sql`UPDATE players SET moderator_level = ${level} WHERE id = ${P + n}`;
}
const coinsOf = async (id: string) => Number((await db.sql`SELECT coins FROM players WHERE id = ${id}`)[0]!.coins);
const rows = async (id: string) => db.sql`SELECT amount, description, type FROM coin_transactions WHERE player_id = ${id}`;
async function clean() {
  const like = P + '%';
  await db.sql`DELETE FROM coin_transactions WHERE player_id LIKE ${like}`;
  await db.sql`DELETE FROM players WHERE id LIKE ${like}`;
  await db.sql`DELETE FROM ag_voice_clips`;
}
/** A phone signed in as `n` (null: not signed in at all). */
function phone(n: string | null): ClientSocket {
  const s = connect(base, { transports: ['websocket'], auth: { id: n ? P + n : null } });
  socks.push(s);
  return s;
}
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));
const until = async (fn: () => boolean, ms: number) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await new Promise(r => setTimeout(r, 25)); } return fn(); };

before(async () => {
  if (!url) return;
  db = await import('./db.js'); await db.initializeDatabase();
  coins = await import('./services/coinService.js');
  clips = await import('./services/agClips.js'); await clips.ensureClipSchema();
  S = await import('./services/agService.js');
  H = await import('./ag.js');
  const { createAgVoiceRouter } = await import('./routes/agVoiceRoutes.js');
  await clean();
  S._setTiming({ roles: 500, assign: 500, ready: 100, work: 1200, share: 500, report: 500, penalty: 500, intro: 100, speak: 500, vote: 500, verdict: 100, season: 500, seal: 20_000, thanks: 500, hold: 50, gone: 100 });
  const app = express();
  app.use('/api/ag-voice', createAgVoiceRouter());
  http = createServer(app);
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = (socket.handshake.auth.id ?? null) as any; H.registerAgHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  base = `http://localhost:${(http.address() as { port: number }).port}`;
});
after(async () => {
  if (!url) return;
  socks.forEach(s => s.close()); S._setTiming(null); io.close(); http.close();
  await clean();
  await db.sql.end({ timeout: 1 });
  setTimeout(() => process.exit(0), 200).unref();
});

test('the seal writes one coin, once, with a Georgian line in the wallet', { skip }, async () => {
  await player('seal');
  const who = P + 'seal';
  const many = await Promise.all(Array.from({ length: 8 }, () => coins.mintSealCoin(who, 'game1_lordA', H.SEAL_DESCRIPTION)));
  assert.equal(many.filter(r => r.minted).length, 1);
  assert.equal(await coinsOf(who), 11);
  assert.equal((await coins.mintSealCoin(who, 'game1_lordA', H.SEAL_DESCRIPTION)).minted, false);
  assert.equal((await coins.mintSealCoin(who, 'game1_lordB', H.SEAL_DESCRIPTION)).minted, true);
  const ledger = await rows(who);
  assert.equal(ledger.length, 2);
  assert.deepEqual({ ...ledger[0] }, { amount: 1, description: 'არისტოკრატის ბეჭედი — ჯილდო გლეხს', type: 'grant' });
});

test('over the sockets: five accounts play, the lord seals his peasant, however many times he presses', { skip }, async () => {
  const names = ['a', 'b', 'c', 'd', 'e'];
  for (const n of names) await player(n);
  const people = names.map(n => phone(n));
  const states: any[] = [];
  const got: number[] = [];
  const done = new Set<string>();
  people.forEach((p, i) => {
    p.on('coins:updated', (d: any) => got.push(d.coins));
    p.on('ag:state', (s: any) => {
      states[i] = s;
      if (s.phase === 'work' && s.me.role === 'peasant') p.emit('ag:tap', { matchId: s.id, t: s.me.work.elapsed, cell: 0 }, () => {});
      if (done.has(`${i}:${s.step}`)) return; done.add(`${i}:${s.step}`);
      if (s.phase === 'roles' || s.phase === 'season') p.emit('ag:ready', { matchId: s.id }, () => {});
    });
  });
  const created = await ask(people[0]!, 'ag:create', { nickname: 'a' });
  const id = created.data.id;
  for (let i = 1; i < 5; i++) assert.equal((await ask(people[i]!, 'ag:join', { code: created.data.code, nickname: names[i] })).ok, true);
  await ask(people[0]!, 'ag:settings', { matchId: id, settings: { seasons: 1 } });
  assert.equal((await ask(people[0]!, 'ag:start', { matchId: id })).ok, true);
  assert.ok(await until(() => states[0]?.phase === 'seal', 30_000), `stuck in ${states[0]?.phase} ${states[0]?.final?.sealNote}`);
  const i = states.findIndex(s => s.me.role === 'lord');
  const lord = people[i]!, target = states[i].me.sealChoices[0].id;
  const mine = states.findIndex(s => s.myUserId === target);
  const answers = await Promise.all([1, 2, 3].map(() => ask(lord, 'ag:seal', { matchId: id, peasant: target })));
  assert.ok(answers.every(a => a.ok), JSON.stringify(answers));
  assert.equal(await coinsOf(target), 11);
  assert.equal((await rows(target)).length, 1);
  assert.equal((await ask(people[mine]!, 'ag:seal', { matchId: id, peasant: target })).ok, false);
  assert.ok(await until(() => states[0]?.status === 'results', 10_000));
  assert.deepEqual(got, [11]);
});

const fakeMp4 = (n: number) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(n, 7)]);

test('recordings: only the owner, only real audio, served to everybody in pieces or whole', { skip }, async () => {
  await player('owner', 'owner'); await player('admin', 'admin'); await player('plain');
  const owner = phone('owner'), listener = phone('plain');
  let told = 0;
  listener.on('ag:clips', () => told++);
  for (const who of [phone('plain'), phone('admin'), phone(null)]) {
    for (const [ev, data] of [['ag:voice_admin', {}], ['ag:voice_save', { id: 'shout_rooster', data: fakeMp4(2000) }], ['ag:voice_delete', { id: 'shout_rooster' }]] as const) {
      const r = await ask(who, ev, data);
      assert.equal(r.ok, false, ev);
      assert.match(r.error, /მფლობელი/);
    }
  }
  assert.deepEqual(await clips.clipVersions(), {});
  const list = await ask(owner, 'ag:voice_admin', {});
  assert.ok(list.ok);
  assert.deepEqual(list.data.groups.map((g: any) => g.items.length >= 3), [true, true, true]);
  assert.equal((await ask(owner, 'ag:voice_save', { id: 'nope', data: fakeMp4(2000) })).ok, false);
  assert.equal((await ask(owner, 'ag:voice_save', { id: 'shout_rooster', data: Buffer.from('<html>'.repeat(100)) })).ok, false, 'not audio');
  assert.equal((await ask(owner, 'ag:voice_save', { id: 'shout_rooster', data: fakeMp4(400_000) })).ok, false, 'too big');
  const clip = fakeMp4(80_000);
  const saved = await ask(owner, 'ag:voice_save', { id: 'shout_rooster', data: clip });
  assert.ok(saved.ok, saved.error);
  assert.ok(await until(() => told > 0, 2000), 'the others are told to fetch again');
  const manifest = await (await fetch(`${base}/api/ag-voice`)).json() as any;
  assert.equal(manifest.clips.shout_rooster, saved.data.version);
  const whole = await fetch(`${base}/api/ag-voice/shout_rooster?v=${saved.data.version}`);
  assert.equal(whole.headers.get('content-type'), 'audio/mp4');
  assert.match(whole.headers.get('cache-control')!, /immutable/);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), clip);
  const part = await fetch(`${base}/api/ag-voice/shout_rooster`, { headers: { Range: 'bytes=0-1' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-1/${clip.length}`);
  assert.equal((await part.arrayBuffer()).byteLength, 2);
  assert.equal((await ask(owner, 'ag:voice_delete', { id: 'shout_rooster' })).ok, true);
  assert.equal((await fetch(`${base}/api/ag-voice/shout_rooster`)).status, 404);
});
