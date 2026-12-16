/**
 * Real Socket.IO server + real Socket.IO clients (no browser): the room-wide move, step by step, with phones that follow the client protocol.
 *   npx tsx --test src/voiceRoomMode.sio.test.ts
 *
 * Scenario: A, B, C on the SFU in one room. The (stubbed) Cloudflare refuses B's push. B asks for the room to move ⇒ A and C — still on the SFU —
 * are told (voice:mode p2p), leave the SFU and join phone-to-phone ⇒ nobody is left alone. D, who comes later, is told p2p when it asks.
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerCfSfuVoice, _cfRooms } from './cfSfuVoice.js';
import { registerP2PVoice, _p2pRooms } from './p2pVoice.js';
import { registerVoiceRoomMode, roomMode, _resetVoiceRoomMode } from './voiceRoomMode.js';
import { _setCfFetch, _cfTune, _cfTuneReset } from './services/cfSfuService.js';
import { _resetCfApiHealth } from './services/cfApiHealth.js';

const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\n';
let http: HttpServer, io: Server, port: number;
const ENV = ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET', 'VOICE_P2P_PREFIXES'];
const saved: Record<string, string | undefined> = {}; for (const k of ENV) saved[k] = process.env[k];

before(async () => {
  process.env.VOICE_MODE = 'cfsfu'; process.env.CF_SFU_APP_ID = 'app1'; process.env.CF_SFU_APP_SECRET = 'SECRET-xyz'; delete process.env.VOICE_P2P_PREFIXES;
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => {
    registerCfSfuVoice(io as any, socket as any, { privateRoomFor: () => null });
    registerP2PVoice(io as any, socket as any, { privateRoomFor: () => null });
    registerVoiceRoomMode(io as any, socket as any, { isOwner: async () => false });
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  _setCfFetch(null); _cfTuneReset(); _resetCfApiHealth(); _resetVoiceRoomMode();
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  io.close(); http.close();
  setTimeout(() => process.exit(0), 50).unref();
});

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(10); } return fn(); };

/** Cloudflare: sessions and answers work, except the push whose offer carries `tag:B`. */
function stubCloudflare() {
  let n = 0;
  const pushes: string[] = [];
  _cfTune({ backoffMs: 1, retryAfterCapMs: 5 });
  _setCfFetch((async (url: any, init: any) => {
    const u = String(url); const body = init.body ? JSON.parse(init.body) : undefined;
    if (u.endsWith('/sessions/new')) return new Response(JSON.stringify({ sessionId: `S${++n}` }), { status: 200 });
    if (u.endsWith('/tracks/new')) {
      if (body.tracks[0].location === 'local') {
        pushes.push(String(body.sessionDescription.sdp).includes('tag:B') ? 'B' : 'ok');
        if (String(body.sessionDescription.sdp).includes('tag:B')) return new Response(JSON.stringify({ errorCode: 'push_failed', errorDescription: 'refused' }), { status: 500 });
        return new Response(JSON.stringify({ sessionDescription: { type: 'answer', sdp: SDP + 'ans' }, tracks: [{ mid: body.tracks[0].mid, trackName: body.tracks[0].trackName }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: SDP + 'off' }, tracks: body.tracks.map((t: any, i: number) => ({ mid: String(i + 1), trackName: t.trackName, sessionId: t.sessionId })) }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  }) as any);
  return { pushes };
}

interface Phone {
  name: string; sock: ClientSocket; transport: 'none' | 'cf' | 'p2p'; modeMsgs: any[]; p2pPeers: Set<string>; sid: string;
  ask: (ev: string, d?: any) => Promise<any>;
}
/** A phone that follows the client protocol (what services/livekitVoice.ts does): ask the room's mode, join that way, follow voice:mode, redirect, demote on failure. */
async function phone(name: string): Promise<Phone> {
  const sock = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((res, rej) => { sock.on('connect', () => res()); sock.on('connect_error', rej); });
  const p: Phone = { name, sock, transport: 'none', modeMsgs: [], p2pPeers: new Set(), sid: sock.id!, ask: (ev, d) => new Promise(r => { const t = setTimeout(() => r({ timeout: true }), 3000); sock.emit(ev, d, (x: any) => { clearTimeout(t); r(x); }); }) };
  sock.on('p2p:peer', (m: any) => { if (m.joined) p.p2pPeers.add(m.sid); else p.p2pPeers.delete(m.sid); });
  return p;
}
async function joinP2P(p: Phone, room: string): Promise<void> {
  const r = await p.ask('p2p:join', { room, identity: 'id-' + p.name, publish: true, v: 2 });
  assert.equal(r.ok, true, `${p.name} p2p:join: ${JSON.stringify(r)}`);
  p.transport = 'p2p'; for (const x of r.peers) p.p2pPeers.add(x.sid);
}
/** The join the way the phone does it. `tag` goes into the offer so the stub can refuse one phone's push. */
async function join(p: Phone, room: string, tag: string): Promise<void> {
  p.sock.on('voice:mode', async (m: any) => {
    p.modeMsgs.push(m);
    if (m.room === room && m.mode === 'p2p' && p.transport === 'cf') { p.sock.emit('cf:leave'); p.transport = 'none'; await joinP2P(p, room); }
  });
  const ack = await p.ask('voice:room_mode', { room });
  assert.equal(ack.ok, true);
  if (ack.mode === 'p2p') return joinP2P(p, room);
  const j = await p.ask('cf:join', { room, identity: 'id-' + p.name, publish: true, v: 2 });
  if (!j.ok) { if (j.error === 'room-p2p') return joinP2P(p, room); throw new Error('cf:join ' + JSON.stringify(j)); }
  p.transport = 'cf';
  const push = await p.ask('cf:push', { sdp: SDP + `a=tag:${tag}\r\n`, mid: '0' });
  if (push.ok) { p.sock.emit('cf:pushed'); return; }
  // the push failed: the SERVER already counted it (and moved the room); a phone that wants to be sure asks once more — never goes alone
  p.sock.emit('cf:leave'); p.transport = 'none';
  const d = await p.ask('voice:demote', { room, why: 'push-api' });
  assert.equal(d.mode, 'p2p');
  await joinP2P(p, room);
}

test('B\'s push fails: B asks for the room to move, A and C (still on the SFU) follow at once, nobody is left alone; late D is told p2p', async () => {
  const room = 'sio-room-1';
  const cf = stubCloudflare();
  const [A, B, C] = [await phone('A'), await phone('B'), await phone('C')];
  await join(A, room, 'A'); await join(C, room, 'C');
  assert.deepEqual([A.transport, C.transport], ['cf', 'cf']);
  assert.equal(_cfRooms().get(room)!.size, 2);
  assert.deepEqual(roomMode(room).epoch, 1);

  await join(B, room, 'B');   // its push is refused by Cloudflare
  assert.ok(cf.pushes.includes('B'));
  assert.equal(B.transport, 'p2p');

  // the whole room moved: A and C were told, left the SFU, and joined p2p
  assert.ok(await until(() => A.transport === 'p2p' && C.transport === 'p2p'), 'A and C followed the room to p2p');
  assert.equal(A.modeMsgs.filter(m => m.mode === 'p2p').length, 1); assert.equal(C.modeMsgs.filter(m => m.mode === 'p2p').length, 1);
  assert.deepEqual([A.modeMsgs[0].epoch, A.modeMsgs[0].room], [2, room]);
  assert.ok(B.modeMsgs.length >= 1, 'the sender is told too');
  assert.equal(roomMode(room).mode, 'p2p'); assert.equal(roomMode(room).epoch, 2);

  // nobody is alone: every phone is in the p2p registry and sees the other two; the SFU room is empty
  assert.ok(await until(() => [A, B, C].every(p => p.p2pPeers.size === 2)), 'each phone sees the other two: ' + JSON.stringify([A, B, C].map(p => p.p2pPeers.size)));
  assert.equal(_p2pRooms().get(room)!.size, 3);
  assert.ok(await until(() => (_cfRooms().get(room)?.size ?? 0) === 0), 'nobody is left on the SFU');
  for (const p of [A, B, C]) { const others = [A, B, C].filter(x => x !== p).map(x => x.sid).sort(); assert.deepEqual([...p.p2pPeers].sort(), others, `${p.name} sees exactly the others`); }

  // the late phone D asks first, is told p2p, and joins the others
  const D = await phone('D');
  assert.deepEqual(await D.ask('voice:room_mode', { room }), { ok: true, mode: 'p2p', epoch: 2 });
  const callsBefore = cf.pushes.length;
  await join(D, room, 'D');
  assert.equal(D.transport, 'p2p'); assert.equal(cf.pushes.length, callsBefore);   // no Cloudflare call for it
  assert.ok(await until(() => [A, B, C, D].every(p => p.p2pPeers.size === 3)), 'all four see each other');
  assert.equal(_p2pRooms().get(room)!.size, 4);
  // an older D that goes straight to the SFU is told the room is p2p
  const E = await phone('E');
  assert.deepEqual((({ ok, error, fallback, mode }) => ({ ok, error, fallback, mode }))(await E.ask('cf:join', { room, identity: 'id-E', publish: true })), { ok: false, error: 'room-p2p', fallback: true, mode: 'p2p' });
  for (const p of [A, B, C, D, E]) p.sock.close();
});

test('a room that has been empty for a minute is forgotten: the next game in it starts on the SFU again (the room is not condemned for ever)', async () => {
  const room = 'sio-room-2';
  stubCloudflare();
  const A = await phone('A2');
  await join(A, room, 'B');   // refused: the room moves
  assert.equal(roomMode(room).mode, 'p2p');
  A.sock.close();
  await sleep(50);
  assert.equal(_p2pRooms().get(room), undefined);
  const { sweepVoiceRooms, _voiceRoomEntries } = await import('./voiceRoomMode.js');
  sweepVoiceRooms(Date.now());                                        // empty now: the clock starts
  assert.ok(_voiceRoomEntries().has(room));
  assert.ok(sweepVoiceRooms(Date.now() + 61_000) >= 1);               // a minute later it is gone
  assert.equal(_voiceRoomEntries().has(room), false);
  assert.deepEqual([roomMode(room, { create: true }).mode, roomMode(room).epoch], ['cfsfu', 1]);
});

test('voice:room_mode counts as "trying to enter": a browser that cannot do the SFU at all may move the room by saying `unsupported`; a stranger may not', async () => {
  const room = 'sio-room-3';
  stubCloudflare();
  const a = await phone('A3'), stranger = await phone('S3');
  assert.equal((await a.ask('voice:room_mode', { room })).mode, 'cfsfu');
  assert.deepEqual(await stranger.ask('voice:demote', { room, why: 'unsupported' }), { ok: false, error: 'not-in-room' });   // never asked, never joined
  assert.equal(roomMode(room).mode, 'cfsfu');
  const r = await a.ask('voice:demote', { room, why: 'unsupported' });
  assert.deepEqual([r.ok, r.mode], [true, 'p2p']);
  // …but only for what it cannot do: any other word from a phone that merely asked is a listener's word (counted, never alone)
  const room2 = 'sio-room-3b';
  assert.equal((await a.ask('voice:room_mode', { room: room2 })).mode, 'cfsfu');
  assert.equal((await a.ask('voice:demote', { room: room2, why: 'fallback' })).mode, 'cfsfu');
  a.sock.close(); stranger.sock.close();
});
