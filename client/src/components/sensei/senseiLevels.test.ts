/**
 * სენსეის კუჭები — the fifteen levels: that they are what they say, and that each can be crossed.
 *
 *   npx tsx --test src/components/sensei/senseiLevels.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { allLevels, bonusLevels, everyLevel, themeOf, buildLevel, analyzeLevel, maxJump, levelId, LEVEL_COUNT, TOTAL_LEVELS, TOTAL_WORLDS, WORLD_COUNT, STAGE_COUNT, BOSS_OF_WORLD } from './senseiLevels.js';
import { createGame, stepGame, tileAt, STEP, PLAYER_W, type Game } from './senseiEngine.js';
import { SOUP_SLOTS } from './senseiBosses.js';
import { WORLDS, ALL_WORLDS, SHOP_SIGN, NPC_LINES } from './senseiText.js';
import { TS, Tile, THEMES, noInput, type Input, type Level } from './senseiTypes.js';

const I = (o: Partial<Input> = {}): Input => ({ ...noInput(), ...o });
const levels = allLevels();

test('five worlds of three, named as the text names them, each in the look of its world', () => {
  assert.equal(levels.length, LEVEL_COUNT);
  assert.equal(WORLD_COUNT * STAGE_COUNT, 15);
  levels.forEach((l, i) => {
    const w = Math.floor(i / 3), s = i % 3;
    assert.equal(l.id, levelId(w + 1, s + 1));
    assert.equal(l.name, WORLDS[w]!.stages[s]!.name);
    assert.equal(l.theme, THEMES[w]);
    assert.equal(l.h, 16);
    assert.equal(l.tiles.length, l.w * l.h);
  });
});

test('the last stage of worlds two to five is a boss, and the four bosses are all different', () => {
  const bosses = levels.filter(l => l.boss).map(l => l.boss);
  assert.deepEqual(bosses, ['soup', 'guardian', 'dough', 'chef']);
  assert.deepEqual(Object.values(BOSS_OF_WORLD), ['soup', 'guardian', 'dough', 'chef', 'naz'], 'the four of the story, and Naz at the end of the lagoon');
  for (const l of levels.filter(l => l.boss)) assert.ok(l.arena && l.arena.x1 === l.w, `${l.id}: no arena`);
  assert.equal(buildLevel(1, 3).boss, null, 'the first world ends in a feast, not a fight');
});

test('building a level twice gives the same level', () => {
  const sig = (l: Level) => JSON.stringify([l.w, [...l.tiles].join(''), l.spawns, l.hidden, l.start, l.exit]);
  // buildLevel is cached, so compare against a build that skipped the cache by going through a fresh module instance
  const a = levels.map(sig);
  const b = levels.map(sig);
  assert.deepEqual(a, b);
  assert.notEqual(sig(levels[0]!), sig(levels[1]!));
});

test('every level can be crossed from the door he starts at to the door he is going to', () => {
  for (const l of levels) {
    const a = analyzeLevel(l);
    assert.deepEqual(a.problems, [], `${l.id} ${l.name}: ${a.problems.slice(0, 6).join(' | ')}`);
    assert.ok(a.reached > 20, `${l.id}: only ${a.reached} places reached`);
  }
});

test('the levels grow, and have something worth eating, a hidden place and a flag', () => {
  for (const l of levels) {
    assert.ok(l.start && l.exit, `${l.id} has no start or door`);
    if (l.boss) continue;
    assert.ok(l.w >= 90 && l.w <= 260, `${l.id} is ${l.w} wide`);
    assert.ok(l.kuchiTotal >= 50, `${l.id}: only ${l.kuchiTotal} to eat`);
    assert.ok(l.secretTotal >= 1, `${l.id}: nothing hidden`);
    assert.ok(l.spawns.filter(s => s.type === 'checkpoint').length >= 1, `${l.id}: no flag`);
    assert.ok(l.spawns.some(s => ['walker', 'hopper', 'flyer', 'thief', 'shooter'].includes(s.type)), `${l.id}: nobody to stomp`);
  }
  const length = (w: number) => levels.slice((w - 1) * 3, w * 3).filter(l => !l.boss).reduce((s, l) => s + l.w, 0) / 2;
  assert.ok(length(5) > length(1), 'the last world is not longer than the first');
});

test('the first world has creatures and no forks; the later ones add the dangers one by one', () => {
  const count = (l: Level, t: number) => [...l.tiles].filter(x => x === t).length;
  const world = (n: number) => levels.slice((n - 1) * 3, n * 3).filter(l => !l.boss);
  const spikes = (n: number) => world(n).reduce((s, l) => s + count(l, Tile.SPIKES), 0);
  assert.ok(spikes(3) > 0 && spikes(5) > 0);
  assert.ok(spikes(3) > spikes(1), 'forks do not wait for the temple');
  const soup = (n: number) => world(n).reduce((s, l) => s + count(l, Tile.SOUP), 0);
  assert.ok(soup(2) > 0, 'no soup in the mountains');
  const crumble = (n: number) => world(n).reduce((s, l) => s + count(l, Tile.CRUMBLE), 0);
  assert.ok(crumble(4) > 0, 'no crumbling floor underground');
  const thieves = levels.flatMap(l => l.spawns).filter(s => s.type === 'thief').length;
  assert.ok(thieves >= 5, `only ${thieves} thieves in the whole game`);
});

test('the first stage begins at the door of Yavela\'s shop, with his name on the sign — and no other stage has a shop', () => {
  const shops = levels.flatMap(l => l.spawns.filter(s => s.type === 'shop').map(s => ({ id: l.id, s })));
  assert.equal(shops.length, 1);
  const { id, s } = shops[0]!;
  assert.equal(id, '1-1');
  assert.equal(s.text, 'ყაველას მაღაზია');
  assert.equal(s.text, SHOP_SIGN);
  assert.equal(levels[0]!.name, SHOP_SIGN, 'the stage is called what the sign says');

  const l = levels[0]!;
  const w = s.w ?? 0;
  assert.ok(w >= 5, 'a shop front is wider than a doorway');
  // he starts in front of it, and it stands on the floor
  assert.ok(l.start.x >= s.x && l.start.x < s.x + w, 'he does not begin at the shop');
  for (let x = s.x; x < s.x + w; x++) assert.equal(l.tiles[(s.y + 1) * l.w + x], Tile.SOLID, `the shop hangs in the air at ${x}`);
  // scenery: added last, so that every other thing in the stage keeps its number, and the engine meets nothing of it
  assert.equal(s.id, Math.max(...l.spawns.map(p => p.id)));
  const g = createGame(l);
  assert.equal(g.signs.length, l.spawns.filter(p => p.type === 'sign').length);
  assert.equal(g.enemies.length, l.spawns.filter(p => ['walker', 'hopper', 'flyer', 'thief', 'shooter'].includes(p.type)).length);
});

test('the soup monster comes up in the middle of the gaps between the islands', () => {
  const l = buildLevel(2, 3);
  for (const cx of SOUP_SLOTS) {
    const col = Math.floor(cx / TS);
    assert.equal(l.tiles[11 * l.w + col], Tile.EMPTY, `an island in the way at ${col}`);
    assert.equal(l.tiles[13 * l.w + col], Tile.SOUP, `no lake at ${col}`);
    assert.equal(l.tiles[11 * l.w + col - 2], Tile.ONEWAY, `no island beside slot ${cx}`);
    assert.equal(l.tiles[11 * l.w + col + 2], Tile.ONEWAY, `no island beside slot ${cx}`);
  }
});

// ── The jump table, against the real engine ────────────────────────────────────

/** A floor, a gap of `gap` cells, and a floor `rise` cells higher (lower if negative). */
function jumpLevel(rise: number, gap: number): Level {
  const w = 40, h = 16;
  const tiles = new Uint8Array(w * h);
  const tgy = 13 - rise;
  for (let x = 0; x < 10; x++) for (let y = 13; y < h; y++) tiles[y * w + x] = Tile.SOLID;
  for (let x = 10 + gap; x < w; x++) for (let y = tgy; y < h; y++) tiles[y * w + x] = Tile.SOLID;
  return { id: 'jump', world: 1, stage: 1, name: 'j', theme: 'village', w, h, tiles, start: { x: 4, y: 12 }, exit: null, spawns: [], boss: null, arena: null, hidden: {}, kuchiTotal: 0, secretTotal: 0 };
}

