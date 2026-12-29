/**
 * «ნაღმი»: turns, each special box, bombs and «სასჯელი», elimination, clocks, leavers, settings and the secret.
 *   npx tsx --test src/services/mine.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as S from './mineService.js';
import { MINE_PUNISHMENTS, MINE_CATS } from './minePunishments.js';

const T = 1_000_000;
function table(n: number, settings: Partial<S.Settings> = {}) {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0', undefined, T);
  for (let i = 1; i < n; i++) { S.joinMatch(m.id, `p${i}`, `s${i}`, `n${i}`); S.setReady(m.id, `p${i}`, true); }
  assert.ok(S.setSettings(m.id, 'p0', { specials: [], ...settings }).ok);
  const r = S.startMatch(m.id, 'p0', T);
  assert.ok(r.ok, (r as any).error);
  let now = T + S.INTRO_MS;
  S.advance(m, now);
  assert.equal(m.phase, 'turn');
  return { m, at: () => now, tick: (ms: number) => { now += ms; S.advance(m, now); return now; } };
}
type T_ = ReturnType<typeof table>;
/** Put a chosen thing under a closed box and open it with whoever's turn it is. */
function play({ m, at }: T_, kind: S.Kind) {
  const want = m.board.findIndex(c => !c.by && c.kind === kind);
  const box = want >= 0 ? want : m.board.findIndex(c => !c.by && c.kind === 'empty');
  if (want < 0) m.board[box]!.kind = kind;
  const who = m.current!;
  const r = S.openBox(m.id, who, m.turn, box, at());
  assert.ok(r.ok, (r as any).error);
  return { who, box };
}
/** Sit through the bomb and vote it done. */
function through(t: T_, v: 'yes' | 'no' = 'yes') {
  t.tick(S.BOOM_MS);
  assert.equal(t.m.phase, 'judge');
  for (const id of t.m.seats) if (t.m.phase === 'judge' && id !== t.m.boom!.victim) S.vote(t.m.id, id, t.m.turn, v, t.at());
}
const nextOf = (m: S.MineMatch, id: string, k = 1) => m.seats[(m.seats.indexOf(id) + k * m.dir + m.seats.length * 4) % m.seats.length]!;

test('about eighty punishments, none twice', () => {
  const all = MINE_CATS.flatMap(c => MINE_PUNISHMENTS[c]);
  assert.ok(all.length >= 80, `${all.length}`);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every(x => x.length <= 90 && !/[a-zA-Z]/.test(x)));
});

test('2 to 16 sit down', () => {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0');
  assert.equal(S.startMatch(m.id, 'p0').ok, false);
  for (let i = 1; i < 16; i++) assert.ok(S.joinMatch(m.id, `p${i}`, `s${i}`, `n${i}`));
  assert.equal(S.joinMatch(m.id, 'p16', 's16', 'n16'), null);
});

test('settings stay inside their bounds; only the host changes them', () => {
  S._reset();
  const m = S.createMatch('p0', 's0', 'n0');
  S.joinMatch(m.id, 'p1', 's1', 'n1');
  assert.equal(S.setSettings(m.id, 'p1', { boxes: 36 }).ok, false);
  S.setSettings(m.id, 'p0', { boxes: 36, bombs: 99 }); assert.equal(m.settings.bombs, 5);
  S.setSettings(m.id, 'p0', { boxes: 9 }); assert.equal(m.settings.bombs, 4);
  S.setSettings(m.id, 'p0', { bombs: -3, turnSecs: 1, rounds: 100, format: 'x', boxes: 1000 });
  assert.deepEqual([m.settings.bombs, m.settings.turnSecs, m.settings.rounds, m.settings.format, m.settings.boxes], [1, 15, 3, 'one', 9]);
  assert.equal(S.setSettings(m.id, 'p0', { cats: [] }).ok, false);
  assert.equal(S.setSettings(m.id, 'p0', { custom: ['ყლე'] }).ok, false);
  S.setSettings(m.id, 'p0', { custom: [' ა\u0001ბ ', 'ა ბ', '', 'x'.repeat(500), ...Array.from({ length: 40 }, (_, i) => `n${i}`)] });
  assert.equal(m.settings.custom.length, S.CUSTOM_MAX);
  assert.equal(m.settings.custom[0], 'ა ბ');
  assert.equal(m.settings.custom[1]!.length, S.CUSTOM_LEN);
  S.setSettings(m.id, 'p0', { source: 'custom', custom: [] });
  S.setReady(m.id, 'p1', true);
  assert.equal(S.startMatch(m.id, 'p0').ok, false);
});

