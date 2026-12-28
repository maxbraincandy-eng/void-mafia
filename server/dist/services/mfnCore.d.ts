export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 16;
export type RoleId = 'citizen' | 'mafia' | 'don' | 'police' | 'doctor' | 'spy' | 'serial' | 'bulletproof' | 'cult' | 'cultist' | 'lady';
export type Team = 'citizens' | 'mafia' | 'serial' | 'cult';
export type Winner = 'citizens' | 'mafia' | 'serial' | 'cult' | 'draw';
export interface RoleDef {
    id: RoleId;
    team: Team;
    min: number; /** The host may add / remove it on the roles screen. */
    pick: boolean;
}
/**
 * THE ROLE REGISTRY. A new role is added in four places and nowhere else: (1) the `RoleId` union and this table (team, minimum table size, `pick` = on the roles
 * screen), (2) `ROLE_ORDER` for the order it is listed in, (3) what it DOES at night: `actionsOf` / `validTargets` / `resolveNight` below (a role with no night
 * action needs nothing there), (4) its name, card and help in the client (mfnStrings.ts, mfnArt.tsx) and `ROLE_NAME` in mfnStrings.ts of the server.
 * The dealing, the win check (`judge`, by team), the settings and the bots read this table, so they need no change for a role that acts like a citizen.
 */
