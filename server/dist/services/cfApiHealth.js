export const CF_BREAKER = { WINDOW: 20, MIN_SAMPLES: 6, FAIL_RATE: 0.5, OPEN_MS: 180000, KEEP: 50 };
let history = [];
let window_ = []; // ok flags of the breaker's window (the last CF_BREAKER.WINDOW attempts since it last closed)
let openUntil = 0;
let openedAt = 0;
let trips = 0;
/** True when this HTTP status says the API itself is unwell (see the header). 0 = no HTTP answer at all. */
export function cfStatusIsFailure(status) {
    return status === 0 || status === 429 || status === 408 || status >= 500 || status === 401 || status === 403;
}
function expire(now) {
    if (openUntil && now >= openUntil) {
        openUntil = 0;
        window_ = [];
        console.warn('[voicemode] Cloudflare API breaker closed: the next new voice rooms try the SFU again');
    }
}
/** One HTTP attempt finished with this status (0 = no answer). `op` is a short kind only ('session', 'push', 'pull', 'close', 'reneg'). */
export function recordCfAttempt(status, op, now = Date.now()) {
    expire(now);
    const ok = !cfStatusIsFailure(status);
    history.push({ at: now, ok, status, op });
    if (history.length > CF_BREAKER.KEEP)
        history.shift();
    if (openUntil)
        return; // already open: the window restarts when it closes
    window_.push(ok);
    if (window_.length > CF_BREAKER.WINDOW)
        window_.shift();
    const failed = window_.filter(x => !x).length;
    if (window_.length >= CF_BREAKER.MIN_SAMPLES && failed / window_.length >= CF_BREAKER.FAIL_RATE) {
        openUntil = now + CF_BREAKER.OPEN_MS;
        openedAt = now;
        trips++;
        console.warn(`[voicemode] Cloudflare API unhealthy (${failed} of the last ${window_.length} calls failed): new voice rooms start phone to phone for ${CF_BREAKER.OPEN_MS / 60000} min`);
    }
}
/** Is the breaker open (new rooms start phone to phone)? */
export function cfBreakerOpen(now = Date.now()) {
    expire(now);
    return openUntil > now;
}
export function cfApiStats(now = Date.now()) {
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
export function _resetCfApiHealth() { history = []; window_ = []; openUntil = 0; openedAt = 0; trips = 0; }
//# sourceMappingURL=cfApiHealth.js.map