/**
 * სენსეის კუჭები — the four bosses: each has a pattern, a way to be hurt, and an end.
 *
 *   npx tsx --test src/components/sensei/senseiBosses.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { buildLevel } from './senseiLevels.js';
import { createGame, stepGame, takeEvents, respawn, STEP, DOOR_SHUT_EVERY, PLAYER_W, type Game } from './senseiEngine.js';
import { bossBox, bossRemoteHp, NAZ_GIRL, NAZ_WOLF, LEGENDARY_ID, DYNAMIC_ID, SOUP_SLOTS } from './senseiBosses.js';
import { TS, noInput, type BossId, type GameEvent, type Input } from './senseiTypes.js';

const WORLD: Record<BossId, number> = { soup: 2, guardian: 3, dough: 4, chef: 5, naz: 7 };
const HP: Record<BossId, number> = { soup: 5, guardian: 4, dough: 6, chef: 12, naz: 8 };

/** A fight, begun: he has walked in, the boss has seen him, and nothing has happened since. */
function begin(id: BossId, total = 170): Game {
  const g = createGame(buildLevel(WORLD[id], 3), { baseTotal: total });
  g.player.x = g.boss!.x0 + 5 * TS;
  stepGame(g, noInput());
  return g;
}

/** Step a game with the player who cannot be hurt, put where the test wants him each step. */
function stepGod(g: Game, place?: () => void): void {
  g.player.invuln = 99;
  place?.();
  stepGame(g, noInput());
}

/** Where he waits, out of the way, while the boss does its things. */
function park(g: Game, id: BossId): void {
  const p = g.player;
  p.vx = 0; p.vy = 0; p.onGround = true;
  if (id === 'soup') { p.x = 8 * TS; p.y = 11 * TS - p.h; }
  else { p.x = g.boss!.x0 + 4 * TS; p.y = 13 * TS - p.h; }
}

/** Put him just above the boss's weak spot, falling. */
function dropOn(g: Game): void {
  const box = bossBox(g.boss!)!;
  const p = g.player;
  p.x = box.x + box.w / 2 - p.w / 2; p.y = box.y - 40; p.vx = 0; p.vy = 80; p.onGround = false; p.jumping = false;
}

/** Wait out of the way; when it can be hurt, come down on it once and let the bounce carry him off. */
function strike(g: Game, id: BossId): void {
  const b = g.boss!, p = g.player;
  if (!(b.vulnerable && b.invuln <= 0)) { if (b.invuln <= 0.9) park(g, id); return; }
  const box = bossBox(b)!;
  const falling = p.y + p.h <= box.y - 1 && p.vy > 0 && Math.abs(p.x + p.w / 2 - (box.x + box.w / 2)) < box.w / 2 - 4;
  if (!falling) dropOn(g);
}

interface Fight { events: GameEvent[]; seconds: number; states: string[]; kinds: Set<string>; maxShots: number; maxMinions: number }

/** Fight to the end: wait out of the way, and land on it whenever it can be hurt. */
function fightToTheEnd(g: Game, id: BossId, limit = 240): Fight {
  const b = g.boss!;
  const f: Fight = { events: [], seconds: 0, states: [], kinds: new Set(), maxShots: 0, maxMinions: 0 };
  for (let i = 0; i < limit / STEP && b.alive; i++) {
    stepGod(g, () => strike(g, id));
    f.events.push(...takeEvents(g));
    if (f.states[f.states.length - 1] !== b.state) f.states.push(b.state);
    for (const s of g.shots) f.kinds.add(s.kind);
    f.maxShots = Math.max(f.maxShots, g.shots.length);
    f.maxMinions = Math.max(f.maxMinions, g.enemies.filter(e => e.alive && e.id >= DYNAMIC_ID).length);
    f.seconds = i * STEP;
  }
  return f;
}

const count = (evs: GameEvent[], type: GameEvent['type']) => evs.filter(e => e.type === type).length;

// ── All of them ────────────────────────────────────────────────────────────────

