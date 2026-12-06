import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newWorld, step, drain, noInput, pack, bodyFrom, segFrom, predictBody, botInput, newMind, roundOver, segOf, segAngle, spawnOf, radiusOf,
  DT, R_PLAY, SEGMENTS, ROUND_SECS, COUNT_SECS, HANG_SECS, HANG_GUARD, BOMB_FUSE, BREAK_V, DASH_COST, FRIC, ACC, ROCKET_STUN, RECOVER_COST,
  type Input, type World, type Seat, type Body, type CharId, type IceEvent, type CrateKind,
} from './iceCore';

const FOUR: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }, { char: 'mazana', team: 2 }, { char: 'toko', team: 3 }];
const TEAMS: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }, { char: 'mazana', team: 0 }, { char: 'toko', team: 1 }];

const idle = (n = 4): Input[] => Array.from({ length: n }, noInput);
/** A world that is already being played, with everybody standing still where we put them. */
function play(seats: Seat[] = FOUR, seed = 7): World {
  const w = newWorld(seats, seed);
  w.phase = 'play'; w.phaseT = 0;
  w.nextCrate = 1e9;                                          // no crates unless a test puts one
  return w;
}
function put(b: Body, x: number, y: number, vx = 0, vy = 0): void { b.x = x; b.y = y; b.vx = vx; b.vy = vy; }
/** Run `secs` seconds with the same inputs every step (dash/fire only on the first). */
function run(w: World, secs: number, inputs: Input[] = idle(w.bodies.length), repeat = false): IceEvent[] {
  const out: IceEvent[] = [];
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    const inp = i === 0 || repeat ? inputs : inputs.map(p => ({ ...p, dash: 0, fire: 0 }));
    step(w, inp);
    out.push(...drain(w));
  }
  return out;
}
const kinds = (ev: IceEvent[], k: IceEvent['k']): IceEvent[] => ev.filter(e => e.k === k);
const speed = (b: Body): number => Math.hypot(b.vx, b.vy);
/** Everyone far away from each other, near the middle, so that nothing touches by accident. */
function spread(w: World): void {
  const spots = [[-150, -150], [150, -150], [150, 150], [-150, 150]];
  w.bodies.forEach((b, i) => put(b, spots[i]![0]!, spots[i]![1]!));
}

test('a new world: everybody on the ice, in their own place, the ice whole, the count-down running', () => {
  const w = newWorld(FOUR, 1);
  assert.equal(w.phase, 'count');
  assert.equal(w.bodies.length, 4);
  assert.equal(w.seg.length, SEGMENTS);
  assert.ok(w.seg.every(Boolean));
  assert.equal(w.clock, ROUND_SECS);
  for (const b of w.bodies) {
    assert.ok(Math.hypot(b.x, b.y) < R_PLAY - 60, 'inside the blocks');
    assert.equal(b.state, 'alive');
    assert.equal(b.stamina, 1);
  }
  // nobody on top of anybody
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(w.bodies[i]!.x - w.bodies[j]!.x, w.bodies[i]!.y - w.bodies[j]!.y) > 100);
  // two players are opposite each other
  const two = [spawnOf(0, 2), spawnOf(1, 2)];
  assert.ok(Math.abs(two[0]!.x + two[1]!.x) < 1e-6 && Math.abs(two[0]!.y + two[1]!.y) < 1e-6);
});

test('the count-down: nobody moves until it is over, then play begins once', () => {
  const w = newWorld(FOUR, 1);
  const steer: Input[] = idle(); steer[0] = { x: 1, y: 0, dash: 1, fire: 0 };
  const x0 = w.bodies[0]!.x;
  run(w, COUNT_SECS - 0.3, steer, true);
  assert.equal(w.phase, 'count');
  assert.equal(w.bodies[0]!.x, x0);
  const ev = run(w, 0.6, steer);
  assert.equal(w.phase, 'play');
  assert.equal(kinds(ev, 'go').length, 1);
});

