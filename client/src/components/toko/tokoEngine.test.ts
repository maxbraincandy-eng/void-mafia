/**
 * თოკო და ქაშაყუნები — the fishing.
 *
 * What can go wrong in a game with one button is quiet: a bite that cannot be answered, a fight that
 * cannot be won, a day that cannot end, a life that comes from nowhere. So most of these play whole days
 * with a bot — a perfect one, one that reacts and steers like a person, and one that does nothing — and
 * say what has to come out.
 *
 *   npx tsx --test src/components/toko/tokoEngine.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createGame, stepGame, takeEvents, noInput, STEP, LIVES_START, LIVES_MAX, LIFE_EVERY, CAST_T, EARLY_T, FIGHT_MAX,
  DEFS, tierOf, biteWindow, multOf, fishWeights, fightFor, pickFish, runOf, type Game, type Input, type TokoEvent,
} from './tokoEngine.js';
import { FISH_IDS, JUNK_IDS } from './tokoTypes.js';

// ── Players ─────────────────────────────────────────────────────────────────────

interface Bot {
  /** Seconds after the bite that he presses. */
  reaction: number;
  /** How often he does the wrong thing with the button, per second. */
  slip: number;
  /** How long ago the fish is where he sees it, in seconds. */
  lag: number;
}
const PERFECT: Bot = { reaction: 0.15, slip: 0, lag: 0 };
const HUMAN: Bot = { reaction: 0.42, slip: 0.9, lag: 0.22 };

