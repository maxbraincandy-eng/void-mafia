/**
 * ყაველას თავგადასავალი — the rain, and what happens when he stands in it.
 *
 * Three things are checked that a player would never be able to explain but would certainly feel.
 * First, the rain must come out the same wherever and whenever it is made (the golden test: the
 * server's copy of the file is checked against these very numbers), and in whatever pieces it is
 * made. Second, it must be fair: it never forms a wall he cannot slip through, and it is proved by
 * search that however long the run goes on there is always somewhere to stand. Third, an honest run
 * must never exceed what the server will allow: every claim the simulation can produce is under the
 * ceiling `arrived` sets, because a rule that rejects honest players is worse than none.
 *
 *   npx tsx --test src/components/yavela/yavelaRules.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  Rain, makeSchedule, mulberry32, arrived, pointsOf, rankOf, isBad, hardness, BAD_LABEL, SIZE, POINTS, RANKS,
  ARENA_W, ARENA_H, LIVES, INVULN_MS, PLAYER_TOP, HIT_HALF_W, HIT_TOP, HIT_BOTTOM, emptyCounts, type Item,
} from './yavelaSchedule.js';
import { createSim, stepSim, seekSim, reviveSim, itemY, drainEvents, scoreOf, isInvulnerable, STEP_MS } from './yavelaSim.js';

/** The same fixture sits in the server's test. If one file changes and the other does not, this fails. */
const GOLDEN = {
  // Chosen because its early rain depends on the warm-up: a seed that did not would not notice it go.
  seed: 20241206,
  length: 122,
  hash: 888726295,
  counts: { silver: 27, danger: 19, bronze: 43, surrender: 22, gold: 7, cup: 4 },
  first: [
    { id: 0, kind: 'silver', t: 700, x: 235, vy: 209, w: 44, h: 44, arrive: 3274 },
    { id: 1, kind: 'danger', t: 1346, x: 226, vy: 188, w: 92, h: 50, arrive: 4208 },
    { id: 2, kind: 'silver', t: 2123, x: 205, vy: 225, w: 44, h: 44, arrive: 4514 },
    { id: 3, kind: 'bronze', t: 2785, x: 93, vy: 211, w: 44, h: 44, arrive: 5335 },
  ],
};
const KINDS = ['cup', 'gold', 'silver', 'bronze', 'danger', 'surrender'];
function fingerprint(items: Item[]): number {
  let h = 0;
  for (const it of items) h = (h * 31 + it.t * 17 + it.x * 7 + it.vy * 3 + KINDS.indexOf(it.kind) * 11 + it.arrive) % 1000000007;
  return h;
}

test('the same seed always makes the same rain, and nobody else\'s', () => {
  assert.deepEqual(makeSchedule(7), makeSchedule(7));
  assert.notDeepEqual(makeSchedule(7), makeSchedule(8));
  const r = mulberry32(1), r2 = mulberry32(1);
  assert.deepEqual([r(), r(), r()], [r2(), r2(), r2()]);
});

test('golden: the rain for the fixture seed is exactly this, on every machine', () => {
  const s = makeSchedule(GOLDEN.seed);
  assert.equal(s.length, GOLDEN.length);
  assert.equal(fingerprint(s), GOLDEN.hash);
  assert.deepEqual(s.slice(0, 4), GOLDEN.first);
  const counts: Record<string, number> = {};
  for (const it of s) counts[it.kind] = (counts[it.kind] ?? 0) + 1;
  assert.deepEqual(counts, GOLDEN.counts);
});

test('the rain made as it is needed is the rain made all at once', () => {
  for (const seed of [3, 20241206, 99991]) {
    const all = new Rain(seed);
    all.ensure(300_000);
    const bits = new Rain(seed);
    // Asked for in odd little pieces, going backwards now and then, and asked for nothing at all.
    for (let ms = 0; ms <= 300_000; ms += 7_321) { bits.ensure(ms); bits.ensure(Math.max(0, ms - 4_000)); }
    bits.ensure(300_000);
    const n = Math.min(all.items.length, bits.items.length);
    assert.ok(n > 600, `seed ${seed}: only ${n} items in five minutes`);
    assert.deepEqual(bits.items.slice(0, n), all.items.slice(0, n));
    assert.equal(fingerprint(makeSchedule(seed, 300_000)), fingerprint(all.items.filter(i => i.t < 300_000)));
  }
});