test('the boss wakes only when he walks into the arena, and says so once', () => {
  const g = createGame(buildLevel(3, 3), { baseTotal: 0 });
  for (let i = 0; i < 120; i++) stepGame(g, noInput());
  assert.equal(g.boss!.started, false);
  assert.equal(count(takeEvents(g), 'bossIntro'), 0);
  g.player.x = g.boss!.x0 + 5 * TS;
  for (let i = 0; i < 240; i++) stepGame(g, noInput());
  assert.equal(count(takeEvents(g), 'bossIntro'), 1);
});

test('the door stays shut while the boss stands', () => {
  const g = begin('guardian');
  const ex = g.level.exit!;
  g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h;
  for (let i = 0; i < 20; i++) stepGod(g, () => { g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h; });
  assert.equal(g.status, 'play');
  assert.equal(g.exitOpen, false);
});

for (const id of ['soup', 'guardian', 'dough', 'chef'] as const) {
  test(`${id}: it can be beaten — it falls after exactly ${HP[id]} hits, and the way out opens`, () => {
    const g = begin(id);
    const f = fightToTheEnd(g, id);
    assert.equal(g.boss!.alive, false, `still alive after ${f.seconds.toFixed(0)} s, ${g.boss!.hp} left, in ${g.boss!.state}`);
    assert.equal(count(f.events, 'bossHit'), HP[id]);
    assert.equal(count(f.events, 'bossDie'), 1);
    assert.equal(count(f.events, 'bossPhase'), id === 'chef' ? 2 : 1);
    assert.equal(g.exitOpen, true);
    assert.ok(f.seconds < 200, `took ${f.seconds.toFixed(0)} s`);
    // three golden kuchebi where it fell
    assert.equal(g.items.filter(i => i.gold && !i.taken).length, id === 'chef' ? 4 : 3);
    // and he can walk out
    const ex = g.level.exit!;
    g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h;
    for (let i = 0; i < 30 && g.status === 'play'; i++) stepGod(g, () => { g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h; });
    assert.equal(g.status, 'done');
  });
}

test('landing on one that cannot be hurt just now bounces him off, and nothing is lost', () => {
  for (const id of ['guardian', 'dough', 'chef'] as const) {
    const g = begin(id);
    for (let i = 0; i < 20; i++) stepGod(g, () => park(g, id));
    const b = g.boss!;
    assert.equal(b.vulnerable, false, `${id}: already soft at the start`);
    const hp = b.hp;
    let bounced = false;
    for (let i = 0; i < 60; i++) {
      stepGod(g, () => { if (i === 0) dropOn(g); });
      if (g.player.vy < -200) bounced = true;
    }
    assert.equal(b.hp, hp, `${id}: it was hurt when it should not have been`);
    assert.ok(bounced || b.state !== 'idle', `${id}: he did not bounce`);
  }
});

test('a dash and a spin hurt it too — but only when it can be hurt', () => {
  const g = begin('guardian');
  const b = g.boss!;
  for (let i = 0; i < 20; i++) stepGod(g, () => park(g, 'guardian'));
  // not now
  g.player.x = b.x - 14; g.player.y = b.y + 10; g.player.dashT = 0.2; g.player.facing = 1;
  stepGod(g);
  assert.equal(b.hp, 4, 'a dash hurt it while it was standing');
  // wait until it has run into the wall and is dizzy
  for (let i = 0; i < 20 / STEP && b.state !== 'stun'; i++) stepGod(g, () => park(g, 'guardian'));
  assert.equal(b.state, 'stun');
  g.player.x = b.x - 14; g.player.y = b.y + 10; g.player.dashT = 0.2; g.player.facing = 1; g.player.vx = 400;
  stepGod(g);
  assert.equal(b.hp, 3, 'the dash did not hurt it');
  assert.equal(g.player.dashT, 0, 'the dash went on through it');
  for (let i = 0; i < 25 / STEP && b.state !== 'stun'; i++) stepGod(g, () => park(g, 'guardian'));
  assert.equal(b.state, 'stun');
  b.invuln = 0;
  g.player.x = b.x - 20; g.player.y = b.y - 10; g.player.spinT = 0.4;
  stepGod(g);
  assert.equal(b.hp, 2, 'the spin did not hurt it');
});

