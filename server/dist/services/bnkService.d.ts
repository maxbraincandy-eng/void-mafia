import { type Cat, type Card, type SpecialKind, type Scenario, type Epilogue, type Verdict, ENGINE, EXTRA_MAX } from './bnkCore.js';
import { type TurnVoice, type StallVerdict } from './bnkVoiceHealth.js';
import { chatMute, type ChatLine } from './tableChat.js';
import { type EpilogueInput } from './bnkAi.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE, EXTRA_MAX };
export declare const IDLE_CLOSE_MS = 60000;
export type BnkStatus = 'lobby' | 'play' | 'results';
export type BnkPhase = 'setup' | 'intro' | 'reveal' | 'speech' | 'discussion' | 'vote' | 'defense' | 'revote' | 'outcome' | 'last' | 'ending' | 'results';
export interface BnkPlayer extends Seat {
    left: boolean;
}
export interface BnkSettings {
    rounds: number | null;
    speech: number | null;
    discussion: number | null;
    special: boolean;
    narrate: boolean;
    hideOwn: boolean;
}
export declare const DEFAULT_SETTINGS: BnkSettings;
export declare const SPEECH_OPTIONS: number[];
export declare const DISCUSSION_OPTIONS: number[];
export declare function cleanSettings(input: unknown, cur: BnkSettings): BnkSettings;
/** The lengths a table of n people plays with, host's choices and defaults together (seconds). */
export declare function resolvedTimers(s: BnkSettings, n: number): {
    speech1: number;
    speech: number;
    discussion: number;
    rounds: number;
    schedule: number[];
};
declare const T0: {
    setupMin: number;
    setupHard: number;
    intro: number;
    reveal1: number;
    reveal: number;
    vote: number;
    lock: number;
    defense: number;
    revote: number;
    outcome: number;
    outcomeMin: number;
    last: number;
    endingMin: number;
    endingHard: number;
};
export declare function _setTiming(t: Partial<typeof T0> | null): void;
interface Special {
    kind: SpecialKind;
    used: boolean;
}
interface Votes {
    votes: Array<{
        from: string;
        to: string;
    }>;
    counts: Record<string, number>;
}
export interface Outcome {
    kind: 'out' | 'none' | 'cancel' | 'random' | 'carry';
    out: string[];
    carried: number;
    first: Votes | null;
    second: Votes | null;
    tied: string[];
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    n: number;
    cap: number;
    rounds: number;
    schedule: number[];
    timers: ReturnType<typeof resolvedTimers>;
    sc: Scenario | null;
    scSource: 'ai' | 'fallback' | null;
    cards: Record<string, Card[]>;
    shown: Record<string, boolean[]>;
    special: Record<string, Special>;
    alive: string[];
    out: Array<{
        id: string;
        round: number;
    }>;
    round: number;
    quota: number;
    picked: Set<string>;
    queue: string[];
    qi: number;
    votes: Record<string, string>;
    votes2: Record<string, string>;
    tied: string[];
    tieSlots: number;
    preOut: string[];
    first: Votes | null;
    immune: Set<string>;
    double: Set<string>;
    veto: Set<string>;
    cancel: boolean;
    intel: Record<string, Array<{
        target: string;
        cat: Cat;
        text: string;
        round: number;
    }>>;
    log: Array<{
        n: number;
        text: string;
    }>;
    logSeq: number;
    outcome: Outcome | null;
    ready: Set<string>;
    /** When the current speaker was first seen gone (0 = here), for the grace before the turn is skipped. */
    goneAt: number;
    botKey: string;
    botAt: Map<string, number>;
    botDone: Set<string>;
    /** The voice line of the current one-person turn (see bnkVoiceHealth.ts) and when each phone last sent through the p2p relay. */
    vh: TurnVoice | null;
    relayAt: Map<string, number>;
    epi: {
        state: 'pending' | 'ready';
        data: Epilogue | null;
        source: 'ai' | 'rules';
        fallback: Epilogue | null;
        reasons: string[];
        verdictByRules: Verdict;
    };
    survivors: string[];
    startedAt: number;
    endingAt: number;
    setupAt: number;
    outcomeAt: number;
}
export interface BnkMatch extends Table<BnkPlayer> {
    id: string;
    code: string;
    status: BnkStatus;
    hostId: string;
    maxPlayers: number;
    settings: BnkSettings;
    phase: BnkPhase;
    deadline: number;
    game: Game | null;
    gameNo: number;
    createdAt: number;
    idleSince: number | null;
}
export interface BnkRecord {
    at: number;
    bots?: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
    }>;
    winners: string[];
}
export declare function setMatchRecorder(fn: ((r: BnkRecord) => void) | null): void;
export declare function setBotChatHook(fn: ((m: BnkMatch, line: ChatLine) => void) | null): void;
export declare function setChangeHook(fn: ((m: BnkMatch) => void) | null): void;
export declare function _setScenarioGen(fn: (() => Promise<Scenario | null>) | null): void;
export declare function _setEpilogueGen(fn: ((i: EpilogueInput) => Promise<Epilogue | null>) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => BnkMatch | null;
export declare function getMatchByCode(code: string): BnkMatch | null;
export declare const isSpectator: (m: BnkMatch, userId: string) => boolean;
export declare function tableOf(userId: string): BnkMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): BnkMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: BnkMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: BnkMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): BnkMatch | null;
export declare function leaveMatch(matchId: string, userId: string): BnkMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: BnkMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): BnkMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: BnkPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): BnkMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface BnkListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: BnkStatus;
}
export interface BnkWatchItem extends BnkListItem {
    spectatorCount: number;
}
export declare const listMatches: () => BnkListItem[];
export declare const listWatchable: () => BnkWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = BnkMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: BnkMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: BnkMatch, now?: number): TickOut | null;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
/** "I am ready" in the intro and in the discussion (and "go on" after a vote): when everybody here is, the phase ends early. */
export declare function ready(matchId: string, userId: string, on?: boolean): Done;
/** The card a player opens in the reveal phase (round 1: besides the profession, which is already open). */
export declare function reveal(matchId: string, userId: string, cat: unknown): Done;
/** The speaker is done: the next turn starts at once. */
export declare function endTurn(matchId: string, userId: string, now?: number): Done;
/** A secret vote for one other player; it can be changed until the vote closes. In the revote only the tied can be chosen. */
export declare function vote(matchId: string, userId: string, target: unknown): Done;
export interface SpecialArgs {
    target?: unknown;
    cat?: unknown;
}
/** The special card: once per game, in the talking phases, with the choices it needs. Resolved here, on the spot. */
export declare function useSpecial(matchId: string, userId: string, a?: SpecialArgs): Done;
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export declare function rematch(matchId: string, byUserId: string): Done;
/** "კიდევ ერთი თამაში": same room, a new game at once (a table that is too small goes back to the lobby). */
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare const activeMatches: () => BnkMatch[];
/** In a game that is going on, eliminated players and watchers talk in a chat the players at the table do not see. */
export declare function isGhost(m: BnkMatch, userId: string): boolean;
/** Writes a line; a ghost's is marked (watcher: true) and meant for ghosts only. */
export declare function say(m: BnkMatch, userId: string, text: unknown, now?: number): {
    line: ChatLine;
    ghost: boolean;
} | string | null;
/** Who sees a line: everybody, or (a ghost's) the eliminated and the watchers. */
export declare function audience(m: BnkMatch, ghost: boolean): Seat[];
export declare function history(m: BnkMatch, viewerUserId: string): ChatLine[];
export { chatMute };
export interface BnkState {
    id: string;
    code: string;
    status: BnkStatus;
    hostId: string;
    maxPlayers: number;
    settings: BnkSettings;
    resolved: {
        speech1: number;
        speech: number;
        discussion: number;
        rounds: number;
        schedule: number[];
        cap: number;
        roundsMin: number;
        roundsMax: number;
    };
    phase: BnkPhase;
    left: number;
    round: number;
    rounds: number;
    extra: number;
    quota: number;
    cap: number;
    aliveCount: number;
    scenario: Scenario | null;
    aiAvailable: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        bot: boolean;
        connected: boolean;
        left: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        alive: boolean;
        outRound: number | null;
        shown: Array<{
            cat: Cat;
            text: string;
        }>;
        picked: boolean;
        voted: boolean;
        ready: boolean;
    }>;
    speaker: {
        id: string;
        kind: 'speech' | 'defense' | 'last';
        index: number;
        total: number;
    } | null;
    me: {
        playing: boolean;
        alive: boolean;
        cards: Array<{
            cat: Cat;
            text: string;
            shown: boolean;
        }>;
        special: {
            kind: SpecialKind;
            used: boolean;
        } | null;
        intel: Array<{
            target: string;
            cat: Cat;
            text: string;
            round: number;
        }>;
        vote: string | null;
        ready: boolean;
        mustPick: boolean;
        flags: {
            immune: boolean;
            double: boolean;
        };
    };
    tie: null | {
        tied: string[];
        slots: number;
    };
    tally: null | {
        first: Votes | null;
        second: Votes | null;
    };
    outcome: null | {
        kind: Outcome['kind'];
        out: string[];
        carried: number;
        tied: string[];
    };
    roundFlags: {
        cancelled: boolean;
    };
    log: Array<{
        n: number;
        text: string;
    }>;
    final: null | {
        survivors: string[];
        eliminated: Array<{
            id: string;
            round: number;
        }>;
        cards: Record<string, Card[]>;
        scenario: Scenario;
        epilogue: {
            text: string;
            verdict: Verdict;
            verdictWord: string;
            lines: Record<string, string>;
            source: 'ai' | 'rules';
        };
    };
    ending: null | {
        survivors: string[];
    };
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    /** Who speaks after the current speaker (a person who is here), so his phone can get its voice line ready. */
    nextSpeaker: string | null;
    /** The speaker whose voice line is being mended (the table is told). */
    voiceTrouble: string | null;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: BnkMatch, viewerUserId: string, now?: number): BnkState;
