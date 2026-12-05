/**
 * დაასწარი სკიტლსებს — the rules, driven with a clock the test controls.
 *
 * The game is all timing: the wait before the seat opens, the false alarm inside it, the speed
 * Skittles reaches for the chair at. What can go quietly wrong is a timer that outlives its round —
 * a seat that "opens" after the player already jumped the gun and lost the life, a clock that keeps
 * running while the screen is hidden — so most of these tests move time and look at what is left.
 *
 *   npx tsx --test src/components/skittles/skittlesLogic.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  SkittlesEngine, SCENES, FAKE, EARLY, PEOPLE, LIVES, START_SPEED, MIN_SPEED, PAUSE_MS, FAKE_MS,
  nextSpeed, rankOf, shareText, planWait, initialView,
  type Clock, type Env, type GameEvent, type View,
} from './skittlesLogic.js';

/** A clock that only moves when told to; timers run in time order. */
class FakeClock implements Clock {
  t = 0;
  private n = 0;
  private queue: Array<{ at: number; id: number; fn: () => void; dead: boolean }> = [];
  now() { return this.t; }
  after(ms: number, fn: () => void) {
    const e = { at: this.t + ms, id: this.n++, fn, dead: false };
    this.queue.push(e);
    return () => { e.dead = true; };
  }
  pending() { return this.queue.filter(e => !e.dead).length; }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const next = this.queue.filter(e => !e.dead).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next || next.at > end) break;
      this.queue = this.queue.filter(e => e !== next);
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

/**
 * A game with a queue of "random" numbers; once it runs dry every draw is 0.5 — a wait of 2800 ms
 * and no false alarm, which is the plain round most tests want.
 */
function game(opts: { best?: number; q?: number[] } = {}) {
  const clock = new FakeClock();
  const q = [...(opts.q ?? [])];
  const events: GameEvent[] = [];
  const saved: number[] = [];
  const views: View[] = [];
  const env: Env = { rng: () => (q.length ? q.shift()! : 0.5), clock, loadBest: () => opts.best ?? 0, saveBest: n => saved.push(n) };
  const engine = new SkittlesEngine(env, v => views.push(v), e => events.push(e));
  return { clock, engine, events, saved, views, q, get v() { return engine.view; } };
}
const PLAIN_WAIT = 2800; // 1300 + 0.5 × 3000

test('nobody is ahead of the player at the start, and the wait is never short', () => {
  const v = initialView(4);
  assert.equal(v.phase, 'idle');
  assert.equal(v.lives, LIVES);
  assert.equal(v.speed, START_SPEED);
  assert.equal(v.best, 4);
  assert.equal(v.count, '10/10');
  assert.equal(PEOPLE.length, 9, 'nine people and one empty chair make a lobby of ten');
  for (const s of SCENES) for (const k of ['title', 'waiting', 'go', 'button', 'slot'] as const) assert.ok(s[k].length > 0, `${s.title}: ${k}`);
});

test('the first round never lies to the player; later ones sometimes do', () => {
  assert.equal(planWait(() => 0, 0).fakeAt, null, 'a false alarm before any seat was taken');
  const plain = planWait(() => 0.99, 3);
  assert.equal(plain.fakeAt, null);
  assert.ok(plain.goAfter >= 1300 && plain.goAfter < 4300);
  // First draw is the wait, second decides the false alarm (below 0.4 is one).
  let i = 0;
  const lying = planWait(() => [0.5, 0.1][i++]!, 3);
  assert.equal(lying.fakeAt, 1400, 'the false alarm comes half-way through the wait');
  assert.equal(lying.goAfter, 3800, 'and the wait is a second longer for it');
});

test('Skittles gets faster with every seat the player takes, and stops at 230', () => {
  assert.equal(nextSpeed(720), 682);
  let s = START_SPEED, steps = 0;
  while (s > MIN_SPEED) { s = nextSpeed(s); steps++; }
  assert.equal(s, MIN_SPEED);
  assert.equal(steps, 13);
  assert.equal(nextSpeed(MIN_SPEED), MIN_SPEED);
});

