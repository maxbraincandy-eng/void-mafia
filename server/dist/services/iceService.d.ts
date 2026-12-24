/**
 * ყინულის ბიძგი — the rooms, the characters, the teams, the rounds and the trophies.
 *
 * The round itself is played HERE and nowhere else: this file runs the world of iceCore.ts thirty times a second for
 * every room that is in a round, feeds it what each player's thumbs are doing (and what a computer player decides),
 * and tells the room where everything is. A phone sends only what it did — where it is steering, and that it pressed
 * dodge or fire — and is never trusted with a position, a score or a hit; so there is nothing to cheat with but the
 * thumbs, which is what the game is.
 *
 * Up to four sit in a room (two are enough to start), each as one of the four riders — Sensei on a khinkali, Yavela
 * on the blue star, Mazana on her pan, Toko on a herring — and nobody else can take that rider while it is taken. A
 * room is either every rider for themself ("solo") or two teams of two ("duo": a team of one against a team of one with
 * two players), and the host may fill a seat with a computer player. The first side to take five rounds wins the match.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts). Rooms are held
 * in memory, like the other table games: a restart ends the round in progress.
 */
import { WINS_TO_WIN, ROUND_SECS, ENGINE, type World, type CharId, type Snap, type IceEvent, type BotMind } from './iceCore.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE, WINS_TO_WIN, ROUND_SECS };
export declare const MAX_PLAYERS = 4;
export declare const MIN_PLAYERS = 2;
export declare const DT_MS: number;
/** A stick that has not been heard from for this long is let go of: a phone that went quiet must not steer on for ever. */
export declare const INPUT_STALE_MS = 700;
/** A room with nobody at it for this long (everyone who is a person has dropped) is closed. */
export declare const IDLE_CLOSE_MS = 60000;
/** What a player may shout across a room — and nothing else, so that the room is never sent a stranger's text. */
export declare const EMOTES: readonly ["🔥", "😂", "👏", "😱", "🧊", "👑", "😎", "🤯"];
export declare const EMOTE_GAP_MS = 1200;
export type IceStatus = 'lobby' | 'round' | 'results';
export type IceMode = 'solo' | 'duo';
export interface IcePlayer extends Seat {
    /** The place at the table, which is also the body's number in the world. */
    seat: number;
    char: CharId;
    /** The side. In a solo room everybody is their own side (set when it starts); in a duo room 0 or 1. */
    team: number;
    /** A computer player: no phone, no voice, never a host. */
    bot: boolean;
    skill: number;
    mind: BotMind | null;
    /** Walked out in the middle of a match: not at the table any more, though the trophies of their side stay. */
    left: boolean;
    /** What the thumb is doing now, and the presses that have not been played yet. */
    x: number;
    y: number;
    dash: number;
    fire: number;
    /** The last input message heard — a phone is told it in every picture, and knows what the world already holds of what it did. */
    seq: number;
    inputAt: number;
}
export interface IceResult {
    userId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    seat: number;
    char: CharId;
    team: number;
    bot: boolean;
    wins: number;
    won: boolean;
    rank: number;
    left: boolean;
}
export interface IceMatch extends Table<IcePlayer> {
    id: string;
    code: string;
    status: IceStatus;
    hostId: string;
    mode: IceMode;
    maxPlayers: number;
    round: number;
    /** Trophies, by side (in a solo room a side is one player). */
    wins: number[];
    world: World | null;
    /** The clock of the loop: when it last ran, and how much of a step has built up since. */
    lastAt: number;
    acc: number;
    /** Who took the round before: a side, or −1 when nobody did. Null before the first is over. */
    lastWinner: number | null;
    /** The round in play has been scored already (its trophy is given the moment it is decided, and shown while the winner is celebrated). */
    scored: boolean;
    /** Who took the match, once it is over. */
    winnerTeam: number | null;
    results: IceResult[] | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    /** Since when nobody who is a person has been there; null when somebody is. */
    idleSince: number | null;
}
export declare function getMatch(id: string): IceMatch | null;
export declare function getMatchByCode(code: string): IceMatch | null;
export declare const isSpectator: (m: IceMatch, userId: string) => boolean;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): IceMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts?: {
    mode?: unknown;
}, who?: Who, now?: number): IceMatch;
/**
 * Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket,
 * whatever it is doing. Null when it is full, has begun, or the host took them off it.
 */
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: IceMatch;
    isNew: boolean;
} | null;
/** Watch a room — in its lobby, in the middle of a round, or over its results; never one with nobody left in it. */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: IceMatch;
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the round; a room nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): IceMatch | null;
export declare function leaveMatch(matchId: string, userId: string): IceMatch | null;
/** Remove someone from the table (the host, or staff). They cannot sit back down at this table. */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: IceMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another person who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): IceMatch | null;
/** "Wake up": players only, never oneself, once every few seconds per pair. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: IcePlayer;
} | 'cooldown' | null;
/** Re-attach a player or a watcher who came back on a new socket (after a drop, or a reload). */
export declare function resumeForUser(userId: string, socketId: string): IceMatch | null;
/**
 * A connection went. A watcher is simply not watching any more. In a lobby, or over the results, a player is as good
 * as gone; in a match the seat is kept — they may be back in a moment — and the body stands still meanwhile.
 */
