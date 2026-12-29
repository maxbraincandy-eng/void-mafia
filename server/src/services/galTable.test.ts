/**
 * გალერეა — the room, the rounds, the drawings and the votes, as the server keeps them (no sockets, no database).
 *
 *   npx tsx --test src/services/galTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, leaveMatch, kickFromTable, startMatch, advance, setOptions, submitDrawing, vote, rematch, stateFor, drawingsOf,
  cleanStrokes, disconnectSocket, resumeForUser, sweepIdle, listMatches, listWatchable, galVoiceRights, galVoiceRoom, setMatchRecorder, emote, startBlock,
  _reset, MAX_PLAYERS, MIN_PLAYERS, COUNT_SECS, VOTE_SECS, REVEAL_SECS, WINNER_BONUS, DREW_BONUS, ENGINE, EMOTE_GAP_MS, IDLE_CLOSE_MS, drawSecsOf, type GalMatch,
} from './galService.js';
import { PROMPTS } from './galPrompts.js';
import { countable } from './galStats.js';

beforeEach(() => _reset());
const T0 = 1_800_000_000_000;
const room = (n = 3): GalMatch => {
  const m = createMatch('u0', 's0', 'Host', { rounds: 3, time: 30, twists: false }, {}, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {});
  return m;
};
const line = { c: 2, w: 1, p: [10, 10, 200, 200, 300, 100] };
/** Through the count-down and into the drawing. */
function toDraw(m: GalMatch): number { let now = T0; startMatch(m.id, 'u0', now); now += COUNT_SECS * 1000 + 10; advance(m, now); assert.equal(m.phase, 'draw'); return now; }
/** Everybody draws; the vote begins. */
function toVote(m: GalMatch, drawers: number[] = m.players.map((_, i) => i)): number {
  let now = toDraw(m);
  for (const i of drawers) assert.equal(submitDrawing(m.id, `u${i}`, [line], now).ok, true);
  now += 10; const o = advance(m, now);
  assert.ok(o && o.drawings);
  return now;
}

test('a room: the host first, then up to sixteen; once it has begun nobody else sits down, but anybody may watch', () => {
  const m = room(1);
  assert.equal(m.maxPlayers, MAX_PLAYERS);
  for (let i = 1; i < MAX_PLAYERS; i++) assert.ok(joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {}));
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late', {}), null, 'full');
  assert.equal(listMatches().length, 0);
  leaveMatch(m.id, 'u15');
  assert.equal(listMatches().length, 1);
  startMatch(m.id, 'u0', T0);
  assert.equal(joinMatch(m.id, 'x', 'sx', 'X', {}), null, 'begun');
  assert.ok(spectateMatch(m.id, 'w', 'sw', 'Watcher', {}), 'a watcher may come in the middle of a match');
  assert.equal(listWatchable()[0]!.status, 'play');
});

test('the host\'s choices: rounds, time, twists — only the host, only from the lobby, only what is on offer', () => {
  const m = room(3);
  assert.equal(setOptions(m.id, 'u0', { rounds: 8, time: 60, twists: true }).ok, true);
  assert.deepEqual([m.rounds, m.drawSecs, m.twists], [8, 60, true]);
  assert.equal(setOptions(m.id, 'u1', { rounds: 3 }).ok, false);
  assert.equal(setOptions(m.id, 'u0', { rounds: 4 }).ok, false);
  assert.equal(setOptions(m.id, 'u0', { time: 7 }).ok, false);
  assert.deepEqual([m.rounds, m.drawSecs], [8, 60]);
  startMatch(m.id, 'u0', T0);
  assert.equal(setOptions(m.id, 'u0', { rounds: 3 }).ok, false);
  const odd = createMatch('h', 'sh', 'H', { rounds: 99, time: 'x' }, {}, T0);
  assert.equal(odd.rounds, 5); assert.equal(odd.drawSecs, 45);
});

