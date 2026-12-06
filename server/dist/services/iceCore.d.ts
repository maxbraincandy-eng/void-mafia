/**
 * ყინულის ბიძგი — the rules and the physics of one round, and nothing else.
 *
 * Four of them (Sensei on a khinkali, Yavela on a blue star, Mazana on a frying pan, Toko on a herring) slide about
 * on a round slab of ice in the sea and push each other off it. The ice has an edge of blocks round it; the first time
 * anyone is slammed into a block it breaks there, and a gap is a way out. Whoever is pushed through a gap does not fall
 * at once: they hang by the edge, flailing, and can pull themselves back with a dodge — if the dodge has come back —
 * but not if somebody hits them again, and not if the time runs out. The last one on the ice (or the last team) wins
 * the round and takes a trophy; five trophies win the match.
 *
 * THE SAME FILE RUNS ON THE SERVER AND ON THE PHONE (server/src/services/iceCore.ts is a copy of this one, and a test
 * fails the moment they differ). The server plays the round — every body, every collision — and sends where everything
 * is; the phone plays its own body ahead of what it has been told (so that a touch is answered at once) and is put right
 * by every message. Nothing here draws, listens or reads a clock.
 *
 * Units are the arena's: the ice is 300 from its middle to its blocks. A second is a second.
 */
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export declare const ENGINE = 1;
/** From the middle of the ice to the inside of the blocks. */
export declare const R_PLAY = 300;
/** The blocks round the edge. */
export declare const SEGMENTS = 20;
export declare const TICK_HZ = 30;
export declare const DT: number;
export declare const SUBSTEPS = 2;
/** A round lasts this long; then the ice starts to melt in from the edge, so that somebody has to win. */
export declare const ROUND_SECS = 240;
export declare const COUNT_SECS = 3.5;
export declare const OVER_SECS = 3.4;
/** Trophies that win the match. */
export declare const WINS_TO_WIN = 5;
export declare const BODY_R = 24;
export declare const ACC = 600;
/** How quickly the ice lets a body slow down by itself: a body left alone loses about 85% of its speed in a second. */
export declare const FRIC = 2;
/** Nothing goes faster than this. */
export declare const V_HARD = 860;
/** A dodge costs this much of the bar (which holds 1), and the bar fills at STAMINA_REGEN a second. */
export declare const DASH_COST = 0.5;
export declare const STAMINA_REGEN = 0.26;
/** What a dodge adds to the speed, in the direction being steered. */
export declare const DASH_KICK = 340;
/** For this long after a dodge a body hits harder: it is ramming. */
export declare const CHARGE_SECS = 0.4;
export declare const CHARGE_BONUS = 1.4;
export declare const E_BODY = 0.88;
export declare const E_WALL = 0.6;
/** A block breaks when a body hits it at least this fast. */
export declare const BREAK_V = 70;
export declare const HANG_SECS = 1.5;
/** Somebody who has just been pushed over the edge cannot be knocked down for this long: they get a moment to grab the ice. */
export declare const HANG_GUARD = 0.35;
export declare const FALL_SECS = 1;
/** What pulls a body back from the edge when it saves itself, and how long it is then safe from being hung again. */
/** Pulling itself back needs this much of the bar (a dodge needs half): somebody who has just dodged twice has nothing left to save themselves with. */
export declare const RECOVER_COST = 0.6;
export declare const RECOVER_KICK = 380;
export declare const RECOVER_INV = 1;
/** How far past the edge of the ice a body's middle must go for it to go over. */
export declare const EDGE_OUT = 4;
export declare const BOMB_FUSE = 5;
/** Passed on, a bomb has at least this long left — enough to pass it again. */
export declare const BOMB_PASS_MIN = 1.6;
export declare const BOMB_BLAST_R = 150;
export declare const BOMB_BLAST_KICK = 520;
export declare const ROCKET_SPEED = 620;
export declare const ROCKET_KICK = 640;
export declare const ROCKET_LIFE = 1.5;
export declare const ROCKET_STUN = 0.5;
export declare const CRATE_R = 20;
export declare const MAX_CRATES = 3;
export declare const CRATE_DROP_SECS = 1.2;
export declare const GROW_SIZE = 1.55;
export declare const SHRINK_SIZE = 0.62;
export declare const GROW_SECS = 10;
export declare const SHRINK_SECS = 8;
export declare const TURBO_SECS = 6;
export declare const SHIELD_SECS = 7;
export declare const ENERGY_SECS = 8;
export declare const SHRINK_EDGE_SPEED = 11;
export declare const MIN_RADIUS = 20;
export type CharId = 'sensei' | 'yavela' | 'mazana' | 'toko';
export declare const CHARS: readonly CharId[];
export declare const CHAR_NAMES: Record<CharId, string>;
export type CrateKind = 'grow' | 'shrink' | 'bomb' | 'rocket' | 'turbo' | 'shield' | 'energy' | 'repair';
export declare const CRATE_KINDS: readonly CrateKind[];
export type BodyState = 'alive' | 'hang' | 'fall' | 'dead';
export type Phase = 'count' | 'play' | 'over';
export interface Seat {
    char: CharId;
    team: number;
}
/** What a player is doing with their thumbs: where they steer (−1…1 each way), and how many times they pressed dodge and fire since the last step. */
export interface Input {
    x: number;
    y: number;
    dash: number;
    fire: number;
}
export declare const noInput: () => Input;
export interface Body {
    id: number;
    char: CharId;
    team: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** How big: 1, or more while grown, less while shrunk (it eases there). */
    size: number;
    state: BodyState;
    stateT: number;
    /** Where on the edge (an angle) a hanging body hangs. */
    hangAngle: number;
    /** The dodge bar, 0 to 1. */
    stamina: number;
    /** Seconds left of ramming, of not being able to steer, of being safe from going over the edge, of not taking a bomb back. */
    charging: number;
    stun: number;
    inv: number;
    passT: number;
    grow: number;
    shrink: number;
    turbo: number;
    shield: number;
    energy: number;
    /** Seconds left on the bomb it holds (0 = none), and how many rockets. */
    bomb: number;
    rockets: number;
    /** Which way it faces, in radians. */
    facing: number;
}
export interface Crate {
    id: number;
    kind: CrateKind;
    x: number;
    y: number; /** Seconds until it lands: it cannot be picked up before. */
    drop: number;
}
export interface Rocket {
    id: number;
    owner: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
}
export type IceEvent = {
    k: 'go';
} | {
    k: 'dash';
    i: number;
} | {
    k: 'bump';
    i: number;
    j: number;
    v: number;
    x: number;
    y: number;
} | {
    k: 'break';
    s: number;
    x: number;
    y: number;
} | {
    k: 'hang';
    i: number;
} | {
    k: 'save';
    i: number;
} | {
    k: 'fall';
    i: number;
    why: 'edge' | 'hit' | 'bomb' | 'melt' | 'rocket';
} | {
    k: 'drop';
    id: number;
    kind: CrateKind;
    x: number;
    y: number;
} | {
    k: 'pick';
    i: number;
    kind: CrateKind;
    x: number;
    y: number;
} | {
    k: 'pass';
    from: number;
    to: number;
} | {
    k: 'boom';
    i: number;
    x: number;
    y: number;
} | {
    k: 'fire';
    i: number;
    x: number;
    y: number;
} | {
    k: 'rocket_hit';
    i: number;
    j: number;
    x: number;
    y: number;
} | {
    k: 'repair';
    s: number;
} | {
    k: 'sudden';
} | {
    k: 'win';
    team: number;
};
export interface World {
    t: number;
    /** The state of the random numbers (see `random`). */
    rng: number;
    phase: Phase;
    phaseT: number;
    /** Seconds of the round left; at zero the ice starts to melt. */
    clock: number;
    sudden: boolean;
    /** The ice: how far out it goes now (it only shrinks once the time is up). */
    radius: number;
    bodies: Body[];
    /** The blocks round the edge: true while whole. */
    seg: boolean[];
    crates: Crate[];
    rockets: Rocket[];
    nextCrate: number;
    nextId: number;
    /** What has happened since someone last took the news (see `drain`). */
    events: IceEvent[];
    /** The team that won the round once it is over; −1 if nobody did. */
    winner: number;
}
/** mulberry32, kept in the world: the crates come down the same way for the same seed. */
export declare function random(w: {
    rng: number;
}): number;
export declare const radiusOf: (b: Pick<Body, "size">) => number;
/** A shielded body is as good as heavy: it hardly moves when hit, and sends the one who hits it back. */
export declare const massOf: (b: Pick<Body, "size" | "shield">) => number;
export declare const dashCost: (b: Pick<Body, "turbo">) => number;
export declare const isHere: (b: Pick<Body, "state">) => boolean;
/** Which block of the edge a place is in (0 to SEGMENTS−1, going round from the left). */
export declare function segOf(x: number, y: number): number;
/** The middle of block `s`, as an angle. */
export declare const segAngle: (s: number) => number;
/** Where seat `i` of `n` starts: spread round the ice, facing its middle. */
export declare function spawnOf(i: number, n: number): {
    x: number;
    y: number;
    facing: number;
};
/** A new round: everybody in their place, the ice whole, the clock at full. `seed` decides what comes down and where. */
export declare function newWorld(seats: readonly Seat[], seed: number): World;
/** Take (and forget) what has happened since the last time. */
export declare function drain(w: World): IceEvent[];
/**
 * What a phone does with its own body between two messages from the server: steer it, let it slide, and keep it behind the
 * blocks that are still whole. No other body is looked at, so a hit it cannot see is only found out about when the server says.
 */
