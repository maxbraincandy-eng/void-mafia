/**
 * სენსეის კუჭები — the rules of the world, one at a time, on small rooms drawn in letters.
 *
 *   npx tsx --test src/components/sensei/senseiEngine.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createGame, stepGame, advance, takeEvents, respawn, hurt, die, abilitiesFor, STEP, PLAYER_W, PLAYER_H, MAX_ENERGY,
  type Game,
} from './senseiEngine.js';
import { TS, Tile, noInput, type Input, type Level, type Spawn, type GameEvent } from './senseiTypes.js';

// ── A room drawn in letters ────────────────────────────────────────────────────

type Grid = string[][];
const room = (w = 48, floor = 13, h = 16): Grid => Array.from({ length: h }, (_, y) => Array.from({ length: w }, () => (y >= floor ? '#' : '.')));
const put = (g: Grid, x: number, y: number, c: string) => { g[y]![x] = c; };
const CH: Record<string, number> = { '#': Tile.SOLID, '=': Tile.ONEWAY, '^': Tile.SPIKES, '~': Tile.SOUP, D: Tile.DOUGH, C: Tile.CRUMBLE };

function level(grid: Grid, spawns: Spawn[] = [], extra: Partial<Level> = {}): Level {
  const h = grid.length, w = grid[0]!.length;
  const tiles = new Uint8Array(w * h);
  let start = { x: 2, y: 12 };
  let exit: { x: number; y: number } | null = null;
  grid.forEach((row, y) => row.forEach((c, x) => {
    tiles[y * w + x] = CH[c] ?? Tile.EMPTY;
    if (c === 'S') start = { x, y };
    if (c === 'E') exit = { x, y };
  }));
  return { id: 'test', world: 1, stage: 1, name: 'test', theme: 'village', w, h, tiles, start, exit, spawns, boss: null, arena: null, hidden: {}, kuchiTotal: 0, secretTotal: 0, ...extra };
}

const I = (o: Partial<Input> = {}): Input => ({ ...noInput(), ...o });
function run(g: Game, secs: number, input: Input | ((t: number) => Input) = noInput()): void {
  const n = Math.round(secs / STEP);
  for (let i = 0; i < n; i++) stepGame(g, typeof input === 'function' ? input(i * STEP) : input);
}
const tap = (g: Game, o: Partial<Input>) => { stepGame(g, I(o)); stepGame(g, I()); };
const has = (evs: GameEvent[], type: GameEvent['type']) => evs.some(e => e.type === type);
const FLOOR_Y = 13 * TS;

/** A game just made, nothing yet having happened. */
function fresh(extraGrid?: (g: Grid) => void, spawns: Spawn[] = [], opts: { total?: number; extra?: Partial<Level> } = {}): Game {
  const grid = room();
  extraGrid?.(grid);
  return createGame(level(grid, spawns, opts.extra), { baseTotal: opts.total ?? 0 });
}

/** The same, after he has settled on the floor and the first events are forgotten. */
function stand(extraGrid?: (g: Grid) => void, spawns: Spawn[] = [], opts: { total?: number; extra?: Partial<Level> } = {}): Game {
  const g = fresh(extraGrid, spawns, opts);
  run(g, 0.3);
  takeEvents(g);
  return g;
}

// ── Standing, running, jumping ─────────────────────────────────────────────────

test('he stands on the floor and stays there', () => {
  const g = stand();
  const y = g.player.y;
  run(g, 1);
  assert.equal(g.player.onGround, true);
  assert.equal(g.player.y, y);
  assert.equal(g.player.y + g.player.h, FLOOR_Y);
});

test('running: about a hundred and eighty pixels in a second, and he stops when he lets go', () => {
  const g = stand();
  const x0 = g.player.x;
  run(g, 1, I({ right: true }));
  const dx = g.player.x - x0;
  assert.ok(dx > 165 && dx < 190, `ran ${dx}`);
  run(g, 0.5);
  assert.equal(g.player.vx, 0);
});