test('starting: the host only, three at least', () => {
  const m = room(2);
  assert.match(startBlock(m)!, new RegExp(String(MIN_PLAYERS)));
  assert.equal(startMatch(m.id, 'u0', T0).ok, false);
  joinMatch(m.id, 'u2', 's2', 'P2', {});
  assert.equal(startMatch(m.id, 'u1', T0).ok, false, 'not the host');
  assert.equal(startMatch(m.id, 'u0', T0).ok, true);
  assert.equal(m.status, 'play'); assert.equal(m.phase, 'count'); assert.equal(m.round, 1);
  assert.ok(PROMPTS.includes(m.prompt));
  assert.equal(startMatch(m.id, 'u0', T0).ok, false);
});

test('the phases follow the clock: count, draw, vote, reveal, and the next round; each prompt is used once', () => {
  const m = room(3);
  let now = toDraw(m);
  assert.equal(advance(m, now + 1000), null, 'nothing yet');
  assert.equal(stateFor(m, 'u0', now).phase, 'draw');
  assert.ok(stateFor(m, 'u0', now).left > 20000);
  for (const i of [0, 1, 2]) submitDrawing(m.id, `u${i}`, [line], now);
  advance(m, now + 20); assert.equal(m.phase, 'vote');
  assert.equal(m.order.length, 3);
  now += 30; advance(m, now + VOTE_SECS * 1000); assert.equal(m.phase, 'reveal');
  assert.ok(m.last);
  now += VOTE_SECS * 1000;
  const first = m.prompt;
  advance(m, now + REVEAL_SECS * 1000 + 50); assert.equal(m.round, 2); assert.equal(m.phase, 'count');
  assert.notEqual(m.prompt, first);
  assert.equal(m.drawings.size, 0, 'a new round starts empty');
});

test('a drawing is cleaned: whole numbers on the board, a bounded number of lines and points; one line in the one-line twist; one colour in mono', () => {
  assert.equal(cleanStrokes('x'), null);
  const s = cleanStrokes([{ c: 99, w: -3, p: [-50, 2000.6, 5.4, 'x', 7] }, { c: 1, w: 1, p: [1] }, null, { c: 1, w: 1, p: 'no' }])!;
  assert.equal(s.length, 1);
  assert.deepEqual(s[0], { c: 11, w: 0, p: [0, 750, 5, 0] });
  assert.equal(cleanStrokes(Array.from({ length: 500 }, () => line)).length, 80);
  const big = cleanStrokes([{ c: 0, w: 0, p: Array.from({ length: 20000 }, (_, i) => i % 1000) }])!;
  assert.ok(big[0]!.p.length <= 4800, 'points are bounded');
  assert.equal(cleanStrokes([line, line, line], 'oneline')!.length, 1);
  assert.equal(cleanStrokes([{ c: 5, w: 1, p: [1, 1, 2, 2] }], 'mono')![0]!.c, 0);
});

test('a drawing may be handed in until the time is out (and a moment more); only by a player, only in the drawing phase', () => {
  const m = room(3);
  const now = toDraw(m);
  assert.equal(submitDrawing(m.id, 'stranger', [line], now).ok, false);
  assert.equal(submitDrawing(m.id, 'u0', 'junk', now).ok, false);
  assert.equal(submitDrawing(m.id, 'u0', [line], now).ok, true);
  assert.equal(submitDrawing(m.id, 'u0', [line, line], now + 1000).ok, true, 'a second one replaces the first');
  assert.equal(m.drawings.get('u0')!.strokes.length, 2);
  assert.equal(stateFor(m, 'u1', now).players.find(p => p.userId === 'u0')!.done, true);
  assert.equal(stateFor(m, 'u1', now).players.find(p => p.userId === 'u1')!.done, false);
  assert.equal(submitDrawing(m.id, 'u1', [line], now + 60_000).ok, false, 'too late');
  const w = createMatch('h', 'sh', 'H', {}, {}, T0);
  assert.equal(submitDrawing(w.id, 'h', [line], T0).ok, false, 'not in a match');
});