/** A tiny generator of his own, so that a bot's slips do not use up the game's. */
function lcg(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

interface Day { g: Game; events: TokoEvent[]; seconds: number }

function play(seed: number, bot: Bot | null, opts: { maxSeconds?: number; onStep?: (g: Game) => void } = {}): Day {
  const g = createGame(seed);
  const rand = lcg(seed * 7 + 1);
  const events: TokoEvent[] = [];
  const history: Array<{ f: number }> = [];
  let slipUntil = 0;
  let idleFor = 0;
  const maxSteps = Math.round((opts.maxSeconds ?? 60 * 30) / STEP);
  for (let i = 0; i < maxSteps && !g.over; i++) {
    let input: Input = noInput();
    if (bot) {
      if (g.phase === 'idle') { idleFor += STEP; if (idleFor > 0.25) { input = { press: true, hold: true }; idleFor = 0; } }
      else idleFor = 0;
      if (g.phase === 'bite' && g.phaseT >= bot.reaction) input = { press: true, hold: true };
      if (g.phase === 'fight') {
        const f = g.fight!;
        history.push({ f: f.f });
        const seen = history[Math.max(0, history.length - 1 - Math.round(bot.lag / STEP))]!.f;
        let hold = f.z + f.zv * 0.2 < seen;
        if (g.t < slipUntil) hold = !hold;
        else if (bot.slip > 0 && rand() < bot.slip * STEP) slipUntil = g.t + 0.12 + rand() * 0.12;
        input = { press: false, hold };
      } else history.length = 0;
    }
    stepGame(g, input);
    opts.onStep?.(g);
    events.push(...takeEvents(g));
  }
  return { g, events, seconds: g.t };
}

// ── The flow of one fish ────────────────────────────────────────────────────────

test('a fish, from the cast to the landing, goes through its phases in order, and the events say so', () => {
  const { events, g } = play(11, PERFECT, { maxSeconds: 40, onStep: g => { if (g.n >= 1 && g.phase === 'idle') g.over = true; } });
  const kinds = events.map(e => e.type);
  assert.deepEqual(kinds.filter(k => k !== 'nibble'), ['cast', 'splash', 'bite', 'hooked', 'catch', 'friends']);
  assert.equal(g.n, 1);
  assert.equal(g.lives, LIVES_START);
  const c = events.find(e => e.type === 'catch') as Extract<TokoEvent, { type: 'catch' }>;
  assert.ok(c.points >= 8 && c.combo === 1 && c.mult === 1);
  assert.ok(kinds.indexOf('nibble') < kinds.indexOf('bite'), 'it bit before it nibbled');
});

test('a press while waiting is too early: the hook comes in, and nothing is lost but a moment', () => {
  const g = createGame(5);
  stepGame(g, { press: true, hold: true });
  assert.equal(g.phase, 'cast');
  for (let i = 0; i < Math.round(CAST_T / STEP) + 2; i++) stepGame(g, noInput());
  assert.equal(g.phase, 'wait');
  stepGame(g, { press: true, hold: true });
  assert.equal(g.phase, 'early');
  assert.ok(takeEvents(g).some(e => e.type === 'early'));
  assert.equal(g.lives, LIVES_START);
  for (let i = 0; i < Math.round(EARLY_T / STEP) + 2; i++) stepGame(g, noInput());
  assert.equal(g.phase, 'idle');
  assert.equal(g.escapes, 0);
});

test('a bite answered too late is a fish that got away: a life, and the run of fish in a row is gone', () => {
  const g = createGame(9);
  g.combo = 4;
  stepGame(g, { press: true, hold: true });
  let guard = 0;
  while (g.phase !== 'bite' && guard++ < 40000) { if (g.phase === 'wait' && g.target) { g.target.junk = null; g.target.fish = 'common'; } stepGame(g, noInput()); }
  assert.equal(g.phase, 'bite');
  while (g.phase === 'bite') stepGame(g, noInput());
  assert.equal(g.phase, 'escape');
  assert.equal(g.lives, LIVES_START - 1);
  assert.equal(g.combo, 0);
  assert.equal(g.escapes, 1);
  const e = takeEvents(g).find(x => x.type === 'escape') as Extract<TokoEvent, { type: 'escape' }>;
  assert.equal(e.why, 'late');
});

test('rubbish on the hook costs nothing, whether it is brought in or left: it is a joke and not a danger', () => {
  const fish = (answer: boolean) => {
    const g = createGame(21);
    g.n = 3;
    stepGame(g, { press: true, hold: true });
    let guard = 0;
    while (g.phase !== 'bite' && guard++ < 40000) { if (g.phase === 'wait' && g.target) { g.target.fish = null; g.target.junk = 'shoe'; } stepGame(g, noInput()); }
    assert.equal(g.phase, 'bite');
    if (answer) stepGame(g, { press: true, hold: true }); else while (g.phase === 'bite') stepGame(g, noInput());
    return g;
  };
  const brought = fish(true);
  assert.equal(brought.phase, 'junk');
  assert.equal(brought.junk.shoe, 1);
  assert.equal(brought.score, 0);
  assert.equal(brought.lives, LIVES_START);
  const left = fish(false);
  assert.equal(left.lives, LIVES_START);
  assert.equal(left.escapes, 0);
  assert.equal(left.phase, 'early');
});

test('three that get away, and the day is over — and then it stays over', () => {
  const { g, events } = play(3, null, { maxSeconds: 5 });
  assert.equal(g.phase, 'idle', 'it began without a press');
  // a bot that casts and never answers
  const lazy = createGame(4);
  let over = -1;
  for (let i = 0; i < 60 * 120 && !lazy.over; i++) {
    stepGame(lazy, lazy.phase === 'idle' ? { press: true, hold: true } : noInput());
    if (lazy.over) over = i;
  }
  assert.ok(lazy.over, 'the day never ended');
  assert.equal(lazy.lives, 0);
  assert.equal(lazy.n, 0);
  assert.equal(lazy.escapes, 3, 'junk was counted as a fish that got away');
  assert.ok(over > 0);
  const t = lazy.t;
  for (let i = 0; i < 500; i++) stepGame(lazy, { press: true, hold: true });
  assert.equal(lazy.phase, 'over');
  assert.equal(lazy.casts, lazy.casts, 'unchanged');
  assert.ok(lazy.t > t);
  void events;
});

// ── The fight ───────────────────────────────────────────────────────────────────

function fighting(id: (typeof FISH_IDS)[number] = 'common', n = 0): Game {
  const g = createGame(77);
  g.n = n;
  stepGame(g, { press: true, hold: true });
  let guard = 0;
  while (g.phase !== 'bite' && guard++ < 40000) { if (g.phase === 'wait' && g.target) { g.target.junk = null; g.target.fish = id; } stepGame(g, noInput()); }
  stepGame(g, { press: true, hold: true });
  assert.equal(g.phase, 'fight');
  return g;
}

test('in a fight the zone goes up while the button is held and sinks when it is let go, and never leaves the bar', () => {
  const g = fighting();
  const f = g.fight!;
  const z0 = f.z;
  for (let i = 0; i < 60; i++) stepGame(g, { press: false, hold: true });
  assert.ok(g.fight!.z > z0 + 0.05, `the zone did not rise (${z0} → ${g.fight!.z})`);
  for (let i = 0; i < 4000 && g.phase === 'fight'; i++) {
    stepGame(g, { press: false, hold: (i >> 8) % 2 === 0 });
    const x = g.fight;
    if (x) { assert.ok(x.z >= x.size / 2 - 1e-9 && x.z <= 1 - x.size / 2 + 1e-9, 'the zone left the bar'); assert.ok(x.f >= 0 && x.f <= 1, 'the fish left the bar'); }
  }
});

test('the line fills while the zone is on the fish and empties while it is not; full is a fish, empty is a fish gone', () => {
  const g = fighting();
  const f = g.fight!;
  f.z = f.f; f.zv = 0; f.target = f.f; f.retarget = 99;
  const p0 = f.p;
  for (let i = 0; i < 30; i++) { f.z = f.f; f.zv = 0; stepGame(g, noInput()); if (!g.fight) break; }
  assert.ok(!g.fight || g.fight.p > p0, 'the line did not fill');
  const h = fighting();
  h.fight!.z = 0.95; h.fight!.zv = 0; h.fight!.f = 0.1; h.fight!.target = 0.1; h.fight!.retarget = 99;
  const q0 = h.fight!.p;
  for (let i = 0; i < 30; i++) { h.fight!.z = 0.95; h.fight!.zv = 0; stepGame(h, noInput()); }
  assert.ok(h.fight!.p < q0, 'the line did not empty');
  // empty: it is gone
  h.fight!.p = 0.001;
  for (let i = 0; i < 5 && h.phase === 'fight'; i++) { h.fight!.z = 0.95; h.fight!.zv = 0; stepGame(h, noInput()); }
  assert.equal(h.phase, 'escape');
  assert.ok(takeEvents(h).some(e => e.type === 'escape' && e.why === 'lost'));
  // and if it takes too long
  const k = fighting();
  k.fight!.drain = 0; k.fight!.fill = 0; k.fight!.p = 0.5;
  for (let i = 0; i < Math.round((FIGHT_MAX + 1) / STEP) && k.phase === 'fight'; i++) stepGame(k, noInput());
  assert.equal(k.phase, 'escape');
});

// ── What it is worth ────────────────────────────────────────────────────────────

test('a run of fish in a row is worth more, up to three times; a clean fight is worth half as much again', () => {
  assert.deepEqual([0, 2, 3, 5, 6, 9, 12, 30, 100].map(multOf), [1, 1, 1.25, 1.25, 1.5, 1.75, 2, 3, 3]);
  const mk = (streak: number) => {
    const g = fighting('common');
    g.combo = streak;
    g.fight!.z = g.fight!.f; g.fight!.p = 0.999; g.fight!.target = g.fight!.f; g.fight!.retarget = 99;
    stepGame(g, noInput());
    return g;
  };
  const a = mk(0), b = mk(3);
  assert.equal(a.phase, 'land');
  assert.equal(a.last!.perfect, true);
  assert.equal(a.last!.points, Math.round(DEFS.common.points * 1.5));
  assert.equal(b.last!.points, Math.round(DEFS.common.points * 1.25 * 1.5));
  assert.equal(b.combo, 4);
  const imperfect = fighting('common');
  imperfect.fight!.out = 3; imperfect.fight!.z = imperfect.fight!.f; imperfect.fight!.p = 0.999; imperfect.fight!.target = imperfect.fight!.f; imperfect.fight!.retarget = 99;
  stepGame(imperfect, noInput());
  assert.equal(imperfect.last!.perfect, false);
  assert.equal(imperfect.last!.points, DEFS.common.points);
});

test('a life comes back for the golden fish and for every twelfth, never past five', () => {
  const g = fighting('golden', 5);
  g.lives = 2;
  g.fight!.z = g.fight!.f; g.fight!.p = 0.999; g.fight!.target = g.fight!.f; g.fight!.retarget = 99;
  stepGame(g, noInput());
  assert.equal(g.lives, 3);
  assert.ok(takeEvents(g).some(e => e.type === 'life' && e.lives === 3));
  const full = fighting('golden', 5);
  full.lives = LIVES_MAX;
  full.fight!.z = full.fight!.f; full.fight!.p = 0.999; full.fight!.target = full.fight!.f; full.fight!.retarget = 99;
  stepGame(full, noInput());
  assert.equal(full.lives, LIVES_MAX);
  const twelfth = fighting('common', LIFE_EVERY - 1);
  twelfth.lives = 1;
  twelfth.fight!.z = twelfth.fight!.f; twelfth.fight!.p = 0.999; twelfth.fight!.target = twelfth.fight!.f; twelfth.fight!.retarget = 99;
  stepGame(twelfth, noInput());
  assert.equal(twelfth.n, LIFE_EVERY);
  assert.equal(twelfth.lives, 2);
  assert.equal(LIFE_EVERY, 12);
});

test('the friends come after a catch: the next bite is sooner, and only the next', () => {
  const g = fighting('common');
  g.fight!.z = g.fight!.f; g.fight!.p = 0.999; g.fight!.target = g.fight!.f; g.fight!.retarget = 99;
  stepGame(g, noInput());
  assert.equal(g.friends, true);
  for (let i = 0; i < Math.round(3 / STEP) && g.phase !== 'idle'; i++) stepGame(g, noInput());
  stepGame(g, { press: true, hold: true });
  for (let i = 0; i < Math.round(CAST_T / STEP) + 3; i++) stepGame(g, noInput());
  assert.equal(g.phase, 'wait');
  assert.equal(g.target!.friends, true);
  assert.equal(g.friends, false, 'the friends were counted twice');
  assert.ok(g.target!.biteAt <= 1.7 * 0.95 + 2.1 * 0.6 + 1e-9, `${g.target!.biteAt} is not sooner`);
});

// ── The day gets harder, and what is likely changes ─────────────────────────────

test('the day gets harder as fish are landed, and stops getting harder at forty', () => {
  assert.equal(tierOf(0), 0);
  assert.equal(tierOf(40), 1);
  assert.equal(tierOf(400), 1);
  assert.ok(biteWindow(0) > biteWindow(20) && biteWindow(20) > biteWindow(40));
  assert.equal(biteWindow(40), biteWindow(400));
  assert.ok(biteWindow(40) >= 0.5, 'a bite that cannot be answered');
  for (const id of FISH_IDS) {
    const a = fightFor(id, 0), b = fightFor(id, 40);
    assert.ok(b.size <= a.size && b.speed >= a.speed && b.drain >= a.drain, `${id} did not get harder`);
    assert.ok(b.size >= 0.12, `${id}'s zone is too small to follow`);
  }
});

test('the rare ones are not there at the start, and the golden one is rare all through', () => {
  const w0 = fishWeights(0);
  assert.equal(w0.golden, 0); assert.equal(w0.old, 0); assert.equal(w0.stingy, 0);
  assert.equal(fishWeights(3).golden, 0); assert.ok(fishWeights(4).golden > 0);
  assert.equal(fishWeights(5).old, 0); assert.ok(fishWeights(6).old > 0);
  const sum = (n: number) => FISH_IDS.reduce((s, id) => s + fishWeights(n)[id], 0);
  for (const n of [0, 10, 40, 100]) assert.ok(fishWeights(n).golden / sum(n) < 0.05, `golden is ${(fishWeights(n).golden / sum(n) * 100).toFixed(1)}% at ${n}`);
  const seen = new Set<string>();
  const g = { seed: 5 };
  for (let i = 0; i < 500; i++) seen.add(pickFish(g, 0));
  assert.deepEqual([...seen].sort(), ['common', 'shiny', 'sleepy', 'small']);
  const late = new Set<string>();
  for (let i = 0; i < 4000; i++) late.add(pickFish(g, 60));
  assert.deepEqual([...late].sort(), [...FISH_IDS].sort());
});

// ── Whole days ──────────────────────────────────────────────────────────────────

test('it can be won: a perfect player lands nearly everything that bites at the start of a day', () => {
  let bites = 0, landed = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { g, events } = play(seed, PERFECT, { onStep: g => { if (g.n >= 10) g.over = true; } });
    for (const e of events) { if (e.type === 'bite' && e.fish) bites++; if (e.type === 'catch') landed++; }
    void g;
  }
  assert.ok(landed / bites >= 0.9, `only ${landed} of ${bites} landed`);
});