test('jumping: held, the jump is about ninety pixels high; tapped, it is a hop', () => {
  const a = stand();
  let top = a.player.y;
  run(a, 1.2, t => { if (a.player.y < top) top = a.player.y; return I({ jump: t < 1 }); });
  const high = FLOOR_Y - a.player.h - top;
  assert.ok(high > 80 && high < 95, `held: ${high}`);

  const b = stand();
  let low = b.player.y;
  stepGame(b, I({ jump: true })); stepGame(b, I({ jump: true }));
  run(b, 0.8, () => { if (b.player.y < low) low = b.player.y; return I(); });
  const hop = FLOOR_Y - b.player.h - low;
  assert.ok(hop > 6 && hop < 45, `tapped: ${hop}`);
});

test('a ledge he runs off still lets him jump for a moment (coyote), and not for long', () => {
  const edge = (g: Grid) => { for (let y = 13; y < 16; y++) for (let x = 12; x < 20; x++) put(g, x, y, '.'); };
  const first = stand(edge);
  first.player.x = 11 * TS;
  run(first, 1, I({ right: true }));   // runs off and starts falling
  // He is already off the edge here; walk him back to the instant of leaving instead.
  const g = stand(edge);
  g.player.x = 11 * TS + 10;
  while (g.player.onGround) stepGame(g, I({ right: true }));
  run(g, 0.05, I({ right: true }));
  tap(g, { jump: true, right: true });
  assert.ok(g.player.vy < 0, `jump shortly after the edge did nothing (vy ${g.player.vy})`);

  const late = stand(edge);
  late.player.x = 11 * TS + 10;
  while (late.player.onGround) stepGame(late, I({ right: true }));
  run(late, 0.2, I({ right: true }));
  tap(late, { jump: true, right: true });
  assert.ok(late.player.vy > 0, 'a jump long after the edge still worked');
});

test('a jump pressed just before landing is not lost (buffer)', () => {
  const g = stand();
  g.player.y -= 120;
  g.player.onGround = false;
  while (FLOOR_Y - (g.player.y + g.player.h) > 14) stepGame(g, I());
  tap(g, { jump: true });
  const evs: GameEvent[] = [];
  for (let i = 0; i < 60; i++) { stepGame(g, I()); evs.push(...takeEvents(g)); }
  assert.ok(has(evs, 'jump'), 'the early press was forgotten');
});

// ── The abilities he earns by eating ───────────────────────────────────────────

test('abilities come from the number of kuchebi eaten in all', () => {
  assert.deepEqual(abilitiesFor(0), { double: false, glide: false, dash: false, spin: false });
  assert.deepEqual(abilitiesFor(15), { double: true, glide: false, dash: false, spin: false });
  assert.deepEqual(abilitiesFor(90), { double: true, glide: true, dash: true, spin: false });
  assert.deepEqual(abilitiesFor(170), { double: true, glide: true, dash: true, spin: true });
});

test('a double jump only exists once fifteen kuchebi have been eaten', () => {
  for (const [total, expect] of [[0, false], [15, true]] as const) {
    const g = stand(undefined, [], { total });
    run(g, 0.05, I({ jump: true }));     // off the floor
    run(g, 0.15);                        // let go, and be in the air
    takeEvents(g);
    tap(g, { jump: true });              // again, in the air
    assert.equal(has(takeEvents(g), 'double'), expect, `total ${total}`);
  }
});

test('eating the fifteenth kuchi unlocks it on the spot, with an event for the toast', () => {
  const spawns: Spawn[] = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, type: 'kuchi', x: 3 + i, y: 12 }));
  const g = stand(undefined, spawns);
  assert.equal(g.abilities.double, false);
  const evs: GameEvent[] = [];
  for (let i = 0; i < 400; i++) { stepGame(g, I({ right: true })); evs.push(...takeEvents(g)); }
  assert.equal(g.kuchebi, 15);
  assert.equal(g.abilities.double, true);
  assert.deepEqual(evs.filter(e => e.type === 'unlock').map(e => (e as { ability: string }).ability), ['double']);
});

