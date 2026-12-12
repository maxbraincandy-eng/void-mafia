/**
 * ლუდო — the rules: the board, the moves, captures, extra turns, the places, and the bot over whole random games.
 *
 *   npx tsx --test src/services/lkCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  RING, HOME_LANE, START, SAFE, STARS, WIN, TRACK, DEFAULT_SETTINGS, cleanSettings, newGame, target, legalMoves, rollDice, applyMove, passTurn,
  capturesAt, ringOf, chooseMove, isOver, finishByProgress, unfinished, type Game, type Color, type Settings,
} from './lkCore.js';

const S: Settings = { ...DEFAULT_SETTINGS };
const key = (c: readonly [number, number]) => `${c[0]},${c[1]}`;
const dist = (a: readonly [number, number], b: readonly [number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
/** The ring turns each inner corner of the cross with a diagonal step, as every Ludo board does. */
const king = (a: readonly [number, number], b: readonly [number, number]) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

test('the board: 52 distinct cells, each next to the one after it (four diagonal corner steps), nobody on the middle square; lanes lead to the middle', () => {
  assert.equal(RING.length, TRACK);
  assert.equal(new Set(RING.map(key)).size, 52);
  for (let i = 0; i < 52; i++) assert.equal(king(RING[i]!, RING[(i + 1) % 52]!), 1, `ring ${i} -> ${i + 1}`);
  for (const [r, c] of RING) {
    const inCross = (r >= 6 && r <= 8) || (c >= 6 && c <= 8);
    assert.ok(inCross && !(r >= 6 && r <= 8 && c >= 6 && c <= 8), `cell ${r},${c} is on the cross, not in the middle`);
  }
  const all = new Set(RING.map(key));
  for (let c = 0; c < 4; c++) {
    const lane = HOME_LANE[c]!;
    assert.equal(lane.length, 5);
    for (const cell of lane) assert.ok(!all.has(key(cell)), 'a lane is not on the ring');
    for (let i = 0; i < 4; i++) assert.equal(dist(lane[i]!, lane[i + 1]!), 1);
    // the lane starts next to the ring cell a piece leaves from (pos 50), and ends next to the middle square
    assert.equal(dist(lane[0]!, RING[ringOf(c as Color, 50)]!), 1, `colour ${c}: the lane begins beside ring pos 50`);
    assert.equal(dist(lane[4]!, [7, 7]), 2);
  }
  assert.deepEqual([...SAFE].sort((a, b) => a - b), [0, 8, 13, 21, 26, 34, 39, 47]);
  assert.deepEqual(STARS, [8, 21, 34, 47]);
  // the starts are on the arm next to each colour's yard
  assert.deepEqual(RING[START[1]!], [6, 1]); assert.deepEqual(RING[START[2]!], [1, 8]); assert.deepEqual(RING[START[3]!], [8, 13]); assert.deepEqual(RING[START[0]!], [13, 6]);
});

test('settings are cleaned', () => {
  assert.deepEqual(cleanSettings({ turnTime: 40, needSix: false, extraTurns: false, botLevel: 'easy' }), { turnTime: 40, needSix: false, extraTurns: false, botLevel: 'easy' });
  assert.deepEqual(cleanSettings({ turnTime: 99, botLevel: 'x', needSix: 'y' }), DEFAULT_SETTINGS);
  assert.throws(() => newGame([0], 0));
});

test('a 6 takes a piece out of the yard; without the rule any roll does; nothing moves a finished piece', () => {
  const g = newGame([0, 2], 0);
  for (const r of [1, 2, 3, 4, 5]) assert.deepEqual(legalMoves(g, 0, r, S), []);
  assert.deepEqual(legalMoves(g, 0, 6, S), [0, 1, 2, 3]);
  assert.deepEqual(legalMoves(g, 0, 2, { ...S, needSix: false }), [0, 1, 2, 3]);
  g.pos[0] = [WIN, -1, 10, WIN];
  assert.deepEqual(legalMoves(g, 0, 3, S), [2]);
  assert.equal(target(g, 0, 0, 1, S), null);
});

test('exact finish: the roll must not pass home', () => {
  const g = newGame([0, 2], 0);
  g.pos[0] = [54, -1, -1, -1];
  assert.deepEqual(legalMoves(g, 0, 3, S), []);
  assert.deepEqual(legalMoves(g, 0, 2, S), [0]);
  assert.deepEqual(legalMoves(g, 0, 1, S), [0]);
  g.pos[0] = [50, -1, -1, -1];
  assert.equal(target(g, 0, 0, 6, S), WIN);
  assert.equal(target(g, 0, 0, 5, S), 55);
});

