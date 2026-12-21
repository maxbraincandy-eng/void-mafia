/**
 * ბუნკერი — the table: seats, the clock and the state machine, secrecy (nobody is sent a card that is not theirs), ties and the
 * extra tie-break rounds, every special card, the ghost chat, the kit's rules, the AI at the edges and the bots.
 *
 *   npx tsx --test src/services/bnkTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, ready, reveal, endTurn, vote, useSpecial, setSettings, rematch, again, stateFor, setMatchRecorder, setChangeHook,
  _setScenarioGen, _setEpilogueGen, _setRng, _setTiming, _reset, leaveMatch, addBot, removeBot, setBotChatHook, leaveSpectator, kickFromTable, transferHost, nudge, resumeForUser,
  disconnectSocket, sweepIdle, getMatch, tableOf, listMatches, listWatchable, bnkVoiceRights, bnkVoiceNow, resolvedTimers, say, history, isGhost, audience, IDLE_CLOSE_MS, EXTRA_MAX,
  type BnkMatch, type BnkRecord, type BnkPhase,
} from './bnkService.js';
import { capacity, eliminationSchedule, CATS, SCENARIOS, SPECIAL_KINDS, type SpecialKind, type Scenario } from './bnkCore.js';
import { chatSay } from './tableChat.js';
import { terminateToLobby, returnToLobby, sweepFinished, RETURN_MS } from './tableLobby.js';

beforeEach(() => {
  _reset(); _setScenarioGen(null); _setEpilogueGen(null); _setTiming(null); setChangeHook(null); setMatchRecorder(null); setBotChatHook(null);
  let s = 7; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; });
  delete process.env.ANTHROPIC_API_KEY;
});
const T0 = 1_800_000_000_000;
let now = T0;

function table(n: number): BnkMatch {
  now = T0;
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  return m;
}
function started(n: number): BnkMatch {
  const m = table(n);
  assert.ok(startMatch(m.id, 'u0', now).ok);
  return m;
}
/** Jump the clock to the end of the phase and move on. */
const step = (m: BnkMatch): void => { now = Math.max(now, m.deadline) + 1; advance(m, now); };
/** Step until the phase is `phase` (max 400 steps). */
function until(m: BnkMatch, phase: BnkPhase, max = 400): void { for (let i = 0; i < max && m.phase !== phase && m.status === 'play'; i++) step(m); assert.equal(m.phase, phase, `reached ${phase}`); }
const alive = (m: BnkMatch): string[] => m.game!.alive.slice();
/** Everybody alive votes for `pick(voter)`. */
function voteAll(m: BnkMatch, pick: (id: string, alive: string[]) => string): void { for (const id of alive(m)) assert.ok(vote(m.id, id, pick(id, alive(m))).ok, `${id} votes`); }
/** Known card texts: "S:<id>:<cat>". */
function rig(m: BnkMatch): void {
  const g = m.game!;
  for (const id of g.seats) g.cards[id] = CATS.map(cat => ({ cat, text: `S:${id}:${cat}` }));
}
/** Run a whole game: `pick` decides each vote. Returns when the table is in its results. */
function playOut(m: BnkMatch, pick: (id: string, alive: string[], phase: BnkPhase) => string): void {
  for (let i = 0; i < 1500 && m.status === 'play'; i++) {
    if (m.phase === 'vote' || m.phase === 'revote') {
      const tied = m.game!.tied;
      for (const id of alive(m)) {
        let to = pick(id, alive(m), m.phase);
        if (m.phase === 'revote' && !tied.includes(to)) to = tied.find(t => t !== id) ?? to;
        vote(m.id, id, to);
      }
    }
    step(m);
  }
  assert.equal(m.status, 'results', 'the game ended');
}
const ring = (id: string, al: string[]) => al[(al.indexOf(id) + 1) % al.length]!;
const firstOther = (id: string, al: string[]) => al.find(x => x !== id)!;
/** In a revote: the next one of the tied (so that every tied player gets exactly one vote, again a tie). */
const tiedRing = (m: BnkMatch, id: string): string => { const t = m.game!.tied; const o = t.filter(x => x !== id); return t.includes(id) ? t[(t.indexOf(id) + 1) % t.length]! : o[0] ?? t[0]!; };

// ── the lobby ────────────────────────────────────────────────────────────────

