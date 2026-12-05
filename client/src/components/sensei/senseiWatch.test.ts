/**
 * სენსეის კუჭები, ორნი — watching a level.
 *
 * A watcher runs the level for nobody: what matters is that nothing in it can be done *by* them (they
 * eat nothing, hurt nobody, die of nothing), that what the two players say lands in the right place
 * whoever said it, and that following the other one swaps the pictures and nothing else.
 *
 *   npx tsx --test src/components/sensei/senseiWatch.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { buildLevel } from './senseiLevels.js';
import { advance, takeEvents, TS } from './senseiEngine.js';
import { noInput } from './senseiTypes.js';
import { encodeState, collect, newCursor, absorb, tallyOf } from './senseiCoop.js';
import { createGame } from './senseiEngine.js';
import {
  newWatchRun, createWatchGame, setFollow, hearWatch, absorbWatch, stepWatch, takeFor, progressOf, bothDone, aim, otherRole,
} from './senseiWatch.js';

const NAMES = { sensei: 'Alice', yavela: 'Bob' };

function watched(world = 1, stage = 2) {
  const level = buildLevel(world, stage);
  const run = newWatchRun('room1', 1, NAMES, level);
  const g = createWatchGame(level, run);
  return { level, run, g };
}

/** The first thing of a kind in the level. */
const firstSpawn = (g: ReturnType<typeof watched>['g'], type: string) => g.level.spawns.find(s => s.type === type)!;

test('a watcher is not in the level: the game is told so, and both players are at the start of it', () => {
  const { g, run, level } = watched();
  assert.ok(g.observer);
  assert.equal(g.observer!.name, 'Alice');
  assert.equal(g.coop, true);
  assert.equal(g.player, run.ghosts.sensei.p, 'the one followed is not the picture the engine looks at');
  assert.equal(g.partner, run.ghosts.yavela);
  assert.equal(run.ghosts.sensei.p.x, run.ghosts.yavela.p.x);
  assert.equal(Math.round(run.ghosts.sensei.p.x / TS), level.start.x);
});

test('nothing is done by a watcher: in a level full of things to eat and things that bite, a hundred seconds change nothing about them', () => {
  const { g, run } = watched();
  // put the followed picture right on top of the first kuchi and the first creature
  const kuchi = firstSpawn(g, 'kuchi');
  run.ghosts.sensei.p.x = kuchi.x * TS; run.ghosts.sensei.p.y = kuchi.y * TS;
  const before = { taken: g.taken.size, kuchebi: g.kuchebi, gold: g.gold, status: g.status, alive: g.player.alive, deaths: g.deaths, energy: g.player.energy };
  for (let i = 0; i < 100; i++) { advance(g, 1, noInput()); aim(g, run); }
  assert.equal(g.taken.size, before.taken, 'a watcher ate something');
  assert.equal(g.kuchebi, before.kuchebi);
  assert.equal(g.gold, before.gold);
  assert.equal(g.status, 'play', 'a watcher died, or finished the level');
  assert.equal(g.deaths, before.deaths);
  assert.equal(g.player.alive, true);
  assert.equal(g.player.energy, before.energy);
  assert.ok(g.items.some(it => it.id === kuchi.id && !it.taken), 'the kuchi was eaten by a watcher');
  const evs = takeEvents(g).map(e => e.type);
  assert.ok(!evs.includes('eat') && !evs.includes('die') && !evs.includes('levelDone'), `a watcher caused ${evs.join(',')}`);
});

test('the world goes on without them: creatures walk and platforms move', () => {
  const { g } = watched();
  const walker = g.enemies.find(e => e.kind === 'walker');
  assert.ok(walker, 'no walker in this stage');
  const x0 = walker!.x;
  advance(g, 0.1, noInput());
  for (let i = 0; i < 12; i++) advance(g, 0.1, noInput());
  assert.notEqual(g.enemies.find(e => e.id === walker!.id)!.x, x0, 'the creature did not move');
});

