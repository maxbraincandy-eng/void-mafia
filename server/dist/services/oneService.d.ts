import { type Demon, type Winner, type OneSettings, type RoleCounts, ENGINE } from './oneCore.js';
import { chatMute, type ChatLine } from './tableChat.js';
import { type StoryInput } from './oneAi.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const DEAL_MS = 8000;
export declare const VOTE_MS = 45000;
/** Once everybody has voted: this long to change a mind. */
export declare const LOCK_MS = 3000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export declare const REVEAL_MS = 12000;
export declare const HOLD_MS = 6000;
/** The expelled one and what was inside. */
export declare const EXPEL_MS = 9000;
export declare const EXPEL_HOLD_MS = 4000;
/** Everybody is ready to vote: the vote opens after this notice. */
export declare const GRACE_MS = 3000;
/** A finished game stays on the screen this long (the journey and the votes are read here) before everybody goes back to the lobby. */
export declare const RESULTS_MS = 180000;
export declare const IDLE_CLOSE_MS = 60000;
export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export interface OnePlayer extends Seat {
    left: boolean;
}
export interface DayRecord {
    day: number;
    votes: Record<string, string>;
    counts: Record<string, number>;
    runoff: null | {
        candidates: string[];
        votes: Record<string, string>;
        counts: Record<string, number>;
    };
    expelled: string | null;
    possessed: boolean | null;
}
export interface NightRecord {
    n: number;
    protectedId: string | null;
    auto: boolean;
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    roles: Record<string, 'exorcist' | 'citizen'>;
    exorcistId: string | null;
    demons: Demon[];
    /** The expelled, in order, and whether a demon was in them. */
    out: Array<{
        id: string;
        day: number;
        possessed: boolean;
    }>;
    nights: NightRecord[];
    days: DayRecord[];
    /** 1-based number of the current night / day. */
    n: number;
    /** What each seat has been told about HIMSELF: n = 0 after the deal, then every morning. */
    log: Record<string, Array<{
        n: number;
        possessed: boolean;
    }>>;
    nightAt: number;
    protect: string | null;
    round: 'main' | 'runoff';
    votes: Record<string, string>;
    votes2: Record<string, string>;
    candidates: string[];
    ready: Set<string>;
    /** "Continue" on the vote reveal and the expulsion; when everybody here was ready to vote; when the phase began. */
    cont: Set<string>;
    readyAt: number | null;
    phaseAt: number;
    /** Bots: when each one's next move is due in this phase (cleared when the phase changes), and what it has already done. */
    botKey: string;
    botAt: Map<string, number>;
    botDone: Set<string>;
    expel: null | {
        id: string | null;
        possessed: boolean | null;
    };
    winner: Winner | null;
    winners: string[];
}
export interface OneMatch extends Table<OnePlayer> {
    id: string;
    code: string;
    status: OneStatus;
    hostId: string;
    maxPlayers: number;
    settings: OneSettings;
    phase: OnePhase;
    deadline: number;
    game: Game | null;
    gameNo: number;
    story: 'off' | 'pending' | 'ready' | 'failed';
    storyText: string | null;
    createdAt: number;
    idleSince: number | null;
}
export interface OneRecord {
    at: number;
    bots?: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
    }>;
    winners: string[];
}
export declare function setMatchRecorder(fn: ((r: OneRecord) => void) | null): void;
export declare function setBotChatHook(fn: ((m: OneMatch, line: ChatLine) => void) | null): void;
export declare function setChangeHook(fn: ((m: OneMatch) => void) | null): void;
export declare function _setStoryGen(fn: ((i: StoryInput) => Promise<string | null>) | null): void;
export declare function _setRng(fn: () => number): void;
/** Test-only: shorter phases. */
declare const timing: {
    deal: number;
    vote: number;
    reveal: number;
    lock: number;
    hold: number;
    expel: number;
    expelHold: number;
    grace: number;
};
export declare function _setTiming(t: Partial<typeof timing> | null): void;
export declare const getMatch: (id: string) => OneMatch | null;
export declare function getMatchByCode(code: string): OneMatch | null;
export declare const isSpectator: (m: OneMatch, userId: string) => boolean;
export declare function tableOf(userId: string): OneMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): OneMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: OneMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: OneMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): OneMatch | null;
export declare function leaveMatch(matchId: string, userId: string): OneMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: OneMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): OneMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: OnePlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): OneMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface OneListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: OneStatus;
}
export interface OneWatchItem extends OneListItem {
    spectatorCount: number;
}
export declare const listMatches: () => OneListItem[];
export declare const listWatchable: () => OneWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = OneMatch> = {
    ok: true;
    match: T;
} | Refusal;
/** The roles that would be dealt to the people at the table now. */
export declare const effectiveCounts: (m: Pick<OneMatch, "settings" | "players">) => RoleCounts;
export declare function startBlock(m: OneMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: OneMatch, now?: number): TickOut | null;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
/** The exorcist's choice (an alive player other than himself), accepted during the first part of the night and changeable until it ends. */
export declare function act(matchId: string, userId: string, raw: unknown, now?: number): Done;
/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the expulsion. */
export declare function ready(matchId: string, userId: string, on?: boolean): Done;
/** A secret vote for one other alive player (in a runoff: one of the tied); it can be changed until the vote closes. */
export declare function vote(matchId: string, userId: string, target: unknown): Done;
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export declare function rematch(matchId: string, byUserId: string): Done;
/** "ახალი რიტუალი": same room and settings, a new game at once (two Azazels fall back to one when the table is too small now). */
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare const activeMatches: () => OneMatch[];
/**
 * While a game is going on there are TWO channels. The living talk to everybody (lobby, day, vote, reveal, expulsion, results);
 * the deal and the night are silent for the living: it is the atmosphere and it keeps secrets (a possessed player cannot signal,
 * nobody can coordinate during the move of the demon). The ghosts — the expelled and the watchers — have a channel of their own
 * that the living never see (and may write in at night too: nothing they say can reach the living). Outside a game
 * (lobby, results) everybody sees everything.
 */
