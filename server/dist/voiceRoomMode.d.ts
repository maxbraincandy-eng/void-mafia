/**
 * Who decides how a voice ROOM travels: the SERVER, once per room — never a phone on its own.
 *
 * WHY: with the Cloudflare SFU on, a phone for which the SFU failed used to go phone-to-phone ALONE (p2p:join) while the others
 * stayed on the SFU (cf:join). The two live in different server rooms, so that phone and the others could never hear each other,
 * and nobody was told. Now the transport belongs to the room: it starts on the SFU (or phone-to-phone when the operator or the
 * circuit breaker says so), and when the SFU proves unusable for a PUBLISHER — or for several members — the whole room is moved to
 * phone-to-phone at once (`voice:mode` to every member) and stays there until it has been empty for a minute (no flapping).
 *
 * The master switch stays services/voiceModeConfig.ts: `p2p` and `livekit` are never touched (a room is then always that mode);
 * only while it is `cfsfu` do rooms have an entry here.
 *
 * Events (all small, kinds only — never SDP, ids' secrets or addresses):
 *   voice:room_mode {room}         → {ok, mode:'cfsfu'|'p2p'|'livekit', epoch}   what a phone asks at EVERY join (cheap: no Cloudflare call)
 *   voice:demote {room, why}       → {ok, mode, epoch}   a member says the SFU cannot be used (sender must be in that room, or have tried to join it
 *                                    a moment ago). A publisher's request moves the room; a listener's is only counted as trouble — except 'camera'.
 *   cf:trouble {kind}              (registered in cfSfuVoice.ts) a cf member reports trouble; see noteTrouble().
 *   voice:mode {room,mode,epoch,reason}   server → every member of the room, in BOTH the cf and the p2p registries.
 *   owner:voice_overview           → {ok, data}   owner only: the rooms, their transport, trouble, demotions, breaker state.
 *
 * Trouble accounting (noteTrouble) — a room is moved to phone-to-phone when
 *   (a) a PUBLISHER reports a fatal kind (fallback, setup, join-api, join-timeout, push-*, recover-exhausted, unsupported), or
 *   (b) two distinct members report trouble within 60 s, or
 *   (c) six trouble events are reported within 60 s and at least one of them is a publisher's.
 * A listener-only phone (spectator, dead) ALONE never moves a room, however often it reports: it keeps retrying the SFU.
 *
 * Circuit breaker (services/cfApiHealth.ts): when the Cloudflare API is failing, rooms that do not exist yet START phone-to-phone for 3 minutes.
 * VOICE_P2P_PREFIXES="bnk_,one_" (comma list): rooms whose name starts with one of them start phone-to-phone.
 */
import type { Server, Socket } from 'socket.io';
import { type VoiceModeName } from './services/voiceModeConfig.js';
import { cfApiStats } from './services/cfApiHealth.js';
type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;
export type RoomTransport = 'cfsfu' | 'p2p';
export interface RoomModeInfo {
    mode: VoiceModeName;
    epoch: number;
    since: number;
    reason: string;
}
export declare const VOICE_ROOM_LIMITS: {
    /** trouble counts for this long (b, c) */
    readonly troubleWindowMs: 60000;
    /** (b) */ readonly distinctMembers: 2;
    /** (c) */ readonly eventsInWindow: 6;
    /** an entry is forgotten after the room has been empty (cf AND p2p) this long */
    readonly emptyTtlMs: 60000;
    /** the owner's overview shows trouble from this far back */
    readonly historyMs: number;
    /** a member's identical report within this gap is the same incident */
    readonly sameKindGapMs: 3000;
    /** a member's reports beyond this many per window are ignored */
    readonly perMemberPerWindow: 20;
    /** a phone that tried to join a room may ask to move it for this long */
    readonly attemptTtlMs: 60000;
    readonly maxEntries: 5000;
};
/** Kinds of trouble that mean "this phone cannot use the SFU": from a publisher they move the room at once. */
export declare const FATAL_KINDS: ReadonlySet<string>;
export interface VoiceMember {
    sid: string;
    publish: boolean;
    hidden?: boolean; /** one phone page, across socket reconnects (cf: the page id, else the account) */
    who?: string;
}
export interface VoiceMemberSource {
    rooms(): string[];
    members(room: string): VoiceMember[];
}
/** Returns a function that takes the source away again (tests). */
export declare function registerVoiceMemberSource(name: string, s: VoiceMemberSource): () => void;
/** Everybody in the room, in either registry (a socket in both counts once). */
export declare function roomMembers(room: string): Array<VoiceMember & {
    via: string[];
}>;
interface TroubleEvent {
    at: number;
    sid: string;
    who: string;
    kind: string;
    pub: boolean;
}
interface Entry {
    mode: RoomTransport;
    epoch: number;
    since: number;
    reason: string;
    emptySince: number | null;
    events: TroubleEvent[];
}
/** Called after a room has been moved to phone-to-phone (cfSfuVoice.ts nudges members of older builds that do not understand `voice:mode`). */
export declare function onRoomDemoted(fn: (io: AnyServer, room: string, epoch: number) => void): () => void;
/**
 * The transport of a room. Outside `cfsfu` mode that is the master switch's (epoch 0). In `cfsfu` mode a room has an entry:
 * `create` makes one (first ask / first join), otherwise an unknown room is only PEEKED at (what a new room would get).
 */
