import test from 'node:test';
import assert from 'node:assert/strict';
import { registerCfSfuVoice, refreshCfHidden, _cfRooms } from './cfSfuVoice.js';
import { voiceMode } from './routes/livekitRoutes.js';
import { _setCfFetch, _cfTune, _cfTuneReset } from './services/cfSfuService.js';
import { _resetCfApiHealth } from './services/cfApiHealth.js';
import { _resetVoiceRoomMode, roomMode } from './voiceRoomMode.js';
import { setWatchHidden } from './lib/stealth.js';

type Handler = (data: any, cb?: (r: any) => void) => void;
const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\n';
interface Call { method: string; url: string; auth: string | null; body: any }

function setup(env: Record<string, string | undefined> = { VOICE_MODE: 'cfsfu', CF_SFU_APP_ID: 'app1', CF_SFU_APP_SECRET: 'SECRET-xyz' }) {
  for (const k of ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET']) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  _cfTune({ backoffMs: 1, retryAfterCapMs: 5 });   // Cloudflare retries (services/cfSfuService.ts) without real waiting
  const calls: Call[] = [];
  let n = 0, fail = false;
  let hook: ((url: string, body: any) => Response | undefined) | null = null;
  _setCfFetch((async (url: any, init: any) => {
    calls.push({ method: init.method, url: String(url), auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : undefined });
    const hooked = hook?.(String(url), init.body ? JSON.parse(init.body) : undefined);
    if (hooked) return hooked;
    if (fail) return new Response(JSON.stringify({ errorCode: 'X', errorDescription: 'nope' }), { status: 500 });
    const u = String(url);
    let out: any = {};
    if (u.endsWith('/sessions/new')) out = { sessionId: `S${++n}` };
    else if (u.endsWith('/tracks/new')) {
      const b = init.body ? JSON.parse(init.body) : {};
      out = b.tracks[0].location === 'local'
        ? { sessionDescription: { type: 'answer', sdp: SDP + 'ans' }, tracks: [{ mid: b.tracks[0].mid, trackName: b.tracks[0].trackName }] }
        : { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: SDP + 'off' }, tracks: b.tracks.map((t: any, i: number) => ({ mid: String(i + 1), trackName: t.trackName, sessionId: t.sessionId })) };
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as any);
  const emitted: Array<{ to: string; ev: string; msg: any }> = [];
  const io: any = { to: (to: string) => ({ emit: (ev: string, msg: any) => emitted.push({ to, ev, msg }) }) };
  const mk = (id: string, pid: string) => {
    const h = new Map<string, Handler>();
    const socket: any = { id, data: { profileId: pid }, on: (ev: string, f: Handler) => h.set(ev, f) };
    registerCfSfuVoice(io, socket, { privateRoomFor: () => null });
    const ask = (ev: string, data: any) => new Promise<any>(res => h.get(ev)!(data, res));
    return { ask, fire: (ev: string, data: any = {}) => h.get(ev)!(data) };
  };
  return { calls, emitted, mk, fail: (v: boolean) => { fail = v; }, hook: (f: typeof hook) => { hook = f; } };
}
const clear = () => { _cfRooms().clear(); _setCfFetch(null); _cfTuneReset(); _resetCfApiHealth(); _resetVoiceRoomMode(); for (const k of ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET']) delete process.env[k]; };

test('mode is cfsfu only with VOICE_MODE=cfsfu and both settings; otherwise p2p', () => {
  const sv = { ...process.env };
  try {
    delete process.env.CF_SFU_APP_ID; delete process.env.CF_SFU_APP_SECRET; process.env.VOICE_MODE = 'cfsfu';
    assert.equal(voiceMode(), 'p2p');
    process.env.CF_SFU_APP_ID = 'a'; assert.equal(voiceMode(), 'p2p');
    process.env.CF_SFU_APP_SECRET = 's'; assert.equal(voiceMode(), 'cfsfu');
    delete process.env.VOICE_MODE; assert.equal(voiceMode(), 'p2p');
  } finally { clear(); Object.assign(process.env, sv); }
});

test('without the settings every event says fallback and Cloudflare is never called', async () => {
  const t = setup({});
  try {
    const a = t.mk('a', 'pa');
    const r = await a.ask('cf:join', { room: 'r1', identity: 'pa', publish: true });
    assert.equal(r.ok, false); assert.equal(r.fallback, true);
    assert.equal(t.calls.length, 0);
  } finally { clear(); }
});

test('join, push, pull, renegotiate, leave: the secret goes only to Cloudflare and tracks are closed on leave', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    const ja = await a.ask('cf:join', { room: 'r1', identity: 'pa', publish: true });
    assert.equal(ja.ok, true); assert.deepEqual(ja.published, []);
    assert.match(t.calls[0]!.url, /\/apps\/app1\/sessions\/new$/);
    assert.equal(t.calls[0]!.auth, 'Bearer SECRET-xyz');
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(pa.ok, true); assert.equal(pa.trackName, 'mic'); assert.match(pa.sdp, /ans$/);
    assert.ok(!JSON.stringify(pa).includes('SECRET'));
    const push = t.calls.find(c => c.url.endsWith('/tracks/new') && c.body.tracks[0].location === 'local')!;
    assert.equal(push.body.sessionDescription.type, 'offer'); assert.equal(push.body.tracks[0].mid, '0');
    a.fire('cf:pushed');
    // a second phone arrives: told who publishes, and a bogus track is not forwarded
    const jb = await b.ask('cf:join', { room: 'r1', identity: 'pb', publish: true });
    assert.equal(jb.published.length, 1); assert.equal(jb.published[0].sessionId, pa.sessionId);
    t.calls.length = 0;
    const bad = await b.ask('cf:pull', { tracks: [{ sessionId: 'EVIL', trackName: 'mic' }] });
    assert.equal(bad.ok, true); assert.equal(bad.sdp, null); assert.equal(t.calls.length, 0);
    const pull = await b.ask('cf:pull', { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] });
    assert.equal(pull.ok, true); assert.match(pull.sdp, /off$/); assert.equal(pull.requiresImmediateRenegotiation, true);
    assert.equal(t.calls[0]!.body.tracks[0].location, 'remote'); assert.equal(t.calls[0]!.body.tracks[0].sessionId, pa.sessionId);
    assert.equal((await b.ask('cf:renegotiate', { sdp: SDP + 'x' })).ok, true);
    const reneg = t.calls.at(-1)!; assert.equal(reneg.method, 'PUT'); assert.match(reneg.url, /\/renegotiate$/);
    t.calls.length = 0; t.emitted.length = 0;
    // a leaves: b is told, and a's published track is closed at Cloudflare
    a.fire('cf:leave');
    assert.ok(t.emitted.some(e => e.to === 'sb' && e.ev === 'cf:left' && e.msg.identity === 'pa'));
    await new Promise(r => setImmediate(r));
    const close = t.calls.find(c => c.url.endsWith('/tracks/close'))!;
    assert.deepEqual(close.body, { tracks: [{ mid: '0' }], force: true });
    b.fire('disconnect');
    assert.equal(_cfRooms().size, 0);
  } finally { clear(); }
});

test('a listen-only member cannot push; a hidden watcher is not announced and not listed', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), w = t.mk('sw', 'pw');
    await a.ask('cf:join', { room: 'r2', identity: 'pa', publish: true });
    setWatchHidden('pw', true);
    const jw = await w.ask('cf:join', { room: 'r2', identity: 'pw', publish: false });
    assert.equal(jw.hidden, true);
    assert.equal(t.emitted.filter(e => e.ev === 'cf:peer' && e.msg.identity === 'pw').length, 0);
    const push = await w.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(push.ok, false); assert.equal(push.error, 'listen only');
    const c = t.mk('sc', 'pc');
    const jc = await c.ask('cf:join', { room: 'r2', identity: 'pc', publish: true });
    assert.deepEqual(jc.peers.map((p: any) => p.identity), ['pa']);
    // stealth switched off later: now announced
    setWatchHidden('pw', false); t.emitted.length = 0;
    refreshCfHidden({ to: (to: string) => ({ emit: (ev: string, msg: any) => t.emitted.push({ to, ev, msg }) }) } as any, 'pw');
    assert.ok(t.emitted.some(e => e.to === 'sa' && e.ev === 'cf:peer' && e.msg.joined === true && e.msg.identity === 'pw'));
  } finally { setWatchHidden('pw', false); clear(); }
});

