/**
 * მაფიის აუქციონი — the rooms, the captains, the auction, the rounds and the results.
 *
 * The rules are in aucCore.ts; the strengths are in aucStats.ts (and are only ever looked at here). This file is the table:
 * who is in it, what phase it is in, and the clock that moves it on. A room is a state with deadlines; nothing is played
 * in real time except the reaction test, where a phone's tap is compared with the moment "now!" was shown.
 *
 * Two to twelve people sit; computer players fill the seats up to eight (or to the next four). A quarter of the seats are
 * captains, chosen at random from the people. Watchers see the same and cannot bid or tap. Nobody sees a strength number,
 * and nobody sees the points until the end.
 */
import { type AuctionState, COINS, TEAM_SIZE, ENGINE, teamResults, LOT_FIRST_MS } from './aucCore.js';
import type { MatchRecord } from './aucStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 2;
export declare const INTRO_MS = 6000;
export declare const HANDOUT_MS = 2500;
export declare const REVEAL_MS = 2500;
export declare const WAIT_MIN_MS = 1500;
export declare const WAIT_SPREAD_MS = 2000;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "😱", "💰", "👑", "🤯", "🤝"];
export declare const EMOTE_GAP_MS = 1200;
export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'wait' | 'go' | 'reveal' | 'results';
export interface AucPlayer extends Seat {
    /** Strength (1–10): kept here, sent to nobody. */
    strength: number;
    left: boolean;
}
export interface AucBot {
    id: string;
    nickname: string;
    strength: number;
}
export interface AucMatch extends Table<AucPlayer> {
    id: string;
    code: string;
    status: AucStatus;
    hostId: string;
    maxPlayers: number;
    bots: AucBot[];
    /** Everybody on the table, humans and computer players, in seat order. */
    seatIds: string[];
    captains: string[];
    auction: AuctionState | null;
    phase: AucPhase;
    /** When the phase ends (ms). */
    deadline: number;
    /** The reaction test: which round (1…ROUNDS), when "now!" was shown, what each seat did, and whether every seat has tapped. */
    round: number;
    goAt: number;
    taps: Map<string, {
        ms: number | null;
        falseStart: boolean;
    }>;
    botRolls: Map<string, number>;
    /** Points as they come in, by seat; shown only at the end. */
    points: Record<string, number>;
    /** Each seat's points by round (for the best buy, the awards). */
    lastRound: Record<string, number> | null;
    winners: string[];
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
    /** What the room knows about the auction's end: the captains and their teams, for the results. */
    finalTeams: ReturnType<typeof teamResults> | null;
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
/**
 * The host starts. `strengths` is what the list says of each person (by user id); anybody not on it is in the middle.
 * Computer players fill the room to eight (or to the next four); a quarter of the seats are captains, drawn from the people.
 */
export declare function startMatch(matchId: string, byUserId: string, strengths: Map<string, number>, now?: number): Done;
export interface TickOut {
    changed: boolean;
    closed?: boolean;
}
/** Moves the room on by the clock. Null when nothing happened. */
export declare function advance(m: AucMatch, now?: number): TickOut | null;
/** A captain's bid on the lot in front. */
export declare function bid(matchId: string, userId: string, amount: unknown, now?: number): Done;
/** A phone's tap in the reaction test: before "now!" it is a false start; after, it is the time it took. */
export declare function tap(matchId: string, userId: string, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => AucMatch[];
export interface AucSeatView {
    id: string;
    name: string;
    bot: boolean;
    captain: boolean;
    team: string | null;
    done: boolean;
}
export interface AucTeamView {
    captain: string;
    captainName: string;
    members: Array<{
        id: string;
        name: string;
        price: number;
    }>;
    coins: number;
    places: number;
}
export interface AucState {
    id: string;
    code: string;
    status: AucStatus;
    hostId: string;
    maxPlayers: number;
    phase: AucPhase;
    /** Milliseconds left in the phase, as of the moment this was made. */
    left: number;
    round: number;
    rounds: number;
    seats: AucSeatView[];
    teams: AucTeamView[];
    lot: {
        seat: string;
        name: string;
        price: number;
        leader: string | null;
        leaderName: string | null;
        endsAt: number;
    } | null;
    /** This viewer: whether they can bid, the most they can bid, and their own place in the test. */
    me: {
        captain: boolean;
        canBid: boolean;
        maxBid: number;
        minBid: number;
        team: string | null;
        tapped: boolean;
        falseStart: boolean;
        myMs: number | null;
    };
    /** The reaction test: the room's own "now" for a phone, once shown. */
    goAt: number;
    /** After the end: points by seat, the teams and the winners. */
    final: null | {
        teams: Array<{
            captain: string;
            captainName: string;
            members: string[];
            points: number;
            spent: number;
        }>;
        winners: string[];
        points: Record<string, number>;
    };
    players: Array<{
        userId: string;
        nickname: string;
        connected: boolean;
        left: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        captain: boolean;
    }>;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    serverNow: number;
    engine: number;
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
export { LOT_FIRST_MS, COINS, TEAM_SIZE };
//# sourceMappingURL=aucService.d.ts.map