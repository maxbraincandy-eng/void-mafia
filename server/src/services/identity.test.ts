/** «ვინ ვარ მე?»: secrecy, turns, guesses, scoring, ties, timers, leaving, the host. No database. */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import * as S from './identityService.js';
import { setPrivacy } from './tablePrivacy.js';
import { setInvisible, setWatchHidden, recordWatch, _resetStealthForTests } from '../lib/stealth.js';
import { chatSay } from './tableChat.js';
import { setPrivateRoomsAllowed } from './tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const POOL = Array.from({ length: 40 }, (_, i) => ({ name: `Zq${String(i).padStart(2, '0')}x`, strength: 7.7 }));
let now = 1_000_000;
beforeEach(() => { S._reset(); S.setMatchRecorder(null); _resetStealthForTests(); now = 1_000_000; });

function room(n: number, mode: S.Mode, extra: Partial<S.Settings> = {}) {
  const m = S.createMatch('u0', 's0', 'n0', undefined, now);
  S.setSettings(m.id, 'u0', { mode, ...extra });
  for (let i = 1; i < n; i++) { assert.ok(S.joinMatch(m.id, `u${i}`, `s${i}`, `n${i}`)); S.setReady(m.id, `u${i}`, true); }
  return m;
}
function begin(m: S.IdentityMatch) {
  const r = S.startMatch(m.id, m.hostId, POOL, now);
  assert.ok(r.ok, !r.ok ? r.error : '');
  now += S.INTRO_MS; S.advance(m, now);
  assert.equal(m.phase, 'ask');
}
const id = (m: S.IdentityMatch, u: string) => m.quests.get(u)!.identity;
// a name nobody at the table has: one's own guess is shown back to the guesser
const wrong = (m: S.IdentityMatch, _u: string) => m.pool.find(n => ![...m.quests.values()].some(q => q.identity === n))!;

/** The rule, checked on what would be sent: nothing a blind viewer gets holds a name they must work out. */
function assertBlind(m: S.IdentityMatch) {
  for (const viewer of m.seats) {
    const json = JSON.stringify(S.stateFor(m, viewer, now));
    assert.ok(!json.includes('strength') && !json.includes('7.7'), 'list values leak');
    for (const other of m.seats) {
      const q = m.quests.get(other)!;
      const blind = m.status === 'play' && q.solvedMs === null && (viewer === other || (m.settings.mode === 'team' && m.players.find(p => p.userId === viewer)?.team === m.players.find(p => p.userId === other)?.team));
      assert.equal(json.includes(q.identity), !blind && m.status !== 'lobby', `${viewer} about ${other} (${m.phase})`);
    }
  }
}

test('start: modes, ready, unique names, never a participant\'s own nickname, list too small', () => {
  const m = room(3, 'party');
  S.setReady(m.id, 'u1', false);
  assert.match(S.startBlock(m)!, /მზად/);
  S.setReady(m.id, 'u1', true);
  assert.equal(S.startMatch(m.id, 'u1', POOL, now).ok, false);
  const small = S.startMatch(m.id, 'u0', POOL.slice(0, 2), now);
  assert.ok(!small.ok && /ცოტა/.test(small.error));
  const empty = S.startMatch(m.id, 'u0', [], now);
  assert.ok(!empty.ok && /ცარიელია/.test(empty.error));
  const names = ['N0 ', 'n1', 'n2', 'aa', 'bb', 'cc'];
  for (let i = 0; i < 50; i++) {
    const d = S.drawIdentities(names, [0, 1, 2].map(k => ({ userId: `u${k}`, nickname: `n${k}` })), [], new Set())!;
    assert.deepEqual([...d.values()].sort(), ['aa', 'bb', 'cc']);
    const own = S.drawIdentities(['n0', 'n1'], [{ userId: 'u0', nickname: 'n0' }, { userId: 'u1', nickname: 'n1' }], [], new Set())!;
    assert.deepEqual([own.get('u0'), own.get('u1')], ['n1', 'n0']);
  }
  assert.equal(S.setSettings(m.id, 'u0', { mode: 'duel' }).ok, false);
});