test('a full board keeps one plain box, and no closed box says what it holds', () => {
  const { m, at } = table(3, { boxes: 9, bombs: 4, specials: [...S.SPECIALS] });
  assert.equal(m.board.filter(c => c.kind === 'bomb').length, 4);
  assert.equal(m.board.filter(c => c.kind === 'empty').length, 1);
  for (const viewer of [...m.seats, 'stranger']) {
    const s = S.stateFor(m, viewer, at());
    assert.ok(s.board.every(c => c.kind === null && c.by === null), viewer);
    assert.ok(!JSON.stringify(s).includes('"kind":"bomb"'));
    assert.equal(s.me.radar, null);
  }
});

test('turns go round; an old turn, a stranger and an open box are refused; a timeout opens a box', () => {
  const t = table(4);
  const { m, at, tick } = t;
  const a = m.current!;
  assert.equal(S.openBox(m.id, nextOf(m, a), m.turn, 0, at()).ok, false);
  const old = m.turn;
  const { box } = play(t, 'empty');
  assert.equal(m.current, nextOf(m, a));
  assert.equal(S.openBox(m.id, m.current!, old, 1, at()).ok, false);
  assert.equal(S.openBox(m.id, m.current!, m.turn, box, at()).ok, false);
  assert.equal(S.openBox(m.id, m.current!, m.turn, 99, at()).ok, false);
  const before = m.board.filter(c => c.by).length;
  tick(m.settings.turnSecs * 1000);
  assert.equal(m.board.filter(c => c.by).length, before + 1);
  assert.equal(m.last!.auto, true);
});

test('shield, skip, reverse, double, radar and pass', () => {
  const t = table(5, { boxes: 36, bombs: 5 });
  const { m, at } = t;
  // shield: absorbs one bomb, once
  const a = play(t, 'shield').who;
  assert.ok(S.stateFor(m, a).me.shield);
  for (let i = 0; i < 4; i++) play(t, 'empty');
  assert.equal(m.current, a);
  play(t, 'bomb');
  assert.equal(m.last!.shielded, true);
  assert.equal(m.phase, 'turn');
  assert.equal(S.stateFor(m, a).me.shield, false);
  // skip
  const b = m.current!;
  play(t, 'skip');
  assert.equal(m.current, nextOf(m, b, 2));
  // reverse
  const c = m.current!;
  play(t, 'reverse');
  assert.equal(m.dir, -1);
  assert.equal(m.current, nextOf(m, c));
  // double: the next one opens two
  play(t, 'double');
  const d = m.current!;
  assert.equal(m.owe, 2);
  play(t, 'empty');
  assert.equal(m.current, d);
  play(t, 'empty');
  assert.notEqual(m.current, d);
  // radar: only its opener sees one row's bombs
  const e = play(t, 'radar').who;
  const seen = S.stateFor(m, e).me.radar!;
  assert.ok(seen.bombs.every(i => m.board[i]!.kind === 'bomb' && Math.floor(i / 6) === seen.row));
  for (const id of m.seats.filter(x => x !== e)) assert.equal(S.stateFor(m, id).me.radar, null);
  // pass: choose who opens next; the clock goes on by itself otherwise
  const f = play(t, 'pass').who;
  assert.equal(m.phase, 'pick');
  assert.equal(S.choose(m.id, f, m.turn, f, at()).ok, false);
  const to = nextOf(m, f, 3);
  assert.ok(S.choose(m.id, f, m.turn, to, at()).ok);
  assert.equal(m.current, to);
  play(t, 'pass');
  t.tick(S.PICK_MS);
  assert.equal(m.phase, 'turn');
});

test('a bomb: a «სასჯელი» for all to see, the room votes, one «უარი» a game', () => {
  const t = table(4, { bombs: 5 });
  const { m, at } = t;
  const a = play(t, 'bomb').who;
  assert.equal(m.phase, 'boom');
  t.tick(S.BOOM_MS);
  assert.ok(m.boom!.text);
  assert.equal(S.stateFor(m, 'stranger').boom!.text, m.boom!.text);
  assert.equal(S.vote(m.id, a, m.turn, 'yes', at()).ok, false);
  for (const id of m.seats.filter(x => x !== a)) S.vote(m.id, id, m.turn, 'no', at());
  assert.equal(m.outcome!.result, 'failed');
  assert.equal(m.phase, 'turn');
  const b = play(t, 'bomb').who;
  t.tick(S.BOOM_MS);
  assert.ok(S.refuse(m.id, b, m.turn, at()).ok);
  assert.equal(m.outcome!.result, 'refused');
  assert.equal(m.players.find(p => p.userId === b)!.points, S.PTS.refused);
  // round the table back to b
  while (m.current !== b) play(t, 'empty');
  play(t, 'bomb');
  t.tick(S.BOOM_MS);
  assert.equal(S.refuse(m.id, b, m.turn, at()).ok, false);
  t.tick(S.JUDGE_MS);
  assert.equal(m.outcome!.result, 'done');
});