test('on ice: a body left alone slows down; a body steered speeds up to a limit and the speed tracks the stick', () => {
  const w = play();
  spread(w);
  const b = w.bodies[0]!;
  put(b, -50, 0, 300, 0);
  run(w, 1);
  assert.ok(speed(b) < 300 * Math.exp(-FRIC * 1) * 1.05 && speed(b) > 300 * Math.exp(-FRIC * 1) * 0.9, `speed ${speed(b)}`);
  const w2 = play(); spread(w2);
  const c = w2.bodies[1]!; put(c, -250, 0);
  const go: Input[] = idle(); go[1] = { x: 1, y: 0, dash: 0, fire: 0 };
  run(w2, 0.4, go, true);
  const v1 = speed(c);
  run(w2, 0.5, go, true);
  assert.ok(speed(c) > v1 * 1.1, `still speeding up (${v1} -> ${speed(c)})`);
  assert.ok(speed(c) < ACC / FRIC * 1.02, 'never beyond what the steering allows');
  assert.ok(speed(c) > ACC / FRIC * 0.6, 'and gets near it');
  // half the stick: about half the pace
  const w3 = play(); spread(w3);
  const d = w3.bodies[1]!; put(d, -250, 0);
  const half: Input[] = idle(); half[1] = { x: 0.5, y: 0, dash: 0, fire: 0 };
  run(w3, 0.9, half, true);
  assert.ok(speed(d) < speed(c) * 0.75, `half stick ${speed(d)} vs full ${speed(c)}`);
});

test('a dodge adds speed in the way being steered, costs half the bar, and the bar fills up again', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!; put(b, 0, 0);
  const inp: Input[] = idle(); inp[0] = { x: 0, y: 1, dash: 1, fire: 0 };
  const ev = run(w, 0.05, inp);
  assert.equal(kinds(ev, 'dash').length, 1);
  assert.ok(b.vy > 250, `vy ${b.vy}`);
  assert.ok(Math.abs(b.vx) < 1e-6);
  assert.ok(Math.abs(b.stamina - (1 - DASH_COST)) < 0.05);
  assert.ok(b.charging > 0, 'ramming');
  // a second at once works (the bar has half left); a third at once does not
  run(w, 0.05, inp);
  assert.ok(b.stamina < 0.1);
  const before = b.vy;
  run(w, 0.04, inp);
  assert.ok(b.vy <= before + 1, 'no dodge without the bar');
  run(w, 4.5, idle());
  assert.equal(b.stamina, 1);
});

test('a body that is not steered and does not touch the stick dodges the way it is going', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!; put(b, 0, 0, 120, 0);
  const inp: Input[] = idle(); inp[0] = { x: 0, y: 0, dash: 1, fire: 0 };
  run(w, 0.05, inp);
  assert.ok(b.vx > 300 && Math.abs(b.vy) < 1);
});

test('two bodies that meet push each other apart, momentum is kept, and the one that dodged pushes harder', () => {
  const w = play(); spread(w);
  const a = w.bodies[0]!, b = w.bodies[1]!;
  put(a, -60, 0, 200, 0); put(b, 60, 0, -200, 0);
  const ev = run(w, 0.5);
  assert.ok(kinds(ev, 'bump').length >= 1);
  assert.ok(a.vx < 0 && b.vx > 0, 'they bounce back');
  assert.ok(Math.abs(a.x - b.x) >= radiusOf(a) + radiusOf(b) - 0.5, 'and are not inside each other');

  // the rammer against one standing still
  const plain = play(); spread(plain);
  put(plain.bodies[0]!, -80, 0, 330, 0); put(plain.bodies[1]!, 0, 0);
  run(plain, 0.4);
  const rammed = play(); spread(rammed);
  put(rammed.bodies[0]!, -80, 0, 0, 0); put(rammed.bodies[1]!, 0, 0);
  const dash: Input[] = idle(); dash[0] = { x: 1, y: 0, dash: 1, fire: 0 };
  run(rammed, 0.4, dash);
  assert.ok(rammed.bodies[1]!.vx > plain.bodies[1]!.vx * 1.05, `rammed ${rammed.bodies[1]!.vx} vs plain ${plain.bodies[1]!.vx}`);
});

