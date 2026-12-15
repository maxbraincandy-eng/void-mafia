/**
 * ერთი ღამე — the rules, with no table and no sockets: the cards, the night, the vote and who wins.
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. A card is an individual object (an index into the deck), so "was my card changed" (the insomniac) is about the
 *     physical card: a swap of two equal roles still counts as changed, and a swap that was swapped back does not.
 *  2. Every night action is done by the seat whose STARTING card is that role, and works on the SEAT's current card
 *     (the pickpocket who was robbed by nobody yet, the drunk who was already swapped by the intriguer, ...). The
 *     steps are strictly in the stated order, so a step only ever sees what the steps before it left.
 *  3. A lone mafioso is a single mafia card among the players; the other card is then in the middle.
 *     Two mafiosi among the players see each other and have no look at the middle.
 *  4. Brothers: with only one brother among the players he is told his brother is in the middle.
 *  5. The detective chooses one other player OR two different middle cards. Timeout: a random other player.
 *     Timeouts: pickpocket - random other player; drunk - random middle card; lone mafioso - random middle card;
 *     intriguer - skipped (nothing happens).
 *  6. Vote: a player who did not vote has no vote (nobody is voted for at random). Most votes dies if that count is
 *     at least 2; all players tied at the top die; no one has more than 1 vote -> nobody dies.
 *  7. Hunter: if the FINAL card of someone who died is the hunter, the one he voted for dies too; this chains (a
 *     hunter who is shot also shoots), and a hunter who did not vote shoots nobody.
 *  8. Winners, by FINAL card (M = mafiosi among the players, D = the dead):
 *       town (all town cards): M exists -> some mafioso is in D;  M is empty -> D is empty.
 *       mafia (mafioso): M exists (he is one) -> no mafioso in D, and the jester is not in D.
 *       informant: M exists -> as the mafia; M is empty -> someone other than him died (and the jester did not).
 *       jester: he is in D.  When the jester died "the mafia loses": the mafiosi and the informant lose, whatever
 *       else is true (this includes the informant who would have won alone). Town still wins only by its own rule.
 *     Several sides can win at once (town and jester; mafia-side and nobody else, ...), and none of town/mafia may win.
 *  9. A dead player's final card is public at the reveal; during the game nobody's card is shown but his own.
 */
export declare const ENGINE = 1;
export declare const ROLES: readonly ["mafia", "informant", "brother", "detective", "pickpocket", "intriguer", "drunk", "insomniac", "hunter", "jester", "citizen"];
export type Role = (typeof ROLES)[number];
export type Team = 'town' | 'mafia' | 'jester';
export type RoleCounts = Partial<Record<Role, number>>;
export declare const MAX_COPIES: Record<Role, number>;
export declare const TEAM_OF: Record<Role, Team>;
/** The night, in the order roles are woken. */
export declare const NIGHT_ORDER: readonly ["mafia", "informant", "brother", "detective", "pickpocket", "intriguer", "drunk", "insomniac"];
export type Step = (typeof NIGHT_ORDER)[number];
/**
 * The steps of THIS game's night: exactly the roles that are in the role set (that list is public, so skipping the
 * others leaks nothing), in the stated order. A role in the set keeps its step whether its card is with a player or
 * in the middle, so the length of the night never shows where a card is.
 */
