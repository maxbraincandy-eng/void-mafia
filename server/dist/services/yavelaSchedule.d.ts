/**
 * ყაველას თავგადასავალი — what falls, when, and where, from one number.
 *
 * Medals and cups fall from the top; "საფრთხე" and "დანებებული შავი" fall with them. There is no
 * clock to beat: the rain goes on for as long as he has a life left, and it gets a little quicker
 * and a little thicker the longer he lasts. Everybody in a room is given the same seed, so every
 * phone draws the same rain at the same moment and the contest is about hands, not luck. The server
 * keeps the same rain for the other reason: whatever a phone says it caught, it cannot have caught
 * more than was ever going to reach it.
 *
 * Because it never ends, the rain is made as it is needed (`Rain.ensure`) and not all at once; made
 * in pieces or made in one go, it is the same rain.
 *
 * KEEP IN SYNC. This file exists twice — client/src/components/yavela/yavelaSchedule.ts and
 * server/src/services/yavelaSchedule.ts — because the two packages share no code. Both are tested
 * against the same fixture, so a change made to one and not the other fails a test, not a player.
 *
 * Nothing in here may use Math.sin, Math.pow or the like: those are allowed to differ in the last
 * bit from one engine to the next, and the rain has to come out identical on all of them. Plain
 * arithmetic is exact, so plain arithmetic it is.
 */
/** The arena is a fixed 360 × 640 world, scaled to whatever screen it is shown on. */
export declare const ARENA_W = 360;
export declare const ARENA_H = 640;
export declare const LIVES = 3;
/** After a hit nothing else can hurt for this long, so a wall of hazards costs one life, not three. */
export declare const INVULN_MS = 1200;
/** The picture of him is 60 × 88; only the middle of it can be hit. */
export declare const PLAYER_W = 60;
export declare const PLAYER_H = 88;
export declare const PLAYER_TOP: number;
export declare const HIT_HALF_W = 24;
export declare const HIT_TOP: number;
export declare const HIT_BOTTOM: number;
export type Good = 'bronze' | 'silver' | 'gold' | 'cup';
export type Bad = 'danger' | 'surrender';
export type Kind = Good | Bad;
export declare const GOODS: readonly Good[];
export declare const BADS: readonly Bad[];
export declare const isBad: (k: Kind) => k is Bad;
/** What each is worth. A cup is the one that matters. */
export declare const POINTS: Record<Good, number>;
/** The words on the two things that must not be touched — exactly as they are to be written. */
export declare const BAD_LABEL: Record<Bad, string>;
export declare const SIZE: Record<Kind, {
    w: number;
    h: number;
}>;
export interface Item {
    id: number;
    kind: Kind;
    /** Milliseconds into the run when it appears above the top edge. */
    t: number;
    /** Centre, in arena units. */
    x: number;
    /** Fall speed, arena units per second. */
    vy: number;
    w: number;
    h: number;
    /** The earliest moment it can touch him — nothing can have been caught before this. */
    arrive: number;
}
export interface Counts {
    bronze: number;
    silver: number;
    gold: number;
    cup: number;
}
export declare const emptyCounts: () => Counts;
export declare function pointsOf(c: Counts): number;
/** A small, fast generator whose every step is integer arithmetic: the same numbers on every engine. */
export declare function mulberry32(seed: number): () => number;
/**
 * How hard the rain is `t` milliseconds in: 0 at the start, then rising towards 1 and never quite
 * reaching it. At forty seconds it is half way, at two minutes three quarters, at five minutes
 * nearly all there is. One division, so it is exact.
 */
export declare const HARDEN_MS = 40000;
export declare const hardness: (t: number) => number;
/**
 * The rain for one seed, made as far ahead as it is asked for. Everything that appears at or before
 * `ensure(ms)` is in `items`, in the order it appears, and asking again for less changes nothing.
 */
export declare class Rain {
    readonly seed: number;
    readonly items: Item[];
    /** When the next thing will appear. */
    private t;
    private readonly r;
    private lastCup;
    constructor(seed: number);
    ensure(ms: number): void;
    private next;
}
/** The first `horizonMs` of the rain, all at once — for the tests and for anything that wants a plain list. */
export declare function makeSchedule(seed: number, horizonMs?: number): Item[];
/**
 * How much could have reached him by `ms` — the ceiling on any claim made at that moment.
 * Goods are counted per kind; hazards together.
 */
export declare function arrived(schedule: Rain | readonly Item[], ms: number): {
    counts: Counts;
    hazards: number;
};
/** The ranks, by hands played — played, not won: that is the whole joke. */
export declare const RANKS: ReadonlyArray<{
    min: number;
    name: string;
    color: string;
}>;
export declare function rankOf(rounds: number): {
    index: number;
    name: string;
    color: string;
    next: {
        name: string;
        at: number;
    } | null;
};
//# sourceMappingURL=yavelaSchedule.d.ts.map