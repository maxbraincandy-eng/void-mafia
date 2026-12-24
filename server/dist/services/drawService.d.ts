import { type Who, type Seat, type Table } from './tableKit.js';
export type DrawStatus = 'waiting' | 'choosing' | 'drawing' | 'turnend' | 'finished';
export interface DrawSeg {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    c: string;
    w: number;
}
export interface DrawPlayer extends Seat {
    seat: number;
    score: number;
    guessedThisTurn: boolean;
    roundScore: number;
}
/**
 * Somebody who walked out (or was removed) once the game had started. Their points stay on the board — dimmed —
 * so the scoreboard still says what happened; they can no longer win, and nothing waits for them.
 */
export interface DrawLeaver {
    userId: string;
    nickname: string;
    score: number;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface DrawMatch extends Table<DrawPlayer> {
    id: string;
    code: string;
    status: DrawStatus;
    hostId: string;
    maxPlayers: number;
    players: DrawPlayer[];
    /** Who walked out after the start, with what they had scored. */
    left: DrawLeaver[];
    settings: {
        rounds: number;
        drawSeconds: number;
    };
    deck: string[];
    deckPos: number;
    /**
     * The order of drawers in a round, and the index in it of the current drawer (-1 before the first). Somebody who
     * leaves is taken out of it and the index closes up behind them, so whoever was next is still next.
     */
    turnOrder: string[];
    turnIdx: number;
    round: number;
    drawerId: string | null;
    word: string | null;
    wordChoices: string[];
    endsAt: number;
    correctThisTurn: number;
    segs: DrawSeg[];
    lastWord: string | null;
    winner: string | null;
    dissolved: boolean;
    createdAt: number;
}
export interface DrawLook {
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface DrawPublicPlayer extends DrawLook {
    userId: string;
    nickname: string;
    seat: number;
    connected: boolean;
    score: number;
    guessedThisTurn: boolean;
}
export interface DrawPublicState {
    id: string;
    code: string;
    status: DrawStatus;
    hostId: string;
    maxPlayers: number;
    players: DrawPublicPlayer[];
    /** Who is watching — shown to everyone. */
    spectators: Array<{
        userId: string;
        nickname: string;
    } & DrawLook>;
    /** Who walked out mid-game, with their points (shown dimmed on the scoreboard). */
    left: DrawLeaver[];
    settings: {
        rounds: number;
        drawSeconds: number;
    };
    round: number;
    totalRounds: number;
    drawerId: string | null;
    drawerName: string | null;
    amDrawer: boolean;
    /** Only the drawer (and whoever has guessed it) sees the actual word; only the drawer the choices. Everyone sees the mask. */
    myWord: string | null;
    myChoices: string[] | null;
    wordMask: string | null;
    revealedWord: string | null;
    endsAt: number;
    iGuessed: boolean;
    winnerId: string | null;
    dissolved: boolean;
    /** The viewer is watching: no guess, no pen, never the word. */
    amSpectator: boolean;
    /** The viewer may remove people: the host, or staff. */
    canModerate: boolean;
    myUserId: string;
}
export interface DrawListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: DrawStatus;
    rounds: number;
    drawSeconds: number;
}
/** A table that can be watched: in its lobby ('waiting') or in play. */
export interface DrawWatchItem extends DrawListItem {
    spectatorCount: number;
}
/** A game needs this many people actually there to go on. */
export declare const MIN_PLAYERS = 2;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts: {
    maxPlayers?: number;
    rounds?: number;
    drawSeconds?: number;
}, who?: Who): DrawMatch;
export declare function getMatch(id: string): DrawMatch | null;
export declare function getMatchByCode(code: string): DrawMatch | null;
export declare function getMatchForSocket(socketId: string): DrawMatch | null;
export declare function isSpectator(m: DrawMatch, userId: string): boolean;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): DrawMatch | null;
export declare function listMatches(): DrawListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): DrawWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: DrawMatch;
    isNew: boolean;
} | null;
/**
 * Sit down to watch — in the lobby or mid-game, never at a table that has finished. A watcher is not a player:
 * not counted for "full", for starting, or for "everyone has guessed"; never draws; never sees the word.
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: DrawMatch;
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): DrawMatch | null;
/** Every guesser still there has guessed (and there is at least one). Watchers are not guessers. */
export declare function everyoneGuessed(m: DrawMatch): boolean;
export declare function leaveMatch(matchId: string, userId: string): DrawMatch | null;
/**
 * Remove someone from the table (the host, or staff at the table). They cannot sit back down at it. A player is
 * taken out like one who left; a watcher simply stops watching.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: DrawMatch | null;
    target: Seat;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): DrawMatch | null;
/** "Wake up": players only, one per pair every few seconds. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: DrawPlayer;
} | 'cooldown' | null;
/** Re-attach a player (or a watcher) who came back on a new socket. See liesService.resumeForUser. */
export declare function resumeForUser(userId: string, socketId: string): DrawMatch | null;
export declare function disconnectSocket(socketId: string): string | null;
export declare function startMatch(matchId: string, byUserId: string): DrawMatch | null;
export declare function chooseWord(matchId: string, byUserId: string, word: string): DrawMatch | null;
/** Auto-pick the first choice if the drawer dawdles. */
export declare function autoChoose(matchId: string): DrawMatch | null;
/**
 * - `correct`: a right guess (scored; sent to everyone as "guessed it").
 * - `chat`: an ordinary message, for everyone at the table, watchers too.
 * - `insider`: a message that may give the word away — from the drawer, from somebody who has already guessed, or
 *   one with the word in it. Only those who already know the word (and the sender) are sent it; a watcher never.
 */
export type GuessOut = {
    kind: 'correct';
    nickname: string;
    allGuessed: boolean;
} | {
    kind: 'chat';
    nickname: string;
    text: string;
} | {
    kind: 'insider';
    nickname: string;
    text: string;
} | null;
export declare function guess(matchId: string, userId: string, text: string): GuessOut;
/** Who may be sent a message that could give the word away: the drawer and whoever has guessed it. */
export declare function insiders(m: DrawMatch): DrawPlayer[];
/** Time up or everyone guessed → reveal, brief scoreboard, then advance. */
export declare function endTurn(matchId: string): DrawMatch | null;
export declare function nextTurn(matchId: string): DrawMatch | null;
export declare function rematch(matchId: string, byUserId: string): DrawMatch | null;
export declare function addSeg(matchId: string, byUserId: string, seg: DrawSeg): boolean;
export declare function clearCanvas(matchId: string, byUserId: string): boolean;
/**
 * One viewer's version of the table. A watcher gets the mask, the scores, the clock and who is drawing — never the
 * word, never the drawer's three choices.
 */
export declare function getSafeState(m: DrawMatch, viewerUserId: string): DrawPublicState;
/** The voice room of a match is named after it — the client and the token route both rely on this. */
export declare const drawVoiceRoom: (matchId: string) => string;
/** Who may be HEARD in a match's voice room: its players. A watcher or a stranger only listens. */
export declare const drawVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => DrawMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=drawService.d.ts.map