export declare function isGhost(m: OneMatch, userId: string): boolean;
/** The living cannot write in the deal and the night. */
export declare const chatClosed: (m: OneMatch, userId: string) => boolean;
/** Writes a line (a ghost's is marked `watcher: true` and goes to the ghosts only), or why not: 'night', 'slow', 'muted', 'hidden'; null = not at this table. */
export declare function say(m: OneMatch, userId: string, text: unknown, now?: number): {
    line: ChatLine;
    ghost: boolean;
} | string | null;
/** Who sees a line: everybody, or (a ghost's) the ghosts only. */
export declare function audience(m: OneMatch, ghost: boolean): Seat[];
/** What a viewer is given when he sits down or comes back: the ghost channel only if he is a ghost. */
export declare function history(m: OneMatch, viewerUserId: string): ChatLine[];
export { chatMute };
export interface OneFinal {
    winner: Winner;
    winners: string[];
    roles: Record<string, 'exorcist' | 'citizen'>;
    /** Each demon's way: its host at the start, then after every night (it stops where the demon was destroyed). */
    demons: Array<{
        trail: string[];
        destroyedDay: number | null;
    }>;
    nights: NightRecord[];
    days: DayRecord[];
    out: Array<{
        id: string;
        day: number;
        possessed: boolean;
    }>;
    story: {
        state: 'off' | 'pending' | 'ready' | 'failed';
        text: string | null;
    };
}
export interface OneState {
    id: string;
    code: string;
    status: OneStatus;
    hostId: string;
    maxPlayers: number;
    settings: OneSettings;
    phase: OnePhase;
    left: number;
    /** Day: everybody is ready, the vote opens in this many ms (null = not yet). */
    voteIn: number | null;
    /** The number of the night / day now (0 = the deal). */
    n: number;
    /** The first part of the night, in ms, in which the exorcist chooses (the same figure for everybody). */
    exWindow: number;
    /** The roles in the game: how many of each (never who). */
    roles: RoleCounts;
    settingsIssue: string | null;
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
        voted: boolean;
        ready: boolean;
        alive: boolean;
        out: {
            day: number;
            possessed: boolean;
        } | null;
    }>;
    me: {
        playing: boolean;
        alive: boolean;
        role: 'exorcist' | 'citizen' | null;
        /** Is the evil in ME now (alive players only; changes only in the morning). Nobody else's is ever sent. */
        possessed: boolean | null;
        /** What I was told about myself, in order: 0 = after the deal, then each morning. */
        log: Array<{
            n: number;
            possessed: boolean;
        }>;
        /** The exorcist's step: whether it can still be chosen, and his choice. */
        act: {
            open: boolean;
            target: string | null;
        } | null;
        vote: string | null;
        ready: boolean;
    };
    /** The vote that was just held (who voted whom), from the reveal on. */
    reveal: null | {
        round: 'main' | 'runoff';
        votes: Array<{
            from: string;
            to: string;
        }>;
        counts: Record<string, number>;
        tied: string[];
        candidates: string[];
    };
    /** The runoff's candidates while it is voted on. */
    candidates: string[];
    expel: null | {
        id: string | null;
        possessed: boolean | null;
        over: boolean;
        winner: Winner | null;
    };
    final: OneFinal | null;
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
export declare function stateFor(m: OneMatch, viewerUserId: string, now?: number): OneState;
export declare const oneVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in the room `one_<id>`: the people at the table, but not the expelled while the game is on (they are ghosts:
 * they listen, they never talk to the living) and never a watcher. And NOBODY while the game is on and it is not the day: the deal,
 * the night, the vote, its reveal and the expulsion are silent (voices are for the day's discussion, the lobby and the results).
 * A token (or a p2p join) made in a closed phase is listen-only, so the client re-joins when the day comes; the p2p relay asks again for
 * every packet (p2pVoice.ts), and every client also mutes what it hears while the phase is closed (client/src/components/one/OneRoom.tsx).
 */
export declare const voiceOpen: (m: Pick<OneMatch, "status" | "phase">) => boolean;
export declare const oneVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare const allMatches: () => OneMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=oneService.d.ts.map