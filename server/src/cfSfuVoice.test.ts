import test from 'node:test';
import assert from 'node:assert/strict';
import { registerCfSfuVoice, refreshCfHidden, _cfRooms } from './cfSfuVoice.js';
import { voiceMode } from './routes/livekitRoutes.js';
import { _setCfFetch } from './services/cfSfuService.js';
import { setWatchHidden } from './lib/stealth.js';

type Handler = (data: any, cb?: (r: any) => void) => void;
const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\n';
interface Call { method: string; url: string; auth: string | null; body: any }

function setup(env: Record<string, string | undefined> = { VOICE_MODE: 'cfsfu', CF_SFU_APP_ID: 'app1', CF_SFU_APP_SECRET: 'SECRET-xyz' }) {
  for (const k of ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET']) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  const calls: Call[] = [];
  let n = 0, fail = false;
  _setCfFetch((async (url: any, init: any) => {
    calls.push({ method: init.method, url: String(url), auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : undefined });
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
    return { ask, fire: (ev: string) => h.get(ev)!({}) };
  };
  return { calls, emitted, mk, fail: (v: boolean) => { fail = v; } };
}
const clear = () => { _cfRooms().clear(); _setCfFetch(null); for (const k of ['VOICE_MODE', 'CF_SFU_APP_ID', 'CF_SFU_APP_SECRET']) delete process.env[k]; };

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

test('a Cloudflare failure gives fallback (join and push)', async () => {
  const t = setup();
  try {
    const a = t.mk('sa', 'pa');
    t.fail(true);
    const r = await a.ask('cf:join', { room: 'r3', identity: 'pa', publish: true });
    assert.equal(r.ok, false); assert.equal(r.fallback, true);
    t.fail(false);
    assert.equal((await a.ask('cf:join', { room: 'r3', identity: 'pa', publish: true })).ok, true);
    t.fail(true);
    const p = await a.ask('cf:push', { sdp: SDP, mid: '0' });
    assert.equal(p.ok, false); assert.equal(p.fallback, true);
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