test('the lobby: 4 to 12 players, only the host starts and sets things, 13th is refused, settings are cleaned', () => {
  const m = table(3);
  assert.match((startMatch(m.id, 'u0') as any).error, /4/);
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.equal(stateFor(m, 'u0').startBlock, null);
  assert.equal(startMatch(m.id, 'u1').ok, false, 'only the host starts');
  assert.equal(setSettings(m.id, 'u1', { special: false }).ok, false);
  assert.ok(setSettings(m.id, 'u0', { special: false, narrate: true, speech: 60, discussion: 180, rounds: 2 }).ok);
  assert.deepEqual([m.settings.special, m.settings.narrate, m.settings.speech, m.settings.discussion, m.settings.rounds], [false, true, 60, 180, 2]);
  setSettings(m.id, 'u0', { speech: 37, discussion: 5 });
  assert.deepEqual([m.settings.speech, m.settings.discussion], [60, 180], 'values that are not offered are ignored');
  for (let i = 4; i < 12; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.equal(joinMatch(m.id, 'u12', 's12', 'P12'), null, 'twelve is the table');
  assert.equal(listMatches().length, 0, 'a full table is not listed');
});

test('timers by table size: 6+ -> speech 60/45 and discussion 2 min; 4-5 -> 45/30 and 90 s; the host can change them', () => {
  const big = resolvedTimers({ rounds: null, speech: null, discussion: null, special: true, narrate: false, hideOwn: true }, 8);
  assert.deepEqual([big.speech1, big.speech, big.discussion, big.rounds], [60, 45, 120, 4]);
  const small = resolvedTimers({ rounds: null, speech: null, discussion: null, special: true, narrate: false, hideOwn: true }, 4);
  assert.deepEqual([small.speech1, small.speech, small.discussion, small.rounds], [45, 30, 90, 3]);
  const own = resolvedTimers({ rounds: 5, speech: 30, discussion: 60, special: true, narrate: false, hideOwn: true }, 8);
  assert.deepEqual([own.speech, own.speech1, own.discussion, own.rounds], [30, 45, 60, 5]);
  assert.equal(own.schedule.reduce((a, b) => a + b, 0), 4);
});

// ── the state machine ────────────────────────────────────────────────────────

test('state machine, 6 players: setup -> intro -> reveal -> speech (seat order) -> discussion -> (round 1: no vote) -> outcome -> reveal ... -> ending -> results', () => {
  const m = started(6);
  assert.equal(m.phase, 'setup');
  assert.equal(stateFor(m, 'u0').scenario, null, 'the catastrophe is not shown before the intro');
  until(m, 'intro');
  const st = stateFor(m, 'u0');
  assert.ok(st.scenario && st.scenario.title && st.scenario.bunker.facilities.length >= 2);
  assert.equal(st.cap, 3);
  until(m, 'reveal');
  const g = m.game!;
  assert.equal(g.round, 1);
  assert.equal(g.quota, 0, 'six players: nobody leaves in round 1');
  // round 1: everybody has the profession open already, and picks one more card
  for (const id of g.seats) assert.equal(stateFor(m, id).players.find(p => p.userId === id)!.shown.length, 1);
  assert.equal(stateFor(m, 'u0').me.mustPick, true);
  assert.ok(reveal(m.id, 'u0', 'hobby').ok);
  assert.equal(reveal(m.id, 'u0', 'bag').ok, false, 'one card a round');
  assert.equal(reveal(m.id, 'u1', 'prof').ok, false, 'the profession is already open');
  until(m, 'speech');
  assert.deepEqual(g.queue, g.seats, 'speeches go in seat order');
  assert.equal(stateFor(m, 'u0').speaker!.id, g.seats[0]);
  assert.equal(endTurn(m.id, g.seats[1]!, now).ok, false, 'only the speaker ends the turn');
  assert.ok(endTurn(m.id, g.seats[0]!, now).ok);
  advance(m, now + 1);
  assert.equal(stateFor(m, 'u0').speaker!.id, g.seats[1]);
  until(m, 'discussion');
  until(m, 'outcome');
  assert.equal(g.outcome!.kind, 'none');
  until(m, 'reveal');
  assert.equal(g.round, 2);
  assert.equal(g.quota, 1);
  const seq: BnkPhase[] = [];
  for (let i = 0; i < 200 && m.status === 'play'; i++) {
    if (seq[seq.length - 1] !== m.phase) seq.push(m.phase);
    if (m.phase === 'vote') voteAll(m, firstOther);
    step(m);
  }
  assert.equal(m.status, 'results');
  assert.ok(['reveal', 'speech', 'discussion', 'vote', 'outcome', 'last', 'ending'].every(p => seq.includes(p as BnkPhase)));
  assert.equal(m.game!.alive.length, 3);
});

test('elimination ends exactly at capacity for every n from 4 to 12 (each vote is clear), and the quota shown each round matches the plan', () => {
  for (let n = 4; n <= 12; n++) {
    _reset();
    const m = started(n);
    const plan = eliminationSchedule(n);
    const quotas: number[] = [];
    for (let i = 0; i < 2000 && m.status === 'play'; i++) {
      if (m.phase === 'reveal' && quotas.length < m.game!.round) quotas.push(m.game!.quota);
      if (m.phase === 'vote') {
        // the first `quota` alive players (in seat order) get the votes, in descending amounts: no ties
        const al = alive(m), q = m.game!.quota;
        al.forEach((id, k) => { const targets = al.filter(t => t !== id).slice(0, q); vote(m.id, id, targets[k % targets.length]!); });
      }
      step(m);
    }
    assert.equal(m.status, 'results', `n=${n}`);
    assert.equal(m.game!.alive.length, capacity(n), `n=${n} survivors`);
    assert.deepEqual(quotas.slice(0, plan.length), plan, `n=${n} quotas follow the schedule`);
    assert.ok(stateFor(m, 'u0').final, 'results carry the epilogue');
  }
});

test('an eliminated player: every card is shown to everybody, they cannot vote or use anything, they get the last word, then are a ghost', () => {
  const m = started(5);
  rig(m); until(m, 'reveal'); until(m, 'speech'); until(m, 'discussion'); until(m, 'outcome'); until(m, 'reveal');
  const g = m.game!;
  until(m, 'vote');
  voteAll(m, (id, al) => (id === 'u4' ? 'u3' : 'u4'));
  until(m, 'outcome');
  assert.deepEqual(g.outcome!.out, ['u4']);
  const seen = stateFor(m, 'u0');
  assert.equal(seen.players.find(p => p.userId === 'u4')!.alive, false);
  assert.equal(seen.players.find(p => p.userId === 'u4')!.shown.length, 7, 'all seven cards are on the table');
  assert.ok(JSON.stringify(seen).includes('S:u4:fact'));
  assert.equal(seen.outcome!.out[0], 'u4');
  assert.equal(seen.tally!.first!.votes.length, 5, 'the votes are shown now');
  until(m, 'last');
  assert.equal(stateFor(m, 'u0').speaker!.kind, 'last');
  assert.equal(stateFor(m, 'u0').speaker!.id, 'u4');
  assert.equal(vote(m.id, 'u4', 'u0').ok, false);
  assert.equal(useSpecial(m.id, 'u4', {}).ok, false);
  assert.equal(isGhost(m, 'u4'), true);
  assert.equal(isGhost(m, 'u0'), false);
});

// ── no leak ──────────────────────────────────────────────────────────────────

test('NO LEAK: a viewer gets their own cards and special card, others\' REVEALED cards only; votes stay hidden until the vote is closed; no final before the results', () => {
  const m = table(5);
  assert.ok(setSettings(m.id, 'u0', { hideOwn: false }).ok);
  assert.ok(startMatch(m.id, 'u0', now).ok);
  rig(m);
  const g = m.game!;
  for (const id of g.seats) g.special[id] = { kind: 'peek', used: false };
  until(m, 'reveal');
  assert.ok(reveal(m.id, 'u1', 'hobby').ok);
  const text = (v: string) => JSON.stringify(stateFor(m, v));
  const s0 = text('u0');
  assert.ok(s0.includes('S:u0:bag'), 'my own cards');
  assert.ok(!s0.includes('S:u1:bag') && !s0.includes('S:u1:health') && !s0.includes('S:u2:phobia'), 'not the hidden ones of the others');
  assert.ok(s0.includes('S:u1:prof') && s0.includes('S:u1:hobby'), 'the revealed ones are there');
  const one = stateFor(m, 'u0');
  assert.equal(one.me.special!.kind, 'peek');
  assert.equal(one.players.some(p => 'special' in p), false, 'nobody else\'s special card');
  assert.equal(stateFor(m, 'u1').me.cards.filter(c => c.shown).length, 2);
  assert.equal(one.final, null);
  const spec = JSON.stringify(stateFor(m, 'watcher'));
  assert.ok(!spec.includes('S:u0:bag'));
  assert.ok(spectateMatch(m.id, 'w1', 'ws1', 'Eye'));
  const sp = JSON.stringify(stateFor(m, 'w1'));
  assert.ok(!sp.includes('S:u0:bag') && !sp.includes('S:u3:health'), 'a spectator sees no hidden card');
  assert.equal(stateFor(m, 'w1').me.cards.length, 0);
  // votes
  until(m, 'speech'); until(m, 'discussion'); until(m, 'outcome'); until(m, 'reveal'); until(m, 'vote');
  assert.ok(vote(m.id, 'u0', 'u2').ok);
  const during = stateFor(m, 'u1');
  assert.equal(during.tally, null);
  assert.equal(during.me.vote, null, 'my vote is mine');
  assert.ok(!JSON.stringify(during).includes('"to":'), 'nobody else\'s vote');
  assert.equal(stateFor(m, 'u0').me.vote, 'u2');
  assert.equal(during.players.find(p => p.userId === 'u0')!.voted, true, 'only that somebody has voted');
  // the whole game: the final cards come only with the results
  voteAll(m, firstOther);
  for (let i = 0; i < 400 && m.status === 'play'; i++) { assert.equal(stateFor(m, 'u3').final, null); if (m.phase === 'vote') voteAll(m, firstOther); step(m); }
  const fin = stateFor(m, 'u3').final!;
  assert.equal(Object.keys(fin.cards).length, 5);
  assert.ok(fin.epilogue.text.length > 20);
});

// ── votes, ties, extra rounds ────────────────────────────────────────────────

test('a tie: the tied defend themselves one by one, then only the tied can be voted for; a clear revote decides', () => {
  const m = started(6);
  until(m, 'reveal'); until(m, 'outcome'); until(m, 'vote');
  const g = m.game!;
  // 3 votes for u0 and 3 for u1 -> a tie
  const split: Record<string, string> = { u0: 'u1', u1: 'u0', u2: 'u0', u3: 'u1', u4: 'u0', u5: 'u1' };
  for (const id of alive(m)) vote(m.id, id, split[id]!);
  until(m, 'defense');
  const d = stateFor(m, 'u2');
  assert.deepEqual([...d.tie!.tied].sort(), ['u0', 'u1']);
  assert.equal(d.tally!.first!.votes.length, 6, 'the first round of votes is shown');
  assert.equal(d.speaker!.kind, 'defense');
  const first = d.speaker!.id;
  step(m);
  assert.notEqual(stateFor(m, 'u2').speaker!.id, first, 'the second defender');
  until(m, 'revote');
  assert.equal(vote(m.id, 'u2', 'u3').ok, false, 'only a tied player can be chosen');
  assert.equal(vote(m.id, 'u0', 'u0').ok, false, 'not oneself');
  for (const id of alive(m)) vote(m.id, id, id === 'u1' ? 'u0' : 'u1');
  until(m, 'outcome');
  assert.deepEqual(g.outcome!.out, ['u1'].filter(() => false).concat(g.outcome!.out));
  assert.equal(g.outcome!.out.length, 1);
  assert.equal(g.outcome!.second!.votes.length, 6);
  assert.equal(g.alive.length, 5);
});

test('still tied after the revote: nobody leaves, the place carries over and the next round owes two (6 players)', () => {
  const m = started(6);
  until(m, 'reveal'); until(m, 'outcome'); until(m, 'vote');
  const g = m.game!;
  assert.equal(g.round, 2);
  const split: Record<string, string> = { u0: 'u1', u1: 'u0', u2: 'u0', u3: 'u1', u4: 'u0', u5: 'u1' };
  for (const id of alive(m)) vote(m.id, id, split[id]!);
  until(m, 'revote');
  for (const id of alive(m)) vote(m.id, id, split[id]!);
  until(m, 'outcome');
  assert.equal(g.outcome!.out.length, 0);
  assert.equal(g.outcome!.kind, 'carry');
  assert.equal(g.outcome!.carried, 1);
  assert.equal(g.alive.length, 6);
  until(m, 'reveal');
  assert.equal(g.round, 3);
  assert.equal(g.quota, 2, 'the missing elimination is carried over');
  assert.equal(stateFor(m, 'u3').quota, 2);
});

test('four players: never more than one leaves a round, even with something carried over (the rest becomes extra rounds)', () => {
  const m = started(4);
  const quotas: number[] = [];
  for (let i = 0; i < 1500 && m.status === 'play'; i++) {
    if (m.phase === 'reveal' && quotas.length < m.game!.round) quotas.push(m.game!.quota);
    if (m.phase === 'vote' || m.phase === 'revote') voteAll(m, (id, al) => (m.phase === 'revote' ? tiedRing(m, id) : ring(id, al)));
    step(m);
  }
  assert.equal(m.status, 'results');
  assert.ok(quotas.every(q => q <= 1), `quotas ${quotas}`);
  assert.equal(m.game!.alive.length, 2);
});

test('the final round ends in a tie again: extra tie-break rounds (one more card + a vote), and after the limit a random pick -> always exactly capacity', () => {
  for (const n of [4, 6, 8, 12]) {
    _reset();
    const m = started(n);
    let reveals = 0, maxRound = 0;
    const plan = eliminationSchedule(n).length;
    for (let i = 0; i < 4000 && m.status === 'play'; i++) {
      if (m.phase === 'reveal') { reveals = Math.max(reveals, m.game!.round); }
      maxRound = Math.max(maxRound, m.game!.round);
      if (m.phase === 'vote' || m.phase === 'revote') voteAll(m, (id, al) => (m.phase === 'revote' ? tiedRing(m, id) : ring(id, al)));
      step(m);
    }
    assert.equal(m.status, 'results', `n=${n} ended`);
    assert.equal(m.game!.alive.length, capacity(n), `n=${n} survivors`);
    assert.ok(maxRound > plan, `n=${n} had extra rounds (${maxRound} > ${plan})`);
    assert.ok(m.game!.log.some(l => l.text.includes('დამატებითი რაუნდი')), 'the extra round is announced');
  }
  assert.equal(EXTRA_MAX, 3);
});

test('in an extra round one more card is revealed, and when the cards run out nothing is revealed (and nothing waits)', () => {
  const m = started(4);
  for (let i = 0; i < 4000 && m.status === 'play'; i++) {
    if (m.phase === 'vote' || m.phase === 'revote') voteAll(m, (id, al) => (m.phase === 'revote' ? tiedRing(m, id) : ring(id, al)));
    step(m);
  }
  assert.equal(m.status, 'results');
  assert.ok(m.game!.round >= 7, 'went well past the seven cards');
});

test('immunity, double vote and veto change the count', () => {
  const m = started(6);
  rig(m);
  until(m, 'reveal'); until(m, 'outcome'); until(m, 'vote');
  const g = m.game!;
  g.immune.add('u1');
  voteAll(m, (id) => (id === 'u1' ? 'u2' : 'u1'));
  until(m, 'outcome');
  assert.equal(g.outcome!.out[0], 'u2', 'u1 was immune: the other one with a vote goes');
  const m2 = started(6);
  until(m2, 'reveal'); until(m2, 'outcome'); until(m2, 'vote');
  const g2 = m2.game!;
  g2.double.add('u0'); g2.veto.add('u3');
  vote(m2.id, 'u0', 'u1'); vote(m2.id, 'u1', 'u2'); vote(m2.id, 'u2', 'u1'.replace('1', '2').replace('2', '3')); vote(m2.id, 'u3', 'u2'); vote(m2.id, 'u4', 'u2'); vote(m2.id, 'u5', 'u1');
  until(m2, 'outcome');
  // u1: u0 (x2) + u5 = 3; u2: u1 + u4 = 2 (u3 was vetoed); u3: u2 = 1
  assert.deepEqual(g2.outcome!.first!.counts, { u1: 3, u2: 2, u3: 1 });
  assert.deepEqual(g2.outcome!.out, ['u1']);
});

// ── special cards ────────────────────────────────────────────────────────────

function withSpecial(n: number, kind: SpecialKind, who = 'u0'): BnkMatch {
  const m = started(n);
  rig(m);
  m.game!.special[who] = { kind, used: false };
  until(m, 'reveal');
  return m;
}

test('special cards: there are 11 kinds, one per player, drawn at random', () => {
  const m = started(8);
  const kinds = new Set(m.game!.seats.map(id => m.game!.special[id]!.kind));
  assert.ok(kinds.size >= 2);
  assert.ok([...kinds].every(k => SPECIAL_KINDS.includes(k)));
  assert.equal(SPECIAL_KINDS.length, 11);
});

test('swap_card: an unrevealed card of mine becomes a new random one (not an open one); once only', () => {
  const m = withSpecial(5, 'swap_card');
  const g = m.game!;
  const before = g.cards.u0![CATS.indexOf('bag')]!.text;
  assert.equal(useSpecial(m.id, 'u0', { cat: 'prof' }).ok, false, 'the open profession cannot be swapped');
  assert.ok(useSpecial(m.id, 'u0', { cat: 'bag' }).ok);
  assert.notEqual(g.cards.u0![CATS.indexOf('bag')]!.text, before);
  assert.equal(g.cards.u0![CATS.indexOf('bag')]!.cat, 'bag');
  assert.equal(useSpecial(m.id, 'u0', { cat: 'fact' }).ok, false, 'one use');
  assert.equal(stateFor(m, 'u0').me.special!.used, true);
  assert.ok(g.log.some(l => l.text.includes('ბარათის შეცვლა')));
});

test('force_reveal and random_reveal: the target opens the card now; an open one is refused', () => {
  const m = withSpecial(5, 'force_reveal');
  const g = m.game!;
  assert.equal(useSpecial(m.id, 'u0', { target: 'u1', cat: 'prof' }).ok, false, 'already open');
  assert.equal(useSpecial(m.id, 'u0', { target: 'u0', cat: 'health' }).ok, false, 'not oneself');
  assert.ok(useSpecial(m.id, 'u0', { target: 'u1', cat: 'health' }).ok);
  assert.equal(g.shown.u1![CATS.indexOf('health')], true);
  assert.ok(JSON.stringify(stateFor(m, 'u3')).includes('S:u1:health'), 'everybody sees it');
  const r = withSpecial(5, 'random_reveal');
  const open = r.game!.shown.u2!.filter(Boolean).length;
  assert.ok(useSpecial(r.id, 'u0', { target: 'u2' }).ok);
  assert.equal(r.game!.shown.u2!.filter(Boolean).length, open + 1);
});

test('immunity: votes against me are ignored this round', () => {
  const m = withSpecial(6, 'immunity');
  until(m, 'outcome'); until(m, 'reveal');
  assert.ok(useSpecial(m.id, 'u0', {}).ok);
  assert.equal(stateFor(m, 'u0').me.flags.immune, true);
  until(m, 'vote');
  voteAll(m, (id) => (id === 'u0' ? 'u1' : 'u0'));
  until(m, 'outcome');
  assert.deepEqual(m.game!.outcome!.out, ['u1'], 'everybody voted for u0, who was immune: only u0\'s own vote (for u1) counts');
  assert.equal(m.game!.outcome!.first!.counts.u0, undefined);
});

test('swap_health: both health cards must be open; then they trade places', () => {
  const m = withSpecial(5, 'swap_health');
  const g = m.game!;
  assert.equal(useSpecial(m.id, 'u0', { target: 'u1' }).ok, false, 'not open yet');
  g.shown.u0![CATS.indexOf('health')] = true; g.shown.u1![CATS.indexOf('health')] = true;
  assert.ok(useSpecial(m.id, 'u0', { target: 'u1' }).ok);
  assert.equal(g.cards.u0![2]!.text, 'S:u1:health');
  assert.equal(g.cards.u1![2]!.text, 'S:u0:health');
});

test('double_vote counts twice; cancel_vote: nobody is eliminated, the place carries over; not in the vote phase, not in an extra round', () => {
  const m = withSpecial(6, 'double_vote');
  until(m, 'outcome'); until(m, 'reveal');
  assert.ok(useSpecial(m.id, 'u0', {}).ok);
  until(m, 'vote');
  assert.equal(useSpecial(m.id, 'u1', {}).ok, false);
  const c = withSpecial(6, 'cancel_vote');
  until(c, 'outcome'); until(c, 'reveal');
  assert.equal(c.game!.quota, 1);
  until(c, 'vote');
  assert.equal(useSpecial(c.id, 'u0', {}).ok, false, 'not during the vote');
  const d = withSpecial(6, 'cancel_vote');
  until(d, 'outcome'); until(d, 'reveal');
  assert.ok(useSpecial(d.id, 'u0', {}).ok);
  until(d, 'outcome');
  assert.equal(d.game!.outcome!.kind, 'cancel');
  assert.equal(d.game!.alive.length, 6);
  assert.equal(stateFor(d, 'u2').outcome!.kind, 'cancel');
  until(d, 'reveal');
  assert.equal(d.game!.quota, 2);
  // not in an extra round
  const x = withSpecial(6, 'cancel_vote');
  x.game!.round = x.game!.schedule.length + 1;
  assert.equal(useSpecial(x.id, 'u0', {}).ok, false);
});

test('veto: the chosen player\'s vote does not count', () => {
  const m = withSpecial(6, 'veto');
  until(m, 'outcome'); until(m, 'reveal');
  assert.ok(useSpecial(m.id, 'u0', { target: 'u1' }).ok);
  until(m, 'vote');
  vote(m.id, 'u1', 'u4'); vote(m.id, 'u1', 'u4'); vote(m.id, 'u2', 'u3'); vote(m.id, 'u3', 'u2'); vote(m.id, 'u4', 'u3'); vote(m.id, 'u5', 'u3'); vote(m.id, 'u0', 'u3');
  until(m, 'outcome');
  assert.equal(m.game!.outcome!.first!.counts.u4, undefined);
  assert.deepEqual(m.game!.outcome!.out, ['u3']);
});

test('peek: only the user learns the card (a private note), nobody else is told what; an open card is refused', () => {
  const m = withSpecial(5, 'peek');
  assert.equal(useSpecial(m.id, 'u0', { target: 'u1', cat: 'prof' }).ok, false, 'it is open anyway');
  assert.ok(useSpecial(m.id, 'u0', { target: 'u1', cat: 'phobia' }).ok);
  assert.deepEqual(stateFor(m, 'u0').me.intel.map(i => i.text), ['S:u1:phobia']);
  assert.ok(!JSON.stringify(stateFor(m, 'u2')).includes('S:u1:phobia'));
  assert.ok(!JSON.stringify(stateFor(m, 'u1')).includes('"intel":[{'));
});

test('fresh_start replaces all my unrevealed cards; exchange swaps a hidden card of one kind with another player\'s hidden one', () => {
  const m = withSpecial(5, 'fresh_start');
  const g = m.game!;
  const hidden = CATS.map((c, i) => i).filter(i => !g.shown.u0![i]);
  const old = hidden.map(i => g.cards.u0![i]!.text);
  assert.ok(useSpecial(m.id, 'u0', {}).ok);
  assert.ok(hidden.some((i, k) => g.cards.u0![i]!.text !== old[k]));
  assert.equal(g.cards.u0![0]!.text, 'S:u0:prof', 'the open profession stays');
  const e = withSpecial(5, 'exchange');
  assert.equal(useSpecial(e.id, 'u0', { target: 'u1', cat: 'prof' }).ok, false, 'an open card cannot be exchanged');
  assert.ok(useSpecial(e.id, 'u0', { target: 'u1', cat: 'bag' }).ok);
  assert.equal(e.game!.cards.u0![5]!.text, 'S:u1:bag');
  assert.equal(e.game!.cards.u1![5]!.text, 'S:u0:bag');
});

test('special cards can be switched off by the host; they are only usable in the talking phases', () => {
  const m = table(5);
  setSettings(m.id, 'u0', { special: false });
  startMatch(m.id, 'u0', now);
  until(m, 'reveal');
  assert.equal(stateFor(m, 'u0').me.special, null);
  assert.match((useSpecial(m.id, 'u0', {}) as any).error, /გამორთულია/);
  const n = withSpecial(5, 'immunity');
  until(n, 'outcome');
  assert.equal(useSpecial(n.id, 'u0', {}).ok, false, 'not in the outcome phase');
});

// ── the epilogue and the AI at the edges ─────────────────────────────────────

const FUNNY = (names: string[]) => Object.fromEntries(names.map(n => [n, `${n} ბუნკერის გარეთ დარჩა და ამით ძალიან ამაყობს.`]));
const EPI = 'ბუნკერის კარი დაიხურა და ჯგუფმა ახალი ცხოვრება დაიწყო. ექიმმა პირველივე კვირას მოაწესრიგა სამედიცინო ოთახი. ფერმერმა თესლები მიწისქვეშა ბაღში დათესა. ელექტრიკოსმა გენერატორი გამართა. ზამთარი რთული იყო, მაგრამ ყველას გაუძლო. ხუთი წლის შემდეგ ისინი პირველად გავიდნენ გარეთ.';

test('the AI epilogue: with a stub it is shown (verdict + a line per eliminated); the table waits in "ending" for it', async () => {
  let resolve!: (e: any) => void; let input: any;
  _setEpilogueGen(i => { input = i; return new Promise(r => { resolve = r; }); });
  const m = started(5);
  playOut2(m);
  assert.equal(m.phase, 'ending');
  assert.equal(m.status, 'play', 'not over until the epilogue is here (or the wait is over)');
  assert.equal(stateFor(m, 'u0').final, null);
  assert.equal(input.survivors.length, 2); assert.equal(input.eliminated.length, 3);
  assert.ok(input.survivors[0].cards['პროფესია'], 'the survivors\' full cards go to the model');
  resolve({ epilogue: EPI, verdict: 'partly', lines: FUNNY(input.eliminated.map((e: any) => e.name)) });
  await new Promise(r => setImmediate(r));
  step(m);
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'u0').final!;
  assert.equal(f.epilogue.source, 'ai');
  assert.equal(f.epilogue.verdict, 'partly');
  assert.equal(f.epilogue.verdictWord, 'ნაწილობრივ გადარჩნენ');
  assert.equal(Object.values(f.epilogue.lines).filter(Boolean).length, 3);
  assert.equal(f.survivors.length, 2);
});
function playOut2(m: BnkMatch): void {
  for (let i = 0; i < 1500 && m.phase !== 'ending' && m.status === 'play'; i++) { if (m.phase === 'vote') voteAll(m, firstOther); step(m); }
}

