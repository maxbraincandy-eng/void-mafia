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

export const ENGINE = 1;
export type Color = 0 | 1 | 2 | 3;
export const COLORS = ['red', 'green', 'yellow', 'blue'] as const;
export const COLOR_NAMES = ['წითელი', 'მწვანე', 'ყვითელი', 'ლურჯი'] as const;
export const TRACK = 52;
export const WIN = 56;
export const START: readonly number[] = [39, 0, 13, 26];
/** Seats are given out in this order, so that two players face each other across the board. */
export const SEAT_ORDER: readonly Color[] = [0, 2, 1, 3];
export const STARS: readonly number[] = [8, 21, 34, 47];
export const SAFE: ReadonlySet<number> = new Set([...START, ...STARS]);

type Cell = readonly [number, number];
function buildRing(): Cell[] {
  const r: Cell[] = [];
  for (let c = 1; c <= 5; c++) r.push([6, c]);
  for (let x = 5; x >= 0; x--) r.push([x, 6]);
  r.push([0, 7]);
  for (let x = 0; x <= 5; x++) r.push([x, 8]);
  for (let c = 9; c <= 14; c++) r.push([6, c]);
  r.push([7, 14]);
  for (let c = 14; c >= 9; c--) r.push([8, c]);
  for (let x = 9; x <= 14; x++) r.push([x, 8]);
  r.push([14, 7]);
  for (let x = 14; x >= 9; x--) r.push([x, 6]);
  for (let c = 5; c >= 0; c--) r.push([8, c]);
  r.push([7, 0]);
  r.push([6, 0]);
  return r;
}
export const RING: readonly Cell[] = buildRing();
/** The private lane of each colour, from the ring towards the middle. */
export const HOME_LANE: readonly (readonly Cell[])[] = [
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];

export interface Settings { turnTime: 15 | 25 | 40; needSix: boolean; extraTurns: boolean; botLevel: 'easy' | 'normal' }
export const DEFAULT_SETTINGS: Settings = { turnTime: 25, needSix: true, extraTurns: true, botLevel: 'normal' };

export function cleanSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = { ...base };
  if (i.turnTime === 15 || i.turnTime === 25 || i.turnTime === 40) out.turnTime = i.turnTime;
  if (typeof i.needSix === 'boolean') out.needSix = i.needSix;
  if (typeof i.extraTurns === 'boolean') out.extraTurns = i.extraTurns;
  if (i.botLevel === 'easy' || i.botLevel === 'normal') out.botLevel = i.botLevel;
  return out;
}

export interface Tally { captures: number; home: number; lost: number; sixes: number; moves: number }
export const emptyTally = (): Tally => ({ captures: 0, home: 0, lost: 0, sixes: 0, moves: 0 });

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

export function newGame(colors: Color[], first?: Color): Game {
  const cs = [...new Set(colors)].sort((a, b) => a - b) as Color[];
  if (cs.length < 2) throw new Error('two players at least');
  return {
    colors: cs,
    pos: ([0, 1, 2, 3] as Color[]).map(c => (cs.includes(c) ? [-1, -1, -1, -1] : [])),
    turn: first !== undefined && cs.includes(first) ? first : cs[0]!,
    dice: null, sixes: 0, ranks: [], tally: [emptyTally(), emptyTally(), emptyTally(), emptyTally()],
  };
}

export const ringOf = (c: Color, pos: number): number => (START[c]! + pos) % TRACK;
export const onRing = (pos: number): boolean => pos >= 0 && pos <= 50;
export const isHomePiece = (pos: number): boolean => pos === WIN;
export const finished = (g: Game, c: Color): boolean => g.pos[c]!.length > 0 && g.pos[c]!.every(p => p === WIN);
export const progress = (g: Game, c: Color): number => g.pos[c]!.reduce((s, p) => s + (p + 1), 0);
export const unfinished = (g: Game): Color[] => g.colors.filter(c => !g.ranks.includes(c));
export const isOver = (g: Game): boolean => unfinished(g).length <= 1;

/** Where piece `i` of colour `c` would stand after `roll`, or null when it cannot move. */
export function target(g: Game, c: Color, i: number, roll: number, s: Settings): number | null {
  const p = g.pos[c]?.[i];
  if (p === undefined || p === WIN) return null;
  if (p === -1) return roll === 6 || !s.needSix ? 0 : null;
  const n = p + roll;
  return n > WIN ? null : n;
}

export function legalMoves(g: Game, c: Color, roll: number, s: Settings): number[] {
  const out: number[] = [];
  for (let i = 0; i < 4; i++) if (target(g, c, i, roll, s) !== null) out.push(i);
  return out;
}

export interface Capture { color: Color; piece: number; from: number }

/** Opponent pieces that landing on ring cell `cell` would capture: lone pieces on an unsafe cell (a block is safe). */
export function capturesAt(g: Game, mover: Color, cell: number): Capture[] {
  if (SAFE.has(cell)) return [];
  const out: Capture[] = [];
  for (const o of g.colors) {
    if (o === mover) continue;
    const here: Capture[] = [];
    g.pos[o]!.forEach((p, i) => { if (onRing(p) && ringOf(o, p) === cell) here.push({ color: o, piece: i, from: p }); });
    if (here.length === 1) out.push(here[0]!);
  }
  return out;
}

