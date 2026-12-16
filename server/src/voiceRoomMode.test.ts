/** npx tsx --test src/voiceRoomMode.test.ts — the server-authoritative voice transport per room (voiceRoomMode.ts) and its gates in cfSfuVoice.ts / p2pVoice.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomMode, demoteRoom, noteTrouble, sweepVoiceRooms, voiceOverview, registerVoiceRoomMode, registerVoiceMemberSource, onRoomDemoted,
  noteJoinAttempt, makeLimiter, VOICE_ROOM_LIMITS, FATAL_KINDS, _resetVoiceRoomMode, _voiceRoomEntries,
} from './voiceRoomMode.js';
import { recordCfAttempt, cfApiStats, cfBreakerOpen, CF_BREAKER, _resetCfApiHealth } from './services/cfApiHealth.js';
import { registerCfSfuVoice, _cfRooms } from './cfSfuVoice.js';
import { registerP2PVoice, _p2pRooms } from './p2pVoice.js';
import { _setCfFetch, _cfTune, _cfTuneReset } from './services/cfSfuService.js';

type Handler = (data: any, cb?: (r: any) => void) => void;
const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\n';
const ENV = ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET', 'VOICE_P2P_PREFIXES'];
const saved: Record<string, string | undefined> = {};
for (const k of ENV) saved[k] = process.env[k];

function env(mode: 'cfsfu' | 'p2p' | 'livekit' | null, extra: Record<string, string> = {}) {
  for (const k of ENV) delete process.env[k];
  if (mode === 'cfsfu') { process.env.VOICE_MODE = 'cfsfu'; process.env.CF_SFU_APP_ID = 'app1'; process.env.CF_SFU_APP_SECRET = 'SECRET-xyz'; }
  Object.assign(process.env, extra);
}
function done() {
  _cfRooms().clear(); _p2pRooms().clear(); _setCfFetch(null); _cfTuneReset(); _resetCfApiHealth(); _resetVoiceRoomMode();
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
}

interface Em { to: string; ev: string; msg: any }
function mkIo() {
  const emitted: Em[] = [];
  const io: any = { to: (to: string) => ({ emit: (ev: string, msg: any) => emitted.push({ to, ev, msg }) }) };
  return { io, emitted, modes: (room?: string) => emitted.filter(e => e.ev === 'voice:mode' && (!room || e.msg.room === room)) };
}
/** A fake socket with the real voice handlers; `ask` calls a handler and waits for its ack. */
function mkPhone(io: any, id: string, pid = id, opts: { owner?: boolean } = {}) {
  const h = new Map<string, Handler>();
  const socket: any = { id, data: { profileId: pid }, on: (ev: string, f: Handler) => h.set(ev, f) };
  registerCfSfuVoice(io, socket, { privateRoomFor: () => null });
  registerVoiceRoomMode(io, socket, { isOwner: async () => !!opts.owner });
  // the p2p registry too (its own handler set, same socket)
  registerP2PVoice(io, socket, { privateRoomFor: () => null });
  return {
    id, socket,
    ask: (ev: string, data?: any) => new Promise<any>(res => { const f = h.get(ev); if (!f) throw new Error('no handler ' + ev); f(data, res); }),
    fire: (ev: string, data: any = {}) => h.get(ev)!(data),
    has: (ev: string) => h.has(ev),
  };
}
type Phone = ReturnType<typeof mkPhone>;

/** A Cloudflare that works (session ids, answers, offers) — or fails what `failIf` says. */
function stubCf(failIf?: (url: string, body: any) => number | undefined) {
  let n = 0; const calls: Array<{ url: string; body: any }> = [];
  _cfTune({ backoffMs: 1, retryAfterCapMs: 5 });
  _setCfFetch((async (url: any, init: any) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: String(url), body });
    const st = failIf?.(String(url), body);
    if (st) return new Response(JSON.stringify({ errorCode: 'X', errorDescription: 'nope' }), { status: st });
    const u = String(url);
    let out: any = {};
    if (u.endsWith('/sessions/new')) out = { sessionId: `S${++n}` };
    else if (u.endsWith('/tracks/new')) {
      out = body.tracks[0].location === 'local'
        ? { sessionDescription: { type: 'answer', sdp: SDP + 'ans' }, tracks: [{ mid: body.tracks[0].mid, trackName: body.tracks[0].trackName }] }
        : { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: SDP + 'off' }, tracks: body.tracks.map((t: any, i: number) => ({ mid: String(i + 1), trackName: t.trackName, sessionId: t.sessionId })) };
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as any);
  return { calls };
}

// ── the registry ──────────────────────────────────────────────────────────────────────────────

