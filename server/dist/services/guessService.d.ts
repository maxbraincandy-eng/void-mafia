/**
 * გამოიცანი მოთამაშე — the rooms and the turns, played as Alias is.
 *
 * The rules are in guessCore.ts; the names come from the auction's list (aucStats.loadPool), handed to a room when it
 * starts. Two teams; on a team's turn its describer presses "start", sees a name and explains it in the room's voice;
 * the team shouts; the describer marks it ✓ or →. Only the describer sees the name (and watchers, who cannot play).
 * When the time runs out, the last name is for everybody, and the describer says who got it.
 */
import { type GuessSettings, ENGINE } from './guessCore.js';
import type { MatchRecord } from './guessStats.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const MAX_PLAYERS = 12;
export declare const MIN_PLAYERS = 4;
/** The describer starts the turn; if they do not, it starts by itself after this long. */
export declare const READY_MS = 20000;
/** The last name, for everybody: this long for the describer to say who got it. */
export declare const LAST_MS = 12000;
export declare const MAX_TURNS = 30;
export declare const IDLE_CLOSE_MS = 60000;
export declare const EMOTES: readonly ["😂", "🔥", "👏", "🤯", "🤦", "🕵️", "🎯", "🤡"];
export declare const EMOTE_GAP_MS = 1200;
export type GuessStatus = 'lobby' | 'play' | 'results';
export type GuessPhase = 'ready' | 'turn' | 'last' | 'results';
export type TeamId = 'red' | 'blue';
export interface GuessPlayer extends Seat {
    left: boolean;
}
export interface LogItem {
    name: string;
    team: TeamId;
    describer: string;
    result: 'guessed' | 'skipped' | 'last-us' | 'last-them' | 'last-none';
    points: number;
    ms: number;
    turn: number;
}
export interface GuessMatch extends Table<GuessPlayer> {
    id: string;
    code: string;
    status: GuessStatus;
    hostId: string;
    maxPlayers: number;
    settings: GuessSettings;
    /** The teams as chosen in the lobby, and as they are once it starts. */
    chosen: Record<string, TeamId | undefined>;
    team: Record<string, TeamId>;
    order: Record<TeamId, string[]>;
    turnIdx: Record<TeamId, number>;
    deck: string[];
    deckPos: number;
    turnTeam: TeamId;
    turnNo: number;
    describer: string | null;
    phase: GuessPhase;
    deadline: number;
    current: {
        name: string;
        shownAt: number;
    } | null;
    score: Record<TeamId, number>;
    per: Record<string, {
        described: number;
        guessed: number;
        steals: number;
    }>;
    log: LogItem[];
    /** The last thing that happened, for a sound and a word on every screen. */
    event: {
        id: number;
        kind: 'right' | 'skip' | 'timeout' | 'turn' | 'last';
        text: string;
    } | null;
    final: {
        winner: TeamId | null;
    } | null;
    createdAt: number;
    emoteAt: Map<string, number>;
    idleSince: number | null;
}
export declare function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void;
export declare function _setRng(fn: () => number): void;
export declare const getMatch: (id: string) => GuessMatch | null;
export declare function getMatchByCode(code: string): GuessMatch | null;
export declare const isSpectator: (m: GuessMatch, userId: string) => boolean;
export declare function tableOf(userId: string): GuessMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): GuessMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GuessMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GuessMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): GuessMatch | null;
export declare function leaveMatch(matchId: string, userId: string): GuessMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: GuessMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): GuessMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: GuessPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): GuessMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface GuessListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: GuessStatus;
}
export interface GuessWatchItem extends GuessListItem {
    spectatorCount: number;
}
export declare const listMatches: () => GuessListItem[];
export declare const listWatchable: () => GuessWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = GuessMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: GuessMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
/** A player picks a team in the lobby (or none: the room puts them where they are needed). */
export declare function chooseTeam(matchId: string, userId: string, t: unknown): Done;
/** The host deals the teams out at random. */
export declare function shuffleTeams(matchId: string, byUserId: string): Done;
export declare function startMatch(matchId: string, byUserId: string, pool: Array<{
    name: string;
    strength: number;
}>, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: GuessMatch, now?: number): TickOut | null;
/** The describer is ready: the turn starts now. */
export declare function startTurn(matchId: string, userId: string, now?: number): Done;
/** The describer marks the name: ✓ guessed (+1), or → skipped (−1 if the host said so). */
export declare function mark(matchId: string, userId: string, got: unknown, now?: number): Done;
/** The last name, for everybody: the describer says who got it — us, them, or nobody. */
export declare function lastName(matchId: string, userId: string, who: unknown, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare const activeMatches: () => GuessMatch[];
export interface GuessState {
    id: string;
    code: string;
    status: GuessStatus;
    hostId: string;
    maxPlayers: number;
    settings: GuessSettings;
    phase: GuessPhase;
    left: number;
    turnTotal: number;
    turnTeam: TeamId;
    turnNo: number;
    describer: string | null;
    describerName: string | null;
    score: Record<TeamId, number>;
    teams: Record<TeamId, Array<{
        id: string;
        name: string;
        connected: boolean;
        left: boolean;
    }>>;
    /** The lobby's picks. */
    chosen: Record<string, TeamId | null>;
    /** Only for the describer and for watchers. */
    name: string | null;
    event: GuessMatch['event'];
    /** This turn so far (names already marked are no secret), and the turn before (for the pause between turns). */
    thisTurn: {
        got: number;
        skipped: number;
        names: Array<{
            name: string;
            result: LogItem['result'];
        }>;
    };
    lastTurn: null | {
        team: TeamId;
        describerName: string;
        names: Array<{
            name: string;
            result: LogItem['result'];
        }>;
    };
    me: {
        team: TeamId | null;
        describing: boolean;
    };
    final: null | {
        winner: TeamId | null;
        awards: {
            describer: {
                name: string;
                n: number;
            } | null;
        };
        perTeam: Record<TeamId, {
            got: number;
            skipped: number;
        }>;
        log: Array<{
            name: string;
            team: TeamId;
            result: LogItem['result'];
            points: number;
            describerName: string;
            secs: number;
        }>;
    };
    players: Array<{
        userId: string;
        nickname: string;
        connected: boolean;
        left: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }>;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
    seatsFree: number;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: GuessMatch, viewerUserId: string, now?: number): GuessState;
export declare function emote(matchId: string, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
} | null;
export declare const guessVoiceRoom: (matchId: string) => string;
export declare const guessVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => GuessMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=guessService.d.ts.map