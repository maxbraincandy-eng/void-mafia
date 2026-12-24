/**
 * Live meetups over real sockets, with the real event handlers and the real phone-to-phone voice line: who may speak, see and control.
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/events.sio.test.ts
 */
import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import type { EventDeps } from './eventSocket.js';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the meetup socket tests';
if (url) process.env.DATABASE_URL = url;
process.env.VOICE_MODE = 'p2p';

let db: typeof import('./db.js');
let S: typeof import('./services/eventService.js');
let R: typeof import('./services/eventRoom.js');
let H: typeof import('./eventSocket.js');
let P: typeof import('./p2pVoice.js');
let http: HttpServer, server: Server, port = 0;
let videoMode: 'sfu' | 'p2p' = 'p2p';
const notes: Array<{ userId: string; type: string; link: string }> = [];
const reports: Array<{ reportedId: string; details: string; evidence: unknown[] }> = [];
const open: ClientSocket[] = [];
let deps: EventDeps;

const HOST = 'ev_host', ANN = 'ev_ann', BOB = 'ev_bob', STAFF = 'ev_staff';
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]).toString('base64');

before(async () => {
  if (!url) return;
  db = await import('./db.js'); await db.initializeDatabase();
  S = await import('./services/eventService.js');
  R = await import('./services/eventRoom.js');
  H = await import('./eventSocket.js');
  P = await import('./p2pVoice.js');
  http = createServer();
  server = new Server(http);
  deps = {
    ok: data => ({ ok: true, data }), err: error => ({ ok: false, error }),
    notify: async (userId, type, _t, _b, link) => { notes.push({ userId, type, link }); },
    followerIds: async id => (await db.sql`SELECT follower_id FROM follows WHERE following_id = ${id}` as any[]).map(r => r.follower_id),
    silencedBecause: async id => (id === 'ev_muted' ? 'დადუმებული ხარ.' : null),
    blockedText: (_u, t) => t.includes('BADWORD'),
    report: async r => { reports.push(r); },
    evictVoice: (room, identity) => P.p2pEvict(server, room, identity),
    videoMode: () => videoMode,
    voiceP2P: () => true,
    unseen: () => false,
  };
  server.on('connection', socket => {
    socket.data.profileId = String(socket.handshake.auth?.profileId ?? '') || null;
    H.registerEventHandlers(server, socket as any, deps);
    P.registerP2PVoice(server, socket as any);
  });
  await new Promise<void>(res => http.listen(0, res));
  port = (http.address() as any).port;
});
after(async () => {
  if (!url) return;
  open.forEach(s => s.disconnect());
  await clean();
  server.close(); http.closeAllConnections?.();
  await db.sql.end({ timeout: 1 });
});
beforeEach(async () => {
  if (!url) return;
  open.splice(0).forEach(s => s.disconnect());
  await new Promise(r => setTimeout(r, 60));
  await clean(); R._resetLiveRooms(); H._resetEventSocket(); notes.length = 0; reports.length = 0; videoMode = 'p2p';
  for (const [id, name, level] of [[HOST, 'Host', null], [ANN, 'Ann', null], [BOB, 'Bob', null], [STAFF, 'Staff', 'moderator'], ['ev_muted', 'Muted', null]] as const) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, moderator_level) VALUES (${id}, ${name}, '🎩', ${Date.now()}, ${Date.now()}, ${level})`;
  }
});
async function clean(): Promise<void> {
  await db.sql`DELETE FROM community_event_question_votes WHERE player_id LIKE 'ev\\_%'`;
  for (const t of ['community_event_participants', 'community_event_attendance', 'community_event_ratings', 'community_event_bans', 'community_event_questions', 'community_event_slides']) {
    await db.sql`DELETE FROM ${db.sql(t)} WHERE event_id IN (SELECT id FROM community_events WHERE created_by LIKE 'ev\\_%')`;
  }
  await db.sql`DELETE FROM community_events WHERE created_by LIKE 'ev\\_%'`;
  await db.sql`DELETE FROM follows WHERE following_id LIKE 'ev\\_%' OR follower_id LIKE 'ev\\_%'`;
  await db.sql`DELETE FROM players WHERE id LIKE 'ev\\_%'`;
}

interface C { s: ClientSocket; id: string; got: Record<string, any[]>; ask: (e: string, d?: unknown) => Promise<any>; raw: (e: string, d?: unknown) => Promise<any> }
async function client(id: string): Promise<C> {
  const s = connect(`http://127.0.0.1:${port}`, { auth: { profileId: id }, transports: ['websocket'], forceNew: true });
  open.push(s);
  const got: Record<string, any[]> = {};
  s.onAny((e, m) => { (got[e] ??= []).push(m); });
  await new Promise<void>(res => s.on('connect', () => res()));
  const raw = (e: string, d?: unknown) => new Promise<any>(res => { if (d === undefined) s.emit(e, res); else s.emit(e, d, res); });
  return { s, id, got, raw, ask: async (e, d) => { const r = await raw(e, d); if (!r.ok) throw new Error(r.error); return r.data; } };
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const state = async (c: C) => { await sleep(320); return c.got['ev:state']!.at(-1); };
const make = (c: C, extra: Record<string, unknown> = {}) => c.ask('ev:create', { title: 'ლექცია', description: 'აღწერა', field: 'law', speakerTitle: 'იურისტი', eventAt: Date.now() + 3_600_000, durationMin: 45, ...extra });
const voice = (c: C, ev: string, publish = true, identity = c.id) => c.raw('p2p:join', { room: `evt_${ev}`, identity, publish, v: 2 });
/** a live event with the host and two listeners inside */
async function live() {
  const host = await client(HOST), ann = await client(ANN), bob = await client(BOB);
  const ev = (await make(host)).id as string;
  await host.ask('ev:start', { id: ev });
  for (const c of [host, ann, bob]) await c.ask('ev:enter', { id: ev });
  return { host, ann, bob, ev };
}

test('create, follow, «მოვალ», capacity, and the events made before this still list', { skip }, async () => {
  const host = await client(HOST), ann = await client(ANN), bob = await client(BOB);
  await db.sql`INSERT INTO follows (follower_id, following_id, created_at) VALUES (${BOB}, ${HOST}, 1)`;
  await db.sql`INSERT INTO community_events (id, title, description, category, event_at, created_by, created_at) VALUES ('ev_old', 'ძველი', 'd', 'movie_night', ${Date.now() + 7_200_000}, ${HOST}, 1)`;
  const e = await make(host, { capacity: 2 });
  assert.equal(e.status, 'scheduled'); assert.equal(e.phase, 'upcoming'); assert.equal(e.field, 'law'); assert.equal(e.category, 'live_discussion'); assert.equal(e.participantCount, 0);
  await sleep(150);
  assert.deepEqual(notes.filter(n => n.type === 'event_new').map(n => [n.userId, n.link]), [[BOB, `event:${e.id}`]]);
  assert.equal((await ann.ask('ev:rsvp', { id: e.id })).participantCount, 1);
  await ann.ask('ev:rsvp', { id: e.id });   // twice is once
  assert.equal((await bob.ask('ev:rsvp', { id: e.id })).participantCount, 2);
  const late = await client(STAFF);
  await assert.rejects(late.ask('ev:rsvp', { id: e.id }), /შეივსო/);
  await assert.rejects(ann.ask('ev:update', { id: e.id, title: 'x', eventAt: e.eventAt }), /ავტორს/);
  await assert.rejects(make(ann, { eventAt: Date.now() - 3_600_000 }), /გასულია/);
  await assert.rejects(make(await client('ev_muted')), /დადუმებული/);
  const list = await ann.ask('ev:list');
  const old = list.find((x: any) => x.id === 'ev_old');
  assert.equal(old.status, 'scheduled'); assert.equal(old.category, 'movie_night'); assert.equal(old.phase, 'upcoming'); assert.equal(old.durationMin, 60);
  const legacy = await ann.ask('community:event_list');
  assert.ok(legacy.some((x: any) => x.id === 'ev_old'));
  await ann.ask('community:event_join', { eventId: 'ev_old' });
  assert.equal((await ann.ask('ev:list')).find((x: any) => x.id === 'ev_old').joinedByMe, true);
  const sum = await ann.ask('ev:summary');
  assert.equal(sum.soon, 2); assert.equal(sum.next.id, e.id);
});

test('reminders: 15 minutes before and at the start, once each, also after a restart', { skip }, async () => {
  const host = await client(HOST), ann = await client(ANN);
  const at = Date.now() + 40 * 60_000;
  const e = await make(host, { eventAt: at });
  await ann.ask('ev:rsvp', { id: e.id });
  const mine = () => notes.filter(n => n.link === `event:${e.id}` && n.userId === ANN).map(n => n.type);
  await H.runEventTick(server, deps, at - 20 * 60_000); assert.deepEqual(mine(), []);
  await H.runEventTick(server, deps, at - 14 * 60_000); await H.runEventTick(server, deps, at - 13 * 60_000);
  assert.deepEqual(mine(), ['event_reminder']);
  R._resetLiveRooms(); H._resetEventSocket();   // a restart: what was sent is in the database
  await H.runEventTick(server, deps, at - 12 * 60_000); assert.deepEqual(mine(), ['event_reminder']);
  await H.runEventTick(server, deps, at + 1000); await H.runEventTick(server, deps, at + 30_000);
  assert.deepEqual(mine(), ['event_reminder', 'event_live']);
});

test('only the speaker starts; a live event is entered, an unstarted or ended one is not; staff can end any', { skip }, async () => {
  const host = await client(HOST), ann = await client(ANN), staff = await client(STAFF);
  const e = await make(host);
  await assert.rejects(ann.ask('ev:enter', { id: e.id }), /არ დაწყებულა/);
  await assert.rejects(ann.ask('ev:start', { id: e.id }), /სპიკერს/);
  await host.ask('ev:start', { id: e.id });
  await ann.ask('ev:enter', { id: e.id });
  await assert.rejects(ann.ask('ev:end', { id: e.id }), /სპიკერს/);
  await staff.ask('ev:end', { id: e.id });
  await sleep(100);
  assert.equal(ann.got['ev:ended']?.length, 1);
  await assert.rejects(ann.ask('ev:enter', { id: e.id }), /დასრულდა/);
});

test('the server’s voice rights: listeners are listen-only, the stage speaks, nobody borrows a name', { skip }, async () => {
  const { host, ann, bob, ev } = await live();
  assert.equal((await voice(host, ev)).publish, true);
  const a = await voice(ann, ev, true);
  assert.equal(a.publish, false, 'asking to publish changes nothing');
  assert.deepEqual(a.peers.map((p: any) => p.identity), [HOST]);
  const b = await voice(bob, ev, true);
  assert.deepEqual(b.peers.map((p: any) => p.identity), [HOST], 'a listener connects to speakers only');
  assert.equal((await voice(bob, ev, true, HOST)).ok, false, 'another’s name is refused');
  const outsider = await client(STAFF);
  assert.equal((await voice(outsider, ev)).ok, false, 'not in the room, not on the line');

  await assert.rejects(bob.ask('ev:accept', { id: ev, userId: ANN }), /სპიკერს/);
  await ann.ask('ev:hand', { id: ev, up: true });
  assert.deepEqual((await state(host)).hands.map((h: any) => h.id), [ANN]);
  await host.ask('ev:accept', { id: ev, userId: ANN });
  assert.equal((await voice(ann, ev)).publish, true);
  await sleep(50);
  const room = () => P._p2pRooms().get(`evt_${ev}`)!;
  assert.equal([...room().values()].filter(m => m.publish).length, 2);

  await host.ask('ev:mute', { id: ev, userId: ANN });
  assert.ok(![...room().values()].some(m => m.identity === ANN), 'muted: taken off the line at once');
  assert.equal((await voice(ann, ev)).publish, false);
  await host.ask('ev:mute', { id: ev, userId: ANN, muted: false });
  assert.equal((await voice(ann, ev)).publish, true);
  await host.ask('ev:to_audience', { id: ev, userId: ANN });
  assert.equal((await voice(ann, ev)).publish, false);

  await assert.rejects(ann.ask('ev:remove', { id: ev, userId: BOB, ban: true }), /მოდერატორს/);
  await host.ask('ev:remove', { id: ev, userId: BOB, ban: true });
  await sleep(100);
  assert.equal(bob.got['ev:removed']?.[0].banned, true);
  assert.equal((await voice(bob, ev)).ok, false);
  await assert.rejects(bob.ask('ev:enter', { id: ev }), /დაბლოკილი/);
  await assert.rejects(bob.ask('ev:rsvp', { id: ev }), /დაბლოკილი/);
});

test('control is the speaker’s: co-host, slides, pin, questions, chat, claps, report', { skip }, async () => {
  const { host, ann, bob, ev } = await live();
  await assert.rejects(ann.ask('ev:slide_add', { id: ev, image: JPEG }), /სპიკერს/);
  await assert.rejects(ann.ask('ev:pin', { id: ev, text: 'x' }), /სპიკერს/);
  await assert.rejects(ann.ask('ev:cohost', { id: ev, userId: BOB }), /სპიკერი/);
  await assert.rejects(host.ask('ev:slide_add', { id: ev, image: 'data:image/svg+xml;base64,PHN2Zz4=' }), /JPG/);
  await assert.rejects(host.ask('ev:slide_add', { id: ev, image: 'data:image/png;base64,' + Buffer.from('<script>').toString('base64') }), /დაზიანებული/);
  await assert.rejects(host.ask('ev:slide_add', { id: ev, image: 'data:image/jpeg;base64,' + 'A'.repeat(R.EVENT_LIMITS.slideChars) }), /დიდია/);
  for (let i = 0; i < R.EVENT_LIMITS.slides; i++) await host.ask('ev:slide_add', { id: ev, image: JPEG });
  await assert.rejects(host.ask('ev:slide_add', { id: ev, image: JPEG }), /მაქსიმუმ/);
  await host.ask('ev:slide', { id: ev, index: 3 });
  let st = await state(bob);
  assert.equal(st.slides.length, 20); assert.equal(st.slide, 3); assert.match(st.slides[0].url, /^\/api\/media\/event\//);
  const [kind, slot] = [st.slides[0].url.split('/')[4], st.slides[0].url.split('/')[5].split('?')[0]];
  assert.equal(await S.eventMedia(kind, slot), JPEG);

  await ann.ask('ev:ask', { id: ev, text: 'პირველი?' });
  await sleep(50);
  const q = bob.got['ev:questions']!.at(-1).list[0];
  await bob.ask('ev:vote', { id: ev, questionId: q.id });
  await sleep(100);
  assert.equal(host.got['ev:questions']!.at(-1).list[0].votes, 1);
  await assert.rejects(bob.ask('ev:answered', { id: ev, questionId: q.id }), /სპიკერს/);
  await assert.rejects(bob.ask('ev:question_delete', { id: ev, questionId: q.id }), /მოდერატორს/);
  await host.ask('ev:answered', { id: ev, questionId: q.id });
  await sleep(50);
  assert.equal(ann.got['ev:questions']!.at(-1).list[0].answered, true);

  await ann.ask('ev:chat', { id: ev, text: 'გამარჯობა' });
  await assert.rejects(bob.ask('ev:chat', { id: ev, text: 'BADWORD' }), /არ გაიგზავნა/);
  await bob.ask('ev:react', { id: ev, emoji: '👏' }); await bob.ask('ev:react', { id: ev, emoji: '💣' });
  await sleep(100);
  assert.equal(host.got['ev:chat']!.length, 1);
  assert.equal(host.got['ev:react']!.length, 1);
  await bob.ask('ev:report', { id: ev, userId: ANN, reason: 'harassment' });
  assert.equal(reports[0]!.reportedId, ANN); assert.equal(reports[0]!.evidence.length, 1);

  await host.ask('ev:cohost', { id: ev, userId: BOB });
  await bob.ask('ev:slide', { id: ev, index: 0 });
  assert.equal((await state(ann)).cohostId, BOB);
  await assert.rejects(bob.ask('ev:remove', { id: ev, userId: HOST }), /ვერ გააძევებ/);
});

test('the camera over sockets: only who may, and only so many viewers phone to phone', { skip }, async () => {
  const { host, ann, ev } = await live();
  await assert.rejects(ann.ask('ev:cam', { id: ev, on: true }), /სპიკერი/);
  await assert.rejects(ann.ask('ev:cam_ready', { id: ev }), /სპიკერი/);
  await host.ask('ev:cam', { id: ev, on: true });
  await host.ask('ev:cam_ready', { id: ev });
  assert.deepEqual((await state(ann)).cams, [{ userId: HOST, ready: true }]);
  await assert.rejects(ann.ask('ev:cam_signal', { id: ev, to: HOST, data: { t: 'offer' } }), /არა/);
  await ann.ask('ev:cam_signal', { id: ev, to: HOST, data: { t: 'want' } });
  await sleep(50);
  assert.equal(host.got['ev:cam_signal']![0].from, ANN);
  for (let i = 0; i < R.EVENT_LIMITS.p2pVideoViewers; i++) {
    const id = `ev_v${i}`;
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${id}, '', 1, 1)`;
    const v = await client(id);
    await v.ask('ev:enter', { id: ev });
    const r = await v.raw('ev:cam_signal', { id: ev, to: HOST, data: { t: 'want' } });
    assert.equal(r.ok, i < R.EVENT_LIMITS.p2pVideoViewers - 1, `viewer ${i + 2}`);
  }
  await host.ask('ev:cam', { id: ev, on: false });
  assert.deepEqual((await state(ann)).cams, []);
});

test('the camera through the SFU: the speaker pushes, a listener can only pull', { skip }, async () => {
  const cf = await import('./services/cfSfuService.js');
  process.env.CF_SFU_APP_ID = 'app'; process.env.CF_SFU_APP_SECRET = 'secret';
  let n = 0;
  cf._setCfFetch((async (u: string) => new Response(JSON.stringify(String(u).endsWith('/sessions/new') ? { sessionId: `s${++n}` }
    : { sessionDescription: { type: 'answer', sdp: 'v=0\r\n' + 'a'.repeat(40) }, tracks: [{ mid: '0', trackName: 'cam' }] }), { status: 200, headers: { 'content-type': 'application/json' } })) as any);
  try {
    videoMode = 'sfu';
    const { host, ann, ev } = await live();
    const offer = 'v=0\r\n' + 'o'.repeat(40);
    await assert.rejects(ann.ask('ev:cam_push', { id: ev, sdp: offer, mid: '0' }), /სპიკერი/);
    await assert.rejects(ann.ask('ev:cam_pull', { id: ev, userId: HOST }), /არ არის/);
    await host.ask('ev:cam', { id: ev, on: true });
    assert.ok((await host.ask('ev:cam_push', { id: ev, sdp: offer, mid: '0' })).sdp);
    await host.ask('ev:cam_pushed', { id: ev });
    const pull = await ann.ask('ev:cam_pull', { id: ev, userId: HOST });
    assert.ok(pull.sdp && pull.sessionId);
    await ann.ask('ev:cam_answer', { id: ev, sessionId: pull.sessionId, sdp: offer });
    await assert.rejects(host.ask('ev:cam_answer', { id: ev, sessionId: pull.sessionId, sdp: offer }), /bad answer/);
  } finally { cf._setCfFetch(null); delete process.env.CF_SFU_APP_ID; delete process.env.CF_SFU_APP_SECRET; }
});

test('a speaker who drops keeps the room; one who stays away ends it', { skip }, async () => {
  const { host, ann, ev } = await live();
  host.s.disconnect();
  await sleep(100);
  await H.runEventTick(server, deps, Date.now() + 60_000);
  assert.equal((await S.getEventRow(ev))!.status, 'live');
  const back = await client(HOST);
  await back.ask('ev:enter', { id: ev });
  assert.equal((await state(ann)).stage[0].online, true);
  back.s.disconnect();
  await sleep(100);
  await H.runEventTick(server, deps, Date.now() + R.EVENT_LIMITS.hostGraceMs + 60_000);
  assert.equal((await S.getEventRow(ev))!.status, 'ended');
  assert.equal(ann.got['ev:ended']?.length, 1);
});

test('rating: after the end, only somebody who was there, once; the speaker sees it', { skip }, async () => {
  const { host, ann, ev } = await live();
  await assert.rejects(ann.ask('ev:rate', { id: ev, stars: 5 }), /დასრულების/);
  await host.ask('ev:end', { id: ev });
  await assert.rejects(host.ask('ev:rate', { id: ev, stars: 5 }), /საკუთარ/);
  const stranger = await client(STAFF);
  await assert.rejects(stranger.ask('ev:rate', { id: ev, stars: 5 }), /დამსწრეს/);
  await assert.rejects(ann.ask('ev:rate', { id: ev, stars: 9 }), /5-მდე/);
  await ann.ask('ev:rate', { id: ev, stars: 4, comment: 'კარგი იყო' });
  await assert.rejects(ann.ask('ev:rate', { id: ev, stars: 1 }), /უკვე/);
  const d = await host.ask('ev:get', { id: ev });
  assert.equal(d.event.attendance, 2); assert.equal(d.event.ratingAvg, 4); assert.equal(d.speaker.lectures, 1);
  assert.deepEqual(d.comments, [{ stars: 4, comment: 'კარგი იყო' }]);
  assert.deepEqual((await ann.ask('ev:get', { id: ev })).comments, [], 'comments are the speaker’s');
});
