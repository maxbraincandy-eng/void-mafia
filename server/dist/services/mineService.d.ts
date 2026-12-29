import { type Who, type Seat, type Table } from './tableKit.js';
import { type MineCat } from './minePunishments.js';
export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 2;
export declare const MAX_PLAYERS = 16;
export declare const INTRO_MS = 3000;
export declare const BOOM_MS = 3200;
export declare const ADVISE_MS = 15000;
export declare const JUDGE_MS = 60000;
export declare const PICK_MS = 10000;
export declare const ROUND_MS = 4000;
/** A player who is offline is not waited for longer than this. */
export declare const AWAY_MS = 5000;
export declare const IDLE_CLOSE_MS = 90000;
export declare const RESULTS_RETURN_MS = 90000;
export declare const CUSTOM_MAX = 20;
export declare const CUSTOM_LEN = 120;
export declare const PTS: {
    readonly safe: 10;
    readonly round: 20;
    readonly done: 30;
    readonly failed: -10;
    readonly refused: -30;
};
export declare const SIZES: readonly [9, 16, 25, 36];
export declare const SPECIALS: readonly ["shield", "skip", "reverse", "double", "radar", "pass"];
export type Special = (typeof SPECIALS)[number];
export type Kind = 'empty' | 'bomb' | Special;
export type Format = 'one' | 'series' | 'last';
export type Source = 'preset' | 'custom' | 'vote';
export interface Settings {
    boxes: (typeof SIZES)[number];
    bombs: number;
    format: Format;
    rounds: 3 | 5 | 7;
    turnSecs: 10 | 15 | 30;
    source: Source;
    cats: MineCat[];
    custom: string[];
    specials: Special[];
}
export declare const DEFAULT_SETTINGS: Settings;
/** Never more than half the board. */
export declare const maxBombs: (boxes: number) => number;
export type MineStatus = 'lobby' | 'play' | 'results';
export type MinePhase = 'lobby' | 'intro' | 'turn' | 'pick' | 'boom' | 'advise' | 'judge' | 'round' | 'results';
export interface MinePlayer extends Seat {
    left: boolean;
    ready: boolean;
    points: number;
    safe: number;
    hits: number;
    survived: number;
    done: number;
    refused: number;
    /** The one «უარი» of the game is spent. */
    refuseUsed: boolean;
    shield: boolean;
    /** 0 while still in; otherwise the order of being knocked out (elimination). */
    out: number;
}
export interface Cell {
    kind: Kind;
    by: string | null;
}
export type Outcome = 'done' | 'failed' | 'refused' | 'gone';
export interface Boom {
    n: number;
    victim: string;
    box: number;
    text: string | null;
    options: string[];
    ballots: Map<string, number>;
    votes: Map<string, 'yes' | 'no'>;
    /** Watchers and knocked-out players who named this victim. */
    correct: string[];
}
export interface Last {
    n: number;
    by: string;
    box: number;
    kind: Kind;
    auto: boolean;
    shielded: boolean;
}
export interface MineMatch extends Table<MinePlayer> {
    id: string;
    code: string;
    status: MineStatus;
    phase: MinePhase;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    seats: string[];
    board: Cell[];
    bombsTotal: number;
    round: number;
    dir: 1 | -1;
    current: string | null;
    turn: number;
    /** Boxes the current player still has to open; what the next one will owe. */
    owe: number;
    nextOwe: number;
    skipNext: boolean;
    mayPick: boolean;
    radar: Map<string, {
        row: number;
        bombs: number[];
    }>;
    guesses: Map<string, string>;
    prophets: Map<string, {
        name: string;
        n: number;
    }>;
    boom: Boom | null;
    last: Last | null;
    outcome: {
        n: number;
        victim: string;
        result: Outcome;
    } | null;
    opens: number;
    manual: number;
    booms: number;
    outs: number;
    used: Set<string>;
    deadline: number;
    awayCut: boolean;
    idleSince: number | null;
    final: null | Final;
    createdAt: number;
}
export interface Final {
    ranking: Array<{
        id: string;
        place: number;
        points: number;
        safe: number;
        hits: number;
        survived: number;
        done: number;
        refused: number;
    }>;
    awards: Array<{
        icon: string;
        label: string;
        ids: string[];
        names: string;
        n: number;
    }>;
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
export declare const getMatch: (id: string) => MineMatch | null;
export declare function getMatchByCode(code: string): MineMatch | null;
export declare const isSpectator: (m: MineMatch, userId: string) => boolean;
export declare function tableOf(userId: string): MineMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): MineMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: MineMatch;
    isNew: boolean;
} | null;
/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export declare const unseenAllowed: (m: MineMatch, userId: string) => boolean;
/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export declare function dropForbiddenWatchers(m: MineMatch): Seat[];
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: MineMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): MineMatch | null;
export declare function leaveMatch(matchId: string, userId: string, now?: number): MineMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: MineMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): MineMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: MinePlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): MineMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface MineListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: MineStatus;
    boxes: number;
    bombs: number;
}
export interface MineWatchItem extends MineListItem {
    spectatorCount: number;
}
export declare const listMatches: () => MineListItem[];
export declare const listWatchable: () => MineWatchItem[];
export declare const allMatches: () => MineMatch[];
export declare const activeMatches: () => MineMatch[];
export type Done = {
    ok: true;
    match: MineMatch;
} | {
    ok: false;
    error: string;
};
export declare function startBlock(m: MineMatch): string | null;
/** The host's own punishments: one a line, trimmed, no control characters, no repeats. */
export declare function cleanCustom(input: unknown): string[] | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function setReady(matchId: string, userId: string, on: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export declare const bombsLeft: (m: MineMatch) => number;
export declare function advance(m: MineMatch, now?: number): {
    changed: boolean;
} | null;
export declare function openBox(matchId: string, userId: string, turn: unknown, box: unknown, now?: number): Done;
/** «გადაულოცე»: who opens next. */
export declare function choose(matchId: string, userId: string, turn: unknown, to: unknown, now?: number): Done;
export declare function advise(matchId: string, userId: string, turn: unknown, index: unknown, now?: number): Done;
export declare function vote(matchId: string, userId: string, turn: unknown, v: unknown, now?: number): Done;
/** «უარი»: once a game, for points. */
export declare function refuse(matchId: string, userId: string, turn: unknown, now?: number): Done;
/** The host moves a stuck «სასჯელი» along, with whatever votes there are. */
export declare function hostNext(matchId: string, byUserId: string, turn: unknown, now?: number): Done;
/** Who goes up next? Watchers and the knocked-out, for bragging only. */
export declare function guess(matchId: string, userId: string, target: unknown): Done;
export declare function endNow(matchId: string, byUserId: string, now?: number): Done;
export declare function summary(m: MineMatch): Final;
/** «თავიდან თამაში»: the same table, back in its lobby. */
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function stateFor(m: MineMatch, viewer: string, now?: number): {
    myUserId: string;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    id: string;
    code: string;
    status: MineStatus;
    phase: MinePhase;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    left: number;
    turn: number;
    round: number;
    dir: 1 | -1;
    seats: string[];
    currentId: string | null;
    owe: number;
    nextOwe: number;
    skipNext: boolean;
    bombsLeft: number;
    bombsTotal: number;
    board: {
        kind: Kind | null;
        by: string | null;
    }[];
    last: Last | null;
    boom: {
        n: number;
        victim: string;
        box: number;
        text: string | null;
        options: string[];
        myBallot: number | null;
        ballots: number[];
        yes: string[];
        no: string[];
        myVote: "yes" | "no" | null;
        correct: string[];
    } | null;
    outcome: {
        n: number;
        victim: string;
        result: Outcome;
    } | null;
    me: {
        playing: boolean;
        out: boolean;
        shield: boolean;
        canRefuse: boolean;
        canVote: boolean;
        canGuess: boolean;
        guess: string | null;
        radar: {
            row: number;
            bombs: number[];
        } | null;
    };
    final: Final | null;
    players: {
        playing: boolean;
        points: number;
        shield: boolean;
        out: boolean;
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
export type MineState = ReturnType<typeof stateFor>;
export declare const mineVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare function removeMatch(id: string): void;
//# sourceMappingURL=mineService.d.ts.map