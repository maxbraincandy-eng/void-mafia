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
export interface CfSample {
    at: number;
    ok: boolean;
    status: number;
    op: string;
}
export declare const CF_BREAKER: {
    readonly WINDOW: 20;
    readonly MIN_SAMPLES: 6;
    readonly FAIL_RATE: 0.5;
    readonly OPEN_MS: 180000;
    readonly KEEP: 50;
};
/** True when this HTTP status says the API itself is unwell (see the header). 0 = no HTTP answer at all. */
export declare function cfStatusIsFailure(status: number): boolean;
/** One HTTP attempt finished with this status (0 = no answer). `op` is a short kind only ('session', 'push', 'pull', 'close', 'reneg'). */
export declare function recordCfAttempt(status: number, op: string, now?: number): void;
/** Is the breaker open (new rooms start phone to phone)? */
export declare function cfBreakerOpen(now?: number): boolean;
export interface CfApiStats {
    last50: {
        samples: number;
        ok: number;
        failed: number;
        successRatePct: number | null;
    };
    recentFailures: Array<{
        status: number;
        op: string;
        ageSec: number;
    }>;
    breaker: {
        open: boolean;
        remainingSec: number;
        openedAgoSec: number | null;
        trips: number;
        windowSamples: number;
        windowFailures: number;
    };
}
export declare function cfApiStats(now?: number): CfApiStats;
/** For tests. */
export declare function _resetCfApiHealth(): void;
//# sourceMappingURL=cfApiHealth.d.ts.map