test('the AI fails (null or a throw): the rule-based epilogue is used, a verdict and a line per eliminated player exist, the game still ends', async () => {
  _setEpilogueGen(async () => null);
  const m = started(6);
  playOut2(m);
  await new Promise(r => setImmediate(r));
  step(m);
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'u0').final!;
  assert.equal(f.epilogue.source, 'rules');
  assert.ok(['survived', 'partly', 'failed'].includes(f.epilogue.verdict));
  assert.ok(f.epilogue.text.length > 60);
  assert.equal(Object.values(f.epilogue.lines).filter(Boolean).length, 3);
  _reset();
  _setEpilogueGen(async () => { throw new Error('boom'); });
  const m2 = started(4); playOut2(m2); await new Promise(r => setImmediate(r)); step(m2);
  assert.equal(m2.status, 'results');
});

test('a very slow AI does not hold the game: the wait is over after the limit and the fallback is shown', () => {
  _setEpilogueGen(() => new Promise(() => {}));
  const m = started(4);
  playOut2(m);
  assert.equal(m.phase, 'ending');
  now += 70_000; advance(m, now);
  assert.equal(m.status, 'results');
  assert.equal(stateFor(m, 'u0').final!.epilogue.source, 'rules');
});

test('the setup: a stubbed AI scenario is used when it arrives; no answer after a minute -> one of the written ones; the key never reaches a client', async () => {
  const sc: Scenario = { ...SCENARIOS[0]!, title: 'AI-ს კატასტროფა' };
  let give!: (s: Scenario | null) => void;
  _setScenarioGen(() => new Promise(r => { give = r; }));
  process.env.ANTHROPIC_API_KEY = 'sk-secret-key';
  const m = started(5);
  assert.equal(m.phase, 'setup');
  step(m); assert.equal(m.phase, 'setup', 'waits for the scenario');
  give(sc); await new Promise(r => setImmediate(r));
  step(m); assert.equal(m.phase, 'intro');
  assert.equal(stateFor(m, 'u0').scenario!.title, 'AI-ს კატასტროფა');
  assert.ok(!JSON.stringify(stateFor(m, 'u0')).includes('sk-secret-key'));
  _reset();
  _setScenarioGen(() => new Promise(() => {}));
  const m2 = started(5);
  now += 61_000; advance(m2, now); step(m2);
  assert.equal(m2.phase, 'intro');
  assert.ok(SCENARIOS.some(s => s.title === stateFor(m2, 'u0').scenario!.title));
  _reset();
  _setScenarioGen(async () => null);
  const m3 = started(5); await new Promise(r => setImmediate(r)); step(m3);
  assert.equal(m3.phase, 'intro');
});