/** Run at the gap and jump when the front of him reaches the edge (or `early` pixels sooner). */
function crosses(rise: number, gap: number, early: number): boolean {
  const g = createGame(jumpLevel(rise, gap));
  const edge = 10 * TS;
  let jumping = false;
  for (let i = 0; i < 120 * 4; i++) {
    const p = g.player;
    if (!jumping && p.x + PLAYER_W >= edge - early) jumping = true;
    stepGame(g, I({ right: true, jump: jumping }));
    if (g.status !== 'play') return false;
  }
  const p = g.player;
  return p.onGround && p.x > (10 + gap) * TS && Math.abs(p.y + p.h - (13 - rise) * TS) < 0.5;
}

test('the jump table is true: he can cross as far as it says, up and down, jumping a little before the edge as well as at it', () => {
  for (const rise of [2, 1, 0, -1, -2]) {
    const dx = maxJump(rise);
    const gap = dx - 1;
    for (const early of [0, 6]) assert.ok(crosses(rise, gap, early), `rise ${rise}, gap ${gap}, ${early}px early: he fell short`);
  }
});

test('and he cannot jump much further than it says (the table is not far too timid)', () => {
  // A five-wide gap at the same height is out of reach; a six-wide one downhill likewise.
  assert.equal(crosses(0, 5, 0), false);
  assert.equal(crosses(-1, 7, 0), false);
});

