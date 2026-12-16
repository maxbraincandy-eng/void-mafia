export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 12;
/** After this many extra tie-break rounds a tie is settled by a random pick among the tied. */
export declare const EXTRA_MAX = 3;
export declare const fastMode: () => boolean;
export type Cat = 'prof' | 'bio' | 'health' | 'hobby' | 'phobia' | 'bag' | 'fact';
export declare const CATS: Cat[];
export interface Card {
    cat: Cat;
    text: string;
}
export declare const capacity: (n: number) => number;
export declare const defaultRounds: (n: number) => number;
/** The most that may leave in one round: one for four or five players, three otherwise. */
export declare const maxPerRound: (n: number) => number;
/** How many planned rounds are possible for n players (the host may pick any of them). */
export declare function roundsRange(n: number): {
    min: number;
    max: number;
};
export declare function cleanRounds(n: number, v: unknown): number;
/**
 * The planned eliminations per round: they add up to n − capacity, none is negative, none is above maxPerRound, and the
 * extra ones go to the LAST rounds, so the first round is the one that may have none (small groups).
 */
export declare function eliminationSchedule(n: number, rounds?: number): number[];
/**
 * This round's quota: the plan plus what earlier rounds failed to do, never more than maxPerRound or than is still needed.
 * `round` is 1-based; a round past the plan is an extra tie-break round.
 */
export declare function roundQuota(n: number, schedule: number[], round: number, alive: number, eliminatedSoFar: number): number;
export interface VoteInput {
    /** voter -> target. */
    votes: Record<string, string>;
    /** Voters whose vote counts twice. */
    double?: Set<string>;
    /** Voters whose vote counts for nothing. */
    veto?: Set<string>;
    /** Targets nobody can vote against this round. */
    immune?: Set<string>;
}
export declare function tally(v: VoteInput): Record<string, number>;
export interface Resolution {
    /** Out for sure. */
    out: string[];
    /** A tie for the last slots: these compete for `tieSlots` places. Empty when there is none. */
    tied: string[];
    tieSlots: number;
    /** Slots nobody could be chosen for (not enough people with a vote). */
    shortfall: number;
}
/** Who leaves for `slots` places: the most votes first; a tie at the edge is returned, not decided. Only people with a vote can go. */
export declare function resolveVote(counts: Record<string, number>, slots: number): Resolution;
/** The last resort of a tie that will not end: a random pick among the tied. */
export declare function pickRandom<T>(xs: T[], k: number, rnd: () => number): T[];
export declare const poolSize: (cat: Cat) => number;
export declare const MAX_EXPERIENCE = 45;
export declare const ADULT_AGE = 18;
export interface Bio {
    age: number;
    female: boolean;
}
/** Age and sex from a "bio" card ("ქალი, 28 წლის, …"); null when it does not parse. */
export declare function parseBio(text: string): Bio | null;
/** The years of experience the profession card claims (0 for a beginner), null when it is not a profession card. */
export declare function profYears(text: string): number | null;
/** The most years of experience this profession allows at this age: work starts at 18 (or a few years before the profession's minimum age), and never more than MAX_EXPERIENCE. */
export declare function maxExperience(base: string, age: number): number;
/** Is this hand free of contradictions (years against age, profession against age, the incompatibility table, age-bound facts)? */
export declare function handConsistent(cards: Card[]): boolean;
/** Clamp the profession's years to what the age allows (used after cards change hands). Returns true when it changed. */
export declare function fixYears(cards: Card[]): boolean;
/** Experience is fitted to the age once the person is known (see fitExperience). */
export declare function drawCard(cat: Cat, rnd: () => number, not?: string[]): Card;
/**
 * A hand: seven different cards, one of each kind, that make sense together (the age fits the profession and its experience,
 * nothing contradicts in the incompatibility table). Re-rolled until consistent.
 */
export declare function dealCards(rnd: () => number): Card[];
/**
 * New cards for some places of a hand (a swapped card, a fresh start), chosen so the whole hand stays consistent. Mutates `cards`.
 * `idxs` are indexes into CATS; the old texts are not drawn again.
 */
export declare function redrawCards(cards: Card[], idxs: number[], rnd: () => number): void;
export type SpecialKind = 'swap_card' | 'force_reveal' | 'random_reveal' | 'immunity' | 'swap_health' | 'double_vote' | 'cancel_vote' | 'veto' | 'peek' | 'fresh_start' | 'exchange';
export declare const SPECIAL_KINDS: SpecialKind[];
/** What a special card needs when it is used. */
export declare const SPECIAL_NEEDS: Record<SpecialKind, {
    target?: boolean;
    cat?: 'mine' | 'theirs' | 'target-theirs';
}>;
export declare function dealSpecial(rnd: () => number): SpecialKind;
export interface Scenario {
    title: string;
    description: string;
    outside: string;
    years: number;
    bunker: {
        size: string;
        supplies: string;
        facilities: string[];
        problem: string;
    };
}
export declare const SCENARIOS: Scenario[];
/** The setup reply -> a scenario, or null when it is not strict, complete, Georgian JSON. */
export declare function parseScenario(raw: string): Scenario | null;
export type Verdict = 'survived' | 'partly' | 'failed';
export interface Epilogue {
    epilogue: string;
    verdict: Verdict;
    lines: Record<string, string>;
}
export declare const VERDICT_WORD: Record<Verdict, string>;
/** The epilogue reply -> epilogue + verdict + a line per eliminated player (by name, all of them required), or null. */
export declare function parseEpilogue(raw: string, eliminatedNames: string[]): Epilogue | null;
export interface SurvivorFacts {
    name: string;
    cards: Record<Cat, string>;
}
export declare function ruleVerdict(survivors: SurvivorFacts[]): {
    verdict: Verdict;
    reasons: string[];
    score: number;
};
//# sourceMappingURL=bnkCore.d.ts.map