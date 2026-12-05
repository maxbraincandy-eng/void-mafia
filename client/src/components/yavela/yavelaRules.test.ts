/**
 * ყაველას თავგადასავალი — the rain, and what happens when he stands in it.
 *
 * Two things are checked that a player would never be able to explain but would certainly feel.
 * First, the schedule must come out the same wherever and whenever it is made (the golden test: the
 * server's copy of the file is checked against these very numbers), and it must be fair — hazards
 * never form a wall he cannot slip through. Second, an honest round must never exceed what the
 * server will allow: every claim the simulation can produce is under the ceiling `arrived` sets,
 * because a rule that rejects honest players is worse than none.
 *
 *   npx tsx --test src/components/yavela/yavelaRules.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  makeSchedule, mulberry32, arrived, pointsOf, rankOf, isBad, BAD_LABEL, SIZE, POINTS, RANKS,
  ARENA_W, ROUND_MS, LIVES, INVULN_MS, PLAYER_TOP, HIT_HALF_W, type Item,
} from './yavelaSchedule.js';
import { createSim, stepSim, drainEvents, scoreOf, isInvulnerable, STEP_MS } from './yavelaSim.js';

/** The same fixture sits in the server's test. If one file changes and the other does not, this fails. */
const GOLDEN = {
  // Chosen because its early rain depends on the warm-up: a seed that did not would not notice it go.
  seed: 20241206,
  length: 130,
  hash: 247421673,
  counts: { silver: 27, danger: 18, bronze: 60, surrender: 19, gold: 5, cup: 1 },
  first: [
    { id: 0, kind: 'silver', t: 700, x: 220, vy: 208, w: 44, h: 44, arrive: 3287 },
    { id: 1, kind: 'danger', t: 1349, x: 88, vy: 200, w: 92, h: 50, arrive: 4039 },
    { id: 2, kind: 'silver', t: 2133, x: 263, vy: 209, w: 44, h: 44, arrive: 4707 },
    { id: 3, kind: 'bronze', t: 2803, x: 195, vy: 190, w: 44, h: 44, arrive: 5635 },
  ],
};
const KINDS = ['cup', 'gold', 'silver', 'bronze', 'danger', 'surrender'];
function fingerprint(items: Item[]): number {
  let h = 0;
  for (const it of items) h = (h * 31 + it.t * 17 + it.x * 7 + it.vy * 3 + KINDS.indexOf(it.kind) * 11 + it.arrive) % 1000000007;
  return h;
}

test('the same seed always makes the same round, and nobody else\'s', () => {
  assert.deepEqual(makeSchedule(7), makeSchedule(7));
  assert.notDeepEqual(makeSchedule(7), makeSchedule(8));
  const r = mulberry32(1), r2 = mulberry32(1);
  assert.deepEqual([r(), r(), r()], [r2(), r2(), r2()]);
});

test('golden: the schedule for the fixture seed is exactly this, on every machine', () => {
  const s = makeSchedule(GOLDEN.seed);
  assert.equal(s.length, GOLDEN.length);
  assert.equal(fingerprint(s), GOLDEN.hash);
  assert.deepEqual(s.slice(0, 4), GOLDEN.first);
  const counts: Record<string, number> = {};
  for (const it of s) counts[it.kind] = (counts[it.kind] ?? 0) + 1;
  assert.deepEqual(counts, GOLDEN.counts);
});

