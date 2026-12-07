/**
 * ბალისტიქსი — the rules and the physics of one match, and nothing else.
 *
 * A square arena with a goal in the middle of each side. Up to four sit at it — Sensei on a khinkali, Yavela on the
 * blue star, Mazana in her pan, Toko on a herring — each guarding a side with a bumper that slides along their goal
 * line. Balls come out of the middle; whoever touched a ball last owns it, and a ball that goes into somebody else's
 * goal scores for its owner (into one's own goal, it costs a point). The balls get quicker with every hit. A bumper can
 * hit harder for a moment (the power shot) and each rider has one special trick on a cooldown.
 * The first side to the target score takes the match; with no target (practice) it goes on for ever.
 *
 * THE SAME FILE RUNS ON THE SERVER AND ON THE PHONE (server/src/services/bxCore.ts is a copy of this one, and a test
 * fails the moment they differ). The server plays the match — every ball, every hit — and sends where everything is;
 * the phone moves its own bumper ahead of what it has been told, and is put right by every picture. The same file also
 * plays the offline modes (against the computer, two on one phone, the tournament, practice) on the phone alone.
 * Nothing here draws, listens or reads a clock.
 *
 * Units are the arena's: it is 800 across, the centre is (0,0), x to the right and y down.
 */
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export declare const ENGINE = 1;
/** From the middle to each side. */
export declare const HALF = 400;
/** The goal's mouth reaches this far either side of the middle of its side. */
export declare const GOAL_HALF = 150;
export declare const BALL_R = 15;
export declare const TICK_HZ = 30;
export declare const DT: number;
export declare const SUBSTEPS = 4;
export declare const COUNT_SECS = 3.2;
export declare const OVER_SECS = 3.6;
/** Where the bumper sits: this far in from the goal line, so that a ball can get past it into the goal. */
export declare const PAD_DEPTH = 40;
export declare const PAD_THICK = 16;
export declare const PAD_LEN = 96;
export declare const PAD_WIDE = 232;
export declare const PAD_SPEED = 560;
export declare const PAD_RANGE: number;
export declare const BALL_V0 = 400;
export declare const BALL_VMAX = 920;
export declare const SHOT_VMAX = 1100;
export declare const HIT_GAIN = 1.06;
export declare const SHOT_GAIN = 1.5;
export declare const SWING_SECS = 0.22;
export declare const SHOT_CD = 0.9;
/** What the bumper's own speed adds to the ball's sideways speed. */
export declare const PAD_CARRY = 0.3;
/** How far across the bumper's face the aim reaches (hit with the edge to send it wide). */
export declare const AIM = 0.5;
export declare const AIM_SHOT = 1;
export declare const CORNER = 90;
export declare const POST_R = 7;
export declare const BALL_E = 0.96;
/** A ball waits this long in the middle before it goes. */
export declare const SERVE_WAIT = 0.9;
export declare const RESPAWN_SECS = 1.4;
/** A match with a target is stopped at this time: the leader wins, or the next goal decides. */
export declare const CAP_SECS = 600;
export declare const COMBO_WINDOW = 6;
export type CharId = 'sensei' | 'yavela' | 'mazana' | 'toko';
export declare const CHARS: readonly CharId[];
export declare const CHAR_NAMES: Record<CharId, string>;
/** The special tricks: what each rider does, how long it lasts and how long before it is back. */
export interface Trick {
    name: string;
    sub: string;
    dur: number;
    cd: number;
}
export declare const TRICKS: Record<CharId, Trick>;
export declare const MAGNET_R = 300;
export declare const MAGNET_PULL = 760;
export declare const SLAM_R = 250;
export declare const FOG_R = 215;
export declare const FOG_DEPTH = 130;
export declare const FOG_SLOW = 0.45;
export type ArenaId = 'classic' | 'bumpers' | 'pillar';
export declare const ARENAS: readonly ArenaId[];
export declare const ARENA_NAMES: Record<ArenaId, string>;
export declare const ARENA_SUB: Record<ArenaId, string>;
export interface Pin {
    x: number;
    y: number;
    r: number;
    kick: number;
}
export declare const PINS: Record<ArenaId, readonly Pin[]>;
/** The targets a host may pick, and the one a room starts with. */
export declare const TARGETS: readonly number[];
export declare const DEFAULT_TARGET = 7;
/** Each seat guards one side. `n` points into the arena, `t` runs to the guard's right as they look in; `o` is the middle of the goal line. */
export interface Side {
    n: [number, number];
    t: [number, number];
    o: [number, number];
}
export declare const SIDES: readonly Side[];
/** A world point as a guard of `side` sees it: `a` along the goal line to their right, `b` in from it. */
export declare function toLocal(side: number, x: number, y: number): {
    a: number;
    b: number;
};
export declare function toWorld(side: number, a: number, b: number): {
    x: number;
    y: number;
};
export type Phase = 'count' | 'play' | 'over';
export interface Seat {
    char: CharId;
    team: number;
}
/** What a thumb is doing: the stick along the goal line (−1…1, to the right as the guard looks in), and how many times it pressed the trick and the shot. */
export interface Input {
    x: number;
    y: number;
    dash: number;
    fire: number;
}
export declare const noInput: () => Input;
export interface Paddle {
    side: number;
    /** Where along the goal line, and how fast. */
    u: number;
    vu: number;
    len: number;
    shotCd: number;
    swing: number;
    abilCd: number;
    abilT: number;
    gone: boolean;
}
export interface Ball {
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    owner: number;
    hot: number;
    wait: number;
}
export type BxEvent = {
    k: 'count';
    n: number;
} | {
    k: 'go';
} | {
    k: 'serve';
    x: number;
    y: number;
} | {
    k: 'hit';
    i: number;
    v: number;
    x: number;
    y: number;
    power: boolean;
} | {
    k: 'wall';
    v: number;
    x: number;
    y: number;
} | {
    k: 'pin';
    x: number;
    y: number;
    v: number;
} | {
    k: 'clash';
    v: number;
    x: number;
    y: number;
} | {
    k: 'goal';
    i: number;
    g: number;
    team: number;
    pts: number;
    combo: number;
    x: number;
    y: number;
} | {
    k: 'own';
    i: number;
    g: number;
    team: number;
    x: number;
    y: number;
} | {
    k: 'lost';
    g: number;
    x: number;
    y: number;
} | {
    k: 'trick';
    i: number;
    char: CharId;
} | {
    k: 'shot';
    i: number;
} | {
    k: 'sudden';
} | {
    k: 'win';
    team: number;
};
export interface World {
    t: number;
    rng: number;
    phase: Phase;
    phaseT: number;
    seats: Seat[];
    arena: ArenaId;
    /** Points that win; 0 is no target at all (practice). */
    target: number;
    /** By team (a team is a side of the table: in a solo match each seat is its own). */
    scores: number[];
    combo: number[];
    comboAt: number[];
    paddles: Paddle[];
    balls: Ball[];
    /** Seconds until each ball still to come arrives. */
    queue: number[];
    nextId: number;
    winner: number;
    sudden: boolean;
    countN: number;
    ev: BxEvent[];
}
/** mulberry32, kept in the world: the balls go out the same way for the same seed. */
export declare function random(w: {
    rng: number;
}): number;
export declare const teamOf: (w: Pick<World, "seats">, seat: number) => number;
/** How many balls are wanted at this moment of the match: two to begin with, more as it goes on. */
export declare function ballsWanted(t: number, practice?: boolean): number;
export declare function newPaddle(side: number): Paddle;
/** A new match: everybody in their place, nothing scored, the count-down running. `target` 0 is endless. */
export declare function newWorld(seats: readonly Seat[], seed: number, opts?: {
    arena?: ArenaId;
    target?: number;
}): World;
/** A player who walked out: their side is a wall from now on. */
export declare function forfeit(w: World, seat: number): void;
/** The bumper's own movement, which the phone also plays ahead of the server's word. */
export declare function movePaddle(p: Paddle, stick: number, dt: number): void;
export declare function roundOver(w: World): boolean;
/** One tick (1/30 s): the thumbs come in (a press is acted on at once), then the world moves in four small steps. */
export declare function step(w: World, inputs: readonly Input[]): void;
/** What happened since the last call. */
export declare function drain(w: World): BxEvent[];
export type BallSnap = [id: number, x: number, y: number, vx: number, vy: number, owner: number, hot: number, wait: number];
export type PaddleSnap = [u: number, vu: number, len: number, shotCd: number, swing: number, abilCd: number, abilT: number, gone: number];
export interface Snap {
    t: number;
    ph: Phase;
    pt: number;
    tg: number;
    sd: boolean;
    ar: ArenaId;
    sc: number[];
    cb: number[];
    b: BallSnap[];
    p: PaddleSnap[];
    q: number;
}
export declare function pack(w: World): Snap;
export declare function paddleFrom(s: PaddleSnap, side: number): Paddle;
/** What a computer player remembers between steps. `rng` is its own: two of them with the same seed play the same game. */
export interface BotMind {
    aim: number;
    wait: number;
    fireWait: number;
    rng: number;
}
export declare const newMind: (seed?: number) => BotMind;
/**
 * What a computer player does with its thumbs. `skill` is 0…1: how well it reads the ball, how quickly it changes its
 * mind, how well it aims, and how often it remembers to use its shot and its trick.
 */
export declare function botInput(w: World, seat: number, mind: BotMind, dt?: number, skill?: number): Input;
//# sourceMappingURL=bxCore.d.ts.map