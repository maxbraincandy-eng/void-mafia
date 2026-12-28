import { type Who, type Seat, type Table } from './tableKit.js';
export declare const ENGINE = 1;
export declare const MAX_PLAYERS = 12;
export declare const INTRO_MS = 6000;
export declare const ANSWER_MS = 30000;
export declare const DECIDE_MS = 20000;
/** A turn of somebody who is offline is not waited for longer than this. */
export declare const AWAY_MS = 10000;
/** Too few players left (they walked out): this long to come back before the game is closed with what there is. */
export declare const SHORT_MS = 30000;
export declare const IDLE_CLOSE_MS = 90000;
export declare const RESULTS_RETURN_MS = 90000;
export declare const QUESTION_MAX = 140;
export declare const HISTORY_MAX = 200;
export type Mode = 'duel' | 'party' | 'team';
export interface Settings {
    mode: Mode;
    minutes: 5 | 10 | 15 | 20;
    turnSecs: 30 | 45 | 60 | 90;
}
export declare const DEFAULT_SETTINGS: Settings;
export type AnswerKind = 'yes' | 'no' | 'partly' | 'unknown';
export declare const ANSWERS: readonly AnswerKind[];
export type IdStatus = 'lobby' | 'play' | 'results';
export type IdPhase = 'lobby' | 'intro' | 'ask' | 'answer' | 'decide' | 'results';
export interface IdPlayer extends Seat {
    left: boolean;
    ready: boolean;
    team: 0 | 1;
}
/** One seat's game: the secret, and what was done about it. */
export interface Quest {
    identity: string;
    attempts: number;
    hint: string | null;
    solvedMs: number | null;
    points: number;
}
export type Entry = {
    n: number;
    kind: 'question';
    by: string;
    q: string;
    answers: Array<{
        userId: string;
        a: AnswerKind;
    }>;
} | {
    n: number;
    kind: 'guess';
    by: string;
    name: string;
    correct: boolean;
};
export interface IdentityMatch extends Table<IdPlayer> {
    id: string;
    code: string;
    status: IdStatus;
    phase: IdPhase;
    hostId: string;
    maxPlayers: number;
    settings: Settings;
    /** Everybody who sat when it started, in turn order. They keep their seat (and their blindness) if they walk out. */
    seats: string[];
    quests: Map<string, Quest>;
    /** The list's names as they were at the start (what «გამოცნობა» searches). */
    pool: string[];
    used: Set<string>;
    turn: number;
    turnAt: number;
    asker: string | null;
    current: {
        q: string;
        answers: Map<string, AnswerKind>;
    } | null;
    history: Entry[];
    startedAt: number;
    endsAt: number;
    deadline: number;
    shortSince: number | null;
    idleSince: number | null;
    awayCut: boolean;
    final: null | {
        places: Array<{
            id: string;
            place: number;
        }>;
        winners: string[];
        winnerTeam: 0 | 1 | null;
        teamPoints: [number, number] | null;
        fastest: {
            id: string;
            ms: number;
        } | null;
    };
    createdAt: number;
}
export interface MatchRecord {
    at: number;
    team: boolean;
    bots?: boolean;
    players: Array<{
        userId: string;
        place: number;
        won: boolean;
        score: number;
    }>;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => IdentityMatch | null;
export declare function getMatchByCode(code: string): IdentityMatch | null;
export declare const isSpectator: (m: IdentityMatch, userId: string) => boolean;
export declare function tableOf(userId: string): IdentityMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): IdentityMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: IdentityMatch;
    isNew: boolean;
} | null;
/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export declare const unseenAllowed: (m: IdentityMatch, userId: string) => boolean;
/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export declare function dropForbiddenWatchers(m: IdentityMatch): Seat[];
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: IdentityMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): IdentityMatch | null;
export declare function leaveMatch(matchId: string, userId: string): IdentityMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: IdentityMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): IdentityMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: IdPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): IdentityMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface IdListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: IdStatus;
    mode: Mode;
}
export interface IdWatchItem extends IdListItem {
    spectatorCount: number;
}
export declare const listMatches: () => IdListItem[];
export declare const listWatchable: () => IdWatchItem[];
export declare const allMatches: () => IdentityMatch[];
export declare const activeMatches: () => IdentityMatch[];
export type Done = {
    ok: true;
    match: IdentityMatch;
} | {
    ok: false;
    error: string;
};
export declare function startBlock(m: IdentityMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function setReady(matchId: string, userId: string, on: unknown): Done;
export declare function switchTeam(matchId: string, userId: string): Done;
/**
 * One name per seat from the list. Never twice; not a participant's own nickname while the list has others (and never
 * one's own); names of the last games at this table only when the list is otherwise too short.
 */
export declare function drawIdentities(names: string[], seats: Array<{
    userId: string;
    nickname: string;
}>, others: string[], used: Set<string>): Map<string, string> | null;
export declare function startMatch(matchId: string, byUserId: string, pool: Array<{
    name: string;
}>, now?: number): Done;
/** Who answers about `asker`: whoever is shown that identity and has a seat. */
export declare const answerers: (m: IdentityMatch, asker: string) => string[];
export declare function advance(m: IdentityMatch, now?: number): {
    changed: boolean;
} | null;
/** A name the writer can see and the others must work out may not be written where they read it. */
export declare function spoils(m: IdentityMatch, writerId: string, text: string): boolean;
export declare const E_SPOIL = "\u10E1\u10D0\u10EE\u10D4\u10DA\u10E1 \u10DC\u10E3 \u10D3\u10D0\u10EC\u10D4\u10E0 \u2014 \u10D4\u10E1 \u10E1\u10D0\u10D8\u10D3\u10E3\u10DB\u10DA\u10DD\u10D0 \uD83E\uDD2B";
export declare function ask(matchId: string, userId: string, turn: unknown, text: unknown, now?: number): Done;
export declare function answer(matchId: string, userId: string, turn: unknown, a: unknown): Done;
export declare function pass(matchId: string, userId: string, turn: unknown, now?: number): Done;
export declare const BASE_POINTS: readonly [100, 80, 60, 40];
export declare const scoreFor: (attempts: number, hinted: boolean, inTime: boolean) => number;
export declare function guess(matchId: string, userId: string, turn: unknown, name: unknown, now?: number): (Done & {
    correct?: boolean;
});
/** One harmless fact, for the +20. */
export declare function takeHint(matchId: string, userId: string): Done;
export declare function endNow(matchId: string, byUserId: string, now?: number): Done;
export declare function searchNames(m: IdentityMatch, q: unknown, limit?: number): string[];
/** «თავიდან თამაში»: the same table, back in its lobby. */
export declare function rematch(matchId: string, byUserId: string): Done;
/** May `viewer` be told the identity of seat `id`? Everything secret goes through here. */
export declare function sees(m: IdentityMatch, viewer: string, id: string): boolean;
export declare function stateFor(m: IdentityMatch, viewer: string, now?: number): {
    myUserId: string;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    id: string;
    code: string;
    status: IdStatus;
    phase: IdPhase;
    hostId: string;
    maxPlayers: number;
    settings: {
        mode: Mode;
        minutes: 5 | 10 | 15 | 20;
        turnSecs: 30 | 45 | 60 | 90;
    };
    left: number;
    gameLeft: number;
    turn: number;
    askerId: string | null;
    question: {
        q: string;
        answers: {
            userId: string;
            a: AnswerKind;
        }[];
    } | null;
    history: ({
        name: null;
        n: number;
        kind: "guess";
        by: string;
        correct: boolean;
    } | {
        n: number;
        kind: "question";
        by: string;
        q: string;
        answers: Array<{
            userId: string;
            a: AnswerKind;
        }>;
    } | {
        n: number;
        kind: "guess";
        by: string;
        name: string;
        correct: boolean;
    })[];
    me: {
        playing: boolean;
        hint: string | null;
        canAnswer: boolean;
        answer: AnswerKind | null;
    };
    final: {
        places: Array<{
            id: string;
            place: number;
        }>;
        winners: string[];
        winnerTeam: 0 | 1 | null;
        teamPoints: [number, number] | null;
        fastest: {
            id: string;
            ms: number;
        } | null;
    } | null;
    players: {
        playing: boolean;
        identity: string | null;
        solved: boolean;
        solvedMs: number | null;
        attempts: number;
        points: number;
        hinted: boolean;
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
export type IdentityState = ReturnType<typeof stateFor>;
export declare const identityVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare function removeMatch(id: string): void;
//# sourceMappingURL=identityService.d.ts.map