for (const [mode, n] of [['duel', 2], ['party', 5], ['party', 12], ['team', 4], ['team', 6]] as const) {
  test(`secrecy: ${mode} of ${n}, through every phase, watchers, leaving and coming back`, () => {
    const m = room(n, mode);
    assert.equal(S.spectateMatch(m.id, 'w', 'sw', 'W')!.match, m);
    begin(m);
    assert.equal(new Set([...m.quests.values()].map(q => q.identity)).size, n);
    assertBlind(m);
    const w = JSON.stringify(S.stateFor(m, 'w', now));
    for (const q of m.quests.values()) assert.ok(w.includes(q.identity), 'a watcher sees everybody');
    assert.ok(![...m.quests.values()].some(q => JSON.stringify(S.stateFor(m, 'stranger', now)).includes(q.identity)), 'a stranger sees nobody');
    let turns = 0;
    while (m.status === 'play' && turns++ < n * 2) {
      const a = m.asker!;
      assert.ok(S.ask(m.id, a, m.turn, 'ადმინი ვარ?', now).ok);
      for (const b of S.answerers(m, a)) assert.ok(S.answer(m.id, b, m.turn, 'yes').ok);
      S.takeHint(m.id, a);
      assertBlind(m);
      now += 100; S.advance(m, now);
      assert.equal(m.phase, 'decide');
      assert.ok(S.guess(m.id, a, m.turn, turns % 3 === 0 ? id(m, a) : wrong(m, a), now).ok);
      assertBlind(m);
    }
    // a seated player cannot turn into a watcher, not even after walking out
    const u = m.seats[1]!;
    S.leaveMatch(m.id, u);
    if (m.status === 'play') {
      assert.equal(S.resumeForUser(u, 'x'), null);
      assert.ok(!JSON.stringify(S.stateFor(m, u, now)).includes(id(m, u)) || m.quests.get(u)!.solvedMs !== null);
      S.spectateMatch(m.id, u, 's-again', 'me');
      assert.ok(!S.isSpectator(m, u) && !m.players.find(p => p.userId === u)!.left);
      assertBlind(m);
    }
    S.endNow(m.id, m.hostId, now);
    assert.equal(m.status, 'results');
    for (const q of m.quests.values()) assert.ok(JSON.stringify(S.stateFor(m, m.seats[0]!, now)).includes(q.identity));
  });
}

test('turns: only the asker, only once, stale turn refused, answers only from those who see', () => {
  const m = room(4, 'team'); begin(m);
  const a = m.asker!, t = m.turn, other = m.seats.find(x => x !== a)!;
  assert.equal(S.ask(m.id, other, t, 'კითხვა?', now).ok, false);
  assert.equal(S.ask(m.id, a, t + 1, 'კითხვა?', now).ok, false);
  assert.equal(S.guess(m.id, other, t, id(m, a), now).ok, false);
  assert.ok(S.ask(m.id, a, t, 'კითხვა?', now).ok);
  assert.equal(S.ask(m.id, a, t, 'კიდევ?', now).ok, false);
  const mate = m.seats.find(x => x !== a && m.players.find(p => p.userId === x)!.team === m.players.find(p => p.userId === a)!.team)!;
  assert.equal(S.answer(m.id, mate, t, 'yes').ok, false);
  assert.equal(S.answer(m.id, a, t, 'yes').ok, false);
  assert.equal(S.answerers(m, a).length, 2);
  now += S.ANSWER_MS + 1; S.advance(m, now);
  assert.equal(m.phase, 'decide');
  assert.ok(S.pass(m.id, a, t, now).ok);
  assert.equal(S.pass(m.id, a, t, now).ok, false);
  assert.notEqual(m.players.find(p => p.userId === m.asker)!.team, m.players.find(p => p.userId === a)!.team);
  assert.equal(S.guess(m.id, m.asker!, m.turn, 'not in the list', now).ok, false);
  assert.equal(m.quests.get(m.asker!)!.attempts, 0);
});

test('text that would give a name away is refused; typing one\'s own name is no oracle', () => {
  const m = room(3, 'party'); begin(m);
  const [a, b] = [m.asker!, m.seats.find(x => x !== m.asker)!];
  assert.ok(S.spoils(m, a, `is it ${id(m, b).toUpperCase()}?`));
  assert.ok(!S.spoils(m, a, `is it ${id(m, a)}?`));
  assert.equal(S.ask(m.id, a, m.turn, `ეს ${id(m, b)} არის?`, now).ok, false);
});

test('scoring: 100/80/60/40, +20 without a hint, +10 in the first half; scored once', () => {
  assert.deepEqual([1, 2, 3, 4, 9].map(n => S.scoreFor(n, true, false)), [100, 80, 60, 40, 40]);
  assert.equal(S.scoreFor(1, false, true), 130);
  const m = room(3, 'party'); begin(m);
  const a = m.asker!, t = m.turn;
  S.takeHint(m.id, a);
  const hint = m.quests.get(a)!.hint;
  S.takeHint(m.id, a);
  assert.equal(m.quests.get(a)!.hint, hint);
  assert.ok(S.guess(m.id, a, t, id(m, a), now).ok);
  assert.equal(S.guess(m.id, a, t, id(m, a), now).ok, false);
  assert.equal(m.quests.get(a)!.points, 110);
  const b = m.asker!;
  S.guess(m.id, b, m.turn, wrong(m, b), now);
  while (m.asker !== b) S.pass(m.id, m.asker!, m.turn, now);
  now = m.startedAt + (m.endsAt - m.startedAt) / 2 + 1;
  m.deadline = now + 1000;
  S.guess(m.id, b, m.turn, id(m, b), now);
  assert.equal(m.quests.get(b)!.points, 100);
});

test('duel ends at the first right answer; time up with nobody is a draw and is not recorded', () => {
  let rec = 0; S.setMatchRecorder(() => { rec++; });
  const m = room(2, 'duel'); begin(m);
  const a = m.asker!;
  S.guess(m.id, a, m.turn, id(m, a), now);
  assert.equal(m.status, 'results'); assert.deepEqual(m.final!.winners, [a]); assert.equal(rec, 1);
  S._reset();
  const d = room(2, 'duel', { minutes: 5 }); begin(d);
  now = d.endsAt; S.advance(d, now);
  assert.equal(d.status, 'results'); assert.deepEqual(d.final!.winners, []); assert.equal(rec, 1);
});