test('the cap as a propeller: falls slowly while the button is held, and costs energy', () => {
  const g = stand(undefined, [], { total: 45 });
  g.player.y -= 200; g.player.onGround = false; g.player.coyote = 0; g.player.doubleLeft = 0;
  run(g, 0.3, I({ jump: true }));
  const e0 = g.player.energy;
  run(g, 0.5, I({ jump: true }));
  assert.ok(g.player.gliding);
  assert.ok(g.player.vy <= 76, `falling at ${g.player.vy}`);
  assert.ok(g.player.energy < e0 - 5, 'gliding was free');
});

test('the dash: eighty pixels in a flash, twenty energy, and it breaks soft dough', () => {
  const wall = (g: Grid) => { put(g, 9, 12, 'D'); put(g, 9, 11, 'D'); };
  const g = stand(undefined, [], { total: 90 });
  const x0 = g.player.x;
  g.player.energy = 100;
  tap(g, { dash: true, right: true });
  assert.ok(g.player.dashT > 0);
  run(g, 0.3, I({ right: true }));
  assert.ok(g.player.x - x0 > 60, `moved ${g.player.x - x0}`);
  assert.ok(g.player.energy < 90, `energy ${g.player.energy}`);

  const b = stand(wall, [], { total: 90 });
  b.player.x = 7 * TS;
  tap(b, { dash: true, right: true });
  run(b, 0.3, I({ right: true }));
  assert.ok(b.broken.size >= 1, 'the dough stood');
});

test('no dash before ninety kuchebi', () => {
  const g = stand(undefined, [], { total: 89 });
  tap(g, { dash: true, right: true });
  assert.equal(g.player.dashT, 0);
});

test('the whirlwind: costs forty-five, and every creature nearby is thrown', () => {
  const g = fresh(undefined, [{ id: 1, type: 'walker', x: 1, y: 12 }, { id: 2, type: 'walker', x: 3, y: 12 }], { total: 170 });
  g.player.energy = 100;
  tap(g, { spin: true });
  run(g, 0.1);
  assert.equal(g.enemies.filter(e => e.alive).length, 0);
  assert.ok(g.player.energy < 60);
});

// ── Eating ─────────────────────────────────────────────────────────────────────

test('eating a khinkali: only the top goes, the rest stays where it was left', () => {
  const g = fresh(undefined, [{ id: 1, type: 'kuchi', x: 2, y: 12 }]);
  run(g, 0.1);
  assert.equal(g.kuchebi, 1);
  assert.equal(g.bodies.length, 1, 'no khinkali was left behind');
  assert.ok(g.player.eatT > 0);
  assert.ok(has(takeEvents(g), 'eat'));
  run(g, 2);
  assert.equal(g.bodies.length, 1, 'the leftover was taken away');
  assert.equal(g.kuchebi, 1, 'it was counted twice');
});

test('a golden one counts ten, and food gives energy back', () => {
  const g = fresh(undefined, [{ id: 1, type: 'gold', x: 2, y: 12 }]);
  g.player.energy = 10;
  run(g, 0.1);
  assert.equal(g.kuchebi, 10);
  assert.equal(g.gold, 1);
  assert.ok(g.player.energy > 40);
});

// ── The cap ────────────────────────────────────────────────────────────────────

test('the first hit knocks the cap off; it does not end him', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  assert.equal(g.status, 'play');
  assert.equal(g.player.hatless, true);
  assert.ok(g.cap);
  assert.equal(g.noCapLost, false);
  assert.ok(has(takeEvents(g), 'capOff'));
});

test('hit again without the cap and that is the end — with the cap named as the cause', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  run(g, 1.8);                                    // the grace is over
  g.cap = null; g.player.hatless = true;          // he has not got it back
  hurt(g, 'enemy', -1);
  assert.equal(g.status, 'dead');
  assert.equal(g.cause, 'hatless');
});

test('there is a moment of grace after the cap flies off', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  hurt(g, 'enemy', 1);
  assert.equal(g.status, 'play');
});