test('a Cloudflare failure gives fallback (join and push); a publisher\'s failure moves the WHOLE room to p2p, and the answer says so', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa');
    t.fail(true);
    const r = await a.ask('cf:join', { room: 'r3', identity: 'pa', publish: true });
    assert.equal(r.ok, false); assert.equal(r.fallback, true);
    assert.equal(r.error, 'room-p2p'); assert.equal(r.mode, 'p2p'); assert.ok(r.epoch >= 2);   // the retries ran (3 tries), then the room was moved
    assert.equal(t.calls.filter(c => c.url.endsWith('/sessions/new')).length, 3);
    t.fail(false);
    // sticky: even with Cloudflare healthy again, the room stays phone-to-phone until it is empty for a minute
    const again = await a.ask('cf:join', { room: 'r3', identity: 'pa', publish: true });
    assert.equal(again.ok, false); assert.equal(again.error, 'room-p2p');
    // a push failure of a member that joined fine: same, and no secret in the answer
    const b = t.mk('sb', 'pb');
    assert.equal((await b.ask('cf:join', { room: 'r3b', identity: 'pb', publish: true })).ok, true);
    t.fail(true);
    const p = await b.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(p.ok, false); assert.equal(p.fallback, true); assert.equal(p.mode, 'p2p');
    assert.equal(roomMode('r3b').mode, 'p2p');
    assert.ok(!JSON.stringify(p).includes('SECRET'));
  } finally { clear(); }
});