export declare const nightSteps: (counts: RoleCounts) => Step[];
export declare const MIN_PLAYERS = 3;
export declare const MAX_PLAYERS = 10;
export declare const presetFor: (players: number) => RoleCounts;
export declare const countCards: (c: RoleCounts) => number;
export type RoleIssue = {
    code: 'cards';
    have: number;
    need: number;
} | {
    code: 'mafia';
} | {
    code: 'brothers';
} | {
    code: 'max';
    role: Role;
    max: number;
};
/** Null when this set can be dealt to `players`: players+3 cards, at least one mafioso, brothers in a pair, no role over its copies. */
export declare function validateRoles(c: RoleCounts, players: number): RoleIssue | null;
export declare function cleanCounts(input: unknown): RoleCounts;
export declare const deckOf: (c: RoleCounts) => Role[];
export interface OneSettings {
    rolesMode: 'auto' | 'manual';
    roles: RoleCounts;
    day: number;
    step: number;
    ai: boolean;
    narrate: boolean;
}
export declare const DAY_OPTIONS: number[];
export declare const STEP_OPTIONS: number[];
export declare const DEFAULT_SETTINGS: OneSettings;
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export declare const fastMode: () => boolean;
export declare function cleanSettings(input: unknown, cur: OneSettings): OneSettings;
/** Cards are individual: a seat holds a card index, the middle holds three, the deck says what each is. */
export interface Board {
    deck: Role[];
    cards: Record<string, number>;
    mid: number[];
}
export declare const cloneBoard: (b: Board) => Board;
export declare const roleAt: (b: Board, seat: string) => Role;
export declare const midRoles: (b: Board) => Role[];
export declare const seatRoles: (b: Board) => Record<string, Role>;
/** Deal a shuffled deck: one card to each seat, three to the middle. */
export declare function deal(seats: string[], counts: RoleCounts, rnd: () => number): Board;
export type NightAction = {
    kind: 'lone';
    mid: number;
} | {
    kind: 'detective';
    player: string;
} | {
    kind: 'detective';
    mid: [number, number];
} | {
    kind: 'pickpocket';
    target: string;
} | {
    kind: 'intriguer';
    a: string;
    b: string;
} | {
    kind: 'drunk';
    mid: number;
};
/** What a seat learns, privately. */
export type Info = {
    k: 'start';
    role: Role;
} | {
    k: 'mafia';
    mates: string[];
} | {
    k: 'lone';
    idx: number;
    role: Role;
} | {
    k: 'informant';
    mafia: string[];
} | {
    k: 'brother';
    mates: string[];
} | {
    k: 'det-player';
    id: string;
    role: Role;
} | {
    k: 'det-mid';
    seen: Array<{
        idx: number;
        role: Role;
    }>;
} | {
    k: 'pick';
    id: string;
    role: Role;
} | {
    k: 'insomnia';
    role: Role;
    changed: boolean;
};
/** What really happened, for the chronicle (names are ids here). `after` is the table once the step is over. */
export type ChronBody = {
    k: 'mafia';
    by: string[];
    idx?: number;
    role?: Role;
} | {
    k: 'informant';
    by: string;
    saw: string[];
} | {
    k: 'brother';
    by: string[];
} | {
    k: 'detective';
    by: string;
    player?: string;
    mid?: number[];
    saw: Role[];
    auto?: boolean;
} | {
    k: 'pickpocket';
    by: string;
    target: string;
    took: Role;
    gave: Role;
    auto?: boolean;
} | {
    k: 'intriguer';
    by: string;
    a?: string;
    b?: string;
    skipped?: boolean;
} | {
    k: 'drunk';
    by: string;
    idx: number;
    took: Role;
    gave: Role;
    auto?: boolean;
} | {
    k: 'insomniac';
    by: string;
    role: Role;
    changed: boolean;
};
export type Chron = ChronBody & {
    after: {
        seats: Record<string, Role>;
        mid: Role[];
    };
};
/** The seats whose STARTING card is the step's role. */
export declare const actorsOf: (start: Record<string, Role>, step: Step) => string[];
/** The step's own action, if it has one that is chosen (the rest are shown to the seat on its own). */
export declare function actionStep(start: Record<string, Role>, step: Step): 'lone' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk' | null;
/** Check a submitted action against the table; returns it cleaned, or null. */
export declare function cleanAction(step: Step, actor: string, raw: unknown, board: Board): NightAction | null;
/** What the server does for a seat that did not choose in time ("random, or skipped where that is logical"). */
export declare function autoAction(step: Step, actor: string, board: Board, rnd: () => number): NightAction | null;
export interface StepResult {
    info: Record<string, Info[]>;
    chron: ChronBody | null;
}
/**
 * The passive part of a step, done when the step begins: what mafiosi, the informant and brothers are shown, and
 * the insomniac's look (it is the last step, so the cards are as they will stay).
 */
export declare function openStep(board: Board, start: Record<string, Role>, step: Step): StepResult;
export declare function rememberDeal(board: Board): void;
export declare const startCardOf: (board: Board, seat: string) => number;
/** Do a chosen (or automatic) action by the seat whose starting card is the step's role. Mutates the board. */
export declare function doAction(board: Board, step: Step, actor: string, a: NightAction | null, auto?: boolean): StepResult;
export declare const snapshot: (b: Board) => Chron["after"];
export interface VoteOutcome {
    counts: Record<string, number>;
    top: string[];
    dead: string[];
    shots: Array<{
        hunter: string;
        target: string;
    }>;
}
/** `votes`: voter -> the one he voted for. The most votes dies (at least 2); all tied at the top die; hunters take their vote with them. */
export declare function resolveVote(votes: Record<string, string>, finalRoles: Record<string, Role>): VoteOutcome;
export interface Verdict {
    town: boolean;
    mafia: boolean;
    jester: boolean;
    winners: string[];
    won: Record<string, boolean>;
}
export declare function judge(finalRoles: Record<string, Role>, dead: string[]): Verdict;
//# sourceMappingURL=oneCore.d.ts.map