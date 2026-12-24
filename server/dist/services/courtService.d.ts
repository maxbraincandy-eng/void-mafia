import { type CaseFile } from './courtCases.js';
import { type Who, type Seat, type Table, publicWatchers } from './tableKit.js';
export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 12;
/** From this many players one of them is the judge. */
export declare const JUDGE_MIN = 7;
export declare const ROUND_OPTIONS: readonly [2, 3, 4, 5, 6];
export declare const DEFAULT_ROUNDS = 3;
export declare const IDLE_CLOSE_MS = 60000;
export declare const RESULTS_MS = 180000;
declare const timing: {
    case: number;
    prep: number;
    accuse: number;
    defend: number;
    witness: number;
    ask: number;
    pick: number;
    evidence: number;
    lastword: number;
    vote: number;
    tiebreak: number;
    verdict: number;
    hold: number;
    objection: number;
    cut: number;
    gone: number;
    lock: number;
    /** A multiplier on the bots' pauses (tests make them quick). */
    botPace: number;
};
export declare function _setTiming(t: Partial<typeof timing> | null): void;
export declare function _setRng(fn: () => number): void;
export type CourtStatus = 'lobby' | 'play' | 'results';
export type Side = 'prosecution' | 'defense';
export type CourtRole = 'prosecutor' | 'lawyer' | 'defendant' | 'judge' | 'juror';
export type CourtPhase = 'case' | 'prep' | 'accuse' | 'defend' | 'witness' | 'ask' | 'pick' | 'evidence' | 'lastword' | 'vote' | 'tiebreak' | 'verdict' | 'results';
export declare const isSpeech: (p: CourtPhase) => boolean;
export interface CourtPlayer extends Seat {
    left: boolean;
}
interface Step {
    phase: CourtPhase;
    side: Side | null;
    card?: number;
}
export interface Roles {
    prosecutor: string;
    lawyer: string;
    defendant: string;
    judge: string | null;
}
/** One line of „საქმის მასალები“: everything that was put before the court, in order. */
export interface Entry {
    kind: 'speech' | 'witness' | 'question' | 'card' | 'protest';
    side: Side | null;
    who: string;
    text: string | null;
}
interface Round {
    n: number;
    roles: Roles;
    jurors: string[];
    caseNo: number;
    steps: Step[];
    at: number;
    /** The cards of each side that were played (indexes into the case file). */
    used: Record<Side, number[]>;
    /** The juror who is the witness (null: too few jurors — his account is read out) and which way he was told to lean. */
    witness: {
        id: string | null;
        lean: 'pro' | 'anti';
    };
    timeline: Entry[];
    /** What a bot just said. */
    say: null | {
        id: string;
        text: string;
    };
    ready: Set<string>;
    objected: boolean;
    cut: boolean;
    objection: null | {
        by: string;
        remaining: number;
    };
    votes: Record<string, boolean>;
    cont: Set<string>;
    verdict: null | {
        guilty: boolean;
        tie: boolean;
        byJudge: boolean;
        punishment: string;
        punished: string;
        points: Record<string, number>;
    };
}
export interface CourtHistory {
    n: number;
    case: string;
    defendant: string;
    guilty: boolean;
    punishment: string;
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    scores: Record<string, number>;
    rounds: number;
    round: Round;
    turns: Record<string, number>;
    had: Record<string, Set<CourtRole>>;
    usedCases: Set<number>;
    history: CourtHistory[];
    winners: string[];
    botAt: Map<string, number>;
    botDone: Set<string>;
    stepNo: number;
    phaseAt: number;
}
export interface CourtMatch extends Table<CourtPlayer> {
    id: string;
    code: string;
    status: CourtStatus;
    hostId: string;
    maxPlayers: number;
    settings: {
        rounds: number;
    };
    phase: CourtPhase;
    deadline: number;
    total: number;
    game: Game | null;
    gameNo: number;
    createdAt: number;
    idleSince: number | null;
}
export interface CourtRecord {
    at: number;
    bots: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        score: number;
        won: boolean;
    }>;
    winners: string[];
}
export declare function setMatchRecorder(fn: ((r: CourtRecord) => void) | null): void;
export declare const getMatch: (id: string) => CourtMatch | null;
export declare function getMatchByCode(code: string): CourtMatch | null;
export declare const isSpectator: (m: CourtMatch, userId: string) => boolean;
export declare function tableOf(userId: string): CourtMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): CourtMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: CourtMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: CourtMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): CourtMatch | null;
export declare function leaveMatch(matchId: string, userId: string): CourtMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: CourtMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): CourtMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: CourtPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): CourtMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface CourtListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: CourtStatus;
    rounds: number;
}
export declare const listMatches: () => CourtListItem[];
export declare const listWatchable: () => {
    spectatorCount: number;
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: CourtStatus;
    rounds: number;
}[];
export declare const activeMatches: () => CourtMatch[];
export declare const allMatches: () => CourtMatch[];
export type Done = {
    ok: true;
    match: CourtMatch;
} | {
    ok: false;
    error: string;
};
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    stale: string;
    hostOnly: string;
    started: string;
    notNow: string;
    notYou: string;
    minPlayers: string;
    offline: string;
    badChoice: string;
    once: string;
    noBot: string;
    closed: string;
};
export declare function startBlock(m: CourtMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
export declare function roleOf(r: Round, id: string): CourtRole | null;
export declare const sideOf: (role: CourtRole | null) => Side | null;
/** Who has the floor in this step (those of them who are still at the table). */
export declare function speakersOf(m: CourtMatch): string[];
export declare const caseOf: (r: {
    caseNo: number;
}) => CaseFile;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** Moves a room on. Returns true when something changed and the screens must hear of it. */
export declare function advance(m: CourtMatch, now?: number): boolean;
export declare function ready(matchId: string, userId: string): Done;
export declare function pickCard(matchId: string, userId: string, card: unknown, now?: number): Done;
/** „დავასრულე“: the speaker gives up the floor (or the objector ends his protest). */
export declare function done(matchId: string, userId: string, now?: number): Done;
/** «პროტესტი!»: the other side, once per speech: the speaker's clock stops and the objector has 8 seconds. */
export declare function object(matchId: string, userId: string, now?: number): Done;
/** The judge keeps order: once per speech he cuts what is left of it. */
export declare function cut(matchId: string, userId: string, now?: number): Done;
export declare function vote(matchId: string, userId: string, guilty: unknown, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export interface CourtState {
    id: string;
    code: string;
    status: CourtStatus;
    hostId: string;
    maxPlayers: number;
    settings: {
        rounds: number;
    };
    phase: CourtPhase;
    left: number;
    total: number;
    step: number;
    round: number;
    rounds: number;
    roles: Roles | null;
    case: null | {
        title: string;
        story: string;
        facts: string[];
    };
    side: Side | null;
    speakers: string[];
    objection: {
        by: string;
    } | null;
    objected: boolean;
    cut: boolean;
    /** The witness's part in the story, and who plays it (null: his account is read out). */
    witness: null | {
        name: string;
        id: string | null;
    };
    timeline: Entry[];
    say: null | {
        id: string;
        text: string;
    };
    /** The card on the floor, and (a defence card) the accusation it answers; while the defence chooses, only the accusation. */
    card: null | {
        side: Side;
        text: string | null;
        against: string | null;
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
        score: number;
        ready: boolean;
        voted: boolean;
        role: CourtRole | null;
    }>;
    me: {
        playing: boolean;
        role: CourtRole | null;
        side: Side | null;
        /** `reply`: the defence card written for the accusation on the floor. */
        hand: Array<{
            id: number;
            text: string;
            hint: string;
            used: boolean;
            reply: boolean;
        }>;
        /** I am the witness: what I saw and how I was secretly told to tell it. */
        witness: {
            saw: string;
            lean: string;
        } | null;
        prompts: string[];
        vote: boolean | null;
        ready: boolean;
    };
    verdict: null | {
        guilty: boolean;
        tie: boolean;
        byJudge: boolean;
        punishment: string;
        punished: string;
        points: Record<string, number>;
        votes: Array<{
            from: string;
            guilty: boolean;
        }>;
    };
    final: null | {
        standings: Array<{
            id: string;
            name: string;
            score: number;
            place: number;
        }>;
        winners: string[];
        history: CourtHistory[];
    };
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: CourtMatch, viewerUserId: string, now?: number): CourtState;
/** Who may be heard in `court_<id>` at all (tokens and handshake): the players; watchers listen. It does not change per phase. */
export declare const courtVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** Who may be heard RIGHT NOW: in a speech only those who have the floor (in a protest only the objector); otherwise every player. */
export declare function courtCanPublish(m: CourtMatch, identity: string): boolean;
export declare const courtVoiceNow: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
export {};
//# sourceMappingURL=courtService.d.ts.map