test('ties: fewer attempts, then faster, else shared; teams add up', () => {
  const m = room(3, 'party'); begin(m);
  const [a, b, c] = m.seats as [string, string, string];
  Object.assign(m.quests.get(a)!, { points: 80, attempts: 3, solvedMs: 10 });
  Object.assign(m.quests.get(b)!, { points: 80, attempts: 2, solvedMs: 90 });
  Object.assign(m.quests.get(c)!, { points: 80, attempts: 2, solvedMs: 50 });
  S.endNow(m.id, 'u0', now);
  assert.deepEqual(m.final!.places.map(p => p.id), [c, b, a]);
  assert.equal(m.final!.fastest!.id, a);
  S._reset();
  const t = room(4, 'team'); begin(t);
  S.endNow(t.id, 'u0', now);
  assert.equal(t.final!.winnerTeam, null);
  S.rematch(t.id, 'u0');
  assert.equal(t.status, 'lobby'); assert.equal(t.quests.size, 0);
  for (const p of t.players) if (p.userId !== 'u0') S.setReady(t.id, p.userId, true);
  begin(t);
  const red = t.seats.find(x => t.players.find(p => p.userId === x)!.team === 0)!;
  Object.assign(t.quests.get(red)!, { points: 120, attempts: 1, solvedMs: 5 });
  S.endNow(t.id, 'u0', now);
  assert.equal(t.final!.winnerTeam, 0); assert.deepEqual(t.final!.teamPoints, [120, 0]);
});

test('timers and leavers never stall a turn', () => {
  const m = room(4, 'party'); begin(m);
  const a = m.asker!;
  now += m.settings.turnSecs * 1000; S.advance(m, now);
  assert.notEqual(m.asker, a);
  const b = m.asker!;
  S.disconnectSocket(m.players.find(p => p.userId === b)!.socketId, now);
  S.advance(m, now);
  assert.equal(m.deadline, now + S.AWAY_MS);
  assert.ok(S.resumeForUser(b, 'back'));
  const c = m.asker!;
  S.leaveMatch(m.id, c);
  assert.notEqual(m.asker, c); assert.equal(m.phase, 'ask');
  // an answerer who goes is not waited for
  S.ask(m.id, m.asker!, m.turn, 'კითხვა?', now);
  for (const x of S.answerers(m, m.asker!)) S.disconnectSocket(m.players.find(p => p.userId === x)!.socketId, now);
  S.advance(m, now);
  assert.equal(m.phase, 'decide');
  for (const x of m.seats) if (x !== m.asker) S.leaveMatch(m.id, x);
  S.advance(m, now); assert.equal(m.status, 'play');
  now += S.SHORT_MS; S.advance(m, now);
  assert.equal(m.status, 'results');
});

test('host: handed over, leaves, kicks; a removed one stays out', () => {
  const m = room(3, 'party');
  assert.equal(S.transferHost(m.id, 'u1', 'u2'), null);
  assert.ok(S.transferHost(m.id, 'u0', 'u1'));
  S.leaveMatch(m.id, 'u1');
  assert.equal(m.hostId, 'u0');
  assert.ok(S.kickFromTable(m.id, 'u0', 'u2'));
  assert.ok(S.joinMatch(m.id, 'u2', 's', 'n'), 'a removed player may come back');
  assert.ok(S.spectateMatch(m.id, 'u2', 's', 'n'), 'a removed player may come back');
  assert.equal(S.endNow(m.id, 'u0', now).ok, false);
});

test('unseen watchers: an admin only at public tables; the owner as elsewhere; unseen ones cannot write', () => {
  const m = room(3, 'party');
  setWatchHidden('adm', true);
  assert.ok(S.spectateMatch(m.id, 'adm', 'sa', 'Admin'));
  assert.equal(S.stateFor(m, 'u0').spectators.length, 0);
  assert.equal(S.listWatchable()[0]!.spectatorCount, 0);
  assert.equal(chatSay(m, 'adm', 'hi'), 'hidden');
  setPrivacy(m, 'u0', { isPrivate: true, allowWatch: true });
  assert.deepEqual(S.dropForbiddenWatchers(m).map(s => s.userId), ['adm']);
  assert.equal(S.spectateMatch(m.id, 'adm', 'sa', 'Admin'), null);
  setInvisible('boss', true);
  assert.ok(S.spectateMatch(m.id, 'boss', 'sb', 'Owner'));
  setWatchHidden('boss2', true);
  recordWatch('boss2', `identity:${m.id}`, { present: () => true, exists: () => true, isPrivate: () => true, sticky: true });
  assert.ok(S.spectateMatch(m.id, 'boss2', 'sc', 'Owner'));
});

test('the search gives names only', () => {
  const m = room(3, 'party'); begin(m);
  const hits = S.searchNames(m, 'zq0');
  assert.ok(hits.length > 0 && hits.every(h => typeof h === 'string'));
});
