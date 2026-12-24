/**
 * Voice without a voice server: the phones send their audio to each other directly (WebRTC, peer to peer), and this
 * file only introduces them — who is in which voice room, and the handshake messages between two of them. No audio
 * ever passes through here, so it costs nothing.
 *
 * It stands in for LiveKit while the LiveKit project has no minutes left (see routes/livekitRoutes.ts, `voiceMode`).
 * The rules of who may speak are the same as LiveKit's tokens: a game decides for its own room (gameVoiceRights), a
 * room private to part of a table (a colon in its name) is opened only to whom the caller says it is for.
 *
 * Peer to peer is fine for a table of a few people and becomes heavy past ten or so speakers (every phone sends its
 * voice to every other); that is the price of free.
 */
import type { Server, Socket } from 'socket.io';
type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;
/** `hidden`: an owner/admin watching unseen — the others' headcount must not include them (lib/stealth.ts). `pid` is the account, which stealth keys on. */
interface Member {
    identity: string;
    publish: boolean;
    hidden?: boolean;
    pid?: string;
}
/**
 * `mod:set_watch_hidden` can come after the phone has already joined the voice room (the choice is asked when somebody sits
 * down to watch): tell the others about the change now, so the headcount does not wait for the next join.
 */
export declare function refreshP2PHidden(io: AnyServer, pid: string): void;
/** Who is in a room phone-to-phone (for voiceRoomMode.ts: which rooms are empty, whom to tell when a room moves). */
export declare function p2pRoomMembers(room: string): Array<{
    sid: string;
    publish: boolean;
    hidden: boolean;
    who: string;
}>;
export interface P2POptions {
    /** The private room (`<id>::mafia`, …) this socket may enter right now, if any. */
    privateRoomFor?: (socket: AnySocket) => string | null;
}
export declare function registerP2PVoice(io: AnyServer, socket: AnySocket, opts?: P2POptions): void;
/** Take an account out of a room (its rights there changed); its phone joins again with what it may do now. */
export declare function p2pEvict(io: AnyServer, room: string, identity: string): void;
/** For tests. */
export declare function _p2pRooms(): Map<string, Map<string, Member>>;
export {};
//# sourceMappingURL=p2pVoice.d.ts.map