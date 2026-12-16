/**
 * Cloudflare Realtime SFU (formerly Calls) — the thin HTTP client. The app secret lives only here (server side) and is
 * never sent to a client, never logged. https://developers.cloudflare.com/realtime/sfu/https-api/
 *
 *   POST /apps/{appId}/sessions/new
 *   POST /apps/{appId}/sessions/{sid}/tracks/new     (local: SDP offer → answer; remote: → SFU offer)
 *   PUT  /apps/{appId}/sessions/{sid}/renegotiate    (our answer to the SFU's offer)
 *   PUT  /apps/{appId}/sessions/{sid}/tracks/close
 *
 * Mutations on one session are serialised (the docs: finish one SDP exchange before the next one on that session).
 *
 * RESILIENCE (docs/voice-cfsfu.md): one 429 / 5xx / timeout used to be a phone's whole voice (it fell back to p2p alone, in a
 * different room from everybody else). So, per HTTP attempt:
 *   - every attempt has its own 8 s timeout, and every outcome is fed to the circuit breaker (services/cfApiHealth.ts);
 *   - sessions/new: 3 tries on a network error, a timeout, 429 or 5xx (jittered backoff, Retry-After honoured);
 *   - tracks/new (push and pull): up to 2 retries, ONLY on 429/502/503/504 or a network error before any answer — never after a
 *     timeout or a plain 500, because the request may have been carried out (a second one could then double-publish);
 *   - tracks/close: 2 retries (it is idempotent and best effort);
 *   - renegotiate: no retry (an SDP answer is only valid once, in order);
 *   - at most CF_SFU_CONCURRENCY (6) requests are in flight at once, the rest wait in a queue (closing tracks waits behind
 *     joining), so a server restart — every phone rejoining at the same moment — is spread out instead of rate-limited.
 *
 * CF_SFU_BASE overrides the API base URL (TEST ONLY: the browser E2E points it at a local stub). It is honoured only for a
 * loopback address or a cloudflare.com host, so the secret can never be sent to an arbitrary server through a mis-set variable.
 */
import { recordCfAttempt } from './cfApiHealth.js';

const DEFAULT_BASE = 'https://rtc.live.cloudflare.com/v1';
const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
let warnedBase = false;

/** The API base URL: the default, or CF_SFU_BASE when it is a loopback / cloudflare.com address. */
export function cfBaseUrl(): string {
  const raw = clean(process.env.CF_SFU_BASE);
  if (!raw) return DEFAULT_BASE;
  try {
    const u = new URL(raw);
    const loopback = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]' || u.hostname === '::1';
    const cf = u.hostname === 'cloudflare.com' || u.hostname.endsWith('.cloudflare.com');
    if ((u.protocol === 'http:' && loopback) || (u.protocol === 'https:' && (loopback || cf))) return raw.replace(/\/+$/, '');
  } catch { /* falls through */ }
  if (!warnedBase) { warnedBase = true; console.warn('[cfsfu] CF_SFU_BASE ignored: it must be a loopback address or a cloudflare.com host'); }
  return DEFAULT_BASE;
}

export function cfSfuConfigured(): boolean {
  return Boolean(clean(process.env.CF_SFU_APP_ID) && clean(process.env.CF_SFU_APP_SECRET));
}

export class CfSfuError extends Error {
  /** `status` 0 = no HTTP answer (network error or timeout). */
  constructor(message: string, public status: number, public code?: string, public extra: { timedOut?: boolean; retryAfterMs?: number } = {}) { super(message); }
  get timedOut(): boolean { return this.extra.timedOut === true; }
  get retryAfterMs(): number | undefined { return this.extra.retryAfterMs; }
}

/** The request may have been carried out although we have no clear answer (a timeout, a plain 500): a retry of the SAME request could double up. */
export const cfIsAmbiguous = (e: unknown): boolean => e instanceof CfSfuError && (e.timedOut || e.status === 0 || e.status === 500);

/** Replaceable in tests. */
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export function _setCfFetch(f: typeof fetch | null): void { fetchImpl = f ?? ((...a) => fetch(...a)); }

const envInt = (name: string, d: number): number => { const n = Number(process.env[name]); return Number.isFinite(n) && n >= 1 ? Math.floor(n) : d; };
const DEFAULT_TUNE = { timeoutMs: 8000, backoffMs: 250, retryAfterCapMs: 5000, sessionBudgetMs: 10_500, trackBudgetMs: 12_000 };
const tune = { ...DEFAULT_TUNE, concurrency: 0 };
/** Tuning for tests (small timeouts and backoffs). */
export function _cfTune(p: Partial<typeof tune>): void { Object.assign(tune, p); }
export function _cfTuneReset(): void { Object.assign(tune, DEFAULT_TUNE, { concurrency: 0 }); }
const concurrency = (): number => tune.concurrency || envInt('CF_SFU_CONCURRENCY', 6);