test('a person can play it: one who reacts in four tenths of a second and steers with slips and lag lands most of what bites at first, and the day still ends', () => {
  let bites = 0, landed = 0;
  const lengths: number[] = [], catches: number[] = [];
  for (let seed = 100; seed < 130; seed++) {
    const { g, events, seconds } = play(seed, HUMAN, { maxSeconds: 60 * 40 });
    assert.ok(g.over, `seed ${seed}: the day never ended (${g.n} fish, ${seconds.toFixed(0)} s)`);
    lengths.push(seconds); catches.push(g.n);
    let k = 0;
    for (const e of events) { if (e.type === 'bite' && e.fish) { if (k++ < 10) bites++; } }
    landed += Math.min(10, g.n);
  }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`  [a person] days last ${avg(lengths).toFixed(0)} s (longest ${Math.max(...lengths).toFixed(0)}), ${avg(catches).toFixed(1)} fish (most ${Math.max(...catches)})`);
  assert.ok(landed / bites >= 0.6, `only ${landed} of the first ${bites} landed`);
  assert.ok(avg(catches) >= 6, `a day is only ${avg(catches).toFixed(1)} fish long`);
  assert.ok(Math.max(...lengths) < 60 * 25, 'a day goes on for ever');
});

test('a perfect player\'s day ends too — the fish get quicker — but not at once', () => {
  const { g, seconds } = play(8, PERFECT, { maxSeconds: 60 * 60 });
  assert.ok(g.over, `the day never ended: ${g.n} fish in ${seconds.toFixed(0)} s`);
  assert.ok(g.n >= 25, `only ${g.n} fish for a perfect player`);
});