test('the master switch rules: p2p and livekit are never touched; only cfsfu has per-room entries (epoch starts at 1)', () => {
  try {
    env(null);
    assert.deepEqual({ ...roomMode('r1', { create: true }), since: 0 }, { mode: 'p2p', epoch: 0, since: 0, reason: 'global' });
    assert.equal(_voiceRoomEntries().size, 0);
    env(null, { VOICE_MODE: 'livekit', LIVEKIT_URL: 'wss://x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's' });
    assert.equal(roomMode('r1', { create: true }).mode, 'livekit');
    delete process.env.LIVEKIT_URL;
    env(null, { VOICE_MODE: 'cfsfu' });   // cfsfu without the two Cloudflare settings is p2p
    assert.equal(roomMode('r1').mode, 'p2p');
    env('cfsfu');
    const peek = roomMode('r2');
    assert.deepEqual([peek.mode, peek.epoch], ['cfsfu', 1]);
    assert.equal(_voiceRoomEntries().has('r2'), false);   // a peek stores nothing
    const m = roomMode('r2', { create: true });
    assert.deepEqual([m.mode, m.epoch, m.reason], ['cfsfu', 1, 'default']);
    assert.equal(_voiceRoomEntries().has('r2'), true);
    assert.equal(roomMode('r2').since, m.since);
    // a name that is not a safe room name is answered but never stored (nothing to fill memory with)
    assert.equal(roomMode('bad name!', { create: true }).mode, 'cfsfu');
    assert.equal(_voiceRoomEntries().has('bad name!'), false);
  } finally { done(); }
});

test('VOICE_P2P_PREFIXES: rooms starting with a listed prefix start phone-to-phone; default is empty; blanks are ignored', () => {
  try {
    env('cfsfu');
    assert.equal(roomMode('bnk_1', { create: true }).mode, 'cfsfu');
    _resetVoiceRoomMode();
    process.env.VOICE_P2P_PREFIXES = ' bnk_ , ,one_ ';
    const a = roomMode('bnk_x', { create: true }), b = roomMode('one_y', { create: true }), c = roomMode('gsp_z', { create: true });
    assert.deepEqual([a.mode, a.reason, b.mode, c.mode], ['p2p', 'prefix', 'p2p', 'cfsfu']);
    assert.equal(voiceOverview().p2pPrefixes.join(), 'bnk_,one_');
  } finally { done(); }
});

test('demoteRoom: p2p, epoch+1, sticky (no flapping), idempotent, and EVERY member of BOTH registries is told — each once', () => {
  const drop: Array<() => void> = [];
  try {
    env('cfsfu');
    const { io, modes } = mkIo();
    // two registries with overlapping sockets, as the cf and p2p files report them
    drop.push(registerVoiceMemberSource('t-cf', { rooms: () => ['R'], members: r => (r === 'R' ? [{ sid: 'a', publish: true }, { sid: 'b', publish: true }, { sid: 'w', publish: false, hidden: true }] : []) }));
    drop.push(registerVoiceMemberSource('t-p2p', { rooms: () => ['R'], members: r => (r === 'R' ? [{ sid: 'c', publish: true }, { sid: 'b', publish: true }] : []) }));
    assert.equal(roomMode('R', { create: true }).epoch, 1);
    assert.equal(demoteRoom(io, 'R', 'test'), true);
    const m = roomMode('R');
    assert.deepEqual([m.mode, m.epoch, m.reason], ['p2p', 2, 'test']);
    assert.deepEqual(modes('R').map(e => e.to).sort(), ['a', 'b', 'c', 'w']);   // the hidden watcher follows too; b is in both and told once
    assert.deepEqual(modes('R')[0]!.msg, { room: 'R', mode: 'p2p', epoch: 2, reason: 'test' });
    assert.equal(demoteRoom(io, 'R', 'again'), false);   // already so: no second broadcast, no epoch bump
    assert.equal(roomMode('R').epoch, 2); assert.equal(modes('R').length, 4);
    assert.equal(roomMode('R', { create: true }).mode, 'p2p');   // asking again does not undo it
    // another room is its own thing
    assert.equal(roomMode('S', { create: true }).mode, 'cfsfu');
    // the hook (older builds are nudged) runs once per move
    let hooked = 0; drop.push(onRoomDemoted(() => { hooked++; }));
    demoteRoom(io, 'S', 'x'); demoteRoom(io, 'S', 'x');
    assert.equal(hooked, 1);
    // nothing to move while the master switch is not cfsfu
    env(null); assert.equal(demoteRoom(io, 'Z', 'x'), false);
  } finally { drop.forEach(f => f()); done(); }
});

test('trouble: a PUBLISHER\'s fatal kind moves the room at once; a listener\'s never does, however often', () => {
  try {
    env('cfsfu');
    const { io, modes } = mkIo();
    const t0 = 1_000_000;
    for (const kind of FATAL_KINDS) {
      _resetVoiceRoomMode();
      assert.equal(noteTrouble(io, 'F', 's1', kind, false, t0), false, `listener ${kind}`);   // a listener alone: no
      assert.equal(roomMode('F').mode, 'cfsfu');
      _resetVoiceRoomMode();
      assert.equal(noteTrouble(io, 'F', 's2', kind, true, t0), true, `publisher ${kind}`);   // a publisher alone: yes, by itself
      assert.deepEqual([roomMode('F').mode, roomMode('F').reason], ['p2p', `trouble:${kind}`]);
    }
    assert.ok(['fallback', 'setup', 'join-api', 'join-timeout', 'recover-exhausted'].every(k => FATAL_KINDS.has(k)));
    // a listener-only phone alone: 50 reports of every kind over 10 minutes never move the room
    _resetVoiceRoomMode();
    for (let i = 0; i < 50; i++) noteTrouble(io, 'L', 'spectator', i % 2 ? 'stall' : 'recover-exhausted', false, t0 + i * 10_000);
    assert.equal(roomMode('L').mode, 'cfsfu');
    // …and not within one minute either (the case for rule c)
    for (let i = 0; i < 30; i++) noteTrouble(io, 'L2', 'spectator', ['stall', 'pull-pcfailed', 'rec-push', 'fallback', 'setup', 'join-api'][i % 6]!, false, t0 + i * 1500);
    assert.equal(roomMode('L2').mode, 'cfsfu');
    assert.equal(modes('L').length + modes('L2').length, 0);
    // what says nothing about the SFU is not counted
    for (const k of ['socket', 'mic', 'wakepush', 'wakepull', 'offline']) assert.equal(noteTrouble(io, 'I', 'p', k, true, t0), false);
    assert.equal(_voiceRoomEntries().has('I'), false);   // not even an entry is made for them
  } finally { done(); }
});

test('trouble: two DISTINCT members within 60 s move the room (b); one member twice does not; the window really is 60 s', () => {
  const drop: Array<() => void> = [];
  try {
    env('cfsfu');
    const { io } = mkIo();
    const t0 = 5_000_000;
    // one phone, different kinds, spaced out (the same kind within 3 s is one incident)
    assert.equal(noteTrouble(io, 'B1', 'a', 'stall', true, t0), false);
    assert.equal(noteTrouble(io, 'B1', 'a', 'stall', true, t0 + 1000), false);   // duplicate: ignored
    assert.equal(noteTrouble(io, 'B1', 'a', 'pull-pcdown', true, t0 + 2000), false);
    assert.equal(roomMode('B1').mode, 'cfsfu');
    // a second member, inside the window
    assert.equal(noteTrouble(io, 'B1', 'b', 'stall', true, t0 + 30_000), true);
    assert.deepEqual([roomMode('B1').mode, roomMode('B1').reason], ['p2p', 'multi:2']);
    // …but 61 s later it is a different minute: no demotion from two members a minute apart
    assert.equal(noteTrouble(io, 'B2', 'a', 'stall', true, t0), false);
    assert.equal(noteTrouble(io, 'B2', 'b', 'stall', true, t0 + 60_001), false);
    assert.equal(roomMode('B2').mode, 'cfsfu');
    // two LISTENERS together are enough (the SFU is failing for several members)
    assert.equal(noteTrouble(io, 'B3', 'x', 'stall', false, t0), false);
    assert.equal(noteTrouble(io, 'B3', 'y', 'stall', false, t0 + 5000), true);
    // one phone that reconnected (new socket id, same page) is still ONE member: its flapping does not count twice
    drop.push(registerVoiceMemberSource('t-who', { rooms: () => [], members: r => (r === 'B4' ? [{ sid: 'new', publish: true, who: 'page-1' }] : []) }));
    assert.equal(noteTrouble(io, 'B4', 'new', 'stall', true, t0), false);
    _voiceRoomEntries().get('B4')!.events.push({ at: t0 + 100, sid: 'old', who: 'page-1', kind: 'pull-pcdown', pub: true });
    assert.equal(noteTrouble(io, 'B4', 'new', 'rec-push', true, t0 + 10_000), false);
    assert.equal(roomMode('B4').mode, 'cfsfu');
  } finally { drop.forEach(f => f()); done(); }
});

test('one LISTENER phone is one voice whether its join failed or worked: failed joins then a later stall never add up to "two members"', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo();
    let fail = true;
    const cf = stubCf(() => (fail ? 500 : undefined));
    void cf;
    const spec = mkPhone(io, 'eye', 'eye-profile');
    // two failed joins of the same page (same cid), then it gets in, then it reports a stall: ONE phone, three reports (the clock is moved on 4 s per step)
    const realNow = Date.now, t0 = realNow(); let step = 0;
    Date.now = () => t0 + step * 4000;
    try {
      for (let i = 0; i < 2; i++) { const r = await spec.ask('cf:join', { room: 'W1', identity: 'eye', publish: false, cid: 'page-eye', v: 2 }); assert.equal(r.ok, false); step++; }
      fail = false;
      assert.equal((await spec.ask('cf:join', { room: 'W1', identity: 'eye', publish: false, cid: 'page-eye', v: 2 })).ok, true); step++;
      await spec.ask('cf:trouble', { kind: 'stall' });
    } finally { Date.now = realNow; }
    assert.equal(roomMode('W1').mode, 'cfsfu');
    const kinds = _voiceRoomEntries().get('W1')!.events;
    assert.equal(new Set(kinds.map(e => e.who)).size, 1, 'all of them are the same voice: ' + JSON.stringify(kinds.map(e => e.who)));
  } finally { done(); }
});

