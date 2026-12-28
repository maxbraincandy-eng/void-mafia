import { type Who, type Seat, type Table } from './tableKit.js';
export declare const ENGINE = 1;
export declare const MAX_PLAYERS = 12;
export declare const POINTS: readonly [100, 75, 50, 25];
export declare const INTRO_MS = 4000;
/** Auto mode (and after a presenter is gone): how long the answer stays up. */
export declare const REVEAL_MS = 12000;
/** With a presenter, who may want to explain it or take an award back. */
export declare const PRESENTER_REVEAL_MS = 30000;
/** An award by the presenter can be taken back this long before the answer is shown. */
export declare const AWARD_MS = 5000;
export declare const APPEAL_MS = 15000;
/** A presenter who is offline this long is stood in for by the server. */
export declare const AWAY_MS = 10000;
/** A presenter who opens nothing this long is helped along: a game never stands still. */
export declare const IDLE_REVEAL_MS = 60000;
export declare const JUDGE_EXTRA_MS = 12000;
export declare const FALLBACK_REVEAL_SECS = 15;
export declare const SHORT_MS = 30000;
export declare const IDLE_CLOSE_MS = 90000;
export declare const RESULTS_RETURN_MS = 90000;
export declare const COOLDOWN_AUTO_MS = 4000;
export declare const COOLDOWN_PRESENTER_MS = 2000;
export declare const PENDING_MAX = 3;
export declare const ANSWER_MAX = 60;
export interface Puzzle {
    id: string;
    category: string;
    question: string;
    answer: string;
    variants: string[];
    explanation: string;
    /** What each picture meant, and the unguessable names the pictures are served under. */
    notes: string[];
    pictures: string[];
}
export interface Settings {
    presenter: boolean;
    presenterId: string | null;
    count: 5 | 10 | 15;
    category: string;
    reveal: 'manual' | 10 | 15 | 20;
    lastSecs: 15 | 30 | 45 | 60;
    mode: 'solo' | 'team';
    typed: boolean;
}
export declare const DEFAULT_SETTINGS: Settings;
export type Status = 'lobby' | 'play' | 'results';
export type Phase = 'lobby' | 'intro' | 'guess' | 'awarded' | 'reveal' | 'results';
export type Verdict = 'pending' | 'yes' | 'no';
export interface Try {
    n: number;
    userId: string;
    text: string;
    shown: number;
    verdict: Verdict;
    at: number;
}
export interface Winner {
    userId: string;
    points: number;
    shown: number;
    team: 0 | 1;
    try: number | null;
    voice: boolean;
    at: number;
}
export interface Appeal {
    userId: string;
    try: number;
    votes: Map<string, boolean>;
    deadline: number;
}
export interface Round {
    puzzle: Puzzle;
    shown: number;
    openedAt: number;
    nextAt: number;
    deadline: number;
    extended: boolean;
    tries: Try[];
    cooldown: Map<string, number>;
    winner: Winner | null;
    pausedAt: number;
    appeal: Appeal | null;
    appealed: Set<string>;
    lastAppeal: {
        userId: string;
        upheld: boolean;
    } | null;
    /** Everybody who has seen this answer as presenter: no points on this puzzle for them. */
    peeked: Set<string>;
}
export interface Done_ {
    puzzle: Puzzle;
    winner: Winner | null;
}
export interface DePlayer extends Seat {
    left: boolean;
    ready: boolean;
    team: 0 | 1;
    goneAt: number;
}
export interface DecodeMatch extends Table<DePlayer> {
    id: string;
    code: string;
    status: Status;
    phase: Phase;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    queue: Puzzle[];
    index: number;
    round: Round | null;
    log: Done_[];
    /** Every answer of every puzzle, so that a typo never becomes another one. */
    answers: string[];
    /** Who presents this game; null when nobody is meant to (or they walked out). */
    presenterId: string | null;
    /** The host gave up on a presenter: the server checks to the end. */
    autoOn: boolean;
    nextPresenter: string | null;
    wasPresented: boolean;
    competed: Set<string>;
    phaseEndsAt: number;
    shortSince: number | null;
    idleSince: number | null;
    final: null | {
        places: Array<{
            id: string;
            place: number;
            points: number;
            solved: number;
        }>;
        winners: string[];
        winnerTeam: 0 | 1 | null;
        teamPoints: [number, number] | null;
    };
    createdAt: number;
}
export interface MatchRecord {
    at: number;
    team: boolean;
    players: Array<{
        userId: string;
        place: number;
        won: boolean;
        score: number;
    }>;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function setSeenRecorder(fn: ((userIds: string[], puzzleId: string) => void) | null): void;
/** The person presenting right now, or null: auto mode, or the server standing in. */
export declare function actingPresenter(m: DecodeMatch, now?: number): string | null;
export declare const getMatch: (id: string) => DecodeMatch | null;
export declare function getMatchByCode(code: string): DecodeMatch | null;
export declare const isSpectator: (m: DecodeMatch, userId: string) => boolean;
export declare function tableOf(userId: string): DecodeMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): DecodeMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: DecodeMatch;
    isNew: boolean;
} | null;
export declare const unseenAllowed: (m: DecodeMatch, userId: string) => boolean;
export declare function dropForbiddenWatchers(m: DecodeMatch): Seat[];
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: DecodeMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): DecodeMatch | null;
export declare function leaveMatch(matchId: string, userId: string): DecodeMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: DecodeMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): DecodeMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: DePlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): DecodeMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface DeListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: Status;
    presenter: boolean;
}
export declare const listMatches: () => DeListItem[];
export declare const listWatchable: () => {
    spectatorCount: number;
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: Status;
    presenter: boolean;
}[];
export declare const allMatches: () => DecodeMatch[];
export declare const activeMatches: () => DecodeMatch[];
export type Done = {
    ok: true;
    match: DecodeMatch;
} | {
    ok: false;
    error: string;
};
export declare function startBlock(m: DecodeMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function setReady(matchId: string, userId: string, on: unknown): Done;
export declare function switchTeam(matchId: string, userId: string): Done;
/**
 * `count` puzzles of the category, the ones the people at the table have not met (or met longest ago) first.
 * `seen` — puzzle id → when somebody here last saw it.
 */
export declare function pickPuzzles(all: Puzzle[], category: string, count: number, seen: Map<string, number>, rng?: () => number): Puzzle[];
export declare function startMatch(matchId: string, byUserId: string, all: Puzzle[], seen?: Map<string, number>, now?: number): Done;
export declare function advance(m: DecodeMatch, now?: number): {
    changed: boolean;
} | null;
export declare function submit(matchId: string, userId: string, turn: unknown, text: unknown, now?: number): Done & {
    correct?: boolean | null;
};
export declare function openPicture(matchId: string, userId: string, turn: unknown, shown: unknown, now?: number): Done;
/** ✓ or ✗ on one typed answer. */
export declare function judge(matchId: string, userId: string, turn: unknown, tryNo: unknown, ok: unknown, now?: number): Done;
/** Somebody said it aloud. */
export declare function givePoint(matchId: string, userId: string, turn: unknown, target: unknown, now?: number): Done;
export declare function undo(matchId: string, userId: string, turn: unknown, now?: number): Done;
/** «პასუხის ჩვენება» / skip. */
export declare function showAnswer(matchId: string, userId: string, turn: unknown, now?: number): Done;
export declare function goNext(matchId: string, userId: string, turn: unknown, now?: number): Done;
/** The host names a presenter: at once when nobody is presenting, otherwise from the next puzzle. */
export declare function choosePresenter(matchId: string, byUserId: string, target: unknown, now?: number): Done;
export declare function appeal(matchId: string, userId: string, turn: unknown, tryNo: unknown, now?: number): Done;
export declare function vote(matchId: string, userId: string, turn: unknown, up: unknown, now?: number): Done;
export declare const scoreOf: (m: DecodeMatch, userId: string) => number;
export declare function endNow(matchId: string, byUserId: string, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function stateFor(m: DecodeMatch, viewer: string, now?: number): {
    myUserId: string;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    id: string;
    code: string;
    status: Status;
    phase: Phase;
    hostId: string;
    maxPlayers: number;
    settings: {
        presenter: boolean;
        presenterId: string | null;
        count: 5 | 10 | 15;
        category: string;
        reveal: "manual" | 10 | 15 | 20;
        lastSecs: 15 | 30 | 45 | 60;
        mode: "solo" | "team";
        typed: boolean;
    };
    index: number;
    total: number;
    round: {
        category: string;
        question: string;
        shown: number;
        points: 100 | 50 | 25 | 75;
        timer: {
            left: number;
            total: number;
        } | null;
        pictures: string[];
        secret: {
            answer: string;
            variants: string[];
            explanation: string;
            notes: string[];
            pictures: string[];
        } | null;
        winner: {
            userId: string;
            points: number;
            voice: boolean;
            team: 0 | 1;
        } | null;
        tries: {
            n: number;
            userId: string;
            text: string;
            shown: number;
            verdict: Verdict;
        }[];
        triesCount: number;
        cooldown: number;
        canAnswer: boolean;
        canAppeal: boolean;
        appeal: {
            userId: string;
            text: string;
            left: number;
            yes: number;
            no: number;
            canVote: boolean;
            mine: boolean | null;
        } | null;
        lastAppeal: {
            userId: string;
            upheld: boolean;
        } | null;
    } | null;
    presenterId: string | null;
    nextPresenterId: string | null;
    /** The presenter is gone and the server is checking: the host may name another. */
    standIn: boolean;
    autoOn: boolean;
    players: {
        presenter: boolean;
        points: number;
        solved: number;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        userId: string;
        nickname: string;
        connected: boolean;
        left: boolean;
        ready: boolean;
        team: 0 | 1;
    }[];
    teamPoints: [number, number] | null;
    amSeated: boolean;
    final: {
        places: Array<{
            id: string;
            place: number;
            points: number;
            solved: number;
        }>;
        winners: string[];
        winnerTeam: 0 | 1 | null;
        teamPoints: [number, number] | null;
    } | null;
    recap: {
        question: string;
        answer: string;
        winnerId: string | null;
        points: number;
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
export type DecodeState = ReturnType<typeof stateFor>;
/** The presenter knows the answer: it may not be written where the others read. Nobody else is checked (that would be an oracle). */
export declare function spoils(m: DecodeMatch, writerId: string, text: string): boolean;
export declare const decodeVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare function removeMatch(id: string): void;
//# sourceMappingURL=decodeService.d.ts.map