import { type LiesQuestion } from '../liesQuestions.js';
import { type Who, type Seat } from './tableKit.js';
export type LiesStatus = 'waiting' | 'writing' | 'guessing' | 'reveal' | 'finished';
export declare const TRUTH_POINTS = 1000;
export declare const FOOL_POINTS = 500;
export interface LiesPlayer extends Seat {
    seat: number;
    score: number;
    bluff: string | null;
    guessId: string | null;
}
/** A shuffled option shown in the guessing phase. */
interface LiesOption {
    id: string;
    text: string;
    isTruth: boolean;
    authorIds: string[];
}
export interface LiesRevealEntry {
    optionId: string;
    text: string;
    isTruth: boolean;
    authorNames: string[];
    pickedBy: {
        userId: string;
        nickname: string;
    }[];
}
export interface LiesReveal {
    prompt: string;
    truth: string;
    category: string;
    entries: LiesRevealEntry[];
    deltas: {
        userId: string;
        nickname: string;
        delta: number;
    }[];
}
/**
 * Somebody who walked out (or was removed) after the game had begun. They are no longer at the table — no
 * turn, nothing to wait for, no win, no voice — but the points they had stay on the scoreboard as a dimmed line,
 * so the others can still see what the game was.
 */
export interface LiesDeparted {
    userId: string;
    nickname: string;
    score: number;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface LiesMatch {
    id: string;
    code: string;
    /** პირადი ოთახი (services/tablePrivacy.ts). */
    isPrivate?: boolean;
    allowWatch?: boolean;
    status: LiesStatus;
    hostId: string;
    maxPlayers: number;
    players: LiesPlayer[];
    /** Watching: the screen and the sound, never a seat. */
    spectators: Seat[];
    /** Removed by the host or by staff: they do not get back in. */
    kicked: Set<string>;
    /** When each "wake up" was last sent, by `from>to`. */
    nudgedAt: Map<string, number>;
    /** Who left a game under way, with what they had scored (see LiesDeparted). */
    departed: LiesDeparted[];
    /**
     * Bluffs written this round by somebody who has since left. They stay in the round as options: the others
     * may already be reading them, and a round whose choices change under the guessers is a worse round.
     */
    orphanBluffs: {
        userId: string;
        text: string;
    }[];
    settings: {
        rounds: number;
        writeSeconds: number;
        guessSeconds: number;
    };
    round: number;
    question: LiesQuestion | null;
    usedQuestionIds: string[];
    options: LiesOption[] | null;
    endsAt: number;
    reveal: LiesReveal | null;
    winnerIds: string[];
    dissolved: boolean;
    createdAt: number;
}
export interface LiesPublicState {
    id: string;
    code: string;
    status: LiesStatus;
    hostId: string;
    maxPlayers: number;
    players: {
        userId: string;
        nickname: string;
        seat: number;
        bot: boolean;
        connected: boolean;
        score: number;
        done: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** Left a game under way: shown dimmed on the scoreboard, never a winner. */
    departed: LiesDeparted[];
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** The viewer is watching, not playing. */
    amSpectator: boolean;
    /** Seats a watcher could still take (0 = none); only meaningful to a watcher (the shared "take a seat" bar). */
    seatsFree: number;
    /** The viewer may remove people from this table: the host, or staff. */
    canModerate: boolean;
    settings: {
        rounds: number;
        writeSeconds: number;
        guessSeconds: number;
    };
    round: number;
    prompt: string | null;
    category: string | null;
    endsAt: number;
    myBluff: string | null;
    bluffRejected: boolean;
    options: {
        id: string;
        text: string;
        mine: boolean;
    }[] | null;
    myGuess: string | null;
    reveal: LiesReveal | null;
    winnerIds: string[];
    dissolved: boolean;
    myUserId: string;
}
export interface LiesListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: LiesStatus;
    rounds: number;
}
/** A table that can be watched: in its lobby or being played. */
export interface LiesWatchItem extends LiesListItem {
    spectatorCount: number;
}
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts: {
    maxPlayers?: number;
    rounds?: number;
}, who?: Who): LiesMatch;
export declare function getMatch(id: string): LiesMatch | null;
export declare function getMatchByCode(code: string): LiesMatch | null;
export declare function getMatchForSocket(socketId: string): LiesMatch | null;
export declare function isSpectator(m: LiesMatch, userId: string): boolean;
export declare function listMatches(): LiesListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): LiesWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: LiesMatch;
    isNew: boolean;
} | null;
/**
 * Watch a table: in the lobby or in play, never one that is over. A watcher is not a player — no seat, no
 * bluff, no guess — and is not counted when the table is full, when it is time to start, or when everyone
 * has written or picked. A player asking to watch their own table is simply back at it.
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: LiesMatch;
    isNew: boolean;
} | null;
/** A watcher walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): LiesMatch | null;
/** A game under way needs this many people who are there to go on. */
export declare const MIN_TO_GO_ON = 2;
/** Stand up from the table as a player. The game goes on without them — see removePlayer. */
export declare function leaveMatch(matchId: string, userId: string): LiesMatch | null;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): LiesMatch | null;
/**
 * Remove someone from the table: the host may, and so may staff at the table. A host can be removed too (by
 * staff), and the table passes on. The person removed cannot sit back down here, to play or to watch.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: LiesMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): LiesMatch | null;
/** "Wake up": players only, rate-limited per pair (see tableKit.nudgeTarget). */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: LiesPlayer;
} | 'cooldown' | null;
/**
 * Re-attach a player who came back on a new socket.
 *
 * A phone that locks its screen for half a minute gets a fresh socket id, and
 * the match still holds the dead one — so the player stops receiving state and
 * their screen freezes mid-round while their voice, on a separate connection,
 * carries on as if nothing happened. Identity is what survives that, so this
 * looks the player up by id and re-points the row.
 *
 * Also the answer to a full page reload: the client keeps nothing, the server
 * remembers which match this player is in, so asking is enough to get back.
 * A watcher is re-pointed the same way while they are still listed; one who
 * was dropped sits down again from the client.
 */