test('trouble: six events within 60 s move the room (c) — but only when a publisher is among them', () => {
  try {
    env('cfsfu');
    const { io } = mkIo();
    const t0 = 9_000_000;
    // six events from ONE publisher, different kinds, a few seconds apart (c)
    const kinds = ['stall', 'pull-pcdown', 'rec-push', 'pull-session', 'rec-stall', 'pull-stall'];
    const r = kinds.map((k, i) => noteTrouble(io, 'C1', 'p1', k, true, t0 + i * 4000));
    assert.deepEqual(r, [false, false, false, false, false, true]);
    assert.equal(roomMode('C1').reason, 'flood:6');
    // the same six from a listener alone: no
    kinds.forEach((k, i) => noteTrouble(io, 'C2', 'spec', k, false, t0 + i * 4000));
    assert.equal(roomMode('C2').mode, 'cfsfu');
    // one phone cannot fill the window forever: its 21st+ report in a minute is ignored
    for (let i = 0; i < 40; i++) noteTrouble(io, 'C3', 'chatty', `k${i}`, false, t0 + i * 100);
    assert.equal(_voiceRoomEntries().get('C3')!.events.length, VOICE_ROOM_LIMITS.perMemberPerWindow);
    // events kept for the overview: the last 10 minutes, at most 100
    assert.ok((_voiceRoomEntries().get('C1')?.events.length ?? 0) <= 100);
  } finally { done(); }
});