test('the rank follows the score', () => {
  assert.equal(rankOf(0), 'სკიტლსის მსხვერპლი');
  assert.equal(rankOf(2), 'სკიტლსის მსხვერპლი');
  assert.equal(rankOf(3), 'ლობის ბინადარი');
  assert.equal(rankOf(6), 'ლობის ბინადარი');
  assert.equal(rankOf(7), 'სწრაფი ხელი');
  assert.equal(rankOf(11), 'სწრაფი ხელი');
  assert.equal(rankOf(12), 'სკიტლსის კოშმარი');
  assert.ok(shareText(7).includes('7-ჯერ') && shareText(7).includes('სწრაფი ხელი') && shareText(7).includes('voidmafia.one'));
});

test('a tap starts the game; the seat opens after the wait, and not a moment before', () => {
  const g = game();
  assert.equal(g.v.phase, 'idle');
  g.engine.tap();
  assert.equal(g.v.phase, 'wait');
  assert.equal(g.v.button.text, 'მოიცადე...');
  assert.equal(g.v.slot.state, 'wait');
  g.clock.advance(PLAIN_WAIT - 1);
  assert.equal(g.v.phase, 'wait', 'the seat opened early');
  g.clock.advance(1);
  assert.equal(g.v.phase, 'go');
  assert.equal(g.v.button.tone, 'go');
  assert.equal(g.v.slot.state, 'open');
  assert.equal(g.v.count, '9/10');
  const scene = SCENES.find(s => s.title === g.v.sceneTitle)!;
  assert.equal(g.v.button.text, scene.button);
  assert.equal(g.v.sceneText, scene.go);
  assert.deepEqual(g.events, ['start', 'open']);
});

test('taking the seat in time scores, reports both speeds, and makes him quicker', () => {
  const g = game();
  g.engine.tap();
  g.clock.advance(PLAIN_WAIT);
  g.clock.advance(300);
  g.engine.tap();
  assert.equal(g.v.phase, 'res');
  assert.equal(g.v.score, 1);
  assert.equal(g.v.lives, LIVES);
  assert.equal(g.v.result, `შენ: 300 მწ · სკიტლსი: ${START_SPEED} მწ`);
  assert.equal(g.v.speed, START_SPEED - 38, 'the next round he is quicker');
  assert.equal(g.v.slot.state, 'you');
  assert.equal(g.v.mood, 'shock');
  assert.equal(g.v.button.text, 'დაასწარი!');
  assert.deepEqual(g.saved, [1], 'a new best is kept');
  // His reach for the chair was cancelled: nothing happens when it would have been.
  g.clock.advance(START_SPEED);
  assert.equal(g.v.lives, LIVES, 'he took a seat the player already had');
  assert.deepEqual(g.events, ['start', 'open', 'won']);
});

test('a best that is not beaten is not overwritten', () => {
  const g = game({ best: 5 });
  assert.equal(g.v.best, 5);
  g.engine.tap();
  g.clock.advance(PLAIN_WAIT);
  g.engine.tap();
  assert.equal(g.v.best, 5);
  assert.deepEqual(g.saved, []);
});

test('too slow: he takes the seat, a life goes, and the next round follows', () => {
  const g = game();
  g.engine.tap();
  g.clock.advance(PLAIN_WAIT);
  g.clock.advance(START_SPEED);
  assert.equal(g.v.phase, 'res');
  assert.equal(g.v.lives, LIVES - 1);
  assert.equal(g.v.score, 0);
  assert.equal(g.v.slot.state, 'sk');
  assert.equal(g.v.mood, 'win');
  assert.equal(g.v.button.tone, 'bad');
  assert.equal(g.v.result, `სკიტლსი შევიდა ${START_SPEED} მწ-ში. შენ ვერ მოასწარი.`);
  g.engine.tap();
  assert.equal(g.v.phase, 'res', 'a tap in the pause must do nothing');
  g.clock.advance(PAUSE_MS);
  assert.equal(g.v.phase, 'wait');
  assert.deepEqual(g.events, ['start', 'open', 'grabbed']);
});