test('the ring wraps around for each colour', () => {
  assert.equal(ringOf(0, 0), 39);
  assert.equal(ringOf(0, 20), 7);
  assert.equal(ringOf(3, 30), 4);
  assert.equal(ringOf(1, 50), 50);
});

function setup(a: number[], b: number[], dice: number, extra: Partial<Settings> = {}): { g: Game; s: Settings } {
  const g = newGame([1, 3], 1); // green (start 0) and blue (start 26)
  g.pos[1] = a; g.pos[3] = b; g.dice = dice;
  return { g, s: { ...S, ...extra } };
}

test('a lone piece on an unsafe cell is captured and goes back to its yard; the mover gets another roll', () => {
  // green pos 8 -> ring 8 is a star (safe): use pos 9 -> ring 9; blue pos 5 stands on ring 31 ... put blue where green lands
  const { g, s } = setup([4, -1, -1, -1], [-1, -1, -1, -1], 5);
  g.pos[3]![0] = ((9 - 26) + 52) % 52; // blue's rel pos so that its ring cell is 9
  assert.equal(ringOf(3, g.pos[3]![0]!), 9);
  const r = applyMove(g, 0, s);
  assert.equal(r.captured.length, 1);
  assert.equal(g.pos[3]![0], -1);
  assert.equal(r.extra, true);
  assert.equal(g.turn, 1, 'the same player rolls again');
  assert.equal(g.tally[1]!.captures, 1); assert.equal(g.tally[3]!.lost, 1);
});

test('no capture on a safe cell (a star, a start), none in a home lane, none of a block', () => {
  for (const cell of [8, 0, 13, 26, 39, 47]) {
    const { g } = setup([-1, -1, -1, -1], [-1, -1, -1, -1], 1);
    g.pos[3]![0] = ((cell - 26) + 52) % 52;
    assert.deepEqual(capturesAt(g, 1, cell), [], `ring ${cell} is safe`);
  }
  // a block of two blue pieces on ring 20
  const { g, s } = setup([14, -1, -1, -1], [-1, -1, -1, -1], 6);
  g.pos[3]![0] = ((20 - 26) + 52) % 52; g.pos[3]![1] = g.pos[3]![0]!;
  const r = applyMove(g, 0, s);
  assert.equal(r.captured.length, 0);
  assert.equal(g.pos[3]![0], g.pos[3]![1]);
  // a home-lane cell is never shared with a capture
  const h = setup([50, -1, -1, -1], [51, -1, -1, -1], 1);
  assert.equal(applyMove(h.g, 0, h.s).captured.length, 0);
});

test('extra turns: a 6, a capture, a piece home; the settings switch the last two off; the turn passes otherwise', () => {
  let { g, s } = setup([10, -1, -1, -1], [-1, -1, -1, -1], 6);
  assert.equal(applyMove(g, 0, s).extra, true);
  ({ g, s } = setup([10, -1, -1, -1], [-1, -1, -1, -1], 3));
  const r = applyMove(g, 0, s);
  assert.equal(r.extra, false); assert.equal(g.turn, 3);
  ({ g, s } = setup([53, -1, -1, -1], [-1, -1, -1, -1], 3));
  const h = applyMove(g, 0, s);
  assert.equal(h.home, true); assert.equal(h.extra, true); assert.equal(g.turn, 1);
  ({ g, s } = setup([53, -1, -1, -1], [-1, -1, -1, -1], 3, { extraTurns: false }));
  assert.equal(applyMove(g, 0, s).extra, false);
  ({ g, s } = setup([4, -1, -1, -1], [-1, -1, -1, -1], 5, { extraTurns: false }));
  g.pos[3]![0] = ((9 - 26) + 52) % 52;
  const c = applyMove(g, 0, s);
  assert.equal(c.captured.length, 1); assert.equal(c.extra, false);
  ({ g, s } = setup([10, -1, -1, -1], [-1, -1, -1, -1], 6, { extraTurns: false }));
  assert.equal(applyMove(g, 0, s).extra, true, 'a six always gives another roll');
});

test('three sixes in a row forfeit the turn; a different number starts the count again', () => {
  const { g, s } = setup([10, 20, -1, -1], [-1, -1, -1, -1], 1);
  assert.equal(rollDice(g, 6, s).forfeit, false); assert.equal(rollDice(g, 6, s).forfeit, false);
  const third = rollDice(g, 6, s);
  assert.equal(third.forfeit, true); assert.deepEqual(third.legal, []);
  passTurn(g);
  assert.equal(g.turn, 3); assert.equal(g.sixes, 0);
  rollDice(g, 6, s); rollDice(g, 4, s); rollDice(g, 6, s);
  assert.equal(rollDice(g, 6, s).forfeit, false, 'only two in a row after the 4');
});