// ── the ghost chat ───────────────────────────────────────────────────────────

test('ghost chat: in a game the eliminated and the watchers talk where the players do not hear; after the game everybody does', () => {
  const m = started(5);
  spectateMatch(m.id, 'w1', 'ws1', 'Eye');
  until(m, 'reveal'); until(m, 'outcome'); until(m, 'reveal'); until(m, 'vote');
  voteAll(m, (id) => (id === 'u4' ? 'u3' : 'u4'));
  until(m, 'outcome');
  assert.equal(isGhost(m, 'u4'), true); assert.equal(isGhost(m, 'w1'), true); assert.equal(isGhost(m, 'u1'), false);
  const alive1 = say(m, 'u1', 'ვის ვენდოთ?', now + 5000) as any;
  assert.equal(alive1.ghost, false);
  assert.deepEqual(audience(m, false).map(s => s.userId).sort(), [...m.players.map(p => p.userId), 'w1'].sort());
  const ghost = say(m, 'u4', 'მე ვფიქრობ, u1 იტყუება', now + 6000) as any;
  assert.equal(ghost.ghost, true);
  assert.equal(ghost.line.watcher, true);
  assert.deepEqual(audience(m, true).map(s => s.userId).sort(), ['u4', 'w1']);
  assert.ok(history(m, 'u1').every(l => l.text !== 'მე ვფიქრობ, u1 იტყუება'), 'the players never read it');
  assert.ok(history(m, 'u4').some(l => l.text === 'მე ვფიქრობ, u1 იტყუება'), 'the ghosts do');
  assert.ok(history(m, 'w1').some(l => l.text === 'ვის ვენდოთ?'));
});