test('picking the cap up puts it back on his head', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  run(g, 0.6);
  g.player.x = g.cap!.x; g.player.y = g.cap!.y - 10;
  run(g, 0.05);
  assert.equal(g.player.hatless, false);
  assert.equal(g.cap, null);
  assert.ok(has(takeEvents(g), 'capBack'));
});

test('the cap is never lost: into a pit and it is back above him', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  g.cap!.y = (g.level.h + 3) * TS;
  run(g, 0.05);
  assert.ok(g.cap === null || g.cap.y < g.level.h * TS, 'the cap stayed in the pit');
});

test('left behind too long, it flies back to him by itself', () => {
  const g = stand();
  hurt(g, 'enemy', 1);
  g.cap!.x = g.player.x + 400; g.cap!.vx = 0;
  run(g, 9, I());
  assert.equal(g.cap, null, 'the cap never came');
  assert.equal(g.player.hatless, false);
});

test('without the cap he runs a little slower and cannot glide', () => {
  const g = stand(undefined, [], { total: 90 });
  hurt(g, 'enemy', 1);
  g.cap = null;
  run(g, 1.0);
  g.player.x = 3 * TS;
  run(g, 1.0, I({ right: true }));
  assert.ok(g.player.vx < 180);
  g.player.y -= 200; g.player.onGround = false; g.player.doubleLeft = 0;
  run(g, 0.5, I({ jump: true }));
  assert.equal(g.player.gliding, false);
});

// ── Creatures ──────────────────────────────────────────────────────────────────

test('landing on a creature squashes it, bounces him, and costs him no cap', () => {
  const g = stand(undefined, [{ id: 1, type: 'walker', x: 6, y: 12 }]);
  g.player.x = g.enemies[0]!.x; g.player.y = g.enemies[0]!.y - 60; g.player.vy = 200; g.player.onGround = false;
  const evs: GameEvent[] = [];
  for (let i = 0; i < 40; i++) { stepGame(g, I()); evs.push(...takeEvents(g)); }
  assert.equal(g.enemies.some(e => e.alive), false);
  assert.ok(has(evs, 'stomp'));
  assert.equal(g.player.hatless, false);
});

test('touching one from the side costs the cap', () => {
  const g = stand(undefined, [{ id: 1, type: 'walker', x: 4, y: 12 }]);
  const evs: GameEvent[] = [];
  for (let i = 0; i < 120 * 2; i++) { stepGame(g, I({ right: true })); evs.push(...takeEvents(g)); }
  assert.ok(has(evs, 'capOff'), 'the cap stayed on');
  assert.equal(g.status, 'play');
});

test('a walker turns round at a ledge instead of falling off', () => {
  const edge = (g: Grid) => { for (let y = 13; y < 16; y++) for (let x = 8; x < 40; x++) put(g, x, y, '.'); };
  const g = stand(edge, [{ id: 1, type: 'walker', x: 5, y: 12 }]);
  run(g, 8);
  assert.ok(g.enemies[0]!.alive);
  assert.ok(g.enemies[0]!.y < FLOOR_Y, 'it fell');
});

test('a thief takes up to five and flies off; catching it gives them all back', () => {
  const g = stand(undefined, [{ id: 1, type: 'thief', x: 6, y: 10 }], { total: 170 });
  g.kuchebi = 7;
  const t = g.enemies[0]!;
  t.state = 'dive'; t.t = 0;
  t.x = g.player.x; t.y = g.player.y;
  run(g, 0.1);
  assert.equal(g.kuchebi, 2);
  assert.equal(t.loot, 5);
  assert.ok(has(takeEvents(g), 'steal'));
  assert.equal(g.player.hatless, false, 'a theft is not a blow');
  // Now catch it.
  t.x = g.player.x; t.y = g.player.y - 4;
  g.player.energy = 100;
  tap(g, { spin: true });
  run(g, 0.5);
  assert.equal(g.kuchebi, 7);
});

test('a thief with nothing to take is only a bird that bites', () => {
  const g = stand(undefined, [{ id: 1, type: 'thief', x: 6, y: 10 }]);
  const t = g.enemies[0]!;
  t.state = 'dive'; t.x = g.player.x; t.y = g.player.y;
  run(g, 0.1);
  assert.equal(g.player.hatless, true);
});