test('after a hit it cannot be hit again at once', () => {
  const g = begin('chef');
  const b = g.boss!;
  for (let i = 0; i < 60 / STEP && !b.vulnerable; i++) stepGod(g, () => park(g, 'chef'));
  assert.ok(b.vulnerable);
  for (let i = 0; i < 60 && b.hp === 12; i++) stepGod(g, () => strike(g, 'chef'));
  const hp = b.hp;
  assert.equal(hp, 11);
  for (let i = 0; i < 30; i++) stepGod(g, () => { b.vulnerable = true; dropOn(g); });
  assert.equal(b.hp, hp, 'two hits within the same second');
});

test('dying in the middle of a fight starts the boss again with all of its strength; a boss that has fallen stays fallen', () => {
  const g = begin('dough');
  const b0 = g.boss!;
  for (let i = 0; i < 60 / STEP && !b0.vulnerable; i++) stepGod(g, () => park(g, 'dough'));
  for (let i = 0; i < 60 && b0.hp === 6; i++) stepGod(g, () => strike(g, 'dough'));
  assert.equal(b0.hp, 5);
  g.player.invuln = 0;
  g.status = 'dead'; g.player.alive = false;
  respawn(g);
  assert.equal(g.boss!.hp, 6);
  assert.equal(g.boss!.started, false);

  const done = begin('soup');
  fightToTheEnd(done, 'soup');
  assert.equal(done.boss!.alive, false);
  done.status = 'dead'; done.player.alive = false;
  respawn(done);
  assert.equal(done.boss!.alive, false, 'it came back to life');
  assert.equal(done.exitOpen, true);
  assert.equal(done.items.filter(i => i.gold && !i.taken).length, 3, 'its gold was lost in the respawn');
});

// ── Each in its own way ────────────────────────────────────────────────────────

test('the soup monster rises only in the three gaps, spits, and in its second half the soup rains down', () => {
  const g = begin('soup');
  const b = g.boss!;
  const slots = new Set<number>();
  let spat = 0;
  for (let i = 0; i < 40 / STEP; i++) {
    stepGod(g, () => park(g, 'soup'));
    if (b.state === 'rise') slots.add(Math.round((b.x + b.w / 2) / 8) * 8);
    spat += g.shots.filter(s => s.kind === 'soup').length ? 1 : 0;
  }
  assert.ok(spat > 0, 'it never spat');
  assert.ok(slots.size >= 2, `it rose in only ${slots.size} place(s)`);
  for (const x of slots) assert.ok(SOUP_SLOTS.some(s => Math.abs(s - x) <= 8), `it rose at ${x}, where there is no gap`);
  // hurt it twice more and the rain starts
  b.hp = 2; b.phase = 2;
  const kinds = new Set<string>();
  for (let i = 0; i < 12 / STEP; i++) { stepGod(g, () => park(g, 'soup')); for (const s of g.shots) kinds.add(s.kind); }
  assert.ok(kinds.has('rain'), 'no rain in the second half');
});

test('its head can be stood on only while it is up; underneath it is just soup', () => {
  const g = begin('soup');
  const b = g.boss!;
  for (let i = 0; i < 12 / STEP && b.state !== 'telegraph'; i++) stepGod(g, () => park(g, 'soup'));
  assert.equal(b.state, 'telegraph');
  assert.equal(bossBox(b), null, 'something to hit before it came up');
  for (let i = 0; i < 4 / STEP && b.state !== 'risen'; i++) stepGod(g, () => park(g, 'soup'));
  assert.equal(b.state, 'risen');
  stepGod(g, () => park(g, 'soup'));
  assert.ok(bossBox(b));
  assert.equal(b.vulnerable, true);
});

test('the guardian runs to the wall, the ceiling comes down in pieces with a warning each, and then it is dizzy', () => {
  const g = begin('guardian');
  const b = g.boss!;
  const f: string[] = [];
  let warned = 0, quake = 0;
  for (let i = 0; i < 20 / STEP && b.state !== 'stun'; i++) {
    stepGod(g, () => park(g, 'guardian'));
    if (f[f.length - 1] !== b.state) f.push(b.state);
    warned = Math.max(warned, g.shots.filter(s => s.kind === 'crumb' && (s.delay ?? 0) > 0).length);
    quake += takeEvents(g).filter(e => e.type === 'quake').length;
  }
  assert.deepEqual(f.slice(0, 5), ['idle', 'telegraph', 'charge', 'quake', 'stun']);
  assert.ok(warned >= 3, `only ${warned} warnings`);
  assert.equal(quake, 1);
  assert.ok(b.x <= b.x0 + 2 * TS + 1 || b.x + b.w >= b.x1 - 2 * TS - 1, 'it is not at a wall');
});