export declare function resumeForUser(userId: string, socketId: string): LiesMatch | null;
export declare function disconnectSocket(socketId: string): string | null;
export declare function addBot(matchId: string, byUserId: string): {
    ok: boolean;
    error?: string;
};
export declare function removeBot(matchId: string, byUserId: string, botId: string): {
    ok: boolean;
    error?: string;
};
/** Bots write a lie and later pick an option, each after a human-like pause. True when somebody acted. */
export declare function botsAct(m: LiesMatch, now: number, timers: Map<string, number>, rnd?: () => number): boolean;
export declare function startMatch(matchId: string, byUserId: string): LiesMatch | null;
export type BluffResult = 'ok' | 'rejected_truth' | 'invalid';
/** Submit a bluff during the writing phase. Rejects an empty bluff or the truth. */
export declare function submitBluff(matchId: string, byUserId: string, text: string): {
    match: LiesMatch;
    result: BluffResult;
} | null;
export declare function clearRejected(userId: string): void;
/** Build shuffled options (merged bluffs + truth) and move to guessing. */
export declare function beginGuessing(m: LiesMatch): void;
/** Pick which option is the truth. A player may not pick their own bluff. */
export declare function submitGuess(matchId: string, byUserId: string, optionId: string): LiesMatch | null;
/** Force the current phase to end (timer fired). */
export declare function forcePhaseEnd(matchId: string): LiesMatch | null;
/**
 * Who may move the table on from the reveal: the host — or, while the host's phone is away (a locked screen,
 * a dropped connection), any player who is there, so the table is never stuck waiting for somebody who
 * cannot press the button.
 */
export declare function canAdvance(m: LiesMatch, userId: string): boolean;
/** Host advances from reveal: next round, or final results after the last one. */
export declare function nextRound(matchId: string, byUserId: string): LiesMatch | null;
export declare function rematch(matchId: string, byUserId: string): LiesMatch | null;
/**
 * One viewer's version of the table. A watcher is sent what a player sees with nothing of their own: the
 * prompt, the clock, who is done, the shuffled options while everybody picks (never which is the truth, never
 * whose they are), the reveal once it comes, and the scoreboard. Nobody's bluff before the options are dealt,
 * and the truth only in the reveal — for a player and a watcher alike.
 */
export declare function getSafeState(m: LiesMatch, viewerUserId: string): LiesPublicState;
/** The voice room of a match is named after it — the client and the token route both rely on this. */
export declare const liesVoiceRoom: (matchId: string) => string;
/** Who may be HEARD in a table's voice room: its players. A watcher, or anybody else, only listens. */
export declare const liesVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => LiesMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
export {};
//# sourceMappingURL=liesService.d.ts.map