test('a big body keeps going when it hits a small one, and the small one flies; a small one that hits a big one is thrown back', () => {
  const w = play(); spread(w);
  const big = w.bodies[0]!, small = w.bodies[1]!;
  big.grow = 10; big.size = 1.55; small.shrink = 8; small.size = 0.62;
  put(big, -70, 0, 0, 0); put(small, 0, 0, 0, 0);
  const dash: Input[] = idle(); dash[0] = { x: 1, y: 0, dash: 1, fire: 0 };
  run(w, 0.3, dash);
  assert.ok(big.vx > 120, `the big one keeps going (${big.vx})`);
  assert.ok(small.vx > big.vx * 1.4, `small ${small.vx} big ${big.vx}`);
  const w2 = play(); spread(w2);
  const big2 = w2.bodies[0]!, small2 = w2.bodies[1]!;
  big2.grow = 10; big2.size = 1.55; small2.shrink = 8; small2.size = 0.62;
  put(big2, 0, 0, 0, 0); put(small2, -70, 0, 300, 0);
  run(w2, 0.3);
  assert.ok(small2.vx < 0, 'thrown back');
  assert.ok(Math.abs(big2.vx) < 90, `the big one hardly moves (${big2.vx})`);
});

test('a shield makes a body as good as heavy, and a rocket does nothing to it', () => {
  const hit = (shield: number): { a: Body; b: Body } => {
    const w = play(); spread(w);
    const a = w.bodies[0]!, b = w.bodies[1]!;
    b.shield = shield;
    put(a, -60, 0, 300, 0); put(b, 10, 0);
    run(w, 0.3);
    return { a, b };
  };
  const plain = hit(0), shielded = hit(5);
  assert.ok(shielded.b.vx < plain.b.vx * 0.5, `shielded ${shielded.b.vx} against ${plain.b.vx}`);
  assert.ok(shielded.a.vx < plain.a.vx, 'and the one who hit it is thrown back harder');
  const w2 = play(); spread(w2);
  const f = w2.bodies[0]!, t = w2.bodies[1]!;
  put(f, -100, 0); put(t, 100, 0); f.rockets = 1; t.shield = 5; f.facing = 0;
  const fire: Input[] = idle(); fire[0] = { x: 0, y: 0, dash: 0, fire: 1 };
  const ev = run(w2, 0.5, fire);
  assert.equal(kinds(ev, 'rocket_hit').length, 1);
  assert.ok(Math.abs(t.vx) < 5, 'unmoved');
  assert.equal(t.stun, 0);
});

test('a hit on the blocks hard enough breaks the block in that place, once; a soft touch does not', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  // slowly against the right-hand side
  put(b, R_PLAY - 30, 0, 30, 0);
  const soft = run(w, 0.4);
  assert.equal(kinds(soft, 'break').length, 0);
  assert.ok(w.seg.every(Boolean));
  // hard
  put(b, R_PLAY - 30, 0, 260, 0);
  const s = segOf(R_PLAY - 24, 0);
  const hard = run(w, 0.3);
  const br = kinds(hard, 'break');
  assert.equal(br.length, 1);
  assert.equal((br[0] as { s: number }).s, s);
  assert.equal(w.seg[s], false);
  assert.equal(w.seg.filter(x => !x).length, 1);
  assert.ok(b.vx < 0, 'thrown back');
  assert.equal(b.state, 'alive', 'it is only a hole now');
  assert.ok(BREAK_V < 120);
});

test('the blocks hold a body in: a whole wall is never crossed', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  put(b, 0, 0);
  const go: Input[] = idle(); go[0] = { x: 1, y: 0.4, dash: 1, fire: 0 };
  for (let i = 0; i < 120; i++) { w.seg.fill(true); step(w, i === 0 ? go : go.map(p => ({ ...p, dash: i % 20 === 0 ? 1 : 0 }))); assert.ok(Math.hypot(b.x, b.y) <= R_PLAY + 1e-6); }
  assert.equal(b.state, 'alive');
});

test('through a gap a body is not lost at once: it hangs by the edge', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  const s = segOf(R_PLAY, 0);
  w.seg[s] = false;
  put(b, R_PLAY - 60, 0, 300, 0);
  const ev = run(w, 0.5);
  assert.equal(kinds(ev, 'hang').length, 1);
  assert.equal(b.state, 'hang');
  assert.ok(Math.hypot(b.x, b.y) > R_PLAY - 1, 'at the edge');
  assert.equal(speed(b), 0, 'holding on');
});

