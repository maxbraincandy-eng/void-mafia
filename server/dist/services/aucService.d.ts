/**
 * მაფიის აუქციონი — the rooms, the auction and the results.
 *
 * The rules are in aucCore.ts; the list (names and strengths) is in aucStats.ts, and is handed to a room when it starts.
 * This file is the table: who is in it, what phase it is in, and the clock that moves it on.
 *
 * Two to twelve people sit, and every one of them is a captain. No computer players. The lots are players from the
 * owner's list; nobody sees a strength, nor a team's sum — only who came first, second and so on. Watchers see the same
 * and cannot bid.
 */
import { type AuctionState, type PoolEntry, type TeamResult, COINS, TEAM_SIZE, ENGINE, LOT_FIRST_MS, LOT_AFTER_BID_MS } from './aucCore.js';
import type { MatchRecord } from './aucStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 2;
export declare const INTRO_MS = 5000;
/** The pause after a lot is sold (or set aside), so that everybody sees who got it. */
export declare const SOLD_GAP_MS = 2200;
export declare const HANDOUT_MS = 3000;
/** The drum roll before the places. */
export declare const REVEAL_MS = 4000;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "😱", "💰", "👑", "🤯", "🤝"];
export declare const EMOTE_GAP_MS = 1200;
export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'reveal' | 'results';
export interface AucPlayer extends Seat {
    left: boolean;
}
export interface AucMatch extends Table<AucPlayer> {
    id: string;
    code: string;
    status: AucStatus;
    hostId: string;
    maxPlayers: number;
    /** Everybody who sat when it started, in seat order. */
    captains: string[];
    /** The lots of this match, by id: a name and its strength. The strength never leaves this file but for the sum. */
    lots: Map<string, PoolEntry>;
    auction: AuctionState | null;
    phase: AucPhase;
    /** When the phase (or the pause between lots) ends (ms). */
    deadline: number;
    /** The last lot to go, for the moment between lots. */
    lastSale: {
        lot: string;
        captain: string | null;
        price: number;
    } | null;
    /** When the next lot comes up (between lots), or 0. */
    nextLotAt: number;
    handedOut: Array<{
        lot: string;
        captain: string;
    }>;
    final: {
        teams: TeamResult[];
        winners: string[];
    } | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
/** For tests: the room's dice. */
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => AucMatch | null;
export declare function getMatchByCode(code: string): AucMatch | null;
export declare const isSpectator: (m: AucMatch, userId: string) => boolean;
export declare function tableOf(userId: string): AucMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): AucMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: AucMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: AucMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): AucMatch | null;
export declare function leaveMatch(matchId: string, userId: string): AucMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: AucMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): AucMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: AucPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): AucMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface AucListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: AucStatus;
}
export interface AucWatchItem extends AucListItem {
    spectatorCount: number;
}
export declare const listMatches: () => AucListItem[];
export declare const listWatchable: () => AucWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = AucMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: AucMatch): string | null;
/** The host starts. `pool` is the owner's list: every lot of the match comes from it. Everybody sitting is a captain. */
export declare function startMatch(matchId: string, byUserId: string, pool: PoolEntry[], now?: number): Done;
export interface TickOut {
    changed: boolean;
}
/** Moves the room on by the clock. Null when nothing happened. */
export declare function advance(m: AucMatch, now?: number): TickOut | null;
/** A captain's bid on the lot in front. */
export declare function bid(matchId: string, userId: string, amount: unknown, now?: number): Done;
/** A captain will not bid on the lot in front. When everybody who could has passed, it ends at once. */
export declare function passBid(matchId: string, userId: string): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => AucMatch[];
export interface AucTeamView {
    captain: string;
    captainName: string;
    coins: number;
    places: number;
    left: boolean;
    members: Array<{
        id: string;
        name: string;
        price: number;
    }>;
}
export interface AucState {
    id: string;
    code: string;
    status: AucStatus;
    hostId: string;
    maxPlayers: number;
    phase: AucPhase;
    /** Milliseconds left in the phase (or the lot, or the pause), as of the moment this was made. */
    left: number;
    teams: AucTeamView[];
    lot: {
        id: string;
        name: string;
        price: number;
        leader: string | null;
        leaderName: string | null;
        number: number;
        fresh: boolean;
        passed: string[];
    } | null;
    /** The lot that has just gone, between lots. */
    lastSale: {
        name: string;
        captain: string | null;
        captainName: string | null;
        price: number;
    } | null;
    /** How many players are on the list for this match, and how many have been up. */
    poolSize: number;
    shown: number;
    handedOut: Array<{
        name: string;
        captainName: string;
    }>;
    /** This viewer: whether they can bid, from what, up to what; whether they have passed. */
    me: {
        captain: boolean;
        canBid: boolean;
        canPass: boolean;
        passed: boolean;
        maxBid: number;
        minBid: number;
        coins: number;
        places: number;
    };
    /** After the end: the places (and only the places). */
    final: null | {
        teams: Array<{
            captain: string;
            captainName: string;
            place: number;
            spent: number;
            members: Array<{
                name: string;
                price: number;
            }>;
        }>;
        winners: string[];
    };
    players: Array<{
        userId: string;
        nickname: string;
        connected: boolean;
        left: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }>;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    serverNow: number;
    engine: number;
    coins: number;
    teamSize: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: AucMatch, viewerUserId: string, now?: number): AucState;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const aucVoiceRoom: (matchId: string) => string;
export declare const aucVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export { LOT_FIRST_MS, LOT_AFTER_BID_MS, COINS, TEAM_SIZE };
//# sourceMappingURL=aucService.d.ts.map