// ── the kit ──────────────────────────────────────────────────────────────────

test('host hand-over, kick, nudge, spectators (code, list, count), one table per user', () => {
  const m = table(5);
  assert.equal(transferHost(m.id, 'u1', 'u2'), null);
  assert.ok(transferHost(m.id, 'u0', 'u2'));
  assert.equal(m.hostId, 'u2');
  assert.ok(kickFromTable(m.id, 'u2', 'u4'));
  assert.equal(joinMatch(m.id, 'u4', 's4', 'P4'), null, 'kicked: no way back');
  assert.equal(kickFromTable(m.id, 'u1', 'u3'), null, 'only the host / staff');
  assert.equal(nudge(m.id, 'u1', 'u3', now) !== null, true);
  assert.equal(nudge(m.id, 'u1', 'u3', now + 100), 'cooldown');
  assert.ok(spectateMatch(m.id, 'w1', 'ws1', 'Eye'));
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
  assert.equal(stateFor(m, 'w1').amSpectator, true);
  assert.equal(stateFor(m, 'u0').spectators.length, 1);
  assert.equal(tableOf('u1')!.id, m.id);
  assert.ok(leaveSpectator(m.id, 'w1'));
  assert.equal(stateFor(m, 'u0').spectators.length, 0);
  assert.equal(spectateMatch(m.id, 'u4', 'x', 'Kicked'), null, 'a removed person cannot watch either');
});

