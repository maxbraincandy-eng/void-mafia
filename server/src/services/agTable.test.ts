/**
 * «არისტოკრატები და გლეხები»: the rules, with the clock in the test's hand.
 *   npx tsx --test src/services/agTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import * as G from './agService.js';
import { botsAct, _setBotRng } from './agBots.js';
import { SHOUTS, REPLIES, CHALLENGES, TASKS } from './agPhrases.js';

let T = 1_000_000;
beforeEach(() => { G._reset(); G._setRng(null); G._setTiming({ hold: 0 }); T = 1_000_000; G.setMatchRecorder(null); });

const ids = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);
function table(n: number, settings: Partial<G.AgSettings> = {}, opts: { guests?: number } = {}): G.AgMatch {
  const m = G.createMatch('u0', 's0', 'P0', {}, true, T);
  for (let i = 1; i < n; i++) assert.ok(G.joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {}, i < n - (opts.guests ?? 0)));
  if (Object.keys(settings).length) assert.equal(G.setSettings(m.id, 'u0', settings).ok, true);
  assert.equal(G.startMatch(m.id, 'u0', T).ok, true);
  return m;
}
const g = (m: G.AgMatch) => m.game!;
const view = (m: G.AgMatch, id: string) => G.stateFor(m, id, T);
const skip = (m: G.AgMatch) => { assert.equal(G.skip(m.id, m.hostId, g(m).stepNo, T).ok, true); };
/** Host-skips until the phase comes. */
function to(m: G.AgMatch, phase: G.AgPhase, limit = 200): void {
  for (let i = 0; i < limit && m.phase !== phase; i++) skip(m);
  assert.equal(m.phase, phase);
}
const tick = (m: G.AgMatch, ms: number, step = 250) => { for (let t = 0; t < ms; t += step) { T += step; G.advance(m, T); } };
const lords = (m: G.AgMatch) => g(m).estates.map(e => e.lord);
const peasants = (m: G.AgMatch) => g(m).estates.flatMap(e => e.peasants);
/** Puts a peasant to sleep / awake at will. */
const work = (m: G.AgMatch, id: string) => g(m).people[id]!.work!;
function calm(m: G.AgMatch): void { for (const id of peasants(m)) { const w = work(m, id); w.dozeAt = []; w.natural = null; g(m).people[id]!.trait = 'strong'; } }
/** `n` good taps of whatever the season's work is, at a sensible pace. */
function labour(m: G.AgMatch, id: string, n: number): void {
  const kind = G.workOf(g(m).season);
  for (let i = 0; i < n; i++) {
    if (kind === 'hoe') {
      let k = Math.floor((T - g(m).workStart) / G.BEAT_MS) + 1;
      while (g(m).stones.includes(k)) k++;
      T = g(m).workStart + k * G.BEAT_MS;
    } else T += 300;
    const cell = kind === 'grape' ? work(m, id).grid.indexOf(true) : undefined;
    assert.equal(G.tap(m.id, id, { t: T - g(m).workStart, cell }, T).ok, true);
  }
}

test('the lobby: four at least, settings are the host’s and checked', () => {
  const m = G.createMatch('u0', 's0', 'P0', {}, true, T);
  G.joinMatch(m.id, 'u1', 's1', 'P1'); G.joinMatch(m.id, 'u2', 's2', 'P2');
  assert.equal(G.startMatch(m.id, 'u0', T).ok, false);
  assert.deepEqual(m.settings, { seasons: 3, theft: true, challenges: ['shairoba', 'toast', 'excuse', 'animal'], rebellion: false, estates: 2, events: false, testRole: 'any' });
  assert.equal(G.setSettings(m.id, 'u1', { seasons: 1 }).ok, false);
  for (const bad of [{ seasons: 4 }, { estates: 4 }, { theft: 'yes' }, { challenges: [] }, { challenges: ['nope'] }]) assert.equal(G.setSettings(m.id, 'u0', bad).ok, false, JSON.stringify(bad));
  assert.equal(G.setSettings(m.id, 'u0', { seasons: 2, theft: false, challenges: ['toast'], rebellion: true, estates: 3 }).ok, true);
});

test('estates: one for 4–5, two for 6–8, the host’s choice from 9', () => {
  assert.deepEqual([4, 5, 6, 8, 9, 12].map(n => G.estateCount(n, 3)), [1, 1, 2, 2, 3, 3]);
  assert.equal(G.estateCount(12, 2), 2);
  const m = table(5);
  assert.equal(g(m).estates.length, 1);
  assert.equal(g(m).estates[0]!.peasants.length, 4);
  assert.equal(g(m).auction, null);
  to(m, 'assign');
});

test('the auction: rules of bidding, unsold lots, and estates that end balanced', () => {
  const m = table(7);
  to(m, 'pitch');
  const [a, b] = lords(m) as [string, string];
  const outsider = peasants(m)[0] ?? g(m).auction!.queue[0]!;
  assert.equal(G.bid(m.id, outsider, 10, T).ok, false, 'a peasant does not bid');
  assert.equal(G.bid(m.id, a, 3, T).ok, false, 'under the least price');
  assert.equal(G.bid(m.id, a, 101, T).ok, false, 'more gold than he has');
  assert.equal(G.bid(m.id, a, 7.5, T).ok, false);
  assert.equal(G.bid(m.id, a, 20, T).ok, true);
  assert.equal(G.bid(m.id, b, 20, T).ok, false, 'not higher');
  assert.equal(G.bid(m.id, a, 30, T).ok, false, 'not against himself');
  assert.equal(G.bid(m.id, b, 25, T).ok, true);
  assert.equal(G.pass(m.id, b).ok, false, 'the top bidder cannot pass');
  assert.equal(G.pass(m.id, a).ok, true);
  const first = g(m).auction!.queue[0]!;
  to(m, 'sold');
  assert.ok(g(m).estates[1]!.peasants.includes(first));
  assert.equal(g(m).estates[1]!.gold, 75);
  // Nobody bids: it goes free to the smaller estate.
  to(m, 'pitch');
  const second = g(m).auction!.queue[1]!;
  to(m, 'sold');
  assert.ok(g(m).estates[0]!.peasants.includes(second));
  assert.equal(g(m).estates[0]!.gold, 100);
});