test('every round is fair: in bounds, in order, and a wall of hazards never forms', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = makeSchedule(seed * 7919);
    assert.ok(s.length > 90 && s.length < 170, `seed ${seed}: ${s.length} items`);
    let lastCup = -1e9;
    s.forEach((it, i) => {
      assert.equal(it.id, i);
      assert.ok(i === 0 || it.t >= s[i - 1]!.t, 'out of order');
      assert.ok(it.x - it.w / 2 >= 9 && it.x + it.w / 2 <= ARENA_W - 9, `seed ${seed}: item ${i} leaves the arena`);
      assert.ok(it.arrive > it.t && it.vy >= 150 && it.vy <= 560);
      assert.deepEqual({ w: it.w, h: it.h }, SIZE[it.kind]);
      if (it.kind === 'cup') { assert.ok(it.t - lastCup > 5000, 'two cups at once'); lastCup = it.t; }
      // Hazards that overlap in time must leave a gap he fits through — body, plus room to move.
      for (let j = i - 1; j >= 0 && it.t - s[j]!.t < 600; j--) {
        const o = s[j]!;
        if (isBad(it.kind) && isBad(o.kind)) {
          const gap = Math.abs(it.x - o.x) - (it.w + o.w) / 2;
          assert.ok(gap >= 80, `seed ${seed}: hazards ${j} and ${i} leave only ${gap} units`);
          assert.ok(gap > HIT_HALF_W * 2 + 16, 'he would not fit');
        }
      }
    });
    const bad = s.filter(it => isBad(it.kind)).length / s.length;
    assert.ok(bad > 0.22 && bad < 0.5, `seed ${seed}: ${Math.round(bad * 100)}% hazards`);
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

// ── The round, played ──────────────────────────────────────────────────────────

/** One thing, falling straight down the middle, in an otherwise empty round. */
function lone(kind: Item['kind'], x = 180, t = 0, vy = 300): Item[] {
  const { w, h } = SIZE[kind];
  return [{ id: 0, kind, t, x, vy, w, h, arrive: t + Math.round(1000 * PLAYER_TOP / vy) }];
}
const play = (s: ReturnType<typeof createSim>, to: number, x: number) => stepSim(s, to, x);

test('standing under a medal catches it, and it is worth what it should be', () => {
  const s = createSim(lone('gold'));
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
  const s = createSim(lone('cup'));
  play(s, 5000, 40);
  assert.equal(scoreOf(s), 0);
  assert.equal(s.lives, LIVES);
  assert.equal(s.active.length, 0, 'what has fallen past is gone');
});

test('a hazard costs a life, then he is safe for a moment — then he is not', () => {
  const sched: Item[] = [...lone('danger', 180, 0, 300), ...lone('surrender', 180, 200, 300).map(i => ({ ...i, id: 1 })), ...lone('danger', 180, 2600, 300).map(i => ({ ...i, id: 2 }))];
  const s = createSim(sched);
  play(s, 3100, 180);                // the first two arrive within 200 ms of each other
  assert.equal(s.lives, LIVES - 1, 'the second hazard hurt while he was protected');
  assert.ok(s.t >= 3100);
  play(s, 5600, 180);                // the third comes long after the protection ended
  assert.equal(s.lives, LIVES - 2);
  assert.equal(s.hits, 2);
});

test('a hazard he is clear of does nothing, even close', () => {
  const s = createSim(lone('surrender', 180));
  play(s, 4000, 180 + 100 / 2 + HIT_HALF_W + 9);       // just outside the solid part of the badge
  assert.equal(s.lives, LIVES);
});

test('three hits end it', () => {
  const sched: Item[] = [0, 1, 2].map(i => ({ ...lone('danger', 180, i * 3000, 400)[0]!, id: i }));
  const s = createSim(sched);
  play(s, 30_000, 180);
  assert.equal(s.over, true);
  assert.equal(s.reason, 'lives');
  assert.equal(s.lives, 0);
  assert.equal(s.hits, 3);
  assert.ok(s.endedAt! < 30_000);
  const t = s.t;
  play(s, 40_000, 180);
  assert.equal(s.t, t, 'a finished round does not run on');
});

test('the round ends when the time does', () => {
  const s = createSim([], 5000);
  play(s, 99_999, 180);
  assert.equal(s.over, true);
  assert.equal(s.reason, 'time');
  assert.equal(s.endedAt, 5000);
  assert.equal(s.t, 5000);
});

test('while he is protected he can be seen to be', () => {
  // A hazard dropped at 0 ms at 300 units a second touches him a little after 1.8 s.
  const s = createSim(lone('danger', 180, 0, 300));
  play(s, 1700, 180);
  assert.equal(s.hits, 0);
  assert.equal(isInvulnerable(s), false);
  play(s, 2000, 180);
  assert.equal(s.hits, 1);
  assert.equal(isInvulnerable(s), true);
  play(s, 2000 + INVULN_MS + STEP_MS, 180);
  assert.equal(isInvulnerable(s), false);
});

test('a slow phone and a fast one play the same round', () => {
  const sched = makeSchedule(424242);
  const path = (t: number) => ARENA_W / 2 + 120 * Math.sin(t / 700);   // a test input only; the rules never use it
  const run = (frame: number) => {
    const s = createSim(sched);
    // The input is constant inside each 80 ms window, so frames of 8, 16 or 80 ms all see the same one.
    for (let t = frame; !s.over && t <= ROUND_MS + frame; t += frame) stepSim(s, t, path(Math.floor((t - 1) / 80) * 80));
    return { counts: s.counts, hits: s.hits, endedAt: s.endedAt };
  };
  assert.deepEqual(run(8), run(16));
  assert.deepEqual(run(16), run(80));
});

test('an honest round never claims more than the server will allow', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const sched = makeSchedule(seed * 104729);
    const r = mulberry32(seed);
    const s = createSim(sched);
    let x = ARENA_W / 2, target = x;
    for (let t = 16; !s.over; t += 16) {
      if (r() < 0.04) target = r() * ARENA_W;           // wanders, catches and gets hit by chance
      x += Math.max(-9, Math.min(9, target - x));
      stepSim(s, t, x);
    }
    const ceiling = arrived(sched, s.endedAt!);
    for (const k of ['bronze', 'silver', 'gold', 'cup'] as const) {
      assert.ok(s.counts[k] <= ceiling.counts[k], `seed ${seed}: ${k} ${s.counts[k]} > ${ceiling.counts[k]}`);
    }
    assert.ok(s.hits <= Math.min(LIVES, ceiling.hazards), `seed ${seed}: hits ${s.hits}`);
  }
});

test('a round always ends, even for somebody who never moves', () => {
  const s = createSim(makeSchedule(99));
  stepSim(s, ROUND_MS + 1, 180);
  assert.equal(s.over, true);
  assert.ok(s.reason === 'time' || s.reason === 'lives');
  assert.ok(s.endedAt! <= ROUND_MS);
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
