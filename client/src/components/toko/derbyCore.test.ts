/**
 * ბადის დერბი — the rules, tried the way a round goes: a lake from a seed, a net thrown where a fish will be.
 *
 * What can go wrong is quiet: a lake that is not the same on two phones (then the server's count and the phone's
 * differ and every score is a quarrel), a net that closes over the wrong place, a combo that does not break, a power
 * that never ends, or a number that only looks right on one engine. So the lake is checked to be the same for a seed
 * and different for another, the file is checked to hold nothing that differs between engines, and a whole round is
 * played twice — live, and as the server plays it from the throws alone — and the two must agree.
 *
 *   npx tsx --test src/components/toko/derbyCore.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  W, H, ROUND_MS, LAST_MS, FLIGHT_MS, COOLDOWN_MS, QUICK_COOLDOWN_MS, NET_R, BIG_NET_R, SMALL_NET_R, WOUND_MS, BIG_THROWS, MULTI_BONUS, MAX_THROWS,
  KINDS, buildSchedule, posOf, bubbleAt, multOf, goldenHour, Run, simulate, plausible, rng, type Swimmer, type Cast,
} from './derbyCore';
import { botRound, BOT_LEVELS, type BotLevel } from './derbyBot';

const SEED = 12345;

/** Throw a net, now, at where a swimmer will be when the net closes. */
function aimAt(run: Run, s: Swimmer, t: number) {
  const p = posOf(s, t + FLIGHT_MS)!;
  return run.throwNet(t, p.x, p.y);
}
/** Is anything else within `d` of the place where `s` will be at `t + FLIGHT_MS`? (swimmers or bubbles) */
function crowded(s: Swimmer, t: number, d: number): boolean {
  const sch = buildSchedule(SEED);
  const p = posOf(s, t + FLIGHT_MS)!;
  for (const o of sch.swimmers) {
    if (o === s) continue;
    const q = posOf(o, t + FLIGHT_MS);
    if (q && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= d * d) return true;
  }
  for (const b of sch.bubbles) {
    const q = bubbleAt(b, t + FLIGHT_MS);
    if (q && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= (d + 14) ** 2) return true;
  }
  return false;
}
/** The first swimmer of a kind that is there at some moment after `from`, and a moment when it is well inside the lake
 *  (and, if `alone`, when nothing else is anywhere near it). */
function firstOf(kind: string, from = 0, alone = false): { s: Swimmer; t: number } {
  const sch = buildSchedule(SEED);
  for (const s of sch.swimmers) {
    if (s.kind !== kind || s.t1 < from + 2000) continue;
    for (let t = Math.max(s.t0, from); t < s.t1 - FLIGHT_MS; t += 100) {
      const p = posOf(s, t + FLIGHT_MS);
      if (p && p.x > 80 && p.x < W - 80 && p.y > 40 && p.y < H - 60 && (!alone || !crowded(s, t, NET_R + 40))) return { s, t };
    }
  }
  throw new Error(`no ${kind} after ${from}`);
}

test('the lake is the same for a seed, and another for another', () => {
  const a = buildSchedule(SEED), b = buildSchedule(SEED);
  assert.deepEqual(a, b);
  // a fresh build (not the cached one) is the same too — the cache must not be what makes them equal
  const again = (() => { const x = buildSchedule(SEED + 1); return JSON.stringify(x); })();
  assert.notEqual(JSON.stringify(a), again, 'two seeds made the same lake');
  assert.equal(JSON.stringify(buildSchedule(SEED + 1)), again);
});

test('what is in the lake: seven golden sprats, one catfish, nine bubbles, a good many fish, in order of appearance', () => {
  for (const seed of [1, 2, 99, 2024, 31337]) {
    const { swimmers, bubbles } = buildSchedule(seed);
    const count = (k: string) => swimmers.filter(s => s.kind === k).length;
    assert.equal(count('golden'), 7, `seed ${seed}: golden`);
    assert.equal(count('catfish'), 1, `seed ${seed}: catfish`);
    assert.equal(bubbles.length, 9);
    assert.ok(count('sprat') >= 25, `seed ${seed}: too few sprats (${count('sprat')})`);
    assert.ok(swimmers.length > 90 && swimmers.length < 330, `seed ${seed}: ${swimmers.length} swimmers`);
    for (let i = 1; i < swimmers.length; i++) assert.ok(swimmers[i]!.t0 >= swimmers[i - 1]!.t0, 'not in order of appearance');
    assert.equal(new Set(swimmers.map(s => s.id)).size, swimmers.length, 'two swimmers share an id');
    assert.ok(swimmers.every(s => Number.isInteger(s.t0) && Number.isInteger(s.t1) && s.t1 > s.t0), 'a lifetime that is not whole milliseconds');
    assert.ok(swimmers.every(s => s.t0 < ROUND_MS), 'a swimmer that begins after the end');
    assert.ok(bubbles.every(b => b.kind && b.x >= 70 && b.x <= W - 70));
  }
});

