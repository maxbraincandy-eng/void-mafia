/**
 * ლუდო — the rooms, the turns and the clock. The rules are in lkCore.ts; this file is the table: who sits where, whose
 * turn it is, what the server does when somebody is slow, and what each screen is told.
 *
 * Two to four seats (people, or bots the host adds). The dice are rolled HERE. A person who is slow has the dice rolled
 * and the best move played for them; three times in a row puts them on autopilot until they take the seat back. A person
 * who walks out of a game in progress leaves a seat that plays on by itself, so the table does not fall apart.
 */
import { type Color, type Game, type Settings, type Capture, ENGINE } from './lkCore.js';
import type { MatchRecord } from './lkStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 4;
export declare const MIN_PLAYERS = 2;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "😍", "😎", "😡", "😭", "🤡"];
export declare const EMOTE_GAP_MS = 1200;
/** The dice tumble on the screens this long before the result counts. */
export declare const TUMBLE_MS = 750;
/** One lone legal move is played for the player after this. */
export declare const AUTO_SINGLE_MS = 1100;
/** A roll with nothing to move (or a forfeit) is shown this long, then the turn passes. */
export declare const PASS_MS = 1500;
export declare const INTRO_MS = 2200;
export declare const STRIKES_FOR_AUTO = 3;
export declare const BOT_NAMES: string[];
export type LkStatus = 'lobby' | 'play' | 'results';
export type LkPhase = 'roll' | 'move';
export interface LkSeat extends Seat {
    color: Color;
    bot: boolean;
    level: 'easy' | 'normal';
    left: boolean;
    auto: boolean;
    strikes: number;
}
export interface LastEvent {
    seq: number;
    kind: 'roll' | 'move' | 'pass' | 'forfeit';
    color: Color;
    dice: number | null;
    piece: number | null;
    from: number | null;
    to: number | null;
    captured: Capture[];
    home: boolean;
    extra: boolean;
    place: number | null;
}
export interface LkMatch extends Table<LkSeat> {
    id: string;
    code: string;
    status: LkStatus;
    hostId: string;
    settings: Settings;
    game: Game | null;
    phase: LkPhase;
    /** A roll that could not be played (nothing to move, or three sixes): the turn passes at `actAt`. */
    dead: boolean;
    /** The server's own move: a bot, an autopilot, a lone legal move, a pass. */
    actAt: number | null;
    /** When a person's turn runs out. */
    deadline: number;
    turnTotal: number;
    rollSeq: number;
    evSeq: number;
    last: LastEvent | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
    results: LkResultRow[] | null;
}
export interface LkResultRow {
    userId: string;
    nickname: string;
    color: Color;
    place: number;
    captures: number;
    home: number;
    lost: number;
    sixes: number;
    bot: boolean;
    left: boolean;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare function _setDice(fn: (() => number) | null): void;
export declare const isBot: (p: LkSeat) => boolean;
/** Plays itself: a bot, a seat somebody walked out of, an autopilot, or a person whose phone is off. */
export declare const drives: (p: LkSeat) => boolean;
export declare const getMatch: (id: string) => LkMatch | null;
export declare function getMatchByCode(code: string): LkMatch | null;
export declare const isSpectator: (m: LkMatch, userId: string) => boolean;
export declare function tableOf(userId: string): LkMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): LkMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: LkMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: LkMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): LkMatch | null;
export declare function leaveMatch(matchId: string, userId: string, now?: number): LkMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: LkMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): LkMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: LkSeat;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): LkMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface LkListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: LkStatus;
}
export interface LkWatchItem extends LkListItem {
    spectatorCount: number;
}
export declare const listMatches: () => LkListItem[];
export declare const listWatchable: () => LkWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = LkMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: LkMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** The host ends the game: everybody is back in the lobby, the seats as they were (those who had left are gone). */
export declare function terminate(matchId: string, byUserId: string): Done;
/** After a game: back to the lobby (seats kept) — the host's "stay in the room". */
export declare function backToLobby(matchId: string, byUserId: string): Done;
/** Another game with the same table: straight in if it can start. */
export declare function rematch(matchId: string, byUserId: string, now?: number): Done & {
    started?: boolean;
};
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: LkMatch, now?: number): TickOut | null;
export declare function rollAction(matchId: string, userId: string, now?: number): Done;
export declare function moveAction(matchId: string, userId: string, piece: unknown, now?: number): Done;
/** Autopilot on or off for oneself. */
export declare function setAuto(matchId: string, userId: string, on: boolean): Done;
export declare const activeMatches: () => LkMatch[];
export interface LkSeatView {
    userId: string;
    nickname: string;
    color: Color;
    bot: boolean;
    level: 'easy' | 'normal';
    left: boolean;
    auto: boolean;
    connected: boolean;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    pieces: number[];
    place: number | null;
    home: number;
    captures: number;
    lost: number;
}
export interface LkState {
    id: string;
    code: string;
    status: LkStatus;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    seats: LkSeatView[];
    game: null | {
        turn: Color;
        phase: LkPhase;
        dice: number | null;
        rollSeq: number;
        legal: number[];
        dead: boolean;
        sixes: number;
        /** Milliseconds left of the person's turn (0 for a seat the server plays). */
        left: number;
        total: number;
        server: boolean;
        last: LastEvent | null;
    };
    results: LkResultRow[] | null;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
    myColor: Color | null;
}
export declare function stateFor(m: LkMatch, viewerUserId: string, now?: number): LkState;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const lkVoiceRoom: (matchId: string) => string;
export declare const lkVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => LkMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=lkService.d.ts.map