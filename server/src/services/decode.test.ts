/** «გაშიფრე»: matching, scoring, secrecy, the presenter, appeals and people leaving. */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import * as S from './decodeService.js';
import { matches, canon } from './decodeAnswer.js';
import { BUILTIN } from '../data/decodePuzzles.js';
import { CATEGORIES } from '../data/decodeCategories.js';
import { decodePicture, PICTURE_MAX } from './decodeStore.js';
import { setPrivateRoomsAllowed, privateRoomsAllowed } from './tablePrivacy.js';

const hex = (i: number, k: number) => `${i}`.padStart(16, '0') + `${k}`.padStart(16, 'f');
const PUZZLES: S.Puzzle[] = Array.from({ length: 16 }, (_, i) => ({
  id: `p${i}`, category: i < 12 ? 'cinema' : 'myth', question: `question ${i}!`, answer: `zqanswer${String.fromCharCode(97 + i).repeat(4)}`, variants: [`zqvariant${i}`],
  explanation: `zqexplain${i}`, notes: [0, 1, 2, 3].map(k => `zqnote${i}_${k}`), pictures: [0, 1, 2, 3].map(k => hex(i, k)),
}));

beforeEach(() => { S._reset(); S.setMatchRecorder(null); });

function room(n = 4, settings: Partial<S.Settings> = {}) {
  const m = S.createMatch('u0', 's0', 'n0', undefined, 1000);
  for (let i = 1; i < n; i++) S.joinMatch(m.id, `u${i}`, `s${i}`, `n${i}`);
  const set = S.setSettings(m.id, 'u0', { count: 5, category: 'cinema', ...settings });
  assert.ok(set.ok);
  for (let i = 1; i < n; i++) S.setReady(m.id, `u${i}`, true);
  return m;
}
function start(m: S.DecodeMatch, now = 1000) {
  const r = S.startMatch(m.id, 'u0', PUZZLES, new Map(), now);
  assert.ok(r.ok, !r.ok ? r.error : '');
  now += S.INTRO_MS; S.advance(m, now);
  assert.equal(m.phase, 'guess');
  return now;
}
const answerOf = (m: S.DecodeMatch) => m.round!.puzzle.answer;

/** Nothing a viewer is sent may hold what they may not know yet. */
function assertBlind(m: S.DecodeMatch, viewer: string, now: number) {
  const r = m.round!;
  const s = JSON.stringify(S.stateFor(m, viewer, now));
  const p = r.puzzle;
  for (const word of [p.variants[0]!, p.explanation, p.notes[0]!, p.notes[3]!]) assert.ok(!s.includes(word), `${viewer} was sent ${word}`);
  p.pictures.forEach((t, i) => assert.equal(s.includes(t), i < r.shown, `${viewer}: picture ${i + 1} at ${r.shown} shown`));
  if (!r.tries.some(t => t.userId === viewer && t.text === p.answer)) assert.ok(!s.includes(p.answer), `${viewer} was sent the answer`);
  for (const q of m.queue.slice(m.index + 1)) for (const word of [q.answer, q.question, ...q.pictures]) assert.ok(!s.includes(word), `${viewer} was sent a coming puzzle`);
}

test('matching: Georgian and Latin, variants, typos by length, never another answer', () => {
  const nolan = ['კრისტოფერ ნოლანი', 'ნოლანი', 'Christopher Nolan', 'Nolan'];
  for (const g of ['ნოლანი', ' ნოლანი! ', 'NOLAN', 'nolani', 'Ნოლანი', 'ნოლნაი', 'ქრისტოფერ ნოლანი', 'christofer nolan', 'ნოლან']) assert.ok(matches(g, nolan), g);
  for (const g of ['ნოლ', 'სპილბერგი', 'კრისტოფერ', '']) assert.ok(!matches(g, nolan), g);
  // short words forgive nothing
  assert.ok(!matches('ტროე', ['ტროა']));
  // one letter away from here, but it is exactly (or as close to) another puzzle's answer
  assert.ok(!matches('მედეა', ['მედია'], ['მედეა']));
  assert.ok(!matches('დარვინი', ['მარვინი'], ['დარვინი']));
  assert.ok(matches('დარვინი', ['მარვინი'], []));
  assert.ok(!matches('დავით 3', ['დავით 4']), 'numbers are exact');
  assert.equal(canon('ქართლი!'), canon('kartli'));
});