test('an entry is forgotten only after the room has been empty in BOTH registries for 60 s; a member in either keeps it', () => {
  const drop: Array<() => void> = [];
  try {
    env('cfsfu');
    const { io } = mkIo();
    let cfIn = false, p2pIn = false;
    drop.push(registerVoiceMemberSource('t-cf2', { rooms: () => (cfIn ? ['E'] : []), members: r => (r === 'E' && cfIn ? [{ sid: 'a', publish: true }] : []) }));
    drop.push(registerVoiceMemberSource('t-p2p2', { rooms: () => (p2pIn ? ['E'] : []), members: r => (r === 'E' && p2pIn ? [{ sid: 'b', publish: true }] : []) }));
    const t0 = 20_000_000;
    roomMode('E', { create: true, now: t0 });
    demoteRoom(io, 'E', 'x', t0);
    assert.equal(sweepVoiceRooms(t0 + 59_000), 0); assert.ok(_voiceRoomEntries().has('E'));   // empty 59 s
    cfIn = true;                                                                              // somebody comes (cf registry only)
    assert.equal(sweepVoiceRooms(t0 + 61_000), 0); assert.equal(roomMode('E').mode, 'p2p');   // still sticky
    cfIn = false; p2pIn = true;                                                               // now only in the p2p registry
    assert.equal(sweepVoiceRooms(t0 + 200_000), 0);
    p2pIn = false;
    assert.equal(sweepVoiceRooms(t0 + 201_000), 0);   // empty again: the clock starts now
    assert.equal(sweepVoiceRooms(t0 + 260_999), 0);
    assert.equal(sweepVoiceRooms(t0 + 261_001), 1);   // 60 s of nobody
    assert.equal(_voiceRoomEntries().has('E'), false);
    const fresh = roomMode('E', { create: true, now: t0 + 262_000 });
    assert.deepEqual([fresh.mode, fresh.epoch], ['cfsfu', 1]);   // the next game in that room starts on the SFU again
  } finally { drop.forEach(f => f()); done(); }
});

// ── the Cloudflare API circuit breaker ────────────────────────────────────────────────────────

test('breaker: >=50% of the last 20 attempts failing with >=6 samples opens it for 3 minutes; new rooms start phone-to-phone, existing ones are left', () => {
  const warn = console.warn; const logs: string[] = [];
  console.warn = (...a: unknown[]) => { logs.push(a.join(' ')); };
  try {
    env('cfsfu');
    const t0 = 50_000_000;
    roomMode('old', { create: true, now: t0 });
    // 5 failures are not enough samples
    for (let i = 0; i < 5; i++) recordCfAttempt(500, 'session', t0 + i);
    assert.equal(cfBreakerOpen(t0 + 10), false);
    recordCfAttempt(0, 'session', t0 + 6);   // the 6th sample, all failed
    assert.equal(cfBreakerOpen(t0 + 10), true);
    assert.equal(logs.filter(l => l.includes('unhealthy')).length, 1);   // logged once
    for (let i = 0; i < 10; i++) recordCfAttempt(500, 'push', t0 + 20 + i);
    assert.equal(logs.filter(l => l.includes('unhealthy')).length, 1);
    const fresh = roomMode('new-room', { create: true, now: t0 + 1000 });
    assert.deepEqual([fresh.mode, fresh.reason], ['p2p', 'breaker']);
    assert.equal(roomMode('old').mode, 'cfsfu');   // a room that exists keeps its mode
    // 3 minutes later: closed, the window starts empty, new rooms try the SFU again
    assert.equal(cfBreakerOpen(t0 + CF_BREAKER.OPEN_MS - 1), true);
    assert.equal(cfBreakerOpen(t0 + CF_BREAKER.OPEN_MS + 100), false);
    assert.equal(roomMode('later', { create: true, now: t0 + CF_BREAKER.OPEN_MS + 200 }).mode, 'cfsfu');
    assert.equal(roomMode('new-room').mode, 'p2p');   // sticky: the room made during the outage stays
    const st = cfApiStats(t0 + CF_BREAKER.OPEN_MS + 300);
    assert.equal(st.breaker.open, false); assert.equal(st.breaker.trips, 1); assert.equal(st.breaker.windowSamples, 0);
  } finally { console.warn = warn; done(); }
});

