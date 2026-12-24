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
 *   cf:mic {on}     (relayed to the room as cf:mic {room,sid,identity,on}; join's peers carry `mic` once known)
 *   cf:mask {tag}   (the 🎭 badge; relayed to the room as cf:mask {room,sid,identity,tag})
 *   cf:resetpull {why}                     → {ok}   (the phone rebuilt its pull connection: a new Cloudflare pull session, nothing pulled on it yet)
 *   cf:leave
 * cf:join may carry `cid` (a random id of the phone's page): a join from the same `cid` replaces any older membership of it
 * (the old socket of a phone that changed network is a ghost until its ping times out, and others would pull a dead track).
 * Server → one member: cf:rebuild {room, reason} (a listener found this member's published track gone at Cloudflare: rebuild the push).
 * cf:pushed {}   (the publisher's media path is up: only now are the others told to pull it; a timer announces anyway)
 * join's `published` entries also carry the publisher's sid; phones compare sids, never identities (two phones may share one).
 * Server → room: cf:peer {room,sid,identity,publish,joined}, cf:published {room,sid,identity,sessionId,trackName}, cf:left {room,sid,identity}.
 * A hidden member (an owner/admin watching unseen) is never announced and never appears in `peers`.
 *
 * THE TRANSPORT BELONGS TO THE ROOM (voiceRoomMode.ts): cf:join for a room that is not (any more) on the SFU answers
 * {ok:false, fallback:true, error:'room-p2p', mode, epoch} and the phone joins that room phone-to-phone WITH everybody else. A failure of
 * Cloudflare that the SERVER sees (create session, push) after its retries is counted as trouble of that member — a publisher's moves the
 * whole room — and the reply then already says where the room is now. Replies of cf:join / failures carry `mode` and `epoch`.
 *   cf:trouble {kind}   → {ok, mode, epoch}   a member reports trouble (stalled track, rebuilt connection…): see voiceRoomMode.noteTrouble
 *   cf:join may carry `v: 2` ("I understand voice:mode"); members without it are sent cf:rebuild when their room moves to phone-to-phone,
 *   so an older build rejoins, is told `room-p2p`, and ends up with the others.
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
    announcedAt?: number;
    /** the phone's page id (from cf:join): a newer join of the same page replaces this membership */
    cid?: string;
    lastRebuildAt?: number;
    /** the phone understands `voice:mode` (cf:join said `v: 2`); the others are nudged with cf:rebuild when their room moves to phone-to-phone */
    v2?: boolean;
    /** pulls and unpulls of one member run one after the other (Cloudflare: one SDP exchange at a time per session) */
    q: Promise<unknown>;
    /** `${sessionId}/${trackName}` → mid on our pull session */
    pulled: Map<string, string>;
    /** 🎭 the voice-mask preset name the member wears ('' none): only the preset, never who is behind it */
    mask?: string;
    /** the member's microphone is on (from cf:mic; undefined = never said): listeners judge a silent track only while it is on */
    micOn?: boolean;
}
/** The owner/admin switched stealth on or off after joining: the others hear them arrive or leave (never "hidden"). */
export declare function refreshCfHidden(io: AnyServer, pid: string): void;
/** Who is in a room on the SFU (for voiceRoomMode.ts: which rooms are empty, how many speak, who has trouble). */
export declare function cfRoomMembers(room: string): Array<{
    sid: string;
    publish: boolean;
    hidden: boolean;
    who: string;
}>;
export interface CfOptions {
    privateRoomFor?: (socket: AnySocket) => string | null;
}
export declare function registerCfSfuVoice(io: AnyServer, socket: AnySocket, opts?: CfOptions): void;
/** Take an account out of a room (its rights there changed); its phone joins again with what it may do now. */
export declare function cfEvict(io: AnyServer, room: string, identity: string): void;
/** For tests. */
export declare function _cfRooms(): Map<string, Map<string, Member>>;
export {};
//# sourceMappingURL=cfSfuVoice.d.ts.map