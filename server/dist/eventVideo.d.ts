/**
 * A meetup's camera. The voice stays where it is (cfSfuVoice / p2pVoice): the picture has lines of its own, so turning a camera on never
 * moves or drops the sound.
 *
 *   sfu  (Cloudflare configured): the speaker pushes ONE video track, each viewer pulls it — the speaker's phone uploads once.
 *   p2p  (no SFU): the speaker's phone sends a copy to each viewer, so at most EVENT_LIMITS.p2pVideoViewers may watch.
 *
 * Who may publish is eventRoom.setCamera's answer, asked here on every push and every handshake; a viewer can only pull or answer.
 */
import type { Socket } from 'socket.io';
import { type LiveRoom } from './services/eventRoom.js';
type AnySocket = Pick<Socket, 'id' | 'on'> & {
    data: any;
};
export declare function camsOf(eventId: string): Array<{
    userId: string;
    ready: boolean;
}>;
export declare function closeCam(eventId: string, userId: string): void;
export declare function closeCams(eventId: string): void;
export declare function dropViewer(eventId: string, userId: string): void;
/** After a rule changed: cameras of people who may not have one any more are closed. */
export declare function pruneCams(r: LiveRoom): void;
export declare function _resetEventVideo(): void;
export interface VideoCtx {
    ok: (data: unknown) => unknown;
    err: (message: string) => unknown;
    videoMode: () => 'sfu' | 'p2p';
    /** tell the room that a camera came or went */
    changed: (eventId: string) => void;
    /** send to every connection of an account that is in the event */
    toUser: (eventId: string, userId: string, event: string, payload: unknown) => void;
}
export declare function registerEventVideo(socket: AnySocket, ctx: VideoCtx): void;
export {};
//# sourceMappingURL=eventVideo.d.ts.map