test('breaker: 404 / 400 are the API answering (not failures); 401/403/429/5xx/no answer are; a few failures among many successes do not trip it', () => {
  try {
    env('cfsfu');
    const t0 = 60_000_000;
    for (let i = 0; i < 20; i++) recordCfAttempt(i % 2 ? 404 : 400, 'pull', t0 + i);
    assert.equal(cfApiStats(t0 + 30).last50.failed, 0);
    assert.equal(cfBreakerOpen(t0 + 30), false);
    _resetCfApiHealth();
    for (let i = 0; i < 20; i++) recordCfAttempt(i % 5 === 0 ? 503 : 200, 'pull', t0 + i);   // 20% failed
    assert.equal(cfBreakerOpen(t0 + 30), false);
    assert.equal(cfApiStats(t0 + 30).last50.successRatePct, 80);
    _resetCfApiHealth();
    for (const st of [401, 403, 429, 502, 0, 408]) recordCfAttempt(st, 'session', t0);
    assert.equal(cfBreakerOpen(t0 + 1), true);
    // the window is only the LAST 20 attempts: 14 ok then 10 failed is 42% of all 24, but the last 20 are 10 ok + 10 failed = 50%
    _resetCfApiHealth();
    for (let i = 0; i < 14; i++) recordCfAttempt(200, 'x', t0 + i);
    for (let i = 0; i < 9; i++) recordCfAttempt(500, 'x', t0 + 20 + i);   // 14 ok + 9 failed: the last 20 hold 11 ok + 9 failed (45%)
    assert.equal(cfBreakerOpen(t0 + 100), false);
    recordCfAttempt(500, 'x', t0 + 40);
    assert.equal(cfBreakerOpen(t0 + 100), true);
    assert.equal(cfApiStats(t0 + 100).last50.samples, 24);
  } finally { done(); }
});

// ── the gates in cf:join / p2p:join ──────────────────────────────────────────────────────────

test('cf:join: a room that is not on the SFU answers room-p2p WITHOUT calling Cloudflare; a healthy room joins and is told its mode and epoch', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo(); const cf = stubCf();
    const a = mkPhone(io, 'sa');
    const ok = await a.ask('cf:join', { room: 'G1', identity: 'pa', publish: true, v: 2 });
    assert.equal(ok.ok, true); assert.deepEqual([ok.mode, ok.epoch], ['cfsfu', 1]);
    demoteRoom(io, 'G1', 'test');
    cf.calls.length = 0;
    const b = mkPhone(io, 'sb');
    const r = await b.ask('cf:join', { room: 'G1', identity: 'pb', publish: true, v: 2 });
    assert.deepEqual([r.ok, r.fallback, r.error, r.mode], [false, true, 'room-p2p', 'p2p']); assert.equal(r.epoch, 2);
    assert.equal(cf.calls.length, 0);   // no Cloudflare call for a room that is phone-to-phone
    assert.equal(_cfRooms().get('G1')!.has('sb'), false);
    // a prefix room starts that way
    process.env.VOICE_P2P_PREFIXES = 'pfx_';
    const c = await b.ask('cf:join', { room: 'pfx_1', identity: 'pb', publish: true });
    assert.equal(c.error, 'room-p2p'); assert.equal(cf.calls.length, 0);
  } finally { done(); }
});

test('cf:join: the room is moved while Cloudflare is still answering → the joiner is NOT added to the SFU room (no one-phone split)', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo();
    let release!: () => void; const gate = new Promise<void>(r => { release = r; });
    let n = 0;
    _cfTune({ backoffMs: 1 });
    _setCfFetch((async (url: any) => { await gate; return new Response(JSON.stringify({ sessionId: `S${++n}` }), { status: 200 }); }) as any);
    const a = mkPhone(io, 'sa');
    const joining = a.ask('cf:join', { room: 'G2', identity: 'pa', publish: true });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(demoteRoom(io, 'G2', 'camera'), true);   // somebody else moves the room meanwhile
    release();
    const r = await joining;
    assert.deepEqual([r.ok, r.error, r.mode], [false, 'room-p2p', 'p2p']);
    assert.equal(_cfRooms().get('G2'), undefined);
  } finally { done(); }
});

test('cf:join: Cloudflare down — a PUBLISHER\'s failed join moves the room (the answer already says p2p); a LISTENER\'s only says "retry"', async () => {
  try {
    env('cfsfu');
    const { io, modes } = mkIo(); stubCf(() => 500);
    const spec = mkPhone(io, 'spec');
    const l = await spec.ask('cf:join', { room: 'G3', identity: 'eye', publish: false });
    assert.deepEqual([l.ok, l.fallback, l.error, l.mode], [false, true, 'sfu error', 'cfsfu']);   // a spectator never moves the room
    assert.equal(roomMode('G3').mode, 'cfsfu'); assert.equal(modes('G3').length, 0);
    const p = mkPhone(io, 'pub');
    const r = await p.ask('cf:join', { room: 'G3', identity: 'pa', publish: true });
    assert.deepEqual([r.ok, r.fallback, r.error, r.mode], [false, true, 'room-p2p', 'p2p']);
    assert.equal(roomMode('G3').reason, 'trouble:join-api');
  } finally { done(); }
});