test('the guardian can be dodged: standing on a platform, he runs underneath', () => {
  const g = begin('guardian');
  const b = g.boss!;
  const plat = { x: 8 * TS + 10, y: 11 * TS - g.player.h };
  g.player.invuln = 0;
  g.player.hatless = true;       // one more touch would end him
  for (let i = 0; i < 25 / STEP && b.state !== 'stun'; i++) {
    g.player.x = plat.x; g.player.y = plat.y; g.player.vx = 0; g.player.vy = 0; g.player.onGround = true;
    stepGame(g, noInput());
    assert.equal(g.status, 'play', `he was caught on the platform in state ${b.state}`);
  }
});

test('the king hops to where he is, shakes the floor both ways, and is dazed; he throws three balls and calls two helpers', () => {
  const g = begin('dough');
  const b = g.boss!;
  const seen = new Set<string>();
  let wavesLeft = 0, wavesRight = 0, balls = 0, helpers = 0;
  for (let i = 0; i < 40 / STEP; i++) {
    stepGod(g, () => park(g, 'dough'));
    seen.add(b.state);
    for (const s of g.shots) { if (s.kind === 'wave') { if (s.vx < 0) wavesLeft++; else wavesRight++; } }
    balls = Math.max(balls, g.shots.filter(s => s.kind === 'dough').length);
    helpers = Math.max(helpers, g.enemies.filter(e => e.alive && e.id >= DYNAMIC_ID).length);
  }
  for (const s of ['hop', 'air', 'dazed', 'throw', 'summon', 'tired']) assert.ok(seen.has(s), `never ${s}`);
  assert.ok(wavesLeft > 0 && wavesRight > 0, 'the waves did not go both ways');
  assert.ok(balls >= 1);
  assert.ok(helpers >= 2 && helpers <= 3, `${helpers} helpers at once`);
});

test('the chef dives where he stands, and then sits tired on the floor for a moment', () => {
  const g = begin('chef');
  const b = g.boss!;
  const seen: string[] = [];
  let flames = 0, ring = 0, helpers = 0;
  b.hp = 6; b.phase = 2;
  for (let i = 0; i < 40 / STEP; i++) {
    stepGod(g, () => park(g, 'chef'));
    if (seen[seen.length - 1] !== b.state) seen.push(b.state);
    flames = Math.max(flames, g.shots.filter(s => s.kind === 'flame').length);
    helpers = Math.max(helpers, g.enemies.filter(e => e.alive && e.id >= DYNAMIC_ID).length);
  }
  assert.ok(seen.includes('dive') && seen.includes('fall') && seen.includes('tired') && seen.includes('rise'), seen.join(' '));
  assert.ok(flames >= 3, 'no pillars of fire in the second half');
  assert.ok(helpers >= 1);
  b.hp = 3; b.phase = 3;
  for (let i = 0; i < 40 / STEP; i++) {
    stepGod(g, () => park(g, 'chef'));
    ring = Math.max(ring, g.shots.filter(s => s.kind === 'pin' && s.g === 0).length);
  }
  assert.ok(ring >= 8, 'no ring of rolling pins in the last part');
});

test('a flame warns before it burns, and does not hurt while it warns', () => {
  const g = begin('chef');
  const b = g.boss!;
  b.hp = 6; b.phase = 2;
  g.player.invuln = 0;
  let sawWarning = false;
  for (let i = 0; i < 30 / STEP && !sawWarning; i++) {
    g.player.invuln = 0;
    stepGame(g, noInput());
    const w = g.shots.find(s => s.kind === 'flame' && (s.delay ?? 0) > 0);
    if (w) { sawWarning = true; g.player.x = w.x; g.player.y = w.y + 60; stepGame(g, noInput()); assert.equal(g.player.hatless, false, 'it burnt him while it was only a warning'); }
    g.player.x = b.x0 + 4 * TS; g.player.y = 13 * TS - g.player.h;
  }
  assert.ok(sawWarning, 'no warning');
});