test('a swimmer is where it is only while it is there, and its way is continuous', () => {
  const { swimmers } = buildSchedule(SEED);
  for (const s of swimmers.slice(0, 80)) {
    assert.equal(posOf(s, s.t0 - 1), null);
    assert.equal(posOf(s, s.t1 + 1), null);
    let prev = posOf(s, s.t0)!;
    for (let t = s.t0 + 50; t <= s.t1; t += 50) {
      const p = posOf(s, t)!;
      assert.ok(Math.abs(p.x - prev.x) < 25 && Math.abs(p.y - prev.y) < 60, `${s.kind} jumped at ${t - s.t0}`);
      prev = p;
    }
  }
  const g = swimmers.find(s => s.kind === 'golden')!;
  assert.deepEqual(posOf(g, g.t0 + g.path![2]![0]), { x: g.path![2]![1], y: g.path![2]![2] }, 'a golden sprat does not pass through its own points');
});

test('the same arithmetic on every engine: nothing in the file whose last digit differs between them', () => {
  const src = readFileSync(fileURLToPath(new URL('./derbyCore.ts', import.meta.url)), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const bad of ['Math.sin', 'Math.cos', 'Math.tan', 'Math.atan', 'Math.pow', 'Math.exp', 'Math.log', 'Math.sqrt', 'Math.hypot', 'Math.random', 'Date.now', 'new Date', 'performance.', '**']) {
    assert.ok(!src.includes(bad), `derbyCore.ts uses ${bad}`);
  }
});

test('the generator gives the same numbers every time, spread over the whole range', () => {
  const a = rng(7), b = rng(7);
  const xs = Array.from({ length: 2000 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 2000 }, () => b()));
  assert.ok(xs.every(x => x >= 0 && x < 1));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(mean > 0.46 && mean < 0.54, `mean ${mean}`);
});

test('a net closes where it was thrown, FLIGHT_MS later: a fish aimed at is caught, for its points, once', () => {
  const { s, t } = firstOf('trout');
  const run = new Run(SEED);
  const th = aimAt(run, s, t)!;
  assert.ok(th, 'the throw was refused');
  const catches = th.events.filter(e => e.type === 'catch');
  assert.ok(catches.some(e => e.type === 'catch' && e.id === s.id), 'the trout was not caught');
  assert.ok(run.score >= KINDS.trout.pts, `${run.score} points`);
  assert.equal(th.closeAt, t + FLIGHT_MS);
  // it is gone: the same place a moment later has nothing of it
  const th2 = run.throwNet(t + COOLDOWN_MS + 10, th.x, th.y);
  assert.ok(!th2 || !th2.events.some(e => e.type === 'catch' && e.id === s.id), 'caught twice');
});

test('a net thrown at an empty place misses, and a miss breaks the combo', () => {
  const run = new Run(SEED);
  const { s, t } = firstOf('sprat');
  aimAt(run, s, t);
  assert.ok(run.combo > 0);
  const miss = run.throwNet(t + 2000, 5, H - 5)!;
  assert.ok(miss.events.some(e => e.type === 'miss') || miss.gained === 0);
  assert.equal(run.combo, 0);
});

test('the arm needs its moment: a throw too soon is refused and counted, and nothing happens', () => {
  const run = new Run(SEED);
  assert.ok(run.throwNet(1000, 300, 400));
  const before = JSON.stringify(run.tally());
  assert.equal(run.throwNet(1000 + COOLDOWN_MS - 1, 300, 400), null);
  assert.equal(run.refused, 1);
  assert.equal(run.throwNet(1000 + COOLDOWN_MS, 300, 400) !== null, true);
  assert.notEqual(JSON.stringify(run.tally()), before);
  // outside the round, and outside the lake
  assert.equal(run.throwNet(-5, 300, 400), null);
  assert.equal(run.throwNet(ROUND_MS, 300, 400), null);
  assert.equal(run.throwNet(ROUND_MS - FLIGHT_MS + 1, 300, 400), null, 'a net that would close after the end');
  assert.equal(run.throwNet(30_000, W + 1, 400), null);
  assert.equal(run.throwNet(30_000, 300, -1), null);
  assert.equal(run.throwNet(30_000, NaN, 400), null);
});

