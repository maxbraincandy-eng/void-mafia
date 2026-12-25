/**
 * თოკო და ქაშაყუნები — ბადის დერბი: the rooms, the rounds, and what a phone is allowed to claim.
 *
 * Everybody in a room plays the same lake (one seed, see derbyCore.ts) at the same moment, each on their own phone,
 * and a phone says only what it did: where, and when, it threw a net. It is never told what that came to. The server
 * plays the same throws on the same lake with the same rules, and what it comes to there is the score — so no number
 * ever travels from a phone to the table, only the throws, and the points cannot be made up.
 *
 * That is not a proof an honest hand threw them — nothing short of watching the finger is — but a phone cannot be
 * quicker than the arm allows, cannot throw before the round begins or after it has ended, cannot throw from the
 * future, and cannot score more than the lake holds. What is left is a perfect round, which is a ceiling.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts); what happens
 * to a round when somebody walks out is here: whoever leaves in the middle keeps the score they had made.
 *
 * Rooms are held in memory, like the other table games: a restart ends the round in progress.
 */
import { Run, ENGINE, type Cast, type Tally, type Throw } from './derbyCore.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 6;
/** From "start" to the first fish: time to see who is in, and to get a thumb ready. */
export declare const COUNTDOWN_MS = 5000;
/** After the round has ended, how long the last throws may still arrive on a slow network. */
export declare const GRACE_MS = 6000;
/** A phone is not heard more often than this; its final word always is. (What it did not get through is sent again.) */
export declare const MIN_MSG_GAP_MS = 120;
/** How far ahead of the server's clock a phone may say it has thrown — a slow network, not a head start. */
export declare const CLOCK_SLACK_MS = 1500;
/**
 * A round counts toward somebody's record only if they threw this many nets in it. Anyone can sit in a room and let
 * the round pass; that is not a hand, and it is not somebody to have beaten.
 */
export declare const MIN_PLAYED_THROWS = 8;
/** One message holds this many throws at most. */
export declare const MAX_CASTS_PER_MESSAGE = 80;
/** What a player may shout across a room — and nothing else, so that the room is never sent a stranger's text. */
export declare const EMOTES: readonly ["🔥", "😂", "👏", "😱", "🐟", "👑", "😎", "🤯"];
export declare const EMOTE_GAP_MS = 1200;
export type TkStatus = 'lobby' | 'round' | 'results';
export interface TkPlayer extends Seat {
    seat: number;
    /** Has a profile, so what they win can be kept. A guest plays, and keeps nothing. */
    saved: boolean;
    /** The server's own count of this player's round: what their throws came to, played here. */
    run: Run | null;
    /** The throws that were allowed, in order — kept for the record (a best round can be raced again as a ghost). */
    casts: Cast[];
    /** How many throws were heard from this phone this round, allowed or not: where it must start sending again from. */
    received: number;
    lastMsgAt: number;
    /** Said it was done, or went. Their score is what it is. */
    finished: boolean;
    /** Walked out in the middle of a round: not at the table any more, but the score they made stays on the board. */
    left: boolean;
}
export interface TkResult {
    userId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    rank: number;
    score: number;
    throws: number;
    hits: number;
    bestCombo: number;
    /** Good fish landed, and golden ones among them; and what was brought up that was no fish. */
    fish: number;
    golden: number;
    junk: number;
    won: boolean;
    /** 1, 2, 3 for the first three who played (and only in a room of two or more who did); else 0. */
    podium: 0 | 1 | 2 | 3;
    played: boolean;
    saved: boolean;
    left: boolean;
    /** A private room's round: nothing of it is kept. */
    closed?: boolean;
    /** Set once the round has been written down: it beat the best this player had made before. */
    newBest?: boolean;
}
export interface TkMatch extends Table<TkPlayer> {
    id: string;
    code: string;
    status: TkStatus;
    hostId: string;
    maxPlayers: number;
    /** Made by a challenge: two seats, and the room is for the two of them. */
    duel: boolean;
    round: number;
    seed: number;
    /** The server's clock at the moment of the lake's t = 0. */
    startAt: number;
    /** How many were in the room when the round began — a win needs somebody to beat. */
    startedWith: number;
    results: TkResult[] | null;
    createdAt: number;
    emoteAt: Map<string, number>;
}
/** What to write down for somebody when a round is over. */
export interface Award {
    userId: string;
    score: number;
    bestCombo: number;
    fish: number;
    golden: number;
    throws: number;
    hits: number;
    won: boolean;
    podium: 0 | 1 | 2 | 3;
    seed: number;
    casts: Cast[];
    /** Played in a room against others (a win and a podium can be had), or alone. */
    room: boolean;
}
export declare function getMatch(id: string): TkMatch | null;
export declare function getMatchByCode(code: string): TkMatch | null;
export declare const isSpectator: (m: TkMatch, userId: string) => boolean;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): TkMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts?: {
    duel?: boolean;
}, who?: Who, saved?: boolean, now?: number): TkMatch;
/**
 * Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket,
 * whatever it is doing. Null when it is full, has begun, or the host took them off it.
 */
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, saved?: boolean): {
    match: TkMatch;
    isNew: boolean;
} | null;
/** Watch a room — in its lobby, in the middle of a round, or over its results; never one with nobody left in it. */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: TkMatch;
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the round; a room nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): TkMatch | null;
export declare function leaveMatch(matchId: string, userId: string): TkMatch | null;
/** Remove someone from the table (the host, or staff). They cannot sit back down at this table. */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: TkMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): TkMatch | null;
/** "Wake up": players only, never oneself, once every few seconds per pair. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: TkPlayer;
} | 'cooldown' | null;
/** Re-attach a player or a watcher who came back on a new socket (after a drop, or a reload). */
export declare function resumeForUser(userId: string, socketId: string): TkMatch | null;
/**
 * A connection went. A watcher is simply not watching any more. In a lobby, or over the results, a player is as good
 * as gone; in a round the seat is kept — they may be back in a moment, and what they threw stays — but the room no
 * longer waits for them.
 */
