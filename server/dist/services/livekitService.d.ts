export interface LiveKitConfig {
    apiKey: string;
    apiSecret: string;
    url: string;
}
/** Read + validate LiveKit env. Returns null (not throws) when unconfigured. */
export declare function getLiveKitConfig(): LiveKitConfig | null;
/** True when all three LiveKit env vars are present. */
export declare function isLiveKitEnabled(): boolean;
export interface TokenOptions {
    /** When false the participant joins muted/listen-only (e.g. dead players). */
    canPublish?: boolean;
    /** Token lifetime in seconds (default 6h — long enough for a full match). */
    ttlSeconds?: number;
    /**
     * Join to listen and nothing else: the token itself carries no right to publish audio, video or
     * data. Unlike `canPublish` (see below) this is enforced by LiveKit, so it is for people who are
     * never meant to be heard in the room — an Alias spectator — and not for someone who may need
     * the microphone later.
     */
    subscribeOnly?: boolean;
    /**
     * Leave this listener out of the room's list of participants: nobody else sees them, nor counts them in "N in
     * the room". For the owner who is watching in stealth (lib/stealth.ts). Only for a listener — LiveKit does not let
     * a hidden participant publish — so it is ignored unless `subscribeOnly` is set too.
     */
    hidden?: boolean;
}
/**
 * Mint a LiveKit JWT for `identity` to join `room`.
 * Throws if LiveKit is not configured — callers should guard with isLiveKitEnabled().
 */
export declare function createAccessToken(identity: string, room: string, opts?: TokenOptions): Promise<{
    token: string;
    url: string;
}>;
/** Take somebody out of a room (a meetup's speaker sent back to the audience, or removed): best effort. */
export declare function removeLiveKitParticipant(room: string, identity: string): Promise<void>;
//# sourceMappingURL=livekitService.d.ts.map