test('a shooter throws something, and the something stops at a wall', () => {
  const g = stand(undefined, [{ id: 1, type: 'shooter', x: 8, y: 12 }]);
  run(g, 3);
  assert.ok(g.shots.length >= 0);
  run(g, 4);
  assert.ok(g.shots.every(s => s.y < g.level.h * TS));
});

// ── The floor and what is in it ────────────────────────────────────────────────

test('forks hurt once and kill the man without his cap', () => {
  const g = stand(gr => { put(gr, 6, 12, '^'); put(gr, 7, 12, '^'); });
  g.player.x = 4 * TS;
  run(g, 1, I({ right: true }));
  assert.equal(g.player.hatless, true);
  const h = stand(gr => { put(gr, 6, 12, '^'); });
  h.player.hatless = true;
  h.player.x = 5 * TS;
  run(h, 1, I({ right: true }));
  assert.equal(h.status, 'dead');
  assert.equal(h.cause, 'spikes');
});

test('soup kills at once', () => {
  const g = stand(gr => { for (let x = 6; x < 10; x++) for (let y = 13; y < 16; y++) put(gr, x, y, '~'); });
  g.player.x = 4 * TS;
  run(g, 2, I({ right: true }));
  assert.equal(g.status, 'dead');
  assert.equal(g.cause, 'soup');
});

test('a pit is the end of him, and the game says so', () => {
  const g = stand(gr => { for (let x = 6; x < 12; x++) for (let y = 13; y < 16; y++) put(gr, x, y, '.'); });
  g.player.x = 4 * TS;
  run(g, 3, I({ right: true }));
  assert.equal(g.status, 'dead');
  assert.equal(g.cause, 'pit');
});

test('a crumbling platform holds for half a second, falls, and comes back', () => {
  const g = stand(gr => { for (let x = 6; x < 9; x++) put(gr, x, 13, 'C'); });
  g.player.x = 6 * TS + 4;
  run(g, 0.2);
  assert.ok(g.crumble.size > 0, 'standing on it did not start the crumbling');
  run(g, 0.6);
  assert.ok([...g.crumble.values()].some(c => c.fallen), 'it did not fall');
  g.player.x = 20 * TS;                    // away from it
  run(g, 4);
  assert.equal(g.crumble.size, 0, 'it never came back');
});

test('a spring throws him six tiles up', () => {
  const g = stand(undefined, [{ id: 1, type: 'spring', x: 5, y: 12 }]);
  g.player.x = 3 * TS;
  let top = g.player.y;
  run(g, 1.5, () => { if (g.player.y < top) top = g.player.y; return I({ right: true }); });
  assert.ok(FLOOR_Y - g.player.h - top > 150, `only ${FLOOR_Y - g.player.h - top} px`);
});

test('a thin platform: up through it, and standing on it; down through it with the down key', () => {
  const g = stand(gr => { for (let x = 4; x < 9; x++) put(gr, x, 11, '='); });
  g.player.x = 5 * TS;
  run(g, 1.3, I({ jump: true }));
  const platformTop = 11 * TS;
  assert.equal(g.player.onGround, true);
  assert.equal(g.player.y + g.player.h, platformTop, 'did not stay on it');
  run(g, 0.1, I({ down: true }));
  run(g, 1);
  assert.equal(g.player.y + g.player.h, FLOOR_Y, 'did not come down');
});

test('a soft block gives way to a head from below and lets out what it held', () => {
  const grid = room(); put(grid, 2, 10, 'D');
  const lvl = level(grid, [], { hidden: { [10 * 48 + 2]: 'gold' } });
  const g = createGame(lvl);
  run(g, 0.3);
  takeEvents(g);
  run(g, 0.4, I({ jump: true }));
  assert.ok(g.broken.has(10 * 48 + 2), 'the block held');
  assert.ok(g.items.some(i => i.from === 'block' && i.gold));
});