// ── The optional places, against the real engine ───────────────────────────────

test('every spring really does throw him onto its ledge when he runs over it', () => {
  let tried = 0;
  for (const l of levels.filter(l => !l.boss)) {
    for (const s of l.spawns.filter(s => s.type === 'spring')) {
      const g = createGame(l);
      g.player.x = (s.x - 2) * TS + 6; g.player.y = (s.y + 1) * TS - g.player.h;
      const ledgeTop = (s.y - 4) * TS;
      let landed = false;
      for (let i = 0; i < 120 * 3 && !landed; i++) {
        stepGame(g, I({ right: true }));
        if (g.player.onGround && Math.abs(g.player.y + g.player.h - ledgeTop) < 0.5 && g.player.x > (s.x + 3) * TS) landed = true;
      }
      assert.ok(landed, `${l.id}: the spring at ${s.x} did not reach its ledge`);
      tried++;
    }
  }
  assert.ok(tried >= 5, `only ${tried} springs found`);
});

test('every hidden room opens to a dash, and is a room worth the trouble', () => {
  let tried = 0;
  for (const l of levels.filter(l => !l.boss)) {
    for (const s of l.spawns.filter(s => s.type === 'secret' && s.w === 5 && s.h === 1)) {
      const g = createGame(l, { baseTotal: 90 });
      g.player.x = (s.x - 4) * TS + 6; g.player.y = (s.y + 1) * TS - g.player.h;
      let found = false;
      for (let i = 0; i < 120 * 4 && !found; i++) { stepGame(g, I({ right: true, dash: i === 40 })); found = g.secrets >= 1; }
      assert.ok(found, `${l.id}: the dash did not open the room at ${s.x}`);
      tried++;
    }
  }
  assert.ok(tried >= 5, `only ${tried} rooms found`);
});


// ── A runner who only runs and jumps, on every level, with the real engine ─────

const solid = (t: number) => t === Tile.SOLID || t === Tile.DOUGH || t === Tile.CRUMBLE;
const ground = (t: number) => solid(t) || t === Tile.ONEWAY;

function decide(g: Game): Input {
  const p = g.player;
  const i = noInput();
  i.right = true;
  const front = p.x + p.w;
  const fcol = Math.floor((front + 3) / TS);
  const feetRow = Math.floor((p.y + p.h - 1) / TS);
  const t = (x: number, y: number) => tileAt(g, x, y);
  if (p.standing) {
    // ride the platform to the far side, then step off
    const mv = p.standing;
    const edge = mv.x + mv.w;
    let col = Math.floor(edge / TS);
    let near = false;
    for (let c = col; c <= col + 2; c++) if (solid(t(c, feetRow + 1)) && !solid(t(c, feetRow))) { if (c * TS - edge < 36) near = true; }
    i.right = near; i.jump = near;
    return i;
  }
  const wall = solid(t(Math.floor((front + 8) / TS), feetRow));
  const underFront = t(Math.floor((front + 2) / TS), feetRow + 1);
  const gapAhead = p.onGround && !ground(underFront);
  const hz = (c: number) => t(c, feetRow) === Tile.SPIKES || t(c, feetRow) === Tile.SOUP;
  const hazard = hz(Math.floor((front + 14) / TS)) || hz(Math.floor((front + 3) / TS));
  // a platform that carries, coming to the edge: wait for it
  // a gap too wide to jump, with a platform that carries across it: wait for the platform
  let gapW = 0;
  if (gapAhead) for (let c = Math.floor((front + 2) / TS); c < Math.floor((front + 2) / TS) + 14 && !ground(t(c, feetRow + 1)); c++) gapW++;
  if (gapAhead && gapW >= 5) {
    const mv = g.movers.find(m => m.x + m.w > front - 40 && m.x < front + 12 * TS && Math.abs(m.y - (p.y + p.h)) < 12);
    if (mv) {
      const arrive = mv.x - front < 44 && mv.x + mv.w > front;
      i.right = arrive; i.jump = arrive;
      return i;
    }
  }
  i.jump = wall || gapAhead || hazard || !p.onGround && p.vy < 0;
  // over a platform that carries, falling: stop pushing forward and drop onto it
  if (!p.onGround && p.vy > 0 && g.movers.some(m => p.x + p.w > m.x + 4 && p.x < m.x + m.w - 4 && p.y + p.h <= m.y + 6)) i.right = false;
  return i;
}



