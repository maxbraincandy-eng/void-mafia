/**
 * Live meetups over sockets: the list and the form, the live room (stage, hands, chat, questions, slides, reactions), the reminders.
 *
 * Its own file, with what it needs from the rest of the app handed in, so the tests run the same handlers production runs.
 * The rules are in services/eventRoom.ts, the database in services/eventService.ts, the camera in eventVideo.ts.
 */
import type { Server, Socket } from 'socket.io';
import * as db from './services/eventService.js';
import { type LiveRoom } from './services/eventRoom.js';
type AnyServer = Pick<Server, 'emit' | 'to' | 'socketsLeave'>;
type AnySocket = Pick<Socket, 'join' | 'leave' | 'on' | 'emit' | 'id' | 'connected'> & {
    data: any;
};
export interface EventDeps {
    ok: (data: unknown) => unknown;
    err: (message: string) => unknown;
    /** the in-app notification (row + socket) and the web push */
    notify: (userId: string, type: string, title: string, body: string, link: string) => Promise<void>;
    followerIds: (userId: string) => Promise<string[]>;
    /** a feed ban or a mute: why this account may not write or speak, or null */
    silencedBecause: (userId: string) => Promise<string | null>;
    blockedText: (userId: string, text: string) => boolean;
    report: (r: {
        reporterId: string;
        reportedId: string;
        reason: string;
        details: string;
        evidence: Array<{
            at: number;
            name: string;
            text: string;
            isTarget: boolean;
        }>;
    }) => Promise<void>;
    /** take an account out of a voice room, on every transport */
    evictVoice: (voiceRoom: string, identity: string) => void;
    videoMode: () => 'sfu' | 'p2p';
    /** is this voice room going phone to phone (then far fewer people fit) */
    voiceP2P: (voiceRoom: string) => boolean;
    /** the owner watching unseen: not listed, not counted */
    unseen: (userId: string) => boolean;
}
export declare function snapshot(r: LiveRoom, deps: Pick<EventDeps, 'videoMode' | 'voiceP2P' | 'unseen'>): {
    id: string;
    title: string;
    startedAt: number | null;
    durationMin: number;
    hostId: string;
    cohostId: string | null;
    stage: {
        role: import("./services/eventRoom.js").EventRole;
        muted: boolean;
        micOn: boolean;
        camOn: boolean;
        camAllowed: boolean;
        online: boolean;
        id: string;
        name: string;
        avatar: string;
        avatarUrl: string | null;
    }[];
    hands: {
        id: string;
        name: string;
        avatar: string;
        avatarUrl: string | null;
    }[];
    audience: {
        id: string;
        name: string;
        avatar: string;
        avatarUrl: string | null;
    }[];
    audienceCount: number;
    slides: db.EventSlide[];
    slide: number;
    pinned: string;
    cams: {
        userId: string;
        ready: boolean;
    }[];
    video: "p2p" | "sfu";
    p2pVoice: boolean;
    peak: number;
};
/** The end, whoever says it (the speaker, staff, or the clock). Once. */
export declare function finishEvent(io: AnyServer, deps: EventDeps, id: string): Promise<boolean>;
/** Reminders, seats of the lost, speakers who did not come back, lectures left running. */
export declare function runEventTick(io: AnyServer, deps: EventDeps, now?: number): Promise<void>;
/** The official New Year night: written once, and on air at its time. */
export declare function runNewYearParty(io: AnyServer, now?: number): Promise<void>;
export declare function startEventScheduler(io: AnyServer, deps: EventDeps, everyMs?: number): () => void;
export declare function registerEventHandlers(io: AnyServer, socket: AnySocket, deps: EventDeps): void;
export declare function _resetEventSocket(): void;
export {};
//# sourceMappingURL=eventSocket.d.ts.map