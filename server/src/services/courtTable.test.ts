/**
 * «სასამართლო» — the flow, the roles, secrecy, the floor (voice), the vote, and nobody stalling a round by leaving.
 *   npx tsx --test src/services/courtTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, ready, pickCard, done, object, cut, vote, setSettings, again, stateFor, addBot,
  leaveMatch, disconnectSocket, kickFromTable, setMatchRecorder, speakersOf, courtVoiceNow, courtCanPublish, isSpeech, _reset, _setRng, _setTiming,
  JUDGE_MIN, type CourtMatch, type CourtRecord,
} from './courtService.js';
import { caseOf } from './courtService.js';
import { CASES } from './courtCases.js';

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

test('there are thirty case files and every one is complete', () => {
  assert.ok(CASES.length >= 30);
  assert.equal(new Set(CASES.map(c => c.title)).size, CASES.length);
  assert.equal(new Set(CASES.flatMap(c => [...c.prosecution, ...c.defense].map(e => e.text))).size, CASES.length * 6, 'no card is shared between cases');
  const full = (x: string, what: string) => assert.ok(typeof x === 'string' && x.trim().length > 3, what);
  for (const c of CASES) {
    full(c.title, c.title); assert.ok(c.story.length > 100 && c.story.includes('ბრალდება:'), `${c.title}: story`);
    assert.ok(c.facts.length >= 2 && c.facts.length <= 3, `${c.title}: facts`);
    for (const side of [c.prosecution, c.defense]) { assert.equal(side.length, 3, c.title); for (const e of side) { full(e.text, c.title); full(e.hint, c.title); } }
    for (const v of Object.values(c.witness)) full(v, `${c.title}: witness`);
    assert.equal(c.punishments.length, 2, c.title); c.punishments.forEach(p => full(p, c.title)); full(c.apology, c.title);
    for (const list of Object.values(c.talk)) { assert.ok(list.length >= 2, `${c.title}: talk`); list.forEach(x => full(x, c.title)); }
    for (const v of [...Object.values(c.ask), ...Object.values(c.bot)]) full(v, `${c.title}: lines`);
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

test('a whole round: exchanges of evidence, materials, vote, scores, record; no case repeats', () => {
  let rec: CourtRecord | null = null;
  setMatchRecorder(r => { rec = r; });
  const m = table(6, 2);
  const seen: number[] = [];
  for (let n = 1; n <= 2; n++) {
    const r = R(m), c = caseOf(r);
    seen.push(r.caseNo);
    assert.equal(stateFor(m, 'u0').case!.story, c.story);
    for (const id of m.game!.seats) assert.ok(ready(m.id, id).ok);
    assert.ok(advance(m, T0 + 3_600_000));
    assert.equal(m.phase, 'prep');
    for (const id of [r.roles.prosecutor, r.roles.lawyer, r.roles.defendant]) assert.ok(ready(m.id, id).ok);
    assert.ok(advance(m, T0));
    assert.equal(m.phase, 'accuse');
    const phases: string[] = [];
    let accused: string | null = null;
    for (let i = 0; i < 30 && m.phase !== 'vote'; i++) {
      phases.push(m.phase);
      if (m.phase === 'pick') {
        const side = r.steps[r.at]!.side!;
        const who = side === 'prosecution' ? r.roles.prosecutor : r.roles.defendant;
        const st = stateFor(m, who);
        const card = side === 'defense' ? st.me.hand.find(x => x.reply)! : st.me.hand.find(x => !x.used)!;
        if (side === 'defense') { assert.equal(st.card!.against, accused); assert.equal(card.text, c.defense[r.used.prosecution.at(-1)!]!.text); }
        else accused = card.text;
        assert.ok(pickCard(m.id, who, card.id).ok);
        const now = stateFor(m, 'u0').card!;
        assert.equal(now.text, card.text);
        assert.equal(now.against, side === 'defense' ? accused : null);
      } else assert.ok(done(m.id, speakersOf(m)[0]!).ok);
    }
    assert.deepEqual(phases, ['accuse', 'defend', 'witness', 'ask', 'ask', 'pick', 'evidence', 'pick', 'evidence', 'pick', 'evidence', 'pick', 'evidence', 'lastword']);
    assert.deepEqual(stateFor(m, r.jurors[0]!).timeline.map(e => e.kind), ['speech', 'speech', 'witness', 'question', 'question', 'card', 'card', 'card', 'card', 'speech']);
    for (const v of r.jurors) assert.ok(vote(m.id, v, true).ok);
    go(m);
    assert.equal(m.phase, 'verdict');
    const v = stateFor(m, 'u0').verdict!;
    assert.equal(v.guilty, true);
    assert.equal(v.punished, r.roles.defendant);
    assert.ok(c.punishments.includes(v.punishment));
    assert.ok(v.points[r.roles.prosecutor]! >= 3);
    for (const x of r.jurors) assert.ok(v.points[x]! >= 2);
    go(m);
  }
  assert.equal(m.status, 'results');
  assert.equal(new Set(seen).size, 2);
  assert.ok(rec);
  assert.equal(rec!.bots, false);
  assert.equal(rec!.players.length, 6);
  assert.ok(stateFor(m, 'u0').final!.winners.length >= 1);
  assert.ok(again(m.id, 'u0', T0).ok);
});

test('secrecy: hands, the witness, talking points and votes reach only their owners', () => {
  const m = table(8);
  spectateMatch(m.id, 'w', 'sw', 'Watcher');
  const r = R(m), c = caseOf(r);
  toPhase(m, 'prep');
  const wit = r.witness.id!, juror = r.jurors.find(j => j !== wit)!;
  const sees = (id: string) => JSON.stringify(stateFor(m, id));
  const P = [...c.prosecution.flatMap(e => [e.text, e.hint]), ...c.talk.prosecution];
  const D = [...c.defense.flatMap(e => [e.text, e.hint]), ...c.talk.defense];
  const W = [c.witness.saw, c.witness[r.witness.lean]];
  for (const id of ['w', juror, r.roles.judge!]) for (const t of [...P, ...D, ...W]) assert.ok(!sees(id).includes(t), `${id} must not see ${t}`);
  for (const t of W) assert.ok(sees(wit).includes(t));
  for (const t of [...P, ...D]) assert.ok(!sees(wit).includes(t));
  for (const t of [...D, ...W]) assert.ok(!sees(r.roles.prosecutor).includes(t));
  for (const t of [...P, ...W]) { assert.ok(!sees(r.roles.lawyer).includes(t)); assert.ok(!sees(r.roles.defendant).includes(t)); }
  for (const t of c.talk.jury) { assert.ok(sees(juror).includes(t)); assert.ok(!sees('w').includes(t)); }
  toPhase(m, 'vote');
  assert.ok(vote(m.id, juror, false).ok);
  assert.equal(stateFor(m, wit).me.vote, null);
  assert.equal(stateFor(m, wit).verdict, null);
  assert.ok(!sees(wit).includes('"guilty"'));
  assert.equal(vote(m.id, r.roles.prosecutor, true).ok, false, 'sides do not vote');
  assert.equal(vote(m.id, 'w', true).ok, false);
});

test('with four at the table there is no witness to play: his account is read into the materials', () => {
  const m = table(4);
  toPhase(m, 'vote');
  const st = stateFor(m, 'u0');
  assert.equal(st.witness!.id, null);
  assert.equal(st.timeline[0]!.text, caseOf(R(m)).witness.saw);
  assert.equal(st.timeline.filter(e => e.kind === 'card').length, 4);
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
  const phases = ['case', 'prep', 'accuse', 'defend', 'witness', 'ask', 'pick', 'evidence', 'lastword', 'vote', 'tiebreak', 'verdict'];
  const who = ['prosecutor', 'lawyer', 'defendant', 'judge', 'juror', 'witness'] as const;
  for (const n of [5, 8]) for (const phase of phases) for (const w of who) for (const how of ['leave', 'drop', 'kick'] as const) {
    _reset(); _setRng(seeded(n));
    const m = table(n, 2);
    const r = R(m);
    let now = T0;
    const step = () => { now = Math.max(now, m.deadline); assert.ok(advance(m, now), `${n} ${phase} ${w} ${how}: stuck in ${m.phase}`); };
    while (m.phase !== phase && m.status === 'play' && R(m) === r) {
      if (phase === 'tiebreak' && m.phase === 'vote') r.jurors.forEach((j, i) => vote(m.id, j, i < r.jurors.length / 2, now));
      step();
    }
    if (m.phase !== phase || R(m) !== r) continue;   // not every table has this phase
    const target = w === 'juror' ? r.jurors[1] ?? r.jurors[0] : w === 'witness' ? r.witness.id : r.roles[w];
    if (!target) continue;
    const t0 = now;
    if (how === 'drop') disconnectSocket(`s${target.slice(1)}`, now);
    else if (how === 'kick' && target !== m.hostId) kickFromTable(m.id, m.hostId, target);
    else leaveMatch(m.id, target);
    for (let i = 0; i < 150 && m.status === 'play'; i++) step();
    assert.equal(m.status, 'results', `${n} ${phase} ${w} ${how}`);
    assert.ok(now - t0 < 25 * 60_000);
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