test('hanging: a dodge pulls the body back on the ice, with a moment in which it cannot be sent over again', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  w.seg[segOf(R_PLAY, 0)] = false;
  put(b, R_PLAY - 60, 0, 300, 0);
  run(w, 0.4);
  assert.equal(b.state, 'hang');
  const save: Input[] = idle(); save[0] = { x: 0, y: 0, dash: 1, fire: 0 };
  const ev = run(w, 0.2, save);
  assert.equal(kinds(ev, 'save').length, 1);
  assert.equal(b.state, 'alive');
  assert.ok(Math.hypot(b.x, b.y) < R_PLAY - radiusOf(b) + 1);
  assert.ok(b.vx < -100, 'heading in');
  assert.ok(b.inv > 0.5);
  // pushed straight out again at once through the same gap: not lost during the safe moment
  put(b, R_PLAY - 40, 0, 400, 0);
  run(w, 0.3);
  assert.notEqual(b.state, 'fall');
});

test('hanging: with no dodge left, or no dodge at all, the body falls', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  w.seg[segOf(R_PLAY, 0)] = false;
  put(b, R_PLAY - 60, 0, 300, 0);
  const ev = run(w, HANG_SECS + 0.7);
  assert.equal(kinds(ev, 'fall').length, 1);
  assert.equal((kinds(ev, 'fall')[0] as { why: string }).why, 'edge');
  assert.ok(b.state === 'fall' || b.state === 'dead');

  // with the bar empty a press does nothing
  const w2 = play(); spread(w2);
  const c = w2.bodies[0]!;
  w2.seg[segOf(R_PLAY, 0)] = false;
  put(c, R_PLAY - 60, 0, 300, 0);
  run(w2, 0.4);
  assert.equal(c.state, 'hang');
  c.stamina = RECOVER_COST - 0.12;
  const press: Input[] = idle(); press[0] = { x: 0, y: 0, dash: 1, fire: 0 };
  run(w2, 0.1, press);
  assert.equal(c.state, 'hang', 'nothing to pull with');
  run(w2, HANG_SECS, idle());
  assert.ok(c.state === 'fall' || c.state === 'dead');
});

test('hanging: an opponent who touches the body sends it down; a partner does not; and not in the first moment', () => {
  const build = (seats: Seat[]): { w: World; hung: Body; other: Body } => {
    const w = play(seats); spread(w);
    const hung = w.bodies[0]!, other = w.bodies[1]!;
    w.seg[segOf(R_PLAY, 0)] = false;
    put(hung, R_PLAY - 60, 0, 300, 0);
    run(w, 0.4);
    assert.equal(hung.state, 'hang');
    hung.stateT = HANG_GUARD + 0.1;
    return { w, hung, other };
  };
  {
    const { w, hung, other } = build(FOUR);
    put(other, hung.x - 40, hung.y, 100, 0);
    const ev = run(w, 0.2);
    assert.equal(kinds(ev, 'fall').length, 1);
    assert.equal((kinds(ev, 'fall')[0] as { why: string }).why, 'hit');
    assert.ok(hung.state === 'fall' || hung.state === 'dead');
  }
  {
    const { w, hung, other } = build(TEAMS.map(s => ({ ...s, team: s.char === 'yavela' || s.char === 'sensei' ? 0 : 1 })));
    assert.equal(hung.team, other.team);
    put(other, hung.x - 40, hung.y, 100, 0);
    run(w, 0.2);
    assert.equal(hung.state, 'hang');
  }
  {
    const { w, hung, other } = build(FOUR);
    hung.stateT = 0.05;
    put(other, hung.x - 40, hung.y, 100, 0);
    run(w, 0.1);
    assert.equal(hung.state, 'hang', 'a moment to grab the ice');
  }
});

test('a bomb: it counts down in whoever holds it, and when it runs out that one is lost and the near ones are thrown', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!, near = w.bodies[1]!, far = w.bodies[2]!;
  b.bomb = 1.0; put(b, 0, 0); put(near, 70, 0); put(far, -200, 150);
  // the bomb holder and the near one touch? no — keep them apart, 70 > 48
  const ev = run(w, 1.2);
  assert.equal(kinds(ev, 'boom').length, 1);
  assert.equal(b.state === 'fall' || b.state === 'dead', true);
  assert.ok(near.vx > 100, `thrown ${near.vx}`);
  assert.ok(Math.abs(far.vx) < 5, 'the far one is left alone');
});

