import { type RoleId, type Winner, type MfnSettings, type ActKind, type NightPick, ENGINE } from './mfnCore.js';
import { type TurnVoice, type StallVerdict } from './bnkVoiceHealth.js';
import { chatMute, type ChatLine } from './tableChat.js';
import { type Who, type Seat, type Table, publicWatchers } from './tableKit.js';
export { ENGINE };
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';
export declare const DEAL_MS = 7000;
export declare const NIGHT0_MS = 14000;
export declare const MORNING_MS = 7000;
export declare const VOTE_MS = 40000;
export declare const LOCK_MS = 2500;
export declare const VERDICT_MS = 5000;
export declare const LAST_MS = 30000;
export declare const DON_NIGHT0_MS = 60000;
export declare const SPLIT_MS = 15000;
export declare const RESULTS_MS = 180000;
export declare const IDLE_CLOSE_MS = 60000;
export declare const PAST_KEEP = 20;
/** A player who drops out of a running game keeps his seat; his turn / the closer's choice is skipped after this long (a reload takes a few seconds; never longer than 8 s). */
export declare const ABSENT_MS = 5000;
export type MfnStatus = 'lobby' | 'play' | 'results';
export type MfnPhase = 'deal' | 'night' | 'morning' | 'discuss' | 'turn' | 'vote' | 'verdict' | 'last' | 'split' | 'defend' | 'results';
export interface MfnPlayer extends Seat {
    left: boolean;
}
type Cause = 'night' | 'vote' | 'left' | 'cult';
/** One line of the game log. `vis`: everybody, the mafia team (Mafia + Don) or one person. */
export interface LogLine {
    n: number;
    sec: 'd' | 'n';
    no: number;
    k: string;
    a?: number;
    b?: number;
    r?: RoleId;
    x?: string;
    l?: number[];
    vis: 'all' | 'mafia' | {
        to: string;
    };
}
interface VoteRound {
    round: 'main' | 'runoff' | 'decide' | 'redo' | 'pair';
    candidates: string[];
    votes: Record<string, string>;
}
interface TurnState {
    order: string[];
    idx: number;
    at: number;
    silenced: boolean;
}
interface Game {
    no: number;
    seats: string[];
    names: Record<string, string>;
    roles: Record<string, RoleId>;
    out: Array<{
        id: string;
        cause: Cause;
        day: number;
        night: number;
        sec: 'd' | 'n';
    }>;
    log: LogLine[];
    seq: number;
    day: number;
    night: number;
    cur: {
        sec: 'd' | 'n';
        no: number;
    };
    picks: Record<string, NightPick>;
    vestUsed: Set<string>;
    lastHeal: Record<string, string | null>;
    cultPending: string[];
    silenced: Set<string>;
    firstIdx: number | null;
    firstNow: number | null;
    turn: TurnState | null;
    noms: Record<string, string>;
    claims: Record<string, RoleId>;
    vote: VoteRound | null;
    verdict: null | {
        ids: string[];
        how: 'vote' | 'runoff' | 'people' | 'random' | 'none' | 'empty' | 'pair' | 'stay';
    };
    skips: Set<string>;
    queue: string[];
    after: 'day' | 'night' | 'end';
    speaker: string | null;
    lastDeaths: string[];
    /** Don mode: the living player who spoke last today, the tie being split, the two defending, the last-word length. */
    closer: string | null;
    split: null | {
        closer: string;
        tied: string[];
    };
    defend: string[];
    pair: string[];
    lastMs: number | null;
    checkSeen: Record<string, {
        target: string;
        result: string;
    }>;
    winner: Winner | null;
    winners: string[];
    dealt: Record<string, number>;
    phaseAt: number;
    /** userId → when his phone dropped (a running game keeps his seat), and the voice line of the one-person turn that is on (see bnkVoiceHealth.ts). */
    dropAt: Record<string, number>;
    vh: TurnVoice | null;
    relayAt: Map<string, number>;
    botHealed: Record<string, Set<string>>;
    botKey: string;
    botAt: Map<string, number>;
    botDone: Set<string>;
    botPlan: string | null;
    botFound: Record<string, Set<string>>;
    botChecked: Record<string, Set<string>>;
}
export interface PastGame {
    no: number;
    at: number;
    winner: Winner;
    days: number;
    players: Array<{
        no: number;
        nickname: string;
        role: RoleId;
        alive: boolean;
        bot: boolean;
    }>;
}
export interface MfnMatch extends Table<MfnPlayer> {
    id: string;
    code: string;
    status: MfnStatus;
    hostId: string;
    maxPlayers: number;
    settings: MfnSettings;
    phase: MfnPhase;
    deadline: number;
    game: Game | null;
    gameNo: number;
    past: PastGame[];
    lastRoles: Record<string, RoleId>;
    /** MFN_TEST_FAST only (browser runs): give the host a role / the last seat for the NEXT game, and make the bots' ballots split evenly. */
    test?: {
        role?: RoleId;
        last?: boolean;
        tie?: boolean;
    };
    createdAt: number;
    idleSince: number | null;
}
export interface MfnRecord {
    at: number;
    bots?: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
    }>;
    winners: string[];
}
export declare function setMatchRecorder(fn: ((r: MfnRecord) => void) | null): void;
export declare function setBotChatHook(fn: ((m: MfnMatch, line: ChatLine) => void) | null): void;
export declare function _setRng(fn: () => number): void;
declare const timing: {
    donNight0: number;
    split: number;
    deal: number;
    night0: number;
    morning: number;
    vote: number;
    lock: number;
    verdict: number;
    last: number;
    absent: number;
};
export declare function _setTiming(t: Partial<typeof timing> | null): void;
export declare const getMatch: (id: string) => MfnMatch | null;
export declare function getMatchByCode(code: string): MfnMatch | null;
export declare const isSpectator: (m: MfnMatch, userId: string) => boolean;
export declare function tableOf(userId: string): MfnMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, opts?: Partial<MfnSettings>, now?: number): MfnMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: MfnMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: MfnMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): MfnMatch | null;
export declare function leaveMatch(matchId: string, userId: string): MfnMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: MfnMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): MfnMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: MfnPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): MfnMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface MfnListItem {
    id: string;
    code: string;
    name: string;
    hostName: string;
    hostAvatar: string;
    hostAvatarUrl: string | null;
    hostFrame: string | null;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: MfnStatus;
    day: number;
    spectatorCount: number;
    canWatch: boolean;
    canPlay: boolean;
    players: Array<{
        no: number;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        bot: boolean;
        alive: boolean;
    }>;
}
/** Rooms that are public and have somebody in them: the rooms list (lobby, running and just finished). */
export declare const listMatches: () => MfnListItem[];
export declare const listWatchable: () => Array<MfnListItem>;
export type Refusal = {
    ok: false;
    error: string;
};
export type Done<T = MfnMatch> = {
    ok: true;
    match: T;
} | Refusal;
export declare function startBlock(m: MfnMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
export declare function setTestHooks(matchId: string, byUserId: string, t: {
    role?: unknown;
    last?: unknown;
    tie?: unknown;
}): Done;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
export interface TickOut {
    changed: boolean;
}
export declare function advance(m: MfnMatch, now?: number): TickOut | null;
/** The closer's choice: one or two of the nominated, the ones put to the vote. */
export declare function splitPick(matchId: string, userId: string, ids: unknown, now?: number): Done;
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
/** A night choice: `{ kind, target }` (target null = take the choice back). */
export declare function act(matchId: string, userId: string, raw: unknown): Done;
/** The speaker nominates one alive player to be jailed (null = takes it back). Only in his own turn, and not when he is silenced. */
export declare function nominate(matchId: string, userId: string, target: unknown): Done;
/** "(n) აცხადებს: <role>": the speaker says which role he is (true or not). */
export declare function claim(matchId: string, userId: string, role: unknown): Done;
export declare function endMyTurn(matchId: string, userId: string, now?: number): Done;
/** "Skip the discussion": when everybody who is here has, the personal turns begin. */
export declare function skipDiscussion(matchId: string, userId: string, on?: boolean): Done;
/** A vote: for a nominee (not himself), '' to abstain; in the people's decision 'yes' / 'no'. It can be changed until the vote closes. */
export declare function vote(matchId: string, userId: string, target: unknown): Done;
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). The past games of the room stay. */
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare const activeMatches: () => MfnMatch[];
/** Dead while the game is on (a ghost), or a watcher: they have a channel of their own that the living never see. */
export declare function isGhost(m: MfnMatch, userId: string): boolean;
/** Silenced by the Lady: a living player, until the next night. */
export declare const isSilenced: (m: MfnMatch, userId: string) => boolean;
/** The living may write in the general discussion and in their own turn (and the dead in their last word), never otherwise while the game is on. */
export declare function chatClosed(m: MfnMatch, userId: string): boolean;
export declare function say(m: MfnMatch, userId: string, text: unknown, now?: number): {
    line: ChatLine;
    ghost: boolean;
} | string | null;
export declare function reactGate(m: MfnMatch, userId: string): string | null;
export declare function audience(m: MfnMatch, ghost: boolean): Seat[];
export declare function history(m: MfnMatch, viewerUserId: string): ChatLine[];
export { chatMute };
export interface LogOut {
    n: number;
    sec: 'd' | 'n';
    no: number;
    k: string;
    a?: number;
    b?: number;
    r?: RoleId;
    x?: string;
    l?: number[];
    private?: boolean;
}
export interface MfnPublicPlayer {
    userId: string;
    nickname: string;
    bot: boolean;
    connected: boolean;
    left: boolean;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    no: number;
    alive: boolean;
    silenced: boolean;
    role: RoleId | null;
    lastRole: RoleId | null;
    out: {
        cause: Cause;
        day: number;
        night: number;
        sec: 'd' | 'n';
    } | null;
    voted: boolean;
    skipped: boolean;
}
export interface MfnState {
    id: string;
    code: string;
    status: MfnStatus;
    hostId: string;
    maxPlayers: number;
    settings: MfnSettings;
    phase: MfnPhase;
    left: number;
    day: number;
    night: number;
    roles: Array<{
        role: RoleId;
        count: number;
    }>;
    startBlock: string | null;
    players: MfnPublicPlayer[];
    me: {
        playing: boolean;
        alive: boolean;
        no: number;
        role: RoleId | null;
        mates: Array<{
            userId: string;
            role: RoleId;
        }>;
        night: null | {
            check: null | {
                target: string;
                result: string;
            };
            kinds: ActKind[];
            picks: NightPick;
            targets: Partial<Record<ActKind, string[]>>;
            team: Array<{
                userId: string;
                kill: string | null;
            }>;
            lastHeal: string | null;
            vest: boolean;
        };
        vote: string | null;
        skipped: boolean;
        silenced: boolean;
        claimed: RoleId | null;
        nominated: string | null;
    };
    split: null | {
        closer: string;
        tied: string[];
    };
    /** Who speaks after the current speaker (a person who is here), so his phone can get its voice line ready; and the speaker whose line is being mended. */
    nextSpeaker: string | null;
    voiceTrouble: string | null;
    turn: null | {
        kind: 'turn' | 'last' | 'defend';
        speaker: string;
        speakerNo: number;
        idx: number;
        total: number;
        silenced: boolean;
    };
    firstNo: number | null;
    nominations: Array<{
        from: string;
        to: string;
    }>;
    claims: Array<{
        by: string;
        role: RoleId;
    }>;
    vote: null | {
        round: 'main' | 'runoff' | 'decide' | 'redo' | 'pair';
        need: number;
        candidates: string[];
        votes: Record<string, string>;
    };
    verdict: null | {
        ids: string[];
        how: string;
    };
    discuss: null | {
        skips: number;
        needed: number;
    };
    log: LogOut[];
    past: PastGame[];
    final: null | {
        winner: Winner;
        winners: string[];
        roles: Record<string, RoleId>;
    };
    spectators: ReturnType<typeof publicWatchers>;
    serverNow: number;
    engine: number;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    myUserId: string;
}
export declare function stateFor(m: MfnMatch, viewerUserId: string, now?: number): MfnState;
export type VoiceReadyRole = 'now' | 'next' | 'none';
/** A phone says its voice line is ready (or is not): diagnostics only, the turn is never held back by it. In Don mode's night 0 every living killer is 'now'. */
export declare function voiceReady(matchId: string, userId: string, ok: boolean, why: unknown, now?: number): {
    ok: boolean;
    role: VoiceReadyRole;
} | null;
/** A listener hears nothing from the speaker, 2 s into his turn: `rebuild` (his phone makes its line again), `banner` (the table is told), or nothing. */
export declare function voiceStall(matchId: string, reporterId: string, now?: number): {
    act: StallVerdict;
    speaker: string | null;
};
/** A packet of the speaker went through the p2p relay (the server sees it; direct lines it does not). */
export declare function mfnNoteAudio(room: string, identity: string, now?: number): void;
/** Relay rooms: a speaker whose packets do not arrive 2 s into his turn is told to rebuild his line. `changed`: the banner went up or down. */
export declare function voiceTick(m: MfnMatch, now: number): {
    rebuild: string | null;
    changed: boolean;
};
/**
 * RECEIVING side of the voice rule, per listener (the p2p relay asks it for every packet it would pass on; a transport that cannot be filtered per
 * listener — LiveKit, the Cloudflare SFU — is held by the phones' own mute instead, with the same rule, see client mfnVoiceMode.listenRule):
 * Don mode's night 0 is the mafia's planning — only the living Mafia / Don (who speak) and the Spy (who listens) hear it; the other players, the dead and the
 * watchers hear nothing. Every other moment is one open room whose speakers `mfnCanPublish` already limits.
 */
export declare function mayHear(m: Pick<MfnMatch, 'status' | 'phase' | 'game' | 'settings'>, listenerId: string, speakerId: string): boolean;
export declare const mfnMayHear: (room: string, listenerIdentity: string, speakerIdentity: string) => boolean;
export declare const mfnVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in `mfn_<id>` at all (the join rule, for LiveKit tokens, the SFU and the p2p handshake): the people at the table. It does NOT
 * change per phase: the speaker changes every few seconds and a line cannot be re-made that fast. The per-phase rule is `mfnVoiceNow`
 * (the p2p relay asks it for every packet; every client also mutes what it must not hear and its own microphone).
 */
export declare const mfnVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
/**
 * Who may be heard right now: the lobby and the results, everybody; the deal, the night, the morning, the vote and the verdict, nobody; the general
 * discussion, the living who are not silenced; a personal turn or a last word, only the speaker (not when silenced). Dead people and watchers only listen.
 */
export declare function mfnCanPublish(m: Pick<MfnMatch, 'status' | 'phase' | 'game'> & {
    settings?: MfnSettings;
}, userId: string): boolean;
export declare const mfnVoiceNow: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
export declare const allMatches: () => MfnMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=mfnService.d.ts.map