test('the last boss leaves the legendary kuchi, and eating it is worth twenty-five', () => {
  const g = begin('chef');
  fightToTheEnd(g, 'chef');
  const it = g.items.find(i => i.id === LEGENDARY_ID)!;
  assert.ok(it && it.from === 'boss' && !it.taken);
  g.player.x = it.x - g.player.w / 2; g.player.y = it.y - g.player.h / 2;
  const k0 = g.kuchebi;
  stepGod(g, () => { g.player.x = it.x - g.player.w / 2; g.player.y = it.y - g.player.h / 2; });
  assert.equal(g.kuchebi - k0, 25);
  assert.ok(g.taken.has(LEGENDARY_ID));
});

// ── The door ─────────────────────────────────────────────────────────────────────

test('a door that is shut says so when he comes to it — once, then it keeps quiet for a while — and an open one just ends the level', () => {
  // A door that does nothing looks like a game that is broken: somebody stood at the soup monster's door and wrote that it would not open.
  const g = begin('soup');
  const ex = g.level.exit!;
  const at = () => { g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h; g.player.vx = 0; g.player.vy = 0; };
  let said = 0, who: unknown = null;
  const run = (secs: number) => {
    for (let i = 0; i < secs / STEP; i++) { stepGod(g, at); for (const e of takeEvents(g)) if (e.type === 'doorShut') { said++; who = e.boss; } }
  };
  run(1);
  assert.equal(said, 1, 'the shut door did not say anything');
  assert.equal(who, 'soup', 'and it did not say who keeps it');
  run(DOOR_SHUT_EVERY - 2);
  assert.equal(said, 1, 'it says it again and again while he stands there');
  run(4);
  assert.equal(said, 2, 'it never says it again');
  assert.equal(g.status, 'play');
  // beat the one who keeps it: no more words, and the level ends
  g.boss!.alive = false; g.exitOpen = true;
  run(1);
  assert.equal(g.status, 'done');
  assert.equal(said, 2);
});

test('the door of every arena says who keeps it', () => {
  for (const id of ['soup', 'guardian', 'dough', 'chef', 'naz'] as const) {
    const g = begin(id);
    const ex = g.level.exit!;
    g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h;
    let who: unknown = 'nobody';
    for (let i = 0; i < 0.5 / STEP; i++) { stepGod(g, () => { g.player.x = ex.x * TS; g.player.y = (ex.y + 1) * TS - g.player.h; }); for (const e of takeEvents(g)) if (e.type === 'doorShut') who = e.boss; }
    assert.equal(who, id, `${id}'s door`);
  }
});

// ── On his own two feet ──────────────────────────────────────────────────────────

/**
 * What a person does, and nothing else: runs, jumps, and walks off an island's edge onto the head when it comes up. No
 * teleporting. (The monster's shots are not feared — the cap is there for that — only the soup is.)
 */