export declare function disconnectSocket(socketId: string): string | null;
export interface TkListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: TkStatus;
    duel: boolean;
}
export interface TkWatchItem extends TkListItem {
    spectatorCount: number;
}
/** Rooms somebody can walk into: still in their lobby, with somebody in them, and a seat free. */
export declare function listMatches(): TkListItem[];
/** Rooms somebody can sit down to watch: any with a player still on the line, whatever it is doing. */
export declare function listWatchable(): TkWatchItem[];
/**
 * The host starts the round. The seed is chosen now and not before, so nobody can have worked out the lake while they
 * were still waiting in the lobby. It takes two who are there: a room is for competing; being alone has its own way
 * to play (and its own leaderboard).
 */
export declare function startMatch(matchId: string, byUserId: string, now?: number, seed?: number): TkMatch | null;
/** When the round must be closed whatever anyone says. */
export declare function closesAt(m: TkMatch): number;
/** What is worth telling the room as it happens. */
export interface TkFeed {
    u: string;
    k: 'golden' | 'catfish' | 'combo' | 'school' | 'firework';
    n?: number;
    pts?: number;
}
export interface Heard {
    have: number;
    fresh: Throw[];
    feed: TkFeed[];
    finished: boolean;
}
/**
 * Take a phone's throws. `from` is how many it believes were already heard; what was heard twice is skipped, and when
 * the phone is ahead of what was heard (a message lost on the way) it is told where to start again. Every throw is
 * played on the lake as it would have been on the phone — or does not happen: too soon for the arm, outside the lake,
 * or from a moment the clock says has not come.
 */
export declare function applyCasts(matchId: string, userId: string, fromRaw: unknown, raw: unknown, now?: number, final?: boolean): Heard | null;
/** Everyone who can still play has said they are done (or is gone). */
export declare function allFinished(m: TkMatch): boolean;
export interface TkLive {
    u: string;
    s: number;
    c: number;
    f: 0 | 1;
}
/** The standings as they are now, for the strip of scores everyone sees. */
export declare function live(m: TkMatch): TkLive[];
/**
 * Close the round: put them in order, name the winner and the podium, and say what to write down. Only the first
 * call does anything — the clock and the last finisher may both ask.
 */
