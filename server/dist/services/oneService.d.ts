import { type Role, type Step, type Board, type Info, type Chron, type RoleCounts, type OneSettings, type VoteOutcome, type Verdict, ENGINE, roleAt } from './oneCore.js';
import { type ChatLine } from './tableChat.js';
import { type StoryInput } from './oneAi.js';
import { type Who, type Seat, type Table, publicWatchers, MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export declare const DEAL_MS = 8000;
export declare const VOTE_MS = 45000;
/** Once everybody has voted: this long to change a mind. */
export declare const LOCK_MS = 3000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export declare const REVEAL_MS = 10000;
export declare const HOLD_MS = 6000;
/** The dead and the winning side. */
export declare const DEATH_MS = 8000;
export declare const DEATH_HOLD_MS = 3000;
/** Everybody is ready to vote: the vote opens after this notice. */
export declare const GRACE_MS = 3000;
/** A finished game stays on the screen this long (the chronicle and the cards are read here) before everybody goes back to the lobby. */
export declare const RESULTS_MS = 180000;
export declare const IDLE_CLOSE_MS = 60000;
export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'death' | 'results';
export interface OnePlayer extends Seat {
    left: boolean;
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    counts: RoleCounts;
    start: Record<string, Role>;
    mid0: Role[];
    board: Board;
    notes: Record<string, Array<{
        s: number;
        i: Info;
    }>>;
    /** This game's night: only the roles in the set (see nightSteps). */
    steps: Step[];
    stepApplied: boolean;
    chron: Chron[];
    votes: Record<string, string>;
    ready: Set<string>;
    /** "Continue" on the vote reveal and the death screen; when everybody here was ready to vote (the notice started); when the phase began. */
    cont: Set<string>;
    readyAt: number | null;
    phaseAt: number;
    /** Bots: when each one's next move is due in this phase (cleared when the phase or step changes), and what it has already done. */
    botKey: string;
    botAt: Map<string, number>;
    botDone: Set<string>;
    outcome: VoteOutcome | null;
    verdict: Verdict | null;
    endRoles: Record<string, Role> | null;
    endMid: Role[] | null;
}
export interface OneMatch extends Table<OnePlayer> {
    id: string;
    code: string;
    status: OneStatus;
    hostId: string;
    maxPlayers: number;
    settings: OneSettings;
    phase: OnePhase;
    step: number;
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
    death: number;
    deathHold: number;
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
export declare function rolesBlock(counts: RoleCounts, n: number): string | null;
export declare function startBlock(m: OneMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: OneMatch, now?: number): TickOut | null;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
/** A night action by the seat whose STARTING card is the role being woken. Applied at once; the step still lasts its whole time. */
export declare function act(matchId: string, userId: string, raw: unknown): Done;
/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the death screen. */
export declare function ready(matchId: string, userId: string, on?: boolean): Done;
/** A secret vote for one other player; it can be changed until the vote closes. */
export declare function vote(matchId: string, userId: string, target: unknown): Done;
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export declare function rematch(matchId: string, byUserId: string): Done;
/** "კიდევ ერთი ღამე": same room, same roles (the automatic set follows the number of people), a new game at once. */
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare const activeMatches: () => OneMatch[];
export type ActKind = 'lone' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk';
export interface OneFinal {
    start: Record<string, Role>;
    end: Record<string, Role>;
    midStart: Role[];
    midEnd: Role[];
    chron: Chron[];
    votes: Array<{
        from: string;
        to: string;
    }>;
    counts: Record<string, number>;
    dead: string[];
    shots: Array<{
        hunter: string;
        target: string;
    }>;
    verdict: {
        town: boolean;
        mafia: boolean;
        jester: boolean;
        winners: string[];
    };
    story: {
        state: 'off' | 'pending' | 'ready' | 'failed';
        text: string | null;
    };
}
/** Which sides won, for the banner: town, the mafia, the informant alone, the jester. */
export declare function sidesOf(v: Verdict, end: Record<string, Role>): Array<'town' | 'mafia' | 'informant' | 'jester'>;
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
    /** The wake-up step now (0..7) and whose it is — the same for everybody, whether or not anybody has that role. */
    step: number;
    stepRole: Step | null;
    steps: number;
    /** The night's steps in order — only the roles in the set, so the same for everybody. */
    stepList: Step[];
    /** The roles in the game: how many cards of each (not who has what). */
    roles: RoleCounts;
    rolesIssue: string | null;
    preset: RoleCounts;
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
    }>;
    me: {
        playing: boolean;
        /** What this player was told, in order (the starting card first). Only his own. */
        notes: Array<{
            s: number;
            i: Info;
        }>;
        /** The choice he has to make right now, if it is his step. */
        act: {
            kind: ActKind;
            done: boolean;
        } | null;
        vote: string | null;
        ready: boolean;
    };
    reveal: null | {
        votes: Array<{
            from: string;
            to: string;
        }>;
        counts: Record<string, number>;
        dead: Array<{
            id: string;
            role: Role;
            hunterOf: string | null;
        }>;
        none: boolean;
        verdict: {
            sides: Array<'town' | 'mafia' | 'informant' | 'jester'>;
            winners: string[];
        } | null;
    };
    final: OneFinal | null;
    spectators: ReturnType<typeof publicWatchers>;
    startBlock: string | null;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    myUserId: string;
}
export declare function stateFor(m: OneMatch, viewerUserId: string, now?: number): OneState;
export declare const oneVoiceRoom: (matchId: string) => string;
export declare const oneVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare const allMatches: () => OneMatch[];
export { roleAt };
//# sourceMappingURL=oneService.d.ts.map