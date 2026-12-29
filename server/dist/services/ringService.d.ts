import { type Who, type Seat, type Table } from './tableKit.js';
import { type RingCat } from './ringQuestions.js';
export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 3;
export declare const MAX_PLAYERS = 16;
export declare const INTRO_MS = 3500;
export declare const GUESS_MS = 18000;
export declare const DEFEND_MS = 15000;
/** A holder who is offline is not waited for longer than this. */
export declare const AWAY_MS = 8000;
/** Fewer than three left: this long to come back before the game ends with what there is. */
export declare const SHORT_MS = 30000;
export declare const IDLE_CLOSE_MS = 90000;
export declare const RESULTS_RETURN_MS = 90000;
export declare const GUESS_POINTS = 100;
export type Mode = 'open' | 'secret';
export interface Settings {
    mode: Mode;
    passes: 15 | 25 | 40;
    turnSecs: 20 | 30 | 45 | 60;
    cats: RingCat[];
}
export declare const DEFAULT_SETTINGS: Settings;
export type RingStatus = 'lobby' | 'play' | 'results';
export type RingPhase = 'lobby' | 'intro' | 'hold' | 'guess' | 'defend' | 'results';
export type Vote = 'yes' | 'no';
export interface RingPlayer extends Seat {
    left: boolean;
    ready: boolean;
    swapped: boolean;
    points: number;
    correct: number;
}
export interface Question {
    q: string;
    cat: RingCat;
}
/** One pass of the ring, from the moment it left a hand. */
export interface Pass {
    n: number;
    from: string;
    to: string;
    q: Question;
    auto: boolean;
    /** Secret mode: the three it is hidden among, and who picked which. */
    options: string[];
    guesses: Map<string, number>;
    revealed: boolean;
    votes: Map<string, Vote>;
}
export interface RingMatch extends Table<RingPlayer> {
    id: string;
    code: string;
    status: RingStatus;
    phase: RingPhase;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    /** The circle, as seated at the start. */
    seats: string[];
    used: Set<string>;
    turn: number;
    holder: string | null;
    giver: string | null;
    question: Question | null;
    /** Passes made so far (the game ends at `settings.passes`). */
    done: number;
    pass: Pass | null;
    history: Pass[];
    deadline: number;
    awayCut: boolean;
    shortSince: number | null;
    idleSince: number | null;
    final: null | Awards;
    createdAt: number;
}
export interface Awards {
    passes: number;
    received: Array<{
        id: string;
        n: number;
    }>;
    mostRing: {
        ids: string[];
        n: number;
    } | null;
    titles: Array<{
        id: string;
        title: string;
        questions: string[];
    }>;
    bestGuesser: {
        ids: string[];
        n: number;
    } | null;
}
export interface MatchRecord {
    at: number;
    players: Array<{
        userId: string;
        place: number;
        won: boolean;
        score: number;
    }>;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => RingMatch | null;
export declare function getMatchByCode(code: string): RingMatch | null;
export declare const isSpectator: (m: RingMatch, userId: string) => boolean;
export declare function tableOf(userId: string): RingMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): RingMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: RingMatch;
    isNew: boolean;
} | null;
/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export declare const unseenAllowed: (m: RingMatch, userId: string) => boolean;
/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export declare function dropForbiddenWatchers(m: RingMatch): Seat[];
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: RingMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): RingMatch | null;
export declare function leaveMatch(matchId: string, userId: string, now?: number): RingMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: RingMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): RingMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: RingPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): RingMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface RingListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: RingStatus;
    mode: Mode;
}
export interface RingWatchItem extends RingListItem {
    spectatorCount: number;
}
export declare const listMatches: () => RingListItem[];
export declare const listWatchable: () => RingWatchItem[];
export declare const allMatches: () => RingMatch[];
export declare const activeMatches: () => RingMatch[];
export type Done = {
    ok: true;
    match: RingMatch;
} | {
    ok: false;
    error: string;
};
export declare function startBlock(m: RingMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function setReady(matchId: string, userId: string, on: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/**
 * Who may be given the ring: never oneself, and not straight back to whoever gave it — unless there are only three
 * (the ring would only ever go round one way) or nobody else is here.
 */
export declare function targets(m: RingMatch, holder: string): string[];
export declare function advance(m: RingMatch, now?: number): {
    changed: boolean;
} | null;
export declare function give(matchId: string, userId: string, turn: unknown, to: unknown, now?: number): Done;
/** Once a game: a different question, on the same clock. */
export declare function swap(matchId: string, userId: string, turn: unknown): Done;
export declare function guess(matchId: string, userId: string, turn: unknown, index: unknown, now?: number): Done;
export declare function vote(matchId: string, userId: string, turn: unknown, v: unknown): Done;
/** The receiver (or the host) says the defence is over. */
export declare function defended(matchId: string, userId: string, turn: unknown, now?: number): Done;
export declare function endNow(matchId: string, byUserId: string, now?: number): Done;
export declare const TITLES: Record<RingCat, string>;
export declare const NO_TITLE = "\u10E3\u10E9\u10D8\u10DC\u10D0\u10E0\u10D8";
export declare function awards(m: RingMatch): Awards;
/** «თავიდან თამაში»: the same table, back in its lobby. */
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function stateFor(m: RingMatch, viewer: string, now?: number): {
    myUserId: string;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    id: string;
    code: string;
    status: RingStatus;
    phase: RingPhase;
    hostId: string;
    maxPlayers: number;
    settings: {
        cats: ("mafia" | "fun" | "character" | "habits" | "future" | "spicy" | "nice")[];
        mode: Mode;
        passes: 15 | 25 | 40;
        turnSecs: 20 | 30 | 45 | 60;
    };
    left: number;
    turn: number;
    done: number;
    seats: string[];
    holderId: string | null;
    giverId: string | null;
    question: string | null;
    pass: {
        n: number;
        from: string;
        to: string;
        auto: boolean;
        q: string | null;
        options: string[];
        correct: number | null;
        myGuess: number | null;
        guessed: string[];
        right: string[];
        yes: string[];
        no: string[];
        myVote: Vote | null;
    } | null;
    me: {
        playing: boolean;
        canSwap: boolean;
        targets: string[];
    };
    history: {
        n: number;
        from: string;
        to: string;
        q: string;
        auto: boolean;
    }[];
    final: Awards | null;
    players: {
        playing: boolean;
        points: number;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        userId: string;
        nickname: string;
        connected: boolean;
        left: boolean;
        ready: boolean;
    }[];
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    startBlock: string | null;
    seatsFree: number;
    serverNow: number;
    engine: number;
};
export type RingState = ReturnType<typeof stateFor>;
export declare const ringVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare function removeMatch(id: string): void;
//# sourceMappingURL=ringService.d.ts.map