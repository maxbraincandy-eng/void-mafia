/**
 * გამოიცანი მოთამაშე — the rules and whole games on the room's clock.
 *
 *   npx tsx --test src/services/guess.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { checkClue, isRight, pointsFor, namesFor, balanceTeams, cleanSettings, DEFAULT_SETTINGS } from './guessCore.js';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, setSettings, chooseTeam, shuffleTeams, giveClue, guess, skip, foul, stateFor,
  setMatchRecorder, rematch, guessVoiceRights, guessVoiceRoom, _reset, _setRng, READY_MS, STEAL_MS, type GuessMatch,
} from './guessService.js';
import type { MatchRecord } from './guessStats.js';

beforeEach(() => { _reset(); let s = 11; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });
const T0 = 1_800_000_000_000;
const POOL = Array.from({ length: 20 }, (_, i) => ({ name: i === 0 ? 'მელოტი კუ 🐢' : i === 1 ? 'DEIMOS-13-' : `Player ${String.fromCharCode(65 + i)}${i}`, strength: (i % 10) + 1 }));

test('a clue: two words (or one, or emoji only), never the name or a part of it', () => {
  assert.deepEqual(checkClue(' ნელი   ლეგენდა ', 'მელოტი კუ 🐢', 'words2'), { ok: true, clue: 'ნელი ლეგენდა' });
  assert.equal(checkClue('ერთი ორი სამი', 'X', 'words2').ok, false);
  assert.equal(checkClue('ორი სიტყვა', 'X', 'words1').ok, false);
  assert.match((checkClue('მელოტი ბიჭი', 'მელოტი კუ 🐢', 'words2') as { error: string }).error, /სახელი/);
  assert.equal(checkClue('deimos', 'DEIMOS-13-', 'words2').ok, false, 'a capital does not hide it');
  assert.equal(checkClue('🐢👨‍🦲', 'მელოტი კუ 🐢', 'emoji').ok, true);
  assert.equal(checkClue('🐢 კუ', 'X', 'emoji').ok, false);
  assert.equal(checkClue('anything', 'X', 'voice').ok, false);
});

test('a guess, the points, the names and the teams', () => {
  assert.ok(isRight('მელოტი კუ 🐢', 'მელოტი კუ 🐢'));
  assert.ok(isRight('მელოტი  კუ', 'მელოტი კუ 🐢'), 'without the emoji');
  assert.ok(isRight('deimos13', 'DEIMOS-13-'));
  assert.ok(!isRight('deimos', 'DEIMOS-13-'));
  assert.deepEqual([1, 2, 3].map(c => pointsFor('words2', c)), [3, 2, 1]);
  assert.equal(pointsFor('voice', 0), 1);
  assert.equal(namesFor(POOL, 'famous', []).length, 8);
  assert.ok(namesFor(POOL, 'room', ['Nika']).includes('Nika'));
  const t = balanceTeams(['a', 'b', 'c', 'd', 'e'], { a: 'red', b: 'red', c: 'red' }, x => x);
  assert.deepEqual([t.d, t.e], ['blue', 'blue']);
  assert.deepEqual(cleanSettings({ mode: 'voice', target: 99 }), { ...DEFAULT_SETTINGS, mode: 'voice' });
});

function room4(): GuessMatch {
  const m = createMatch('a', 'sa', 'A', undefined, T0);
  for (const id of ['b', 'c', 'd']) joinMatch(m.id, id, `s${id}`, id.toUpperCase());
  chooseTeam(m.id, 'a', 'red'); chooseTeam(m.id, 'b', 'red'); chooseTeam(m.id, 'c', 'blue'); chooseTeam(m.id, 'd', 'blue');
  return m;
}
const mates = (m: GuessMatch) => ({ desc: m.describer!, guesser: m.order[m.turnTeam].find(x => x !== m.describer)!, opp: m.order[m.turnTeam === 'red' ? 'blue' : 'red'] });

test('a turn: only the describer sees the name; clues give 3, 2, 1; a guess before a clue is refused', () => {
  const m = room4();
  spectateMatch(m.id, 'w', 'sw', 'W');
  assert.equal(startMatch(m.id, 'a', POOL.slice(0, 5), T0).ok, false, 'too few names');
  assert.equal(startMatch(m.id, 'a', POOL, T0).ok, true);
  let now = T0 + READY_MS; advance(m, now);
  assert.equal(m.phase, 'turn');
  const { desc, guesser, opp } = mates(m);
  const name = m.current!.name;
  assert.equal(stateFor(m, desc, now).name, name);
  assert.equal(stateFor(m, guesser, now).name, null);
  assert.equal(stateFor(m, opp[0]!, now).name, null);
  assert.equal(stateFor(m, 'w', now).name, name, 'a watcher sees it');
  assert.equal(JSON.stringify(stateFor(m, guesser, now).done).includes(name), false);
  assert.equal(guess(m.id, guesser, name, now).ok, false, 'not before a clue');
  assert.equal(giveClue(m.id, guesser, 'x', ).ok, false, 'only the describer');
  giveClue(m.id, desc, 'ერთი');
  giveClue(m.id, desc, 'ორი');
  assert.equal(guess(m.id, opp[0]!, name, now).ok, false, 'not the other team');
  const r = guess(m.id, guesser, 'wrong', now);
  assert.equal(r.ok && r.right, false);
  guess(m.id, guesser, name, now);
  assert.equal(m.score[m.turnTeam], 2, 'two clues: 2 points');
  assert.notEqual(m.current!.name, name, 'the next name');
  assert.equal(stateFor(m, guesser, now).event!.kind, 'right');
});

test('a skip after a clue goes to the other team for a moment: one guess each; a right one steals a point', () => {
  const m = room4();
  startMatch(m.id, 'a', POOL, T0);
  let now = T0 + READY_MS; advance(m, now);
  const { desc, guesser, opp } = mates(m);
  const turnTeam = m.turnTeam;
  const name = m.current!.name;
  giveClue(m.id, desc, 'მინიშნება');
  skip(m.id, desc, now);
  assert.equal(m.phase, 'steal');
  assert.equal(guess(m.id, guesser, name, now).ok, false, 'not the team that gave up');
  assert.equal(stateFor(m, opp[0]!, now).me.canGuess, true);
  guess(m.id, opp[0]!, 'nope', now);
  assert.equal(guess(m.id, opp[0]!, name, now).ok, false, 'one try each');
  guess(m.id, opp[1]!, name, now);
  assert.equal(m.phase, 'turn', 'back to the turn');
  assert.equal(m.score[turnTeam === 'red' ? 'blue' : 'red'], 1);
  // nobody gets the next one: the steal times out
  giveClue(m.id, desc, 'კიდევ');
  skip(m.id, desc, now);
  now += STEAL_MS; advance(m, now);
  assert.equal(m.phase, 'turn');
  assert.equal(m.log.filter(l => l.result === 'skipped').length, 1);
});

test('talking: guesses straight away, 1 a name; the other team calls a foul and the name is lost with a point', () => {
  const m = room4();
  setSettings(m.id, 'a', { mode: 'voice', steal: false });
  startMatch(m.id, 'a', POOL, T0);
  const now = T0 + READY_MS; advance(m, now);
  const { desc, guesser, opp } = mates(m);
  assert.equal(giveClue(m.id, desc, 'x').ok, false);
  guess(m.id, guesser, m.current!.name, now);
  assert.equal(m.score[m.turnTeam], 1);
  assert.equal(foul(m.id, guesser, now).ok, false, 'not one\'s own team');
  assert.equal(foul(m.id, opp[0]!, now).ok, true);
  assert.equal(m.score[m.turnTeam], 0);
  assert.equal(m.current!.fouled, false, 'the name is gone: a new one');
  assert.equal(foul(m.id, opp[1]!, now).ok, true);
  assert.equal(m.score[m.turnTeam], -1);
});

test('a whole game to the target, the turns passing between teams, the record; voice rights', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room4();
    setSettings(m.id, 'a', { target: 15 });
    spectateMatch(m.id, 'w', 'sw', 'W');
    assert.deepEqual(guessVoiceRights(guessVoiceRoom(m.id), 'a'), { canPublish: true });
    assert.deepEqual(guessVoiceRights(guessVoiceRoom(m.id), 'w'), { canPublish: false });
    startMatch(m.id, 'a', POOL, T0);
    let now = T0;
    const seen = new Set<string>();
    let guard = 0;
    while (m.status === 'play' && guard++ < 200) {
      now += READY_MS; advance(m, now);
      seen.add(m.turnTeam);
      const { desc, guesser } = mates(m);
      for (let k = 0; k < 3 && m.status === 'play'; k++) { giveClue(m.id, desc, 'ხი'); guess(m.id, guesser, m.current!.name, now); }
      if (m.status !== 'play') break;
      now = m.deadline; advance(m, now);
    }
    assert.equal(m.status, 'results');
    assert.equal(seen.size, 2, 'both teams had turns');
    const fin = stateFor(m, 'a', now).final!;
    assert.ok(fin.winner);
    assert.ok(fin.awards.describer && fin.awards.guesser);
    assert.equal(got.length, 1);
    assert.ok(got[0]!.names.length >= 5);
    assert.equal(rematch(m.id, 'a').ok, true);
    assert.equal(m.status, 'lobby');
    assert.equal(stateFor(m, 'a', now).chosen.a, 'red', 'the teams stay');
    assert.equal(shuffleTeams(m.id, 'b').ok, false);
  } finally { setMatchRecorder(null); }
});

test('two players who only look the same: picking the other one is wrong', () => {
  const m = room4();
  const pool = [...POOL, { name: 'ნინა 🫸👑🫷', strength: 5 }, { name: 'ნინა❤️‍🔥', strength: 5 }];
  startMatch(m.id, 'a', pool, T0);
  const now = T0 + READY_MS; advance(m, now);
  m.current!.name = 'ნინა 🫸👑🫷';
  const { desc, guesser } = mates(m);
  giveClue(m.id, desc, 'ხი');
  const wrong = guess(m.id, guesser, 'ნინა❤️‍🔥', now);
  assert.equal(wrong.ok && wrong.right, false);
  const right = guess(m.id, guesser, 'ნინა', now);
  assert.equal(right.ok && right.right, true, 'typed by hand, the letters are enough');
});