export interface RollResult { value: number; legal: number[]; forfeit: boolean }

/** A roll for the player whose turn it is. Three sixes in a row forfeit the turn; the caller passes it on after showing the dice. */
export function rollDice(g: Game, value: number, s: Settings): RollResult {
  g.dice = value;
  g.sixes = value === 6 ? g.sixes + 1 : 0;
  if (value === 6) g.tally[g.turn]!.sixes++;
  if (g.sixes >= 3) { g.sixes = 0; return { value, legal: [], forfeit: true }; }
  return { value, legal: legalMoves(g, g.turn, value, s), forfeit: false };
}

export function nextColor(g: Game, from: Color): Color {
  const idx = g.colors.indexOf(from);
  for (let k = 1; k <= g.colors.length; k++) {
    const c = g.colors[(idx + k) % g.colors.length]!;
    if (!g.ranks.includes(c)) return c;
  }
  return from;
}

/** The turn goes to the next player still in the game. */
export function passTurn(g: Game): void { g.turn = nextColor(g, g.turn); g.sixes = 0; }

export interface MoveResult {
  color: Color; piece: number; from: number; to: number;
  captured: Capture[]; home: boolean; extra: boolean;
  /** The place taken when this move brought the last piece home. */
  place: number | null;
  over: boolean;
}

/** Plays the latest roll with piece `i` of the player whose turn it is. Throws on an illegal move. */
export function applyMove(g: Game, i: number, s: Settings): MoveResult {
  const c = g.turn;
  if (g.dice === null) throw new Error('no roll');
  const to = target(g, c, i, g.dice, s);
  if (to === null) throw new Error('illegal move');
  const from = g.pos[c]![i]!;
  const captured = onRing(to) ? capturesAt(g, c, ringOf(c, to)) : [];
  g.pos[c]![i] = to;
  for (const k of captured) { g.pos[k.color]![k.piece] = -1; g.tally[k.color]!.lost++; }
  const t = g.tally[c]!;
  t.moves++; t.captures += captured.length;
  const home = to === WIN;
  if (home) t.home++;
  let place: number | null = null;
  if (finished(g, c)) { g.ranks.push(c); place = g.ranks.length; }
  const over = isOver(g);
  if (over) for (const u of unfinished(g)) g.ranks.push(u);
  const extra = !over && place === null && (g.dice === 6 || (s.extraTurns && (captured.length > 0 || home)));
  if (!over && !extra) passTurn(g);
  return { color: c, piece: i, from, to, captured, home, extra, place, over };
}

/** When nobody is left who could still be playing, the rest are placed by how far they got. */
export function finishByProgress(g: Game): void {
  const rest = unfinished(g).sort((a, b) => progress(g, b) - progress(g, a) || a - b);
  g.ranks.push(...rest);
}

// ── The bot ─────────────────────────────────────────────────────────────────────

/** Is ring cell `cell` within reach (1..6 behind) of a piece of some other colour? */
export function threatened(g: Game, c: Color, cell: number): boolean {
  if (SAFE.has(cell)) return false;
  for (const o of g.colors) {
    if (o === c) continue;
    for (const p of g.pos[o]!) {
      if (!onRing(p)) continue;
      const d = (cell - ringOf(o, p) + TRACK) % TRACK;
      if (d >= 1 && d <= 6 && p + d <= 50) return true;
    }
  }
  return false;
}

function score(g: Game, c: Color, i: number, roll: number, s: Settings): number {
  const from = g.pos[c]![i]!;
  const to = target(g, c, i, roll, s)!;
  let v = to * 0.35;
  if (to === WIN) v += 100;
  else if (to > 50) v += 28;
  if (from === -1) v += 52;
  const caps = onRing(to) ? capturesAt(g, c, ringOf(c, to)) : [];
  for (const k of caps) v += 70 + k.from * 0.6;
  if (onRing(to)) {
    const cell = ringOf(c, to);
    if (SAFE.has(cell)) v += 20;
    else if (threatened(g, c, cell)) v -= 32;
    const mates = g.pos[c]!.filter((p, k) => k !== i && p === to).length;
    if (mates > 0 && !SAFE.has(cell)) v += 14;
  }
  if (onRing(from)) {
    const cell = ringOf(c, from);
    if (!SAFE.has(cell) && threatened(g, c, cell)) v += 30;
    if (SAFE.has(cell)) v -= 6;
  }
  return v;
}

/** Which of the legal pieces a bot moves. `easy` is often careless; `normal` weighs captures, safety and getting home. */
export function chooseMove(g: Game, c: Color, roll: number, legal: number[], s: Settings, level: 'easy' | 'normal', rng: () => number): number {
  if (legal.length === 1) return legal[0]!;
  if (level === 'easy' && rng() < 0.4) return legal[Math.floor(rng() * legal.length)]!;
  let best = legal[0]!, bestV = -Infinity;
  for (const i of legal) {
    const v = score(g, c, i, roll, s) + (level === 'easy' ? (rng() - 0.5) * 50 : rng() * 0.5);
    if (v > bestV) { bestV = v; best = i; }
  }
  return best;
}
