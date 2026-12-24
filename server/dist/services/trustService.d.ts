/**
 * ნდობა თუ ღალატი — the rooms, the rounds and the results.
 *
 * The rules are in trustCore.ts. This file is the table: who is in it, what phase it is in, and the clock that moves it
 * on. Two to twelve people sit; every round they are paired off, talk (the room's voice), and choose in secret. Nobody
 * sees another's choice before both have been opened. Watchers see the same and cannot choose.
 */
import { type Choice, type Persona, type Tally, type TrustSettings, ENGINE } from './trustCore.js';
import type { MatchRecord } from './trustStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 2;
export declare const INTRO_MS = 5000;
/** After the talk, a last moment to choose (the round goes on at once when everybody has). */
export declare const CHOOSE_MS = 10000;
export declare const REVEAL_MS = 6500;
/** Once everybody has chosen: this long to change a mind before the envelopes open. */
export declare const LOCK_MS = 3000;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "🤝", "🗡", "😇", "😈", "💔", "🤡"];
export declare const EMOTE_GAP_MS = 1200;
export type TrustStatus = 'lobby' | 'play' | 'results';
export type TrustPhase = 'intro' | 'talk' | 'choose' | 'reveal' | 'results';
export interface TrustPlayer extends Seat {
    left: boolean;
    persona?: Persona;
}
export interface TrustMatch extends Table<TrustPlayer> {
    id: string;
    code: string;
    status: TrustStatus;
    hostId: string;
    maxPlayers: number;
    settings: TrustSettings;
    /** Everybody who sat when it started. */
    seats: string[];
    /** The pairs of every round, made at the start. */
    plan: Array<{
        pairs: Array<[string, string]>;
        rest: string | null;
    }>;
    round: number;
    phase: TrustPhase;
    deadline: number;
    /** This round's choices, kept here until both of a pair are opened together. */
    choices: Map<string, Choice>;
    tallies: Record<string, Tally>;
    /** Every round, opened: who met whom, what they chose, what they took. */
    history: Array<{
        round: number;
        pot: number;
        rest: string | null;
        pairs: Array<{
            a: string;
            b: string;
            ca: Choice;
            cb: Choice;
            pa: number;
            pb: number;
        }>;
    }>;
    final: Array<{
        id: string;
        place: number;
    }> | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
    /** When each bot will choose this round. */
    botAt: Map<string, number>;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => TrustMatch | null;
export declare function getMatchByCode(code: string): TrustMatch | null;
export declare const isSpectator: (m: TrustMatch, userId: string) => boolean;
export declare function tableOf(userId: string): TrustMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): TrustMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: TrustMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: TrustMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): TrustMatch | null;
export declare function leaveMatch(matchId: string, userId: string): TrustMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: TrustMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): TrustMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: TrustPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): TrustMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface TrustListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: TrustStatus;
}
export interface TrustWatchItem extends TrustListItem {
    spectatorCount: number;
}
export declare const listMatches: () => TrustListItem[];
export declare const listWatchable: () => TrustWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = TrustMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: TrustMatch): string | null;
export declare function addBot(matchId: string, byUserId: string, rnd?: () => number): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: TrustMatch, now?: number): TickOut | null;
/** A player's secret choice for this round. It can be changed until the round is opened. */
export declare function choose(matchId: string, userId: string, c: unknown): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => TrustMatch[];
export interface TrustRow {
    id: string;
    name: string;
    points: number;
    trust: number | null;
    betrayals: number;
    betrayed: number;
    splits: number;
    steals: number;
    left: boolean;
}
export interface TrustState {
    id: string;
    code: string;
    status: TrustStatus;
    hostId: string;
    maxPlayers: number;
    settings: TrustSettings;
    phase: TrustPhase;
    left: number;
    round: number;
    rounds: number;
    pot: number;
    /** This round's pairs: who with whom, and whether each has chosen (never what). */
    pairs: Array<{
        a: string;
        aName: string;
        b: string;
        bName: string;
        aDone: boolean;
        bDone: boolean;
    }>;
    rest: string | null;
    restName: string | null;
    /** The round just opened (in "reveal"), and every one before. */
    last: null | {
        round: number;
        pot: number;
        pairs: Array<{
            a: string;
            aName: string;
            b: string;
            bName: string;
            ca: Choice;
            cb: Choice;
            pa: number;
            pb: number;
        }>;
    };
    /** The scores (always shown), and the trust record (only if the host allowed it, until the end). */
    table: TrustRow[];
    me: {
        playing: boolean;
        partner: string | null;
        partnerName: string | null;
        choice: Choice | null;
        partnerDone: boolean;
        resting: boolean;
    };
    final: null | {
        places: Array<TrustRow & {
            place: number;
        }>;
        winners: string[];
    };
    players: Array<{
        userId: string;
        nickname: string;
        bot: boolean;
        connected: boolean;
        left: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }>;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: TrustMatch, viewerUserId: string, now?: number): TrustState;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const trustVoiceRoom: (matchId: string) => string;
export declare const trustVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => TrustMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=trustService.d.ts.map