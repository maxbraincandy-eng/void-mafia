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
 */
const BASE = 'https://rtc.live.cloudflare.com/v1';
const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();

export function cfSfuConfigured(): boolean {
  return Boolean(clean(process.env.CF_SFU_APP_ID) && clean(process.env.CF_SFU_APP_SECRET));
}

export class CfSfuError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

/** Replaceable in tests. */
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export function _setCfFetch(f: typeof fetch | null): void { fetchImpl = f ?? ((...a) => fetch(...a)); }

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

async function call(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<any> {
  const id = clean(process.env.CF_SFU_APP_ID), secret = clean(process.env.CF_SFU_APP_SECRET);
  if (!id || !secret) throw new CfSfuError('cf sfu not configured', 503);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetchImpl(`${BASE}/apps/${encodeURIComponent(id)}${path}`, {
      method, signal: ctl.signal,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || j?.errorCode) {
      // what Cloudflare answered, for the server log (never the request: it carries the secret)
      console.warn(`[cfsfu] cloudflare ${method} ${path.replace(/\/sessions\/[^/]+/, '/sessions/:id')} -> HTTP ${r.status} errorCode=${String(j?.errorCode ?? '-').slice(0, 40)} errorDescription=${String(j?.errorDescription ?? '-').slice(0, 200)}`);
      throw new CfSfuError(String(j?.errorDescription ?? `HTTP ${r.status}`).slice(0, 120), r.status, j?.errorCode);
    }
    return j;
  } catch (e: any) {
    if (e instanceof CfSfuError) throw e;
    console.warn(`[cfsfu] cloudflare ${method} ${path.replace(/\/sessions\/[^/]+/, '/sessions/:id')} -> ${e?.name === 'AbortError' ? 'timeout' : 'network error ' + String(e?.name ?? '')}`);
    throw new CfSfuError(e?.name === 'AbortError' ? 'timeout' : 'request failed', 0);   // never include the request (it carries the secret)
  } finally { clearTimeout(timer); }
}

export interface CfTrackResult { mid?: string; trackName?: string; sessionId?: string; errorCode?: string; errorDescription?: string }
export interface CfTracksResponse { sessionDescription?: { type: string; sdp: string }; requiresImmediateRenegotiation?: boolean; tracks?: CfTrackResult[] }

export async function cfCreateSession(): Promise<string> {
  const j = await call('POST', '/sessions/new');
  if (!j?.sessionId || typeof j.sessionId !== 'string') throw new CfSfuError('no session id', 502);
  return j.sessionId;
}

/** Publish: our SDP offer plus the track's mid and name; the answer comes back. */
export function cfPushTrack(sessionId: string, offerSdp: string, mid: string, trackName: string): Promise<CfTracksResponse> {
  return serial(sessionId, async () => {
    const j: CfTracksResponse = await call('POST', `/sessions/${encodeURIComponent(sessionId)}/tracks/new`, {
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
    const j: CfTracksResponse = await call('POST', `/sessions/${encodeURIComponent(sessionId)}/tracks/new`, {
      tracks: tracks.map(t => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName })),
    });
    for (const t of j.tracks ?? []) if (t.errorCode) console.warn(`[cfsfu] cloudflare pull track error errorCode=${String(t.errorCode).slice(0, 40)} errorDescription=${String(t.errorDescription ?? '-').slice(0, 200)}`);
    return j;
  });
}

export function cfRenegotiate(sessionId: string, answerSdp: string): Promise<void> {
  return serial(sessionId, async () => { await call('PUT', `/sessions/${encodeURIComponent(sessionId)}/renegotiate`, { sessionDescription: { type: 'answer', sdp: answerSdp } }); });
}

/** Stop tracks without an SDP exchange (force): used when somebody leaves. */
export function cfCloseTracks(sessionId: string, mids: string[]): Promise<void> {
  if (!mids.length) return Promise.resolve();
  return serial(sessionId, async () => { await call('PUT', `/sessions/${encodeURIComponent(sessionId)}/tracks/close`, { tracks: mids.map(mid => ({ mid })), force: true }); });
}
