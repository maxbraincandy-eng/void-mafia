/**
 * The full moderator panel's two reads (events registered in modQuick.ts, behind its staff gate):
 *  - liveBoard:  who is online (by name) and every running table of every game;
 *  - playerCard: what the player card shows beside mod:get_player_detail.
 *
 * Stealth: a hidden person is left out of everything anybody else is shown. Closed (private) rooms and tables of every
 * game are shown to the owner only; other staff just see that somebody is "at a private table".
 */
import type { Server } from 'socket.io';
import type { PlayerProfile } from './types/index.js';
type AnyServer = Server<any, any, any, any>;
export interface BoardPerson {
    profileId: string | null;
    name: string;
    seat: number | null;
    watching: boolean;
    connected: boolean;
}
export interface BoardTable {
    key: string;
    kind: 'classic' | 'hosted' | 'table';
    game: string;
    title: string;
    emoji: string;
    /** Only classic and hosted tables can be acted on as a table (mod:* room events). */
    roomId: string | null;
    code: string | null;
    phase: string | null;
    paused: boolean;
    private: boolean;
    host?: string | null;
    day?: number | null;
    count: number;
    people: BoardPerson[];
}
export interface BoardOnline {
    id: string;
    username: string;
    publicId: number | null;
    level: number;
    avatarUrl: string | null;
    modLevel: string | null;
    where: string | null;
}
export declare function liveBoard(io: AnyServer, me: PlayerProfile): Promise<{
    online: BoardOnline[];
    onlineTotal: number;
    tables: BoardTable[];
}>;
export declare function playerCard(io: AnyServer, me: PlayerProfile, targetId: string): Promise<{
    online: boolean;
    where: string | null;
    roomKey: string | null;
    reports: {
        id: string;
        reporterName: string;
        reason: string;
        details: string;
        status: string;
        at: number;
    }[];
    history: {
        id: string;
        action: string;
        by: string;
        reason: string;
        duration: number | null;
        at: number;
    }[] | null;
}>;
export {};
//# sourceMappingURL=modConsole.d.ts.map