export declare function disconnectSocket(socketId: string, now?: number): string | null;
/** Rooms in a round or over it with no person at them for long enough are closed; the ids of those that were. */
export declare function sweepIdle(now?: number): string[];
export interface IceListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: IceStatus;
    mode: IceMode;
}
export interface IceWatchItem extends IceListItem {
    spectatorCount: number;
}
/** Rooms somebody can walk into: still in their lobby, with a person in them, and a seat free. */
export declare function listMatches(): IceListItem[];
/** Rooms somebody can sit down to watch: any with a person still on the line, whatever it is doing. */
export declare function listWatchable(): IceWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = IceMatch> = {
    ok: true;
    match: T;
} | Refusal;
/** Take another of the four riders. A rider who is taken cannot be had — except from a computer player, who takes yours. */
export declare function pickChar(matchId: string, userId: string, char: unknown): Done;
/** Change side, in a duo room, if the other side has room. */
export declare function pickTeam(matchId: string, userId: string, team: unknown): Done;
/** The host changes the room's kind: everybody for themself, or two teams. */
export declare function setMode(matchId: string, byUserId: string, mode: unknown): Done;
/** The host puts a computer player in a free seat. */
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: unknown): Done;
/** Why the room cannot begin yet, in words for the host; null when it can. */
export declare function startBlock(m: IceMatch): string | null;
/** The host starts the match: sides are fixed, trophies are zero, and the first round's count-down begins. */
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** The host opens the room again for another match, with whoever is still there (and the computer players it had). */
export declare function rematch(matchId: string, byUserId: string): Done;
/**
 * A phone's thumbs: the stick (−1…1 each way), how many times it pressed dodge and fire since its last message, and
 * a number that goes up with every message. Nothing else is believed. Whoever is not in the round (a watcher, a player
 * who has left, anybody else) is not heard at all.
 */
export declare function applyInput(matchId: string, userId: string, d: {
    seq?: unknown;
    x?: unknown;
    y?: unknown;
    dash?: unknown;
    fire?: unknown;
}, now?: number): boolean;
export interface TickOut {
    /** The world as it is now. */
    snap: Snap;
    /** What happened in it since the last picture, for the sounds and the sparks. */
    events: IceEvent[];
    /** By seat: the last input message of each player that the world has taken in. */
    acks: number[];
    /** Something a screen shows beyond the picture changed (a trophy was won, the match ended): send everybody the state. */
    changed: boolean;
    /** The room is over (nobody who is a person was left in it). */
    closed?: boolean;
}
/**
 * Play what time has come for: as many steps of the world as `now` has made due (the loop calls this a few times a step,
 * so usually one or none). Null when nothing was played. A round that ends is scored, and the next one begins — or the
 * match is over — inside here.
 */
export declare function advance(m: IceMatch, now?: number): TickOut | null;
/** Every room in a round: what the loop looks after. */
export declare function activeMatches(): IceMatch[];
export interface IcePlayerView {
    userId: string;
    nickname: string;
    seat: number;
    char: CharId;
    team: number;
    bot: boolean;
    connected: boolean;
    left: boolean;
    wins: number;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface IceState {
    id: string;
    code: string;
    status: IceStatus;
    hostId: string;
    mode: IceMode;
    maxPlayers: number;
    round: number;
    winsToWin: number;
    roundSecs: number;
    players: IcePlayerView[];
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: ReturnType<typeof publicWatchers>;
    /** Trophies by side. */
    wins: number[];
    lastWinner: number | null;
    winnerTeam: number | null;
    results: IceResult[] | null;
    /** In the lobby: why the host cannot start yet. */
    startBlock: string | null;
    mySeat: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
/** One viewer's version of the table. Nothing in it is private: a watcher is told what a player is. */
export declare function stateFor(m: IceMatch, viewerUserId: string, now?: number): IceState;
/** The picture of the world, for somebody who has just sat down or come back in the middle of a round. */
export declare function snapshotOf(m: IceMatch): TickOut | null;
/** A shout across the room: one of the few allowed, from a player, not too often. */
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
/** The voice room of an ice room is named after it — the client (`ice_<id>`) and the token route both rely on this. */
export declare const iceVoiceRoom: (matchId: string) => string;
/** Who may be HEARD in a room's voice room: the players. A watcher only listens. Null for any other kind of room. */
export declare const iceVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** For tests. */
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => IceMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=iceService.d.ts.map