test('vote mode: the others pick one of three', () => {
  const t = table(3, { source: 'vote' });
  const { m, at } = t;
  const a = play(t, 'bomb').who;
  t.tick(S.BOOM_MS);
  assert.equal(m.phase, 'advise');
  assert.equal(m.boom!.options.length, 3);
  assert.equal(S.advise(m.id, a, m.turn, 0, at()).ok, false);
  const want = m.boom!.options[2];
  for (const id of m.seats.filter(x => x !== a)) S.advise(m.id, id, m.turn, 2, at());
  assert.equal(m.phase, 'judge');
  assert.equal(m.boom!.text, want);
});

test('custom punishments are the only ones drawn', () => {
  const t = table(2, { source: 'custom', custom: ['ჩემი'] });
  play(t, 'bomb'); t.tick(S.BOOM_MS);
  assert.equal(t.m.boom!.text, 'ჩემი');
});

test('elimination: the bombed are out, guess who is next, the last one standing wins', () => {
  const t = table(3, { format: 'last', bombs: 1, boxes: 9 });
  const { m, at } = t;
  S.spectateMatch(m.id, 'w', 'sw', 'W');
  const a = m.current!;
  assert.equal(S.guess(m.id, nextOf(m, a), a).ok, false, 'a player still in may not');
  assert.ok(S.guess(m.id, 'w', a).ok);
  play(t, 'bomb');
  assert.deepEqual(m.boom!.correct, ['w']);
  through(t);
  assert.equal(m.phase, 'round', 'the bombs ran out: a new board');
  t.tick(S.ROUND_MS);
  assert.equal(m.round, 2);
  assert.notEqual(m.current, a);
  assert.ok(S.stateFor(m, a).me.canGuess);
  assert.ok(S.guess(m.id, a, m.current!).ok);
  assert.equal(S.openBox(m.id, a, m.turn, 0, at()).ok, false);
  const b = play(t, 'bomb').who;
  assert.equal(m.phase, 'boom', 'the last «სასჯელი» is still done');
  through(t);
  assert.equal(m.status, 'results');
  const place = (id: string) => m.final!.ranking.find(r => r.id === id)!.place;
  assert.equal(place(a), 3);
  assert.equal(place(b), 2);
  assert.ok(m.final!.awards.some(x => x.label === 'წინასწარმეტყველი'));
});

test('a series plays its rounds; one round ends with its bombs', () => {
  for (const [format, rounds] of [['one', 1], ['series', 3]] as const) {
    const t = table(2, { format, bombs: 1, rounds: 3 });
    for (let r = 1; r <= rounds; r++) {
      play(t, 'bomb'); through(t);
      if (r < rounds) { assert.equal(t.m.phase, 'round'); t.tick(S.ROUND_MS); }
    }
    assert.equal(t.m.status, 'results', format);
  }
});

test('leavers and the disconnected never stall the table', () => {
  const t = table(5, { bombs: 3 });
  const { m, at, tick } = t;
  const a = m.current!;
  S.leaveMatch(m.id, a, at());
  assert.notEqual(m.current, a);
  const b = m.current!;
  m.players.find(p => p.userId === b)!.connected = false;
  tick(1);
  assert.ok(m.deadline - at() <= S.AWAY_MS);
  // the clock opens the first closed box: keep a bomb out of it
  const first = m.board.findIndex(c => !c.by), plain = m.board.findIndex((c, i) => i > first && !c.by && c.kind === 'empty');
  if (m.board[first]!.kind === 'bomb') [m.board[first], m.board[plain]] = [m.board[plain]!, m.board[first]!];
  S._setRng(() => 0);
  tick(S.AWAY_MS);
  S._setRng(Math.random);
  assert.notEqual(m.current, b);
  const victim = play(t, 'bomb').who;
  S.leaveMatch(m.id, victim, at());
  assert.equal(m.outcome!.result, 'gone');
  assert.equal(m.phase, 'turn');
  for (const id of m.seats.filter(x => x !== m.current && x !== a && x !== victim).slice(0, 2)) S.leaveMatch(m.id, id, at());
  assert.equal(m.status, 'results');
});

test('rematch goes back to the lobby; the host may end early', () => {
  const t = table(3);
  assert.equal(S.endNow(t.m.id, 'p1').ok, false);
  assert.ok(S.endNow(t.m.id, 'p0').ok);
  assert.ok(S.rematch(t.m.id, 'p0').ok);
  assert.equal(t.m.status, 'lobby');
  assert.equal(t.m.board.length, 0);
});