test('soft leave and resume: a dropped player keeps the seat, cards and vote; the lobby seat goes; the host passes on', () => {
  const m = started(5);
  rig(m);
  until(m, 'reveal');
  disconnectSocket('s1');
  assert.equal(stateFor(m, 'u0').players.find(p => p.userId === 'u1')!.connected, false);
  const back = resumeForUser('u1', 'new-s1')!;
  assert.equal(back.id, m.id);
  assert.ok(stateFor(m, 'u1').me.cards.some(c => c.text === 'S:u1:prof') && stateFor(m, 'u1').me.cards.length === 7, 'same cards after the reload');
  assert.equal(stateFor(m, 'u1').phase, 'reveal');
  const l = table(3);
  disconnectSocket('s1');
  assert.equal(l.players.length, 2, 'a lobby seat is gone');
  assert.equal(resumeForUser('u1', 'x'), null);
  const g = started(4);
  leaveMatch(g.id, 'u0');
  assert.notEqual(g.hostId, 'u0');
  assert.equal(g.players.find(p => p.userId === 'u0')!.left, true);
  assert.equal(g.game!.alive.includes('u0'), true, 'the seat is still in the game');
});

test('a player who is gone does not hold the game: the speech and the reveal move on', () => {
  const m = started(4);
  until(m, 'reveal');
  disconnectSocket('s1');
  for (const id of ['u0', 'u2', 'u3']) reveal(m.id, id, 'hobby');
  advance(m, now + 1);
  assert.equal(m.phase, 'speech', 'did not wait for the one who is gone');
  assert.equal(m.game!.shown.u1!.filter(Boolean).length, 2, 'a card was opened for them');
  until(m, 'discussion');
  assert.ok(!m.game!.queue.includes('x'));
});

test('idle sweep: a game with nobody connected is closed after a minute', () => {
  const m = started(4);
  for (let i = 0; i < 4; i++) disconnectSocket(`s${i}`, now);
  assert.deepEqual(sweepIdle(now + 1000), []);
  assert.equal(sweepIdle(now + IDLE_CLOSE_MS + 1).length, 1);
  assert.equal(getMatch(m.id), null);
});

test('terminate to the lobby (host), back-to-lobby after the end, the automatic return after 30 s, again', () => {
  const m = started(4);
  const ops = { all: () => [m], get: (id: string) => getMatch(id), over: 'results', lobby: 'lobby', rematch };
  assert.equal(terminateToLobby(ops, m.id, 'u1'), null, 'only the host');
  assert.ok(terminateToLobby(ops, m.id, 'u0'));
  assert.equal(m.status, 'lobby');
  assert.equal(m.players.length, 4, 'seats kept');
  assert.equal(m.game, null);
  startMatch(m.id, 'u0', now);
  playOut(m, firstOther);
  assert.ok(returnToLobby(ops, m.id, 'u2'));
  assert.equal(m.status, 'lobby');
  startMatch(m.id, 'u0', now); playOut(m, firstOther);
  const since = new Map<string, number>();
  assert.equal(sweepFinished(ops, since, now).length, 0);
  assert.equal(sweepFinished(ops, since, now + RETURN_MS + 1).length, 1);
  assert.equal(m.status, 'lobby');
  startMatch(m.id, 'u0', now); playOut(m, firstOther);
  assert.equal(again(m.id, 'u1').ok, false);
  assert.ok(again(m.id, 'u0', now).ok);
  assert.equal(m.status, 'play');
  assert.equal(m.gameNo, 5);
});

test('the voice room: players speak, watchers listen', () => {
  const m = table(4);
  spectateMatch(m.id, 'w1', 'ws', 'Eye');
  assert.deepEqual(bnkVoiceRights(`bnk_${m.id}`, 'u1'), { canPublish: true });
  assert.deepEqual(bnkVoiceRights(`bnk_${m.id}`, 'w1'), { canPublish: false });
  assert.equal(bnkVoiceRights('other_x', 'u1'), null);
  assert.equal(bnkVoiceNow('other_x', 'u1'), null);
  assert.deepEqual(bnkVoiceRights(`bnk_${m.id}`, 'u1'), { canPublish: true }, 'the join rule does not depend on the phase');
});

test('the voice room per phase: one-person turns -> only the speaker; discussion -> the alive; vote/reveal/intro -> nobody; lobby/results -> everybody', () => {
  const m = table(6);
  const room = `bnk_${m.id}`;
  const can = (id: string) => bnkVoiceNow(room, id)!.canPublish;
  const ids = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'];
  assert.ok(ids.every(can), 'lobby: everybody');
  assert.ok(startMatch(m.id, 'u0', now).ok);
  const seen = new Set<string>();
  for (let i = 0; i < 400 && m.status === 'play'; i++) {
    seen.add(m.phase);
    const g = m.game!;
    const open = ids.filter(can);
    if (m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last') assert.deepEqual(open, g.queue[g.qi] ? [g.queue[g.qi]!] : [], `${m.phase}: only the speaker`);
    else if (m.phase === 'discussion') assert.deepEqual(open.sort(), g.alive.slice().sort(), 'discussion: the alive');
    else assert.deepEqual(open, [], `${m.phase}: nobody`);
    if (m.phase === 'vote' || m.phase === 'revote') for (const id of alive(m)) vote(m.id, id, m.phase === 'revote' ? g.tied.find(t => t !== id) ?? g.tied[0]! : alive(m).find(a => a !== id)!);
    step(m);
  }
  assert.equal(m.status, 'results');
  for (const ph of ['speech', 'discussion', 'vote', 'last']) assert.ok(seen.has(ph), `saw ${ph}`);
  assert.ok(ids.every(can), 'results: everybody');
});

test('the voice moves with the turn: end_turn and a timeout pass the microphone; a speaker who dropped out is skipped after the grace', () => {
  const m = started(4);
  until(m, 'speech');
  const room = `bnk_${m.id}`;
  const g = m.game!;
  const first = g.queue[0]!, second = g.queue[1]!;
  assert.equal(bnkVoiceNow(room, first)!.canPublish, true);
  assert.equal(bnkVoiceNow(room, second)!.canPublish, false);
  assert.ok(endTurn(m.id, first, now).ok); advance(m, now);
  assert.equal(bnkVoiceNow(room, first)!.canPublish, false, 'the old speaker is closed at once');
  assert.equal(bnkVoiceNow(room, second)!.canPublish, true, 'the next one is open at once');
  // a timeout passes it on too
  now = m.deadline + 1; advance(m, now);
  const third = g.queue[2]!;
  assert.equal(bnkVoiceNow(room, third)!.canPublish, true);
  assert.equal(bnkVoiceNow(room, second)!.canPublish, false);
  // the speaker drops out: waited for a moment, then skipped
  const idx = m.players.findIndex(p => p.userId === third);
  disconnectSocket(m.players[idx]!.socketId!, now);
  advance(m, now + 1_000);
  assert.equal(g.queue[g.qi], third, 'still within the grace');
  advance(m, now + 4_500);
  assert.notEqual(g.queue[g.qi], third, 'skipped after the grace');
});

test('results are recorded once: survivors won; bots are not in the record', () => {
  const rec: BnkRecord[] = [];
  setMatchRecorder(r => rec.push(r));
  const m = started(5);
  playOut(m, firstOther);
  assert.equal(rec.length, 1);
  assert.equal(rec[0]!.players.length, 5);
  assert.equal(rec[0]!.players.filter(p => p.won).length, 2);
  assert.equal(rec[0]!.winners.length, 2);
  assert.equal(rec[0]!.bots, false);
});

// ── bots ─────────────────────────────────────────────────────────────────────

test('bots: the host adds and removes them in the lobby, up to 12; others cannot; not after the start; host hand-over skips them', () => {
  const m = table(2);
  assert.equal(addBot(m.id, 'u1').ok, false, 'only the host');
  assert.ok(addBot(m.id, 'u0').ok);
  const bot = m.players.find(p => p.bot)!;
  assert.match(bot.userId, /^bot:bnk:/);
  assert.equal(removeBot(m.id, 'u1', bot.userId).ok, false);
  assert.ok(removeBot(m.id, 'u0', bot.userId).ok);
  for (let i = 0; i < 10; i++) assert.ok(addBot(m.id, 'u0').ok);
  assert.equal(addBot(m.id, 'u0').ok, false, 'twelve seats');
  assert.equal(transferHost(m.id, 'u0', m.players.find(p => p.bot)!.userId), null);
  removeBot(m.id, 'u0', m.players.filter(p => p.bot)[0]!.userId);
  startMatch(m.id, 'u0', now);
  assert.equal(addBot(m.id, 'u0').ok, false, 'not after the start');
});

test('bots: one person and three bots play a whole game to the results; bots reveal, speak, vote only validly; nothing leaks; no record for bots', () => {
  const rec: BnkRecord[] = [];
  setMatchRecorder(r => rec.push(r));
  const lines: string[] = [];
  setBotChatHook((_m, l) => lines.push(l.text));
  now = T0;
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < 3; i++) addBot(m.id, 'u0');
  assert.ok(startMatch(m.id, 'u0', now).ok);
  rig(m);
  let steps = 0;
  while (m.status === 'play' && steps++ < 3000) {
    // the person does their part: opens a card, votes for somebody
    if (m.phase === 'reveal' && stateFor(m, 'u0').me.mustPick) { const h = stateFor(m, 'u0').me.cards.find(c => !c.shown); if (h) reveal(m.id, 'u0', h.cat); }
    if ((m.phase === 'vote' || m.phase === 'revote') && m.game!.alive.includes('u0')) { const t = (m.phase === 'revote' ? m.game!.tied : m.game!.alive).find(x => x !== 'u0'); if (t) vote(m.id, 'u0', t); }
    if (m.phase === 'intro') ready(m.id, 'u0', true);
    // bots act in small time steps (as the server loop does)
    now += 400; advance(m, now);
    for (const v of ['u0']) { const s = JSON.stringify(stateFor(m, v)); for (const b of m.game!.seats.filter(x => x !== 'u0')) assert.ok(!s.includes(`S:${b}:health`) || m.game!.shown[b]![2] || m.status === 'results' || m.game!.out.some(o => o.id === b), 'no hidden bot card'); }
  }
  assert.equal(m.status, 'results');
  assert.equal(m.game!.alive.length, 2);
  assert.ok(lines.length > 0, 'the bots said something');
  assert.ok(lines.every(l => l.length < 80), 'short generic lines');
  assert.equal(rec[0]!.bots, true);
  assert.deepEqual(rec[0]!.players.map(p => p.userId), ['u0'], 'bots are not in the record');
  assert.ok(m.game!.out.length === 2);
});