test('cf:push failing at Cloudflare: retried on a FRESH session once, then the publisher\'s failure moves the room; the others in it are told', async () => {
  try {
    env('cfsfu');
    const { io, modes } = mkIo();
    let pushTries = 0;
    const cf = stubCf((url, body) => (url.endsWith('/tracks/new') && body?.tracks?.[0]?.location === 'local' ? (++pushTries, 500) : undefined));
    const a = mkPhone(io, 'sa'), b = mkPhone(io, 'sb');
    await a.ask('cf:join', { room: 'G4', identity: 'pa', publish: true, v: 2 });
    await b.ask('cf:join', { room: 'G4', identity: 'pb', publish: true, v: 2 });
    const p = await b.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.deepEqual([p.ok, p.fallback, p.mode], [false, true, 'p2p']);
    assert.equal(pushTries, 2);   // once, then once more on a fresh session (a plain 500 is not repeated on the same one)
    assert.equal(cf.calls.filter(c => c.url.endsWith('/sessions/new')).length, 4);   // two pull sessions (the joins) + the push session + the FRESH push session
    assert.deepEqual(modes('G4').map(e => e.to).sort(), ['sa', 'sb']);   // A, still on the SFU, is told to follow
    assert.equal(modes('G4')[0]!.msg.mode, 'p2p');
  } finally { done(); }
});

test('members of a build that does not know voice:mode (no `v: 2` in cf:join) are nudged with cf:rebuild when their room moves; new builds are not', async () => {
  try {
    env('cfsfu');
    const { io, emitted } = mkIo(); stubCf();
    const oldPhone = mkPhone(io, 'old'), newPhone = mkPhone(io, 'new');
    await oldPhone.ask('cf:join', { room: 'G5', identity: 'po', publish: true });
    await newPhone.ask('cf:join', { room: 'G5', identity: 'pn', publish: true, v: 2 });
    demoteRoom(io, 'G5', 'camera');
    assert.deepEqual(emitted.filter(e => e.ev === 'cf:rebuild').map(e => [e.to, e.msg.reason]), [['old', 'room-p2p']]);
    assert.equal(emitted.filter(e => e.ev === 'voice:mode').length, 2);
    // the old build then rejoins and is told the room is p2p — its own old logic takes it there
    const r = await oldPhone.ask('cf:join', { room: 'G5', identity: 'po', publish: true });
    assert.deepEqual([r.ok, r.fallback, r.error], [false, true, 'room-p2p']);
  } finally { done(); }
});

test('p2p:join: a room still on the SFU redirects a build that knows redirects (v:2); an older build is not left alone — the room moves to p2p', async () => {
  try {
    env('cfsfu');
    const { io, modes } = mkIo(); stubCf();
    const a = mkPhone(io, 'sa'), n = mkPhone(io, 'sn'), o = mkPhone(io, 'so');
    await a.ask('cf:join', { room: 'G6', identity: 'pa', publish: true, v: 2 });   // A is on the SFU
    const redir = await n.ask('p2p:join', { room: 'G6', identity: 'pn', publish: true, v: 2 });
    assert.deepEqual([redir.ok, redir.redirect, redir.mode], [false, 'cfsfu', 'cfsfu']);
    assert.equal(_p2pRooms().get('G6'), undefined);
    assert.equal(modes('G6').length, 0);
    const legacy = await o.ask('p2p:join', { room: 'G6', identity: 'po', publish: true });   // no `v`
    assert.equal(legacy.ok, true);
    assert.equal(roomMode('G6').mode, 'p2p'); assert.equal(roomMode('G6').reason, 'legacy-p2p-join');
    assert.deepEqual(modes('G6').map(e => e.to), ['sa']);   // A is told to come over
    assert.equal(_p2pRooms().get('G6')!.size, 1);
    // now that the room is p2p, the new build joins fine
    const again = await n.ask('p2p:join', { room: 'G6', identity: 'pn', publish: true, v: 2 });
    assert.equal(again.ok, true); assert.deepEqual([again.mode, again.epoch], ['p2p', 2]);
    // outside cfsfu mode p2p:join is never gated
    env(null);
    assert.equal((await mkPhone(io, 'sx').ask('p2p:join', { room: 'G7', identity: 'px', publish: true, v: 2 })).ok, true);
  } finally { done(); }
});

// ── the socket events ────────────────────────────────────────────────────────────────────────

test('voice:room_mode answers the room\'s mode and epoch, cheaply (no Cloudflare), and a bad name is refused', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo(); const cf = stubCf();
    const a = mkPhone(io, 'sa');
    assert.deepEqual(await a.ask('voice:room_mode', { room: 'M1' }), { ok: true, mode: 'cfsfu', epoch: 1 });
    demoteRoom(io, 'M1', 'x');
    assert.deepEqual(await a.ask('voice:room_mode', { room: 'M1' }), { ok: true, mode: 'p2p', epoch: 2 });
    assert.equal(cf.calls.length, 0);
    assert.equal((await a.ask('voice:room_mode', { room: 'no good' })).ok, false);
    assert.equal((await a.ask('voice:room_mode', undefined)).ok, false);
    env(null);
    assert.deepEqual(await a.ask('voice:room_mode', { room: 'M2' }), { ok: true, mode: 'p2p', epoch: 0 });
    // flooding it is limited per socket
    env('cfsfu');
    const b = mkPhone(io, 'sb');
    const answers = []; for (let i = 0; i < 40; i++) answers.push((await b.ask('voice:room_mode', { room: 'M3' })).ok);
    assert.equal(answers.filter(Boolean).length, 30);
  } finally { done(); }
});