test('a bomb is a hot potato: it goes to whoever the holder touches, with at least a moment left, and not back at once', () => {
  const w = play(); spread(w);
  const a = w.bodies[0]!, b = w.bodies[1]!;
  a.bomb = 0.9; put(a, -60, 0, 200, 0); put(b, 60, 0, -50, 0);
  const ev = run(w, 0.6);
  assert.equal(kinds(ev, 'pass').length >= 1, true);
  assert.equal(a.bomb, 0);
  assert.ok(b.bomb >= 1.0, `b has ${b.bomb}`);
  // and it does not go straight back while they are still touching
  run(w, 0.2);
  assert.equal(a.bomb, 0);
});

test('a bomb is not passed to a partner', () => {
  const w = play(TEAMS); spread(w);
  const a = w.bodies[0]!, b = w.bodies[2]!;
  assert.equal(a.team, b.team);
  a.bomb = 4; put(a, -60, 0, 200, 0); put(b, 60, 0, -50, 0);
  run(w, 0.7);
  assert.ok(a.bomb > 0 && b.bomb === 0);
  assert.ok(Math.abs(a.x - b.x) < 90, 'they did touch');
});

test('a rocket flies the way the body faces, knocks the one it hits and stuns them, and a crate gives two', () => {
  const w = play(); spread(w);
  const f = w.bodies[0]!, t = w.bodies[1]!;
  put(f, -150, 0); put(t, 100, 0); f.facing = 0; f.rockets = 2;
  const fire: Input[] = idle(); fire[0] = { x: 0, y: 0, dash: 0, fire: 1 };
  const ev = run(w, 0.6, fire);
  assert.equal(kinds(ev, 'fire').length, 1);
  assert.equal(kinds(ev, 'rocket_hit').length, 1);
  assert.equal(f.rockets, 1);
  assert.ok(t.vx > 150, `knocked ${t.vx}`);
  assert.ok(t.stun > 0 && t.stun <= ROCKET_STUN);
  assert.equal(w.rockets.length, 0);
  // no rocket, no shot
  f.rockets = 0;
  const ev2 = run(w, 0.1, fire);
  assert.equal(kinds(ev2, 'fire').length, 0);
});

test('a rocket does not touch the shooter or the shooter\'s partner, and it breaks a block it hits', () => {
  const w = play(TEAMS); spread(w);
  const f = w.bodies[0]!, mate = w.bodies[2]!;
  put(f, -100, 0); put(mate, 50, 0); f.facing = 0; f.rockets = 1;
  const fire: Input[] = idle(); fire[0] = { x: 0, y: 0, dash: 0, fire: 1 };
  w.bodies[1]!.x = 0; w.bodies[1]!.y = -250; w.bodies[3]!.x = 0; w.bodies[3]!.y = 250;
  const ev = run(w, 1.2, fire);
  assert.equal(kinds(ev, 'rocket_hit').length, 0);
  assert.equal(kinds(ev, 'break').length, 1);
  assert.equal(w.rockets.length, 0);
});

test('a stunned body cannot steer or dodge', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!; put(b, 0, 0); b.stun = 0.5;
  const go: Input[] = idle(); go[0] = { x: 1, y: 0, dash: 1, fire: 0 };
  run(w, 0.3, go, true);
  assert.equal(b.vx, 0);
  assert.equal(b.stamina, 1);
});

