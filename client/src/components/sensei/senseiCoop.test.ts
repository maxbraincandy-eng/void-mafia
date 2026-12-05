/**
 * სენსეის კუჭები, ორნი — two phones, one level.
 *
 * The rules of the level are the engine's and are tested there. What is tested here is what is new
 * when two play it: that the kuchebi and the medals are told apart and shared out fairly, that what
 * one phone has done reaches the other and leaves the two levels the same, however the messages
 * come (late, twice, out of order), and that a fall in a level for two puts back nothing but him.
 *
 *   npx tsx --test src/components/sensei/senseiCoop.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { createGame, stepGame, coopOwner, respawnCoop, newPlayer, PLAYER_H, type Game } from './senseiEngine.js';
import { buildLevel, allLevels } from './senseiLevels.js';
import { noInput, TS, Tile, type Role } from './senseiTypes.js';
import { DYNAMIC_ID, LEGENDARY_ID, bossRemoteHp } from './senseiBosses.js';
import { collect, absorb, newCursor, encodeState, hearState, stepGhost, newGhost, coopTotals, tallyOf } from './senseiCoop.js';

const pair = (world = 1, stage = 2): { a: Game; b: Game } => {
  const lv = buildLevel(world, stage);
  return { a: createGame(lv, { role: 'sensei', coop: true }), b: createGame(lv, { role: 'yavela', coop: true }) };
};
const stand = (g: Game, x: number, y: number) => { g.player.x = x - g.player.w / 2; g.player.y = y - g.player.h / 2; g.player.vx = 0; g.player.vy = 0; };

test('in a level for two the kuchebi and the medals are told apart, and each of them has about half to fetch', () => {
  for (const l of allLevels().filter(l => !l.boss)) {
    const t = coopTotals(l);
    const all = t.sensei + t.yavela;
    assert.ok(all >= 40, `${l.id}: only ${all} to fetch`);
    assert.ok(t.sensei >= all * 0.3 && t.yavela >= all * 0.3, `${l.id}: Sensei ${t.sensei}, Yavela ${t.yavela} — one of them has far less to do`);
  }
  // the same cluster is always one person's
  const lv = buildLevel(1, 2);
  const byGrp = new Map<number, Set<Role>>();
  for (const s of lv.spawns) if (s.type === 'kuchi' || s.type === 'gold') { const set = byGrp.get(s.grp!) ?? new Set(); set.add(coopOwner(s)); byGrp.set(s.grp!, set); }
  assert.ok(byGrp.size > 10);
  for (const [grp, set] of byGrp) assert.equal(set.size, 1, `cluster ${grp} is shared out between both`);
  // and played alone, everything is Sensei's
  const solo = createGame(lv);
  assert.ok(solo.items.every(i => (i.own ?? 'sensei') === 'sensei'));
});

test('each of them takes only his own: Sensei the kuchebi, Yavela the medals', () => {
  const { a, b } = pair();
  const mine = a.items.find(i => i.own === 'sensei')!, his = a.items.find(i => i.own === 'yavela')!;
  assert.ok(mine && his);
  // Sensei over a medal: nothing; over a kuchi: eaten
  stand(a, his.x, his.y); stepGame(a, noInput());
  assert.equal(a.items.find(i => i.id === his.id)!.taken, false, 'Sensei took a medal');
  assert.equal(a.kuchebi, 0);
  stand(a, mine.x, mine.y); stepGame(a, noInput());
  assert.equal(a.items.find(i => i.id === mine.id)!.taken, true);
  assert.equal(a.kuchebi, 1);
  // Yavela the other way round
  stand(b, mine.x, mine.y); stepGame(b, noInput());
  assert.equal(b.items.find(i => i.id === mine.id)!.taken, false, 'Yavela took a kuchi');
  stand(b, his.x, his.y); stepGame(b, noInput());
  assert.equal(b.items.find(i => i.id === his.id)!.taken, true);
  assert.equal(b.kuchebi, 1, 'what he has taken is counted');
});

test('what one has eaten, beaten, broken and reached is what the other sees, and the two levels agree', () => {
  const { a, b } = pair();
  const cur = newCursor();
  const kuchi = a.items.find(i => i.own === 'sensei')!;
  stand(a, kuchi.x, kuchi.y); stepGame(a, noInput());
  const enemy = a.enemies.find(e => e.alive && e.id < DYNAMIC_ID)!;
  // beaten by a stomp: the engine's own way of doing it
  enemy.alive = false; enemy.state = 'dying'; a.killed.add(enemy.id);
  const flag = a.checkpoints[0]!;
  flag.hit = true;
  const zone = a.zones[0]!;
  zone.found = true;
  const dough = [...a.level.tiles].findIndex(t => t === Tile.DOUGH);
  assert.ok(dough >= 0);

  const m1 = collect(a, cur, false)!;
  assert.deepEqual(m1.taken, [kuchi.id]);
  assert.deepEqual(m1.killed, [enemy.id]);
  assert.deepEqual(m1.flags, [flag.id]);
  assert.deepEqual(m1.zones, [zone.id]);

  const got = absorb(b, m1, 'sensei');
  assert.deepEqual(got, { taken: 1, killed: 1, broken: 0, flags: 1, zones: 1, boss: false });
  assert.equal(b.items.find(i => i.id === kuchi.id)!.taken, true, 'what Sensei ate is still on the table for Yavela');
  assert.equal(b.kuchebi, 0, 'what he ate was counted for Yavela');
  assert.equal(b.enemies.find(e => e.id === enemy.id)!.alive, false);
  assert.equal(b.checkpoints.find(c => c.id === flag.id)!.hit, true);
  assert.equal(b.zones.find(z => z.id === zone.id)!.found, true);
  assert.equal(b.secrets, 0, 'a room the other found was counted for him');
  assert.ok(b.snapshot.x > 0, 'the flag the other reached is not where he starts again from');

  // said again: nothing happens, and nothing new is said
  assert.deepEqual(absorb(b, m1, 'sensei'), { taken: 0, killed: 0, broken: 0, flags: 0, zones: 0, boss: false });
  assert.equal(collect(a, cur, false), null);
  // the whole of it, on demand
  const full = collect(a, cur, true)!;
  assert.equal(full.full, true);
  assert.deepEqual(full.taken, [kuchi.id]);
});

test('a flag reached, or a hidden room found, is said at once — by itself — and only once', () => {
  const { a, b } = pair();
  const cur = newCursor();
  assert.equal(collect(a, cur, false), null);
  a.checkpoints[0]!.hit = true;
  const m = collect(a, cur, false)!;
  assert.deepEqual([m.flags, m.taken, m.killed], [[a.checkpoints[0]!.id], [], []], 'a flag by itself was not sent');
  assert.equal(collect(a, cur, false), null, 'it was sent twice');
  a.zones[0]!.found = true;
  assert.deepEqual(collect(a, cur, false)!.zones, [a.zones[0]!.id]);
  assert.equal(absorb(b, m, 'sensei').flags, 1);
});

test('a block the other breaks lets out something for him, and the same block broken twice is broken once', () => {
  const { a, b } = pair();
  const i = [...a.level.tiles].findIndex((t, k) => t === Tile.DOUGH && a.level.hidden[k] !== undefined);
  assert.ok(i >= 0, 'there is no block with something in it');
  const got = absorb(b, { taken: [], killed: [], broken: [i], flags: [], zones: [], boss: null }, 'sensei');
  assert.equal(got.broken, 1);
  assert.ok(b.broken.has(i));
  const item = b.items.find(x => x.from === 'block')!;
  assert.equal(item.own, 'sensei', 'what came out of Sensei\'s block is Sensei\'s');
  stand(b, item.x, item.y); stepGame(b, noInput());
  assert.equal(b.items.find(x => x.id === item.id)!.taken, false, 'Yavela ate it');
  assert.equal(absorb(b, { taken: [], killed: [], broken: [i], flags: [], zones: [], boss: null }, 'sensei').broken, 0);
  assert.equal(b.items.filter(x => x.from === 'block').length, 1, 'it let out twice');
  // taken in the same message that broke the block, whichever way round the lists are
  const { a: a2, b: b2 } = pair();
  absorb(b2, { taken: [50000 + i], killed: [], broken: [i], flags: [], zones: [], boss: null }, 'sensei');
  assert.equal(b2.items.find(x => x.from === 'block')!.taken, true);
  void a2;
});

test('what is made during a fight, and thieves that got away, are not passed on: they are not the same thing on the other phone', () => {
  const { a } = pair();
  const cur = newCursor();
  a.taken.add(DYNAMIC_ID + 5); a.killed.add(DYNAMIC_ID + 6);
  const thief = a.enemies.find(e => e.kind === 'thief') ?? a.enemies[0]!;
  a.killed.add(thief.id); a.fled.add(thief.id);
  assert.equal(collect(a, cur, false), null);
  const full = collect(a, cur, true)!;
  assert.deepEqual([full.taken, full.killed], [[], []]);
});

test('a fall in a level for two puts back nothing but him — at the furthest flag either of them reached', () => {
  const { a, b } = pair();
  const kuchi = a.items.find(i => i.own === 'sensei')!;
  stand(a, kuchi.x, kuchi.y); stepGame(a, noInput());
  const enemy = a.enemies.find(e => e.id < DYNAMIC_ID)!;
  enemy.alive = false; enemy.state = 'dying'; a.killed.add(enemy.id);
  // the other player reaches a flag
  const flag = a.checkpoints[0]!;
  absorb(a, { taken: [], killed: [], broken: [], flags: [flag.id], zones: [], boss: null }, 'yavela');
  assert.ok(a.snapshot.x > 0);
  a.player.hatless = true;
  a.status = 'dead'; a.player.alive = false;
  respawnCoop(a);
  assert.equal(a.status, 'play');
  assert.equal(a.player.alive, true);
  assert.equal(a.player.hatless, false);
  assert.equal(a.player.x, flag.x + (TS - 20) / 2);
  assert.equal(a.player.y, flag.y + TS - PLAYER_H);
  assert.equal(a.kuchebi, 1, 'what he had eaten was put back');
  assert.equal(a.items.find(i => i.id === kuchi.id)!.taken, true);
  assert.ok(a.killed.has(enemy.id));
  void b;
});

test('the boss is the same strength for both: a blow on one phone is a blow on the other, and the end of it opens the door and pays both', () => {
  const { a, b } = pair(2, 3);
  assert.ok(a.boss && b.boss);
  const full = a.boss!.hp;
  a.boss!.started = true; b.boss!.started = true;
  const cur = newCursor();
  // one blow on A's screen
  a.boss!.hp = full - 1;
  const m = collect(a, cur, false)!;
  assert.equal(m.boss, full - 1);
  assert.equal(absorb(b, m, 'sensei').boss, true);
  assert.equal(b.boss!.hp, full - 1);
  // a late, weaker message never brings it back up
  assert.equal(absorb(b, { ...m, boss: full }, 'sensei').boss, false);
  assert.equal(b.boss!.hp, full - 1);
  // the end
  bossRemoteHp(b, 0);
  assert.equal(b.boss!.alive, false);
  assert.equal(b.exitOpen, true);
  const prizes = b.items.filter(i => i.from === 'loot');
  assert.equal(prizes.filter(i => i.own === 'sensei').length, 3);
  assert.equal(prizes.filter(i => i.own === 'yavela').length, 3, 'Yavela has nothing to take from the fallen boss');
  assert.ok(new Set(b.items.map(i => i.id)).size === b.items.length, 'two prizes have the same number');
  // alone, there is only Sensei's
  const solo = createGame(buildLevel(2, 3));
  solo.boss!.started = true; bossRemoteHp(solo, 0);
  assert.equal(solo.items.filter(i => i.from === 'loot').length, 3);
});

test('at the last boss, each has a legendary one to take, with a number of its own', () => {
  const { a } = pair(5, 3);
  bossRemoteHp(a, 0);
  const legend = a.items.filter(i => i.from === 'boss');
  assert.deepEqual(legend.map(i => [i.id, i.own]).sort(), [[LEGENDARY_ID, 'sensei'], [LEGENDARY_ID + 1000, 'yavela']].sort());
});

test('where he is: said in nine numbers, drawn as a ghost eased between messages, and put straight where he is the first time and after a leap', () => {
  const { a } = pair();
  a.player.x = 321.456; a.player.y = 200; a.player.vx = 120; a.player.vy = -80; a.player.facing = -1; a.player.onGround = false; a.player.hatless = true; a.player.dashT = 0.1;
  const s = encodeState(a, true);
  assert.equal(s.length, 9);
  assert.equal(s[0], 321.5);
  const gh = newGhost('sensei', 'Alice');
  assert.equal(gh.has, false);
  hearState(gh, s, 10);
  assert.equal(gh.has, true);
  assert.equal(gh.p.x, 321.5, 'the first message did not put him where he is');
  assert.equal(gh.p.facing, -1);
  assert.equal(gh.p.hatless, true);
  assert.equal(gh.p.onGround, false);
  assert.equal(gh.paused, true);
  assert.equal(gh.p.dashT, 0.1);
  // he runs on: a message later he is 30 px along, and the ghost gets there smoothly, not at once
  hearState(gh, [351.5, 200, 120, 0, 1 | 2 | 16, 0, 0, 0, 0], 10.1);
  stepGhost(gh, 1 / 60, 10.1);
  assert.ok(gh.p.x > 321.5 && gh.p.x < 351.5, `jumped to ${gh.p.x}`);
  for (let i = 0; i < 40; i++) stepGhost(gh, 1 / 60, 10.1);
  assert.ok(Math.abs(gh.p.x - 351.5) < 14, `did not get there: ${gh.p.x}`);
  // a leap (a fall and a new start) is a jump, not a slide across the level
  hearState(gh, [1500, 100, 0, 0, 1 | 2 | 16], 11);
  assert.equal(gh.p.x, 1500);
  // nothing before the first word
  const mute = newGhost('yavela', 'Bob');
  stepGhost(mute, 1 / 60, 1);
  assert.equal(mute.p.x, 0);
  assert.equal(newPlayer(0, 0).x, 0);
});

test('what each says at the door', () => {
  const { a } = pair();
  a.kuchebi = 31; a.gold = 2; a.secrets = 1; a.deaths = 3; a.noCapLost = false;
  assert.deepEqual(tallyOf(a, 91.4, false), { items: 31, gold: 2, secrets: 1, deaths: 3, time: 91, capKept: false, legendary: false, role: 'sensei' });
});
