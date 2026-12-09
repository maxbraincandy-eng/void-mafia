/**
 * გამოიცანი მოთამაშე — played as Alias is: the rules and whole games on the room's clock.
 *
 *   npx tsx --test src/services/guess.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { applyMark, namesFor, balanceTeams, cleanSettings, DEFAULT_SETTINGS } from './guessCore.js';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, setSettings, chooseTeam, shuffleTeams, startTurn, mark, lastName, stateFor,
  setMatchRecorder, rematch, guessVoiceRights, guessVoiceRoom, _reset, _setRng, READY_MS, LAST_MS, type GuessMatch,
} from './guessService.js';
import type { MatchRecord } from './guessStats.js';

beforeEach(() => { _reset(); let s = 11; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });
const T0 = 1_800_000_000_000;
const POOL = Array.from({ length: 20 }, (_, i) => ({ name: `Player ${String.fromCharCode(65 + i)}${i}`, strength: (i % 10) + 1 }));

test('the marks, the names and the teams', () => {
  assert.equal(applyMark(3, true, true), 4);
  assert.equal(applyMark(3, false, true), 2);
  assert.equal(applyMark(0, false, true), 0, 'never below nothing');
  assert.equal(applyMark(3, false, false), 3);
  assert.equal(namesFor(POOL, 'famous', []).length, 8);
  assert.ok(namesFor(POOL, 'room', ['Nika']).includes('Nika'));
  const t = balanceTeams(['a', 'b', 'c', 'd', 'e'], { a: 'red', b: 'red', c: 'red' }, x => x);
  assert.deepEqual([t.d, t.e], ['blue', 'blue']);
  assert.deepEqual(cleanSettings({ target: 99, lastName: false }), { ...DEFAULT_SETTINGS, lastName: false });
});

function room4(): GuessMatch {
  const m = createMatch('a', 'sa', 'A', undefined, T0);
  for (const id of ['b', 'c', 'd']) joinMatch(m.id, id, `s${id}`, id.toUpperCase());
  chooseTeam(m.id, 'a', 'red'); chooseTeam(m.id, 'b', 'red'); chooseTeam(m.id, 'c', 'blue'); chooseTeam(m.id, 'd', 'blue');
  return m;
}
const mates = (m: GuessMatch) => ({ desc: m.describer!, mate: m.order[m.turnTeam].find(x => x !== m.describer)!, opp: m.order[m.turnTeam === 'red' ? 'blue' : 'red'] });

test('a turn: the describer starts it, only they see the name, ✓ is +1, → is −1; only the describer marks', () => {
  const m = room4();
  spectateMatch(m.id, 'w', 'sw', 'W');
  assert.equal(startMatch(m.id, 'a', POOL.slice(0, 5), T0).ok, false, 'too few names');
  assert.equal(startMatch(m.id, 'a', POOL, T0).ok, true);
  assert.equal(m.phase, 'ready');
  const { desc, mate, opp } = mates(m);
  assert.equal(startTurn(m.id, mate, T0).ok, false, 'only the describer starts');
  assert.equal(startTurn(m.id, desc, T0 + 1000).ok, true);
  assert.equal(m.phase, 'turn');
  const now = T0 + 2000;
  const name = m.current!.name;
  assert.equal(stateFor(m, desc, now).name, name);
  assert.equal(stateFor(m, mate, now).name, null);
  assert.equal(stateFor(m, opp[0]!, now).name, null);
  assert.equal(stateFor(m, 'w', now).name, name, 'a watcher sees it');
  assert.equal(mark(m.id, mate, true, now).ok, false, 'only the describer marks');
  mark(m.id, desc, true, now);
  assert.equal(m.score[m.turnTeam], 1);
  assert.notEqual(m.current!.name, name);
  assert.deepEqual(stateFor(m, mate, now).thisTurn.names, [{ name, result: 'guessed' }], 'a marked name is no secret');
  mark(m.id, desc, false, now);
  assert.equal(m.score[m.turnTeam], 0);
  assert.equal(stateFor(m, mate, now).event!.kind, 'skip');
});

test('the ready pause starts the turn by itself if the describer does not', () => {
  const m = room4();
  startMatch(m.id, 'a', POOL, T0);
  advance(m, T0 + READY_MS);
  assert.equal(m.phase, 'turn');
});

test('time up: the last name is for everybody — the describer says who got it; then the other team\'s turn', () => {
  const m = room4();
  startMatch(m.id, 'a', POOL, T0);
  const { desc } = mates(m);
  const team = m.turnTeam;
  startTurn(m.id, desc, T0);
  let now = T0 + 60_000; advance(m, now);
  assert.equal(m.phase, 'last');
  assert.equal(mark(m.id, desc, true, now).ok, false, 'not a mark now');
  lastName(m.id, desc, 'them', now);
  assert.equal(m.score[team === 'red' ? 'blue' : 'red'], 1);
  assert.equal(m.phase, 'ready');
  assert.notEqual(m.turnTeam, team);
  assert.equal(stateFor(m, 'a', now).lastTurn!.names[0]!.result, 'last-them');
  // nobody marks the last one: it goes to nobody
  startTurn(m.id, m.describer!, now);
  now += 60_000; advance(m, now);
  now += LAST_MS; advance(m, now);
  assert.equal(m.phase, 'ready');
  assert.equal(m.log[m.log.length - 1]!.result, 'last-none');
  // with the last name off, the turn simply ends
  setSettings(m.id, 'a', { lastName: false });
});

test('a whole game to the target, both teams in turn, the record; voice; a rematch keeps the teams', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room4();
    setSettings(m.id, 'a', { target: 15, lastName: false });
    spectateMatch(m.id, 'w', 'sw', 'W');
    assert.deepEqual(guessVoiceRights(guessVoiceRoom(m.id), 'a'), { canPublish: true });
    assert.deepEqual(guessVoiceRights(guessVoiceRoom(m.id), 'w'), { canPublish: false });
    startMatch(m.id, 'a', POOL, T0);
    let now = T0;
    const seen = new Set<string>();
    let guard = 0;
    while (m.status === 'play' && guard++ < 100) {
      startTurn(m.id, m.describer!, now);
      seen.add(m.turnTeam);
      for (let k = 0; k < 6 && m.status === 'play'; k++) mark(m.id, m.describer!, true, now);
      if (m.status !== 'play') break;
      now = m.deadline; advance(m, now);
    }
    assert.equal(m.status, 'results');
    assert.equal(seen.size, 2);
    const fin = stateFor(m, 'a', now).final!;
    assert.ok(fin.winner);
    assert.ok(fin.awards.describer);
    assert.equal(got.length, 1);
    assert.ok(got[0]!.names.length >= 15);
    assert.equal(rematch(m.id, 'a').ok, true);
    assert.equal(stateFor(m, 'a', now).chosen.a, 'red', 'the teams stay');
    assert.equal(shuffleTeams(m.id, 'b').ok, false);
  } finally { setMatchRecorder(null); }
});