function soupWalker(g: Game): () => Input {
  const ISL = [[7, 12], [16, 21], [25, 30], [34, 37]].map(([a, z]) => ({ x0: a! * TS, x1: (z! + 1) * TS }));
  const PLAT = [{ x0: 0, x1: 6 * TS }, ...ISL, { x0: 38 * TS, x1: 44 * TS }];     // the left shore, four islands, the right shore
  let drop = 0, air = 0;
  const platOf = () => { const p = g.player; if (!p.onGround) return -1; for (let i = 0; i < PLAT.length; i++) if (p.x + p.w > PLAT[i]!.x0 && p.x < PLAT[i]!.x1) return i; return -1; };
  return () => {
    const inp = noInput();
    const p = g.player, b = g.boss!;
    const cx = p.x + p.w / 2;
    const cur = platOf();
    if (p.onGround) { drop = 0; if (cur >= 0) air = 0; }
    if (!b.alive) {
      const door = g.level.exit!.x * TS + TS / 2;
      inp.right = door > cx + 2; inp.left = door < cx - 2;
      if (cur >= 0 && cur < 5 && cx + p.w / 2 >= PLAT[cur]!.x1 - 5) inp.jump = true;
      if (!p.onGround && p.vy < 0) inp.jump = true;
      return inp;
    }
    if (!p.onGround && drop !== 0) { if (drop > 0) inp.right = true; else inp.left = true; inp.jump = p.vy < 0; return inp; }
    if (!p.onGround && air !== 0) { if (air > 0) inp.right = true; else inp.left = true; inp.jump = p.vy < 0; return inp; }
    if (cur < 0) return inp;
    const exploitable = b.state === 'risen' && b.vulnerable && b.invuln <= 0;
    let target = -1, dir: 1 | -1 = 1;
    if (exploitable) {
      const leftP = b.last + 1, rightP = b.last + 2;
      target = cur === leftP || cur === rightP ? cur : Math.abs(cur - leftP) <= Math.abs(cur - rightP) ? leftP : rightP;
      dir = target === leftP ? 1 : -1;
      if (cur === target) {
        if (dir > 0) inp.right = true; else inp.left = true;
        const edge = dir > 0 ? PLAT[cur]!.x1 : PLAT[cur]!.x0;
        if ((dir > 0 && cx - 2 > edge - PLAYER_W / 2 - 1) || (dir < 0 && cx + 2 < edge + PLAYER_W / 2 + 1)) drop = dir;
        return inp;
      }
    } else if (cur === 0) { target = 1; dir = 1; }
    else if (cur === 5) { target = 4; dir = -1; }
    else return inp;
    const d = target > cur ? 1 : -1;
    if (d > 0) inp.right = true; else inp.left = true;
    const edge = d > 0 ? PLAT[cur]!.x1 : PLAT[cur]!.x0;
    const front = d > 0 ? cx + p.w / 2 : cx - p.w / 2;
    if (d > 0 ? front >= edge - 6 : front <= edge + 6) { inp.jump = true; air = d; }
    return inp;
  };
}

test('soup: a person who only runs and jumps can cross the lake, beat the monster and walk to the door', () => {
  const g = createGame(buildLevel(2, 3), { baseTotal: 170 });
  const walker = soupWalker(g);
  let hits = 0;
  for (let i = 0; i < 180 / STEP && g.status !== 'done'; i++) {
    if (g.status === 'dead') assert.fail(`he fell into the soup after ${(i * STEP).toFixed(0)} s`);
    g.player.invuln = Math.max(g.player.invuln, 0.3);
    stepGame(g, walker());
    for (const e of takeEvents(g)) if (e.type === 'bossHit') hits++;
  }
  assert.equal(g.status, 'done', `still at it: boss ${g.boss!.alive ? 'alive' : 'fallen'} (hp ${g.boss!.hp}), at ${Math.round(g.player.x)},${Math.round(g.player.y)}`);
  assert.equal(hits, 5);
  assert.equal(g.exitOpen, true);
});

test('the other arenas: once the boss is down the door is a walk away', () => {
  for (const id of ['guardian', 'dough', 'chef', 'naz'] as const) {
    const g = createGame(buildLevel(WORLD[id], 3), { baseTotal: 170 });
    g.boss!.alive = false; g.boss!.harmless = true; g.exitOpen = true;
    const inp = noInput(); inp.right = true;
    for (let i = 0; i < 30 / STEP && g.status === 'play'; i++) { g.player.invuln = 99; stepGame(g, inp); }
    assert.equal(g.status, 'done', `${id}: he could not walk to the door (stopped at ${Math.round(g.player.x)})`);
  }
});

// ── Naz, and the wolf ──────────────────────────────────────────────────────────