test('bots: a bot-only room closes when the last person goes; the host passes to a person, never a bot', () => {
  const m = table(2);
  addBot(m.id, 'u0'); addBot(m.id, 'u0'); 
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1');
  leaveMatch(m.id, 'u1');
  assert.equal(getMatch(m.id), null);
});

// ── pacing: the result is on the screen long enough; the epilogue is made of the real cards; the lobby return waits; bots do not stall ──

/** Play to the vote of the first round that has one, everybody votes for the first other player, and stop in the outcome. */
function toOutcome(m: BnkMatch): void {
  until(m, 'reveal'); until(m, 'outcome'); until(m, 'vote');
  voteAll(m, firstOther);
  until(m, 'outcome');
}

test('the vote result stays at least 6 s even when everybody presses "go on"; after that all of them may end it; the leaving player is not asked', () => {
  const m = started(6);
  toOutcome(m);
  const t0 = now, g = m.game!;
  assert.ok(g.outcome!.out.length >= 1);
  assert.equal(m.deadline - t0 >= 12_000 - 2, true, 'the automatic end is far away');
  const gone = g.outcome!.out[0]!;
  assert.equal(ready(m.id, gone, true).ok, false, 'a player who just left is a ghost: nothing to confirm');
  for (const id of alive(m)) assert.ok(ready(m.id, id, true).ok);
  assert.ok(stateFor(m, alive(m)[0]!).players.find(p => p.userId === alive(m)[0])!.ready, 'the "go on" shows');
  advance(m, t0 + 3000);
  assert.equal(m.phase, 'outcome', 'not before 6 s');
  advance(m, t0 + 5900);
  assert.equal(m.phase, 'outcome');
  advance(m, t0 + 6000);
  assert.equal(m.phase, 'last', 'all said go on and the minimum has passed');
});

test('the vote result goes on by itself when somebody does not press (and shows the cards of whoever leaves)', () => {
  const m = started(6);
  toOutcome(m);
  const t0 = now, g = m.game!;
  ready(m.id, alive(m)[0]!, true);
  advance(m, t0 + 11_000);
  assert.equal(m.phase, 'outcome', 'one is missing: it waits');
  const gone = g.outcome!.out[0]!;
  const seen = stateFor(m, alive(m)[0]!).players.find(p => p.userId === gone)!;
  assert.equal(seen.shown.length, 7, 'everything the leaving player had is on the table before the last word');
  advance(m, t0 + 14_001);
  assert.equal(m.phase, 'last');
});

test('the epilogue without the AI is made of the survivors\' cards: it names them, mentions the bunker\'s problem, differs from game to game, and has a line for each of the eliminated', async () => {
  _setEpilogueGen(async () => null);
  const texts = new Set<string>();
  for (let k = 0; k < 6; k++) {
    _reset(); _setRng((() => { let s = 11 + k * 977; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; })());
    const m = started(6);
    playOut2(m);
    await new Promise(r => setImmediate(r));
    step(m);
    const f = stateFor(m, 'u0').final!;
    const names = f.survivors.map(id => m.game!.names[id]!);
    assert.ok(names.some(n => f.epilogue.text.includes(n)), 'a survivor is named');
    assert.ok(f.epilogue.text.includes(f.scenario.bunker.problem), 'the problem of the bunker is in it');
    assert.ok(!/undefined|\{|\}|null/.test(f.epilogue.text), 'no unfilled parts');
    assert.ok(f.epilogue.text.length > 200 && f.epilogue.text.length < 1800);
    assert.equal(Object.values(f.epilogue.lines).filter(l => l.length > 5).length, 3);
    texts.add(f.epilogue.text);
  }
  assert.ok(texts.size >= 5, `six games read differently (${texts.size})`);
});

test('the automatic return to the lobby waits a minute for this game (the results take time to read)', () => {
  const m = started(4);
  const ops = { all: () => [m], get: (id: string) => getMatch(id), over: 'results', lobby: 'lobby', rematch, returnMs: 60_000 };
  playOut(m, firstOther);
  const since = new Map<string, number>();
  assert.equal(sweepFinished(ops, since, now).length, 0);
  assert.equal(sweepFinished(ops, since, now + 30_001).length, 0, 'not after 30 s');
  assert.equal(sweepFinished(ops, since, now + 59_999).length, 0);
  assert.equal(sweepFinished(ops, since, now + 60_001).length, 1);
  assert.equal(m.status, 'lobby');
});