test('the combo: each good fish in a row is one; five make ×2; rubbish, or a throw that catches nothing, breaks it', () => {
  assert.deepEqual([0, 4, 5, 9, 10, 15, 20, 99].map(multOf), [1, 1, 2, 2, 3, 4, 5, 5]);
  assert.equal(multOf(-3), 1);
  // a careful player: throws only where sprats and reds are and nothing else is, and the books are kept throw by throw
  const run = new Run(SEED);
  const sch = buildSchedule(SEED);
  let before = 0, sawMult2 = false, throwsMade = 0;
  for (let t = 600; t < 40_000; t = Math.max(t + 60, run.readyAt())) {
    let target: { x: number; y: number } | null = null;
    for (const s of sch.swimmers) {
      if (s.t0 > t + FLIGHT_MS) break;
      if (run.gone.has(s.id) || (s.kind !== 'sprat' && s.kind !== 'red')) continue;
      const p = posOf(s, t + FLIGHT_MS); if (!p || p.x < 40 || p.x > W - 40) continue;
      const rubbishNear = sch.swimmers.some(o => !KINDS[o.kind].good && (() => { const q = posOf(o, t + FLIGHT_MS); return !!q && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= (NET_R + 30) ** 2; })());
      if (!rubbishNear) { target = p; break; }
    }
    if (!target || t < run.readyAt()) continue;
    const th = run.throwNet(t, target.x, target.y)!;
    assert.ok(th, 'a throw that should be allowed was refused');
    throwsMade++;
    const caught = th.events.filter(e => e.type === 'catch');
    const junk = th.events.filter(e => e.type === 'junk');
    assert.equal(junk.length, 0);
    for (const c of caught) {
      assert.ok(c.type === 'catch');
      assert.equal(c.mult, multOf(before), 'the multiplier is the one the combo had when the net was thrown');
      assert.equal(c.pts, KINDS[c.kind].pts * multOf(before), 'a catch is worth its points times that');
      if (c.mult >= 2) sawMult2 = true;
    }
    assert.equal(th.combo, caught.length > 0 ? before + caught.length : 0, 'the combo is what it was plus what the net took, or nothing');
    before = th.combo;
  }
  assert.ok(throwsMade > 20, `only ${throwsMade} throws`);
  assert.ok(run.bestCombo >= 5 && sawMult2, `the best chain was ${run.bestCombo}`);
  // a throw that catches nothing breaks the chain, and says so
  while (run.combo < 2) { const f = firstOf('sprat', run.readyAt() + 300); aimAt(run, f.s, Math.max(f.t, run.readyAt())); if (run.throws > 400) break; }
  const chain = run.combo;
  assert.ok(chain >= 1);
  const miss = run.throwNet(run.readyAt() + 5, 3, H - 3)!;
  assert.ok(miss.events.some(e => e.type === 'miss'));
  assert.equal(run.combo, 0, 'a miss did not break the combo');
  assert.ok(miss.events.some(e => e.type === 'combo' && e.broke), 'the break was not announced');
  // rubbish breaks it too: a sprat, then a boot
  const again = new Run(SEED);
  const sp = firstOf('sprat', 0);
  aimAt(again, sp.s, sp.t);
  assert.ok(again.combo >= 1);
  const boot = firstOf('boot', again.readyAt() + 200, true);
  const score = again.score;
  const th = aimAt(again, boot.s, Math.max(boot.t, again.readyAt()))!;
  assert.ok(th.events.some(e => e.type === 'junk'));
  assert.equal(again.combo, 0, 'rubbish did not break the combo');
  assert.ok(again.score <= score, 'the boot was worth something');
});