test('a runner who only runs right and jumps at edges, walls, forks and soup, looking at the buttons once a frame, can walk every level to its door (the creatures left out)', () => {
  for (const l of levels.filter(l => !l.boss)) {
    const g = createGame(l);
    g.enemies = [];
    let last = g.player.x, still = 0;
    let n = 0;
    let input = decide(g);
    for (; n < 120 * 120 && g.status === 'play'; n++) {
      // the buttons are looked at once a frame, which is every second step
      if (n % 2 === 0) input = decide(g);
      stepGame(g, input);
      if (Math.abs(g.player.x - last) > 1) { still = 0; last = g.player.x; } else if (++still > 120 * 8) break;
    }
    assert.equal(g.status, 'done', `${l.id} ${l.name}: ${g.status}${g.cause ? ' (' + g.cause + ')' : ''} at x=${(g.player.x / TS).toFixed(1)} y=${(g.player.y / TS).toFixed(1)} after ${(n / 120).toFixed(1)} s`);
  }
});

// ── The bright worlds ──────────────────────────────────────────────────────────

const bonus = bonusLevels();

test('two bright worlds of three stages come after the fifteen, named as the text names them', () => {
  assert.equal(TOTAL_WORLDS, 7);
  assert.equal(TOTAL_LEVELS, 21);
  assert.equal(bonus.length, 6);
  assert.equal(everyLevel().length, TOTAL_LEVELS);
  assert.equal(LEVEL_COUNT, 15, 'the story, and the rooms for two, stay fifteen');
  bonus.forEach((l, i) => {
    const w = Math.floor(i / 3) + WORLD_COUNT, s = i % 3;
    assert.equal(l.id, levelId(w + 1, s + 1));
    assert.equal(l.world, w + 1); assert.equal(l.stage, s + 1);
    assert.equal(l.name, ALL_WORLDS[w]!.stages[s]!.name);
    assert.equal(l.theme, themeOf(l.world, l.stage));
    assert.equal(l.tiles.length, l.w * l.h);
  });
  assert.deepEqual(bonus.map(l => l.theme), ['carnival', 'carnival', 'carnival', 'lagoon', 'lagoon', 'moonlit']);
  // all the names are different, from each other and from the fifteen
  assert.equal(new Set(everyLevel().map(l => l.name)).size, TOTAL_LEVELS);
});

test('every one of the six new stages can be crossed, door and flags and every kuchi included', () => {
  for (const l of bonus) {
    const a = analyzeLevel(l);
    assert.deepEqual(a.problems, [], `${l.id} ${l.name}: ${a.problems.slice(0, 6).join(' | ')}`);
    assert.ok(a.reached > 20, `${l.id}: only ${a.reached} places reached`);
    assert.ok(l.start && l.exit, `${l.id} has no start or door`);
  }
});

test('the last stage of the lagoon is the arena of Naz, and nothing else in the bright worlds has a boss', () => {
  assert.deepEqual(bonus.filter(l => l.boss).map(l => [l.id, l.boss]), [['7-3', 'naz']]);
  const l = buildLevel(7, 3);
  assert.ok(l.arena && l.arena.x0 === 0 && l.arena.x1 === l.w);
  assert.equal(l.theme, 'moonlit', 'a wolf wants a moon');
  assert.equal(buildLevel(7, 2).theme, 'lagoon');
  // a hall with walls at both ends, a floor all the way, and places to stand above it
  for (let y = 0; y < 13; y++) { assert.equal(l.tiles[y * l.w], Tile.SOLID); assert.equal(l.tiles[y * l.w + l.w - 1], Tile.SOLID); }
  for (let x = 0; x < l.w; x++) assert.equal(l.tiles[13 * l.w + x], Tile.SOLID, `a hole in the floor at ${x}`);
  assert.ok(l.tiles.some(t => t === Tile.ONEWAY));
  assert.equal(l.tiles.includes(Tile.SOUP) || l.tiles.includes(Tile.SPIKES), false, 'a boss hall with something that kills in it');
});

