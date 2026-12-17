/** The API base URL: the default, or CF_SFU_BASE when it is a loopback / cloudflare.com address. */
export declare function cfBaseUrl(): string;
export declare function cfSfuConfigured(): boolean;
export declare class CfSfuError extends Error {
    status: number;
    code?: string | undefined;
    extra: {
        timedOut?: boolean;
        retryAfterMs?: number;
    };
    /** `status` 0 = no HTTP answer (network error or timeout). */
    constructor(message: string, status: number, code?: string | undefined, extra?: {
        timedOut?: boolean;
        retryAfterMs?: number;
    });
    get timedOut(): boolean;
    get retryAfterMs(): number | undefined;
}
/** The request may have been carried out although we have no clear answer (a timeout, a plain 500): a retry of the SAME request could double up. */
export declare const cfIsAmbiguous: (e: unknown) => boolean;
export declare function _setCfFetch(f: typeof fetch | null): void;
declare const tune: {
    concurrency: number;
    timeoutMs: number;
    backoffMs: number;
    retryAfterCapMs: number;
    sessionBudgetMs: number;
    trackBudgetMs: number;
};
/** Tuning for tests (small timeouts and backoffs). */
export declare function _cfTune(p: Partial<typeof tune>): void;
export declare function _cfTuneReset(): void;
/** For tests and the owner's overview: requests in flight, waiting, and the most that were ever in flight at once. */
export declare function cfQueueStats(): {
    inflight: number;
    waiting: number;
    peak: number;
};
export declare function _cfResetQueuePeak(): void;
/** Retry-After: seconds, or an HTTP date → milliseconds (undefined when absent or unreadable). */
export declare function parseRetryAfter(v: string | null | undefined, now?: number): number | undefined;
export interface CfTrackResult {
    mid?: string;
    trackName?: string;
    sessionId?: string;
    errorCode?: string;
    errorDescription?: string;
}
export interface CfTracksResponse {
    sessionDescription?: {
        type: string;
        sdp: string;
    };
    requiresImmediateRenegotiation?: boolean;
    tracks?: CfTrackResult[];
}
export declare function cfCreateSession(): Promise<string>;
/** Publish: our SDP offer plus the track's mid and name; the answer comes back. */
export declare function cfPushTrack(sessionId: string, offerSdp: string, mid: string, trackName: string): Promise<CfTracksResponse>;
/** Subscribe: the SFU answers with an offer of its own that the phone must answer (cfRenegotiate). */
export declare function cfPullTracks(sessionId: string, tracks: Array<{
    sessionId: string;
    trackName: string;
}>): Promise<CfTracksResponse>;
export declare function cfRenegotiate(sessionId: string, answerSdp: string): Promise<void>;
/** Stop tracks without an SDP exchange (force): used when somebody leaves. */
export declare function cfCloseTracks(sessionId: string, mids: string[]): Promise<void>;
export {};
//# sourceMappingURL=cfSfuService.d.ts.map