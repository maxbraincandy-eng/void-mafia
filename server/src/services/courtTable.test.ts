/**
 * «სასამართლო» — the flow, the roles, secrecy, the floor (voice), the vote, and nobody stalling a round by leaving.
 *   npx tsx --test src/services/courtTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, ready, callWitness, pickCard, done, object, cut, vote, setSettings, again, stateFor, addBot,
  leaveMatch, disconnectSocket, kickFromTable, setMatchRecorder, speakersOf, courtVoiceNow, courtCanPublish, isSpeech, _reset, _setRng, _setTiming,
  JUDGE_MIN, type CourtMatch, type CourtRecord,
} from './courtService.js';
import { CASES, EVIDENCE, PUNISHMENTS, WITNESS_CARDS } from './courtContent.js';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
beforeEach(() => { _reset(); _setTiming(null); setMatchRecorder(null); _setRng(seeded(7)); });
const T0 = 1_800_000_000_000;

function table(n: number, rounds = 3): CourtMatch {
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.ok(setSettings(m.id, 'u0', { rounds }).ok);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  return m;
}
const R = (m: CourtMatch) => m.game!.round;
const go = (m: CourtMatch) => { assert.ok(advance(m, m.deadline)); };
function toPhase(m: CourtMatch, phase: string): void {
  for (let i = 0; i < 40 && m.phase !== phase; i++) go(m);
  assert.equal(m.phase, phase);
}

test('the decks are big enough and have no duplicates', () => {
  for (const [deck, n] of [[CASES, 60], [EVIDENCE, 80], [PUNISHMENTS, 30], [WITNESS_CARDS, 30]] as const) {
    assert.ok(deck.length >= n, `${deck.length} < ${n}`);
    assert.equal(new Set(deck).size, deck.length);
  }
});

test('roles by table size; a judge from seven; everybody gets a turn', () => {
  for (const n of [4, 5, 7, 12]) {
    _reset();
    const m = table(n);
    const { roles, jurors } = R(m);
    const principals = [roles.prosecutor, roles.lawyer, roles.defendant];
    assert.equal(new Set(principals).size, 3);
    assert.equal(!!roles.judge, n >= JUDGE_MIN);
    assert.equal(jurors.length, n - 3 - (n >= JUDGE_MIN ? 1 : 0));
  }
  _reset();
  const m = table(5, 3);
  const had = new Set<string>();
  for (let round = 1; round <= 3; round++) {
    const { roles } = R(m);
    [roles.prosecutor, roles.lawyer, roles.defendant].forEach(x => had.add(x));
    toPhase(m, 'verdict'); go(m);
  }
  assert.equal(had.size, 5);
  assert.equal(m.status, 'results');
});

test('a whole round: script, cards, vote, scores, record; no card repeats in a match', () => {
  let rec: CourtRecord | null = null;
  setMatchRecorder(r => { rec = r; });
  const m = table(6, 2);
  const seenCases: number[] = [], seenCards: number[] = [];
  for (let n = 1; n <= 2; n++) {
    const r = R(m);
    seenCases.push(r.caseNo);
    seenCards.push(...r.hands.prosecution.map(c => c.card), ...r.hands.defense.map(c => c.card));
    toPhase(m, 'prep');
    const j = r.jurors[0]!;
    assert.ok(callWitness(m.id, r.roles.prosecutor, j).ok);
    assert.equal(callWitness(m.id, r.roles.lawyer, j).ok, false, 'one juror, one side');
    for (const id of [r.roles.prosecutor, r.roles.lawyer, r.roles.defendant]) assert.ok(ready(m.id, id).ok);
    assert.ok(advance(m, T0));
    assert.equal(m.phase, 'accuse');
    const phases: string[] = [];
    for (let i = 0; i < 30 && m.phase !== 'vote'; i++) {
      phases.push(m.phase);
      if (m.phase === 'pick') {
        const side = m.game!.round.steps[r.at]!.side;
        const who = side === 'prosecution' ? r.roles.prosecutor : r.roles.defendant;
        const card = stateFor(m, who).me.hand.find(c => !c.used)!;
        assert.ok(pickCard(m.id, who, card.id).ok);
      } else assert.ok(done(m.id, speakersOf(m)[0]!).ok);
    }
    assert.deepEqual(phases, ['accuse', 'defend', 'witness', 'pick', 'evidence', 'pick', 'evidence', 'pick', 'evidence', 'pick', 'evidence', 'lastword']);
    assert.equal(stateFor(m, j).played.length, 4);
    for (const v of r.jurors) assert.ok(vote(m.id, v, true).ok);
    go(m);
    assert.equal(m.phase, 'verdict');
    const v = stateFor(m, 'u0').verdict!;
    assert.equal(v.guilty, true);
    assert.equal(v.punished, r.roles.defendant);
    assert.equal(v.points[r.roles.prosecutor]! >= 3, true);
    for (const x of r.jurors) assert.ok(v.points[x]! >= 2);
    go(m);
  }
  assert.equal(m.status, 'results');
  assert.equal(new Set(seenCases).size, 2);
  assert.equal(new Set(seenCards).size, 8);
  assert.ok(rec);
  assert.equal(rec!.bots, false);
  assert.equal(rec!.players.length, 6);
  assert.ok(stateFor(m, 'u0').final!.winners.length >= 1);
  assert.ok(again(m.id, 'u0', T0).ok);
});

test('secrecy: hands, witness instructions and votes reach only their owners', () => {
  const m = table(8);
  spectateMatch(m.id, 'w', 'sw', 'Watcher');
  const r = R(m);
  toPhase(m, 'prep');
  const [j1, j2] = r.jurors;
  assert.ok(callWitness(m.id, r.roles.prosecutor, j1).ok);
  const hands = (['prosecution', 'defense'] as const).map(s => r.hands[s].map(c => EVIDENCE[c.card]!));
  const cards = (['prosecution', 'defense'] as const).map(s => WITNESS_CARDS[r.witnessCard[s]!]!);
  const sees = (id: string) => JSON.stringify(stateFor(m, id));
  for (const id of ['w', j2!, r.roles.judge!]) for (const t of [...hands.flat(), ...cards]) assert.ok(!sees(id).includes(t), `${id} must not see ${t}`);
  assert.ok(sees(j1!).includes(cards[0]!), 'the witness gets his instruction');
  for (const t of [...hands[0]!, ...hands[1]!]) assert.ok(!sees(j1!).includes(t));
  for (const t of [...hands[1]!, cards[1]!]) assert.ok(!sees(r.roles.prosecutor).includes(t));
  for (const t of [...hands[0]!, cards[0]!]) { assert.ok(!sees(r.roles.lawyer).includes(t)); assert.ok(!sees(r.roles.defendant).includes(t)); }
  assert.equal(stateFor(m, r.roles.lawyer).witnesses.length, 0, 'not told who was called before the trial');
  toPhase(m, 'vote');
  assert.ok(vote(m.id, j2!, false).ok);
  assert.equal(stateFor(m, j1!).me.vote, null);
  assert.equal(stateFor(m, j1!).verdict, null);
  assert.ok(!sees(j1!).includes('"guilty"'));
  assert.equal(vote(m.id, r.roles.prosecutor, true).ok, false, 'sides do not vote');
  assert.equal(vote(m.id, 'w', true).ok, false);
});

test('the floor: only the speaker is heard; protest once per speech; the judge cuts once', () => {
  const m = table(8);
  const r = R(m);
  spectateMatch(m.id, 'w', 'sw', 'Watcher');
  const room = `court_${m.id}`;
  assert.ok(m.players.every(p => courtCanPublish(m, p.userId)), 'open mic in the case card');
  toPhase(m, 'accuse');
  assert.deepEqual(m.players.filter(p => courtCanPublish(m, p.userId)).map(p => p.userId), [r.roles.prosecutor]);
  assert.equal(courtVoiceNow(room, 'w')!.canPublish, false);
  assert.equal(object(m.id, r.roles.prosecutor, T0).ok, false, 'not your own speech');
  assert.equal(object(m.id, r.jurors[0]!, T0).ok, false);
  const now = m.deadline - 40_000;
  assert.ok(object(m.id, r.roles.defendant, now).ok);
  assert.equal(courtCanPublish(m, r.roles.defendant), true);
  assert.equal(courtCanPublish(m, r.roles.prosecutor), false);
  assert.equal(done(m.id, r.roles.prosecutor).ok, false);
  assert.ok(advance(m, m.deadline));
  assert.equal(m.phase, 'accuse');
  assert.equal(m.deadline, now + 8000 + 40_000, 'the clock was stopped');
  assert.equal(object(m.id, r.roles.lawyer, now).ok, false, 'once per speech');
  assert.equal(cut(m.id, r.roles.lawyer).ok, false);
  assert.ok(cut(m.id, r.roles.judge!, now).ok);
  assert.equal(m.deadline, now + 10_000);
  assert.equal(cut(m.id, r.roles.judge!, now).ok, false);
  go(m);
  assert.equal(m.phase, 'defend');
  assert.ok(courtCanPublish(m, r.roles.lawyer));
  assert.ok(object(m.id, r.roles.prosecutor, now).ok, 'a new speech, a new protest');
  toPhase(m, 'vote');
  assert.ok(m.players.every(p => courtCanPublish(m, p.userId)), 'open again for the deliberation');
});

test('a tie: the judge decides; with no judge (or a silent one) the defendant goes free', () => {
  let m = table(8);
  toPhase(m, 'vote');
  R(m).jurors.forEach((j, i) => assert.ok(vote(m.id, j, i < 2).ok));
  go(m); assert.equal(m.phase, 'tiebreak');
  assert.equal(vote(m.id, R(m).jurors[0]!, true).ok, false);
  assert.ok(vote(m.id, R(m).roles.judge!, true).ok);
  assert.equal(stateFor(m, 'u0').verdict!.guilty, true);
  assert.equal(stateFor(m, 'u0').verdict!.byJudge, true);
  _reset(); m = table(8);
  toPhase(m, 'vote');
  R(m).jurors.forEach((j, i) => vote(m.id, j, i < 2));
  go(m); go(m);
  assert.equal(stateFor(m, 'u0').verdict!.guilty, false);
  _reset(); m = table(5);
  toPhase(m, 'vote');
  R(m).jurors.forEach((j, i) => vote(m.id, j, i < 1));
  go(m);
  assert.equal(m.phase, 'verdict');
  assert.equal(stateFor(m, 'u0').verdict!.guilty, false);
});

/** Every role walking out (or losing signal, or being kicked) in every phase: the match still ends, and quickly. */
test('leaving or dropping mid-round never stalls', () => {
  const phases = ['case', 'prep', 'accuse', 'defend', 'witness', 'pick', 'evidence', 'lastword', 'vote', 'tiebreak', 'verdict'];
  const who = ['prosecutor', 'lawyer', 'defendant', 'judge', 'juror', 'witness'] as const;
  for (const n of [5, 8]) for (const phase of phases) for (const w of who) for (const how of ['leave', 'drop', 'kick'] as const) {
    _reset(); _setRng(seeded(n));
    const m = table(n, 2);
    const r = R(m);
    let now = T0;
    const step = () => { now = Math.max(now, m.deadline); assert.ok(advance(m, now), `${n} ${phase} ${w} ${how}: stuck in ${m.phase}`); };
    while (m.phase !== 'prep') step();
    callWitness(m.id, r.roles.prosecutor, r.jurors[0]!);
    while (m.phase !== phase && m.status === 'play' && R(m) === r) {
      if (phase === 'tiebreak' && m.phase === 'vote') r.jurors.forEach((j, i) => vote(m.id, j, i < r.jurors.length / 2, now));
      step();
    }
    if (m.phase !== phase || R(m) !== r) continue;   // not every table has this phase
    const target = w === 'juror' ? r.jurors[1] ?? r.jurors[0] : w === 'witness' ? r.witness.prosecution : r.roles[w];
    if (!target) continue;
    const t0 = now;
    if (how === 'drop') disconnectSocket(`s${target.slice(1)}`, now);
    else if (how === 'kick' && target !== m.hostId) kickFromTable(m.id, m.hostId, target);
    else leaveMatch(m.id, target);
    for (let i = 0; i < 150 && m.status === 'play'; i++) step();
    assert.equal(m.status, 'results', `${n} ${phase} ${w} ${how}`);
    assert.ok(now - t0 < 20 * 60_000);
  }
});

test('a table that empties below three ends at once; bots make the record practice', () => {
  const m = table(4);
  toPhase(m, 'accuse');
  leaveMatch(m.id, 'u1'); leaveMatch(m.id, 'u2');
  assert.ok(advance(m, T0));
  assert.equal(m.status, 'results');
  _reset();
  let rec: CourtRecord | null = null;
  setMatchRecorder(x => { rec = x; });
  const b = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < 4; i++) assert.ok(addBot(b.id, 'u0').ok);
  assert.ok(setSettings(b.id, 'u0', { rounds: 2 }).ok);
  assert.ok(startMatch(b.id, 'u0', T0).ok);
  let now = T0;
  for (let i = 0; i < 20_000 && b.status === 'play'; i++) { now += 500; advance(b, now); if (isSpeech(b.phase) && speakersOf(b).includes('u0')) done(b.id, 'u0', now); }
  assert.equal(b.status, 'results');
  assert.equal(rec!.bots, true);
  assert.equal(rec!.players.length, 1);
});