test('pressing too early costs a life — and the old round does not come back to life', () => {
  const g = game();
  g.engine.tap();
  g.clock.advance(1000);
  g.engine.tap();
  assert.equal(g.v.phase, 'res');
  assert.equal(g.v.lives, LIVES - 1);
  assert.equal(g.v.bubble, 'ხა-ხა! ადრე დააჭირე.');
  assert.ok(EARLY.includes(g.v.result));
  assert.equal(g.v.button.text, 'ნაადრევად!');
  // The seat that was due at 2800 must not open: the next round began at 1000 + the pause (2700),
  // and its own seat is not due until 2700 + 2800.
  g.clock.advance(PAUSE_MS);
  assert.equal(g.v.phase, 'wait');
  g.clock.advance(300);                                  // t = 3000, past the moment the old seat was due
  assert.equal(g.v.phase, 'wait', 'the cancelled round opened its seat anyway');
  assert.equal(g.v.lives, LIVES - 1);
  assert.deepEqual(g.events, ['start', 'early']);
});

test('a false alarm is orange and wrong to tap; left alone it passes and the seat still opens', () => {
  const g = game();
  g.engine.tap(); g.clock.advance(PLAIN_WAIT); g.engine.tap();     // one seat taken, so a false alarm is allowed
  g.q.push(0, 0.5, 0.1);                                           // next round: first scene, a 2800 ms wait, "lie"
  g.clock.advance(PAUSE_MS);
  assert.equal(g.v.phase, 'wait');
  g.clock.advance(1399);
  assert.equal(g.v.phase, 'wait');
  g.clock.advance(1);
  assert.equal(g.v.phase, 'fake');
  assert.equal(g.v.button.tone, 'fake');
  assert.equal(g.v.button.text, 'ჯერ არა...');
  assert.ok(FAKE.includes(g.v.sceneText));
  assert.ok(g.events.includes('fake'));
  g.clock.advance(FAKE_MS - 1);
  assert.equal(g.v.phase, 'fake');
  g.clock.advance(1);
  assert.equal(g.v.phase, 'wait', 'the false alarm did not pass');
  assert.equal(g.v.sceneText, SCENES[0]!.waiting);
  g.clock.advance(3800 - 1400 - FAKE_MS - 1);
  assert.equal(g.v.phase, 'wait');
  g.clock.advance(1);
  assert.equal(g.v.phase, 'go', 'the real seat did not open after the false alarm');
});

test('tapping during the false alarm is the same mistake as tapping early', () => {
  const g = game();
  g.engine.tap(); g.clock.advance(PLAIN_WAIT); g.engine.tap();
  g.q.push(0, 0.5, 0.1);
  g.clock.advance(PAUSE_MS + 1400);
  assert.equal(g.v.phase, 'fake');
  g.engine.tap();
  assert.equal(g.v.phase, 'res');
  assert.equal(g.v.lives, LIVES - 1);
  assert.equal(g.v.bubble, 'ხა-ხა! ადრე დააჭირე.');
  // The seat that round was going to open at 3800 never does, so no second life goes for it.
  g.clock.advance(PAUSE_MS - 1);
  assert.equal(g.v.phase, 'res');
  g.clock.advance(1 + 2400);
  assert.equal(g.v.lives, LIVES - 1, 'the cancelled seat took another life');
  assert.ok(g.v.phase === 'wait' || g.v.phase === 'go');
});