test('whatever the lords do, estate sizes differ by at most one', () => {
  for (let n = 6; n <= 12; n++) for (const want of [2, 3] as const) for (let run = 0; run < 6; run++) {
    G._reset();
    const m = table(n, { estates: want });
    for (let i = 0; i < 400 && m.phase !== 'assign'; i++) {
      if (m.phase === 'pitch') {
        // one greedy lord and random others
        for (const l of lords(m)) if (l === lords(m)[0] || Math.random() < 0.4) G.bid(m.id, l, g(m).auction!.bid + 5 + (l === lords(m)[0] ? 10 : 0), T);
      }
      skip(m);
    }
    assert.equal(m.phase, 'assign');
    const sizes = g(m).estates.map(e => e.peasants.length);
    assert.equal(sizes.reduce((x, y) => x + y, 0), n - g(m).estates.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${n}/${want}: ${sizes}`);
  }
});

test('secrets: a trait, a sack and a secret task go to their owner alone, never to a watcher', () => {
  const m = table(6);
  G.spectateMatch(m.id, 'w', 'sw', 'W');
  to(m, 'ready');
  const worker = peasants(m)[0]!;
  g(m).people[worker]!.sack = 7;
  assert.ok(view(m, worker).me.trait);
  assert.equal(view(m, worker).me.sack, 7);
  const holder = g(m).order.find(id => g(m).people[id]!.task)!;
  assert.ok(view(m, holder).me.task);
  for (const other of [...g(m).order.filter(id => id !== worker), 'w']) {
    const s = view(m, other);
    const flat = JSON.stringify(s);
    assert.ok(!flat.includes(`"sack":7`), `${other} sees the sack`);
    assert.equal(s.final, null);
    if (other !== holder) assert.ok(!s.me.task || s.me.task.text !== view(m, holder).me.task!.text);
    for (const p of s.players) assert.ok(!('trait' in p) && !('sack' in p) && !('task' in p));
  }
  assert.equal(view(m, 'w').me.trait, null);
  assert.equal(view(m, 'w').me.task, null);
  assert.equal(view(m, 'w').catching, null);
  // The six tasks on the catcher's list do not say which of them is anybody's.
  assert.equal(view(m, worker).catching!.options.length, 6);
});

test('work: taps are counted by the server, capped, and a hurried cow kicks', () => {
  const m = table(4);
  to(m, 'work'); calm(m);
  const [a, b] = peasants(m) as [string, string];
  labour(m, a, 10);
  assert.equal(Math.round(work(m, a).units), 12, '10 milkings, strong +20%');
  // A flood of taps in one instant counts once.
  g(m).people[b]!.trait = 'stubborn';
  T += 1000;
  for (let i = 0; i < 200; i++) G.tap(m.id, b, { t: T - g(m).workStart }, T);
  assert.equal(work(m, b).units, 1);
  // Forged times do not help: at most 12 arrivals a second are looked at.
  T += 2000;
  for (let i = 0; i < 100; i++) G.tap(m.id, b, { t: T - g(m).workStart - 1500 + i * 110 }, T);
  assert.ok(work(m, b).units <= 13, `${work(m, b).units}`);
  // Too fast, though allowed: a kick, a stun and lost milk.
  T += 4000;
  const before = work(m, b).units;
  for (let i = 0; i < 6; i++) { T += 120; G.tap(m.id, b, { t: T - g(m).workStart }, T); }
  assert.ok(work(m, b).kicks >= 1);
  assert.ok(work(m, b).stunUntil > T);
  assert.ok(work(m, b).units < before + 3);
  // A lord cannot do the peasants' work.
  assert.equal(G.tap(m.id, lords(m)[0]!, { t: 0 }, T).ok, false);
});

test('the other two works: rhythm with stones, ripe grapes not unripe', () => {
  const m = table(4, { theft: false });
  to(m, 'work'); skip(m); to(m, 'work'); calm(m);
  assert.equal(G.workOf(g(m).season), 'hoe');
  const a = peasants(m)[0]!;
  labour(m, a, 5);
  assert.ok(Math.abs(work(m, a).units - 5 * 3 * 1.2) < 0.01);
  if (g(m).stones.length) {
    const k = g(m).stones.find(s => s * G.BEAT_MS > T - g(m).workStart);
    if (k) { T = g(m).workStart + k * G.BEAT_MS; const u = work(m, a).units; G.tap(m.id, a, { t: k * G.BEAT_MS }, T); assert.ok(work(m, a).units < u); }
  }
  skip(m); to(m, 'work'); calm(m);
  assert.equal(G.workOf(g(m).season), 'grape');
  labour(m, a, 4);
  const u = work(m, a).units;
  T += 500;
  G.tap(m.id, a, { t: T - g(m).workStart, cell: work(m, a).grid.indexOf(false) }, T);
  assert.equal(work(m, a).units, u - 1);
  assert.ok(work(m, a).grid.filter(Boolean).length >= 3);
});

test('dozing stops production until the own lord shouts, or the time runs out; shouting at the awake has a cooldown', () => {
  const m = table(8);
  to(m, 'work'); calm(m);
  const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
  const a = e0.peasants[0]!;
  work(m, a).dozeAt = [0];
  tick(m, 250);
  assert.equal(view(m, a).me.work!.dozing, true);
  labour(m, a, 3);
  assert.equal(work(m, a).units, 0);
  assert.equal(G.shout(m.id, e1.lord, a, SHOUTS[0]!.id, T).ok, false, 'not his peasant');
  assert.equal(G.shout(m.id, e0.lord, a, 'nope', T).ok, false);
  assert.equal(G.shout(m.id, e0.lord, a, SHOUTS[0]!.id, T).ok, true);
  assert.equal(work(m, a).dozing, null);
  assert.equal(view(m, a).me.shout!.text, SHOUTS[0]!.text);
  assert.equal(view(m, a).me.shout!.id, SHOUTS[0]!.id);
  assert.equal(view(m, a).feed.at(-1)!.clip, SHOUTS[0]!.id, 'the whole table hears it');
  labour(m, a, 2);
  assert.ok(work(m, a).units > 0);
  // Waking cost nothing; now he is awake and the next shout starts a cooldown.
  assert.equal(G.shout(m.id, e0.lord, a, SHOUTS[1]!.id, T).ok, true);
  assert.equal(G.shout(m.id, e0.lord, a, SHOUTS[2]!.id, T).ok, false);
  // ...but not against a sleeper.
  const b = e0.peasants[1]!;
  work(m, b).dozing = T;
  assert.equal(G.shout(m.id, e0.lord, b, SHOUTS[2]!.id, T).ok, true);
  // The reply reaches the table and the lord.
  const answer = view(m, a).me.shout!.replies[0]!;
  assert.equal(G.reply(m.id, a, answer.id, T).ok, true);
  assert.equal(G.reply(m.id, a, REPLIES[0]!.id, T).ok, false, 'one reply to a shout');
  assert.equal(view(m, e1.lord).feed.at(-1)!.to, e0.lord);
  // Nobody shouts: he wakes by himself.
  work(m, a).dozing = T;
  tick(m, 8250);
  assert.equal(work(m, a).dozing, null);
});

test('tricks: only rival lords, with a cooldown; the goat is shooed away', () => {
  const m = table(6);
  to(m, 'work'); calm(m);
  const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
  const mine = e0.peasants[0]!, theirs = e1.peasants[0]!;
  assert.equal(G.trick(m.id, e0.lord, mine, 'wasps', T).ok, false);
  assert.equal(G.trick(m.id, theirs, mine, 'wasps', T).ok, false, 'a peasant plays no tricks');
  assert.equal(G.trick(m.id, e0.lord, theirs, 'goat', T).ok, true);
  assert.equal(G.trick(m.id, e0.lord, theirs, 'wasps', T).ok, false, 'cooldown');
  labour(m, theirs, 2);
  assert.equal(work(m, theirs).units, 0, 'the goat is in the way');
  for (let i = 0; i < 3; i++) assert.equal(G.shoo(m.id, theirs).ok, true);
  assert.equal(work(m, theirs).trick, null);
  T += 8100;
  assert.equal(G.trick(m.id, e0.lord, theirs, 'wasps', T).ok, true);
  labour(m, theirs, 2);
  assert.ok(Math.abs(work(m, theirs).units - 1.2) < 0.01, 'wasps halve it');
});

test('theft: the lord sees only the barn total; one search a season; caught or honest', () => {
  const m = table(8);
  to(m, 'work'); calm(m);
  const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
  const [a, b] = e0.peasants as [string, string];
  labour(m, a, 20); labour(m, b, 10);
  for (const viewer of [e0.lord, e1.lord, b]) {
    const row = view(m, viewer).ranking.find(r => r.id === a)!;
    assert.equal(row.units, null, 'nobody else is told how much');
  }
  assert.ok(view(m, a).ranking.find(r => r.id === a)!.units! > 0);
  to(m, 'share');
  assert.equal(G.share(m.id, a, 2).ok, true);
  assert.equal(G.share(m.id, b, 0).ok, true);
  assert.equal(G.share(m.id, e0.lord, 1).ok, false);
  assert.equal(G.share(m.id, a, 5).ok, false);
  to(m, 'report');
  assert.equal(g(m).people[a]!.sack, 12);
  assert.equal(g(m).people[b]!.sack, 0);
  assert.equal(e0.harvest, 24);
  assert.equal(view(m, e0.lord).estates[0]!.seasonBarn, 24);
  assert.ok(!JSON.stringify(view(m, e0.lord)).includes('"sack":12'));
  assert.equal(G.search(m.id, e1.lord, a).ok, false, 'not his sack to search');
  assert.equal(G.search(m.id, e0.lord, a).ok, true);
  assert.deepEqual(e0.search, { peasant: a, caught: true, found: 12 });
  assert.equal(e0.harvest, 36);
  assert.equal(g(m).people[a]!.sack, 0);
  assert.equal(view(m, b).players.find(p => p.userId === a)!.marked, true);
  assert.equal(G.search(m.id, e0.lord, b).ok, false, 'once a season');
  // The other estate searches an honest one: a penalty for the lord.
  const c = e1.peasants[0]!;
  assert.equal(G.search(m.id, e1.lord, c).ok, true);
  T += 100; G.advance(m, T);
  assert.equal(m.phase, 'penalty', 'both lords are done');
  const offered = view(m, c).penalty!.options;
  assert.equal(offered.length, 3);
  assert.equal(G.pickChallenge(m.id, e1.lord, offered[0]!.i).ok, false, 'the peasant chooses');
  assert.equal(G.pickChallenge(m.id, c, offered[1]!.i).ok, true);
  assert.equal(view(m, e1.lord).penalty!.chosen, CHALLENGES[offered[1]!.i]);
  assert.equal(G.challengeDone(m.id, e0.lord, T).ok, false);
  assert.equal(G.challengeDone(m.id, c, T).ok, true);
  assert.equal(m.phase, 'intro');
});

test('a sly one is half found; a bribe buys peace and goes to the lord’s purse', () => {
  const m = table(5);
  to(m, 'work'); calm(m);
  const e = g(m).estates[0]!;
  const [a, b] = e.peasants as [string, string];
  g(m).people[a]!.trait = 'sneaky';
  g(m).people[a]!.sack = 9;
  g(m).people[b]!.sack = 15;
  to(m, 'report');
  assert.equal(G.bribe(m.id, b, 20).ok, false, 'more than the sack');
  assert.equal(G.bribe(m.id, b, 10).ok, true);
  assert.equal(G.bribeAnswer(m.id, e.lord, b, true).ok, true);
  assert.equal(g(m).people[b]!.sack, 5);
  assert.equal(g(m).people[e.lord]!.earned, 10);
  assert.equal(G.search(m.id, e.lord, b).ok, false, 'he took the bribe');
  assert.equal(G.search(m.id, e.lord, a).ok, true);
  assert.equal(e.search!.found, 5);
  assert.equal(g(m).people[a]!.sack, 4);
});

test('with theft off there is no share and no report, and the numbers are open', () => {
  const m = table(5, { theft: false });
  to(m, 'work'); calm(m);
  const a = peasants(m)[0]!;
  labour(m, a, 10);
  assert.equal(view(m, lords(m)[0]!).ranking.find(r => r.id === a)!.units, 12);
  skip(m);
  assert.equal(m.phase, 'intro');
  assert.equal(g(m).estates[0]!.harvest, 12);
});

test('the stage: never for himself or his own estate, watchers vote too', () => {
  const m = table(8, { challenges: ['shairoba'] });
  G.spectateMatch(m.id, 'w', 'sw', 'W');
  to(m, 'intro');
  const s = g(m).stage!;
  assert.equal(s.speakers.length, 2);
  const [x, y] = s.speakers as [string, string];
  const ex = G.estateOf(g(m), x)!, ey = G.estateOf(g(m), y)!;
  assert.notEqual(ex.id, ey.id);
  to(m, 'speak');
  assert.equal(G.speakDone(m.id, y, T).ok, false, 'not his turn');
  assert.equal(G.speakDone(m.id, x, T).ok, true);
  assert.equal(view(m, x).stage!.speaker, y);
  G.speakDone(m.id, y, T);
  assert.equal(m.phase, 'vote');
  assert.equal(G.stageVote(m.id, x, y).ok, false, 'a duellist does not vote');
  assert.equal(G.stageVote(m.id, ex.lord, x).ok, false, 'not for his own');
  assert.equal(G.stageVote(m.id, ex.lord, y).ok, true);
  assert.equal(G.stageVote(m.id, ex.lord, y).ok, false, 'once');
  assert.deepEqual(view(m, ey.lord).stage!.canVoteFor, [x]);
  assert.equal(G.stageVote(m.id, 'w', x).ok, true);
  assert.equal(G.stageVote(m.id, ey.lord, 'none').ok, true);
  const before = ex.harvest + ey.harvest;
  to(m, 'verdict');
  assert.equal(ex.harvest + ey.harvest, before + G.STAGE_BONUS);
});

test('toast, excuse and animal: the words are given, the sleeper answers, only his own guess the animal', () => {
  for (const type of ['toast', 'excuse', 'animal'] as const) {
    G._reset();
    const m = table(8, { challenges: [type] });
    to(m, 'work'); calm(m);
    const sleeper = g(m).estates[1]!.peasants[0]!;
    g(m).people[sleeper]!.dozes = 5;
    to(m, 'intro');
    const s = g(m).stage!;
    assert.equal(s.type, type);
    const who = s.speakers[0]!, home = G.estateOf(g(m), who)!, away = g(m).estates.find(e => e !== home)!;
    if (type === 'excuse') assert.equal(who, sleeper);
    if (type === 'toast') assert.equal(view(m, away.lord).stage!.words.length, 3);
    to(m, 'vote');
    if (type === 'animal') {
      assert.ok(view(m, who).stage!.animal);
      assert.equal(view(m, home.lord).stage!.animal, null, 'the animal is a secret');
      assert.equal(view(m, away.lord).stage!.canVoteFor.length, 0);
      assert.equal(G.stageVote(m.id, away.lord, s.animal!).ok, false);
      assert.equal(G.stageVote(m.id, home.lord, s.animal!).ok, true);
    } else {
      assert.equal(G.stageVote(m.id, home.lord, 'yes').ok, false);
      assert.equal(G.stageVote(m.id, away.lord, 'maybe').ok, false);
      assert.equal(G.stageVote(m.id, away.lord, 'yes').ok, true);
    }
    const before = home.harvest;
    to(m, 'verdict');
    assert.equal(home.harvest, before + G.STAGE_BONUS, type);
  }
});

test('secret tasks: claimed and uncaught pays; catching the right one pays the catcher, a wrong cry costs', () => {
  const m = table(6);
  to(m, 'ready');
  const holders = g(m).order.filter(id => g(m).people[id]!.task);
  assert.equal(holders.length, 2);
  const [h1, h2] = holders as [string, string];
  const t1 = g(m).people[h1]!.task!.id, t2 = g(m).people[h2]!.task!.id;
  assert.equal(view(m, h1).me.task!.text, TASKS[t1]);
  const catcher = g(m).order.find(id => !holders.includes(id) && G.estateOf(g(m), id) !== G.estateOf(g(m), h1))!;
  const e = G.estateOf(g(m), catcher)!;
  e.harvest = 10;
  assert.equal(G.catchTask(m.id, catcher, h1, t2, T).ok, true);
  assert.equal(e.harvest, 10 - G.WRONG_CATCH);
  assert.equal(G.catchTask(m.id, catcher, h1, t1, T).ok, false, 'must wait');
  T += 21_000;
  assert.equal(G.catchTask(m.id, catcher, h1, t1, T).ok, true);
  assert.equal(e.harvest, 10 - G.WRONG_CATCH + G.CATCH_BONUS);
  assert.equal(G.claimTask(m.id, h1).ok, false, 'caught');
  assert.equal(G.claimTask(m.id, h2).ok, true);
  const h2e = G.estateOf(g(m), h2)!;
  const before = h2e.harvest;
  to(m, 'season');
  assert.ok(g(m).people[h2]!.earned >= G.TASK_BONUS);
  assert.ok(h2e.harvest >= before + G.TASK_BONUS);
  assert.deepEqual(view(m, h1).summary!.tasks.map(t => t.ok).sort(), [false, true]);
});

test('the whim: lords catch peasants, not too often', () => {
  const m = table(6);
  to(m, 'assign');
  assert.ok(view(m, lords(m)[0]!).whim);
  const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
  e1.harvest = 20;
  const p = e1.peasants[0]!;
  assert.equal(G.violation(m.id, e0.peasants[0]!, p, T).ok, false);
  assert.equal(G.violation(m.id, e0.lord, p, T).ok, true);
  assert.equal(e1.harvest, 17);
  assert.equal(G.violation(m.id, e0.lord, p, T).ok, false, 'cooldown');
  T += 9000; assert.equal(G.violation(m.id, e0.lord, p, T).ok, true);
  T += 9000; assert.equal(G.violation(m.id, e0.lord, p, T).ok, false, 'twice a season at most');
});

test('rebellion: off by default with no meter; on, a full meter is voted on and the roles swap', () => {
  let m = table(6);
  to(m, 'report');
  const e = g(m).estates[0]!;
  assert.equal(G.search(m.id, e.lord, e.peasants[0]!).ok, true);
  assert.equal(e.discontent, 0);
  assert.equal(view(m, e.lord).estates[0]!.discontent, null);
  to(m, 'intro');

  G._reset();
  m = table(6, { rebellion: true });
  to(m, 'report');
  const a = g(m).estates[0]!;
  G.search(m.id, a.lord, a.peasants[0]!);
  assert.equal(a.discontent, 35);
  a.discontent = 100;
  to(m, 'revolt');
  assert.equal(G.revoltVote(m.id, a.lord, true).ok, false);
  assert.equal(G.revoltVote(m.id, g(m).estates[1]!.peasants[0]!, true).ok, false);
  for (const p of a.peasants) assert.equal(G.revoltVote(m.id, p, true).ok, true);
  T += 100; G.advance(m, T);
  assert.equal(m.phase, 'swap');
  assert.equal(m.total, 60_000);
  const boss = a.peasants[0]!;
  assert.equal(view(m, boss).me.shouts.length, 3);
  assert.equal(G.shout(m.id, boss, a.lord, view(m, boss).me.shouts[0]!.id, T).ok, true);
  assert.ok(view(m, a.lord).me.shout);
  const opt = view(m, boss).penalty!.options[0]!.i;
  assert.equal(G.pickChallenge(m.id, boss, opt).ok, true);
  assert.equal(G.challengeDone(m.id, boss, T).ok, true);
  T += 100; G.advance(m, T);
  assert.equal(m.phase, 'intro');
});

/** Plays a whole game by the clock alone, doing only `act` along the way. */
function byClock(m: G.AgMatch, act: (m: G.AgMatch) => void = () => {}, max = 4000): number {
  let i = 0;
  for (; i < max && m.status === 'play'; i++) { act(m); T += 1000; G.advance(m, T); for (const id of g(m).order) G.stateFor(m, id, T); }
  return i;
}

test('nobody does anything: every phase times out and the game still ends', () => {
  for (const n of [4, 6, 12]) {
    G._reset();
    const m = table(n, { rebellion: true, estates: 3 });
    const took = byClock(m);
    assert.equal(m.status, 'results', `${n}: stuck in ${m.phase}`);
    assert.ok(took < 1500, `${took} s`);
    assert.equal(g(m).season, 3);
    assert.ok(g(m).sealNote, 'nobody worked: no seal');
  }
});

test('leaving or losing signal at any phase never stalls the table', () => {
  const phases: G.AgPhase[] = ['roles', 'pitch', 'bid', 'sold', 'assign', 'ready', 'work', 'event', 'aftermath', 'share', 'report', 'penalty', 'revolt', 'swap', 'intro', 'speak', 'vote', 'verdict', 'season'];
  for (const phase of phases) for (const how of ['leave', 'drop'] as const) {
    G._reset();
    const m = table(8, { rebellion: true, events: true });
    for (let i = 0; i < 200 && m.phase !== phase; i++) {
      if (m.phase === 'report') { const e = g(m).estates[0]!; G.search(m.id, e.lord, e.peasants[0]!); e.discontent = 100; }
      if (m.phase === 'revolt') for (const p of g(m).estates[0]!.peasants) G.revoltVote(m.id, p, true);
      skip(m);
    }
    assert.equal(m.phase, phase, `reached ${phase}`);
    // Whoever matters most now: the speaker, else a lord, plus a peasant.
    const gone = [g(m).stage?.speakers[0] ?? lords(m)[0]!, peasants(m).at(-1) ?? g(m).auction!.queue.at(-1)!];
    for (const id of gone) { if (how === 'leave') G.leaveMatch(m.id, id); else G.disconnectSocket(`s${id.slice(1)}`, T); }
    byClock(m);
    assert.equal(m.status, 'results', `${how} at ${phase}: stuck in ${m.phase}`);
  }
});

test('a lord who leaves for good is followed by an heir; too few left ends the game without a seal', () => {
  let m = table(8);
  to(m, 'work');
  const e = g(m).estates[0]!, old = e.lord;
  G.leaveMatch(m.id, old);
  assert.notEqual(e.lord, old);
  assert.ok(!e.peasants.includes(e.lord));
  G._reset();
  m = table(4);
  to(m, 'work');
  G.leaveMatch(m.id, peasants(m)[0]!); G.leaveMatch(m.id, peasants(m)[1]!);
  G.advance(m, T);
  assert.equal(m.status, 'results');
  assert.equal(g(m).aborted, true);
});

test('the host skips one step at a time', () => {
  const m = table(5);
  const step = g(m).stepNo;
  assert.equal(G.skip(m.id, 'u1', step, T).ok, false);
  assert.equal(G.skip(m.id, 'u0', step, T).ok, true);
  assert.equal(G.skip(m.id, 'u0', step, T).ok, false, 'a double tap skips nothing');
});

/** A whole game really played (every season's work done), up to the seal. */
function toSeal(m: G.AgMatch): void {
  for (let s = 0; s < g(m).seasons; s++) {
    to(m, 'work'); calm(m);
    for (const id of peasants(m)) labour(m, id, 3);
    T = g(m).workStart + 30_000; G.advance(m, T);
    to(m, 'season');
  }
  skip(m);
}

test('the seal: one coin a lord, his own peasant, a played game, four real accounts, once', () => {
  const m = table(8, { seasons: 2 });
  assert.equal(G.seal(m.id, lords(m)[0]!, null, T).ok, false, 'not before the end');
  toSeal(m);
  assert.equal(m.phase, 'seal');
  const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
  const mine = e0.peasants[0]!;
  assert.ok(view(m, e0.lord).me.sealChoices.length === e0.peasants.length);
  assert.equal(view(m, mine).me.sealChoices.length, 0);
  assert.equal(G.seal(m.id, mine, mine, T).ok, false, 'a peasant seals nobody');
  assert.equal(G.seal(m.id, e0.lord, e1.peasants[0]!, T).ok, false, 'not his own');
  assert.equal(G.seal(m.id, e0.lord, e0.lord, T).ok, false);
  const first = G.seal(m.id, e0.lord, mine, T);
  assert.ok(first.ok && first.mint && first.mint.userId === mine);
  const again = G.seal(m.id, e0.lord, mine, T), other = G.seal(m.id, e0.lord, e0.peasants[1]!, T);
  assert.ok(again.ok && again.mint === null && other.ok && other.mint === null, 'one a game');
  // Back from a dropped line: still spent.
  G.disconnectSocket(`s${e0.lord.slice(1)}`, T); G.resumeForUser(e0.lord, 'new');
  const back = G.seal(m.id, e0.lord, mine, T);
  assert.ok(back.ok && back.mint === null);
  assert.equal(G.seal(m.id, e1.lord, null, T).ok, true, 'or nobody');
  T += 100; G.advance(m, T);
  assert.equal(m.phase, 'thanks');
  assert.equal(view(m, mine).thanks!.who, mine);
  assert.equal(G.thanksDone(m.id, e0.lord, T).ok, false);
  assert.equal(G.thanksDone(m.id, mine, T).ok, true);
  assert.equal(m.status, 'results');
  assert.equal(G.seal(m.id, e1.lord, e1.peasants[0]!, T).ok, false, 'the moment has passed');
  // A rematch is a new game: it starts from nothing and needs playing again.
  const uid = g(m).uid;
  assert.equal(G.again(m.id, 'u0', T).ok, true);
  assert.notEqual(g(m).uid, uid);
  assert.equal(G.seal(m.id, lords(m)[0]!, null, T).ok, false);
});

test('no seal with fewer than four real accounts, or when the seasons were only skipped', () => {
  let m = table(6, { seasons: 1 }, { guests: 3 });
  toSeal(m);
  assert.equal(m.status, 'results');
  assert.equal(g(m).sealNote, G.E.sealAccounts);

  G._reset();
  m = table(5, { seasons: 1 });
  to(m, 'season'); skip(m);
  assert.equal(m.status, 'results');
  assert.ok(g(m).sealNote);

  G._reset();
  m = table(5, { seasons: 1 }, { guests: 1 });
  toSeal(m);
  assert.equal(m.phase, 'seal');
  const lord = lords(m)[0]!;
  const real = view(m, lord).me.sealChoices;
  assert.ok(real.every(c => c.id !== 'u4'), 'a guest cannot be paid');
  if (lord !== 'u4' && real.length) {
    for (const id of g(m).order.filter(x => x !== lord && x !== real[0]!.id).slice(0, 2)) G.leaveMatch(m.id, id);
    const r = G.seal(m.id, lord, real[0]!.id, T);
    assert.equal(r.ok, false, 'accounts left during the seal');
  }
});

test('one estate has a quota, two compete; the record says who won', () => {
  const records: G.AgRecord[] = [];
  G.setMatchRecorder(r => records.push(r));
  let m = table(4, { seasons: 1, theft: false });
  to(m, 'work'); calm(m);
  assert.equal(view(m, 'u0').quota, 3 * G.QUOTA_PER);
  for (const id of peasants(m)) labour(m, id, 45);
  T = g(m).workStart + 30_000; G.advance(m, T);
  to(m, 'season'); skip(m);
  if (m.phase === 'seal') skip(m);
  assert.equal(m.status, 'results');
  assert.deepEqual(view(m, 'u0').final!.winners, [0], '3 × 45 × 1.2 beats the quota of 150');
  assert.equal(records.length, 1);
  assert.equal(records[0]!.teams, 1);
  assert.ok(records[0]!.players.every(p => p.won));

  G._reset();
  m = table(8, { seasons: 1, theft: false });
  to(m, 'work'); calm(m);
  labour(m, g(m).estates[1]!.peasants[0]!, 60);
  T = g(m).workStart + 30_000; G.advance(m, T);
  to(m, 'season'); skip(m);
  if (m.phase === 'seal') skip(m);
  assert.ok(view(m, 'u0').final!.winners.includes(1));
});

test('a latecomer watches, waits, and takes a seat in the next game with his account', () => {
  const m = table(4);
  const r = G.joinMatch(m.id, 'late', 'sl', 'Late', {}, true);
  assert.ok(r);
  assert.equal(view(m, 'late').amSpectator, true);
  assert.equal(view(m, 'late').amWaiting, true);
  assert.equal(G.bid(m.id, 'late', 10, T).ok, false);
  byClock(m);
  assert.equal(G.rematch(m.id, 'u0').ok, true);
  assert.equal(m.players.find(p => p.userId === 'late')!.account, true);
});

test('the voice: players are heard, watchers only listen', () => {
  const m = table(4);
  G.spectateMatch(m.id, 'w', 'sw', 'W');
  assert.deepEqual(G.agVoiceRights(`ag_${m.id}`, 'u1'), { canPublish: true });
  assert.deepEqual(G.agVoiceRights(`ag_${m.id}`, 'w'), { canPublish: false });
  assert.equal(G.agVoiceRights('court_x', 'u1'), null);
});

test('events: off by default; on, one a season, never the same twice, with a visible consequence', () => {
  let m = table(5);
  to(m, 'work'); skip(m);
  assert.equal(m.phase, 'share');

  G._reset();
  m = table(8, { events: true });
  const kinds = new Set<string>();
  for (let s = 0; s < 3; s++) {
    to(m, 'work'); calm(m);
    for (const id of peasants(m)) labour(m, id, 5);
    skip(m);
    assert.equal(m.phase, 'event');
    const ev = g(m).event!;
    kinds.add(ev.kind);
    const [e0, e1] = g(m).estates as [G.Estate, G.Estate];
    e0.harvest = 20; e1.harvest = 20;
    // The first estate does it, the second does nothing.
    const mine = [e0.lord, ...e0.peasants];
    for (let t = 0; t < 17_000; t += 130) {
      T = ev.startAt + t;
      for (const id of mine) G.eventTap(m.id, id, { t, cell: G.foxAt(ev.seed, t) }, T);
      if (ev.kind === 'king' && t < ev.arriveAt) { for (const id of mine) delete ev.last[id]; }
    }
    assert.equal(view(m, e0.lord).event!.kind, ev.kind);
    skip(m);
    assert.equal(m.phase, 'aftermath');
    assert.equal(e0.harvest, 20 + G.EVENT_WIN, ev.kind);
    assert.equal(e1.harvest, 20 - G.EVENT_LOSS, ev.kind);
    assert.deepEqual(view(m, e1.lord).event!.result!.map(r => r.ok), [true, false]);
    skip(m);
    assert.equal(m.phase, 'share');
    to(m, 'season');
  }
  assert.equal(kinds.size, 3);
});

test('events: an early bow is lost, the fox must be where you tap, a flood counts once, watchers do nothing', () => {
  const m = table(5, { events: true });
  to(m, 'work'); skip(m);
  const ev = g(m).event!, id = peasants(m)[0]!;
  G.spectateMatch(m.id, 'w', 'sw', 'W');
  assert.equal(G.eventTap(m.id, 'w', { t: 0 }, T).ok, false);
  ev.kind = 'king'; T = ev.startAt + 100;
  const early = G.eventTap(m.id, id, { t: 100 }, T);
  assert.ok(early.ok && early.flash === 'early');
  T = ev.startAt + ev.arriveAt + 500;
  const late = G.eventTap(m.id, id, { t: ev.arriveAt + 500 }, T);
  assert.ok(late.ok && late.mine === 0, 'one bow only');
  ev.kind = 'hail'; ev.last = {};
  for (let i = 0; i < 50; i++) G.eventTap(m.id, id, {}, T);
  assert.equal(ev.mine[id], 1);
  ev.kind = 'fox'; ev.last = {}; ev.mine = {};
  const t = T - ev.startAt, at = G.foxAt(ev.seed, t);
  G.eventTap(m.id, id, { t, cell: (at + 1) % 6 }, T);
  assert.equal(ev.mine[id], undefined);
  G.eventTap(m.id, id, { t, cell: at }, T); G.eventTap(m.id, id, { t, cell: at }, T);
  assert.equal(ev.mine[id], 1, 'once a fox');
});

/** The owner alone with `bots` bots; `me` is what he himself does (nothing, by default). */
function botTable(bots: number, settings: Partial<G.AgSettings> = {}, role: G.TestRole = 'any'): G.AgMatch {
  const m = G.createMatch('u0', 's0', 'Owner', {}, true, T);
  for (let i = 0; i < bots; i++) assert.equal(G.addBot(m.id, 'u0').ok, true);
  assert.equal(G.setSettings(m.id, 'u0', settings).ok, true);
  assert.equal(G.setTestRole(m.id, 'u0', role).ok, true);
  assert.equal(G.startMatch(m.id, 'u0', T).ok, true);
  return m;
}
test('bots: the host seats them in the lobby; they are labelled and leave only by their own button', () => {
  const m = G.createMatch('u0', 's0', 'Owner', {}, true, T);
  G.addBot(m.id, 'u0');
  const bot = m.players[1]!;
  assert.ok(bot.bot && bot.nickname.startsWith('🤖') && !bot.account);
  assert.equal(view(m, 'u0').test, true);
  assert.equal(G.kickFromTable(m.id, 'u0', bot.userId), null);
  assert.equal(G.transferHost(m.id, 'u0', bot.userId), null);
  assert.equal(G.startMatch(m.id, 'u0', T).ok, false, 'still four at least');
  assert.equal(G.removeBot(m.id, 'u0', bot.userId).ok, true);
  assert.equal(m.players.length, 1);
  G.addBot(m.id, 'u0');
  assert.equal(G.leaveMatch(m.id, 'u0'), null, 'a room of bots alone closes');
});

test('bots: the owner picks his side', () => {
  for (let i = 0; i < 8; i++) {
    G._reset();
    assert.equal(lords(botTable(5, {}, 'lord')).includes('u0'), true);
    G._reset();
    assert.equal(lords(botTable(5, {}, 'peasant')).includes('u0'), false);
  }
});

test('bots play every part to the end, whether the one person does anything or not, and nothing is paid or counted', () => {
  const records: G.AgRecord[] = [];
  G.setMatchRecorder(r => records.push(r));
  _setBotRng(null);
  for (const [bots, role, settings] of [[3, 'lord', {}], [3, 'peasant', { events: true, rebellion: true }], [7, 'lord', { events: true, rebellion: true }], [8, 'peasant', { estates: 3 }]] as const) {
    G._reset(); G._setTiming({ hold: 0, botPace: 1 });
    const m = botTable(bots, settings, role);
    const seenSeal: unknown[] = [];
    let i = 0;
    const phases = new Set<string>(), kinds = new Set<string>();
    for (; i < 8000 && m.status === 'play'; i++) {
      T += 250; botsAct(m, T);
      if (m.phase === 'seal' && lords(m).includes('u0')) {
        const mine = G.sealable(m, 'u0')[0]!;
        const r = G.seal(m.id, 'u0', mine, T);
        if (r.ok) seenSeal.push(r.mint);
      }
      G.advance(m, T);
      phases.add(m.phase);
      for (const f of g(m).feed) kinds.add(f.kind);
      G.stateFor(m, 'u0', T);
    }
    assert.equal(m.status, 'results', `${bots} ${role}: stuck in ${m.phase}`);
    for (const p of ['assign', 'work', 'share', 'report', 'intro', 'speak', 'vote', 'season', 'seal', 'thanks']) assert.ok(phases.has(p), `${bots} ${role}: no ${p}`);
    // With the owner as the only lord, the shouting is his to do.
    const botLord = lords(m).some(id => id !== 'u0');
    for (const k of botLord ? ['shout', 'reply', 'say'] : ['say']) assert.ok(kinds.has(k), `${bots} ${role}: no ${k}`);
    assert.equal(view(m, 'u0').final!.sealNote, G.E.test);
    assert.ok(Object.values(g(m).seals).some(Boolean), 'the ceremony happens');
    assert.ok(seenSeal.every(x => x === null), 'and no coin is asked for');
    assert.ok(peasants(m).filter(x => x !== 'u0').every(x => g(m).people[x]!.produced > 0), 'bots work');
  }
  assert.equal(records.length, 0, 'no XP, no King points, no ranking');
});

test('a real game tells the record who was lord, who stole and who slept', () => {
  const records: G.AgRecord[] = [];
  G.setMatchRecorder(r => records.push(r));
  const m = table(5, { seasons: 1 });
  toSeal(m); if (m.phase === 'seal') skip(m);
  const p = records[0]!.players;
  assert.equal(records[0]!.full, true);
  assert.equal(p.filter(x => x.lord).length, 1);
  assert.ok(p.every(x => x.account && typeof x.stolen === 'number' && typeof x.dozes === 'number'));
});
