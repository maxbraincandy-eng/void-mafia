/**
 * livekitRoutes — token + status endpoints for LiveKit voice.
 *
 *   GET /livekit/status              → { ok, enabled }
 *   GET /livekit/token?identity=&room=[&canPublish=]
 *                                    → { ok, token, url }
 *
 * Mounted in index.ts as: app.use('/livekit', createLiveKitRouter())
 */
import { Router } from 'express';
import { voiceMode } from '../services/voiceModeConfig.js';
/**
 * Who may be heard in a game's own voice room, for the games that decide it themselves: the players,
 * and nobody who is only watching. Null for a room that belongs to none of them, so every other game
 * keeps getting what it always got.
 */
export declare function gameVoiceRights(room: string, identity: string): {
    canPublish: boolean;
    canListen?: boolean;
} | null;
/**
 * How the voice travels. LiveKit only when it is asked for (VOICE_MODE=livekit) and configured; otherwise the phones
 * talk to each other directly (p2pVoice.ts), which costs nothing. The LiveKit Cloud project ran out of minutes, so
 * phone to phone is the default until a server of our own takes its place. (Defined in services/voiceModeConfig.ts; kept
 * exported from here because it always was.)
 */
export { voiceMode };
/** What the last attempt to get relay credentials did — kinds only, never the key (read through GET /livekit/diag). */
export declare const turnState: {
    configured: boolean;
    ok: boolean | null;
    httpStatus: number | null;
    note: string;
};
/** STUN, and a relay server if one is configured (see GET /livekit/ice). */
export declare function voiceIceServers(): Promise<Array<Record<string, unknown>>>;
/**
 * A room only some of a match's players may enter.
 *
 * Marked by a colon in the name rather than by a list kept somewhere else: the
 * check has to be true for every private room that will ever exist, including
 * ones added after this file was last read, and a naming rule is the only kind
 * of check that cannot be forgotten when the next one is written.
 */
export declare function isPrivateRoom(room: string): boolean;
export declare function createLiveKitRouter(): Router;
//# sourceMappingURL=livekitRoutes.d.ts.map