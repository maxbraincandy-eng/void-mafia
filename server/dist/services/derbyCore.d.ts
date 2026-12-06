/**
 * თოკო და ქაშაყუნები — ბადის დერბი: the rules of one round, and nothing else.
 *
 * Everybody in a room plays the same lake (one seed) at the same moment, each on their own phone. A throw
 * of the net is the only thing a player does: where, and when. Everything else — which fish swim where,
 * what a net closes over, what it is worth — is worked out from the seed and the throws, here, and the
 * server works it out again from the throws it is sent. So the points are never taken from a phone: they are
 * what the lake says those throws came to.
 *
 * THE SAME FILE RUNS ON THE PHONE AND ON THE SERVER (server/src/services/derbyCore.ts is a copy of this one,
 * and a test fails the moment they differ). That is why nothing in it may depend on where it runs:
 * only + − × ÷ and integer maths (no sin, cos, pow, exp — their last digit differs between engines), no
 * Date, no Math.random, no drawing and no sound. The pictures and the sounds are made by whatever watches
 * the events this hands out.
 *
 * THE LAKE
 * ────────
 * 600 wide, 800 deep (units, not pixels). The top of it is the surface (y 0), where the ducks swim; the
 * fish are below. Time is whole milliseconds since the round began. A fish's place is a function of time,
 * so any moment can be asked about at any time and answers the same.
 *
 * THE THROW
 * ─────────
 * Press the water and the net flies; FLIGHT_MS later it closes over a circle — whatever is inside the circle
 * then is caught. Misses cost nothing but the moment: after a throw the arm needs COOLDOWN_MS.
 *   • a throw that catches something good raises the combo by the number of good things caught;
 *     a throw that catches nothing, or any rubbish, breaks it.
 *   • the combo is worth up to ×5 (every 5 in a row, one more);
 *   • two or more in one net pay a bonus; the last LAST_MS of the round are the golden hour (everything ×2);
 *   • bubbles are caught like fish and give a power for a while: a bigger net, quick hands, a magnet, fireworks.
 *   • the catfish is too big for one net: the first throw wounds it, a second within WOUND_MS lands it.
 */
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not score each other's rounds. */
export declare const ENGINE = 1;
export declare const W = 600;
export declare const H = 800;
export declare const ROUND_MS = 75000;
/** The golden hour: this long before the end, everything is worth double. */
export declare const LAST_MS = 15000;
export declare const FLIGHT_MS = 250;
export declare const COOLDOWN_MS = 550;
export declare const QUICK_COOLDOWN_MS = 160;
export declare const NET_R = 68;
export declare const BIG_NET_R = 118;
export declare const MAGNET_R = 92;
export declare const FIREWORK_R = 330;
export declare const SMALL_NET_R = 40;
export declare const WOUND_MS = 2600;
export declare const BIG_THROWS = 3;
export declare const QUICK_MS = 5000;
export declare const MAGNET_MS = 8000;
export declare const STUN_MS = 3500;
export declare const MAX_THROWS = 200;
export declare const FISH_KINDS: readonly ["sprat", "red", "trout", "carp", "golden", "catfish"];
export declare const JUNK_KINDS: readonly ["boot", "can", "duck", "puffer"];
export declare const BUBBLE_KINDS: readonly ["big", "quick", "magnet", "firework"];
export type FishKind = typeof FISH_KINDS[number];
export type JunkKind = typeof JUNK_KINDS[number];
export type BubbleKind = typeof BUBBLE_KINDS[number];
export type Kind = FishKind | JunkKind;
export interface KindDef {
    r: number;
    pts: number;
    good: boolean;
}
export declare const KINDS: Record<Kind, KindDef>;
/** One thing that swims: where it begins, how it moves, when it is there. All integers, so it is exact. */
export interface Swimmer {
    id: number;
    kind: Kind;
    /** The moment it appears, and the moment it has left (ms). */
    t0: number;
    t1: number;
    /** Where it is at t0, and how it moves: straight at vx units a second, with a wobble across (see posOf). */
    x0: number;
    y0: number;
    vx: number;
    amp: number;
    period: number;
    phase: number;
    /** A golden fish does not swim straight: its way is a list of points [ms since t0, x, y], and it goes along them. */
    path?: Array<[number, number, number]>;
}
export interface Bubble {
    id: number;
    kind: BubbleKind;
    t0: number;
    x: number;
    y0: number;
    vy: number;
    t1: number;
}
export interface Schedule {
    swimmers: Swimmer[];
    bubbles: Bubble[];
}
export declare function rng(seed: number): () => number;
export declare function buildSchedule(seed: number): Schedule;
export declare function posOf(s: Swimmer, t: number): {
    x: number;
    y: number;
} | null;
export declare function bubbleAt(b: Bubble, t: number): {
    x: number;
    y: number;
} | null;
export declare const multOf: (combo: number) => number;
export declare const goldenHour: (t: number) => boolean;
/** The bonus for catching several good things in one net: for the 2nd, the 3rd… */
export declare const MULTI_BONUS = 15;
export type DerbyEvent = {
    type: 'throw';
    t: number;
    x: number;
    y: number;
    r: number;
    closeAt: number;
} | {
    type: 'miss';
    t: number;
    x: number;
    y: number;
    closeAt: number;
} | {
    type: 'catch';
    t: number;
    closeAt: number;
    id: number;
    kind: Kind;
    x: number;
    y: number;
    pts: number;
    mult: number;
    golden: boolean;
} | {
    type: 'wound';
    t: number;
    closeAt: number;
    id: number;
    x: number;
    y: number;
} | {
    type: 'junk';
    t: number;
    closeAt: number;
    id: number;
    kind: JunkKind;
    x: number;
    y: number;
    pts: number;
} | {
    type: 'stun';
    t: number;
    closeAt: number;
    until: number;
} | {
    type: 'bubble';
    t: number;
    closeAt: number;
    id: number;
    kind: BubbleKind;
    x: number;
    y: number;
} | {
    type: 'multi';
    t: number;
    closeAt: number;
    n: number;
    bonus: number;
} | {
    type: 'combo';
    t: number;
    closeAt: number;
    combo: number;
    mult: number;
    broke: boolean;
} | {
    type: 'firework';
    t: number;
    closeAt: number;
    x: number;
    y: number;
    r: number;
};
/** The throws as they are reported: when (ms into the round) and where (units). */
export interface Cast {
    t: number;
    x: number;
    y: number;
}
export interface Throw {
    t: number;
    closeAt: number;
    x: number;
    y: number;
    r: number;
    events: DerbyEvent[];
    gained: number;
    score: number;
    combo: number;
}
export interface Tally {
    score: number;
    throws: number;
    hits: number;
    bestCombo: number;
    caught: Partial<Record<FishKind, number>>;
    junk: Partial<Record<JunkKind, number>>;
    bubbles: Partial<Record<BubbleKind, number>>;
    /** Throws that were refused (too soon, too many, outside the round, outside the lake). */
    refused: number;
}
export declare class Run {
    readonly seed: number;
    readonly schedule: Schedule;
    score: number;
    combo: number;
    bestCombo: number;
    throws: number;
    hits: number;
    refused: number;
    lastT: number;
    stunUntil: number;
    quickUntil: number;
    magnetUntil: number;
    bigLeft: number;
    readonly gone: Set<number>;
    readonly wounded: Map<number, number>;
    readonly caught: Partial<Record<FishKind, number>>;
    readonly junk: Partial<Record<JunkKind, number>>;
    readonly bubbles: Partial<Record<BubbleKind, number>>;
    readonly log: Throw[];
    constructor(seed: number);
    /** When the arm is ready for the next throw. */
    readyAt(): number;
    /** May a throw be made at t? (The screen greys the water while this is false.) */
    canThrow(t: number): boolean;
    /** The radius the net would close over, if thrown at t. */
    radiusAt(t: number): number;
    /** Throw the net at (x, y), at t. Returns what it came to, or null if it was not allowed. */
    throwNet(t: number, x: number, y: number): Throw | null;
    tally(): Tally;
}
/**
 * The server's way: play the lake for a seed with the throws that were reported, and say what it came to.
 * Throws that were not allowed (too soon, outside the round) simply do not happen — the same as on the phone,
 * which would not have made them.
 */
export declare function simulate(seed: number, casts: readonly Cast[]): Tally;
/** Casts that cannot be the work of a phone — for the server to refuse the whole report. */
export declare function plausible(casts: readonly Cast[]): boolean;
//# sourceMappingURL=derbyCore.d.ts.map