test('two phones, one identity: publishing after join is announced on cf:pushed (by sid), and both hear each other', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pa');   // same identity on both phones
    await a.ask('cf:join', { room: 'r4', identity: 'same', publish: true });
    const jb = await b.ask('cf:join', { room: 'r4', identity: 'same', publish: true });
    assert.deepEqual(jb.published, []);
    // b publishes AFTER joining: nobody is told until its media path is up
    const pb = await b.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(pb.ok, true);
    assert.equal(t.emitted.filter(e => e.ev === 'cf:published').length, 0);
    b.fire('cf:pushed'); b.fire('cf:pushed');   // idempotent
    const ev = t.emitted.filter(e => e.ev === 'cf:published');
    assert.equal(ev.length, 1); assert.equal(ev[0]!.to, 'sa'); assert.equal(ev[0]!.msg.sid, 'sb'); assert.equal(ev[0]!.msg.sessionId, pb.sessionId);
    // then a publishes; b is told; a late joiner sees both with their sids
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    assert.ok(t.emitted.some(e => e.to === 'sb' && e.ev === 'cf:published' && e.msg.sid === 'sa'));
    const c = t.mk('sc', 'pc');
    const jc = await c.ask('cf:join', { room: 'r4', identity: 'pc', publish: false });
    assert.deepEqual(jc.published.map((x: any) => x.sid).sort(), ['sa', 'sb']);
    // a pulls b's track and c pulls both: one call, tracks matched to sessions (not all to the first "mic")
    const pullA = await a.ask('cf:pull', { tracks: [{ sessionId: pb.sessionId, trackName: 'mic' }] });
    assert.equal(pullA.tracks[0].sessionId, pb.sessionId); assert.ok(pullA.sdp);
    const pullC = await c.ask('cf:pull', { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }, { sessionId: pb.sessionId, trackName: 'mic' }] });
    assert.deepEqual(pullC.tracks.map((x: any) => x.sessionId), [pa.sessionId, pb.sessionId]);
    assert.notEqual(pullC.tracks[0].mid, pullC.tracks[1].mid);
  } finally { clear(); }
});

test('the same track pulled twice at once is asked of Cloudflare once; pulls and renegotiate stay in order', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r5', identity: 'pa', publish: true });
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r5', identity: 'pb', publish: true });
    t.calls.length = 0;
    const want = { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] };
    const [x, y] = await Promise.all([b.ask('cf:pull', want), b.ask('cf:pull', want)]);
    assert.equal(t.calls.filter(c => c.url.endsWith('/tracks/new')).length, 1);
    assert.ok(x.sdp); assert.equal(y.sdp, null);
    // unpull then pull again works (the retry path)
    await b.ask('cf:unpull', want);
    const z = await b.ask('cf:pull', want);
    assert.ok(z.sdp);
    assert.ok(t.calls.some(c => c.url.endsWith('/tracks/close')));
  } finally { clear(); }
});

test('a publisher who leaves before cf:pushed never announces (timer cleared)', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r6', identity: 'pa', publish: true });
    await b.ask('cf:join', { room: 'r6', identity: 'pb', publish: true });
    await a.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(t.emitted.filter(e => e.ev === 'cf:published').length, 0);
    a.fire('disconnect');   // the timer is cleared on leave, so nothing fires late
    assert.equal(t.emitted.filter(e => e.ev === 'cf:published').length, 0);
  } finally { clear(); }
});

const has = (t: ReturnType<typeof setup>, ev: string, to: string) => t.emitted.some(e => e.ev === ev && e.to === to);
const closes = (t: ReturnType<typeof setup>) => t.calls.filter(c => c.url.endsWith('/tracks/close'));

