import { type TraitId } from './agPhrases.js';
import { type Who, type Seat, type Table } from './tableKit.js';
export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 12;
/** From this many players there are two estates and an auction; from TRIO_MIN the host may choose three. */
export declare const DUO_MIN = 6;
export declare const TRIO_MIN = 9;
export declare const SEASON_OPTIONS: readonly [1, 2, 3];
export declare const CHALLENGE_TYPES: readonly ["shairoba", "toast", "excuse", "animal"];
export type ChallengeType = typeof CHALLENGE_TYPES[number];
export declare const START_GOLD = 100;
export declare const MIN_BID = 5;
/** One estate: the harvest it must bring in, per peasant per season. */
export declare const QUOTA_PER = 50;
export declare const STAGE_BONUS = 16;
export declare const TASK_BONUS = 10;
export declare const CATCH_BONUS = 5;
export declare const WRONG_CATCH = 3;
export declare const WHIM_FINE = 3;
/** How many distinct real accounts must still be in for a seal (a real coin) to be given. */
export declare const SEAL_ACCOUNTS = 4;
export declare const IDLE_CLOSE_MS = 60000;
export declare const RESULTS_MS = 180000;
export declare const BEAT_MS = 900;
declare const DEFAULT_TIMING: {
    roles: number;
    pitch: number;
    bid: number;
    bidTail: number;
    sold: number;
    assign: number;
    ready: number;
    work: number;
    share: number;
    report: number;
    penalty: number;
    autopick: number;
    revolt: number;
    swap: number;
    intro: number;
    speak: number;
    vote: number;
    verdict: number;
    season: number;
    seal: number;
    thanks: number;
    hold: number;
    gone: number;
    doze: number;
    boost: number;
    wasps: number;
    goat: number;
    fog: number;
    trickCool: number;
    shoutCool: number;
    catchCool: number;
    whimCool: number;
    replyFor: number;
    event: number;
    aftermath: number;
    kingWindow: number;
    /** A multiplier on the bots' pauses (tests make them quick). */
    botPace: number;
};
declare const timing: {
    roles: number;
    pitch: number;
    bid: number;
    bidTail: number;
    sold: number;
    assign: number;
    ready: number;
    work: number;
    share: number;
    report: number;
    penalty: number;
    autopick: number;
    revolt: number;
    swap: number;
    intro: number;
    speak: number;
    vote: number;
    verdict: number;
    season: number;
    seal: number;
    thanks: number;
    hold: number;
    gone: number;
    doze: number;
    boost: number;
    wasps: number;
    goat: number;
    fog: number;
    trickCool: number;
    shoutCool: number;
    catchCool: number;
    whimCool: number;
    replyFor: number;
    event: number;
    aftermath: number;
    kingWindow: number;
    /** A multiplier on the bots' pauses (tests make them quick). */
    botPace: number;
};
export declare const timingOf: () => Readonly<typeof DEFAULT_TIMING>;
export declare function _setTiming(t: Partial<typeof timing> | null): void;
export declare function _setRng(fn: (() => number) | null): void;
export type AgStatus = 'lobby' | 'play' | 'results';
export type AgPhase = 'roles' | 'pitch' | 'bid' | 'sold' | 'assign' | 'ready' | 'work' | 'share' | 'report' | 'penalty' | 'revolt' | 'swap' | 'intro' | 'speak' | 'vote' | 'verdict' | 'season' | 'seal' | 'thanks' | 'results' | 'event' | 'aftermath';
/** What may happen to the whole village at once (host's switch, at most one a season). */
export declare const EVENTS: readonly ["king", "hail", "fox", "fire"];
export type EventKind = typeof EVENTS[number];
/** Where the fox is at a moment of the event: the same hole on every phone. */
export declare const FOX_MS = 1100;
export declare const foxAt: (seed: number, t: number) => number;
export declare const EVENT_WIN = 10;
export declare const EVENT_LOSS = 8;
export type WorkKind = 'milk' | 'hoe' | 'grape';
export declare const WORKS: readonly WorkKind[];
export type TrickKind = 'wasps' | 'goat' | 'fog';
export type TestRole = 'any' | 'lord' | 'peasant';
export interface AgSettings {
    seasons: number;
    theft: boolean;
    challenges: ChallengeType[];
    rebellion: boolean;
    estates: 2 | 3;
    events: boolean; /** the owner trying the game with bots: which side he takes */
    testRole: TestRole;
}
export declare const DEFAULT_SETTINGS: AgSettings;
export interface AgPlayer extends Seat {
    left: boolean; /** signed in with a real account (not a guest) */
    account: boolean;
    droppedAt: number;
}
interface Work {
    units: number;
    taps: number;
    lastT: number;
    recent: number[];
    heat: number;
    stunUntil: number;
    kicks: number;
    dozeAt: number[];
    dozing: number | null;
    boostUntil: number;
    dozes: number;
    trick: null | {
        kind: TrickKind;
        until: number;
        shoo: number;
        by: string | null;
    };
    natural: null | {
        at: number;
        kind: TrickKind;
    };
    hit: Set<number>;
    grid: boolean[];
    good: number;
    flash: string | null;
}
interface Person {
    trait: TraitId | null;
    sack: number;
    earned: number;
    produced: number;
    marked: boolean;
    caught: number;
    dozes: number;
    spoke: number;
    work: Work | null;
    share: number | null;
    prize: number;
    shout: null | {
        n: number;
        from: string;
        id: string;
        at: number;
        replied: boolean;
    };
    task: null | {
        id: number;
        claimed: boolean;
        caught: boolean;
    };
    catchUntil: number;
    whimHits: number;
}
export interface Estate {
    id: number;
    lord: string;
    peasants: string[];
    size: number;
    gold: number;
    harvest: number;
    discontent: number;
    foreman: string | null;
    assigned: boolean;
    shoutUntil: number;
    trickUntil: number;
    whimUntil: number;
    offer: string[];
    /** This season's search: who and what was found. */
    search: null | {
        peasant: string;
        caught: boolean;
        found: number;
    };
    trusted: boolean;
    bribes: Record<string, {
        amount: number;
        status: 'offer' | 'yes' | 'no';
    }>;
    seasonBarn: number;
    swapped: boolean;
}
export interface Penalty {
    kind: 'search' | 'revolt';
    lord: string;
    peasant: string | null;
    estate: number;
    options: number[];
    chosen: number | null;
}
interface Stage {
    type: ChallengeType;
    speakers: string[];
    at: number;
    words: string[];
    theme: string | null;
    animal: string | null;
    options: string[];
    hint: string | null;
    votes: Record<string, string>;
    result: null | {
        winners: string[];
        passed: boolean;
        tally: Record<string, number>;
        bonus: Array<{
            estate: number;
            points: number;
        }>;
    };
}
export interface Happening {
    kind: EventKind;
    seed: number;
    startAt: number; /** when the king steps in (ms from the start) */
    arriveAt: number;
    /** per estate: what was done and what is needed */
    count: Record<number, number>;
    goal: Record<number, number>;
    /** per person: how much he did, and what his last tap was for (the fox's hole, the king's bow) */
    mine: Record<string, number>;
    last: Record<string, number>;
    result: null | Array<{
        estate: number;
        ok: boolean;
        points: number;
    }>;
}
interface Game {
    /** A bot sat at this table: nothing of it is paid, counted or ranked. */
    bots: boolean;
    event: Happening | null;
    eventsUsed: Set<EventKind>;
    /** What a bot (who has no voice) is saying. */
    say: null | {
        n: number;
        who: string;
        text: string;
    };
    botAt: Map<string, number>;
    botDone: Set<string>;
    uid: string;
    no: number;
    season: number;
    seasons: number;
    seasonsPlayed: number;
    names: Record<string, string>;
    order: string[];
    people: Record<string, Person>;
    estates: Estate[];
    auction: null | {
        queue: string[];
        at: number;
        bid: number;
        bidder: number | null;
        passed: Set<number>;
        total: number;
        last: {
            peasant: string;
            estate: number;
            price: number;
        } | null;
    };
    stageOrder: ChallengeType[];
    stage: Stage | null;
    whim: number;
    usedWhims: Set<number>;
    usedTasks: Set<number>;
    taskOptions: number[];
    penalties: Penalty[];
    penAt: number;
    revolt: Record<string, boolean>;
    swapDone: Set<number>;
    cont: Set<string>;
    feed: Array<{
        n: number;
        kind: string;
        text: string;
        clip?: string;
        to?: string;
    }>;
    feedN: number;
    shoutN: number;
    workStart: number;
    stones: number[];
    stepNo: number;
    phaseAt: number;
    /** null: not decided. lord -> peasant he sealed, or '' for nobody. */
    seals: Record<string, string>;
    thanks: string[];
    thanksAt: number;
    sealNote: string | null;
    aborted: boolean;
    winners: number[];
    cunning: string | null;
    summary: null | {
        barns: Array<{
            estate: number;
            gained: number;
        }>;
        tasks: Array<{
            who: string;
            task: string;
            ok: boolean;
        }>;
        dozed: string[];
        caught: string[];
    };
}
export interface AgMatch extends Table<AgPlayer> {
    id: string;
    code: string;
    status: AgStatus;
    hostId: string;
    maxPlayers: number;
    settings: AgSettings;
    phase: AgPhase;
    deadline: number;
    total: number;
    game: Game | null;
    gameNo: number;
    createdAt: number;
    idleSince: number | null;
    /** Who has been a lord at this table: the others get the next turn. */
    lords: Set<string>;
    /** Something changed quietly (taps): told at the next beat. */
    dirty: boolean;
}
export interface AgRecord {
    at: number;
    bots: boolean;
    teams: number;
    /** Every season's work was really done (not skipped through). */
    full: boolean;
    players: Array<{
        userId: string;
        nickname: string;
        score: number;
        won: boolean;
        account: boolean;
        lord: boolean;
        stolen: number;
        sly: boolean;
        dozes: number;
    }>;
}
export declare function setMatchRecorder(fn: ((r: AgRecord) => void) | null): void;
export declare const isAccount: (userId: string, profileId: string | null | undefined) => boolean;
export declare const getMatch: (id: string) => AgMatch | null;
export declare function getMatchByCode(code: string): AgMatch | null;
export declare const isSpectator: (m: AgMatch, userId: string) => boolean;
export declare function tableOf(userId: string): AgMatch | null;
export declare function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, account?: boolean, now?: number): AgMatch;
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, account?: boolean): {
    match: AgMatch;
    isNew: boolean;
} | null;
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, account?: boolean): {
    match: AgMatch;
    isNew: boolean;
} | null;
export declare function leaveSpectator(matchId: string, userId: string): AgMatch | null;
export declare function leaveMatch(matchId: string, userId: string): AgMatch | null;
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: AgMatch | null;
    target: Seat;
} | null;
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): AgMatch | null;
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: AgPlayer;
} | 'cooldown' | null;
export declare function resumeForUser(userId: string, socketId: string): AgMatch | null;
export declare function disconnectSocket(socketId: string, now?: number): string | null;
export declare function sweepIdle(now?: number): string[];
export interface AgListItem {
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: AgStatus;
    seasons: number;
}
export declare const listMatches: () => AgListItem[];
export declare const listWatchable: () => {
    spectatorCount: number;
    id: string;
    code: string;
    hostName: string;
    playerCount: number;
    bots: number;
    maxPlayers: number;
    status: AgStatus;
    seasons: number;
}[];
export declare const activeMatches: () => AgMatch[];
export declare const allMatches: () => AgMatch[];
export type Done = {
    ok: true;
    match: AgMatch;
    mint?: {
        userId: string;
        ref: string;
        lord: string;
    } | null;
} | {
    ok: false;
    error: string;
};
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    stale: string;
    hostOnly: string;
    started: string;
    notNow: string;
    notYou: string;
    minPlayers: string;
    offline: string;
    badChoice: string;
    cool: string;
    gold: string;
    low: string;
    full: string;
    sealAccounts: string;
    closed: string;
    test: string;
    closedRoom: string;
};
export declare function startBlock(m: AgMatch): string | null;
export declare function setSettings(matchId: string, byUserId: string, input: unknown): Done;
/** 🤖 For the owner trying the game: ag.ts asks the database who he is before calling these three. */
export declare function addBot(matchId: string, byUserId: string): Done;
export declare function removeBot(matchId: string, byUserId: string, botId: string): Done;
export declare function setTestRole(matchId: string, byUserId: string, role: unknown): Done;
export declare const estateCount: (players: number, wanted: 2 | 3) => number;
export declare const estateOf: (g: Game, id: string) => Estate | undefined;
export declare function startMatch(matchId: string, byUserId: string, now?: number): Done;
/** May this estate still take a peasant? Sizes end at most one apart. */
export declare function hasRoom(g: Pick<Game, 'estates' | 'auction'>, e: Estate): boolean;
export declare function bid(matchId: string, userId: string, amount: unknown, now?: number): Done;
export declare function pass(matchId: string, userId: string): Done;
export declare const workOf: (season: number) => WorkKind;
export declare function foreman(matchId: string, userId: string, peasant: unknown): Done;
export declare function trick(matchId: string, userId: string, peasant: unknown, kind: unknown, now?: number): Done;
export declare function shoo(matchId: string, userId: string): Done;
/** What the worker's own phone is told about his work (also the answer to every tap). */
declare function workView(m: AgMatch, id: string, now: number): {
    units: number;
    taps: number;
    stunned: number;
    kicks: number;
    dozing: boolean;
    flash: string | null;
    trick: {
        kind: TrickKind;
        left: number;
        shoo: number;
    } | null;
    grid: boolean[];
    elapsed: number;
    stones: number[];
    hit: number[];
} | null;
export type AgWorkView = NonNullable<ReturnType<typeof workView>>;
/** One tap. The server alone counts: the phone says when (from the start of the work) and, among the vines, which. */
export declare function tap(matchId: string, userId: string, data: {
    t?: unknown;
    cell?: unknown;
}, now?: number): {
    ok: true;
    work: AgWorkView;
} | {
    ok: false;
    error: string;
};
export declare const EVENT_CALL: Record<EventKind, string>;
/** One act in the event: a bow, a cover over the harvest, a shout at the fox's hole, a bucket of water. */
export declare function eventTap(matchId: string, userId: string, data: {
    t?: unknown;
    cell?: unknown;
}, now?: number): {
    ok: true;
    mine: number;
    flash: 'hit' | 'early' | 'miss';
} | {
    ok: false;
    error: string;
};
/** A bot's labour, counted the way a person's taps are: nothing while he sleeps, is stunned or has the goat. */
export declare function botWork(m: AgMatch, id: string, units: number, now: number): void;
/** A bot has no voice: his words appear in a bubble. */
export declare function botSay(m: AgMatch, id: string, text: string, clip?: string): void;
export declare const SHARES: readonly [0, 0.25, 0.5];
export declare function share(matchId: string, userId: string, choice: unknown): Done;
export declare function search(matchId: string, userId: string, peasant: unknown): Done;
export declare function trust(matchId: string, userId: string): Done;
export declare const BRIBES: readonly [5, 10, 20];
export declare function bribe(matchId: string, userId: string, amount: unknown): Done;
export declare function bribeAnswer(matchId: string, userId: string, peasant: unknown, accept: unknown): Done;
export declare function pickChallenge(matchId: string, userId: string, i: unknown): Done;
/** «შესრულდა»: the peasant (or, in a rebellion, the peasants) lets the lord go. */
export declare function challengeDone(matchId: string, userId: string, now?: number): Done;
export declare function revoltVote(matchId: string, userId: string, yes: unknown): Done;
/** A lord shouts at his own peasant (in a rebellion's swap: the peasants at their lord). */
export declare function shout(matchId: string, userId: string, target: unknown, phrase: unknown, now?: number): Done;
export declare function reply(matchId: string, userId: string, phrase: unknown, now?: number): Done;
export declare function violation(matchId: string, userId: string, target: unknown, now?: number): Done;
export declare function claimTask(matchId: string, userId: string): Done;
/** «დავიჭირე!»: who, and which task. Wrong either way costs the catcher's estate. */
export declare function catchTask(matchId: string, userId: string, suspect: unknown, taskId: unknown, now?: number): Done;
/** May this viewer vote now, and on whom. Never on himself; never on his own estate where there is a rival (the animal is the other way round). */
export declare function mayVoteFor(m: AgMatch, voter: string, speaker: string): boolean;
export declare function stageVote(matchId: string, userId: string, choice: unknown): Done;
export declare function speakDone(matchId: string, userId: string, now?: number): Done;
/** Estates of different sizes are compared as if they were the same size. */
export declare function scoreOf(g: Pick<Game, 'estates' | 'auction'>, e: Estate): number;
export declare const quotaOf: (g: Pick<Game, "estates" | "seasons">) => number | null;
/** May this lord seal anybody at all right now (a peasant of his own with a real account, still in). */
export declare const sealable: (m: AgMatch, lord: string) => string[];
export declare function seal(matchId: string, userId: string, peasant: unknown, now?: number): Done;
/** The coin could not be written: the lord may try again. */
export declare function unseal(matchId: string, lord: string): void;
/** «მადლობა, ბატონო!»: said over the whole table. */
export declare function thank(matchId: string, userId: string): Done;
export declare function thanksDone(matchId: string, userId: string, now?: number): Done;
/** Moves a room on. True when something changed and the screens must hear of it. */
export declare function advance(m: AgMatch, now?: number): boolean;
export declare function ready(matchId: string, userId: string): Done;
/** The host moves on. `step` is what he was looking at, so a double tap does not skip two. */
export declare function skip(matchId: string, byUserId: string, step: unknown, now?: number): Done;
export declare function rematch(matchId: string, byUserId: string): Done;
export declare function again(matchId: string, byUserId: string, now?: number): Done;
export declare function stateFor(m: AgMatch, viewerUserId: string, now?: number): {
    myUserId: string;
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
    id: string;
    code: string;
    status: AgStatus;
    hostId: string;
    maxPlayers: number;
    settings: {
        challenges: ("shairoba" | "toast" | "excuse" | "animal")[];
        seasons: number;
        theft: boolean;
        rebellion: boolean;
        estates: 2 | 3;
        events: boolean; /** the owner trying the game with bots: which side he takes */
        testRole: TestRole;
    };
    phase: AgPhase;
    left: number;
    total: number;
    step: number;
    season: number;
    seasons: number;
    work: WorkKind | null;
    estates: {
        id: number;
        lord: string;
        peasants: string[];
        harvest: number;
        score: number;
        gold: number;
        seasonBarn: number;
        discontent: number | null;
        foreman: string | null;
        swapped: boolean;
        room: boolean;
    }[];
    quota: number | null;
    players: {
        dozing: boolean;
        marked: boolean;
        trick: TrickKind | null;
        ready: boolean;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        userId: string;
        nickname: string;
        bot: boolean;
        connected: boolean;
        left: boolean;
        account: boolean;
    }[];
    auction: {
        lot: string | null;
        at: number;
        total: number;
        bid: number;
        bidder: number | null;
        passed: boolean;
        last: {
            peasant: string;
            estate: number;
            price: number;
        } | null;
    } | null;
    ranking: {
        id: string;
        units: number | null;
    }[];
    stones: number[];
    whim: string | null;
    feed: {
        n: number;
        kind: string;
        text: string;
        clip?: string;
        to?: string;
    }[];
    /** A bot at the table (in the lobby already): nothing of this game is paid or counted. */
    test: boolean;
    /** A private room (at any moment of this game): the seal pays no coin and nothing is counted. */
    noCoin: boolean;
    say: {
        n: number;
        who: string;
        text: string;
    } | null;
    event: {
        kind: "king" | "hail" | "fox" | "fire";
        seed: number;
        elapsed: number;
        arriveAt: number;
        window: number;
        teams: {
            estate: number;
            count: number;
            goal: number;
        }[];
        mine: number;
        bowed: boolean;
        result: {
            estate: number;
            ok: boolean;
            points: number;
        }[] | null;
    } | null;
    penalty: {
        kind: "search" | "revolt";
        lord: string;
        peasant: string | null;
        estate: number;
        options: {
            i: number;
            text: string;
        }[];
        chosen: string | null;
    } | null;
    stage: {
        type: "shairoba" | "toast" | "excuse" | "animal";
        speakers: string[];
        speaker: string | null;
        words: string[];
        theme: string | null;
        hint: string | null;
        /** The animal is the speaker's secret until the votes are in. */
        animal: string | null;
        options: string[];
        voted: number;
        voters: number;
        myVote: string;
        canVoteFor: string[];
        result: {
            winners: string[];
            passed: boolean;
            tally: Record<string, number>;
            bonus: Array<{
                estate: number;
                points: number;
            }>;
        } | null;
    } | null;
    summary: {
        barns: Array<{
            estate: number;
            gained: number;
        }>;
        tasks: Array<{
            who: string;
            task: string;
            ok: boolean;
        }>;
        dozed: string[];
        caught: string[];
    } | null;
    thanks: {
        who: string;
        lords: string[];
    } | null;
    seals: {
        [x: string]: string;
    } | null;
    catching: {
        options: {
            id: number;
            text: string;
        }[];
        wait: number;
    } | null;
    me: {
        playing: boolean;
        role: "lord" | "peasant" | null;
        estate: number | null;
        trait: {
            name: string;
            effect: string;
            id: TraitId;
        } | null;
        sack: number;
        purse: number;
        share: number | null;
        ready: boolean;
        task: {
            text: string;
            claimed: boolean;
            caught: boolean;
        } | null;
        work: {
            units: number;
            taps: number;
            stunned: number;
            kicks: number;
            dozing: boolean;
            flash: string | null;
            trick: {
                kind: TrickKind;
                left: number;
                shoo: number;
            } | null;
            grid: boolean[];
            elapsed: number;
            stones: number[];
            hit: number[];
        } | null;
        made: number;
        shout: {
            n: number;
            from: string;
            id: string;
            text: string;
            replied: boolean;
            ago: number;
            replies: import("./agPhrases.js").Phrase[];
        } | null;
        /** What this lord (or, in a swap, this peasant) can shout. */
        shouts: import("./agPhrases.js").Phrase[];
        shoutWait: number;
        trickWait: number;
        whimWait: number;
        searched: {
            peasant: string;
            caught: boolean;
            found: number;
        } | null;
        trusted: boolean;
        bribes: {
            amount: number;
            status: "offer" | "yes" | "no";
            peasant: string;
        }[];
        bribe: {
            amount: number;
            status: "offer" | "yes" | "no";
        } | null;
        revolt: {
            vote: boolean;
        } | null;
        sealChoices: {
            id: string;
            produced: number;
            sack: number;
            caught: number;
            dozes: number;
        }[];
        sealed: string | null;
    };
    final: {
        winners: number[];
        aborted: boolean;
        sealNote: string | null;
        cunning: string | null;
        people: {
            id: string;
            name: string;
            estate: number | null;
            lord: boolean;
            produced: number;
            earned: number;
            sack: number;
            trait: string | null;
            caught: number;
            dozes: number;
        }[];
    } | null;
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    startBlock: string | null;
    seatsFree: number;
    serverNow: number;
    engine: number;
};
export type AgState = ReturnType<typeof stateFor>;
/** Who may be heard in `ag_<id>`: the players; watchers listen. */
export declare const agVoiceRights: (room: string, identity: string) => {
    canPublish: boolean;
} | null;
export declare function _reset(): void;
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
export {};
//# sourceMappingURL=agService.d.ts.map