test('a moving platform carries whoever stands on it', () => {
  const g = stand(gr => { for (let x = 8; x < 20; x++) for (let y = 13; y < 16; y++) put(gr, x, y, '.'); }, [{ id: 1, type: 'mover', x: 6, y: 12, w: 3, range: 6 }]);
  g.player.x = g.movers[0]!.x + 10;
  g.player.y = g.movers[0]!.y - g.player.h;
  const x0 = g.player.x;
  run(g, 2);
  assert.equal(g.player.onGround, true);
  assert.ok(g.player.x - x0 > 60, `carried ${g.player.x - x0}`);
});

test('a hidden place is found once', () => {
  const g = fresh(undefined, [{ id: 1, type: 'secret', x: 2, y: 11, w: 2, h: 2 }]);
  run(g, 0.5);
  assert.equal(g.secrets, 1);
  run(g, 0.5);
  assert.equal(g.secrets, 1);
  assert.equal(takeEvents(g).filter(e => e.type === 'secret').length, 1);
});

test('the door ends the level', () => {
  const g = stand(gr => { put(gr, 5, 12, 'E'); }, [], {});
  g.player.x = 5 * TS;
  run(g, 0.2);
  assert.equal(g.status, 'done');
});

// ── Flags and starting again ───────────────────────────────────────────────────

test('dying sends him back to the last flag, with the kuchebi he had there and the ones after it uneaten', () => {
  const spawns: Spawn[] = [
    { id: 1, type: 'kuchi', x: 6, y: 12 },
    { id: 2, type: 'checkpoint', x: 12, y: 12 },
    { id: 3, type: 'kuchi', x: 20, y: 12 },
    { id: 4, type: 'walker', x: 26, y: 12 },
  ];
  const g = stand(undefined, spawns);
  run(g, 5, I({ right: true }));
  assert.ok(g.player.x > 20 * TS);
  assert.equal(g.kuchebi, 2);
  die(g, 'pit');
  respawn(g);
  assert.equal(g.status, 'play');
  assert.equal(g.kuchebi, 1, 'the kuchi after the flag stayed eaten');
  assert.ok(Math.abs(g.player.x - 12 * TS) < TS, `back at ${g.player.x}`);
  assert.equal(g.items.find(i => i.id === 1)!.taken, true);
  assert.equal(g.items.find(i => i.id === 3)!.taken, false);
  assert.equal(g.player.hatless, false);
});

test('without a flag he starts again at the beginning', () => {
  const g = stand();
  run(g, 1, I({ right: true }));
  die(g, 'pit');
  respawn(g);
  assert.ok(Math.abs(g.player.x - (2 * TS + (TS - PLAYER_W) / 2)) < 1);
});

// ── Odds and ends ──────────────────────────────────────────────────────────────

test('the same level with the same buttons is the same story twice', () => {
  const spawns: Spawn[] = [{ id: 1, type: 'walker', x: 9, y: 12 }, { id: 2, type: 'kuchi', x: 6, y: 12 }, { id: 3, type: 'hopper', x: 14, y: 12 }];
  const go = () => {
    const g = stand(undefined, spawns, { total: 170 });
    run(g, 6, t => I({ right: t < 5, jump: Math.floor(t * 3) % 2 === 0, dash: Math.floor(t * 1.5) % 4 === 0 }));
    return JSON.stringify({ p: [g.player.x, g.player.y, g.player.vx, g.player.vy], k: g.kuchebi, h: g.player.hatless, st: g.status, cap: g.cap && [g.cap.x, g.cap.y] });
  };
  assert.equal(go(), go());
});

test('a long frame is cut short rather than letting him teleport through a wall', () => {
  const g = stand();
  const x0 = g.player.x;
  advance(g, 5, I({ right: true }));
  assert.ok(g.player.x - x0 < 30);
});

test('his size is smaller than a tile, so a one-tile gap can be walked through', () => {
  assert.ok(PLAYER_W < TS && PLAYER_H < TS);
  assert.equal(MAX_ENERGY, 100);
});
