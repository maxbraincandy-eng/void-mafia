/**
 * How healthy the Cloudflare Realtime SFU HTTP API is right now — fed by services/cfSfuService.ts with the outcome of EVERY
 * HTTP attempt it makes (retries included), read by voiceRoomMode.ts (the circuit breaker) and by the owner's voice overview.
 *
 * A leaf module (it imports nothing), so the HTTP client and the room registry can both use it without a cycle.
 *
 * What counts as the API being unwell: no answer at all (network error, timeout), HTTP 429, any 5xx, and 401/403 (a wrong or
 * revoked secret fails every call the same way, and the phones must not be left waiting for it). Everything else — a 404 for a
 * session that expired, a 400 for a bad offer — is the API answering, so it is NOT held against it.
 *
 * Circuit breaker: over the last 20 attempts, at least 6 samples and at least half of them failed → the breaker opens for
 * 3 minutes. While it is open, voice rooms that did not exist yet START phone to phone (voiceRoomMode.ts); rooms already on the SFU
 * are left to the per-room trouble accounting. When it closes the window starts empty, so the first rooms after it are the probe.
 */
export interface CfSample { at: number; ok: boolean; status: number; op: string }

export const CF_BREAKER = { WINDOW: 20, MIN_SAMPLES: 6, FAIL_RATE: 0.5, OPEN_MS: 180_000, KEEP: 50 } as const;

let history: CfSample[] = [];
let window_: boolean[] = [];   // ok flags of the breaker's window (the last CF_BREAKER.WINDOW attempts since it last closed)
let openUntil = 0;
let openedAt = 0;
let trips = 0;

/** True when this HTTP status says the API itself is unwell (see the header). 0 = no HTTP answer at all. */
export function cfStatusIsFailure(status: number): boolean {
  return status === 0 || status === 429 || status === 408 || status >= 500 || status === 401 || status === 403;
}

function expire(now: number): void {
  if (openUntil && now >= openUntil) {
    openUntil = 0; window_ = [];
    console.warn('[voicemode] Cloudflare API breaker closed: the next new voice rooms try the SFU again');
  }
}

/** One HTTP attempt finished with this status (0 = no answer). `op` is a short kind only ('session', 'push', 'pull', 'close', 'reneg'). */
export function recordCfAttempt(status: number, op: string, now: number = Date.now()): void {
  expire(now);
  const ok = !cfStatusIsFailure(status);
  history.push({ at: now, ok, status, op });
  if (history.length > CF_BREAKER.KEEP) history.shift();
  if (openUntil) return;   // already open: the window restarts when it closes
  window_.push(ok);
  if (window_.length > CF_BREAKER.WINDOW) window_.shift();
  const failed = window_.filter(x => !x).length;
  if (window_.length >= CF_BREAKER.MIN_SAMPLES && failed / window_.length >= CF_BREAKER.FAIL_RATE) {
    openUntil = now + CF_BREAKER.OPEN_MS; openedAt = now; trips++;
    console.warn(`[voicemode] Cloudflare API unhealthy (${failed} of the last ${window_.length} calls failed): new voice rooms start phone to phone for ${CF_BREAKER.OPEN_MS / 60_000} min`);
  }
}

/** Is the breaker open (new rooms start phone to phone)? */
export function cfBreakerOpen(now: number = Date.now()): boolean {
  expire(now);
  return openUntil > now;
}

export interface CfApiStats {
  last50: { samples: number; ok: number; failed: number; successRatePct: number | null };
  recentFailures: Array<{ status: number; op: string; ageSec: number }>;
  breaker: { open: boolean; remainingSec: number; openedAgoSec: number | null; trips: number; windowSamples: number; windowFailures: number };
}

export function cfApiStats(now: number = Date.now()): CfApiStats {
  expire(now);
  const ok = history.filter(h => h.ok).length;
  return {
    last50: { samples: history.length, ok, failed: history.length - ok, successRatePct: history.length ? Math.round((ok / history.length) * 100) : null },
    recentFailures: history.filter(h => !h.ok).slice(-5).map(h => ({ status: h.status, op: h.op, ageSec: Math.round((now - h.at) / 1000) })),
    breaker: {
      open: openUntil > now, remainingSec: openUntil > now ? Math.ceil((openUntil - now) / 1000) : 0,
      openedAgoSec: openedAt ? Math.round((now - openedAt) / 1000) : null, trips,
      windowSamples: window_.length, windowFailures: window_.filter(x => !x).length,
    },
  };
}

/** For tests. */
export function _resetCfApiHealth(): void { history = []; window_ = []; openUntil = 0; openedAt = 0; trips = 0; }