export declare const ROLES: Record<RoleId, RoleDef>;
/** The order roles are listed in (roles screen, strips, chips). `cultist` is never listed: it is what a converted player becomes. */
export declare const ROLE_ORDER: RoleId[];
export declare const PICKABLE: RoleId[];
export declare const isRoleId: (v: unknown) => v is RoleId;
/** Tests and the browser harness use very short phases (the real game never goes below the options below). */
export declare const fastMode: () => boolean;
export type TieRule = 'people' | 'none' | 'random';
/** How the bots think ("ბოტების ქცევა"): easy = random; normal = the classic rules of thumb; strong = simple deductions (police checks, police claims, teamwork). */
export type BotLevel = 'easy' | 'normal' | 'strong';
export declare const BOT_LEVELS: BotLevel[];
export interface MfnSettings {
    name: string;
    maxPlayers: number;
    isPrivate: boolean;
    /** The special roles in play (never `citizen` / `mafia` / `cultist`). */
    roles: RoleId[];
    /** 0 = automatic (one per 4 players), else the most Mafia the table may have. */
    maxMafia: number;
    revealRoles: boolean;
    noNomDay1: boolean;
    consensus: boolean;
    rotate: boolean;
    /** Seconds of free general discussion before the personal turns (0 = none). */
    discussion: number;
    spectators: boolean;
    lastWordKilled: boolean;
    lastWordJailed: boolean;
    tie: TieRule;
    turnSecs: number;
    nightSecs: number;
    /** Don mode: each of the two defends this long; the expelled pair's last word; the "yes" needed (0 = ceil(alive / 2)). */
    donDefendSecs: number;
    donLastSecs: number;
    donThreshold: number;
    botLevel: BotLevel;
}
export declare const DISCUSSION_OPTIONS: number[];
export declare const TURN_OPTIONS: number[];
export declare const NIGHT_OPTIONS: number[];
export declare const DEFAULT_SETTINGS: MfnSettings;
export declare const DON_DEFEND_OPTIONS: number[];
export declare const DON_LAST_OPTIONS: number[];
/** The room's settings after a host's patch: unknown or out-of-range values are ignored, never trusted. */
export declare function cleanSettings(input: unknown, cur: MfnSettings): MfnSettings;
/** The Don card is in play. */
export declare const donMode: (s: Pick<MfnSettings, "roles">) => boolean;
/** The "yes" votes needed to expel the pair in Don mode. */
export declare const donNeeded: (s: Pick<MfnSettings, "donThreshold">, alive: number) => number;
export declare const isMafiaTeam: (r: RoleId) => boolean;
/** Mafia and the Don: the ones who shoot. */
export declare const isKiller: (r: RoleId) => boolean;
/** Places in the mafia (Mafia + Don): one per 4 players, at least one, lowered by the host's "max mafias" (0 = auto). */
export declare function mafiaCount(players: number, maxMafia: number): number;
export type DealIssue = {
    code: 'few';
    need: number;
} | {
    code: 'min';
    role: RoleId;
    need: number;
} | {
    code: 'many';
} | {
    code: 'half';
} | null;
/** The roles that would be dealt to `n` players: every selected role once, the Mafia, the rest Citizens. Null counts when it cannot be dealt. */
export declare function roleCounts(s: Pick<MfnSettings, 'roles' | 'maxMafia'>, n: number): Record<RoleId, number>;
export declare function dealIssue(s: Pick<MfnSettings, 'roles' | 'maxMafia'>, n: number): DealIssue;
export type Rng = () => number;
export declare function shuffle<T>(a: T[], rng?: Rng): T[];
export declare const pickOne: <T>(a: T[], rng?: Rng) => T | null;
/** Deals the roles to the seated ids (the order of `ids` is the seat order). Throws when the table cannot be dealt. */
export declare function dealRoles(ids: string[], s: Pick<MfnSettings, 'roles' | 'maxMafia'>, rng?: Rng): Record<string, RoleId>;
/** The first speaker of a day (a seat index): the lowest alive; with rotation the next alive after yesterday's first (wrapping). */
export declare function firstSpeaker(alive: number[], prevFirst: number | null, rotate: boolean): number | null;
/** Speaking order: ascending seat numbers starting at `first`, wrapping. */
export declare function speakingOrder(alive: number[], first: number): number[];
export interface Tally {
    counts: Record<string, number>;
    max: number;
    top: string[];
}
/** Votes (voter -> candidate; '' / anything else = abstained) among `candidates`: who has the most. No votes = nobody on top. */
export declare function tally(votes: Record<string, string>, candidates: string[]): Tally;
/** The yes/no vote on jailing all the tied: more yes than no. */
export declare const peopleDecide: (votes: Record<string, string>) => boolean;
export type ActKind = 'kill' | 'check' | 'heal' | 'convert' | 'silence';
export declare const ACTIONS: Partial<Record<RoleId, ActKind[]>>;
export declare const actionsOf: (r: RoleId | null | undefined) => ActKind[];
/** The roles a cult leader can convert. */
export declare const convertible: (r: RoleId) => boolean;
export type NightPick = Partial<Record<ActKind, string | null>>;
export interface NightIn {
    alive: string[];
    roles: Record<string, RoleId>;
    picks: Record<string, NightPick>;
    /** Bulletproof players whose vest is gone. */
    vestUsed: Set<string>;
    /** The doctor's heal of the night before (by doctor id). */
    lastHeal: Record<string, string | null>;
    consensus: boolean;
    /** Killers who are not at the table right now (disconnected): when they have chosen nothing the others' agreement is not held up by them. */
    absent?: string[];
    rng?: Rng;
}
export type CheckResult = 'mafia' | 'clean' | 'police' | 'notpolice';
export interface NightOut {
    /** Who died tonight and of what (public text never says more than "killed"). */
    deaths: Array<{
        id: string;
        cause: 'mafia' | 'serial';
    }>;
    /** The mafia's agreed victim (null: nobody, or they missed) and whether they missed for lack of agreement. */
    mafiaTarget: string | null;
    mafiaMiss: boolean;
    saved: string[];
    vestSpent: string[];
    checks: Record<string, {
        target: string;
        result: CheckResult;
        kind: 'check';
    }>;
    silenced: string[];
    /** Cult conversions that will take hold at the start of the next night. */
    convert: string[];
    /** The doctor's valid heal of the night (by doctor id), kept for the "not twice" rule. */
    healed: Record<string, string | null>;
}
/** Why a heal is refused (null: fine): the same person twice in a row. Himself is allowed. */
export declare const healBlocked: (lastHeal: string | null | undefined, target: string) => boolean;
/** What a Police check shows: Mafia and Don as mafia; the Serial Killer and the Cult Leader only when no Mafia / Don is left; everybody else clean. */
export declare const policeResult: (target: RoleId, mafiaAlive: boolean) => CheckResult;
export declare const donResult: (target: RoleId) => CheckResult;
export declare function resolveNight(i: NightIn): NightOut;
/** What a player may choose tonight: the people he may pick for this action. */
export declare function validTargets(kind: ActKind, me: string, role: RoleId, alive: string[], roles: Record<string, RoleId>, lastHeal: string | null): string[];
export declare function judge(alive: Array<{
    id: string;
    role: RoleId;
}>): Winner | null;
/** Everybody on the winning side (alive or not), for the record. */
export declare function winningIds(w: Winner, roles: Record<string, RoleId>): string[];
//# sourceMappingURL=mfnCore.d.ts.map