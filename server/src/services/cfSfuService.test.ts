/** npx tsx --test src/services/cfSfuService.test.ts — the Cloudflare HTTP client: retries, timeouts, the queue, the breaker feed, the base-URL guard. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cfCreateSession, cfPushTrack, cfPullTracks, cfRenegotiate, cfCloseTracks, cfBaseUrl, parseRetryAfter, cfQueueStats, cfIsAmbiguous,
  CfSfuError, _setCfFetch, _cfTune, _cfTuneReset, _cfResetQueuePeak,
} from './cfSfuService.js';
import { cfApiStats, _resetCfApiHealth } from './cfApiHealth.js';

const KEYS = ['CF_SFU_APP_ID', 'CF_SFU_APP_SECRET', 'CF_SFU_BASE', 'CF_SFU_CONCURRENCY'];
const saved: Record<string, string | undefined> = {}; for (const k of KEYS) saved[k] = process.env[k];
const SECRET = 'SECRET-never-logged-1234';
const SDP = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\ns=-\r\n';
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

function setup(over: Partial<Parameters<typeof _cfTune>[0]> = {}) {
  process.env.CF_SFU_APP_ID = 'app1'; process.env.CF_SFU_APP_SECRET = SECRET; delete process.env.CF_SFU_BASE; delete process.env.CF_SFU_CONCURRENCY;
  _resetCfApiHealth();
  _cfTune({ backoffMs: 2, retryAfterCapMs: 60, timeoutMs: 200, ...over });
}
function teardown() {
  _setCfFetch(null); _cfTuneReset(); _resetCfApiHealth();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
}
/** A fetch that answers from a script, one answer per call (the last one repeats). Each step is a Response, an Error to throw, or a function. */
function scripted(steps: Array<Response | Error | ((url: string, init: any) => Response | Promise<Response>)>) {
  const calls: Array<{ url: string; method: string; at: number; auth: string | null; body: any }> = [];
  _setCfFetch((async (url: any, init: any) => {
    const i = Math.min(calls.length, steps.length - 1);
    calls.push({ url: String(url), method: init.method, at: Date.now(), auth: init.headers?.Authorization ?? null, body: init.body ? JSON.parse(init.body) : undefined });
    const s = steps[i]!;
    if (s instanceof Error) throw s;
    return typeof s === 'function' ? s(String(url), init) : s.clone();
  }) as any);
  return calls;
}
const netErr = () => Object.assign(new TypeError('fetch failed'), { name: 'TypeError' });
/** Never answers until it is aborted (a Cloudflare that hangs). */
const hang = (_url: string, init: any) => new Promise<Response>((_, rej) => { init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); });
const quiet = async <T>(fn: () => Promise<T>): Promise<{ out: T; logs: string[] }> => {
  const warn = console.warn; const logs: string[] = [];
  console.warn = (...a: unknown[]) => { logs.push(a.join(' ')); };
  try { return { out: await fn(), logs }; } finally { console.warn = warn; }
};

test('sessions/new: 429 then 200 → one retry and a session; the secret goes only in the Authorization header', async () => {
  setup();
  try {
    const calls = scripted([json(429, { errorCode: 'rate', errorDescription: 'slow down' }), json(200, { sessionId: 'S1' })]);
    const { out, logs } = await quiet(() => cfCreateSession());
    assert.equal(out, 'S1'); assert.equal(calls.length, 2);
    assert.ok(calls.every(c => c.auth === `Bearer ${SECRET}` && c.url.endsWith('/apps/app1/sessions/new')));
    assert.ok(logs.some(l => l.includes('HTTP 429')));
    assert.ok(!logs.join('\n').includes(SECRET));
    assert.deepEqual(cfApiStats().last50, { samples: 2, ok: 1, failed: 1, successRatePct: 50 });
  } finally { teardown(); }
});

