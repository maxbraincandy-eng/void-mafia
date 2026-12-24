import { type Role, type Winner, type GspSettings, type RoleCounts, ENGINE } from './gspCore.js';
import { chatMute, type ChatLine } from './tableChat.js';
import { type RecapInput } from './gspAi.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const DEAL_MS = 7000;
/** The morning: the rumor pops on the board, is typed out, and the silenced are named. */
export declare const MORNING_MS = 9000;
export declare const VOTE_MS = 45000;
/** Once everybody has voted: this long to change a mind. */
export declare const LOCK_MS = 3000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export declare const REVEAL_MS = 12000;
export declare const HOLD_MS = 6000;
/** The expelled one and what was found out. */
export declare const EXPEL_MS = 9000;
export declare const EXPEL_HOLD_MS = 4000;
/** Everybody is ready to vote: the vote opens after this notice. */
export declare const GRACE_MS = 3000;
/** A finished game stays on the screen this long (the chronicle is read here) before everybody goes back to the lobby. */
export declare const RESULTS_MS = 180000;
export declare const IDLE_CLOSE_MS = 60000;
export type GspStatus = 'lobby' | 'play' | 'results';
export type GspPhase = 'deal' | 'night' | 'morning' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export interface GspPlayer extends Seat {
    left: boolean; /** "🙈 არ მინდა ჩემზე ჭორები": never offered as a target. */
    noGossip: boolean;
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
    gossiper: boolean | null;
}
/** One rumor as it was: who said it, about whom, which template, the finished text and who heard it. */
export interface RumorRecord {
    by: string;
    target: string;
    tpl: number;
    text: string;
    listeners: string[];
}
export interface NightRecord {
    n: number;
    rumors: RumorRecord[];
    silenced: string[];
}
interface NightPick {
    target: string | null;
    opts: number[];
    rumor: number | null;
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    roles: Record<string, Role>;
    gossipers: string[];
    noGossip: Set<string>;
    out: Array<{
        id: string;
        day: number;
        gossiper: boolean;
    }>;
    nights: NightRecord[];
    days: DayRecord[];
    /** 1-based number of the current night / day. */
    n: number;
    /** The Gossipers' choices for the night that is going on. */
    picks: Record<string, NightPick>;
    usedTpl: Set<number>;
    /** Who may not speak, react or use the voice (from the morning to the next night). */
    silenced: Set<string>;
    round: 'main' | 'runoff';
    votes: Record<string, string>;
    votes2: Record<string, string>;
    candidates: string[];
    ready: Set<string>;
    cont: Set<string>;
    readyAt: number | null;
    phaseAt: number;
    botKey: string;
    botAt: Map<string, number>;
    botDone: Set<string>;
    expel: null | {
        id: string | null;
        gossiper: boolean | null;
    };
    winner: Winner | null;
    winners: string[];
}
export interface GspMatch extends Table<GspPlayer> {
    id: string;
    code: string;
    status: GspStatus;
    hostId: string;
    maxPlayers: number;
    settings: GspSettings;
    phase: GspPhase;
    deadline: number;
    game: Game | null;
    gameNo: number;
    recap: 'off' | 'pending' | 'ready' | 'failed';
    recapText: string | null;
    createdAt: number;
    idleSince: number | null;
}
export interface GspRecord {
    at: number;
    bots?: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
    }>;
    winners: string[];
}
export declare function setMatchRecorder(fn: ((r: GspRecord) => void) | null): void;
export declare function setBotChatHook(fn: ((m: GspMatch, line: ChatLine) => void) | null): void;
export declare function setChangeHook(fn: ((m: GspMatch) => void) | null): void;
export declare function _setRecapGen(fn: ((i: RecapInput) => Promise<string | null>) | null): void;
export declare function _setRng(fn: () => number): void;
/** Test-only: shorter phases. */
declare const timing: {
    deal: number;
    morning: number;
    vote: number;
    reveal: number;
    lock: number;
    hold: number;
    expel: number;
    expelHold: number;
    grace: number;
};
export declare function _setTiming(t: Partial<typeof timing> | null): void;
export declare const getMatch: (id: string) => GspMatch | null;
export declare function getMatchByCode(code: string): GspMatch | null;
export declare const isSpectator: (m: GspMatch, userId: string) => boolean;
export declare function tableOf(userId: string): GspMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now?: number): GspMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GspMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: GspMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): GspMatch | null;
export declare function leaveMatch(matchId: string, userId: string): GspMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: GspMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): GspMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: GspPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): GspMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface GspListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: GspStatus;
}
export interface GspWatchItem extends GspListItem {
    spectatorCount: number;
}
export declare const listMatches: () => GspListItem[];
export declare const listWatchable: () => GspWatchItem[];
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = GspMatch> = {
    ok: true;
    match: T;
} | Refusal;
/** The roles that would be dealt to the people at the table now. */
export declare const effectiveCounts: (m: Pick<GspMatch, "settings" | "players">) => RoleCounts;
export declare function startBlock(m: GspMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
/** "🙈 არ მინდა ჩემზე ჭორები": each person's own switch, in the lobby only (so it cannot be flipped to dodge a rumor). */
export declare function setPrivacy(matchId: string, userId: string, on: boolean): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: GspMatch, now?: number): TickOut | null;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
/** The Gossiper's step of the night: `{ target }` and / or `{ rumor }` (an id out of the four he was shown); changeable until the night ends. */
export declare function act(matchId: string, userId: string, raw: unknown, _now?: number): Done;
/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the expulsion. */
export declare function ready(matchId: string, userId: string, on?: boolean): Done;
/** A secret vote for one other alive player (in a runoff: one of the tied); it can be changed until the vote closes. Silenced players vote too. */
export declare function vote(matchId: string, userId: string, target: unknown): Done;
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export declare function rematch(matchId: string, byUserId: string): Done;
/** "ახალი ღამე": same room and settings, a new game at once (two Gossipers fall back to one when the table is too small now). */
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare const activeMatches: () => GspMatch[];
/** Expelled while the game is on (a ghost), or a watcher: they have a channel of their own that the living never see. */
export declare function isGhost(m: GspMatch, userId: string): boolean;
/** A living player who heard the rumor: no chat, no reactions, no voice until the next night. */
export declare const isSilenced: (m: GspMatch, userId: string) => boolean;
/** The living cannot write in the deal and the night. */
export declare const chatClosed: (m: GspMatch, userId: string) => boolean;
/** Writes a line (a ghost's is marked `watcher: true` and goes to the ghosts only), or why not: 'night', 'slow', 'muted', 'hidden', or the Georgian "you are silent" text; null = not at this table. */
export declare function say(m: GspMatch, userId: string, text: unknown, now?: number): {
    line: ChatLine;
    ghost: boolean;
} | string | null;
/** Why a reaction is refused for this person (null = allowed). Reactions are not for the silenced, nor for the living in the closed night. */
export declare function reactGate(m: GspMatch, userId: string): string | null;
/** Who sees a line: everybody, or (a ghost's) the ghosts only. */
export declare function audience(m: GspMatch, ghost: boolean): Seat[];
/** What a viewer is given when he sits down or comes back: the ghost channel only if he is a ghost. */
export declare function history(m: GspMatch, viewerUserId: string): ChatLine[];
export { chatMute };
export interface GspFinal {
    winner: Winner;
    winners: string[];
    roles: Record<string, Role>;
    nights: NightRecord[];
    days: DayRecord[];
    out: Array<{
        id: string;
        day: number;
        gossiper: boolean;
    }>;
    recap: {
        state: 'off' | 'pending' | 'ready' | 'failed';
        text: string | null;
    };
}
/** The village board: public to everybody. The rumors are anonymous (no author, no listeners) and the silenced are the union. */
export interface BoardNight {
    n: number;
    rumors: Array<{
        text: string;
        target: string;
    }>;
    silenced: string[];
}
export interface GspState {
    id: string;
    code: string;
    status: GspStatus;
    hostId: string;
    maxPlayers: number;
    settings: GspSettings;
    phase: GspPhase;
    left: number;
    voteIn: number | null;
    n: number;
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
        silenced: boolean;
        noGossip: boolean;
        out: {
            day: number;
            gossiper: boolean;
        } | null;
    }>;
    me: {
        playing: boolean;
        alive: boolean;
        role: Role | null;
        silenced: boolean;
        /** A Gossiper's night: the people he may choose, his choice and the four rumors on offer (the `{name}` hole is filled in by the screen). */
        night: null | {
            targets: string[];
            target: string | null;
            options: Array<{
                id: number;
                text: string;
            }>;
            rumor: number | null;
        };
        vote: string | null;
        ready: boolean;
    };
    board: BoardNight[];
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
    candidates: string[];
    expel: null | {
        id: string | null;
        gossiper: boolean | null;
        over: boolean;
        winner: Winner | null;
    };
    final: GspFinal | null;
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
export declare function stateFor(m: GspMatch, viewerUserId: string, now?: number): GspState;
export declare const gspVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in the room `gsp_<id>`: the people at the table, but not the expelled while the game is on (they are ghosts), never a
 * watcher, and not somebody who heard the rumor (silenced until the next night). And NOBODY while the game is on and it is not the day:
 * the deal, the night, the morning, the vote, its reveal and the expulsion are silent (voices are for the day's discussion, the lobby and the results).
 * The p2p relay asks again for every packet (p2pVoice.ts); every client also mutes what it hears while the phase is closed.
 */
export declare const voiceOpen: (m: Pick<GspMatch, "status" | "phase">) => boolean;
export declare const gspVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare const allMatches: () => GspMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=gspService.d.ts.map