/** Hit her once, whatever she is doing, the way a head from above does. */
function hitNaz(g: Game): void {
  const b = g.boss!;
  // where she began, clear of every platform, so that the jump lands on her and not on a ledge
  b.x = b.x1 - 7 * TS - b.w;
  b.state = 'tired'; b.t = 0; b.vulnerable = true; b.invuln = 0; b.harmless = true;
  const box = bossBox(b)!, p = g.player;
  p.x = box.x + box.w / 2 - p.w / 2; p.y = box.y - 40; p.vx = 0; p.vy = 80; p.onGround = false; p.jumping = false;
  const hp = b.hp;
  for (let i = 0; i < 300 && b.hp === hp; i++) { p.invuln = 99; b.state = 'tired'; b.t = 0; stepGame(g, noInput()); }
  assert.equal(b.hp, hp - 1, 'the jump did not land');
}

test('naz begins as a girl who throws her shoes and runs across the hall — and each of them is a warning first', () => {
  const g = begin('naz');
  const b = g.boss!;
  assert.equal(b.w, NAZ_GIRL.w); assert.equal(b.h, NAZ_GIRL.h);
  const states: string[] = [], kinds = new Set<string>();
  let longestWind = 0;
  for (let i = 0; i < 25 / STEP; i++) {
    stepGod(g, () => park(g, 'naz'));
    if (states[states.length - 1] !== b.state) states.push(b.state);
    for (const s of g.shots) kinds.add(s.kind);
    if (b.state === 'dashwind') longestWind = Math.max(longestWind, b.t);
    assert.equal(b.phase, 1);
  }
  assert.ok(kinds.has('shoe'), 'she threw nothing');
  for (let i = 1; i < states.length; i++) if (states[i] === 'dash') assert.equal(states[i - 1], 'dashwind', 'she ran without a warning');
  assert.ok(states.includes('tired'), 'she never tired');
  assert.ok(longestWind >= 0.8, `the warning before a dash lasts only ${longestWind.toFixed(2)} s`);
  assert.ok(g.shots.every(s => s.kind !== 'howl'), 'the girl howled');
});

test('she can be hurt only when she is tired, and then she cannot hurt anyone', () => {
  const g = begin('naz');
  const b = g.boss!;
  const seen = new Set<string>();
  for (let i = 0; i < 70 / STEP && b.alive; i++) {
    stepGod(g, () => strike(g, 'naz'));
    if (b.vulnerable) { seen.add(b.state); assert.ok(b.harmless, `${b.state}: she is open and dangerous at once`); }
    if (b.state === 'transform') assert.ok(!b.vulnerable && b.harmless, 'she can be hurt while she turns');
  }
  for (const st of seen) assert.ok(['tired', 'dazed', 'hoarse'].includes(st), `${st} is not a moment to hit her`);
  assert.ok(seen.size > 0);
});

test('at half her strength she shouts, turns into a wolf — bigger, lower, safe while she turns — and does not turn back', () => {
  const g = begin('naz');
  const b = g.boss!;
  for (let i = 0; i < 4; i++) { hitNaz(g); g.player.invuln = 99; for (let k = 0; k < 90 && b.invuln > 0; k++) stepGod(g, () => park(g, 'naz')); }
  assert.equal(b.hp, 4, 'four hits take half');
  assert.equal(b.phase, 2);
  assert.equal(b.state, 'transform');
  const evs = takeEvents(g);
  assert.equal(evs.filter(e => e.type === 'bossPhase' && e.phase === 2).length, 1);
  assert.ok(evs.some(e => e.type === 'bossShout' && e.boss === 'naz'), 'no scream');
  // while she turns: still a girl until the middle, harmless, and nothing can land on her
  assert.ok(b.harmless && !b.vulnerable);
  let wolfAt = -1;
  for (let i = 0; i < 2.3 / STEP; i++) {
    stepGod(g, () => park(g, 'naz'));
    if (b.state === 'transform') { assert.ok(!b.vulnerable); if (wolfAt < 0 && b.w === NAZ_WOLF.w) wolfAt = b.t; }
    assert.equal(b.y + b.h, b.floorY, 'she is not standing on the floor');
  }
  assert.ok(wolfAt >= 0.85 && wolfAt <= 1.0, `she turned at ${wolfAt.toFixed(2)} s`);
  assert.equal(b.h, NAZ_WOLF.h);
  assert.notEqual(b.state, 'transform');
  assert.equal(b.phase, 2);
  // inside the walls still
  assert.ok(b.x >= b.x0 + 2 * TS - 1 && b.x + b.w <= b.x1 - 2 * TS + 1);
});