// ── the queue: at most `concurrency()` HTTP requests in flight; joining goes before closing ──
let inflight = 0;
let peak = 0;
const waiting: { hi: Array<() => void>; lo: Array<() => void> } = { hi: [], lo: [] };
function acquire(pri: 'hi' | 'lo'): Promise<void> {
  if (inflight < concurrency()) { inflight++; peak = Math.max(peak, inflight); return Promise.resolve(); }
  return new Promise<void>(resolve => { waiting[pri].push(resolve); });   // the slot is handed over by release(): `inflight` stays counted
}
function release(): void {
  const next = waiting.hi.shift() ?? waiting.lo.shift();
  if (next) next(); else inflight--;
}
/** For tests and the owner's overview: requests in flight, waiting, and the most that were ever in flight at once. */
export function cfQueueStats(): { inflight: number; waiting: number; peak: number } { return { inflight, waiting: waiting.hi.length + waiting.lo.length, peak }; }
export function _cfResetQueuePeak(): void { peak = inflight; }

const chains = new Map<string, Promise<unknown>>();
/** Run `fn` after the previous call for the same key has finished (success or not). */
function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const tail = next.catch(() => {});
  chains.set(key, tail);
  void tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
  return next;
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const shortPath = (path: string) => path.replace(/\/sessions\/[^/]+/, '/sessions/:id');

/** Retry-After: seconds, or an HTTP date → milliseconds (undefined when absent or unreadable). */
export function parseRetryAfter(v: string | null | undefined, now: number = Date.now()): number | undefined {
  if (!v) return undefined;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000);
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : Math.max(0, t - now);
}

type Op = 'session' | 'push' | 'pull' | 'close' | 'reneg';
interface Policy { retries: number; retryable: (e: CfSfuError) => boolean; pri: 'hi' | 'lo'; budgetMs: () => number }
const anyFailure = (e: CfSfuError) => e.status === 0 || e.status === 429 || e.status >= 500;
const POLICY: Record<Op, Policy> = {
  session: { retries: 2, retryable: anyFailure, pri: 'hi', budgetMs: () => tune.sessionBudgetMs },
  push:    { retries: 2, retryable: e => (e.status === 0 && !e.timedOut) || e.status === 429 || e.status === 502 || e.status === 503 || e.status === 504, pri: 'hi', budgetMs: () => tune.trackBudgetMs },
  pull:    { retries: 2, retryable: e => (e.status === 0 && !e.timedOut) || e.status === 429 || e.status === 502 || e.status === 503 || e.status === 504, pri: 'hi', budgetMs: () => tune.trackBudgetMs },
  close:   { retries: 2, retryable: anyFailure, pri: 'lo', budgetMs: () => tune.trackBudgetMs },
  reneg:   { retries: 0, retryable: () => false, pri: 'hi', budgetMs: () => tune.trackBudgetMs },
};

