/**
 * გამოიცანი მოთამაშე — the rooms, the turns, the clues and the guesses.
 *
 * The rules are in guessCore.ts; the names come from the auction's list (aucStats.loadPool), handed to a room when it
 * starts. Two teams; on a team's turn its describer sees a name and gives clues (or talks), the others guess. Only the
 * describer sees the name (and watchers, who cannot play); the other team sees the clues and the guesses, and may
 * steal a name given up on.
 */
import { type GuessSettings, ENGINE } from './guessCore.js';
import type { MatchRecord } from './guessStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 4;
export declare const READY_MS = 5000;
export declare const STEAL_MS = 12000;
export declare const MAX_TURNS = 30;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "🤯", "🤦", "🕵️", "🎯", "🤡"];
export declare const EMOTE_GAP_MS = 1200;
export type GuessStatus = 'lobby' | 'play' | 'results';
export type GuessPhase = 'ready' | 'turn' | 'steal' | 'results';
export type TeamId = 'red' | 'blue';
export interface GuessPlayer extends Seat {
    left: boolean;
}
export interface FeedItem {
    by: string;
    text: string;
    right: boolean;
    steal?: boolean;
}
export interface LogItem {
    name: string;
    team: TeamId;
    describer: string;
    result: 'guessed' | 'stolen' | 'skipped' | 'foul' | 'timeout';
    points: number;
    clues: string[];
    ms: number;
    by?: string;
}
export interface GuessMatch extends Table<GuessPlayer> {
    id: string;
    code: string;
    status: GuessStatus;
    hostId: string;
    maxPlayers: number;
    settings: GuessSettings;
    /** The teams as chosen in the lobby, and as they are once it starts. */
    chosen: Record<string, TeamId | undefined>;
    team: Record<string, TeamId>;
    order: Record<TeamId, string[]>;
    turnIdx: Record<TeamId, number>;
    deck: string[];
    deckPos: number;
    turnTeam: TeamId;
    turnNo: number;
    describer: string | null;
    phase: GuessPhase;
    deadline: number;
    /** While the other team tries to steal, the turn's clock stands still here. */
    turnLeftMs: number;
    current: {
        name: string;
        clues: string[];
        wrongAfterLast: number;
        shownAt: number;
        fouled: boolean;
    } | null;
    feed: FeedItem[];
    stealers: Set<string>;
    score: Record<TeamId, number>;
    per: Record<string, {
        described: number;
        guessed: number;
        steals: number;
    }>;
    log: LogItem[];
    /** The last thing that happened, for a sound and a word on every screen. */
    event: {
        id: number;
        kind: 'right' | 'skip' | 'stolen' | 'steal-miss' | 'foul' | 'timeout' | 'turn';
        text: string;
    } | null;
    final: {
        winner: TeamId | null;
    } | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => GuessMatch | null;
export declare function getMatchByCode(code: string): GuessMatch | null;
export declare const isSpectator: (m: GuessMatch, userId: string) => boolean;
export declare function tableOf(userId: string): GuessMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): GuessMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GuessMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GuessMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): GuessMatch | null;
export declare function leaveMatch(matchId: string, userId: string): GuessMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: GuessMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): GuessMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: GuessPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): GuessMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface GuessListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: GuessStatus;
}
export interface GuessWatchItem extends GuessListItem {
    spectatorCount: number;
}
export declare const listMatches: () => GuessListItem[];
export declare const listWatchable: () => GuessWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = GuessMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: GuessMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
/** A player picks a team in the lobby (or none: the room puts them where they are needed). */
export declare function chooseTeam(matchId: string, userId: string, t: unknown): Done;
/** The host deals the teams out at random. */
export declare function shuffleTeams(matchId: string, byUserId: string): Done;
export declare function startMatch(matchId: string, byUserId: string, pool: Array<{
    name: string;
    strength: number;
}>, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: GuessMatch, now?: number): TickOut | null;
/** The describer's clue (not when talking). */
export declare function giveClue(matchId: string, userId: string, text: unknown): Done;
/** A guess: from the team whose turn it is (not the describer), or, while stealing, from the other team, once each. */
export declare function guess(matchId: string, userId: string, text: unknown, now?: number): Done & {
    right?: boolean;
};
/** The describer gives up on the name (a point lost, if the host said so). */
export declare function skip(matchId: string, userId: string, now?: number): Done;
/** 🚨 Talking: the other team heard the name said. The name is lost, with a point. */
export declare function foul(matchId: string, userId: string, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => GuessMatch[];
export interface GuessState {
    id: string;
    code: string;
    status: GuessStatus;
    hostId: string;
    maxPlayers: number;
    settings: GuessSettings;
    phase: GuessPhase;
    left: number;
    turnTotal: number;
    turnTeam: TeamId;
    turnNo: number;
    describer: string | null;
    describerName: string | null;
    score: Record<TeamId, number>;
    teams: Record<TeamId, Array<{
        id: string;
        name: string;
        connected: boolean;
        left: boolean;
    }>>;
    /** The lobby's picks. */
    chosen: Record<string, TeamId | null>;
    /** Only for the describer and for watchers. */
    name: string | null;
    clues: string[];
    maxClues: number;
    feed: Array<{
        byName: string;
        text: string;
        right: boolean;
        steal: boolean;
    }>;
    event: GuessMatch['event'];
    /** Every name of the match for the search box (the names on the list are no secret; which one is, is). */
    names: string[];
    me: {
        team: TeamId | null;
        describing: boolean;
        canGuess: boolean;
        canClue: boolean;
        canFoul: boolean;
        stole: boolean;
    };
    done: Array<{
        name: string;
        team: TeamId;
        result: LogItem['result'];
        points: number;
    }>;
    final: null | {
        winner: TeamId | null;
        awards: {
            describer: {
                name: string;
                n: number;
            } | null;
            guesser: {
                name: string;
                n: number;
            } | null;
            thief: {
                name: string;
                n: number;
            } | null;
        };
        log: Array<{
            name: string;
            team: TeamId;
            result: LogItem['result'];
            points: number;
            clues: string[];
            describerName: string;
            byName: string | null;
            secs: number;
        }>;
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
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: GuessMatch, viewerUserId: string, now?: number): GuessState;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const guessVoiceRoom: (matchId: string) => string;
export declare const guessVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
//# sourceMappingURL=guessService.d.ts.map