/**
 * A live meetup's room: who is on the stage, who listens, whose hand is up — and therefore who may speak, see and control.
 *
 * Pure and in memory (no database, no sockets), so every rule is one function that a test can call. eventSocket.ts is the only writer;
 * the voice lines (p2pVoice / cfSfuVoice, through routes/livekitRoutes.gameVoiceRights) ask `eventVoiceRights` here.
 */
export declare const EVENT_LIMITS: {
    /** listeners in one live room on the Cloudflare SFU (not load-tested beyond the message fan-out) */
    readonly sfuAudience: 150;
    /** everybody in one live room when voice is phone to phone: each speaker's phone sends its voice to every listener */
    readonly p2pTotal: 12;
    /** on the microphone at once, host and co-host included */
    readonly stageMax: 6;
    readonly camerasMax: 2;
    /** how many may watch one camera when the picture goes phone to phone */
    readonly p2pVideoViewers: 6;
    readonly slides: 20;
    readonly slideChars: 680000;
    readonly coverChars: 400000;
    /** a lost connection keeps its seat (and rights) this long */
    readonly memberGraceMs: 45000;
    /** a live event with neither host nor co-host online ends after this */
    readonly hostGraceMs: number;
    readonly chatKeep: 100;
};
export declare const EVENT_FIELDS: readonly ["medicine", "law", "tech", "psychology", "business", "art", "science", "philosophy", "cinema", "other"];
export type EventField = typeof EVENT_FIELDS[number];
export declare const EVENT_REACTIONS: readonly ["👏", "❤️", "🔥", "💡"];
export type EventRole = 'host' | 'cohost' | 'speaker' | 'listener';
export interface EventPerson {
    id: string;
    name: string;
    avatar: string;
    avatarUrl: string | null;
}
export interface LiveMember extends EventPerson {
    sockets: Set<string>;
    offlineAt: number | null;
    handAt: number | null;
    /** an invited guest on the microphone (host and co-host are on the stage without it) */
    stage: boolean;
    /** muted by the host: the server takes the microphone away */
    muted: boolean;
    /** the phone says its microphone is open (a picture of it only; rights are above) */
    micOn: boolean;
    camAllowed: boolean;
    camOn: boolean;
    staff: boolean;
    joinedAt: number;
}
export interface EventChatMsg {
    id: string;
    userId: string;
    name: string;
    avatar: string;
    avatarUrl: string | null;
    text: string;
    at: number;
}
export interface LiveRoom {
    id: string;
    hostId: string;
    cohostId: string | null;
    /** seats for listeners the host asked for (0: none asked, the transport's limit) */
    capacity: number;
    members: Map<string, LiveMember>;
    chat: EventChatMsg[];
    hostGoneAt: number | null;
    peak: number;
}
export type Rule = {
    ok: true;
} | {
    ok: false;
    error: string;
};
export declare const voiceRoomOf: (eventId: string) => string;
export declare const eventIdOfVoiceRoom: (room: string) => string | null;
export declare function getLiveRoom(eventId: string): LiveRoom | null;
export declare function liveRooms(): LiveRoom[];
export declare function openLiveRoom(init: {
    id: string;
    hostId: string;
    cohostId?: string | null;
    capacity?: number;
}, now?: number): LiveRoom;
export declare function closeLiveRoom(eventId: string): void;
export declare function _resetLiveRooms(): void;
export declare function roleOf(r: LiveRoom, id: string): EventRole;
/** host and co-host run the lecture: slides, questions, hands, stage. */
export declare function canControl(r: LiveRoom, id: string): boolean;
/** …and staff may also look after the room: remove, ban, delete messages, end. */
export declare function canModerate(r: LiveRoom, id: string, staff?: boolean): boolean;
export declare function canSpeak(r: LiveRoom, id: string): boolean;
export declare const audienceCount: (r: LiveRoom) => number;
export interface EnterOpts {
    socketId: string;
    staff?: boolean;
    p2p?: boolean;
    now?: number;
}
/** Come in (or back). Capacity counts listeners; host, co-host and staff are never turned away by the event's own capacity. */
export declare function enterRoom(r: LiveRoom, p: EventPerson, o: EnterOpts): Rule;
/** A connection dropped: the seat stays for the grace time. */
export declare function dropSocket(r: LiveRoom, id: string, socketId: string, now?: number): void;
export declare function leaveRoom(r: LiveRoom, id: string, now?: number): boolean;
/** Seats of connections that did not come back. */
export declare function sweepRoom(r: LiveRoom, now?: number): string[];
export declare const hostGoneTooLong: (r: LiveRoom, now?: number) => boolean;
export declare function raiseHand(r: LiveRoom, id: string, up: boolean, now?: number): Rule;
export declare const handQueue: (r: LiveRoom) => LiveMember[];
export declare const stageCount: (r: LiveRoom) => number;
/** The host brings somebody up. Only somebody who asked (a raised hand): nobody's microphone is opened unasked. */
export declare function acceptHand(r: LiveRoom, actor: string, target: string): Rule;
export declare function declineHand(r: LiveRoom, actor: string, target: string): Rule;
/** Back to the audience: the host's decision, or a guest stepping down. */
export declare function toAudience(r: LiveRoom, actor: string, target: string): Rule;
export declare function setMuted(r: LiveRoom, actor: string, target: string, muted: boolean): Rule;
export declare function setCohost(r: LiveRoom, actor: string, target: string | null): Rule;
/** May `actor` remove or ban `target` from this event? Never the host; the co-host only by the host or staff; staff only by staff. */
export declare function mayRemove(r: LiveRoom, actor: string, actorStaff: boolean, target: string, targetStaff: boolean): Rule;
export declare function allowCamera(r: LiveRoom, actor: string, target: string, allowed: boolean): Rule;
export declare const mayUseCamera: (r: LiveRoom, id: string) => boolean;
export declare function setCamera(r: LiveRoom, id: string, on: boolean): Rule;
/**
 * The voice line's question (null: not an event's room). Only somebody who is in the live room hears it; only the stage, not muted, is heard.
 * `identity` is the account id — p2p:join / cf:join check that it is the caller's own before asking.
 */
export declare function eventVoiceRights(room: string, identity: string): {
    canPublish: boolean;
    canListen: boolean;
} | null;
/** For voiceRoomMode: a meetup with more people than phone-to-phone can carry stays on the SFU whatever one phone says. */
export declare function mayGoP2P(voiceRoom: string, members: number): boolean;
//# sourceMappingURL=eventRoom.d.ts.map