test('it never ends, and it gets harder the longer it goes — quicker, thicker, more hazards — but not without limit', () => {
  const windows = [[0, 30_000], [60_000, 90_000], [180_000, 210_000], [420_000, 450_000]] as const;
  const stat = windows.map(([a, b]) => {
    let n = 0, speed = 0, bad = 0, seconds = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const items = makeSchedule(seed * 7919, 450_000).filter(it => it.t >= a && it.t < b);
      n += items.length; seconds += (b - a) / 1000;
      for (const it of items) { speed += it.vy; if (isBad(it.kind)) bad++; }
    }
    return { perSecond: n / seconds, speed: speed / n, hazards: bad / seconds };
  });
  for (let i = 1; i < stat.length; i++) {
    assert.ok(stat[i]!.speed > stat[i - 1]!.speed, `window ${i}: no quicker (${stat[i]!.speed.toFixed(0)} vs ${stat[i - 1]!.speed.toFixed(0)})`);
    assert.ok(stat[i]!.perSecond > stat[i - 1]!.perSecond, `window ${i}: no thicker (${stat[i]!.perSecond.toFixed(2)} vs ${stat[i - 1]!.perSecond.toFixed(2)})`);
    assert.ok(stat[i]!.hazards > stat[i - 1]!.hazards, `window ${i}: no more hazards a second (${stat[i]!.hazards.toFixed(2)} vs ${stat[i - 1]!.hazards.toFixed(2)})`);
  }
  // …and the last ten minutes are not twice as hard as the first of the long ones.
  assert.ok(stat[3]!.speed < stat[1]!.speed * 1.5 && stat[3]!.perSecond < stat[1]!.perSecond * 1.6, 'it gets out of hand');
  assert.ok(hardness(0) === 0 && hardness(40_000) === 0.5 && hardness(10_000_000) < 1);
});

test('every run is fair: in bounds, in order, and a wall of hazards never forms', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const s = makeSchedule(seed * 7919, 300_000);
    assert.ok(s.length > 600, `seed ${seed}: ${s.length} items in five minutes`);
    let lastCup = -1e9;
    s.forEach((it, i) => {
      assert.equal(it.id, i);
      assert.ok(i === 0 || it.t >= s[i - 1]!.t, 'out of order');
      assert.ok(it.x - it.w / 2 >= 9 && it.x + it.w / 2 <= ARENA_W - 9, `seed ${seed}: item ${i} leaves the arena`);
      assert.ok(it.arrive > it.t && it.vy >= 150 && it.vy <= 700, `seed ${seed}: item ${i} falls at ${it.vy}`);
      assert.deepEqual({ w: it.w, h: it.h }, SIZE[it.kind]);
      if (it.kind === 'cup') { assert.ok(it.t - lastCup > 5000, 'two cups at once'); lastCup = it.t; }
    });
    // Hazards that reach him within 0.6 s of each other must leave a gap he fits through — body, plus room to move.
    const bad = s.filter(it => isBad(it.kind)).sort((a, b) => a.arrive - b.arrive);
    for (let i = 0; i < bad.length; i++) {
      for (let j = i - 1; j >= 0 && bad[i]!.arrive - bad[j]!.arrive < 600; j--) {
        const gap = Math.abs(bad[i]!.x - bad[j]!.x) - (bad[i]!.w + bad[j]!.w) / 2;
        assert.ok(gap >= 80, `seed ${seed}: hazards ${bad[j]!.id} and ${bad[i]!.id} arrive together and leave only ${gap} units`);
        assert.ok(gap > HIT_HALF_W * 2 + 16, 'he would not fit');
      }
    }
    const share = bad.length / s.length;
    assert.ok(share > 0.22 && share < 0.6, `seed ${seed}: ${Math.round(share * 100)}% hazards`);
  }
});

/**
 * Could somebody who moves at most `speed` units a second have dodged every hazard for `horizonMs`?
 * Every position he could be standing in is kept (as bins of a few units); each moment he may have
 * moved as far as his speed allows, and may not be standing in anything that hurts. If at some moment
 * there is nowhere left, the rain is unfair.
 */