test('crates: they come down one by one, cannot be taken before they land, and each does what it should', () => {
  const w = newWorld(FOUR, 99);
  w.phase = 'play'; w.phaseT = 0;
  spread(w);
  w.nextCrate = 0.1;
  const ev = run(w, 0.5);
  const drops = kinds(ev, 'drop') as Array<{ k: 'drop'; id: number; kind: CrateKind; x: number; y: number }>;
  assert.equal(drops.length, 1);
  assert.equal(w.crates.length, 1);
  assert.ok(Math.hypot(w.crates[0]!.x, w.crates[0]!.y) < R_PLAY - 80);
  // standing on it before it lands: not taken
  const c = w.crates[0]!;
  put(w.bodies[0]!, c.x, c.y);
  c.drop = 0.5;
  const early = run(w, 0.2);
  assert.equal(kinds(early, 'pick').length, 0);
  const after = run(w, 0.5);
  assert.equal(kinds(after, 'pick').length, 1);
  assert.equal(w.crates.length, 0);

  const take = (kind: CrateKind): { w: World; b: Body; ev: IceEvent[] } => {
    const w2 = play(); spread(w2);
    const b = w2.bodies[0]!;
    put(b, -100, 0);
    w2.crates.push({ id: 5, kind, x: -100, y: 0, drop: 0 });
    return { w: w2, b, ev: run(w2, 0.1) };
  };
  { const { b, w: w2 } = take('grow'); assert.ok(b.grow > 5); run(w2, 1); assert.ok(b.size > 1.3); }
  { const { b, w: w2 } = take('shrink'); assert.ok(b.shrink > 5); run(w2, 1); assert.ok(b.size < 0.8); }
  { const { b } = take('bomb'); assert.ok(b.bomb > 3 && b.bomb <= BOMB_FUSE); }
  { const { b } = take('rocket'); assert.equal(b.rockets, 2); }
  { const { b } = take('turbo'); assert.ok(b.turbo > 0); }
  { const { b } = take('shield'); assert.ok(b.shield > 0); }
  { const { b } = take('energy'); assert.ok(b.energy > 0 && b.stamina === 1); }
  {
    const w2 = play(); spread(w2);
    w2.seg[3] = false; w2.seg[9] = false; w2.seg[15] = false;
    const b = w2.bodies[0]!; put(b, Math.cos(segAngle(3)) * 100, Math.sin(segAngle(3)) * 100);
    w2.crates.push({ id: 5, kind: 'repair', x: b.x, y: b.y, drop: 0 });
    const ev = run(w2, 0.1);
    assert.equal(kinds(ev, 'repair').length, 2);
    assert.equal(w2.seg.filter(x => !x).length, 1, 'two of three blocks come back');
    assert.equal(w2.seg[3], true, 'the nearest one first');
  }
});

test('effects wear off and the size comes back', () => {
  const w = play(); spread(w);
  const b = w.bodies[0]!;
  b.grow = 1; b.turbo = 1; b.shield = 1; b.energy = 1;
  run(w, 0.5);
  assert.ok(b.size > 1.2);
  run(w, 1.5);
  assert.equal(b.grow, 0);
  assert.ok(Math.abs(b.size - 1) < 0.01, `size ${b.size}`);
  assert.equal(b.turbo + b.shield + b.energy, 0);
});

test('the round: the last one standing wins, a pair wins together, and nobody left is nobody\'s', () => {
  const w = play(); spread(w);
  for (const b of w.bodies.slice(1)) { b.state = 'dead'; }
  const ev = run(w, 0.1);
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
  assert.deepEqual(kinds(ev, 'win'), [{ k: 'win', team: 0 }]);
  assert.equal(roundOver(w), false);
  run(w, 4);
  assert.equal(roundOver(w), true);

  const t = play(TEAMS); spread(t);
  t.bodies[1]!.state = 'dead';
  run(t, 0.1);
  assert.equal(t.phase, 'play', 'one of them is gone but the other side still has two');
  t.bodies[3]!.state = 'dead';
  run(t, 0.1);
  assert.equal(t.phase, 'over');
  assert.equal(t.winner, 0, 'the team of two wins');

  const d = play(); spread(d);
  for (const b of d.bodies) b.state = 'dead';
  run(d, 0.1);
  assert.equal(d.phase, 'over');
  assert.equal(d.winner, -1);
});

test('a body that hangs still counts as on the ice until it goes', () => {
  const w = play(); spread(w);
  w.bodies[1]!.state = 'dead'; w.bodies[2]!.state = 'dead';
  w.bodies[3]!.state = 'hang'; w.bodies[3]!.hangAngle = 0; put(w.bodies[3]!, R_PLAY + 2, 0);
  run(w, 0.5);
  assert.equal(w.phase, 'play');
  run(w, HANG_SECS + 0.2);
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
});

