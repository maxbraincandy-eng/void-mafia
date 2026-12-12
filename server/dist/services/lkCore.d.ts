/**
 * ლუდო (Ludo King style) — the rules, as pure functions. No sockets, no clock, no randomness of their own: the room
 * (lkService.ts) rolls the dice and keeps the time; this file knows the board and what a roll allows.
 *
 * THE BOARD — a 15x15 grid, [row, col], a cross with arms three cells wide. The ring has 52 cells, numbered clockwise
 * from the cell after the top-left corner of the left arm. Four colours sit in the corners (the client draws the same
 * geometry — client/src/components/lk/lkGeom.ts — and a test compares the two):
 *
 *     green (1) top-left      yellow (2) top-right
 *     red   (0) bottom-left   blue   (3) bottom-right
 *
 * A piece's `pos` is relative to its own colour:   -1  in the yard
 *                                                 0..50 on the ring (0 = its coloured start cell, 50 = the cell
 *                                                       before the lane; the ring cell just behind the start is skipped)
 *                                                51..55 in its private home lane
 *                                                  56  home (done)
 * so the ring cell of a piece is (START[colour] + pos) % 52, and a piece needs 56 steps in all.
 *
 * RULES (documented decisions):
 *  - a 6 is needed to leave the yard (setting `needSix`; switched off, any roll brings a piece to its start cell);
 *  - the exact number is needed to reach home (a roll that overshoots cannot move that piece);
 *  - a 6 gives another roll; three sixes in a row forfeit the whole turn (the third 6 is not played);
 *  - landing on an opponent's lone piece on an unsafe ring cell sends it back to its yard; a capture gives another roll
 *    (setting `extraTurns`), and so does bringing a piece home;
 *  - safe cells (no capture): the four coloured start cells and the four stars, 8 cells after each start (ring 8, 21, 34, 47);
 *  - two or more pieces of one colour on one cell are a block: they cannot be captured (and do not block anybody);
 *  - nothing can be captured in a home lane; no roll that has no legal move is played, the turn simply passes;
 *  - a player who has all four pieces home takes the next place and is skipped; the game goes on until one is left.
 */
export declare const ENGINE = 1;
export type Color = 0 | 1 | 2 | 3;
export declare const COLORS: readonly ["red", "green", "yellow", "blue"];
export declare const COLOR_NAMES: readonly ["წითელი", "მწვანე", "ყვითელი", "ლურჯი"];
export declare const TRACK = 52;
export declare const WIN = 56;
export declare const START: readonly number[];
/** Seats are given out in this order, so that two players face each other across the board. */
export declare const SEAT_ORDER: readonly Color[];
export declare const STARS: readonly number[];
export declare const SAFE: ReadonlySet<number>;
type Cell = readonly [number, number];
export declare const RING: readonly Cell[];
/** The private lane of each colour, from the ring towards the middle. */
export declare const HOME_LANE: readonly (readonly Cell[])[];
export interface Settings {
    turnTime: 15 | 25 | 40;
    needSix: boolean;
    extraTurns: boolean;
    botLevel: 'easy' | 'normal';
}
export declare const DEFAULT_SETTINGS: Settings;
export declare function cleanSettings(input: unknown, base?: Settings): Settings;
export interface Tally {
    captures: number;
    home: number;
    lost: number;
    sixes: number;
    moves: number;
}
export declare const emptyTally: () => Tally;
export interface Game {
    /** Who plays, in turn order (clockwise). */
    colors: Color[];
    /** pos[colour] = four piece positions (empty for a colour that does not play). */
    pos: number[][];
    turn: Color;
    /** The latest roll (kept on show after the move). */
    dice: number | null;
    /** Sixes in a row in this turn. */
    sixes: number;
    /** Who finished, first to last (the last one left is added when the game ends). */
    ranks: Color[];
    tally: Tally[];
}
export declare function newGame(colors: Color[], first?: Color): Game;
export declare const ringOf: (c: Color, pos: number) => number;
export declare const onRing: (pos: number) => boolean;
export declare const isHomePiece: (pos: number) => boolean;
export declare const finished: (g: Game, c: Color) => boolean;
export declare const progress: (g: Game, c: Color) => number;
export declare const unfinished: (g: Game) => Color[];
export declare const isOver: (g: Game) => boolean;
/** Where piece `i` of colour `c` would stand after `roll`, or null when it cannot move. */
export declare function target(g: Game, c: Color, i: number, roll: number, s: Settings): number | null;
export declare function legalMoves(g: Game, c: Color, roll: number, s: Settings): number[];
export interface Capture {
    color: Color;
    piece: number;
    from: number;
}
/** Opponent pieces that landing on ring cell `cell` would capture: lone pieces on an unsafe cell (a block is safe). */
export declare function capturesAt(g: Game, mover: Color, cell: number): Capture[];
export interface RollResult {
    value: number;
    legal: number[];
    forfeit: boolean;
}
/** A roll for the player whose turn it is. Three sixes in a row forfeit the turn; the caller passes it on after showing the dice. */
export declare function rollDice(g: Game, value: number, s: Settings): RollResult;
export declare function nextColor(g: Game, from: Color): Color;
/** The turn goes to the next player still in the game. */
export declare function passTurn(g: Game): void;
export interface MoveResult {
    color: Color;
    piece: number;
    from: number;
    to: number;
    captured: Capture[];
    home: boolean;
    extra: boolean;
    /** The place taken when this move brought the last piece home. */
    place: number | null;
    over: boolean;
}
/** Plays the latest roll with piece `i` of the player whose turn it is. Throws on an illegal move. */
export declare function applyMove(g: Game, i: number, s: Settings): MoveResult;
/** When nobody is left who could still be playing, the rest are placed by how far they got. */
export declare function finishByProgress(g: Game): void;
/** Is ring cell `cell` within reach (1..6 behind) of a piece of some other colour? */
export declare function threatened(g: Game, c: Color, cell: number): boolean;
/** Which of the legal pieces a bot moves. `easy` is often careless; `normal` weighs captures, safety and getting home. */
export declare function chooseMove(g: Game, c: Color, roll: number, legal: number[], s: Settings, level: 'easy' | 'normal', rng: () => number): number;
export {};
//# sourceMappingURL=lkCore.d.ts.map