test('what the players say lands where it belongs, whoever said it, and in any order', () => {
  const { g, run } = watched();
  const kuchis = g.level.spawns.filter(s => s.type === 'kuchi').slice(0, 3).map(s => s.id);
  const walker = g.level.spawns.find(s => s.type === 'walker')!;
  absorbWatch(g, run, 'yavela', { taken: [kuchis[0]!], killed: [walker.id], broken: [], flags: [], zones: [], boss: null, done: null, full: false });
  absorbWatch(g, run, 'sensei', { taken: [kuchis[1]!, kuchis[0]!], killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full: false });
  assert.ok(g.taken.has(kuchis[0]!) && g.taken.has(kuchis[1]!));
  assert.ok(g.killed.has(walker.id));
  assert.equal(g.items.find(i => i.id === kuchis[0])!.taken, true, 'what a player ate is still on the screen');
  assert.equal(g.items.find(i => i.id === kuchis[2])!.taken, false);
  // the same list again, or an older one, changes nothing
  absorbWatch(g, run, 'yavela', { taken: [kuchis[0]!], killed: [walker.id], broken: [], flags: [], zones: [], boss: null, done: null, full: true });
  assert.equal(g.taken.size, 2);
});

test('a player\'s own phone\'s words are understood: what collect() says is what a watcher takes in', () => {
  const { g, run, level } = watched();
  // a real game for the player, who eats and beats, and says so
  const mine = createGame(level, { role: 'sensei', coop: true });
  const kuchi = mine.items.find(i => !i.gold && (i.own ?? 'sensei') === 'sensei')!;
  kuchi.taken = true; mine.taken.add(kuchi.id); mine.kuchebi++;
  const cur = newCursor();
  const said = collect(mine, cur, false)!;
  assert.deepEqual(said.taken, [kuchi.id]);
  absorbWatch(g, run, 'sensei', said);
  assert.equal(g.items.find(i => i.id === kuchi.id)!.taken, true);
  assert.equal(progressOf(g).sensei.items, 1);
  assert.equal(progressOf(g).yavela.items, 0, 'a kuchi was counted as the other one\'s');
});

test('where each of them is, and who said it: two pictures, each moved by his own phone', () => {
  const { g, run } = watched();
  const a = createGame(buildLevel(1, 2), { role: 'sensei', coop: true });
  const b = createGame(buildLevel(1, 2), { role: 'yavela', coop: true });
  a.player.x = 400; a.player.y = 300; a.player.facing = 1;
  b.player.x = 900; b.player.y = 280; b.player.facing = -1;
  hearWatch(run, 'sensei', encodeState(a, false), 1);
  hearWatch(run, 'yavela', encodeState(b, true), 1);
  for (let i = 0; i < 60; i++) stepWatch(g, run, 1 / 60, 1 + i / 60);
  assert.ok(Math.abs(run.ghosts.sensei.p.x - 400) < 1);
  assert.ok(Math.abs(run.ghosts.yavela.p.x - 900) < 1);
  assert.equal(run.ghosts.yavela.paused, true, 'what the phone said about being paused was lost');
  assert.equal(run.ghosts.sensei.p.facing, 1);
  assert.equal(run.ghosts.yavela.p.facing, -1);
  assert.equal(g.player.x, run.ghosts.sensei.p.x);
});

test('following the other one swaps the two pictures and nothing else', () => {
  const { g, run } = watched();
  const eaten = g.level.spawns.find(s => s.type === 'kuchi')!.id;
  absorbWatch(g, run, 'sensei', { taken: [eaten], killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full: false });
  run.ghosts.yavela.p.x = 1234;
  setFollow(g, run, 'yavela');
  assert.equal(g.role, 'yavela', 'the picture is drawn as the wrong one');
  assert.equal(g.player, run.ghosts.yavela.p);
  assert.equal(g.partner, run.ghosts.sensei);
  assert.equal(g.observer!.name, 'Bob');
  assert.equal(g.player.x, 1234);
  assert.ok(g.taken.has(eaten), 'the level was changed by looking at the other one');
  setFollow(g, run, 'sensei');
  assert.equal(g.observer!.name, 'Alice');
  assert.equal(otherRole('sensei'), 'yavela');
});