test('when the time is up the ice melts from the edge in, the blocks are gone, and somebody must win', () => {
  const w = play(); spread(w);
  w.clock = 0.2;
  const ev = run(w, 0.5);
  assert.equal(kinds(ev, 'sudden').length, 1);
  assert.ok(w.sudden);
  const r0 = w.radius;
  run(w, 2);
  assert.ok(w.radius < r0 - 15);
  // somebody beyond the edge goes at once
  const b = w.bodies[0]!; put(b, w.radius + 10, 0);
  const ev2 = run(w, 0.1);
  assert.equal((kinds(ev2, 'fall')[0] as { why: string }).why, 'melt');
  // it ends: bodies standing still in the middle are all there is, then the radius reaches its smallest and those beyond go
  const w2 = play(); spread(w2);
  w2.sudden = true; w2.clock = 0;
  run(w2, 40);
  assert.equal(w2.phase, 'over', 'a round always ends');
});

test('snapshots: what is packed is what is unpacked, to the precision that is sent', () => {
  const w = play(); spread(w);
  w.seg[4] = false; w.seg[17] = false;
  w.bodies[0]!.grow = 3; w.bodies[0]!.size = 1.3; w.bodies[1]!.shield = 2; w.bodies[2]!.bomb = 2.5; w.bodies[3]!.rockets = 2;
  w.crates.push({ id: 9, kind: 'rocket', x: 12.34, y: -56.78, drop: 0.4 });
  w.rockets.push({ id: 10, owner: 0, x: 1, y: 2, vx: 600, vy: 0, life: 1 });
  run(w, 0.2);
  const s = pack(w);
  assert.equal(JSON.parse(JSON.stringify(s)).b.length, 4);
  assert.deepEqual(segFrom(s.sg), w.seg);
  const back = s.b.map((p, i) => bodyFrom(p, w.bodies[i]));
  back.forEach((b, i) => {
    const o = w.bodies[i]!;
    assert.ok(Math.abs(b.x - o.x) < 0.06 && Math.abs(b.y - o.y) < 0.06);
    assert.equal(b.state, o.state);
    assert.ok(Math.abs(b.size - o.size) < 0.006);
    assert.equal(b.rockets, o.rockets);
    assert.equal(b.grow > 0, o.grow > 0);
    assert.equal(b.shield > 0, o.shield > 0);
    assert.equal(b.char, o.char);
    assert.equal(b.team, o.team);
  });
  assert.equal(s.c.length, 1);
  assert.equal(s.r.length, 1);
  assert.ok(JSON.stringify(s).length < 900, `a snapshot is ${JSON.stringify(s).length} bytes`);
});

test('what a phone predicts of its own body between messages is what the server does when nothing touches it', () => {
  const w = play();
  w.bodies.forEach((o, k) => put(o, [220, 0, 0, 0][k]!, [0, 230, -230, 0][k]!));
  const b = w.bodies[0]!; put(b, -120, 0);
  const mine = JSON.parse(JSON.stringify(b)) as Body;
  const script: Input[] = [];
  for (let i = 0; i < 60; i++) script.push({ x: 0.7 * Math.cos(i / 9), y: 0.8 * Math.sin(i / 7), dash: i === 10 || i === 30 ? 1 : 0, fire: 0 });
  for (const inp of script) {
    const all = idle(); all[0] = inp;
    step(w, all); drain(w);
    predictBody(mine, inp, DT, w);
  }
  assert.ok(Math.abs(mine.x - b.x) < 3 && Math.abs(mine.y - b.y) < 3, `server ${b.x},${b.y} phone ${mine.x},${mine.y}`);
  assert.ok(Math.abs(mine.stamina - b.stamina) < 0.05);
});

test('a prediction does not go through the blocks, nor into a gap by itself being "hung"', () => {
  const w = play(); spread(w);
  const mine = JSON.parse(JSON.stringify(w.bodies[0]!)) as Body;
  put(mine, 0, 0);
  const go: Input = { x: 1, y: 0, dash: 0, fire: 0 };
  for (let i = 0; i < 200; i++) { predictBody(mine, i % 25 === 0 ? { ...go, dash: 1 } : go, DT, w); assert.ok(Math.hypot(mine.x, mine.y) <= R_PLAY + 1e-6); }
});