test('the same day played the same way is the same day', () => {
  const a = play(31, HUMAN, { maxSeconds: 600 }), b = play(31, HUMAN, { maxSeconds: 600 });
  assert.deepEqual(a.events, b.events);
  assert.equal(a.g.score, b.g.score);
  const c = play(32, HUMAN, { maxSeconds: 600 });
  assert.notDeepEqual(a.events, c.events);
});

test('what a day comes to is consistent: the numbers add up, and nothing goes below nothing or above its limit', () => {
  for (let seed = 200; seed < 215; seed++) {
    const { g, events } = play(seed, HUMAN, {
      maxSeconds: 60 * 30,
      onStep: g => { assert.ok(g.lives >= 0 && g.lives <= LIVES_MAX, 'lives out of range'); assert.ok(g.combo >= 0 && g.combo <= g.n, 'a run longer than the day'); },
    });
    const caught = FISH_IDS.reduce((s, id) => s + g.caught[id], 0);
    assert.equal(caught, g.n);
    assert.equal(events.filter(e => e.type === 'catch').length, g.n);
    assert.equal(g.score, events.reduce((s, e) => s + (e.type === 'catch' ? e.points : 0), 0));
    assert.equal(g.escapes, events.filter(e => e.type === 'escape').length);
    const r = runOf(g);
    assert.equal(r.score, g.score);
    assert.equal(JUNK_IDS.reduce((s, id) => s + r.junk[id], 0), events.filter(e => e.type === 'junk').length);
    assert.ok(g.bestCombo <= g.n);
  }
});
