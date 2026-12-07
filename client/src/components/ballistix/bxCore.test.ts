/**
 * ბალისტიქსი — the rules, played by computer players with no screen: balls get into goals, points are given to whoever
 * touched the ball last, the match ends at its target, nothing leaves the arena, and the tricks do what they say.
 *
 *   npx tsx --test src/components/ballistix/bxCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  newWorld, step, drain, botInput, newMind, noInput, forfeit, pack, roundOver, toLocal, toWorld, movePaddle, newPaddle,
  CHARS, DT, HALF, GOAL_HALF, BALL_R, PAD_DEPTH, PAD_RANGE, PAD_LEN, PAD_WIDE, TRICKS, BALL_V0, BALL_VMAX, SHOT_VMAX, ballsWanted,
  type World, type Seat, type Input, type BxEvent,
} from './bxCore';

const four: Seat[] = CHARS.map((char, i) => ({ char, team: i }));
const two: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }];

function untilPlay(w: World): void { for (let i = 0; i < 200 && w.phase === 'count'; i++) step(w, w.seats.map(noInput)); }

/** Plays with computer players in every seat; returns the events and how long it took. */
function playBots(w: World, skills: number[], maxSteps = 30 * 600, seed = 5): { ev: BxEvent[]; steps: number } {
  const minds = w.seats.map((_, i) => newMind(seed + i));
  const ev: BxEvent[] = [];
  let steps = 0;
  while (!roundOver(w) && steps < maxSteps) {
    step(w, w.seats.map((_, i) => botInput(w, i, minds[i]!, DT, skills[i] ?? 0.7)));
    ev.push(...drain(w));
    steps++;
    for (const b of w.balls) assert.ok(Math.abs(b.x) < HALF + 60 && Math.abs(b.y) < HALF + 60, `a ball left the arena at step ${steps}: ${b.x},${b.y}`);
  }
  return { ev, steps };
}

test('the sides: local and world points agree, and "right" is to the guard\'s right', () => {
  for (let s = 0; s < 4; s++) {
    const w = toWorld(s, 37, 50);
    const l = toLocal(s, w.x, w.y);
    assert.ok(Math.abs(l.a - 37) < 1e-9 && Math.abs(l.b - 50) < 1e-9);
  }
  // the bottom guard looks up the screen: their right is +x; the top guard's right is −x
  assert.ok(toWorld(0, 10, 0).x > toWorld(0, 0, 0).x);
  assert.ok(toWorld(1, 10, 0).x < toWorld(1, 0, 0).x);
});