test('both at the door: each tally is kept as that player gave it, and the result is not ready until both have', () => {
  const { g, run } = watched();
  const tallyA = tallyOf(createGame(g.level, { role: 'sensei', coop: true }), 41, false);
  const tallyB = { ...tallyOf(createGame(g.level, { role: 'yavela', coop: true }), 55, false), role: 'yavela' as const, items: 12 };
  assert.equal(bothDone(run), false);
  absorbWatch(g, run, 'sensei', { taken: [], killed: [], broken: [], flags: [], zones: [], boss: null, done: tallyA, full: false });
  assert.equal(bothDone(run), false, 'the result was shown with only one of them at the door');
  absorbWatch(g, run, 'yavela', { taken: [], killed: [], broken: [], flags: [], zones: [], boss: null, done: tallyB, full: false });
  assert.equal(bothDone(run), true);
  assert.equal(run.tallies.yavela!.items, 12);
  assert.equal(run.tallies.sensei!.time, 41);
});

test('a message for another level is not for this one: an older one is dropped, a newer one waits', () => {
  const q = [{ rd: 1, n: 'old' }, { rd: 2, n: 'now' }, { rd: 3, n: 'next' }, { rd: 2, n: 'now too' }];
  const mine = takeFor(q, 2);
  assert.deepEqual(mine.map(m => m.n), ['now', 'now too']);
  assert.deepEqual(q.map(m => m.n), ['next'], 'the message from the next level was lost, or the old one kept');
  assert.deepEqual(takeFor(q, 3).map(m => m.n), ['next']);
  assert.deepEqual(q, []);
});

test('the totals: what each could take, and what each has taken, a golden one counting ten', () => {
  const { g, run } = watched();
  const t0 = progressOf(g);
  assert.ok(t0.sensei.total > 0 && t0.yavela.total > 0);
  assert.equal(t0.sensei.items + t0.yavela.items, 0);
  const gold = g.level.spawns.find(s => s.type === 'gold');
  if (gold) {
    absorbWatch(g, run, 'yavela', { taken: [gold.id], killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full: false });
    const owner = progressOf(g);
    assert.equal(owner.sensei.items + owner.yavela.items, 10);
  }
});

test('a boss fight is watched too: it starts when the picture comes into the arena, goes on without anybody fighting it, and is as strong as the players say', () => {
  for (const world of [2, 3, 4, 5]) {
    const level = buildLevel(world, 3);
    assert.ok(level.boss, `world ${world} has no boss in its third stage`);
    const run = newWatchRun('room1', 1, NAMES, level);
    const g = createWatchGame(level, run);
    const b = g.boss!;
    assert.equal(b.started, false);
    // the followed picture walks into the arena
    run.ghosts.sensei.p.x = b.x0 + 6 * TS; run.ghosts.sensei.p.y = (level.h - 4) * TS;
    const types = new Set<string>();
    for (let i = 0; i < 60; i++) { advance(g, 0.5, noInput()); aim(g, run); for (const e of takeEvents(g)) types.add(e.type); }
    assert.equal(g.boss!.started, true, `world ${world}: the boss never started`);
    assert.ok(types.has('bossIntro'), `world ${world}: no intro`);
    assert.ok(!types.has('die') && !types.has('levelDone'), `world ${world}: a watcher was hurt or finished`);
    assert.equal(g.status, 'play');
    assert.equal(g.boss!.hp, g.boss!.maxHp, `world ${world}: the boss was hurt by a watcher`);
    // the players beat it: the strength they report is the strength it has, and the door is open
    absorbWatch(g, run, 'sensei', { taken: [], killed: [], broken: [], flags: [], zones: [], boss: Math.floor(g.boss!.maxHp / 2), done: null, full: false });
    assert.equal(g.boss!.hp, Math.floor(g.boss!.maxHp / 2), `world ${world}: the boss's strength is not what the player said`);
    absorbWatch(g, run, 'yavela', { taken: [], killed: [], broken: [], flags: [], zones: [], boss: 0, done: null, full: false });
    assert.equal(g.boss!.alive, false, `world ${world}: it is still fighting`);
    for (let i = 0; i < 30; i++) { advance(g, 0.5, noInput()); aim(g, run); }
    takeEvents(g);
  }
});
