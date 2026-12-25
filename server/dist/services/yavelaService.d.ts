/**
 * ყაველას თავგადასავალი — the rooms, the rounds, and what a phone is allowed to claim.
 *
 * Everybody in a room plays the same rain (one seed, see yavelaSchedule.ts) at the same moment, on
 * their own phone, and the server only keeps the score. It does not see the finger. So it cannot be
 * told anything it cannot check against the rain itself: a claim is counts of what was caught, a
 * number of hits, and how far into the run it was made — and every one of them is cut down to
 * what could have reached him by then, and to what the clock allows. The points are never taken
 * from the phone; they are worked out here from the counts.
 *
 * There is no time limit. A run ends when the third life goes, so what ends a room's round is
 * everyone having finished — and, so that nobody can hold a room hostage by walking away, a player
 * who has stopped reporting is counted finished after a while, and a round that has lasted for ever
 * is closed (see STALE_MS and MAX_ROUND_MS).
 *
 * That is not a proof an honest hand was behind the phone — nothing short of replaying the finger
 * is — but it bounds what a dishonest one can claim to a perfect round, which is a ceiling worth a
 * joke, not a leaderboard worth cheating for.
 *
 * Rooms are held in memory, like the other table games: a restart ends the round in progress.
 */
import { Rain, type Counts } from './yavelaSchedule.js';
export declare const MAX_PLAYERS = 8;
/** People who may sit and watch one room: no seat, no score, and nothing they do reaches the players. */
export declare const MAX_SPECTATORS = 30;
/** Where a player's thumb is is not told to the watchers more often than this. */
export declare const MIN_POS_GAP_MS = 30;
/** From "start" to the first thing appearing: time to see who is in, and to get a thumb ready. */
export declare const COUNTDOWN_MS = 4000;
/** After a round has been closed for being too long, how long the last claims may still arrive. */
export declare const GRACE_MS = 2500;
/**
 * A phone that is playing says so several times a second. One that has said nothing for this long is
 * not playing any more — its screen is off, its network gone — and the room does not wait for it.
 */
export declare const STALE_MS = 20000;
/** However well they play, a round is closed after this long. It is a fence, not a rule: nobody gets near it. */
export declare const MAX_ROUND_MS: number;
/** A phone is not heard more often than this; its final word always is. */
export declare const MIN_REPORT_GAP_MS = 100;
/** How far ahead of the server's clock a phone may say it has played — a slow network, not a head start. */
export declare const CLOCK_SLACK_MS = 2000;
/**
 * A hand counts toward the rank only if the player was in the round for this long. Anyone can open
 * and close rounds as fast as they can type; this is the floor under what "played" has to mean. It
 * sits below the quickest honest end (three hits need hazards that have arrived, and a protected
 * second between each) so a real round is never turned down.
 */
