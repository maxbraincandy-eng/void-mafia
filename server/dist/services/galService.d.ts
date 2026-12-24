/**
 * გალერეა — the rooms, the rounds, the drawings and the votes.
 *
 * Everybody in the room is given the same thing to draw and the same time to draw it; then the drawings are shown
 * without names and everybody votes for the ones they like best (never their own); then the names are shown, with
 * who got what. After the last round the points decide. A round may come with a twist — one line only, drawing
 * blind, one colour, half the time — if the host has switched twists on.
 *
 * Three to sixteen sit in a room and play; anybody else may watch (the screen and the voice, never a vote). The host
 * chooses the number of rounds, the time to draw and whether there are twists. Nothing is played in real time: a
 * room is a state with a deadline, and the loop only looks at the deadlines. A drawing is a list of strokes (small
 * whole numbers) sent once, when the player is done or when the time is up; nothing else a phone says is believed.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts). Rooms are held
 * in memory, like the other table games: a restart ends the match in progress.
 */
import type { MatchRecord } from './galStats.js';
import { type Twist } from './galPrompts.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export declare const ENGINE = 1;
export declare const MAX_PLAYERS = 16;
export declare const MIN_PLAYERS = 3;
export declare const ROUND_CHOICES: readonly number[];
export declare const TIME_CHOICES: readonly number[];
export declare const DEFAULT_ROUNDS = 5;
export declare const DEFAULT_TIME = 45;
export declare const VOTE_SECS = 30;
export declare const REVEAL_SECS = 12;
export declare const COUNT_SECS = 4;
/** A vote: each person may give this many, to different drawings. */
export declare const VOTES_EACH = 3;
export declare const WINNER_BONUS = 3;
export declare const DREW_BONUS = 1;
export declare const IDLE_CLOSE_MS = 60000;
/** The drawing board: 1000 across and 750 down. */
export declare const BOARD_W = 1000;
export declare const BOARD_H = 750;
export declare const COLORS = 12;
export declare const WIDTHS = 4;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "😱", "🎨", "👑", "🤯", "💩"];
export declare const EMOTE_GAP_MS = 1200;
export type GalStatus = 'lobby' | 'play' | 'results';
export type GalPhase = 'count' | 'draw' | 'vote' | 'reveal';
/** One line: a colour, a width (both small numbers, the client knows the palette) and points, x y x y … */
export interface Stroke {
    c: number;
    w: number;
    p: number[];
}
export interface GalPlayer extends Seat {
    score: number;
    /** Left in the middle of a match: not at the table any more, though what they scored stays on the board. */
    left: boolean;
    roundsWon: number;
    votesGot: number;
}
export interface Drawing {
    userId: string;
    strokes: Stroke[];
    at: number;
}
export interface RoundResult {
    round: number;
    prompt: string;
    twist: Twist;
    entries: Array<{
        userId: string;
        nickname: string;
        votes: number;
        points: number;
        won: boolean;
        strokes: Stroke[];
    }>;
}
export interface GalMatch extends Table<GalPlayer> {
    id: string;
    code: string;
    status: GalStatus;
    hostId: string;
    maxPlayers: number;
    rounds: number;
    drawSecs: number;
    twists: boolean;
    /** The round in play (from 1), what is to be drawn and the twist. */
    round: number;
    prompt: string;
    twist: Twist;
    phase: GalPhase;
    /** When the phase ends (ms), and for the draw phase the moment its time was meant to end. */
    deadline: number;
    drawings: Map<string, Drawing>;
    /** Voter → the userIds they chose. */
    votes: Map<string, string[]>;
    /** The order the drawings are shown in during the vote (the same for everybody, not the order they came in). */
    order: string[];
    /** What this round came to, once it is revealed. */
    last: RoundResult | null;
    /** Every round's, for the end. */
    history: RoundResult[];
    usedPrompts: Set<number>;
    winnerIds: string[];
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
    startedAt: number;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function getMatch(id: string): GalMatch | null;
export declare function getMatchByCode(code: string): GalMatch | null;
export declare const isSpectator: (m: GalMatch, userId: string) => boolean;
export declare function tableOf(userId: string): GalMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts?: {
    rounds?: unknown;
    time?: unknown;
    twists?: unknown;
}, who?: Who, now?: number): GalMatch;
/** Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket. */
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GalMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GalMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): GalMatch | null;
export declare function leaveMatch(matchId: string, userId: string): GalMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: GalMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): GalMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: GalPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): GalMatch | null;
/** A connection went. A watcher is not watching any more; in a lobby a player is as good as gone; in a match the seat is kept for a moment. */
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface GalListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: GalStatus;
    rounds: number;
}
export interface GalWatchItem extends GalListItem {
    spectatorCount: number;
}
export declare function listMatches(): GalListItem[];
export declare function listWatchable(): GalWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = GalMatch> = {
    ok: true;
    match: T;
} | Refusal;
/** The host's choices: the number of rounds, the time to draw, the twists. */
export declare function setOptions(matchId: string, byUserId: string, o: {
    rounds?: unknown;
    time?: unknown;
    twists?: unknown;
}): Done;
export declare function startBlock(m: GalMatch): string | null;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** How long this round's drawing time is. */
export declare const drawSecsOf: (m: Pick<GalMatch, "drawSecs" | "twist">) => number;
/** Clean what a phone sent as its drawing: whole numbers on the board, a bounded number of lines and points; null if it is not one. */
export declare function cleanStrokes(raw: unknown, twist?: Twist): Stroke[] | null;
/** A phone's drawing, once: when the player is done or the time is up. A second one replaces the first until the time is out. */
export declare function submitDrawing(matchId: string, userId: string, strokes: unknown, now?: number): Done<GalMatch>;
/** A vote: up to three different drawings, none of them the voter's own. Replaces the voter's earlier choice. */
export declare function vote(matchId: string, userId: string, ids: unknown, now?: number): Done<GalMatch>;
export interface TickOut {
    /** A screen shows something new (a phase began, a vote came in): send everybody the state. */
    changed: boolean;
    /** The drawings are to be sent (the vote began, or the reveal). */
    drawings: boolean;
    closed?: boolean;
}
/** Move the room on by the clock. Null when nothing happened. */
export declare function advance(m: GalMatch, now?: number): TickOut | null;
/** The host opens the room again for another match, with whoever is still there. */
export declare function rematch(matchId: string, byUserId: string): Done;
/** Every room in a match: what the loop looks after. */
export declare function activeMatches(): GalMatch[];
export interface GalPlayerView {
    userId: string;
    nickname: string;
    score: number;
    connected: boolean;
    left: boolean;
    roundsWon: number;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    /** In the draw phase: handed in. In the vote: voted. */
    done: boolean;
}
export interface GalState {
    id: string;
    code: string;
    status: GalStatus;
    hostId: string;
    maxPlayers: number;
    rounds: number;
    drawSecs: number;
    twists: boolean;
    round: number;
    prompt: string;
    twist: Twist;
    phase: GalPhase;
    /** Milliseconds left in the phase, as of the moment this was made. */
    left: number;
    total: number;
    players: GalPlayerView[];
    spectators: ReturnType<typeof publicWatchers>;
    /** This round's result, in the reveal; and for the end, every round's without the strokes. */
    last: Omit<RoundResult, 'entries'> & {
        entries: Array<Omit<RoundResult['entries'][number], 'strokes'>>;
    } | null;
    winnerIds: string[];
    /** Whose own drawing the viewer made (so it is not shown as votable), and what they have voted for. */
    myVotes: string[];
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
    /** For the end: the best drawing of each round. */
    gallery: Array<{
        round: number;
        prompt: string;
        twist: Twist;
        userId: string;
        nickname: string;
        votes: number;
    }>;
}
export declare function stateFor(m: GalMatch, viewerUserId: string, now?: number): GalState;
/** The drawings of the round, for the screens: without names during the vote, with names and votes at the reveal; and the best of each round at the end. */
export interface GalDrawings {
    id: string;
    round: number;
    phase: GalPhase | 'results';
    items: Array<{
        key: string;
        strokes: Stroke[];
        mine?: boolean;
        userId?: string;
        nickname?: string;
        votes?: number;
        won?: boolean;
        points?: number;
    }>;
}
export declare function drawingsOf(m: GalMatch, viewerUserId?: string): GalDrawings | null;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const galVoiceRoom: (matchId: string) => string;
export declare const galVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => GalMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=galService.d.ts.map