export declare function predictBody(b: Body, inp: Input, dt: number, w: Pick<World, 'seg' | 'radius' | 'sudden'>): void;
/** Somebody leaves in the middle of a round: their body is gone from the ice (and takes a bomb it holds with it). */
export declare function forfeit(w: World, i: number): void;
/** Play `dt` seconds of the round. `inputs[i]` is what body `i` was doing: its dodge and fire presses count once. */
export declare function step(w: World, inputs: readonly Input[], dt?: number): void;
/** Whether the round is finished (the winner shown for a while, and the next one can be made). */
export declare const roundOver: (w: World) => boolean;
/** One body, as sent: [id, x, y, vx, vy, state, size, stamina, facing, bomb, rockets, stun, flags, hangAngle]. */
export type BodySnap = [number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export interface Snap {
    /** Seconds since the round began. */
    t: number;
    ph: Phase;
    pt: number;
    /** Seconds left of the round. */
    cl: number;
    sd: boolean;
    rd: number;
    /** The blocks, as bits: 1 = whole. */
    sg: number;
    b: BodySnap[];
    /** Crates: [id, kind (index), x, y, seconds until it lands]. */
    c: Array<[number, number, number, number, number]>;
    /** Rockets: [id, x, y, vx, vy, owner]. */
    r: Array<[number, number, number, number, number, number]>;
}
export declare function pack(w: World): Snap;
/** A body as the snapshot says it is (what the phone knows of everybody it does not play itself). */
export declare function bodyFrom(s: BodySnap, was?: Body, seat?: Seat): Body;
export declare const segFrom: (sg: number) => boolean[];
export declare const crateKindOf: (i: number) => CrateKind;
/** What a computer player remembers between steps. `rng` is its own: two of them with the same seed play the same game. */
export interface BotMind {
    aim: number;
    wait: number;
    fireWait: number;
    rng: number;
}
export declare const newMind: (seed?: number) => BotMind;
/**
 * What a computer player does: it goes for the nearest of the other side, rams it when it is close and lined up (above all
 * when that one is near the edge), keeps itself from sliding off — thinking of where it will stop, not only where it is —
 * takes the crates that help and leaves the ones that do not, runs from a bomb and hands its own on by ramming, fires a
 * rocket when it is lined up, and pulls itself back from the edge when it can. It is not good at it: it is slow to react
 * and sometimes wrong, more so the lower its `skill` (0 to 1).
 */
export declare function botInput(w: World, i: number, mind: BotMind, dt?: number, skill?: number): Input;
//# sourceMappingURL=iceCore.d.ts.map