function dodgeable(seed: number, horizonMs: number, speed: number): { ok: boolean; failedAt: number | null; room: number } {
  const bin = 4, dt = 8;
  const rain = new Rain(seed);
  rain.ensure(horizonMs);
  const hazards = rain.items.filter(i => isBad(i.kind));
  const nb = Math.floor((ARENA_W - 2 * HIT_HALF_W) / bin) + 1;
  const reachBins = Math.floor(speed * dt / 1000 / bin);
  let reach = new Array<boolean>(nb).fill(true);
  let room = nb;
  let from = 0;
  const shrink = 8;                                        // the same forgiveness the simulation gives
  for (let t = 0; t <= horizonMs; t += dt) {
    const blocked = new Array<boolean>(nb).fill(false);
    for (let k = from; k < hazards.length; k++) {
      const it = hazards[k]!;
      if (it.t > t) break;
      const y = itemY(it, t), top = y - it.h / 2;
      if (top > 700) { if (k === from) from++; continue; }
      if (!(y + it.h / 2 - shrink > HIT_TOP && top + shrink < HIT_BOTTOM)) continue;
      const lo = it.x - it.w / 2 + shrink - HIT_HALF_W, hi = it.x + it.w / 2 - shrink + HIT_HALF_W;
      for (let b = 0; b < nb; b++) { const cx = HIT_HALF_W + b * bin; if (cx > lo && cx < hi) blocked[b] = true; }
    }
    const next = new Array<boolean>(nb).fill(false);
    let free = 0;
    for (let b = 0; b < nb; b++) {
      if (blocked[b]) continue;
      for (let d = -reachBins; d <= reachBins; d++) { const c = b + d; if (c >= 0 && c < nb && reach[c]) { next[b] = true; free++; break; } }
    }
    if (free === 0) return { ok: false, failedAt: t, room: 0 };
    room = Math.min(room, free);
    reach = next;
  }
  return { ok: true, failedAt: null, room };
}

test('however long it goes on, there is always somewhere to stand — proved by search, at the speed of a finger and of a key', () => {
  for (const speed of [560, 800]) {
    let tightest = 1e9;
    for (let seed = 1; seed <= 16; seed++) {
      const r = dodgeable(seed * 7919, 420_000, speed);
      assert.ok(r.ok, `seed ${seed}: nowhere to stand at ${((r.failedAt ?? 0) / 1000).toFixed(1)} s, moving ${speed} units a second`);
      tightest = Math.min(tightest, r.room);
    }
    // 4 units a bin: even the tightest moment of all leaves him more than his own width to choose from.
    assert.ok(tightest * 4 >= 2 * HIT_HALF_W, `speed ${speed}: the tightest moment leaves only ${tightest * 4} units`);
  }
});

test('the two things that hurt are named exactly as asked', () => {
  assert.equal(BAD_LABEL.danger, 'საფრთხე');
  assert.equal(BAD_LABEL.surrender, 'დანებებული შავი');
});

test('what each is worth, and the ranks by hands played', () => {
  assert.deepEqual(POINTS, { bronze: 1, silver: 3, gold: 5, cup: 10 });
  assert.equal(pointsOf({ bronze: 4, silver: 2, gold: 1, cup: 1 }), 4 + 6 + 5 + 10);
  assert.equal(rankOf(0).name, 'ახალბედა');
  assert.equal(rankOf(4).name, 'ახალბედა');
  assert.equal(rankOf(5).name, 'Soldato');
  assert.equal(rankOf(40).name, 'Consigliere');
  assert.equal(rankOf(39).next?.name, 'Consigliere');
  assert.equal(rankOf(10_000).name, 'Don');
  assert.equal(rankOf(10_000).next, null);
  assert.equal(RANKS.find(r => r.name === 'Consigliere')?.color, '#3d8bff', 'the star is blue');
});

// ── The run, played ────────────────────────────────────────────────────────────

/** A rain that is exactly the things given, and nothing else, however long it is asked for. */
function fixed(items: Item[]): Rain {
  const r = new Rain(1);
  r.items.length = 0;
  r.items.push(...items);
  (r as unknown as { t: number }).t = Infinity;
  return r;
}
/** One thing, falling straight down the middle, in an otherwise empty rain. */
function lone(kind: Item['kind'], x = 180, t = 0, vy = 300): Item[] {
  const { w, h } = SIZE[kind];
  return [{ id: 0, kind, t, x, vy, w, h, arrive: t + Math.round(1000 * PLAYER_TOP / vy) }];
}
const play = (s: ReturnType<typeof createSim>, to: number, x: number) => stepSim(s, to, x);