export type VoiceReadyRole = 'now' | 'next' | 'none';
/** A phone says its voice line is ready (or is not): kept for the diagnostics; the turn is never held back by it. */
export declare function voiceReady(matchId: string, userId: string, ok: boolean, why: unknown, now?: number): {
    ok: boolean;
    role: VoiceReadyRole;
} | null;
/**
 * A listener hears nothing from the speaker, 2 s into his turn. Returns what the caller (bnk.ts) must do: tell the speaker's phone to rebuild its
 * line (`rebuild`), tell the table (`banner`, the state changed), or nothing.
 */
export declare function voiceStall(matchId: string, reporterId: string, now?: number): {
    act: StallVerdict;
    speaker: string | null;
};
/** A packet of the speaker went through the p2p relay (the server sees it; direct lines it does not). */
export declare function bnkNoteAudio(room: string, identity: string, now?: number): void;
/** Relay rooms: a speaker whose packets do not arrive 2 s into his turn is told to rebuild his line. `changed`: the banner went up or down. */
export declare function voiceTick(m: BnkMatch, now: number): {
    rebuild: string | null;
    changed: boolean;
};
export declare const bnkVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in `bnk_<id>` at all (the join rule, for LiveKit tokens, the SFU and the p2p handshake): the people at the table. It does NOT
 * change per phase: the speaker changes every few seconds and a line cannot be re-made that fast, so a token made in the middle of a speech must
 * still be able to speak in the next one. The per-phase rule is bnkVoiceNow, which the p2p relay asks for every packet.
 */
export declare const bnkVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/**
 * Who may be heard RIGHT NOW: everybody at the table in the lobby, in the open discussion (the alive) and in the results; in the one-person turns
 * (a speech, a defense, a last word) ONLY the speaker; in every other phase (intro, reveal, vote, outcome, ending) nobody. The expelled and the
 * watchers only listen. Pure, so the tests and the relay can ask it for every packet.
 */
export declare function bnkCanPublish(m: Pick<BnkMatch, 'status' | 'phase' | 'game'>, userId: string): boolean;
export declare const bnkVoiceNow: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare const allMatches: () => BnkMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=bnkService.d.ts.map