test('sessions/new: 500 three times → gives up after exactly 3 tries with the status; the breaker saw 3 failures; no secret in the error', async () => {
  setup();
  try {
    const calls = scripted([json(500, { errorCode: 'X', errorDescription: 'boom' })]);
    const { out: e } = await quiet(() => cfCreateSession().then(() => null, (x: unknown) => x as CfSfuError));
    assert.ok(e instanceof CfSfuError); assert.equal(e.status, 500); assert.equal(calls.length, 3);
    assert.ok(!String(e.message).includes(SECRET) && !JSON.stringify(e).includes(SECRET));
    assert.equal(cfApiStats().last50.failed, 3);
  } finally { teardown(); }
});

test('sessions/new: a network error and a timeout are retried (3 tries); success on the 3rd is returned', async () => {
  setup({ timeoutMs: 40 });
  try {
    const calls = scripted([netErr(), hang, json(200, { sessionId: 'S9' })]);
    const { out } = await quiet(() => cfCreateSession());
    assert.equal(out, 'S9'); assert.equal(calls.length, 3);
    const stats = cfApiStats().last50; assert.deepEqual([stats.ok, stats.failed], [1, 2]);
  } finally { teardown(); }
});

test('Retry-After is honoured (capped); the wait is at least the cap here, and well below a runaway', async () => {
  setup({ backoffMs: 1, retryAfterCapMs: 120 });
  try {
    const calls = scripted([json(429, {}, { 'Retry-After': '30' }), json(200, { sessionId: 'S1' })]);
    await quiet(() => cfCreateSession());
    const gap = calls[1]!.at - calls[0]!.at;
    assert.ok(gap >= 100 && gap < 1500, `waited ${gap} ms`);
    assert.equal(parseRetryAfter('2'), 2000); assert.equal(parseRetryAfter('0.5'), 500);
    assert.equal(parseRetryAfter(new Date(10_000 + 3000).toUTCString(), 10_000), 3000);
    assert.equal(parseRetryAfter('soon'), undefined); assert.equal(parseRetryAfter(null), undefined);
    assert.equal(parseRetryAfter(new Date(1000).toUTCString(), 90_000), 0);
  } finally { teardown(); }
});