test('three lives, then the end — with the right words — and a tap starts over', () => {
  const g = game();
  g.engine.tap();
  for (let i = 0; i < LIVES; i++) {
    g.clock.advance(500);
    g.engine.tap();                     // too early, each time
    g.clock.advance(PAUSE_MS);
  }
  assert.equal(g.v.phase, 'over');
  assert.equal(g.v.lives, 0);
  assert.equal(g.v.over?.title, 'სკიტლსმა ყველაფერი დაგასწრო');
  assert.equal(g.v.over?.rank, 'წოდება: სკიტლსის მსხვერპლი');
  assert.equal(g.v.over?.text, 'სკიტლსი უკვე შემდეგ ლობში ზის და შენ გელოდება.');
  assert.equal(g.v.button.text, 'თავიდან');
  assert.equal(g.events.at(-1), 'over');
  assert.equal(g.clock.pending(), 0, 'a clock is still running on the game-over screen');

  g.engine.tap();
  assert.equal(g.v.phase, 'wait');
  assert.equal(g.v.lives, LIVES);
  assert.equal(g.v.score, 0);
  assert.equal(g.v.speed, START_SPEED);
  assert.equal(g.v.over, null);
});

test('the end of a good game says so', () => {
  const g = game();
  g.engine.tap();
  for (let i = 0; i < 7; i++) { g.clock.advance(PLAIN_WAIT); g.engine.tap(); g.clock.advance(PAUSE_MS); }
  assert.equal(g.v.score, 7);
  for (let i = 0; i < LIVES; i++) { g.clock.advance(100); g.engine.tap(); g.clock.advance(PAUSE_MS); }
  assert.equal(g.v.phase, 'over');
  assert.equal(g.v.over?.title, 'სკიტლსს 7-ჯერ დაასწარი');
  assert.equal(g.v.over?.rank, 'წოდება: სწრაფი ხელი');
  assert.equal(g.v.over?.text, 'სკიტლსი ამბობს, რომ ლაგი ჰქონდა. ნუ დაუჯერებ.');
  assert.equal(g.v.best, 7, 'the best was not kept through the end');
});

test('the best score survives a restart', () => {
  const g = game();
  g.engine.tap(); g.clock.advance(PLAIN_WAIT); g.engine.tap(); g.clock.advance(PAUSE_MS);
  for (let i = 0; i < LIVES; i++) { g.clock.advance(100); g.engine.tap(); g.clock.advance(PAUSE_MS); }
  assert.equal(g.v.phase, 'over');
  g.engine.tap();
  assert.equal(g.v.score, 0);
  assert.equal(g.v.best, 1);
});

test('nothing is lost while the screen is hidden', () => {
  const g = game();
  g.engine.tap();
  g.clock.advance(1000);
  g.engine.suspend();
  g.clock.advance(60_000);
  assert.equal(g.v.phase, 'wait');
  assert.equal(g.v.lives, LIVES);
  g.engine.tap();
  assert.equal(g.v.lives, LIVES, 'a tap on a hidden game cost a life');
  g.engine.resume();
  assert.equal(g.v.phase, 'wait', 'the interrupted round starts over');
  g.clock.advance(PLAIN_WAIT);
  assert.equal(g.v.phase, 'go');

  // Hidden with the seat open: it is not taken from the player behind their back.
  g.engine.suspend();
  g.clock.advance(START_SPEED * 3);
  assert.equal(g.v.lives, LIVES);
  g.engine.resume();
  assert.equal(g.v.phase, 'wait');
  assert.equal(g.v.lives, LIVES);
});

test('hidden during the pause, the pause carries on afterwards', () => {
  const g = game();
  g.engine.tap(); g.clock.advance(PLAIN_WAIT); g.engine.tap();
  assert.equal(g.v.phase, 'res');
  g.engine.suspend();
  g.clock.advance(30_000);
  assert.equal(g.v.phase, 'res');
  g.engine.resume();
  g.clock.advance(PAUSE_MS);
  assert.equal(g.v.phase, 'wait');
  assert.equal(g.v.score, 1);
});

test('a game that was closed makes no more moves', () => {
  const g = game();
  g.engine.tap();
  g.engine.dispose();
  const seen = g.views.length;
  g.clock.advance(60_000);
  assert.equal(g.views.length, seen, 'the screen was updated after it was closed');
  assert.deepEqual(g.events, ['start']);
  g.engine.tap();
  assert.equal(g.views.length, seen);
});