export declare const MIN_HAND_MS = 4000;
export type Status = 'lobby' | 'round' | 'results';
/** How someone looks and whether their medals can be kept (a guest has no profile to keep them on). */
export interface Who {
    avatar?: string;
    avatarUrl?: string | null;
    frame?: string | null;
    saved?: boolean;
    rounds?: number;
}
export interface YPlayer {
    userId: string;
    socketId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    connected: boolean;
    saved: boolean;
    /** Hands played so far — the rank star is drawn from it. */
    rounds: number;
    counts: Counts;
    hits: number;
    /** How far into the run this player has got, as last claimed. */
    ms: number;
    finished: boolean;
    lastReportAt: number;
    /** When this player's position was last passed on to the watchers. */
    lastPosAt: number;
}
/** Somebody watching. A phone that drops is simply not watching any more and sits down again by the code. */
export interface YSpectator {
    userId: string;
    socketId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface YMatch {
    id: string;
    code: string;
    /** პირადი ოთახი (services/tablePrivacy.ts). */
    isPrivate?: boolean;
    allowWatch?: boolean;
    hostId: string;
    status: Status;
    maxPlayers: number;
    players: YPlayer[];
    spectators: YSpectator[];
    createdAt: number;
    round: number;
    seed: number;
    startAt: number;
    /** How many were in the room when the round began — a cup for winning needs somebody to beat. */
    startedWith: number;
    schedule: Rain | null;
    results: YResult[] | null;
}
export interface YResult {
    userId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    rounds: number;
    counts: Counts;
    hits: number;
    points: number;
    rank: number;
    won: boolean;
    /** Cups added to what they hold: the ones they caught, and the one for winning. */
    cupsGained: number;
    saved: boolean;
    /** Whether this round was played long enough to count as a hand (and to keep what was won). */
    counted: boolean;
    /** A private room's round: nothing of it is kept. */
    closed?: boolean;
}
/** What to write down for someone when a round is over. */
export interface Award {
    userId: string;
    bronze: number;
    silver: number;
    gold: number;
    cups: number;
    points: number;
    won: boolean;
}
export interface Claim {
    counts: Counts;
    hits: number;
    ms: number;
}
/**
 * Cut a claim down to what could be true. `maxMs` is how far into the run the clock allows.
 * Anything that is not a plain count of the right kind is read as zero.
 */
export declare function clampClaim(schedule: Rain, raw: unknown, maxMs: number): Claim;
export declare function getMatch(id: string): YMatch | null;
export declare function getMatchByCode(code: string): YMatch | null;
export declare function tableOf(userId: string): YMatch | null;
export declare function createMatch(userId: string, socketId: string, nickname: string, who?: Who, now?: number): YMatch;
/** Sit down in a room that has not started. Somebody already in it is simply back on a new socket. */
export declare function joinMatch(code: string, userId: string, socketId: string, nickname: string, who?: Who): YMatch | null;
/**
 * Sit down to watch a room: in its lobby, in the middle of a round, or over its results — never in one
 * with nobody left in it. A watcher is not a player: they take no seat, they are not counted when the
 * room is full or when it is time to close a round, and they can neither report nor start anything.
 * Somebody who is already playing here and asks to watch is simply back at their own seat.
 */
export declare function spectateMatch(code: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: YMatch;
    isNew: boolean;
} | null;
export declare const isWatcher: (m: YMatch, userId: string) => boolean;
/** Walk out. The room goes on without them — the host passes to someone still there. */
export declare function leaveMatch(matchId: string, userId: string): YMatch | null;
export declare function listMatches(): Array<{
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
}>;
export interface YWatchItem {
    id: string;
    code: string;
    hostName: string;
    status: Status;
    playerCount: number;
    maxPlayers: number;
    spectatorCount: number;
    names: string[];
}
/** Rooms somebody can sit down to watch: any with a player still on the line, whatever it is doing. */
export declare function listWatchable(): YWatchItem[];
/**
 * The host starts the round. The seed is chosen now and not before, so nobody can have worked out
 * the rain while they were still waiting in the lobby.
 */
export declare function startMatch(matchId: string, byUserId: string, now?: number, seed?: number): YMatch | null;
/**
 * Take a phone's word for how it is going. Returns whether it was taken. Claims only ever go up: a
 * late or repeated one cannot take back what an earlier one said.
 */
export declare function report(matchId: string, userId: string, raw: unknown, now?: number, final?: boolean): boolean;
/**
 * Where a player's thumb is, to be shown to the watchers — and to nobody else, since the other players
 * are busy with a rain of their own. Only somebody still playing in a round that is on may say it, and
 * not more often than a person could move: the answer is the position to pass on, cut down to the
 * arena, or null when this is not to be passed on.
 */
export declare function relayPos(matchId: string, userId: string, rawX: unknown, now?: number): number | null;
/** The voice room of a Yavela room is named after it — the client and the token route both rely on this. */
export declare const yavelaVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in a room's voice room: the players. Somebody watching, or a stranger who knows the
 * room's id, gets a token that can only listen. Decided here, from who is actually in the room — never
 * from anything the asker says. Null for a room that is not a Yavela one.
 */
export declare function yavelaVoiceRights(room: string, identity: string): {
    canPublish: boolean;
} | null;
/**
 * Count as finished whoever has stopped reporting. A player is expected to be heard from every
 * quarter of a second; they are given `STALE_MS` before the room stops waiting. Returns whether
 * anybody was newly counted out. What they had claimed so far is what they keep.
 */
export declare function sweepStale(matchId: string, now?: number): boolean;
/** Everyone who can still play has said they are done. */
export declare function allFinished(m: YMatch): boolean;
/** When the round must be closed whatever anyone says. */
export declare function closesAt(m: YMatch): number;
export interface Live {
    userId: string;
    points: number;
    hits: number;
    finished: boolean;
}
/** The standings as they are now, for the strip along the top of everyone's screen. */
export declare function live(m: YMatch): Live[];
/**
 * Close the round: put them in order, name a winner, and say what to write down. Only the first call
 * does anything — the timer and the last finisher may both ask.
 */
export declare function finalize(matchId: string): {
    match: YMatch;
    awards: Award[];
} | null;
/** The host opens the room again for another round, with whoever is still there. */
export declare function rematch(matchId: string, byUserId: string): YMatch | null;
/** Back on a new socket after a drop or a reload: the same seat, the same score. */
export declare function resumeForUser(userId: string, socketId: string): YMatch | null;
/**
 * A connection went. In the lobby that is the same as leaving; in a round the seat is kept — they
 * may be back in a moment — but they no longer hold anything up.
 */
export declare function disconnectSocket(socketId: string): string | null;
/** What everybody in the room is shown. The seed stays secret until there is a round to play. */
export interface YPublic {
    id: string;
    code: string;
    status: Status;
    hostId: string;
    maxPlayers: number;
    round: number;
    players: Array<{
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        connected: boolean;
        rounds: number;
        finished: boolean;
    }>;
    /** Everybody is shown who is watching, the players above all. */
    spectators: Array<{
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }>;
    seed: number | null;
    startAt: number | null;
    /** The server's clock when this was sent — a phone corrects its own by it. */
    serverNow: number;
    results: YResult[] | null;
}
export declare function publicView(m: YMatch, now?: number): YPublic;
/** Begin a run alone. The seed comes from here so that a result can be checked against it. */
export declare function soloStart(userId: string, now?: number, seed?: number): {
    runId: string;
    seed: number;
    serverNow: number;
};
/** Finish it. A run can be finished once, by the person who began it, and claims no more than the time since it began allows. */
export declare function soloFinish(userId: string, runId: string, raw: unknown, now?: number): {
    claim: Claim;
    award: Award | null;
} | null;
/** For tests: forget everything. */
export declare function _reset(): void;
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=yavelaService.d.ts.map