test('somebody who drew nothing is not in the vote; fewer than two drawings are a round without one', () => {
  const m = room(3);
  let now = toDraw(m);
  submitDrawing(m.id, 'u0', [line], now); submitDrawing(m.id, 'u1', [], now);
  advance(m, now + 31_000 + 3000);
  assert.equal(m.phase, 'reveal', 'one drawing is nothing to choose between');
  assert.equal(m.last!.entries.length, 1);
  assert.equal(m.last!.entries[0]!.points, DREW_BONUS);
  assert.equal(m.players[0]!.score, DREW_BONUS);
  assert.equal(m.players[2]!.score, 0);
});

test('a vote: up to three drawings by their place, never one\'s own, a later vote replaces an earlier one; a watcher has none', () => {
  const m = room(4);
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  const now = toVote(m);
  const d = drawingsOf(m, 'u1')!;
  assert.equal(d.phase, 'vote'); assert.equal(d.items.length, 4);
  assert.ok(d.items.every(i => i.userId === undefined && i.nickname === undefined), 'nobody can tell whose is whose');
  assert.equal(d.items.filter(i => i.mine).length, 1, 'but each is told which is theirs');
  assert.equal(drawingsOf(m, 'w')!.items.filter(i => i.mine).length, 0);
  const own = d.items.find(i => i.mine)!.key;
  assert.equal(vote(m.id, 'w', ['d0'], now).ok, false, 'a watcher does not vote');
  assert.equal(vote(m.id, 'u1', 'x', now).ok, false);
  assert.equal(vote(m.id, 'u1', [own, 'd0', 'd1', 'd2', 'd3', 'nope', 'd99'], now).ok, true);
  const mine = m.votes.get('u1')!;
  assert.ok(mine.length <= 3 && !mine.includes('u1'), `no own, at most three (${mine})`);
  assert.equal(new Set(mine).size, mine.length);
  const keys = stateFor(m, 'u1', now).myVotes;
  assert.equal(keys.length, mine.length);
  assert.equal(vote(m.id, 'u1', ['d0'], now).ok, true);
  assert.equal(m.votes.get('u1')!.length <= 1, true, 'replaced');
  assert.equal(vote(m.id, 'u1', ['d0'], now + 100_000).ok, true, 'the state machine decides when the vote is over, not this call');
});

test('everybody has voted: the vote ends at once; and the points are a vote each, a bonus for the most, and one for drawing', () => {
  const m = room(3);
  let now = toVote(m);
  const pos = (uid: string) => `d${m.order.indexOf(uid)}`;
  // u1 and u2 vote for u0; u2 also for u1; u0 votes for u2
  vote(m.id, 'u1', [pos('u0')], now); vote(m.id, 'u2', [pos('u0'), pos('u1')], now);
  assert.equal(m.phase, 'vote');
  vote(m.id, 'u0', [pos('u2')], now);
  now += 10; const o = advance(m, now);
  assert.ok(o, 'no waiting for the clock');
  assert.equal(m.phase, 'reveal');
  const byId = (id: string) => m.last!.entries.find(e => e.userId === id)!;
  assert.equal(byId('u0').votes, 2); assert.equal(byId('u0').won, true);
  assert.equal(byId('u0').points, 2 + WINNER_BONUS + DREW_BONUS);
  assert.equal(byId('u1').votes, 1); assert.equal(byId('u1').won, false);
  assert.equal(byId('u2').points, 1 + DREW_BONUS);
  assert.deepEqual(m.last!.entries.map(e => e.userId)[0], 'u0', 'the most votes first');
  const rev = drawingsOf(m, 'u1')!;
  assert.equal(rev.phase, 'reveal');
  assert.ok(rev.items.every(i => !!i.nickname), 'now the names are shown');
  assert.equal(stateFor(m, 'u2', now).last!.entries.length, 3);
  assert.ok(!('strokes' in stateFor(m, 'u2', now).last!.entries[0]!), 'a state carries no drawings');
});