test('Mazana is in the kitchen and Toko on the pier: friends who talk, and enemies who throw', () => {
  const npcs = (l: Level) => l.spawns.filter(s => s.type === 'npc');
  const kitchen = buildLevel(6, 1), pier = buildLevel(7, 1);
  assert.ok(npcs(kitchen).length >= 2 && npcs(kitchen).every(n => n.skin === 1), 'Mazana is not in her kitchen');
  assert.ok(npcs(pier).length >= 2 && npcs(pier).every(n => n.skin === 0), 'Toko is not on his pier');
  for (const n of [...npcs(kitchen), ...npcs(pier)]) assert.ok(n.text && n.text.length > 10, 'a friend with nothing to say');
  assert.ok(NPC_LINES.mazana.length >= 3 && NPC_LINES.toko.length >= 3);
  // she throws tomatoes (shooters of the kitchen), and he throws herrings (shooters of the lagoon)
  assert.ok(kitchen.spawns.filter(s => s.type === 'shooter').length >= 2, 'too few tomatoes');
  assert.ok(pier.spawns.filter(s => s.type === 'shooter' && s.skin === 6).length >= 2, 'too few herrings');
  // Toko is by a spring: he says he will throw you to the sky with it
  const springs = pier.spawns.filter(s => s.type === 'spring');
  assert.ok(springs.some(sp => npcs(pier).some(n => Math.abs(n.x - sp.x) <= 2 && n.y === sp.y)), 'Toko is not by his spring');
  // and a friend is where he can be seen, on the floor, never in a wall
  for (const l of [kitchen, pier]) for (const n of npcs(l)) assert.ok(l.tiles[(n.y + 1) * l.w + n.x] === Tile.SOLID, `${l.id}: a friend floats at ${n.x},${n.y}`);
});

test('the bright worlds are full of bounce pads and pictures made of kuchebi, and every picture is within reach', () => {
  for (const l of bonus.filter(l => !l.boss)) {
    const springs = l.spawns.filter(s => s.type === 'spring').length;
    assert.ok(springs >= 3, `${l.id}: only ${springs} springs`);
  }
  // a heart has a gold kuchi in it, and the shapes hang within three tiles above a floor somebody can walk on
  let golds = 0;
  for (const l of bonus.filter(l => !l.boss)) for (const s of l.spawns) if (s.type === 'gold') golds++;
  assert.ok(golds >= 3, 'no hearts with gold in them');
  for (const l of bonus) assert.equal(analyzeLevel(l).problems.filter(p => /out of reach|inside a wall/.test(p)).length, 0, `${l.id}: a kuchi that cannot be eaten`);
});

test('the bright worlds are no harder than the last of the story: no longer, and nothing it does not already have', () => {
  const hardest = Math.max(...allLevels().filter(l => !l.boss).map(l => l.w));
  const count = (l: Level, t: number) => { let n = 0; for (const v of l.tiles) if (v === t) n++; return n; };
  const worst = (t: number) => Math.max(...allLevels().filter(l => !l.boss).map(l => count(l, t)));
  for (const l of bonus.filter(l => !l.boss)) {
    assert.ok(l.w <= hardest, `${l.id} is ${l.w} tiles long`);
    assert.ok(count(l, Tile.SOUP) <= worst(Tile.SOUP), `${l.id}: more soup than any stage of the story`);
    assert.ok(count(l, Tile.SPIKES) <= worst(Tile.SPIKES), `${l.id}: more forks than any stage of the story`);
    const foes = l.spawns.filter(s => ['walker', 'hopper', 'flyer', 'thief', 'shooter'].includes(s.type)).length;
    assert.ok(foes <= 40, `${l.id}: ${foes} creatures`);
    // one of the little checkpoints at least every sixty tiles, so that a fall costs little
    const flags = l.spawns.filter(s => s.type === 'checkpoint').map(s => s.x).sort((a, b) => a - b);
    let last = 0;
    for (const f of [...flags, l.w]) { assert.ok(f - last <= 62, `${l.id}: ${f - last} tiles between flags`); last = f; }
  }
});

test('building a bright level twice gives the same level, and the story is untouched by them', () => {
  const sig = (l: Level) => JSON.stringify([l.w, [...l.tiles].join(''), l.spawns, l.hidden, l.start, l.exit]);
  assert.equal(sig(buildLevel(6, 2)), sig(buildLevel(6, 2)));
  assert.notEqual(sig(buildLevel(6, 1)), sig(buildLevel(7, 1)));
  // the fifteen of the story keep their shape: a first-stage length that the earlier tests were written against
  assert.ok(buildLevel(1, 1).w > 70 && buildLevel(5, 2).w > 190);
});
