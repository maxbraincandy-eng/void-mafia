/**
 * გატეხილი ტელეფონი — the rooms, the chains, the steps and the laughs.
 *
 * Everybody starts a chain by writing a phrase. Then every chain is passed on, one player at a time: the next sees only
 * what was just made and has to draw it, the one after sees only that drawing and has to say in words what it is, and so
 * on — a drawing, a sentence, a drawing… Nobody sees a chain's start. At the end every chain is shown from its first
 * phrase to its last, one entry at a time, and everybody laughs (a tap) at the entries that made them laugh; the laughs
 * a player's entries got are their points.
 *
 * Four to twelve play; anybody else may watch (the screen and the voice). The host chooses how many steps a chain goes
 * through (never more than there are players, so that nobody gets a chain twice) and how long to draw. Nothing is played
 * in real time: a room is a state with a deadline, and the loop only looks at the deadlines.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts).
 */
import { type Stroke } from './galService.js';
import type { MatchRecord } from './telStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };
export type { Stroke };
export declare const ENGINE = 1;
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 4;
export declare const STEP_CHOICES: readonly number[];
export declare const TIME_CHOICES: readonly number[];
export declare const DEFAULT_STEPS = 6;
export declare const DEFAULT_TIME = 60;
export declare const WRITE_SECS = 40;
export declare const COUNT_SECS = 3;
/** In the reveal: how long each kind of entry is on the screen, and how long a finished chain is left for laughing. */
export declare const SHOW_TEXT_SECS = 4;
export declare const SHOW_DRAW_SECS = 6;
export declare const END_CHAIN_SECS = 6;
export declare const IDLE_CLOSE_MS = 60000;
export declare const MAX_TEXT = 90;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "😱", "🎨", "👑", "🤯", "💩"];
export declare const EMOTE_GAP_MS = 1200;
export type TelStatus = 'lobby' | 'play' | 'results';
export type TelPhase = 'count' | 'act' | 'reveal';
export type Kind = 'text' | 'draw';
export interface TelEntry {
    userId: string;
    nickname: string;
    kind: Kind;
    text: string;
    strokes: Stroke[];
}
export interface TelChain {
    owner: string;
    ownerName: string;
    entries: TelEntry[];
}
export interface TelPlayer extends Seat {
    score: number;
    left: boolean;
}
export interface TelMatch extends Table<TelPlayer> {
    id: string;
    code: string;
    status: TelStatus;
    hostId: string;
    maxPlayers: number;
    steps: number;
    drawSecs: number;
    /** The seats in the order the chains are passed: fixed when the match begins. */
    order: string[];
    /** The steps this match really has: never more than the people in it. */
    totalSteps: number;
    step: number;
    phase: TelPhase;
    deadline: number;
    chains: TelChain[];
    /** What each has handed in for this step. */
    pending: Map<string, {
        text?: string;
        strokes?: Stroke[];
    }>;
    /** The reveal: which chain, and how many of its entries are on the screen (the number past the last is the time to laugh). */
    ri: number;
    ei: number;
    /** "chain:entry" → who laughed. */
    laughs: Map<string, Set<string>>;
    winnerIds: string[];
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare const getMatch: (id: string) => TelMatch | null;
export declare function getMatchByCode(code: string): TelMatch | null;
export declare const isSpectator: (m: TelMatch, userId: string) => boolean;
export declare function tableOf(userId: string): TelMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts?: {
    steps?: unknown;
    time?: unknown;
}, who?: Who, now?: number): TelMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: TelMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: TelMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): TelMatch | null;
export declare function leaveMatch(matchId: string, userId: string): TelMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: TelMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): TelMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: TelPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): TelMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface TelListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: TelStatus;
    steps: number;
}
export interface TelWatchItem extends TelListItem {
    spectatorCount: number;
}
export declare const listMatches: () => TelListItem[];
export declare const listWatchable: () => TelWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = TelMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function setOptions(matchId: string, byUserId: string, o: {
    steps?: unknown;
    time?: unknown;
}): Done;
export declare function startBlock(m: TelMatch): string | null;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** What kind of thing is made at a step: a phrase first, then a drawing, a sentence, a drawing… */
export declare const kindOf: (step: number) => Kind;
/** The chain a player works on at a step: they start the one they are named after and pass them on round the table. */
export declare function chainIndexOf(m: Pick<TelMatch, 'order'>, userId: string, step: number): number;
/** What a player has been given to work on right now: null if nothing (a watcher, step one). */
export declare function taskOf(m: TelMatch, userId: string): {
    kind: Kind;
    text: string;
    strokes: Stroke[];
    chain: number;
} | null;
/** The clean text of a phrase: one line, bounded, no control characters. */
export declare function cleanText(raw: unknown): string;
/** A phone's work for this step: a phrase or a drawing, as the step wants. A second one replaces the first until the time is out. */
export declare function submit(matchId: string, userId: string, body: {
    text?: unknown;
    strokes?: unknown;
}, now?: number): Done;
export interface TickOut {
    changed: boolean;
    chains: boolean;
    closed?: boolean;
}
/** Move the room on by the clock. Null when nothing happened. */
export declare function advance(m: TelMatch, now?: number): TickOut | null;
/** The host moves the reveal on (a chain they have laughed enough at), or to the next chain. */
export declare function hostNext(matchId: string, byUserId: string, what: unknown, now?: number): Done;
/** A laugh at an entry of the chain being shown, once each, never at one's own; tapping again takes it back. */
export declare function laugh(matchId: string, userId: string, entry: unknown): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => TelMatch[];
export interface TelPlayerView {
    userId: string;
    nickname: string;
    score: number;
    connected: boolean;
    left: boolean;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    done: boolean;
}
export interface TelState {
    id: string;
    code: string;
    status: TelStatus;
    hostId: string;
    maxPlayers: number;
    steps: number;
    drawSecs: number;
    totalSteps: number;
    step: number;
    phase: TelPhase;
    kind: Kind;
    left: number;
    total: number;
    players: TelPlayerView[];
    spectators: ReturnType<typeof publicWatchers>;
    /** What the viewer has been given to work on (the last thing made in their chain), and whether they have handed in. */
    task: {
        kind: Kind;
        text: string;
        strokes: Stroke[];
    } | null;
    /** The reveal: the chain and how many entries are shown; its owner's name; how many laughed at each entry, and which the viewer did. */
    ri: number;
    ei: number;
    chainCount: number;
    laughs: number[];
    myLaughs: number[];
    winnerIds: string[];
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: TelMatch, viewerUserId: string, now?: number): TelState;
/** Every chain in full, with the laughs each entry got: sent when the reveal begins (the screen shows as much as the state says) and at the end. */
export interface TelChains {
    id: string;
    final: boolean;
    chains: Array<{
        owner: string;
        ownerName: string;
        entries: Array<TelEntry & {
            laughs: number;
        }>;
    }>;
}
export declare function chainsOf(m: TelMatch): TelChains | null;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const telVoiceRoom: (matchId: string) => string;
export declare const telVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => TelMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=telService.d.ts.map