test('voice:demote: only somebody IN the room (either registry) or who just tried to enter it; a publisher moves it, a listener only counts; camera: anybody in it', async () => {
  try {
    env('cfsfu');
    const { io, modes } = mkIo(); stubCf();
    const pub = mkPhone(io, 'pub'), lis = mkPhone(io, 'lis'), out = mkPhone(io, 'out');
    await pub.ask('cf:join', { room: 'D1', identity: 'pp', publish: true, v: 2 });
    await lis.ask('cf:join', { room: 'D1', identity: 'ls', publish: false, v: 2 });
    // a socket that never touched the room cannot move it
    assert.deepEqual(await out.ask('voice:demote', { room: 'D1', why: 'fallback' }), { ok: false, error: 'not-in-room' });
    assert.equal(roomMode('D1').mode, 'cfsfu');
    // in ANOTHER room does not count either
    await out.ask('cf:join', { room: 'D9', identity: 'po', publish: true });
    assert.equal((await out.ask('voice:demote', { room: 'D1', why: 'fallback' })).error, 'not-in-room');
    // a listener's request is only trouble: it cannot move the room alone
    const l = await lis.ask('voice:demote', { room: 'D1', why: 'fallback' });
    assert.deepEqual([l.ok, l.mode], [true, 'cfsfu']);
    assert.equal(roomMode('D1').mode, 'cfsfu');
    // a publisher's request moves it, and the answer says so
    const p = await pub.ask('voice:demote', { room: 'D1', why: 'recover-exhausted' });
    assert.deepEqual([p.ok, p.mode, p.epoch], [true, 'p2p', 2]);
    assert.equal(roomMode('D1').reason, 'client:recover-exhausted');
    assert.deepEqual(modes('D1').map(e => e.to).sort(), ['lis', 'pub']);
    // asking again is harmless
    assert.deepEqual(await pub.ask('voice:demote', { room: 'D1', why: 'x' }), { ok: true, mode: 'p2p', epoch: 2 });
    // camera: any member may ask (the camera travels on the mesh only), even a listener
    await lis.ask('cf:join', { room: 'D2', identity: 'ls', publish: false, v: 2 });
    const c = await lis.ask('voice:demote', { room: 'D2', why: 'camera' });
    assert.deepEqual([c.ok, c.mode], [true, 'p2p']); assert.equal(roomMode('D2').reason, 'camera');
    // a socket whose join FAILED (so it is in no registry) may still ask — it just tried to enter
    stubCf(() => 500);
    const failer = mkPhone(io, 'failer');
    await failer.ask('cf:join', { room: 'D3', identity: 'pf', publish: false });   // listener: join fails, room not moved
    const f = await failer.ask('voice:demote', { room: 'D3', why: 'join-api' });
    assert.deepEqual([f.ok, f.mode], [true, 'cfsfu']);   // heard, counted, not moved on its own
    // why is cleaned to kinds
    stubCf();   // Cloudflare is healthy again
    await pub.ask('cf:join', { room: 'D4', identity: 'pp', publish: true });
    await pub.ask('voice:demote', { room: 'D4', why: '<script>alert(1)</script> and a very long text that is cut' });
    assert.match(roomMode('D4').reason, /^client:[a-z0-9-]{1,24}$/);
    // outside cfsfu mode there is nothing to move
    env(null); assert.deepEqual(await pub.ask('voice:demote', { room: 'D4', why: 'x' }), { ok: true, mode: 'p2p', epoch: 0 });
  } finally { done(); }
});

test('voice:demote is rate limited per socket; cf:trouble feeds the accounting and answers the mode; outside a room it is refused', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo(); stubCf();
    const a = mkPhone(io, 'sa'), b = mkPhone(io, 'sb'), spec = mkPhone(io, 'spec');
    assert.equal((await a.ask('cf:trouble', { kind: 'stall' })).error, 'not in a room');
    await a.ask('cf:join', { room: 'T1', identity: 'pa', publish: true, v: 2 });
    await b.ask('cf:join', { room: 'T1', identity: 'pb', publish: true, v: 2 });
    await spec.ask('cf:join', { room: 'T1', identity: 'eye', publish: false, v: 2 });
    assert.deepEqual(await a.ask('cf:trouble', { kind: 'stall' }), { ok: true, mode: 'cfsfu', epoch: 1 });
    // a second distinct member (b) in the same minute moves the room (b)
    const r = await b.ask('cf:trouble', { kind: 'pull-pcfailed' });
    assert.deepEqual([r.ok, r.mode, r.epoch], [true, 'p2p', 2]);
    // a listener on its own cannot, however many times it reports
    const lone = mkPhone(io, 'lone');
    await lone.ask('cf:join', { room: 'T1b', identity: 'eye2', publish: false, v: 2 });
    for (const k of ['stall', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6']) await lone.ask('cf:trouble', { kind: k });
    assert.equal(roomMode('T1b').mode, 'cfsfu');
    void spec;
    // fatal from a publisher: at once
    await a.ask('cf:join', { room: 'T2', identity: 'pa', publish: true, v: 2 });
    assert.equal((await a.ask('cf:trouble', { kind: 'recover-exhausted' })).mode, 'p2p');
    // the rate limit: more than 12 demote requests in 10 s are refused
    await a.ask('cf:join', { room: 'T3', identity: 'pa', publish: true, v: 2 });
    const res = []; for (let i = 0; i < 16; i++) res.push((await a.ask('voice:demote', { room: 'T3', why: 'x' })).error);
    assert.equal(res.filter(e => e === 'rate').length, 4);
  } finally { done(); }
});