test('a duplicate cf:join from the same socket replaces the old membership: one member, old tracks closed, others told', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r7', identity: 'pa', publish: true });
    const p1 = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r7', identity: 'pb', publish: true });
    t.emitted.length = 0; t.calls.length = 0;
    const j2 = await a.ask('cf:join', { room: 'r7', identity: 'pa', publish: true });   // e.g. the phone's recovery
    assert.equal(j2.ok, true);
    assert.equal(_cfRooms().get('r7')!.size, 2);
    // the old push is closed at Cloudflare and b heard the old membership go, then the new one arrive
    assert.equal(closes(t).filter(c => c.url.includes(`/sessions/${p1.sessionId}/`)).length, 1);
    assert.ok(t.emitted.some(e => e.to === 'sb' && e.ev === 'cf:left' && e.msg.sid === 'sa'));
    assert.ok(t.emitted.some(e => e.to === 'sb' && e.ev === 'cf:peer' && e.msg.sid === 'sa' && e.msg.joined === true));
    // the new membership can publish again (the old "already publishing" claim is gone)
    const p2 = await a.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(p2.ok, true); assert.notEqual(p2.sessionId, p1.sessionId);
  } finally { clear(); }
});

test('after a network change the new socket (same page id) replaces the ghost of the old one; another phone with the same identity stays', async () => {
  const t = setup();
  try {
    const ghost = t.mk('old', 'pa'), other = t.mk('other', 'pa'), watcher = t.mk('w', 'pw');
    await ghost.ask('cf:join', { room: 'r8', identity: 'pa', publish: true, cid: 'page-1' });
    const gp = await ghost.ask('cf:push', { sdp: SDP, mid: '0' }); ghost.fire('cf:pushed');
    await other.ask('cf:join', { room: 'r8', identity: 'pa', publish: true, cid: 'page-2' });   // a second phone, same identity
    await watcher.ask('cf:join', { room: 'r8', identity: 'pw', publish: false });
    t.emitted.length = 0; t.calls.length = 0;
    const fresh = t.mk('new', 'pa');   // the same page, a new socket id
    const j = await fresh.ask('cf:join', { room: 'r8', identity: 'pa', publish: true, cid: 'page-1' });
    assert.equal(j.ok, true);
    const ids = [..._cfRooms().get('r8')!.keys()].sort();
    assert.deepEqual(ids, ['new', 'other', 'w']);   // the ghost is gone, the other phone is not
    assert.ok(!j.peers.some((p: any) => p.sid === 'old'));
    assert.ok(!j.published.some((p: any) => p.sid === 'old'));
    await new Promise(r => setTimeout(r, 20));
    assert.ok(has(t, 'cf:left', 'w') && t.emitted.some(e => e.to === 'w' && e.ev === 'cf:left' && e.msg.sid === 'old'));
    assert.equal(closes(t).filter(c => c.url.includes(`/sessions/${gp.sessionId}/`)).length, 1);
    ghost.fire('disconnect');   // the ghost's own timeout later: nothing more happens
    assert.equal(_cfRooms().get('r8')!.size, 3);
    // a cid that is not a safe string is ignored (nothing is evicted)
    const odd = t.mk('odd', 'pa');
    await odd.ask('cf:join', { room: 'r8', identity: 'pa', publish: true, cid: 'bad id with spaces' });
    assert.equal(_cfRooms().get('r8')!.size, 4);
  } finally { clear(); }
});

test('a socket disconnect removes the member, closes push and pull tracks at Cloudflare, tells the room, and empties the room', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r9', identity: 'pa', publish: true });
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r9', identity: 'pb', publish: true });
    await b.ask('cf:pull', { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] });
    t.emitted.length = 0; t.calls.length = 0;
    b.fire('disconnect');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(_cfRooms().get('r9')!.size, 1);
    assert.equal(closes(t).length, 1);   // b's pulled track (b published nothing)
    assert.ok(t.emitted.some(e => e.to === 'sa' && e.ev === 'cf:peer' && e.msg.joined === false && e.msg.sid === 'sb'));
    a.fire('disconnect');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(_cfRooms().has('r9'), false);
    assert.equal(closes(t).length, 2);   // a's push
    b.fire('disconnect');   // twice is harmless
  } finally { clear(); }
});

