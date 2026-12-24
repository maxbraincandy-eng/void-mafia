import { type Who, type Seat, type Table } from './tableKit.js';
export type SpyfallStatus = 'waiting' | 'play' | 'voting' | 'reveal' | 'finished';
/** `spy_left`: the spy walked out of the table mid-round — the round ends, the spy is named, the rest score as if they had caught them. */
export type SpyfallOutcome = 'spy_caught' | 'spy_escaped' | 'wrong_accused' | 'spy_guessed' | 'spy_wrong' | 'spy_left';
/** A round needs this many players at the table: a spy and at least two who know where they are. */
export declare const MIN_PLAYERS = 3;
/** How long jurors have to respond to a mid-round accusation before it lapses. */
export declare const ACCUSE_SECONDS = 30;
export interface SpyfallPlayer extends Seat {
    seat: number;
    score: number;
    isSpy: boolean;
    role: string | null;
    vote: string | null;
    accusationUsed: boolean;
}
/**
 * A live mid-round accusation (classic Spyfall). One player accuses another;
 * every other connected player is a juror who must agree for the round to end.
 * A single "no" (or the deadline lapsing) dismisses it and resumes discussion.
 */
export interface SpyfallAccusation {
    accuserId: string;
    accuserName: string;
    targetId: string;
    targetName: string;
    agree: string[];
    disagree: string[];
    deadline: number;
}
export interface SpyfallReveal {
    spyId: string;
    spyName: string;
    location: string;
    locationEmoji: string;
    outcome: SpyfallOutcome;
    accusedName: string | null;
    guessedLocation: string | null;
    votes: {
        nickname: string;
        targetName: string;
    }[];
}
export interface SpyfallMatch extends Table<SpyfallPlayer> {
    id: string;
    code: string;
    status: SpyfallStatus;
    hostId: string;
    maxPlayers: number;
    players: SpyfallPlayer[];
    /** Watching: the table's screen and its voice (listening) — never a role, the location, a ballot or a jury seat. */
    spectators: Seat[];
    kicked: Set<string>;
    nudgedAt: Map<string, number>;
    settings: {
        rounds: number;
        discussSeconds: number;
    };
    round: number;
    locationIdx: number | null;
    usedLocationIdxs: number[];
    endsAt: number;
    accusation: SpyfallAccusation | null;
    pausedMsLeft: number | null;
    reveal: SpyfallReveal | null;
    winnerIds: string[];
    dissolved: boolean;
    createdAt: number;
}
export interface SpyfallAccusationView {
    accuserId: string;
    accuserName: string;
    targetId: string;
    targetName: string;
    agreeIds: string[];
    disagreeIds: string[];
    jurorCount: number;
    deadline: number;
}
export interface SpyfallPublicState {
    id: string;
    code: string;
    status: SpyfallStatus;
    hostId: string;
    maxPlayers: number;
    players: {
        userId: string;
        socketId: string;
        nickname: string;
        seat: number;
        connected: boolean;
        score: number;
        hasVoted: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** The viewer is watching: they are sent what a player with no role would be — no location, no role, no spy. */
    amSpectator: boolean;
    /** The viewer may remove people from this table: the host, or staff. */
    canModerate: boolean;
    settings: {
        rounds: number;
        discussSeconds: number;
    };
    round: number;
    endsAt: number;
    pausedMsLeft: number | null;
    locations: {
        name: string;
        emoji: string;
    }[];
    amSpy: boolean;
    myLocation: string | null;
    myLocationEmoji: string | null;
    myRole: string | null;
    myVote: string | null;
    accusation: SpyfallAccusationView | null;
    myAccusationUsed: boolean;
    reveal: SpyfallReveal | null;
    winnerIds: string[];
    dissolved: boolean;
    myUserId: string;
}
export interface SpyfallListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: SpyfallStatus;
    /** The table's settings, for the card (shared table entry). */
    rounds: number;
    discussSeconds: number;
}
/** A table that can be watched: in its lobby or being played. */
export interface SpyfallWatchItem extends SpyfallListItem {
    spectatorCount: number;
}
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts: {
    maxPlayers?: number;
    rounds?: number;
    discussSeconds?: number;
}, who?: Who): SpyfallMatch;
export declare function getMatch(id: string): SpyfallMatch | null;
export declare function getMatchByCode(code: string): SpyfallMatch | null;
export declare function getMatchForSocket(socketId: string): SpyfallMatch | null;
export declare function isSpectator(m: SpyfallMatch, userId: string): boolean;
export declare function listMatches(): SpyfallListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): SpyfallWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: SpyfallMatch;
    isNew: boolean;
} | null;
/**
 * Watch a table — in the lobby or mid-round, never one that has finished. A watcher is not a player: not
 * counted for "full" or for the three a round needs, never dealt a role, never a juror or a voter, and sent
 * only what a player without a role would see (see getSafeState).
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: SpyfallMatch;
    isNew: boolean;
} | null;
/** A watcher walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): SpyfallMatch | null;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): SpyfallMatch | null;
/** Stand up from the table as a player. The table carries on without them — see removePlayer. */
export declare function leaveMatch(matchId: string, userId: string): SpyfallMatch | null;
/**
 * Remove someone from the table. The host may, and so may staff — a moderator or admin who is at the table.
 * A host can be removed too (by staff), and the table passes on. The person removed cannot sit back down.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: SpyfallMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): SpyfallMatch | null;
/** "Wake up": one player pokes another — players only, once every few seconds per pair. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: SpyfallPlayer;
} | 'cooldown' | null;
/** Re-attach a player — or a watcher — who came back on a new socket. See liesService.resumeForUser. */
export declare function resumeForUser(userId: string, socketId: string): SpyfallMatch | null;
export declare function disconnectSocket(socketId: string): string | null;
export declare function startMatch(matchId: string, byUserId: string): SpyfallMatch | null;
/** Host cuts discussion short, or the timer fires (byUserId=null). */
export declare function beginVoting(matchId: string, byUserId: string | null): SpyfallMatch | null;
export declare function castVote(matchId: string, byUserId: string, targetId: string): SpyfallMatch | null;
/** The spy stops the round and names the location. Allowed during play or voting. */
export declare function spyGuess(matchId: string, byUserId: string, locationName: string): SpyfallMatch | null;
/** Any player (once per round) accuses another of being the spy, pausing the clock. */
export declare function startAccusation(matchId: string, byUserId: string, targetId: string): SpyfallMatch | null;
/** A juror agrees to / refuses the pending accusation. Auto-resolves when all have answered. */
export declare function respondAccusation(matchId: string, byUserId: string, agree: boolean): SpyfallMatch | null;
/** Deadline lapsed: any silent juror counts as a refusal, so the accusation fails. */
export declare function forceResolveAccusation(matchId: string): SpyfallMatch | null;
/** Host advances from reveal: next round, or final results after the last one. */
export declare function nextRound(matchId: string, byUserId: string): SpyfallMatch | null;
export declare function rematch(matchId: string, byUserId: string): SpyfallMatch | null;
/**
 * One viewer's version of the table. The secrets — the location, every role, who the spy is — reach a player
 * only as their own card (`amSpy`, `myLocation`, `myRole`), and only while the round is on. A watcher, or anybody
 * who is not a player at this table, has no card: they get exactly what a player without a role would, and
 * learn the spy and the location with everybody else, from the round's own reveal.
 */
export declare function getSafeState(m: SpyfallMatch, viewerUserId: string): SpyfallPublicState;
/** The voice room of a match is named after it — the client (`spyfall_<matchId>`) and the token route both rely on this. */
export declare const spyfallVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in a match's voice room: the players. A watcher listens, and so does anybody else who turns
 * up in the room. Null for a room that is not a ჯაშუში one, so the token route can leave every other game alone.
 */
export declare const spyfallVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => SpyfallMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=spyfallService.d.ts.map