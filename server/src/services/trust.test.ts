/**
 * ნდობა თუ ღალატი — the rules and whole games on the room's clock.
 *
 *   npx tsx --test src/services/trust.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { payoff, potOf, schedule, settle, emptyTally, trustRate, ranking, cleanSettings, DEFAULT_SETTINGS } from './trustCore.js';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, choose, setSettings, rematch, stateFor, setMatchRecorder, leaveMatch,
  trustVoiceRights, trustVoiceRoom, _reset, _setRng, INTRO_MS, CHOOSE_MS, REVEAL_MS, LOCK_MS, type TrustMatch,
} from './trustService.js';
import type { MatchRecord } from './trustStats.js';

beforeEach(() => { _reset(); let s = 7; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });
const T0 = 1_800_000_000_000;

test('the payoff: both trust, half each; one steals, all to the thief; both steal, nothing', () => {
  assert.deepEqual(payoff('split', 'split', 8), [4, 4]);
  assert.deepEqual(payoff('steal', 'split', 8), [8, 0]);
  assert.deepEqual(payoff('split', 'steal', 8), [0, 8]);
  assert.deepEqual(payoff('steal', 'steal', 8), [0, 0]);
  assert.deepEqual([1, 2, 3, 7].map(r => potOf(r, 7)), [4, 6, 8, 32]);
});

test('the pairs: everybody meets everybody before anybody meets twice; an odd one rests in turn', () => {
  const four = schedule(['a', 'b', 'c', 'd'], 3);
  const met = new Set(four.flatMap(r => r.pairs.map(p => [...p].sort().join())));
  assert.equal(met.size, 6);
  assert.ok(four.every(r => r.pairs.length === 2 && r.rest === null));
  const five = schedule(['a', 'b', 'c', 'd', 'e'], 5);
  assert.deepEqual(five.map(r => r.rest).sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.ok(five.every(r => r.pairs.length === 2));
  assert.deepEqual(schedule(['a', 'b'], 3).map(r => r.pairs), [[['a', 'b']], [['a', 'b']], [['a', 'b']]]);
});

test('the tally, the trust record and the places', () => {
  const a = emptyTally(), b = emptyTally();
  settle(a, b, 'steal', 'split', 6);
  assert.equal(a.points, 6); assert.equal(a.betrayals, 1); assert.equal(b.betrayed, 1);
  settle(a, b, 'split', 'split', 8);
  assert.equal(trustRate(a), 50); assert.equal(trustRate(b), 100); assert.equal(trustRate(emptyTally()), null);
  const c = { ...emptyTally(), points: 10, splits: 2 };
  assert.deepEqual(ranking({ a, b, c }), [{ id: 'c', place: 1 }, { id: 'a', place: 2 }, { id: 'b', place: 3 }], 'a tie on points: more trust first');
  const tie = ranking({ x: { ...emptyTally(), points: 4, splits: 1 }, y: { ...emptyTally(), points: 4, splits: 1 } });
  assert.deepEqual(tie.map(t => t.place), [1, 1]);
  assert.deepEqual(cleanSettings({ rounds: 99, talk: 45, reputation: false }), { rounds: DEFAULT_SETTINGS.rounds, talk: 45, reputation: false });
});

function room(n: number): TrustMatch {
  const m = createMatch('p0', 's0', 'P0', undefined, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `p${i}`, `s${i}`, `P${i}`);
  return m;
}

test('a whole game: secret choices, opened together, scores, the places and the record', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room(3);
    spectateMatch(m.id, 'w', 'sw', 'W');
    assert.equal(setSettings(m.id, 'p1', { rounds: 5 }).ok, false);
    setSettings(m.id, 'p0', { rounds: 5, talk: 20 });
    assert.equal(startMatch(m.id, 'p0', T0).ok, true);
    let now = T0 + INTRO_MS; advance(m, now);
    assert.equal(m.phase, 'talk'); assert.equal(m.round, 1);
    for (let r = 1; r <= 5; r++) {
      const v0 = stateFor(m, 'p0', now);
      assert.equal(v0.pairs.length, 1);
      const resting = m.plan[r - 1]!.rest!;
      assert.equal(stateFor(m, resting, now).me.resting, true);
      assert.equal(choose(m.id, resting, 'steal').ok, false, 'the one who rests does not choose');
      const [a, b] = m.plan[r - 1]!.pairs[0]!;
      choose(m.id, a, 'steal');
      const seen = stateFor(m, b, now);
      assert.equal(seen.me.partnerDone, true);
      assert.equal(JSON.stringify(seen).includes('"steal"'), false, 'the choice is not out before it is opened');
      assert.equal(stateFor(m, a, now).me.choice, 'steal');
      choose(m.id, b, 'steal');
      advance(m, now);
      assert.equal(m.phase, 'choose', 'both chose: a last few seconds');
      assert.equal(choose(m.id, b, 'split').ok, true, 'a mind can still change');
      advance(m, now + 1000);
      assert.equal(m.phase, 'choose');
      now += LOCK_MS; advance(m, now);
      assert.equal(m.phase, 'reveal');
      const last = stateFor(m, 'w', now).last!;
      assert.deepEqual([last.pairs[0]!.ca, last.pairs[0]!.cb], ['steal', 'split']);
      now += REVEAL_MS; advance(m, now);
    }
    assert.equal(m.status, 'results');
    const fin = stateFor(m, 'p0', now).final!;
    assert.equal(fin.places.length, 3);
    assert.ok(fin.places[0]!.points >= fin.places[1]!.points);
    assert.equal(got.length, 1);
    assert.equal(got[0]!.players.length, 3);
    assert.equal(rematch(m.id, 'p0').ok, true);
    assert.equal(m.status, 'lobby');
  } finally { setMatchRecorder(null); }
});

test('nobody chooses: the talk ends, a last moment, then each trusts by default; reputation can be hidden', () => {
  const m = room(2);
  setSettings(m.id, 'p0', { reputation: false });
  startMatch(m.id, 'p0', T0);
  let now = T0 + INTRO_MS; advance(m, now);
  now += 30_000; advance(m, now);
  assert.equal(m.phase, 'choose');
  now += CHOOSE_MS; advance(m, now);
  assert.equal(m.phase, 'reveal');
  assert.equal(m.tallies.p0!.points, 2, 'a pot of 4, both split');
  assert.equal(stateFor(m, 'p1', now).table[0]!.trust, null, 'the record is hidden');
});

test('one who leaves is not waited for; voice: players speak, watchers listen', () => {
  const m = room(2);
  spectateMatch(m.id, 'w', 'sw', 'W');
  assert.deepEqual(trustVoiceRights(trustVoiceRoom(m.id), 'p0'), { canPublish: true });
  assert.deepEqual(trustVoiceRights(trustVoiceRoom(m.id), 'w'), { canPublish: false });
  startMatch(m.id, 'p0', T0);
  const now = T0 + INTRO_MS; advance(m, now);
  leaveMatch(m.id, 'p1');
  choose(m.id, 'p0', 'steal');
  advance(m, now); advance(m, now + LOCK_MS);
  assert.equal(m.phase, 'reveal');
  assert.equal(m.tallies.p0!.points, 4);
  assert.equal(choose(m.id, 'w', 'split').ok, false);
});