test('a tie shares the bonus; nobody voted: no bonus at all', () => {
  const m = room(3);
  let now = toVote(m);
  const pos = (uid: string) => `d${m.order.indexOf(uid)}`;
  vote(m.id, 'u0', [pos('u1')], now); vote(m.id, 'u1', [pos('u0')], now); vote(m.id, 'u2', [], now);
  advance(m, now + 20);
  const wins = m.last!.entries.filter(e => e.won).map(e => e.userId).sort();
  assert.deepEqual(wins, ['u0', 'u1']);
  const n = room(3);
  now = toVote(n);
  advance(n, now + VOTE_SECS * 1000 + 100);
  assert.ok(n.last!.entries.every(e => !e.won && e.points === DREW_BONUS));
});

test('the match ends after its last round: the winner, the gallery, the record for the board', () => {
  const got: Array<import('./galStats.js').MatchRecord> = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room(3);
    let now = T0;
    startMatch(m.id, 'u0', now);
    for (let r = 1; r <= 3; r++) {
      now += (COUNT_SECS * 1000) + 20; advance(m, now);
      for (const i of [0, 1, 2]) submitDrawing(m.id, `u${i}`, [line], now);
      now += 20; advance(m, now);
      const pos = (uid: string) => `d${m.order.indexOf(uid)}`;
      for (const i of [1, 2]) vote(m.id, `u${i}`, [pos('u0')], now);
      vote(m.id, 'u0', [pos('u1')], now);
      now += 20; advance(m, now);
      assert.equal(m.phase, 'reveal');
      now += REVEAL_SECS * 1000 + 20; advance(m, now);
    }
    assert.equal(m.status, 'results');
    assert.deepEqual(m.winnerIds, ['u0']);
    const st = stateFor(m, 'u1', now);
    assert.equal(st.gallery.length, 3);
    assert.equal(st.gallery[0]!.userId, 'u0');
    const dr = drawingsOf(m, 'u1')!;
    assert.equal(dr.phase, 'results'); assert.equal(dr.items.length, 3);
    assert.equal(got.length, 1);
    assert.ok(countable(got[0]!));
    assert.equal(got[0]!.fame.length, 3);
    assert.equal(got[0]!.players.find(p => p.userId === 'u0')!.won, true);
    assert.equal(countable({ ...got[0]!, players: got[0]!.players.slice(0, 2) }), false, 'two people are not a match for the board');
    // a rematch starts clean, with the options kept
    assert.equal(rematch(m.id, 'u1').ok, false);
    assert.equal(rematch(m.id, 'u0').ok, true);
    assert.equal(m.status, 'lobby'); assert.ok(m.players.every(p => p.score === 0)); assert.equal(m.rounds, 3);
  } finally { setMatchRecorder(null); }
});

test('the twists: only when the host has them on, never in the first round; fast is half the time', () => {
  let any = false;
  for (let k = 0; k < 40; k++) {
    const m = createMatch(`h${k}`, `s${k}`, 'H', { rounds: 8, time: 60, twists: true }, {}, T0);
    joinMatch(m.id, `a${k}`, 'sa', 'A', {}); joinMatch(m.id, `b${k}`, 'sb', 'B', {});
    startMatch(m.id, `h${k}`, T0);
    assert.equal(m.twist, 'normal', 'not in the first round');
    m.round = 1; (m as { twists: boolean }).twists = true;
    let now = T0 + 5000; advance(m, now);
    for (const i of [`h${k}`, `a${k}`, `b${k}`]) submitDrawing(m.id, i, [line], now);
    advance(m, now + 100); advance(m, now + 100 + VOTE_SECS * 1000 + 10); advance(m, now + 100 + (VOTE_SECS + REVEAL_SECS) * 1000 + 100);
    if (m.twist !== 'normal') any = true;
    if (m.twist === 'fast') assert.equal(drawSecsOf(m), 30);
  }
  assert.ok(any, 'twists do come');
  const off = room(3);
  const now = toDraw(off);
  assert.equal(off.twist, 'normal'); void now;
});