export declare function finalize(matchId: string): {
    match: TkMatch;
    awards: Award[];
} | null;
/** The host opens the room again for another round, with whoever is still there. */
export declare function rematch(matchId: string, byUserId: string): TkMatch | null;
/** A shout across the room: one of the few allowed, from a player, not too often. */
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export interface TkState {
    id: string;
    code: string;
    status: TkStatus;
    hostId: string;
    maxPlayers: number;
    duel: boolean;
    round: number;
    players: Array<{
        userId: string;
        nickname: string;
        seat: number;
        connected: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        finished: boolean;
        left: boolean;
        saved: boolean;
    }>;
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: ReturnType<typeof publicWatchers>;
    /** The seed stays secret until there is a round to play. */
    seed: number | null;
    startAt: number | null;
    /** The server's clock when this was sent — a phone corrects its own by it. */
    serverNow: number;
    results: TkResult[] | null;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
/** One viewer's version of the table. There is nothing here that one may see and another may not once a round has begun. */
export declare function stateFor(m: TkMatch, viewerUserId: string, now?: number): TkState;
/**
 * What a phone that came back in the middle of a round needs to carry on: the throws the server has played for it, and
 * how many it heard in all (what was turned away is counted too: it is where the phone starts sending again from).
 */
export declare function resumeInfo(m: TkMatch, userId: string): {
    myCasts: Array<[number, number, number]>;
    received: number;
} | null;
/** The voice room of a Toko room is named after it — the client (`toko_<id>`) and the token route both rely on this. */
export declare const tokoVoiceRoom: (matchId: string) => string;
/** Who may be HEARD in a room's voice room: the players. A watcher only listens. Null for any other kind of room. */
export declare const tokoVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export type SoloMode = 'daily' | 'free' | 'ghost';
export declare const SOLO_COUNTDOWN_MS = 4000;
/** "2026-12-06" — the day, as it is in Georgia (UTC+4), when one lake is given to everybody. */
export declare function dayKey(now?: number): string;
/** The lake of a day: the same for everybody who plays that day, and not guessable before it. */
export declare function dailySeed(day: string): number;
export interface SoloInfo {
    runId: string;
    seed: number;
    mode: SoloMode;
    day: string;
    startAt: number;
    serverNow: number;
}
/** Begin a run alone. The seed comes from here so that what comes back can be checked against it. */
export declare function soloStart(userId: string, mode: SoloMode, opts?: {
    seed?: number;
    ghostOf?: string | null;
    ghostScore?: number;
}, now?: number): SoloInfo;
/** Read the throws a phone sent: [t, x, y] each (or {t, x, y}), as many as a round can hold. */
export declare function parseCasts(raw: unknown): Cast[];
export type SoloDone = {
    ok: true;
    run: Run;
    tally: Tally;
    casts: Cast[];
    mode: SoloMode;
    day: string;
    seed: number;
    ghostOf: string | null;
    ghostScore: number;
} | {
    ok: false;
    reason: 'unknown' | 'early';
};
/**
 * Finish a run: one run can be finished once, by the person who began it, and only after the round has run its whole
 * length here — a phone cannot hand in a round it has not played. What it throws is played again on the lake; what is
 * not allowed does not happen.
 */
export declare function soloFinish(userId: string, runId: string, raw: unknown, now?: number): SoloDone;
/** What a run of this many throws and fish is worth writing down: a round with nothing in it is not a hand. */
export declare function soloCounts(tally: Tally): boolean;
/** The total of good things in a tally, and the golden ones. */
export declare function fishOf(tally: Tally): {
    fish: number;
    golden: number;
    junk: number;
};
/** For tests. */
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => TkMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=tokoService.d.ts.map