test('cf:resetpull gives the member a new Cloudflare pull session; the same track can be pulled again on it', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r10', identity: 'pa', publish: true });
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r10', identity: 'pb', publish: true });
    const want = { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] };
    assert.ok((await b.ask('cf:pull', want)).sdp);
    assert.equal((await b.ask('cf:pull', want)).sdp, null);   // already pulled on this session
    const oldSession = _cfRooms().get('r10')!.get('sb')!.pullSession;
    t.calls.length = 0;
    const r = await b.ask('cf:resetpull', { why: 'stalled!!<x>' });
    assert.equal(r.ok, true);
    const me = _cfRooms().get('r10')!.get('sb')!;
    assert.notEqual(me.pullSession, oldSession); assert.equal(me.pulled.size, 0);
    assert.ok(t.calls.some(c => c.url.endsWith('/sessions/new')));
    await new Promise(r => setTimeout(r, 20));
    assert.ok(t.calls.some(c => c.url.includes(`/sessions/${oldSession}/tracks/close`)));   // best effort on the old one
    assert.ok((await b.ask('cf:pull', want)).sdp);
    assert.ok(t.calls.some(c => c.url.includes(`/sessions/${me.pullSession}/tracks/new`)));
    // not in a room / not publishing a room: a clean error
    assert.equal((await t.mk('x', 'px').ask('cf:resetpull', {})).ok, false);
  } finally { clear(); }
});

test('Cloudflare says the pull session is gone: the phone is told to reset (reset:true); other errors are not', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r11', identity: 'pa', publish: true });
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r11', identity: 'pb', publish: true });
    const want = { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] };
    t.hook(u => (u.endsWith('/tracks/new') ? new Response(JSON.stringify({ errorCode: 'SESSION_ERROR', errorDescription: 'Session not found' }), { status: 404 }) : undefined));
    const r = await b.ask('cf:pull', want);
    assert.equal(r.ok, false); assert.equal(r.reset, true);
    t.hook(u => (u.endsWith('/tracks/new') ? new Response(JSON.stringify({ errorCode: 'X', errorDescription: 'boom' }), { status: 500 }) : undefined));
    const r2 = await b.ask('cf:pull', want);
    assert.equal(r2.ok, false); assert.equal(r2.reset, undefined);
  } finally { clear(); }
});

test('a listener who cannot pull a long-published track makes the publisher rebuild (once per window); a fresh publisher is left alone', async () => {
  const t = setup();
  const realNow = Date.now;
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r12', identity: 'pa', publish: true });
    const pa = await a.ask('cf:push', { sdp: SDP, mid: '0' }); a.fire('cf:pushed');
    await b.ask('cf:join', { room: 'r12', identity: 'pb', publish: true });
    const want = { tracks: [{ sessionId: pa.sessionId, trackName: 'mic' }] };
    t.hook(u => (u.endsWith('/tracks/new') ? new Response(JSON.stringify({ requiresImmediateRenegotiation: false, tracks: [{ trackName: 'mic', sessionId: pa.sessionId, errorCode: 'track_not_found' }] }), { status: 200 }) : undefined));
    await b.ask('cf:pull', want);   // just announced: could be a race, no poke
    assert.equal(t.emitted.filter(e => e.ev === 'cf:rebuild').length, 0);
    const t0 = realNow();
    Date.now = () => t0 + 30_000;
    await b.ask('cf:pull', want);
    const pokes = t.emitted.filter(e => e.ev === 'cf:rebuild');
    assert.equal(pokes.length, 1); assert.equal(pokes[0]!.to, 'sa');
    await b.ask('cf:pull', want);   // within the window: not again
    assert.equal(t.emitted.filter(e => e.ev === 'cf:rebuild').length, 1);
    Date.now = () => t0 + 60_000;
    await b.ask('cf:pull', want);
    assert.equal(t.emitted.filter(e => e.ev === 'cf:rebuild').length, 2);
  } finally { Date.now = realNow; clear(); }
});

test('cf:mic is remembered and relayed to the others; a late joiner sees it in peers; an unknown member has no mic field', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa'), b = t.mk('sb', 'pb');
    await a.ask('cf:join', { room: 'r13', identity: 'pa', publish: true });
    await b.ask('cf:join', { room: 'r13', identity: 'pb', publish: true });
    t.emitted.length = 0;
    a.fire('cf:mic');   // no payload: counts as off
    a.fire('cf:mic', { on: true });
    const ev = t.emitted.filter(e => e.ev === 'cf:mic');
    assert.equal(ev.length, 2);
    assert.ok(ev.every(e => e.to === 'sb' && e.msg.sid === 'sa'));
    assert.deepEqual(ev.map(e => e.msg.on), [false, true]);
    const c = t.mk('sc', 'pc');
    const jc = await c.ask('cf:join', { room: 'r13', identity: 'pc', publish: false });
    assert.equal(jc.peers.find((p: any) => p.sid === 'sa').mic, true);
    assert.equal(jc.peers.find((p: any) => p.sid === 'sb').mic, undefined);
  } finally { clear(); }
});