test('standing under a medal catches it, and it is worth what it should be', () => {
  const s = createSim(fixed(lone('gold')));
  play(s, 4000, 180);
  assert.equal(s.counts.gold, 1);
  assert.equal(scoreOf(s), 5);
  assert.equal(s.active.length, 0);
  const ev = drainEvents(s);
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0] && { type: ev[0].type, points: (ev[0] as { points: number }).points }, { type: 'catch', points: 5 });
  assert.equal(drainEvents(s).length, 0, 'events are handed out once');
});

test('a medal he is not under is simply missed', () => {
  const s = createSim(fixed(lone('cup')));
  play(s, 5000, 40);
  assert.equal(scoreOf(s), 0);
  assert.equal(s.lives, LIVES);
  assert.equal(s.active.length, 0, 'what has fallen past is gone');
});

test('a hazard costs a life, then he is safe for a moment — then he is not', () => {
  const sched: Item[] = [...lone('danger', 180, 0, 300), ...lone('surrender', 180, 200, 300).map(i => ({ ...i, id: 1 })), ...lone('danger', 180, 2600, 300).map(i => ({ ...i, id: 2 }))];
  const s = createSim(fixed(sched));
  play(s, 3100, 180);                // the first two arrive within 200 ms of each other
  assert.equal(s.lives, LIVES - 1, 'the second hazard hurt while he was protected');
  assert.ok(s.t >= 3100);
  play(s, 5600, 180);                // the third comes long after the protection ended
  assert.equal(s.lives, LIVES - 2);
  assert.equal(s.hits, 2);
});

test('a hazard he is clear of does nothing, even close', () => {
  const s = createSim(fixed(lone('surrender', 180)));
  play(s, 4000, 180 + 100 / 2 + HIT_HALF_W + 9);       // just outside the solid part of the badge
  assert.equal(s.lives, LIVES);
});

test('three hits end it', () => {
  const sched: Item[] = [0, 1, 2].map(i => ({ ...lone('danger', 180, i * 3000, 400)[0]!, id: i }));
  const s = createSim(fixed(sched));
  play(s, 30_000, 180);
  assert.equal(s.over, true);
  assert.equal(s.lives, 0);
  assert.equal(s.hits, 3);
  assert.ok(s.endedAt! < 30_000);
  assert.ok(drainEvents(s).some(e => e.type === 'over'));
  const t = s.t;
  play(s, 40_000, 180);
  assert.equal(s.t, t, 'a finished run does not run on');
});

test('there is no clock: with nothing to hurt him, a run goes on as long as anybody cares to play', () => {
  const s = createSim(fixed([]));
  play(s, 600_000, 180);
  assert.equal(s.over, false);
  assert.equal(s.endedAt, null);
  assert.equal(s.t, 600_000);
  assert.equal(s.lives, LIVES);
});

test('while he is protected he can be seen to be', () => {
  // A hazard dropped at 0 ms at 300 units a second touches him a little after 1.8 s.
  const s = createSim(fixed(lone('danger', 180, 0, 300)));
  play(s, 1700, 180);
  assert.equal(s.hits, 0);
  assert.equal(isInvulnerable(s), false);
  play(s, 2000, 180);
  assert.equal(s.hits, 1);
  assert.equal(isInvulnerable(s), true);
  play(s, 2000 + INVULN_MS + STEP_MS, 180);
  assert.equal(isInvulnerable(s), false);
});

test('a slow phone and a fast one play the same run', () => {
  const path = (t: number) => ARENA_W / 2 + 120 * Math.sin(t / 700);   // a test input only; the rules never use it
  const run = (frame: number) => {
    const s = createSim(new Rain(424242));
    // The input is constant inside each 80 ms window, so frames of 8, 16 or 80 ms all see the same one.
    for (let t = frame; !s.over && t <= 90_000; t += frame) stepSim(s, t, path(Math.floor((t - 1) / 80) * 80));
    return { counts: s.counts, hits: s.hits, endedAt: s.endedAt };
  };
  assert.deepEqual(run(8), run(16));
  assert.deepEqual(run(16), run(80));
});