test('several in one net pay a bonus, and the score never goes below nothing', () => {
  const run = new Run(SEED);
  // a school: find a moment when two sprats are close together, and throw between them
  const sch = buildSchedule(SEED);
  let found: { t: number; x: number; y: number; n: number } | null = null;
  for (let t = 1000; t < 20_000 && !found; t += 50) {
    const pts = sch.swimmers.filter(s => s.kind === 'sprat').map(s => posOf(s, t + FLIGHT_MS)).filter((p): p is { x: number; y: number } => !!p && p.x > 60 && p.x < W - 60);
    for (const a of pts) {
      const near = pts.filter(b => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= (NET_R - 10) ** 2);
      if (near.length >= 3) { found = { t, x: a.x, y: a.y, n: near.length }; break; }
    }
  }
  assert.ok(found, 'no school to throw at');
  const th = run.throwNet(found!.t, found!.x, found!.y)!;
  const multi = th.events.find(e => e.type === 'multi');
  assert.ok(multi && multi.type === 'multi' && multi.n >= 2, 'no bonus for a full net');
  assert.equal((multi as { bonus: number }).bonus, Math.round(((multi as { n: number }).n - 1) * MULTI_BONUS));
  assert.ok(th.gained >= found!.n * KINDS.sprat.pts, 'a full net paid less than its fish');
  // nothing but rubbish, at the start: the score stays at nothing
  const fresh = new Run(SEED);
  const duck = firstOf('duck', 0, true);
  const th2 = aimAt(fresh, duck.s, duck.t)!;
  assert.ok(th2.events.some(e => e.type === 'junk' && e.kind === 'duck'), 'the duck was not in the net');
  assert.equal(fresh.score, 0, 'a score below nothing');
});

test('the puffer shrinks the next nets for a while; a big-net bubble widens the next three; quick hands shorten the wait', () => {
  const sch = buildSchedule(SEED);
  const run = new Run(SEED);
  assert.equal(run.radiusAt(0), NET_R);
  const puf = firstOf('puffer');
  aimAt(run, puf.s, puf.t);
  assert.ok(run.stunUntil > puf.t, 'the puffer did not stun');
  assert.equal(run.radiusAt(run.readyAt() + 1), SMALL_NET_R);
  assert.equal(run.radiusAt(run.stunUntil + 1), NET_R, 'the stun never ended');
  // bubbles
  const big = sch.bubbles.find(b => b.kind === 'big')!;
  const run2 = new Run(SEED);
  const tb = big.t0 + 2000;
  const bp = bubbleAt(big, tb + FLIGHT_MS)!;
  const th = run2.throwNet(tb, bp.x, bp.y)!;
  assert.ok(th.events.some(e => e.type === 'bubble' && e.kind === 'big'), 'the bubble was not caught');
  assert.equal(run2.bigLeft, BIG_THROWS);
  assert.equal(run2.radiusAt(run2.readyAt()), BIG_NET_R);
  for (let i = 0; i < BIG_THROWS; i++) run2.throwNet(run2.readyAt(), 20, 20);
  assert.equal(run2.bigLeft, 0);
  assert.equal(run2.radiusAt(run2.readyAt()), NET_R, 'the big net never ended');
  const quick = sch.bubbles.find(b => b.kind === 'quick')!;
  const run3 = new Run(SEED);
  const tq = quick.t0 + 2000;
  const qp = bubbleAt(quick, tq + FLIGHT_MS)!;
  run3.throwNet(tq, qp.x, qp.y);
  assert.ok(run3.quickUntil > tq);
  const ready = run3.readyAt();
  assert.equal(ready, tq + QUICK_COOLDOWN_MS, 'the quick hands did not shorten the wait');
});

test('the catfish is too big for one net: the first wounds it, a second within the time lands it, a second too late wounds it again', () => {
  const cat = buildSchedule(SEED).swimmers.find(s => s.kind === 'catfish')!;
  const t = cat.t0 + 3000;
  const run = new Run(SEED);
  const a = aimAt(run, cat, t)!;
  assert.ok(a.events.some(e => e.type === 'wound'), 'the first throw did not wound');
  assert.ok(!a.events.some(e => e.type === 'catch'));
  const b = aimAt(run, cat, t + COOLDOWN_MS + 100)!;
  assert.ok(b.events.some(e => e.type === 'catch' && e.kind === 'catfish'), 'the second throw did not land it');
  assert.ok(run.score >= KINDS.catfish.pts);
  const late = new Run(SEED);
  aimAt(late, cat, t);
  const c = aimAt(late, cat, t + WOUND_MS + 300)!;
  assert.ok(c.events.some(e => e.type === 'wound'), 'a second throw too late landed it');
});

