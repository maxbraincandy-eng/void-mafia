/**
 * «ბეჭედი»: the passing rules, the clocks, leavers, the secret question and the list of questions.
 *   npx tsx --test src/services/ring.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as S from './ringService.js';
import { RING_QUESTIONS, RING_CATS } from './ringQuestions.js';

const all = RING_CATS.flatMap(c => RING_QUESTIONS[c]);

test('at least 250 questions, none twice, every kind has its share', () => {
  assert.ok(all.length >= 250, `${all.length}`);
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  assert.equal(new Set(all.map(key)).size, all.length);
  for (const c of RING_CATS) assert.ok(RING_QUESTIONS[c].length >= 30, c);
});

test('each one finishes «გადაეცი ბეჭედი იმას, ვინც …»', () => {
  // verbs whose person stands in the dative would need «ვისაც», not «ვინც»
  const dative = /^([^\s,]+\s){0,3}(უყვარს|აქვს|ჰყავს|შეუძლია|უნდა|ეშინია|ეზარება|ავიწყდება|მოსწონს|სძულს|ახსოვს|სჭირდება)(\s|$)/;
  for (const q of all) {
    const full = `გადაეცი ბეჭედი იმას, ვინც ${q}`;
    assert.equal(full.match(/ვინც/g)!.length, 1, q);
    assert.ok(!/^(ვინ|ვისაც|რომელი|ის |და |,)/.test(q), q);
    assert.ok(!/[.?!…,]$/.test(q), q);
    assert.ok(q === q.trim() && q.length >= 10 && q.length <= 90, q);
    assert.ok(/^[\u10d0-\u10f0]|^«/.test(q), q);
    assert.ok(!/[a-zA-Z]|\s{2}/.test(q), q);
    assert.ok(!dative.test(q), `needs «ვისაც»: ${q}`);
  }
  for (const q of ['მაფიას ყველაზე ცუდად თამაშობს', 'შენი აზრით ყველაზე დაბალია', 'შენი აზრით ყველაზე მსუქანია', 'ყველაზე მეტს იტყუება']) assert.ok(all.includes(q), q);
});

const T = 1_000_000;
function table(n: number, settings: Partial<S.Settings> = {}) {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0', undefined, T);
  for (let i = 1; i < n; i++) { S.joinMatch(m.id, `p${i}`, `s${i}`, `n${i}`); S.setReady(m.id, `p${i}`, true); }
  assert.ok(S.setSettings(m.id, 'p0', settings).ok);
  const r = S.startMatch(m.id, 'p0', T);
  assert.ok(r.ok, (r as any).error);
  let now = T + S.INTRO_MS;
  S.advance(m, now);
  assert.equal(m.phase, 'hold');
  return { m, at: () => now, tick: (ms: number) => { now += ms; S.advance(m, now); return now; } };
}
const giveFirst = (m: S.RingMatch, now: number) => S.give(m.id, m.holder!, m.turn, S.targets(m, m.holder!)[0], now);

test('3 to 16 sit down; nobody starts with two', () => {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0');
  S.joinMatch(m.id, 'p1', 's1', 'n1'); S.setReady(m.id, 'p1', true);
  assert.equal(S.startMatch(m.id, 'p0').ok, false);
  for (let i = 2; i < 16; i++) assert.ok(S.joinMatch(m.id, `p${i}`, `s${i}`, `n${i}`));
  assert.equal(S.joinMatch(m.id, 'p16', 's16', 'n16'), null);
});

test('never to oneself, never straight back — unless there are only three', () => {
  const { m, at } = table(5);
  const a = m.holder!;
  assert.equal(S.give(m.id, a, m.turn, a, at()).ok, false);
  const b = S.targets(m, a)[0]!;
  assert.equal(S.give(m.id, b, m.turn, a, at()).ok, false, 'not the holder');
  assert.ok(S.give(m.id, a, m.turn, b, at()).ok);
  assert.equal(m.phase, 'defend');
  assert.ok(S.defended(m.id, b, m.turn, at()).ok);
  assert.equal(m.holder, b);
  assert.ok(!S.targets(m, b).includes(a));
  assert.equal(S.targets(m, b).length, 3);
  assert.equal(S.give(m.id, b, m.turn, a, at()).ok, false);

  const three = table(3);
  const x = three.m.holder!; giveFirst(three.m, three.at());
  const y = three.m.pass!.to; S.defended(three.m.id, y, three.m.turn, three.at());
  assert.ok(S.targets(three.m, y).includes(x), 'with three the ring may go back');
});

test('an old turn is refused; the question can be swapped once a game', () => {
  const { m, at } = table(4);
  const a = m.holder!, first = m.question!.q;
  assert.equal(S.give(m.id, a, m.turn - 1, S.targets(m, a)[0], at()).ok, false);
  const deadline = m.deadline;
  assert.ok(S.swap(m.id, a, m.turn).ok);
  assert.notEqual(m.question!.q, first);
  assert.equal(m.deadline, deadline);
  assert.equal(S.swap(m.id, a, m.turn).ok, false);
  assert.equal(S.stateFor(m, a).me.canSwap, false);
});

test('an idle holder loses the ring to chance; an offline one sooner', () => {
  const { m, tick } = table(4);
  const a = m.holder!;
  tick(m.settings.turnSecs * 1000 - 100);
  assert.equal(m.phase, 'hold');
  tick(200);
  assert.equal(m.phase, 'defend');
  assert.equal(m.pass!.auto, true);
  assert.notEqual(m.pass!.to, a);
  tick(S.DEFEND_MS + 1);
  assert.equal(m.phase, 'hold');
  const b = m.holder!;
  S.disconnectSocket(m.players.find(p => p.userId === b)!.socketId);
  tick(10);
  tick(S.AWAY_MS + 1);
  assert.equal(m.phase, 'defend');
  assert.equal(m.pass!.from, b);
});

test('leavers never stall: the holder, the receiver, then too few', () => {
  const { m, at, tick } = table(5);
  const a = m.holder!, turn = m.turn;
  S.leaveMatch(m.id, a, at());
  assert.equal(m.phase, 'hold');
  assert.notEqual(m.holder, a);
  assert.equal(m.turn, turn + 1);
  assert.equal(m.done, 0, 'no pass counted');
  giveFirst(m, at());
  const to = m.pass!.to;
  S.leaveMatch(m.id, to, at());
  assert.equal(m.phase, 'hold');
  assert.ok(m.holder !== to && m.holder !== a);
  // three left: still a game. two: it waits, then ends
  assert.equal(m.status, 'play');
  S.leaveMatch(m.id, m.holder!, at());
  assert.equal(m.status, 'play');
  tick(10); tick(S.SHORT_MS + 100);
  assert.equal(m.status, 'results');
});

test('the game ends after the chosen number of passes, with awards', () => {
  const { m, at } = table(4, { passes: 15 });
  while (m.status === 'play') { if (m.phase === 'hold') assert.ok(giveFirst(m, at()).ok); else S.defended(m.id, m.pass!.to, m.turn, at()); }
  const f = m.final!;
  assert.equal(f.passes, 15);
  assert.equal(f.received.reduce((s, x) => s + x.n, 0), 15);
  assert.equal(f.titles.reduce((s, x) => s + x.questions.length, 0), 15);
  assert.ok(f.mostRing!.n >= 4);
  assert.equal(f.bestGuesser, null);
  assert.ok(S.rematch(m.id, m.hostId).ok);
  assert.equal(m.status, 'lobby');
});

test('open: everyone reads the question; secret: only the holder until it is guessed', () => {
  const open = table(4);
  for (const p of open.m.players) assert.equal(S.stateFor(open.m, p.userId).question, open.m.question!.q);

  const { m, at, tick } = table(4, { mode: 'secret' });
  S.spectateMatch(m.id, 'w', 'sw', 'watcher');
  const a = m.holder!, q = m.question!.q;
  const others = [...m.players.map(p => p.userId).filter(id => id !== a), 'w'];
  assert.equal(S.stateFor(m, a).question, q);
  for (const id of others) assert.ok(!JSON.stringify(S.stateFor(m, id)).includes(q), id);
  giveFirst(m, at());
  assert.equal(m.phase, 'guess');
  assert.equal(m.pass!.options.length, 3);
  assert.equal(new Set(m.pass!.options).size, 3);
  for (const id of others) {
    const s = S.stateFor(m, id);
    assert.equal(s.pass!.q, null);
    assert.equal(s.pass!.correct, null);
    assert.equal(s.history.length, 0);
  }
  assert.equal(S.stateFor(m, a).pass!.q, q);
  const right = m.pass!.options.indexOf(q);
  const [g1, g2, g3] = others as [string, string, string];
  assert.equal(S.guess(m.id, a, m.turn, right, at()).ok, false, 'the one who passed knows it');
  assert.equal(S.guess(m.id, 'w', m.turn, right, at()).ok, false, 'a watcher does not guess');
  assert.ok(S.guess(m.id, g1, m.turn, right, at()).ok);
  assert.equal(S.guess(m.id, g1, m.turn, right, at()).ok, false);
  assert.ok(S.guess(m.id, g2, m.turn, (right + 1) % 3, at()).ok);
  assert.equal(m.phase, 'guess');
  assert.equal(S.stateFor(m, g3).pass!.q, null);
  assert.ok(S.guess(m.id, g3, m.turn, right, at()).ok);
  assert.equal(m.phase, 'defend', 'all have guessed: revealed');
  const shown = S.stateFor(m, 'w').pass!;
  assert.equal(shown.q, q);
  assert.deepEqual(shown.right.sort(), [g1, g3].sort());
  assert.equal(m.players.find(p => p.userId === g1)!.points, S.GUESS_POINTS);
  // the next question is hidden again
  tick(S.DEFEND_MS + 1);
  for (const id of [...m.players.map(p => p.userId), 'w']) if (id !== m.holder) assert.equal(S.stateFor(m, id).question, null);
  S.endNow(m.id, m.hostId);
  assert.deepEqual(m.final!.bestGuesser!.ids.sort(), [g1, g3].sort());
});

test('the clock reveals if somebody never guesses', () => {
  const { m, at, tick } = table(4, { mode: 'secret' });
  giveFirst(m, at());
  tick(S.GUESS_MS - 10);
  assert.equal(m.phase, 'guess');
  tick(20);
  assert.equal(m.phase, 'defend');
});

test('votes: not the receiver, changeable, and only while they answer', () => {
  const { m, at } = table(4);
  assert.equal(S.vote(m.id, m.holder!, m.turn, 'yes').ok, false);
  giveFirst(m, at());
  const { from, to } = m.pass!;
  assert.equal(S.vote(m.id, to, m.turn, 'yes').ok, false);
  assert.ok(S.vote(m.id, from, m.turn, 'yes').ok);
  assert.ok(S.vote(m.id, from, m.turn, 'no').ok);
  const s = S.stateFor(m, from).pass!;
  assert.deepEqual([s.yes, s.no, s.myVote], [[], [from], 'no']);
  assert.equal(S.defended(m.id, m.players.find(p => p.userId !== to && p.userId !== m.hostId)!.userId, m.turn, at()).ok, false);
});

test('settings: only the host, only known values, never no category', () => {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0');
  S.joinMatch(m.id, 'p1', 's1', 'n1');
  assert.equal(S.setSettings(m.id, 'p1', { mode: 'secret' }).ok, false);
  S.setSettings(m.id, 'p0', { passes: 17, turnSecs: 3, mode: 'x' });
  assert.deepEqual(m.settings, { ...S.DEFAULT_SETTINGS });
  assert.equal(S.setSettings(m.id, 'p0', { cats: [] }).ok, false);
  assert.ok(S.setSettings(m.id, 'p0', { cats: ['mafia'], passes: 40 }).ok);
  assert.deepEqual(m.settings.cats, ['mafia']);
});

test('a game left to the clock earns nothing', () => {
  let got: S.MatchRecord | null = null;
  S.setMatchRecorder(r => { got = r; });
  const idle = table(3, { passes: 15 });
  for (let i = 0; i < 2000 && idle.m.status === 'play'; i++) idle.tick(1000);
  assert.equal(idle.m.status, 'results');
  assert.equal(got, null);
  const { m, at } = table(3, { passes: 15 });
  while (m.status === 'play') { if (m.phase === 'hold') giveFirst(m, at()); else S.defended(m.id, m.pass!.to, m.turn, at()); }
  assert.equal((got as S.MatchRecord | null)!.players.length, 3);
  S.setMatchRecorder(null);
});