test('tracks/new: a plain 500 and a timeout are NEVER repeated (it may have been carried out); a per-track error in a 200 is not an HTTP failure', async () => {
  setup({ timeoutMs: 40 });
  try {
    let calls = scripted([json(500, { errorCode: 'X' })]);
    const a = await quiet(() => cfPushTrack('S1', SDP, '0', 'mic').then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(a.out!.status, 500); assert.equal(calls.length, 1); assert.equal(cfIsAmbiguous(a.out), true);
    calls = scripted([hang]);
    const b = await quiet(() => cfPullTracks('S2', [{ sessionId: 'P', trackName: 'mic' }]).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(b.out!.status, 0); assert.equal(b.out!.timedOut, true); assert.equal(calls.length, 1); assert.equal(cfIsAmbiguous(b.out), true);
    // a 404 (session gone) and a per-track refusal are answers: no retry
    calls = scripted([json(404, { errorCode: 'SESSION_ERROR', errorDescription: 'Session not found' })]);
    const c = await quiet(() => cfPullTracks('S3', [{ sessionId: 'P', trackName: 'mic' }]).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(c.out!.status, 404); assert.equal(calls.length, 1); assert.equal(cfIsAmbiguous(c.out), false);
    calls = scripted([json(200, { tracks: [{ errorCode: 'track_exists', errorDescription: 'Track already exists' }] })]);
    const d = await quiet(() => cfPushTrack('S4', SDP, '0', 'mic').then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(calls.length, 1); assert.equal(d.out!.code, 'track_exists');   // reported as it is; the caller starts over on a fresh session
    assert.equal(cfApiStats().last50.failed, 2);   // only the 500 and the timeout count against the API
  } finally { teardown(); }
});

test('tracks/new: 429/502/503/504 and a network error before any answer ARE retried, up to 2 times; the 3rd failure is final', async () => {
  setup();
  try {
    for (const st of [429, 502, 503, 504]) {
      const calls = scripted([json(st, {}, { 'Retry-After': '0' }), json(200, { sessionDescription: { type: 'answer', sdp: SDP + 'a' }, tracks: [{ mid: '0', trackName: 'mic' }] })]);
      const r = await quiet(() => cfPushTrack('S1', SDP, '0', 'mic'));
      assert.equal(r.out.sessionDescription!.sdp, SDP + 'a'); assert.equal(calls.length, 2, `status ${st}`);
    }
    let calls = scripted([netErr(), json(200, { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: SDP }, tracks: [{ mid: '1', trackName: 'mic', sessionId: 'P' }] })]);
    const ok = await quiet(() => cfPullTracks('S1', [{ sessionId: 'P', trackName: 'mic' }]));
    assert.equal(ok.out.tracks![0]!.mid, '1'); assert.equal(calls.length, 2);
    calls = scripted([json(503, {})]);
    const bad = await quiet(() => cfPullTracks('S1', [{ sessionId: 'P', trackName: 'mic' }]).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(bad.out!.status, 503); assert.equal(calls.length, 3);
  } finally { teardown(); }
});

test('tracks/close is retried twice (best effort); renegotiate is never retried', async () => {
  setup({ timeoutMs: 40 });
  try {
    let calls = scripted([json(500, {}), hang, json(200, {})]);
    await quiet(() => cfCloseTracks('S1', ['0']));
    assert.equal(calls.length, 3); assert.equal(calls.at(-1)!.method, 'PUT'); assert.deepEqual(calls[0]!.body, { tracks: [{ mid: '0' }], force: true });
    calls = scripted([json(500, {})]);
    const c = await quiet(() => cfCloseTracks('S1', ['0']).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(c.out!.status, 500); assert.equal(calls.length, 3);
    assert.equal(await cfCloseTracks('S1', []), undefined);   // nothing to close: no call
    assert.equal(calls.length, 3);
    calls = scripted([json(503, {})]);
    const r = await quiet(() => cfRenegotiate('S1', SDP).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(r.out!.status, 503); assert.equal(calls.length, 1);
    calls = scripted([hang]);
    const r2 = await quiet(() => cfRenegotiate('S1', SDP).then(() => null, (x: unknown) => x as CfSfuError));
    assert.equal(r2.out!.timedOut, true); assert.equal(calls.length, 1);
  } finally { teardown(); }
});

test('the whole call has a budget: retries stop when the time is used up, so a phone\'s own timeout is not outlived', async () => {
  setup({ timeoutMs: 60, backoffMs: 80, sessionBudgetMs: 150, retryAfterCapMs: 500 });
  try {
    const calls = scripted([hang]);
    const t0 = Date.now();
    await quiet(() => cfCreateSession().then(() => null, () => null));
    assert.ok(calls.length >= 1 && calls.length < 3, `${calls.length} attempts`);
    assert.ok(Date.now() - t0 < 600);
  } finally { teardown(); }
});

test('at most 6 requests are in flight (CF_SFU_CONCURRENCY changes it); the rest wait; closing waits behind joining', async () => {
  setup();
  try {
    let now = 0, peak = 0;
    const order: string[] = [];
    _setCfFetch((async (url: any, init: any) => {
      now++; peak = Math.max(peak, now);
      order.push(String(url).includes('/tracks/close') ? 'close' : 'session');
      await new Promise(r => setTimeout(r, 15));
      now--;
      return json(200, { sessionId: 'S' + Math.random() });
    }) as any);
    _cfResetQueuePeak();
    await Promise.all(Array.from({ length: 30 }, () => cfCreateSession()));
    assert.equal(peak, 6); assert.equal(cfQueueStats().peak, 6); assert.deepEqual([cfQueueStats().inflight, cfQueueStats().waiting], [0, 0]);
    process.env.CF_SFU_CONCURRENCY = '2'; peak = 0; _cfResetQueuePeak();
    await Promise.all(Array.from({ length: 10 }, () => cfCreateSession()));
    assert.equal(peak, 2);
    // low priority: with the queue full, a close that was asked FIRST still runs after the sessions that were asked after it
    order.length = 0;
    const first = [cfCreateSession(), cfCreateSession()];   // fill both slots
    const closing = cfCloseTracks('SX', ['0']);
    const later = [cfCreateSession(), cfCreateSession(), cfCreateSession()];
    await Promise.all([...first, closing, ...later]);
    assert.equal(order.indexOf('close'), order.length - 1);
  } finally { teardown(); }
});

test('a slot is given back when a request fails or times out (the queue never wedges)', async () => {
  setup({ timeoutMs: 30, backoffMs: 1 });
  try {
    process.env.CF_SFU_CONCURRENCY = '1';
    scripted([hang, netErr(), json(500, {}), json(200, { sessionId: 'S1' })]);
    const r = await quiet(() => Promise.all([cfCreateSession(), cfCreateSession().catch(() => 'x')]));
    assert.equal(r.out.length, 2);
    assert.deepEqual([cfQueueStats().inflight, cfQueueStats().waiting], [0, 0]);
  } finally { teardown(); }
});

test('calls on one session are still one after the other (the SFU wants one SDP exchange at a time)', async () => {
  setup();
  try {
    let open = 0, overlap = 0;
    _setCfFetch((async () => { open++; overlap = Math.max(overlap, open); await new Promise(r => setTimeout(r, 10)); open--; return json(200, { sessionDescription: { type: 'answer', sdp: SDP }, tracks: [{ mid: '0', trackName: 'mic' }] }); }) as any);
    await Promise.all([cfPushTrack('SAME', SDP, '0', 'mic'), cfPushTrack('SAME', SDP, '1', 'mic'), cfPushTrack('SAME', SDP, '2', 'mic')]);
    assert.equal(overlap, 1);
    overlap = 0;
    await Promise.all([cfPushTrack('A', SDP, '0', 'mic'), cfPushTrack('B', SDP, '0', 'mic')]);
    assert.equal(overlap, 2);   // different sessions run side by side
  } finally { teardown(); }
});

test('CF_SFU_BASE: used for a loopback address (the E2E stub) or a cloudflare.com host; anything else is ignored so the secret cannot be sent elsewhere', async () => {
  setup();
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal(cfBaseUrl(), 'https://rtc.live.cloudflare.com/v1');
    process.env.CF_SFU_BASE = 'http://127.0.0.1:4567/v1/'; assert.equal(cfBaseUrl(), 'http://127.0.0.1:4567/v1');
    process.env.CF_SFU_BASE = '"http://localhost:9/x"'; assert.equal(cfBaseUrl(), 'http://localhost:9/x');
    process.env.CF_SFU_BASE = 'https://rtc.staging.cloudflare.com/v1'; assert.equal(cfBaseUrl(), 'https://rtc.staging.cloudflare.com/v1');
    for (const bad of ['https://evil.example.com/v1', 'http://example.com', 'http://cloudflare.com.evil.io/v1', 'ftp://127.0.0.1', 'not a url', 'http://rtc.live.cloudflare.com/v1']) {
      process.env.CF_SFU_BASE = bad; assert.equal(cfBaseUrl(), 'https://rtc.live.cloudflare.com/v1', bad);
    }
    process.env.CF_SFU_BASE = 'http://127.0.0.1:4567/v1';
    const calls = scripted([json(200, { sessionId: 'S1' })]);
    await cfCreateSession();
    assert.equal(calls[0]!.url, 'http://127.0.0.1:4567/v1/apps/app1/sessions/new');
  } finally { console.warn = warn; teardown(); }
});

test('without CF_SFU_APP_ID / SECRET nothing is sent and nothing is retried', async () => {
  setup();
  try {
    delete process.env.CF_SFU_APP_SECRET;
    const calls = scripted([json(200, { sessionId: 'S1' })]);
    const e = await cfCreateSession().then(() => null, (x: unknown) => x as CfSfuError);
    assert.ok(e instanceof CfSfuError); assert.equal(e.status, 503); assert.equal(calls.length, 0);
    assert.deepEqual([cfQueueStats().inflight, cfQueueStats().waiting], [0, 0]);
  } finally { teardown(); }
});