test('owner:voice_overview: owner only; lists the rooms people are in with transport, epoch, reason, members, publishers, trouble, demotions, breaker and API rate', async () => {
  try {
    env('cfsfu');
    const { io } = mkIo(); stubCf();
    const owner = mkPhone(io, 'own', 'owner1', { owner: true }), plain = mkPhone(io, 'plain', 'p1');
    assert.deepEqual(await plain.ask('owner:voice_overview'), { ok: false, error: 'მხოლოდ ოუნერს შეუძლია.' });
    const a = mkPhone(io, 'sa'), b = mkPhone(io, 'sb'), s = mkPhone(io, 'ss');
    await a.ask('cf:join', { room: 'O1', identity: 'pa', publish: true, v: 2 });
    await b.ask('cf:join', { room: 'O1', identity: 'pb', publish: true, v: 2 });
    await s.ask('cf:join', { room: 'O1', identity: 'eye', publish: false, v: 2 });
    await a.ask('cf:trouble', { kind: 'stall' });
    await mkPhone(io, 'x1').ask('p2p:join', { room: 'O2', identity: 'x1', publish: true, v: 2 }).catch(() => {});   // redirected (O2 is a new cfsfu room): not in
    demoteRoom(io, 'O2', 'camera');
    await mkPhone(io, 'x2').ask('p2p:join', { room: 'O2', identity: 'x2', publish: true, v: 2 });
    _resetCfApiHealth(); recordCfAttempt(200, 'session'); recordCfAttempt(503, 'push');
    const r = await owner.ask('owner:voice_overview');   // (cb) form
    assert.equal(r.ok, true);
    const d = r.data;
    assert.equal(d.globalMode, 'cfsfu');
    const o1 = d.rooms.find((x: any) => x.room === 'O1'), o2 = d.rooms.find((x: any) => x.room === 'O2');
    assert.deepEqual([o1.transport, o1.epoch, o1.reason, o1.cf, o1.p2p, o1.publishers, o1.listeners], ['cfsfu', 1, 'default', 3, 0, 2, 1]);
    assert.deepEqual(o1.trouble.map((t: any) => [t.kind, t.publisher]), [['stall', true]]);
    assert.deepEqual([o2.transport, o2.epoch, o2.reason, o2.cf, o2.p2p], ['p2p', 2, 'camera', 0, 1]);
    assert.equal(d.rooms[0].room, 'O2');   // phone-to-phone rooms first: they are the ones to look at
    assert.equal(d.demotionsToday, 1); assert.equal(d.demotions24h, 1);
    assert.deepEqual(d.recentDemotions.map((x: any) => [x.room, x.reason]), [['O2', 'camera']]);
    assert.deepEqual([d.cfApi.samples, d.cfApi.ok, d.cfApi.failed, d.cfApi.successRatePct], [2, 1, 1, 50]);
    assert.equal(d.breaker.open, false);
    assert.ok(!JSON.stringify(d).includes('SECRET'));
    // the (data, cb) form works too, and the owner's sockets are not rooms
    const viaData = await new Promise<any>(res => owner.fire.call(null, 'owner:voice_overview', res as any));
    assert.equal(viaData.ok, true);
    // an empty / non-cfsfu server still answers
    env(null); _cfRooms().clear(); _p2pRooms().clear();
    const e = await owner.ask('owner:voice_overview');
    assert.deepEqual([e.ok, e.data.globalMode, e.data.rooms.length], [true, 'p2p', 0]);
  } finally { done(); }
});

test('makeLimiter and noteJoinAttempt behave: a window of calls, and an attempt only counts for its room and for a minute', () => {
  const ok = makeLimiter(3, 1000);
  assert.deepEqual([0, 1, 2, 3, 4].map(i => ok(i)), [true, true, true, false, false]);
  assert.equal(ok(1001), true);   // the window moved on
  try {
    env('cfsfu');
    const { io } = mkIo();
    noteJoinAttempt('x', 'R', true, undefined, 1000);
    // (checked through voice:demote in the test above; here only that a stale attempt expires through the sweep)
    sweepVoiceRooms(1000 + VOICE_ROOM_LIMITS.attemptTtlMs + 1);
    void io;
  } finally { done(); }
});
