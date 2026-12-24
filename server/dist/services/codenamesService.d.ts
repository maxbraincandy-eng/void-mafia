import { type Who, type Seat, type Table, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };
export type CnStatus = 'waiting' | 'play' | 'finished';
export type CnColor = 0 | 1 | 2 | 3;
export interface CnPlayer extends Seat {
    seat: number;
    team: 0 | 1;
    isSpymaster: boolean;
}
export interface CnCard {
    word: string;
    color: CnColor;
    revealed: boolean;
}
export interface CnLogEntry {
    kind: 'clue' | 'guess' | 'pass' | 'end';
    team: 0 | 1;
    text: string;
}
export interface CnMatch extends Table<CnPlayer> {
    id: string;
    code: string;
    status: CnStatus;
    hostId: string;
    maxPlayers: number;
    players: CnPlayer[];
    board: CnCard[];
    startingTeam: 0 | 1;
    turnTeam: 0 | 1;
    clue: {
        word: string;
        number: number;
    } | null;
    guessesLeft: number;
    remaining: [number, number];
    winner: 0 | 1 | null;
    assassinFired: boolean;
    dissolved: boolean;
    log: CnLogEntry[];
    createdAt: number;
}
export interface CnPublicCard {
    word: string;
    revealed: boolean;
    color: CnColor | null;
}
export interface CnPublicState {
    id: string;
    code: string;
    status: CnStatus;
    hostId: string;
    maxPlayers: number;
    players: {
        userId: string;
        nickname: string;
        seat: number;
        connected: boolean;
        team: 0 | 1;
        isSpymaster: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    board: CnPublicCard[];
    startingTeam: 0 | 1;
    turnTeam: 0 | 1;
    clue: {
        word: string;
        number: number;
    } | null;
    guessesLeft: number;
    remaining: [number, number];
    winner: 0 | 1 | null;
    assassinFired: boolean;
    dissolved: boolean;
    log: CnLogEntry[];
    myTeam: 0 | 1 | null;
    amSpymaster: boolean;
    /** The viewer is watching, not playing. */
    amSpectator: boolean;
    /** The viewer may remove people from this table: they are the host, or staff. */
    canModerate: boolean;
    myUserId: string;
}
export interface CnListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: CnStatus;
}
/** A table that can be watched: still in its lobby or being played. */
export interface CnWatchItem extends CnListItem {
    spectatorCount: number;
}
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts: {
    maxPlayers?: number;
}, who?: Who): CnMatch;
export declare function getMatch(id: string): CnMatch | null;
export declare function getMatchByCode(code: string): CnMatch | null;
export declare function getMatchForSocket(socketId: string): CnMatch | null;
export declare function isSpectator(m: CnMatch, userId: string): boolean;
export declare function listMatches(): CnListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): CnWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: CnMatch;
    isNew: boolean;
} | null;
/**
 * Watch a table — in the lobby or in play, never one that has finished. A watcher sees exactly what an
 * operative sees: the words, and the colours of the cards already turned over. Never the key.
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: CnMatch;
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): CnMatch | null;
export declare function switchTeam(matchId: string, userId: string): CnMatch | null;
export declare function setSpymaster(matchId: string, userId: string): CnMatch | null;
export declare function leaveMatch(matchId: string, userId: string): CnMatch | null;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): CnMatch | null;
/**
 * Remove someone from the table. The host may, and so may staff at the table. A host can be removed too
 * (by staff), and the table passes on. The person removed cannot sit back down at this table.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: CnMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): CnMatch | null;
/** "Wake up": players only, never oneself, once every few seconds per pair. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: CnPlayer;
} | 'cooldown' | null;
/** Re-attach a player or a watcher who came back on a new socket. See liesService.resumeForUser. */
export declare function resumeForUser(userId: string, socketId: string): CnMatch | null;
export declare function disconnectSocket(socketId: string): string | null;
export declare function startMatch(matchId: string, byUserId: string): CnMatch | null;
export declare function giveClue(matchId: string, userId: string, word: string, number: number): CnMatch | null;
export declare function guessCard(matchId: string, userId: string, index: number): CnMatch | null;
export declare function passTurn(matchId: string, userId: string): CnMatch | null;
export declare function rematch(matchId: string, byUserId: string): CnMatch | null;
export declare function getSafeState(m: CnMatch, viewerUserId: string): CnPublicState;
/** The voice room of a match is named after it — the client (`codenames_<matchId>`) and the token route both rely on this. */
export declare const codenamesVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in a match's voice room: the players. A watcher, or anybody else who knows the id, only
 * listens. Null for a room that is not a Codenames one.
 */
export declare const codenamesVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => CnMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=codenamesService.d.ts.map