/** One HTTP attempt (holds a queue slot only while the request is in flight). */
async function attempt(op: Op, method: 'POST' | 'PUT', path: string, body: unknown, timeoutMs: number, n: number, of: number): Promise<any> {
  const id = clean(process.env.CF_SFU_APP_ID), secret = clean(process.env.CF_SFU_APP_SECRET);
  if (!id || !secret) throw new CfSfuError('cf sfu not configured', 503, 'not-configured');
  await acquire(POLICY[op].pri);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let status = 0;
  const tag = of > 1 ? ` (try ${n}/${of})` : '';
  try {
    const r = await fetchImpl(`${cfBaseUrl()}/apps/${encodeURIComponent(id)}${path}`, {
      method, signal: ctl.signal,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    status = r.status;
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || j?.errorCode) {
      // what Cloudflare answered, for the server log (never the request: it carries the secret)
      console.warn(`[cfsfu] cloudflare ${method} ${shortPath(path)} -> HTTP ${r.status} errorCode=${String(j?.errorCode ?? '-').slice(0, 40)} errorDescription=${String(j?.errorDescription ?? '-').slice(0, 200)}${tag}`);
      throw new CfSfuError(String(j?.errorDescription ?? `HTTP ${r.status}`).slice(0, 120), r.status, j?.errorCode, { retryAfterMs: parseRetryAfter(r.headers?.get?.('retry-after')) });
    }
    return j;
  } catch (e: any) {
    if (e instanceof CfSfuError) throw e;
    const timedOut = e?.name === 'AbortError';
    console.warn(`[cfsfu] cloudflare ${method} ${shortPath(path)} -> ${timedOut ? 'timeout' : 'network error ' + String(e?.name ?? '')}${tag}`);
    throw new CfSfuError(timedOut ? 'timeout' : 'request failed', 0, undefined, { timedOut });   // never include the request (it carries the secret)
  } finally {
    clearTimeout(timer);
    release();
    recordCfAttempt(status, op);
  }
}

/** The call with its retries: jittered backoff, Retry-After honoured (capped), and an overall budget so the phone's own timeout is not outlived. */
async function call(op: Op, method: 'POST' | 'PUT', path: string, body?: unknown): Promise<any> {
  const pol = POLICY[op];
  const started = Date.now(), deadline = started + pol.budgetMs();
  for (let n = 0; ; n++) {
    const left = deadline - Date.now();
    try { return await attempt(op, method, path, body, Math.min(tune.timeoutMs, Math.max(1500, left)), n + 1, pol.retries + 1); }
    catch (e: any) {
      if (!(e instanceof CfSfuError) || e.code === 'not-configured' || n >= pol.retries || !pol.retryable(e)) throw e;
      const jitter = 0.7 + 0.6 * Math.random();
      const wait = Math.min(tune.retryAfterCapMs, Math.max(Math.round(tune.backoffMs * 2 ** n * jitter), e.retryAfterMs ?? 0));
      if (Date.now() + wait >= deadline) throw e;   // no time left for another try
      await sleep(wait);
    }
  }
}

export interface CfTrackResult { mid?: string; trackName?: string; sessionId?: string; errorCode?: string; errorDescription?: string }
export interface CfTracksResponse { sessionDescription?: { type: string; sdp: string }; requiresImmediateRenegotiation?: boolean; tracks?: CfTrackResult[] }

export async function cfCreateSession(): Promise<string> {
  const j = await call('session', 'POST', '/sessions/new');
  if (!j?.sessionId || typeof j.sessionId !== 'string') throw new CfSfuError('no session id', 502);
  return j.sessionId;
}

/** Publish: our SDP offer plus the track's mid and name; the answer comes back. */
export function cfPushTrack(sessionId: string, offerSdp: string, mid: string, trackName: string): Promise<CfTracksResponse> {
  return serial(sessionId, async () => {
    const j: CfTracksResponse = await call('push', 'POST', `/sessions/${encodeURIComponent(sessionId)}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp: offerSdp },
      tracks: [{ location: 'local', mid, trackName }],
    });
    const bad = j.tracks?.find(t => t.errorCode);
    if (bad) console.warn(`[cfsfu] cloudflare push track error errorCode=${String(bad.errorCode).slice(0, 40)} errorDescription=${String(bad.errorDescription ?? '-').slice(0, 200)}`);
    if (bad) throw new CfSfuError(String(bad.errorDescription ?? 'track refused').slice(0, 120), 502, bad.errorCode);
    if (!j.sessionDescription?.sdp) throw new CfSfuError('no answer', 502);
    return j;
  });
}

/** Subscribe: the SFU answers with an offer of its own that the phone must answer (cfRenegotiate). */
export function cfPullTracks(sessionId: string, tracks: Array<{ sessionId: string; trackName: string }>): Promise<CfTracksResponse> {
  return serial(sessionId, async () => {
    const j: CfTracksResponse = await call('pull', 'POST', `/sessions/${encodeURIComponent(sessionId)}/tracks/new`, {
      tracks: tracks.map(t => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName })),
    });
    for (const t of j.tracks ?? []) if (t.errorCode) console.warn(`[cfsfu] cloudflare pull track error errorCode=${String(t.errorCode).slice(0, 40)} errorDescription=${String(t.errorDescription ?? '-').slice(0, 200)}`);
    return j;
  });
}

export function cfRenegotiate(sessionId: string, answerSdp: string): Promise<void> {
  return serial(sessionId, async () => { await call('reneg', 'PUT', `/sessions/${encodeURIComponent(sessionId)}/renegotiate`, { sessionDescription: { type: 'answer', sdp: answerSdp } }); });
}

/** Stop tracks without an SDP exchange (force): used when somebody leaves. */
export function cfCloseTracks(sessionId: string, mids: string[]): Promise<void> {
  if (!mids.length) return Promise.resolve();
  return serial(sessionId, async () => { await call('close', 'PUT', `/sessions/${encodeURIComponent(sessionId)}/tracks/close`, { tracks: mids.map(mid => ({ mid })), force: true }); });
}