test('places: a finished player is skipped; the game ends when one is left; the last one is placed too', () => {
  const g = newGame([0, 1, 2], 0);
  g.pos[0] = [WIN, WIN, WIN, 55]; g.dice = 1;
  const r = applyMove(g, 3, S);
  assert.equal(r.place, 1); assert.equal(r.extra, false);
  assert.equal(g.turn, 1, 'red is done: the turn passes on');
  assert.equal(isOver(g), false);
  g.pos[1] = [WIN, WIN, WIN, 55]; g.dice = 1; g.turn = 1;
  const r2 = applyMove(g, 3, S);
  assert.equal(r2.place, 2); assert.equal(r2.over, true);
  assert.deepEqual(g.ranks, [0, 1, 2]);
  // two players: the first home ends it
  const h = newGame([0, 2], 2);
  h.pos[2] = [WIN, WIN, WIN, 52]; h.dice = 4;
  const r3 = applyMove(h, 3, S);
  assert.equal(r3.over, true); assert.deepEqual(h.ranks, [2, 0]);
  // placed by how far they got when nobody is left to play
  const p = newGame([0, 1, 2, 3], 0);
  p.pos[0] = [5, 5, -1, -1]; p.pos[1] = [30, -1, -1, -1]; p.pos[2] = [-1, -1, -1, -1]; p.pos[3] = [20, 20, 20, -1]; p.ranks = [];
  finishByProgress(p);
  assert.deepEqual(p.ranks, [3, 1, 0, 2]);
  assert.deepEqual(unfinished(p), []);
});

test('illegal moves are refused', () => {
  const { g, s } = setup([-1, -1, -1, -1], [-1, -1, -1, -1], 3);
  assert.throws(() => applyMove(g, 0, s));
  g.dice = null;
  assert.throws(() => applyMove(g, 0, s));
});

function lcg(seed: number): () => number { let s = seed; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; }

/** A whole game between bots; every move is checked, and the game must end. */
function playOut(seed: number, n: number, s: Settings, level: 'easy' | 'normal'): { turns: number; ranks: Color[] } {
  const rng = lcg(seed);
  const colors = ([[0, 2], [0, 1, 2], [0, 1, 2, 3]][n - 2]) as Color[];
  const g = newGame(colors, colors[Math.floor(rng() * colors.length)]!);
  let turns = 0;
  while (!isOver(g)) {
    if (++turns > 40_000) throw new Error(`no end (seed ${seed})`);
    const roll = rollDice(g, 1 + Math.floor(rng() * 6), s);
    const legal = legalMoves(g, g.turn, g.dice!, s);
    if (roll.forfeit) { assert.deepEqual(roll.legal, []); passTurn(g); continue; }
    assert.deepEqual(roll.legal, legal);
    if (!legal.length) { passTurn(g); continue; }
    const piece = chooseMove(g, g.turn, g.dice!, legal, s, level, rng);
    assert.ok(legal.includes(piece), 'the bot chose a legal piece');
    const before = JSON.stringify(g.pos);
    const mover = g.turn;
    applyMove(g, piece, s);
    assert.notEqual(JSON.stringify(g.pos), before, 'a move moves');
    for (const c of g.colors) for (const p of g.pos[c]!) assert.ok(p >= -1 && p <= WIN);
    assert.ok(g.pos[mover]!.every(p => p >= -1));
  }
  assert.equal(g.ranks.length, g.colors.length);
  assert.equal(new Set(g.ranks).size, g.colors.length);
  return { turns, ranks: g.ranks };
}

test('bots: 300 whole random games always end and never make an illegal move', () => {
  let games = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const n = 2 + (seed % 3);
    const s: Settings = { ...S, needSix: seed % 7 !== 0, extraTurns: seed % 5 !== 0 };
    playOut(seed, n, s, seed % 2 ? 'normal' : 'easy');
    games++;
  }
  assert.equal(games, 300);
});

test('the normal bot beats the easy bot more often than not', () => {
  let normal = 0, total = 120;
  for (let seed = 1; seed <= total; seed++) {
    const rng = lcg(seed * 7919);
    const g = newGame([0, 2], seed % 2 ? 0 : 2);
    const level = (c: Color): 'easy' | 'normal' => (c === 0 ? 'normal' : 'easy');
    let guard = 0;
    while (!isOver(g) && guard++ < 40_000) {
      const r = rollDice(g, 1 + Math.floor(rng() * 6), S);
      if (r.forfeit || !r.legal.length) { passTurn(g); continue; }
      applyMove(g, chooseMove(g, g.turn, g.dice!, r.legal, S, level(g.turn), rng), S);
    }
    if (g.ranks[0] === 0) normal++;
  }
  assert.ok(normal > total * 0.52, `normal won ${normal}/${total}`);
});