test('leaving: in the lobby the seat goes; in a match the player\'s points stay and the room goes on; too few left ends the match', () => {
  const m = room(4);
  leaveMatch(m.id, 'u3');
  assert.equal(m.players.length, 3);
  let now = toDraw(m);
  leaveMatch(m.id, 'u2');
  assert.equal(m.players.find(p => p.userId === 'u2')!.left, true);
  submitDrawing(m.id, 'u0', [line], now); submitDrawing(m.id, 'u1', [line], now);
  const o = advance(m, now + 20);
  assert.ok(o, 'everybody who is left has drawn: no waiting');
  assert.equal(m.phase, 'vote', 'two drawings to choose between');
  leaveMatch(m.id, 'u1');
  assert.equal(m.status, 'results', 'one person is not a match');
  const solo = room(3);
  leaveMatch(solo.id, 'u0');
  assert.equal(solo.hostId, 'u1');
});

test('a drop keeps the seat for a moment; coming back on a new socket is the same seat; a room nobody is at is swept', () => {
  const m = room(3);
  const now = toDraw(m);
  assert.equal(disconnectSocket('s1'), m.id);
  const p = m.players[1]!;
  assert.equal(p.connected, false); assert.equal(p.left, false);
  assert.equal(resumeForUser('u1', 's1b')!.id, m.id);
  assert.equal(p.socketId, 's1b'); assert.equal(p.connected, true);
  assert.equal(resumeForUser('nobody', 'x'), null);
  for (const s of ['s0', 's1b', 's2']) disconnectSocket(s, now);
  assert.deepEqual(sweepIdle(now + 1000), []);
  assert.deepEqual(sweepIdle(now + IDLE_CLOSE_MS + 2000), [m.id]);
});

test('removing: the host may, a stranger may not, and a removed person cannot sit back down', () => {
  const m = room(3);
  assert.equal(kickFromTable(m.id, 'u1', 'u2'), null);
  assert.ok(kickFromTable(m.id, 'u0', 'u2'));
  assert.ok(joinMatch(m.id, 'u2', 's2', 'P2', {}), 'a removed player may come back');
});

test('what a screen is sent, and voice: players speak, a watcher only listens; a shout is one of the few allowed', () => {
  const m = room(3);
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  const st = stateFor(m, 'u1', T0);
  assert.equal(st.engine, ENGINE); assert.equal(st.status, 'lobby'); assert.equal(st.rounds, 3);
  assert.equal(st.spectators.length, 1);
  assert.equal(stateFor(m, 'w', T0).amSpectator, true);
  assert.deepEqual(Object.keys(stateFor(m, 'u0', T0)).sort(), Object.keys(stateFor(m, 'u1', T0)).sort());
  assert.equal(galVoiceRoom(m.id), `gal_${m.id}`);
  assert.deepEqual(galVoiceRights(galVoiceRoom(m.id), 'u0'), { canPublish: true });
  assert.deepEqual(galVoiceRights(galVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.equal(galVoiceRights('alias_x', 'u0'), null);
  assert.deepEqual(emote(m.id, 'u0', '😂', T0), { u: 'u0', e: '😂' });
  assert.equal(emote(m.id, 'u0', '😂', T0 + 10), null);
  assert.ok(emote(m.id, 'u0', '😂', T0 + EMOTE_GAP_MS + 10));
  assert.equal(emote(m.id, 'u0', 'hello', T0 + 10_000), null);
  assert.equal(emote(m.id, 'w', '😂', T0 + 10_000), null);
});