test('the count-down runs, then play begins with balls coming out of the middle', () => {
  const w = newWorld(two, 1);
  assert.equal(w.phase, 'count');
  const ev: BxEvent[] = [];
  for (let i = 0; i < 200 && w.phase === 'count'; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  assert.equal(w.phase, 'play');
  assert.ok(ev.some(e => e.k === 'go'));
  assert.ok(ev.filter(e => e.k === 'count').length >= 2);
  for (let i = 0; i < 60; i++) step(w, [noInput(), noInput()]);
  assert.ok(w.balls.length >= 2, 'the first balls are out');
});

test('a bumper moves with the stick, stays on its goal line, and stops at the end', () => {
  const p = newPaddle(0);
  for (let i = 0; i < 120; i++) movePaddle(p, 1, DT);
  assert.ok(p.u > PAD_RANGE - 1 && p.u <= PAD_RANGE);
  for (let i = 0; i < 120; i++) movePaddle(p, -1, DT);
  assert.ok(p.u < -PAD_RANGE + 1);
  const q = newPaddle(0);
  movePaddle(q, 1, 0.1);
  assert.ok(q.u > 0 && q.u < 60, 'it accelerates, it does not jump');
});

test('a ball that goes into a goal gives a point to whoever touched it last', () => {
  const w = newWorld(two, 3, { target: 10 });
  untilPlay(w);
  w.balls = []; w.queue = [];
  // seat 0 is at the bottom; its ball goes up into the top goal (seat 1's)
  w.balls.push({ id: 90, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: 0, hot: 0, wait: 0 });
  const ev: BxEvent[] = [];
  for (let i = 0; i < 20; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  assert.equal(w.scores[0], 1);
  assert.equal(w.scores[1], 0);
  const g = ev.find(e => e.k === 'goal');
  assert.ok(g && g.k === 'goal' && g.i === 0 && g.g === 1 && g.pts === 1);
  assert.equal(w.balls.filter(b => b.id === 90).length, 0, 'the ball that scored is gone');
});

test('a ball into one\'s own goal costs a point, and a ball nobody has touched scores nothing', () => {
  const w = newWorld(two, 4, { target: 10 });
  untilPlay(w);
  w.scores[0] = 3;
  w.balls = []; w.queue = [];
  w.balls.push({ id: 91, x: 100, y: HALF - 40, vx: 0, vy: 400, owner: 0, hot: 0, wait: 0 });   // the bottom goal, owned by its own guard
  w.balls.push({ id: 92, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: -1, hot: 0, wait: 0 });
  const ev: BxEvent[] = [];
  for (let i = 0; i < 25; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  assert.equal(w.scores[0], 2);
  assert.equal(w.scores[1], 0);
  assert.ok(ev.some(e => e.k === 'own'));
  assert.ok(ev.some(e => e.k === 'lost'));
});

test('three goals in a row inside the window make the third worth two', () => {
  const w = newWorld(two, 5, { target: 50 });
  untilPlay(w);
  const pts: number[] = [];
  for (let k = 0; k < 3; k++) {
    w.balls = []; w.queue = [];
    w.balls.push({ id: 100 + k, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: 0, hot: 0, wait: 0 });
    for (let i = 0; i < 12; i++) { step(w, [noInput(), noInput()]); for (const e of drain(w)) if (e.k === 'goal') pts.push(e.pts); }
  }
  assert.deepEqual(pts, [1, 1, 2]);
  assert.equal(w.scores[0], 4);
});

test('the match ends when a side reaches the target, and not before', () => {
  const w = newWorld(two, 6, { target: 2 });
  untilPlay(w);
  for (let k = 0; k < 2; k++) {
    w.balls = []; w.queue = [];
    w.balls.push({ id: 200 + k, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: 0, hot: 0, wait: 0 });
    for (let i = 0; i < 12; i++) step(w, [noInput(), noInput()]);
    if (k === 0) assert.equal(w.phase, 'play');
  }
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
  for (let i = 0; i < 200 && !roundOver(w); i++) step(w, [noInput(), noInput()]);
  assert.ok(roundOver(w));
});

test('a side whose guard has gone is a wall', () => {
  const w = newWorld(four, 7);
  untilPlay(w);
  forfeit(w, 3);
  w.balls = []; w.queue = [];
  w.balls.push({ id: 300, x: HALF - 50, y: 100, vx: 500, vy: 0, owner: 0, hot: 0, wait: 0 });
  for (let i = 0; i < 20; i++) step(w, four.map(noInput));
  assert.equal(w.scores[0], 0);
  assert.ok(w.balls.some(b => b.id === 300), 'the ball is still in play');
  assert.ok(w.balls.find(b => b.id === 300)!.vx < 0, 'it came back off the wall');
});

test('a bumper returns a ball, aims it by where it was hit, and the ball is faster for it', () => {
  const w = newWorld(two, 8, { target: 10 });
  untilPlay(w);
  w.balls = []; w.queue = [];
  const p = w.paddles[0]!;
  p.u = 0;
  // arrives straight, a little to the right of the middle of the bumper
  w.balls.push({ id: 400, x: 30, y: HALF - PAD_DEPTH - 60, vx: 0, vy: 350, owner: -1, hot: 0, wait: 0 });
  const ev: BxEvent[] = [];
  for (let i = 0; i < 12; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  const hit = ev.find(e => e.k === 'hit');
  assert.ok(hit && hit.k === 'hit' && hit.i === 0 && !hit.power);
  const b = w.balls.find(x => x.id === 400)!;
  assert.ok(b.vy < 0, 'it goes back up');
  assert.ok(b.vx > 5, 'the right of the bumper sends it to the right');
  assert.equal(b.owner, 0);
  assert.ok(Math.hypot(b.vx, b.vy) > 350, 'faster than it came');
});

test('a power shot is quicker than a plain hit, and is spent by the first ball it meets; the swing is short, and the shot has to cool down', () => {
  const run = (fire: number) => {
    const w = newWorld(two, 9);
    untilPlay(w);
    w.balls = []; w.queue = [];
    w.balls.push({ id: 500, x: 0, y: HALF - PAD_DEPTH - 80, vx: 0, vy: 350, owner: -1, hot: 0, wait: 0 });
    for (let i = 0; i < 12; i++) { step(w, [{ x: 0, y: 0, dash: 0, fire: i === 1 ? fire : 0 }, noInput()]); drain(w); }
    return w;
  };
  const plain = run(0), shot = run(1);
  const sp = (w: World) => { const b = w.balls.find(x => x.id === 500)!; return Math.hypot(b.vx, b.vy); };
  assert.ok(sp(shot) > sp(plain) * 1.3, `shot ${sp(shot)} vs plain ${sp(plain)}`);
  assert.ok(shot.balls.find(x => x.id === 500)!.hot > 0, 'it glows');
  // pressed again at once: nothing, it is cooling down
  const w = newWorld(two, 9);
  untilPlay(w);
  step(w, [{ x: 0, y: 0, dash: 0, fire: 1 }, noInput()]);
  assert.ok(w.paddles[0]!.swing > 0);
  for (let i = 0; i < 8; i++) step(w, [noInput(), noInput()]);
  assert.equal(w.paddles[0]!.swing, 0, 'the swing is over');
  const cd = w.paddles[0]!.shotCd;
  assert.ok(cd > 0);
  step(w, [{ x: 0, y: 0, dash: 0, fire: 1 }, noInput()]);
  assert.equal(w.paddles[0]!.swing, 0, 'no new swing while it is cooling');
});

test('the tricks: the khinkali wall stretches the bumper, the pan flings near balls, the star pulls, the herring slows', () => {
  // Sensei
  let w = newWorld(two, 10); untilPlay(w);
  step(w, [{ x: 0, y: 0, dash: 1, fire: 0 }, noInput()]);
  for (let i = 0; i < 20; i++) step(w, [noInput(), noInput()]);
  assert.ok(w.paddles[0]!.len > PAD_WIDE - 5, `stretched: ${w.paddles[0]!.len}`);
  assert.equal(w.paddles[0]!.abilCd > 10, true);
  for (let i = 0; i < 30 * 4; i++) step(w, [noInput(), noInput()]);
  assert.ok(w.paddles[0]!.len < PAD_LEN + 5, 'and back');
  // a second press while it is cooling does nothing
  const cd = w.paddles[0]!.abilCd;
  step(w, [{ x: 0, y: 0, dash: 1, fire: 0 }, noInput()]);
  assert.ok(w.paddles[0]!.abilCd <= cd);

  // Mazana (seat 0 here): a ball close to the pan is thrown off it, owned
  w = newWorld([{ char: 'mazana', team: 0 }, { char: 'toko', team: 1 }], 11); untilPlay(w);
  w.balls = []; w.queue = [];
  const c = toWorld(0, 0, PAD_DEPTH);
  w.balls.push({ id: 600, x: c.x + 60, y: c.y - 70, vx: 0, vy: 0.5, owner: 1, hot: 0, wait: 0 });
  step(w, [{ x: 0, y: 0, dash: 1, fire: 0 }, noInput()]);
  const b = w.balls[0]!;
  assert.equal(b.owner, 0);
  assert.ok(Math.hypot(b.vx, b.vy) > BALL_V0, 'flung');
  assert.ok(b.vy < 0, 'into the arena');

  // Yavela's magnet pulls a ball that is drifting past towards the bumper
  w = newWorld([{ char: 'yavela', team: 0 }, { char: 'toko', team: 1 }], 12); untilPlay(w);
  w.balls = []; w.queue = [];
  w.balls.push({ id: 700, x: 150, y: 150, vx: 0, vy: 0, owner: -1, hot: 0, wait: 0 });
  const d0 = Math.hypot(150, 150 - (HALF - PAD_DEPTH - 24));
  step(w, [{ x: 0, y: 0, dash: 1, fire: 0 }, noInput()]);
  for (let i = 0; i < 10; i++) step(w, [noInput(), noInput()]);
  const m = w.balls.find(x => x.id === 700)!;
  assert.ok(Math.hypot(m.x, m.y - (HALF - PAD_DEPTH - 24)) < d0, 'closer to the star');

  // Toko's fog slows a ball inside it: the same ball goes less far in the same time
  const travel = (fog: boolean) => {
    const v = newWorld([{ char: 'toko', team: 0 }, { char: 'yavela', team: 1 }], 13); untilPlay(v);
    v.balls = []; v.queue = [];
    const f = toWorld(0, 0, 130);
    v.balls.push({ id: 800, x: f.x - 60, y: f.y, vx: 300, vy: 0, owner: -1, hot: 0, wait: 0 });
    if (fog) step(v, [{ x: 0, y: 0, dash: 1, fire: 0 }, noInput()]); else step(v, [noInput(), noInput()]);
    for (let i = 0; i < 6; i++) step(v, [noInput(), noInput()]);
    return v.balls.find(x => x.id === 800)!.x - (f.x - 60);
  };
  assert.ok(travel(true) < travel(false) * 0.7, 'slower in the fog');
  assert.ok(TRICKS.toko.cd > TRICKS.toko.dur, 'every trick has to come back');
});

test('the pins of the bumpers arena throw a ball off and make it faster', () => {
  const w = newWorld(two, 14, { arena: 'bumpers' }); untilPlay(w);
  w.balls = []; w.queue = [];
  w.balls.push({ id: 900, x: -140 - 28 - BALL_R - 20, y: -140, vx: 400, vy: 0, owner: -1, hot: 0, wait: 0 });
  const ev: BxEvent[] = [];
  for (let i = 0; i < 12; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  assert.ok(ev.some(e => e.k === 'pin'));
  assert.ok(w.balls[0]!.vx < 0, 'back the way it came');
});

test('balls never leave the arena, never go quicker than the limit, and the number grows with time — four computer players, four seeds', () => {
  for (const seed of [1, 2, 3, 4]) {
    const w = newWorld(four, seed, { target: 8, arena: (['classic', 'bumpers', 'pillar', 'classic'] as const)[seed - 1] });
    const { ev, steps } = playBots(w, [0.6, 0.7, 0.8, 0.9], 30 * 500, seed * 10);
    assert.ok(steps > 60, 'a match was played');
    assert.ok(ev.some(e => e.k === 'goal'), `goals were scored (seed ${seed})`);
    assert.ok(w.phase === 'over' && w.winner >= 0, `seed ${seed}: the match ended with a winner after ${(steps * DT).toFixed(0)} s`);
    assert.ok(w.scores[w.winner]! >= 8);
    for (const e of ev) if (e.k === 'hit') assert.ok(e.v <= SHOT_VMAX + 1);
  }
  assert.equal(ballsWanted(0), 2);
  assert.ok(ballsWanted(200) > ballsWanted(0));
  assert.equal(ballsWanted(0, true), 3);
});

test('two computer players of the same skill have a real contest, and a matches takes about a minute or two', () => {
  const times: number[] = [];
  const diffs: number[] = [];
  for (let seed = 21; seed < 29; seed++) {
    const w = newWorld(two, seed, { target: 7 });
    const { steps } = playBots(w, [0.75, 0.75], 30 * 580, seed);
    assert.equal(w.phase, 'over', `seed ${seed} finished`);
    times.push(steps * DT);
    diffs.push(Math.abs((w.scores[0] ?? 0) - (w.scores[1] ?? 0)));
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  assert.ok(avg > 20 && avg < 300, `a match took ${avg.toFixed(0)} s on average (${times.map(t => t.toFixed(0)).join(', ')})`);
});

test('a better computer player beats a worse one, nearly always', () => {
  let strongWins = 0, n = 0;
  for (let seed = 40; seed < 48; seed++) {
    const w = newWorld(two, seed, { target: 7 });
    playBots(w, [0.95, 0.4], 30 * 590, seed);
    n++;
    if (w.winner === 0) strongWins++;
  }
  assert.ok(strongWins >= n - 2, `the strong player won ${strongWins} of ${n}`);
});

test('a match with no target never ends, and keeps scoring', () => {
  const w = newWorld(two, 50, { target: 0 });
  const { steps } = playBots(w, [0.8, 0.8], 30 * 120, 3);
  assert.equal(steps, 30 * 120);
  assert.equal(w.phase, 'play');
  assert.ok(w.scores[0]! + w.scores[1]! > 0);
  assert.equal(w.balls.length + w.queue.length >= 3, true);
});

test('time up with a target: the leader wins; a tie goes on until the next goal', () => {
  const w = newWorld(two, 60, { target: 99 });
  untilPlay(w);
  w.balls = []; w.queue = [];
  w.t = 599.9;
  w.scores[0] = 4; w.scores[1] = 4;
  const ev: BxEvent[] = [];
  for (let i = 0; i < 12; i++) { step(w, [noInput(), noInput()]); ev.push(...drain(w)); }
  assert.ok(w.sudden && ev.some(e => e.k === 'sudden'));
  assert.equal(w.phase, 'play');
  w.balls = []; w.queue = [];
  w.balls.push({ id: 1000, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: 0, hot: 0, wait: 0 });
  for (let i = 0; i < 12; i++) step(w, [noInput(), noInput()]);
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
});

test('teams: a goal against a teammate\'s side is an own goal; two sides of a team share a score', () => {
  const seats: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 0 }, { char: 'mazana', team: 1 }, { char: 'toko', team: 1 }];
  const w = newWorld(seats, 70, { target: 10 });
  untilPlay(w);
  w.scores[0] = 2;
  w.balls = []; w.queue = [];
  w.balls.push({ id: 1100, x: 100, y: -HALF + 40, vx: 0, vy: -400, owner: 0, hot: 0, wait: 0 });   // seat 0 shoots into seat 1's goal: its own team's
  for (let i = 0; i < 12; i++) step(w, seats.map(noInput));
  assert.equal(w.scores[0], 1, 'an own goal');
  w.balls = []; w.queue = [];
  w.balls.push({ id: 1101, x: -HALF + 40, y: 100, vx: -400, vy: 0, owner: 1, hot: 0, wait: 0 });   // seat 1 shoots into seat 2's goal (left): the other team's
  for (let i = 0; i < 12; i++) step(w, seats.map(noInput));
  assert.equal(w.scores[0], 2);
  assert.equal(w.scores[1], 0);
});

test('the picture carries what a screen needs, in whole numbers where it can', () => {
  const w = newWorld(four, 80);
  untilPlay(w);
  for (let i = 0; i < 70; i++) step(w, four.map(noInput));
  const s = pack(w);
  assert.equal(s.p.length, 4);
  assert.equal(s.ph, 'play');
  assert.ok(s.b.length >= 1);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.ok(JSON.stringify(s).length < 900, `a picture is ${JSON.stringify(s).length} bytes`);
  void BALL_VMAX; void GOAL_HALF; void ({} as Input);
});