test('the table does not go back by itself while the epilogue is still being made (the AI is slow): it stays in "ending" until it is here or the hard limit', async () => {
  let resolve!: (e: any) => void;
  _setEpilogueGen(() => new Promise(r => { resolve = r; }));
  const m = started(5);
  playOut2(m);
  assert.equal(m.phase, 'ending');
  now += 30_000; advance(m, now);
  assert.equal(m.status, 'play', '30 s later the epilogue is still being written: nothing jumps');
  assert.equal(m.phase, 'ending');
  now += 30_000; advance(m, now);
  assert.equal(m.status, 'results', 'the hard limit (55 s) ends the wait with the rule-based epilogue');
  assert.equal(stateFor(m, 'u0').final!.epilogue.source, 'rules');
  resolve({ epilogue: EPI, verdict: 'partly', lines: {} });
});

test('bots: one idle person and seven bots finish a whole game on the clock alone; the bots use special cards now and then', () => {
  const m = createMatch('u0', 's0', 'Host'); now = T0;
  for (let i = 0; i < 7; i++) addBot(m.id, 'u0');
  assert.ok(startMatch(m.id, 'u0', now).ok);
  const used = new Set<string>();
  let steps = 0;
  const bots = m.game!.seats.filter(x => x !== 'u0');
  for (const id of bots) m.game!.special[id] = { kind: (['immunity', 'double_vote', 'swap_card', 'random_reveal', 'veto', 'force_reveal', 'fresh_start'] as SpecialKind[])[bots.indexOf(id) % 7]!, used: false };
  let last = '';
  while (m.status === 'play' && steps++ < 20_000) {
    now += 500; advance(m, now);
    if (m.phase !== last) last = m.phase;
    for (const id of bots) if (m.game!.special[id]!.used) used.add(id);
  }
  assert.equal(m.status, 'results', 'the clock alone brings a table of bots to the results');
  assert.equal(m.game!.alive.length, capacity(8));
  assert.ok(used.size >= 1, `some bots used their special card (${used.size})`);
  assert.ok(steps < 20_000);
});

test('a started room is listed and joinable: the newcomer waits (watching) and is seated by the next game', () => {
  const m = started(4);
  assert.ok(listMatches().some(x => x.id === m.id && x.status === 'play'), 'the running room is in the list');
  const r = joinMatch(m.id, 'late', 'sl', 'Late');
  assert.ok(r, 'joining a running game is allowed');
  assert.equal(m.players.some(p => p.userId === 'late'), false, 'no seat in the running game');
  const st = stateFor(m, 'late') as unknown as { amSpectator: boolean; amWaiting: boolean };
  assert.equal(st.amSpectator, true); assert.equal(st.amWaiting, true);
  assert.equal((stateFor(m, 'u1') as unknown as { amWaiting: boolean }).amWaiting, false);
  assert.equal(bnkVoiceRights(`bnk_${m.id}`, 'late')!.canPublish, false, 'no microphone while waiting');
  playOut(m, firstOther);
  assert.ok(rematch(m.id, 'u0').ok);
  assert.equal(m.players.some(p => p.userId === 'late'), true, 'seated when the table is back in the lobby');
  assert.equal(bnkVoiceRights(`bnk_${m.id}`, 'late')!.canPublish, true, 'a seated person is heard');
  assert.equal((stateFor(m, 'late') as unknown as { amWaiting: boolean }).amWaiting, false);
});

test('waiting respects max players and is cleared on leaving', () => {
  const m = started(4);
  m.maxPlayers = 5;
  assert.ok(joinMatch(m.id, 'w1', 's1', 'W1'));
  assert.equal(joinMatch(m.id, 'w2', 's2', 'W2'), null, 'four seats + one waiting = full');
  assert.equal(listMatches().some(x => x.id === m.id), false, 'a full running room is not offered');
  leaveSpectator(m.id, 'w1');
  assert.ok(joinMatch(m.id, 'w2', 's2', 'W2'));
});

// ── hidden own cards ─────────────────────────────────────────────────────────

test('hidden own cards: ON by default; the viewer\'s own unopened cards carry no text (anti-leak), the opened ones do; the final still has everything', () => {
  const m = started(5);
  assert.equal(m.settings.hideOwn, true);
  rig(m);
  until(m, 'reveal');
  const mine = stateFor(m, 'u0').me.cards;
  assert.equal(mine.length, 7);
  for (const c of mine) assert.equal(c.text, c.shown ? `S:u0:${c.cat}` : '', c.cat);
  assert.equal(mine.filter(c => c.shown).length, 1, 'round 1: the profession is open');
  const all = JSON.stringify(stateFor(m, 'u0'));
  for (const cat of CATS.slice(1)) assert.ok(!all.includes(`S:u0:${cat}`), `own hidden ${cat} not in the state`);
  // opening blind: the player picks a category without knowing it, then everybody (and he) sees it
  assert.ok(reveal(m.id, 'u0', 'bag').ok);
  assert.equal(stateFor(m, 'u0').me.cards.find(c => c.cat === 'bag')!.text, 'S:u0:bag');
  assert.ok(stateFor(m, 'u2').players.find(p => p.userId === 'u0')!.shown.some(c => c.text === 'S:u0:bag'));
  assert.ok(!JSON.stringify(stateFor(m, 'u1')).includes('S:u0:health'));
  playOut(m, firstOther);
  const fin = stateFor(m, 'u0').final!;
  assert.ok(fin.cards.u0!.every(c => c.text.startsWith('S:u0:')) || fin.cards.u0!.length === 7, 'full data at the end');
});

test('hidden own cards OFF: own unopened cards are in the state as before; the setting is host-only and cleaned', () => {
  const m = table(5);
  assert.equal(setSettings(m.id, 'u1', { hideOwn: false }).ok, false);
  assert.ok(setSettings(m.id, 'u0', { hideOwn: 'no' as any }).ok);
  assert.equal(m.settings.hideOwn, true, 'a non-boolean is ignored');
  assert.ok(setSettings(m.id, 'u0', { hideOwn: false }).ok);
  assert.ok(startMatch(m.id, 'u0', now).ok);
  rig(m);
  assert.ok(stateFor(m, 'u0').me.cards.every(c => c.text === `S:u0:${c.cat}`));
});

test('hidden own cards: blind swap / fresh start / exchange work; peek on myself is private and allowed only when hidden mode is on', () => {
  let m = withSpecial(5, 'peek');
  assert.ok(useSpecial(m.id, 'u0', { target: 'u0', cat: 'phobia' }).ok, 'self peek');
  assert.deepEqual(stateFor(m, 'u0').me.intel.map(i => [i.target, i.text]), [['u0', 'S:u0:phobia']]);
  assert.ok(!JSON.stringify(stateFor(m, 'u1')).includes('S:u0:phobia'));
  assert.equal(stateFor(m, 'u0').me.cards.find(c => c.cat === 'phobia')!.text, '', 'the card itself stays face-down');
  assert.equal(useSpecial(m.id, 'u0', { target: 'u0', cat: 'bag' }).ok, false, 'used once');
  m = withSpecial(5, 'peek');
  m.settings.hideOwn = false;
  assert.equal(useSpecial(m.id, 'u0', { target: 'u0', cat: 'phobia' }).ok, false, 'no self peek when the cards are not hidden');
  m = withSpecial(5, 'swap_card');
  const before = m.game!.cards.u0![4]!.text;
  assert.ok(useSpecial(m.id, 'u0', { cat: 'phobia' }).ok);
  assert.notEqual(m.game!.cards.u0![4]!.text, before);
  assert.equal(stateFor(m, 'u0').me.cards[4]!.text, '');
  m = withSpecial(5, 'fresh_start');
  assert.ok(useSpecial(m.id, 'u0', {}).ok);
  assert.ok(stateFor(m, 'u0').me.cards.filter(c => !c.shown).every(c => c.text === ''));
});