test('the built-in set: at least a hundred, complete, and no answer of one passes for another', () => {
  assert.ok(BUILTIN.length >= 100, `${BUILTIN.length}`);
  assert.equal(new Set(BUILTIN.map(p => p.id)).size, BUILTIN.length, 'ids');
  const owner = new Map<string, string>();
  for (const p of BUILTIN) for (const a of [p.answer, ...p.variants]) {
    const k = canon(a).replace(/ /g, '');
    assert.ok(k && (owner.get(k) ?? p.id) === p.id, `${a} answers both ${owner.get(k)} and ${p.id}`);
    owner.set(k, p.id);
  }
  const all = BUILTIN.flatMap(p => [p.answer, ...p.variants]);
  for (const p of BUILTIN) {
    assert.ok(CATEGORIES.some(c => c.id === p.category) && p.question && p.explanation, p.id);
    assert.equal(p.svgs.length, 4, p.id); assert.equal(new Set(p.svgs).size, 4, `${p.id} repeats a picture`); assert.equal(p.notes.filter(Boolean).length, 4, p.id);
    for (const s of p.svgs) {
      assert.ok(s.startsWith('<svg') && s.endsWith('</svg>') && !/NaN|undefined/.test(s), p.id);
      // what is written in a drawing never names its answer
      const written = canon([...s.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(x => x[1]).join(' ')).replace(/ /g, '');
      for (const a of [p.answer, ...p.variants]) { const k = canon(a).replace(/ /g, ''); assert.ok(k.length < 3 || !written.includes(k), `${p.id} writes «${a}»`); }
    }
    assert.ok(matches(p.answer, [p.answer, ...p.variants], all), p.id);
  }
  for (const [i, p] of BUILTIN.entries()) for (const q of BUILTIN.slice(i + 1)) {
    assert.ok(q.svgs.filter(s => p.svgs.includes(s)).length <= 1, `${p.id} and ${q.id} share more than one drawing`);
  }
});

test('uploaded pictures: the type is read from the bytes and the size is limited', () => {
  const url = (type: string, b: Buffer) => `data:${type};base64,${b.toString('base64')}`;
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const webp = Buffer.concat([Buffer.from('RIFF0000WEBPVP8 '), Buffer.alloc(8)]);
  assert.equal((decodePicture(url('image/jpeg', jpg)) as { mime: string }).mime, 'image/jpeg');
  assert.equal((decodePicture(url('image/png', webp)) as { mime: string }).mime, 'image/webp');
  for (const bad of [url('image/jpeg', Buffer.from('<svg xmlns="x"></svg>')), url('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1])), 'http://x/y.jpg', null,
    url('image/jpeg', Buffer.concat([jpg, Buffer.alloc(PICTURE_MAX)]))]) assert.equal(typeof decodePicture(bad), 'string');
});

test('auto mode: points by pictures shown, first right answer ends the puzzle, secrecy all the way', () => {
  const m = room(3, { presenter: false, reveal: 10 });
  S.spectateMatch(m.id, 'w', 'sw', 'watcher');
  let now = start(m);
  for (const [i, pts] of S.POINTS.entries()) {
    if (i === 3) { now += 1; }
    for (let k = 0; k < i; k++) { now += 10_000; S.advance(m, now); }
    assert.equal(m.round!.shown, i + 1);
    for (const v of ['u0', 'u1', 'u2', 'w']) assertBlind(m, v, now);
    const wrong = S.submit(m.id, 'u2', m.index, `no idea ${i}`, now);
    assert.equal(wrong.ok && wrong.correct, false);
    assert.equal(S.submit(m.id, 'u2', m.index, 'again', now).ok, false, 'cooldown');
    assert.equal(S.submit(m.id, 'w', m.index, answerOf(m), now).ok, false, 'a watcher does not answer');
    assert.equal(S.submit(m.id, 'u1', m.index + 1, answerOf(m), now).ok, false, 'another puzzle');
    const right = S.submit(m.id, 'u1', m.index, ` ${answerOf(m).toUpperCase()} `, now);
    assert.equal(right.ok && right.correct, true);
    assert.equal(m.phase, 'reveal');
    assert.equal(m.round!.winner!.points, pts);
    const s = S.stateFor(m, 'w', now);
    assert.equal(s.round!.secret!.answer, answerOf(m));
    assert.equal(s.round!.pictures.length, 4);
    assert.equal(S.submit(m.id, 'u2', m.index, answerOf(m), now).ok, false, 'it is over');
    now += S.REVEAL_MS; S.advance(m, now);
    assert.equal(m.phase, 'guess');
  }
  assert.equal(S.scoreOf(m, 'u1'), 250);
});

test('nobody answers: the clocks carry the game to the results and the record', () => {
  let rec: S.MatchRecord | null = null;
  S.setMatchRecorder(r => { rec = r; });
  const m = room(2, { presenter: false, reveal: 20, lastSecs: 15 });
  let now = start(m);
  S.submit(m.id, 'u1', 0, answerOf(m), now);
  for (let i = 0; i < 500 && m.status === 'play'; i++) { now += 1000; S.advance(m, now); }
  assert.equal(m.status, 'results');
  assert.equal(m.log.length, 5);
  assert.deepEqual(rec!.players.map(p => [p.userId, p.score, p.won]), [['u1', 100, true], ['u0', 0, false]]);
  assert.equal(S.stateFor(m, 'u0', now).recap.length, 5);
  assert.ok(S.rematch(m.id, 'u0').ok);
  assert.equal(S.stateFor(m, 'u0', now).recap.length, 0);
});

test('presenter: sees all, does not compete, opens, judges in order, undoes and awards by voice', () => {
  const m = room(4, { presenterId: 'u3' });
  S.spectateMatch(m.id, 'w', 'sw', 'watcher');
  let now = start(m);
  const mine = S.stateFor(m, 'u3', now);
  assert.equal(mine.round!.secret!.answer, answerOf(m));
  assert.equal(mine.round!.pictures.length, 4);
  for (const v of ['u0', 'u1', 'u2', 'w']) assertBlind(m, v, now);
  assert.equal(S.submit(m.id, 'u3', 0, 'x', now).ok, false);
  assert.equal(S.openPicture(m.id, 'u0', 0, 1, now).ok, false, 'the host is not the presenter');
  S.submit(m.id, 'u1', 0, 'first guess', now);
  S.submit(m.id, 'u2', 0, 'second guess', now + 10);
  assert.ok(S.openPicture(m.id, 'u3', 0, 1, now).ok);
  assert.equal(S.openPicture(m.id, 'u3', 0, 1, now).ok, false, 'a double tap opens one');
  assert.equal(m.round!.shown, 2);
  assert.deepEqual(S.stateFor(m, 'u3', now).round!.tries.map(t => t.userId), ['u1', 'u2']);
  assert.deepEqual(S.stateFor(m, 'u2', now).round!.tries.map(t => t.userId), ['u2'], 'others see only their own');
  // judged after the second picture opened, paid for the picture it was said on
  assert.ok(S.judge(m.id, 'u3', 0, 1, true, now).ok);
  assert.equal(m.phase, 'awarded');
  assert.equal(m.round!.winner!.points, 100);
  assertBlind(m, 'u0', now);
  assert.equal(S.givePoint(m.id, 'u3', 0, 'u2', now).ok, false, 'one winner');
  assert.ok(S.undo(m.id, 'u3', 0, now + 2000).ok);
  assert.equal(m.phase, 'guess'); assert.equal(S.scoreOf(m, 'u1'), 0);
  assert.ok(S.judge(m.id, 'u3', 0, 2, false, now + 2000).ok);
  assert.ok(S.givePoint(m.id, 'u3', 0, 'u2', now + 2000).ok);
  assert.equal(S.scoreOf(m, 'u2'), 75);
  S.advance(m, now + 2000 + S.AWARD_MS);
  assert.equal(m.phase, 'reveal');
  // still correctable while the answer is up
  assert.ok(S.undo(m.id, 'u3', 0, now + 8000).ok);
  assert.ok(S.givePoint(m.id, 'u3', 0, 'u1', now + 8000).ok);
  assert.equal(m.phase, 'reveal');
  assert.deepEqual([S.scoreOf(m, 'u1'), S.scoreOf(m, 'u2')], [75, 0]);
  assert.equal(S.appeal(m.id, 'u2', 0, 2, now + 8000).ok, false, 'the presenter decides');
  assert.ok(S.goNext(m.id, 'u3', 0, now + 9000).ok);
  assert.equal(m.index, 1);
  assert.ok(S.showAnswer(m.id, 'u3', 1, now + 9100).ok);
  assert.equal(m.phase, 'reveal'); assert.equal(m.round!.winner, null);
});

test('voice only; time out waits a little for unjudged answers; an idle presenter does not stall it', () => {
  const v = room(3, { typed: false });
  let now = start(v);
  assert.equal(S.submit(v.id, 'u1', 0, 'x', now).ok, false);
  for (let i = 0; i < 3; i++) { now += S.IDLE_REVEAL_MS; S.advance(v, now); }
  assert.equal(v.round!.shown, 4);
  now += 30_000; S.advance(v, now);
  assert.equal(v.phase, 'reveal');
  S._reset();
  const m = room(3);
  now = start(m);
  for (let k = 1; k < 4; k++) S.openPicture(m.id, 'u0', 0, k, now);
  S.submit(m.id, 'u1', 0, 'late', now);
  now += 30_000; S.advance(m, now);
  assert.equal(m.phase, 'guess', 'extended once');
  now += S.JUDGE_EXTRA_MS; S.advance(m, now);
  assert.equal(m.phase, 'reveal');
});

test('the presenter is gone: the server checks, the host chooses, nobody who saw the answer scores', () => {
  const m = room(4, { presenterId: 'u3' });
  let now = start(m);
  S.submit(m.id, 'u1', 0, 'wrong one', now);
  S.submit(m.id, 'u2', 0, answerOf(m), now + 1);
  S.disconnectSocket('s3', now);
  S.advance(m, now + 2000);
  assert.equal(m.phase, 'guess', 'a short drop is waited for');
  now += S.AWAY_MS; S.advance(m, now);
  assert.equal(m.phase, 'reveal', 'the queued right answer is taken');
  assert.equal(m.round!.winner!.userId, 'u2');
  assert.equal(S.stateFor(m, 'u0', now).standIn, true);
  // back again: presents again
  S.resumeForUser('u3', 's3b'); S.advance(m, now);
  assert.equal(S.actingPresenter(m, now), 'u3');
  now += S.PRESENTER_REVEAL_MS; S.advance(m, now);
  // walks out mid-puzzle: at once
  S.leaveMatch(m.id, 'u3'); S.advance(m, now);
  assert.equal(m.presenterId, null);
  assertBlind(m, 'u0', now);
  assert.equal(S.choosePresenter(m.id, 'u1', 'u1', now).ok, false, 'only the host');
  assert.ok(S.choosePresenter(m.id, 'u0', 'u1', now).ok);
  assert.equal(S.actingPresenter(m, now), 'u1');
  assert.equal(S.stateFor(m, 'u1', now).round!.secret!.answer, answerOf(m));
  // hands over from the next puzzle, not in the middle of one
  assert.ok(S.choosePresenter(m.id, 'u0', 'u2', now).ok);
  assert.equal(S.actingPresenter(m, now), 'u1');
  S.showAnswer(m.id, 'u1', m.index, now); S.goNext(m.id, 'u0', m.index, now);
  assert.equal(S.actingPresenter(m, now), 'u2');
  // the host gives up on a presenter mid-puzzle: whoever saw it cannot score on it
  assert.ok(S.choosePresenter(m.id, 'u0', 'auto', now).ok);
  assert.equal(S.submit(m.id, 'u2', m.index, answerOf(m), now).ok, false);
  const ok = S.submit(m.id, 'u1', m.index, answerOf(m), now);
  assert.equal(ok.ok && ok.correct, true);
});

test('«სწორი იყო»: after the answer, one at a time, majority awards', () => {
  const m = room(4, { presenter: false });
  let now = start(m);
  S.submit(m.id, 'u1', 0, 'my own way', now);
  assert.equal(S.appeal(m.id, 'u1', 0, 1, now).ok, false, 'not while it is being guessed');
  now += 6000;
  S.submit(m.id, 'u2', 0, answerOf(m), now);
  assert.equal(S.stateFor(m, 'u1', now).round!.canAppeal, true);
  assert.equal(S.stateFor(m, 'u3', now).round!.canAppeal, false);
  assert.ok(S.appeal(m.id, 'u1', 0, 1, now).ok);
  assert.equal(S.goNext(m.id, 'u0', 0, now).ok, false);
  assert.equal(S.vote(m.id, 'u1', 0, true, now).ok, false, 'not for oneself');
  S.vote(m.id, 'u0', 0, true, now);
  assert.equal(m.round!.winner!.userId, 'u2');
  S.vote(m.id, 'u3', 0, true, now);
  assert.equal(m.round!.appeal, null);
  assert.equal(m.round!.winner!.userId, 'u1', 'they said it first');
  assert.deepEqual([S.scoreOf(m, 'u1'), S.scoreOf(m, 'u2')], [100, 0]);
  assert.equal(S.appeal(m.id, 'u1', 0, 1, now).ok, false);
  S.goNext(m.id, 'u0', 0, now);
  // refused, and a silent table counts as no
  S.submit(m.id, 'u3', 1, 'nearly', now);
  for (let i = 0; i < 60 && m.phase === 'guess'; i++) { now += 5000; S.advance(m, now); }
  assert.ok(S.appeal(m.id, 'u3', 1, 1, now).ok);
  now += S.APPEAL_MS; S.advance(m, now);
  assert.equal(m.round!.winner, null);
  assert.equal(m.round!.lastAppeal!.upheld, false);
});

test('teams score together; start needs both teams besides the presenter', () => {
  const m = room(5, { mode: 'team' });
  m.players.forEach((p, i) => { p.team = i === 1 || i === 2 ? 0 : 1; });
  m.players[3]!.team = 0; m.players[4]!.team = 0;
  assert.equal(S.startMatch(m.id, 'u0', PUZZLES).ok, false, 'the only one of team 1 presents');
  m.players[3]!.team = 1; m.players[4]!.team = 1;
  let now = start(m);
  S.givePoint(m.id, 'u0', 0, 'u1', now);
  S.showAnswer(m.id, 'u0', 0, now); S.goNext(m.id, 'u0', 0, now);
  S.givePoint(m.id, 'u0', 1, 'u2', now);
  S.showAnswer(m.id, 'u0', 1, now);
  S.endNow(m.id, 'u0', now);
  assert.deepEqual(m.final!.teamPoints, [200, 0]);
  assert.equal(m.final!.winnerTeam, 0);
  assert.deepEqual(m.final!.winners.sort(), ['u1', 'u2']);
  assert.ok(!m.final!.places.some(p => p.id === 'u0'), 'the presenter is not ranked');
});

test('leaving: the last competitor gone ends it; a player comes back to their points; kick', () => {
  const m = room(3);
  let now = start(m);
  S.givePoint(m.id, 'u0', 0, 'u1', now);
  S.leaveMatch(m.id, 'u1');
  assert.equal(S.scoreOf(m, 'u1'), 100);
  assert.ok(S.joinMatch(m.id, 'u1', 'x', 'n1'));
  assert.equal(S.scoreOf(m, 'u1'), 100);
  assert.ok(S.kickFromTable(m.id, 'u0', 'u1'));
  assert.ok(S.joinMatch(m.id, 'u1', 'x', 'n1'), 'a removed player may come back');
  S.leaveMatch(m.id, 'u1');
  S.leaveMatch(m.id, 'u2');
  S.advance(m, now); S.advance(m, now + S.SHORT_MS + 1);
  assert.equal(m.status, 'results');
});

test('puzzles: the ones not seen lately first, within the category; private rooms follow the global switch', () => {
  const seen = new Map(PUZZLES.slice(0, 8).map((p, i) => [p.id, 100 + i]));
  const five = S.pickPuzzles(PUZZLES, 'cinema', 5, seen).map(p => p.id).sort();
  assert.deepEqual(five, ['p0', 'p10', 'p11', 'p8', 'p9'].sort());
  assert.equal(S.pickPuzzles(PUZZLES, 'myth', 10, seen).length, 4);
  assert.equal(S.pickPuzzles(PUZZLES, 'all', 15, seen).length, 15);
  assert.equal(privateRoomsAllowed(), false);
  const m = S.createMatch('h', 's', 'n');
  assert.ok(!m.isPrivate && S.listMatches().length === 1);
  setPrivateRoomsAllowed(false);
});