test('an honest run never claims more than the server will allow', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rain = new Rain(seed * 104729);
    const r = mulberry32(seed);
    const s = createSim(rain);
    let x = ARENA_W / 2, target = x;
    for (let t = 16; !s.over && t < 900_000; t += 16) {
      if (r() < 0.04) target = r() * ARENA_W;           // wanders, catches and gets hit by chance
      x += Math.max(-9, Math.min(9, target - x));
      stepSim(s, t, x);
    }
    assert.ok(s.over, `seed ${seed}: it never ended`);
    const ceiling = arrived(new Rain(seed * 104729), s.endedAt!);
    for (const k of ['bronze', 'silver', 'gold', 'cup'] as const) {
      assert.ok(s.counts[k] <= ceiling.counts[k], `seed ${seed}: ${k} ${s.counts[k]} > ${ceiling.counts[k]}`);
    }
    assert.ok(s.hits <= Math.min(LIVES, ceiling.hazards), `seed ${seed}: hits ${s.hits}`);
  }
});

test('a run always ends, even for somebody who never moves', () => {
  for (const seed of [99, 5, 2024]) {
    const idle = createSim(new Rain(seed));
    stepSim(idle, 900_000, 180);
    assert.equal(idle.over, true, `seed ${seed}: standing still never ended it`);
    assert.ok(idle.endedAt! < 120_000, `seed ${seed}: standing still lasted ${idle.endedAt} ms`);
  }
});

test('the first twelve seconds are gentler on hazards than the rest', () => {
  let early = 0, earlyN = 0, late = 0, lateN = 0;
  for (let seed = 1; seed <= 300; seed++) {
    for (const it of makeSchedule(seed * 7919)) {
      if (it.t < 12_000) { earlyN++; if (isBad(it.kind)) early++; } else { lateN++; if (isBad(it.kind)) late++; }
    }
  }
  assert.ok(early / earlyN < late / lateN - 0.03, `${(early / earlyN * 100).toFixed(1)}% early vs ${(late / lateN * 100).toFixed(1)}% after`);
});


test('somebody who sits down to watch in the middle of a round starts where the rain is: nothing is caught or lost for the time skipped', () => {
  const rain = new Rain(777);
  const sim = createSim(rain);
  seekSim(sim, 90_000);
  assert.equal(sim.t, 90_000);
  assert.equal(sim.over, false, 'the copy was out before it began');
  assert.equal(sim.hits, 0);
  assert.equal(sim.lives, LIVES);
  assert.deepEqual(sim.counts, emptyCounts(), 'something was caught in time that was skipped');
  // what is in the air is in the air, and what has already fallen is gone
  assert.ok(sim.active.length > 0, 'an hour-and-a-half in, nothing at all is falling?');
  for (const it of sim.active) {
    assert.ok(it.t <= 90_000, 'something that has not appeared yet is falling');
    assert.ok(itemY(it, 90_000) - it.h / 2 <= ARENA_H + 10, 'something that has already fallen is still there');
  }
  // the next thing to appear is the first that has not
  rain.ensure(95_000);                       // the rain is made only as far as it is asked for
  assert.ok(rain.items[sim.next - 1]!.t <= 90_000 && rain.items[sim.next]!.t > 90_000);
  // and from there it is like any other run, in the very same rain: a copy that is seeked and one that was played agree on what comes next
  assert.equal(isInvulnerable(sim), true, 'the first moments after the seek could hurt');
  stepSim(sim, 91_000, 180);
  assert.equal(sim.t, 91_000);
  assert.ok(!sim.over || sim.hits >= LIVES, 'it ended without three hits');
});

test('seeking early is the same as not seeking: the start of the round is the start of the rain', () => {
  const a = createSim(new Rain(5)), b = createSim(new Rain(5));
  seekSim(a, 0);
  stepSim(a, 20_000, 180); stepSim(b, 20_000, 180);
  assert.deepEqual(a.counts, b.counts);
  assert.equal(a.hits, b.hits);
});

test('a copy of somebody else\'s run is given its lives back: it may run out a moment before the real one, and must not stop', () => {
  const sim = createSim(new Rain(99));
  stepSim(sim, 900_000, 180);                      // standing still: it is out
  assert.equal(sim.over, true);
  reviveSim(sim);
  assert.equal(sim.over, false);
  assert.equal(sim.lives, LIVES);
  assert.equal(sim.hits, 0);
  assert.equal(sim.endedAt, null);
  const t = sim.t;
  assert.equal(isInvulnerable(sim), true, 'a revived copy could be hit at once');
  stepSim(sim, t + 500, 180);
  assert.equal(sim.over, false);
  assert.ok(sim.t >= t + 500, 'a revived copy did not play on');
});
