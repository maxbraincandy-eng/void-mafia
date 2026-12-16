export declare function cfSfuConfigured(): boolean;
export declare class CfSfuError extends Error {
    status: number;
    code?: string | undefined;
    constructor(message: string, status: number, code?: string | undefined);
}
export declare function _setCfFetch(f: typeof fetch | null): void;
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
//# sourceMappingURL=cfSfuService.d.ts.map