test('the golden hour: the last stretch is worth double', () => {
  assert.equal(goldenHour(ROUND_MS - LAST_MS - 1), false);
  assert.equal(goldenHour(ROUND_MS - LAST_MS), true);
  const sch = buildSchedule(SEED);
  // the same kind of fish, once before the hour and once in it
  const early = new Run(SEED), late = new Run(SEED);
  const e = sch.swimmers.find(s => s.kind === 'red' && s.t0 > 8000 && s.t0 < 30_000)!;
  const l = sch.swimmers.find(s => s.kind === 'red' && s.t0 > ROUND_MS - LAST_MS + 1000)!;
  const te = e.t0 + 2500, tl = Math.max(l.t0 + 1500, ROUND_MS - LAST_MS + 200);
  const a = aimAt(early, e, te)!, b = aimAt(late, l, tl)!;
  const ca = a.events.find(x => x.type === 'catch'), cb = b.events.find(x => x.type === 'catch');
  assert.ok(ca && cb && ca.type === 'catch' && cb.type === 'catch');
  assert.equal((cb as { pts: number }).pts, (ca as { pts: number }).pts * 2);
  assert.equal((cb as { golden: boolean }).golden, true);
});

test('a round played live and the same throws played again, as the server does, come to exactly the same', () => {
  for (const seed of [SEED, 777, 4242]) {
    for (const who of [...BOT_LEVELS, 'blind'] as const) {
      const { run, casts } = botRound(seed, who);
      const server = simulate(seed, casts);
      assert.equal(server.refused, 0, `${who} ${seed}: the server refused a throw the phone made`);
      assert.deepEqual({ ...server, refused: 0 }, { ...run.tally(), refused: 0 }, `${who} ${seed}: the server and the phone disagree`);
      assert.ok(plausible(casts));
    }
  }
  // and in pieces, as they will arrive: a server that plays the throws as they come ends where one that plays them at once does
  const { casts, run } = botRound(SEED, 'amateur');
  const inParts = new Run(SEED);
  for (let i = 0; i < casts.length; i += 7) for (const c of casts.slice(i, i + 7)) inParts.throwNet(c.t, c.x, c.y);
  assert.deepEqual(inParts.tally(), { ...run.tally(), refused: 0 });
});

test('throws that a phone could not have made do not count, and the report is refused when it cannot be a phone\'s', () => {
  const casts: Cast[] = [{ t: 1000, x: 300, y: 300 }, { t: 1100, x: 300, y: 300 }, { t: 1700, x: 320, y: 320 }];
  const t = simulate(SEED, casts);
  assert.equal(t.throws, 2, 'the second throw (100 ms after the first) was counted');
  assert.equal(t.refused, 1);
  assert.equal(plausible(casts), true);
  assert.equal(plausible([{ t: 2000, x: 1, y: 1 }, { t: 1000, x: 1, y: 1 }]), false, 'out of order');
  assert.equal(plausible(Array.from({ length: MAX_THROWS + 1 }, (_, i) => ({ t: i * 400, x: 1, y: 1 }))), false, 'too many');
  assert.equal(plausible(Array.from({ length: MAX_THROWS }, (_, i) => ({ t: i * 400, x: 1, y: 1 }))), true);
  assert.equal(plausible([{ t: NaN, x: 1, y: 1 }]), false);
});

test('the lake has room for an honest player: there is a ladder from tapping about to playing perfectly, and the ceiling is finite', () => {
  // what the leaderboard will be made of
  const seeds = Array.from({ length: 12 }, (_, i) => 100 + i * 37);
  const levels = ['blind', ...BOT_LEVELS] as Array<BotLevel | 'blind'>;
  const score = (lv: BotLevel | 'blind') => seeds.map(s => botRound(s, lv).run.score);
  const by = Object.fromEntries(levels.map(l => [l, score(l)])) as Record<string, number[]>;
  const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  console.log('  (' + levels.map(l => `${l} ${Math.round(avg(by[l]!))}`).join('  ') + ')');
  assert.ok(avg(by.blind!) > 1200, 'a round that pays nothing is no fun');
  assert.ok(avg(by.rookie!) > avg(by.blind!) * 1.3, 'a learner does not beat somebody tapping about');
  assert.ok(avg(by.amateur!) > avg(by.rookie!) * 1.3, 'a player who plays now and then does not beat a learner');
  assert.ok(avg(by.pro!) > avg(by.amateur!) * 1.3, 'a good player does not beat one who plays now and then');
  assert.ok(avg(by.perfect!) < 90_000, 'the numbers run away');
  // on the same lake, the better player wins nearly always
  const beats = (a: string, b: string) => by[a]!.filter((x, i) => x > by[b]![i]!).length;
  assert.ok(beats('pro', 'amateur') >= 10, `a good player beat one who plays now and then on only ${beats('pro', 'amateur')} of ${seeds.length} lakes`);
  assert.ok(beats('amateur', 'rookie') >= 10);
});