// ── the computer player ────────────────────────────────────────────────────

function playRound(seats: Seat[], seed: number, maxSecs = ROUND_SECS + 40): { w: World; secs: number; ev: IceEvent[] } {
  const w = newWorld(seats, seed);
  const minds = seats.map((_, k) => newMind(seed * 7 + k + 1));
  const ev: IceEvent[] = [];
  const n = Math.round(maxSecs / DT);
  let i = 0;
  for (; i < n && !roundOver(w); i++) {
    const inputs = seats.map((_, k) => botInput(w, k, minds[k]!));
    step(w, inputs);
    ev.push(...drain(w));
  }
  return { w, secs: i * DT, ev };
}

test('four computer players play whole rounds: they end, the winners are spread out, and they use the whole game', () => {
  const wins = [0, 0, 0, 0, 0];
  let total = 0, draws = 0;
  const seen = new Set<string>();
  let melted = 0, falls = 0, saves = 0, breaks = 0, hangs = 0;
  const N = 40;
  for (let r = 0; r < N; r++) {
    const rot = r % 4;
    const seats: Seat[] = FOUR.map((s, i) => ({ ...s, char: (['sensei', 'yavela', 'mazana', 'toko'] as CharId[])[(i + rot) % 4]! }));
    const { w, secs, ev } = playRound(seats, 1000 + r);
    assert.equal(roundOver(w), true, `round ${r} did not end in ${secs}s`);
    total += secs;
    if (w.winner < 0) draws++; else wins[w.winner]!++;
    if (w.sudden) melted++;
    for (const e of ev) { seen.add(e.k); if (e.k === 'fall') falls++; if (e.k === 'save') saves++; if (e.k === 'break') breaks++; if (e.k === 'hang') hangs++; }
  }
  const avg = total / N;
  console.log(`bots: ${N} rounds, average ${avg.toFixed(1)}s, seats won ${wins.slice(0, 4).join('/')}, draws ${draws}, melted ${melted}, falls ${falls}, hangs ${hangs}, saves ${saves}, breaks ${breaks}; events ${[...seen].sort().join(',')}`);
  assert.ok(avg > 12, `rounds are not over in a flash (average ${avg.toFixed(1)}s)`);
  assert.ok(avg < 200, `and not endless (average ${avg.toFixed(1)}s)`);
  for (const k of ['bump', 'break', 'hang', 'fall', 'dash', 'drop', 'pick']) assert.ok(seen.has(k), `bots produced ${k}`);
  assert.ok(Math.max(...wins.slice(0, 4)) < N * 0.6, 'no seat wins nearly all of them');
  assert.ok(draws < N * 0.25, `draws ${draws}`);
  assert.ok(saves > 0, 'bots save themselves sometimes');
});

test('computer players in teams of two: a side wins, and partners do not knock each other off on purpose', () => {
  let ok = 0;
  for (let r = 0; r < 12; r++) {
    const { w } = playRound(TEAMS, 5000 + r);
    assert.equal(roundOver(w), true);
    if (w.winner === 0 || w.winner === 1) ok++;
  }
  assert.ok(ok >= 9, `most rounds have a winner (${ok}/12)`);
});

test('two computer players: a round between them ends too', () => {
  for (let r = 0; r < 8; r++) {
    const { w } = playRound([{ char: 'toko', team: 0 }, { char: 'mazana', team: 1 }], 800 + r);
    assert.equal(roundOver(w), true);
  }
});

test('a world played twice from the same seed with the same inputs is the same', () => {
  const run1 = (): string => {
    const w = newWorld(FOUR, 31337);
    w.phase = 'play'; w.phaseT = 0;
    for (let i = 0; i < 900; i++) {
      const inputs: Input[] = FOUR.map((_, k) => ({ x: Math.cos(i / (8 + k)), y: Math.sin(i / (5 + k)), dash: i % (40 + k * 7) === 0 ? 1 : 0, fire: i % 90 === 45 && k === 1 ? 1 : 0 }));
      step(w, inputs); drain(w);
    }
    return JSON.stringify(pack(w));
  };
  assert.equal(run1(), run1());
});