test('the wolf pounces, howls and runs — with a warning each — and is open to a jump after every one of them', () => {
  const g = begin('naz');
  const b = g.boss!;
  b.hp = 4; b.phase = 2; b.w = NAZ_WOLF.w; b.h = NAZ_WOLF.h; b.y = b.floorY - b.h; b.state = 'idle'; b.t = 0;
  const states: string[] = [], kinds = new Set<string>();
  let shouts = 0, windMin = 9, crouchMin = 9;
  for (let i = 0; i < 50 / STEP; i++) {
    stepGod(g, () => park(g, 'naz'));
    if (states[states.length - 1] !== b.state) { states.push(b.state); }
    for (const s of g.shots) kinds.add(s.kind);
    shouts += takeEvents(g).filter(e => e.type === 'bossShout').length;
    if (b.state === 'dashwind') windMin = Math.min(windMin, 0.65 - b.t);
    if (b.state === 'crouch') crouchMin = Math.min(crouchMin, 0.65 - b.t);
  }
  for (const want of ['crouch', 'air', 'dazed', 'howl', 'hoarse', 'dashwind', 'dash', 'tired']) assert.ok(states.includes(want), `the wolf never ${want}ed (${states.join(' ')})`);
  assert.ok(kinds.has('howl') && kinds.has('wave'), `shots: ${[...kinds].join(' ')}`);
  assert.ok(shouts >= 2, 'the howl is silent');
  for (let i = 1; i < states.length; i++) {
    if (states[i] === 'dash') assert.equal(states[i - 1], 'dashwind');
    if (states[i] === 'air') assert.equal(states[i - 1], 'crouch');
    if (states[i] === 'dazed') assert.equal(states[i - 1], 'air');
    if (states[i] === 'hoarse') assert.equal(states[i - 1], 'howl');
  }
});

test('the wolf stays inside the hall and never leaves the floor except in a pounce', () => {
  const g = begin('naz');
  const b = g.boss!;
  b.hp = 4; b.phase = 2; b.w = NAZ_WOLF.w; b.h = NAZ_WOLF.h; b.y = b.floorY - b.h; b.state = 'idle'; b.t = 0;
  for (let i = 0; i < 60 / STEP; i++) {
    stepGod(g, () => park(g, 'naz'));
    assert.ok(b.x >= b.x0 && b.x + b.w <= b.x1, `she is out of the hall at ${Math.round(b.x)}`);
    if (b.state !== 'air') assert.ok(Math.abs(b.y + b.h - b.floorY) < 1, `${b.state}: she floats`);
    assert.ok(b.y + b.h <= b.floorY + 1, 'she is under the floor');
  }
});

test('the whole fight is winnable: eight jumps on her head, and it ends with the door open and a reward', () => {
  const g = begin('naz');
  const f = fightToTheEnd(g, 'naz', 300);
  assert.ok(!g.boss!.alive, `still alive after ${f.seconds.toFixed(0)} s: hp ${g.boss!.hp}`);
  assert.equal(count(f.events, 'bossHit'), 8);
  assert.equal(count(f.events, 'bossPhase'), 1);
  assert.equal(count(f.events, 'bossDie'), 1);
  assert.ok(f.events.findIndex(e => e.type === 'bossShout') < f.events.findIndex(e => e.type === 'bossDie'));
  assert.ok(f.states.includes('transform') && f.states.includes('crouch') && f.states.includes('throw'));
  assert.equal(g.exitOpen, true);
  assert.ok(g.items.filter(i => i.from === 'loot').length >= 3, 'no reward');
  assert.ok(f.seconds < 120, `a fight that takes ${f.seconds.toFixed(0)} s is too long for a phone`);
});

test('a boss hurt by the other player drops here too, and her turning is not skipped', () => {
  const g = begin('naz');
  stepGod(g, () => park(g, 'naz'));
  bossRemoteHp(g, 3);
  assert.equal(g.boss!.hp, 3);
  assert.equal(g.boss!.phase, 2);
  assert.ok(['transform', 'idle', 'recover'].includes(g.boss!.state));
});
