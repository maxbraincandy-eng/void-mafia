/**
 * «აქტიური მაგიდები» — every table that is live on this server, of every game, for the owner only.
 *
 *  - `owner:tables` {}                  → every table with its people, watched from where the games already keep them
 *  - `owner:table_close` {prefix, id}   → the table is closed: everybody at it is told and sent out
 *  (watching unseen is `owner:table_watch`, in ownerRooms.ts, beside the private-room pass it is built on)
 *
 * A NEW GAME MUST BE ADDED to TABLE_ADAPTERS below (liveTables.test.ts fails until it is).
 */
import type { Server, Socket } from 'socket.io';
type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;
export interface CloseDeps {
    closeClassic(roomId: string, reason: string): void;
}
export declare const CLOSED_TEXT = "\u10D0\u10D3\u10DB\u10D8\u10DC\u10D8\u10E1\u10E2\u10E0\u10D0\u10EA\u10D8\u10D0\u10DB \u10DB\u10D0\u10D2\u10D8\u10D3\u10D0 \u10D3\u10D0\u10EE\u10E3\u10E0\u10D0";
export interface TableAdapter {
    /** The game's event prefix: what the client knows the game by (and the watch pass is keyed with). */
    game: string;
    get(id: string): any;
    /** Is there a way to sit down and watch it (server and client)? */
    watch: boolean;
    /** Tell the table and take it away. `to` is every socket room of the table. */
    close(io: AnyServer, id: string, to: string[], deps: CloseDeps): void;
}
/** Keyed by the prefix of the game's socket rooms (`<prefix>:<tableId>`); classic mafia has its own rooms. */
export declare const TABLE_ADAPTERS: Record<string, TableAdapter>;
/** Socket rooms where people hang out without a table: listed, but not watched or closed from here. */
export declare const HANGOUT_ROOMS: Record<string, string>;
export type TableState = 'lobby' | 'playing' | 'over';
export interface LivePerson {
    name: string;
    connected: boolean;
    host?: boolean;
}
export interface LiveTable {
    prefix: string;
    game: string;
    id: string;
    title: string;
    emoji: string;
    code: string | null;
    name: string | null;
    host: string | null;
    players: LivePerson[];
    watchers: string[];
    private: boolean;
    state: TableState;
    since: number | null;
    watchable: boolean;
}
export interface LiveOther {
    kind: string;
    id: string;
    title: string;
    name: string | null;
    people: string[];
    closable: boolean;
    since: number | null;
}
export interface LiveTablesView {
    /** Humans seated (and connected) at tables that are playing / still in the lobby or on the results. */
    playing: number;
    waiting: number;
    watching: number;
    /** No game is under way: releasing interrupts nobody's game. */
    safe: boolean;
    tables: LiveTable[];
    others: LiveOther[];
    at: number;
}
/** When each socket room appeared, for "how long" (tables that keep no start time of their own). */
export declare function trackTableAges(io: AnyServer): void;
export declare function stateOf(m: any): TableState;
export declare function liveTables(io: AnyServer, viewerId: string): Promise<LiveTablesView>;
export declare function closeTable(io: AnyServer, prefix: string, id: string, deps: CloseDeps): {
    game: string;
    code: string | null;
};
export declare function registerLiveTables(io: AnyServer, socket: AnySocket, deps: CloseDeps): void;
export {};
//# sourceMappingURL=liveTables.d.ts.map