export declare function roomMode(room: string, o?: {
    create?: boolean;
    now?: number;
}): RoomModeInfo;
export declare function registerDemoteGuard(fn: (room: string, members: number) => boolean): void;
/** Move the whole room to phone-to-phone: sticky until the room has been empty for a minute. True when this call did it (false: already so). */
export declare function demoteRoom(io: AnyServer, room: string, reason: string, now?: number): boolean;
/**
 * A phone (or the server itself, seeing Cloudflare fail) reports trouble with the SFU in `room`. Returns true when this report moved the room.
 * `kind`: short letters/digits/dashes. `isPublisher`: the reporter speaks in this room (a listener-only phone is never enough on its own).
 */
export declare function noteTrouble(io: AnyServer, room: string, sid: string, kind: string, isPublisher: boolean, now?: number): boolean;
/** Forget the rooms that have been empty (in every registry) for a minute. Returns how many entries went. */
export declare function sweepVoiceRooms(now?: number): number;
/** `who`: the phone's page id / account — the same key its membership will carry, so "one phone" stays one whether its join worked or not. */
export declare function noteJoinAttempt(sid: string, room: string, publish: boolean, who?: string, now?: number): void;
/** A small per-socket rate limiter: `ok()` is false when more than `max` calls came within `windowMs`. */
export declare function makeLimiter(max: number, windowMs: number): (now?: number) => boolean;
export interface VoiceOverview {
    at: number;
    globalMode: VoiceModeName;
    p2pPrefixes: string[];
    breaker: ReturnType<typeof cfApiStats>['breaker'] & {
        rules: string;
    };
    cfApi: ReturnType<typeof cfApiStats>['last50'];
    cfRecentFailures: ReturnType<typeof cfApiStats>['recentFailures'];
    demotionsToday: number;
    demotions24h: number;
    recentDemotions: Array<{
        ageSec: number;
        room: string;
        reason: string;
    }>;
    rooms: Array<{
        room: string;
        transport: VoiceModeName;
        epoch: number;
        sinceSec: number;
        reason: string;
        cf: number;
        p2p: number;
        publishers: number;
        listeners: number;
        trouble: Array<{
            kind: string;
            ageSec: number;
            publisher: boolean;
        }>;
        troubleCount: number;
    }>;
}
export declare function voiceOverview(now?: number): VoiceOverview;
export interface VoiceRoomModeOptions {
    isOwner?: (profileId: string | null | undefined) => Promise<boolean>;
}
export declare function registerVoiceRoomMode(io: AnyServer, socket: AnySocket, opts?: VoiceRoomModeOptions): void;
/** For tests. `all` also forgets the member sources and hooks the cf / p2p files registered when they were loaded. */
export declare function _resetVoiceRoomMode(all?: boolean): void;
export declare function _voiceRoomEntries(): Map<string, Entry>;
export {};
//# sourceMappingURL=voiceRoomMode.d.ts.map