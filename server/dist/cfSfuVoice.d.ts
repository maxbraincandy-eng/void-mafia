/**
 * Voice through Cloudflare's Realtime SFU: every phone sends ONE audio track up and pulls the others' tracks down, instead
 * of the p2p mesh where each phone encodes and decodes N-1 streams (that overheats phones in a big room).
 *
 * This file is the proxy and the bookkeeping. The Cloudflare app secret stays on the server (services/cfSfuService.ts);
 * the phones send their SDP here and we forward it. No audio passes through this server.
 *
 * It is only registered to answer when voiceMode() === 'cfsfu' (VOICE_MODE=cfsfu and CF_SFU_APP_ID / CF_SFU_APP_SECRET
 * set); otherwise every event answers `{ ok:false, fallback:true }` and the phones use p2p (p2pVoice.ts) as before.
 * The rules of who may speak/listen are the same as p2pVoice.ts (gameVoiceRights, private rooms, member cap, stealth).
 *
 * Events (client → server, all with an ack):
 *   cf:join {room, identity, publish}      → {ok, sid, publish, hidden, peers:[{sid,identity,publish}], published:[{identity,sessionId,trackName}]}
 *   cf:push {sdp, mid}                     → {ok, sessionId, trackName, sdp}   (publishers only: SDP offer in, answer out)
 *   cf:pull {tracks:[{sessionId,trackName}]} → {ok, sdp|null, requiresImmediateRenegotiation, tracks:[{mid,sessionId,trackName,errorCode?}]}
 *   cf:renegotiate {sdp}                   → {ok}   (the phone's answer to the SFU's offer from cf:pull)
 *   cf:unpull {tracks:[{sessionId,trackName}]} → {ok}
 *   cf:mask {tag}   (the 🎭 badge; relayed to the room as cf:mask {room,sid,identity,tag})
 *   cf:leave
 * cf:pushed {}   (the publisher's media path is up: only now are the others told to pull it; a timer announces anyway)
 * join's `published` entries also carry the publisher's sid; phones compare sids, never identities (two phones may share one).
 * Server → room: cf:peer {room,sid,identity,publish,joined}, cf:published {room,sid,identity,sessionId,trackName}, cf:left {room,sid,identity}.
 * A hidden member (an owner/admin watching unseen) is never announced and never appears in `peers`.
 */
import type { Server, Socket } from 'socket.io';
type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;
interface Member {
    identity: string;
    publish: boolean;
    hidden: boolean;
    pid: string;
    pullSession: string;
    pushSession?: string;
    pushMid?: string;
    /** the others have been told (cf:published) to pull this member's track */
    announced?: boolean;
    announceTimer?: ReturnType<typeof setTimeout>;
    /** pulls and unpulls of one member run one after the other (Cloudflare: one SDP exchange at a time per session) */
    q: Promise<unknown>;
    /** `${sessionId}/${trackName}` → mid on our pull session */
    pulled: Map<string, string>;
    /** 🎭 the voice-mask preset name the member wears ('' none): only the preset, never who is behind it */
    mask?: string;
}
/** The owner/admin switched stealth on or off after joining: the others hear them arrive or leave (never "hidden"). */
export declare function refreshCfHidden(io: AnyServer, pid: string): void;
export interface CfOptions {
    privateRoomFor?: (socket: AnySocket) => string | null;
}
export declare function registerCfSfuVoice(io: AnyServer, socket: AnySocket, opts?: CfOptions): void;
/** For tests. */
export declare function _cfRooms(): Map<string, Map<string, Member>>;
export {};
//# sourceMappingURL=cfSfuVoice.d.ts.map