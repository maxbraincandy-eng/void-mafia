/**
 * გატეხილი ტელეფონი — the room, the chains, the steps and the laughs, as the server keeps them.
 *
 *   npx tsx --test src/services/telTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, leaveMatch, kickFromTable, startMatch, advance, setOptions, submit, hostNext, laugh, rematch, stateFor, chainsOf,
  taskOf, chainIndexOf, kindOf, cleanText, disconnectSocket, resumeForUser, sweepIdle, listMatches, telVoiceRights, telVoiceRoom, setMatchRecorder, emote, startBlock,
  _reset, MAX_PLAYERS, MIN_PLAYERS, COUNT_SECS, WRITE_SECS, SHOW_TEXT_SECS, SHOW_DRAW_SECS, END_CHAIN_SECS, ENGINE, EMOTE_GAP_MS, IDLE_CLOSE_MS, MAX_TEXT, type TelMatch,
} from './telService.js';
import { countable } from './telStats.js';

beforeEach(() => _reset());
const T0 = 1_800_000_000_000;
const line = { c: 2, w: 1, p: [10, 10, 200, 200, 300, 100] };
const room = (n = 4, steps = 4): TelMatch => {
  const m = createMatch('u0', 's0', 'Host', { steps, time: 45 }, {}, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {});
  return m;
};
/** Everybody hands in the right kind of thing for the step, then the room moves on. */
function doStep(m: TelMatch, now: number, who: number[] = m.players.map((_, i) => i)): number {
  for (const i of who) {
    const r = kindOf(m.step) === 'text' ? submit(m.id, `u${i}`, { text: `s${m.step} by ${i}` }, now) : submit(m.id, `u${i}`, { strokes: [line] }, now);
    assert.equal(r.ok, true, `${i} at step ${m.step}`);
  }
  advance(m, now + 10);
  return now + 20;
}
function toActing(m: TelMatch): number { startMatch(m.id, 'u0', T0); const now = T0 + COUNT_SECS * 1000 + 10; advance(m, now); assert.equal(m.phase, 'act'); return now; }

test('a room: the host first, then up to twelve; once it has begun nobody else sits down, but anybody may watch', () => {
  const m = room(1);
  assert.equal(m.maxPlayers, MAX_PLAYERS);
  for (let i = 1; i < MAX_PLAYERS; i++) assert.ok(joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {}));
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late', {}), null);
  assert.equal(listMatches().length, 0);
  leaveMatch(m.id, 'u11');
  assert.equal(listMatches().length, 1);
  startMatch(m.id, 'u0', T0);
  assert.equal(joinMatch(m.id, 'x', 'sx', 'X', {}), null);
  assert.ok(spectateMatch(m.id, 'w', 'sw', 'W', {}));
});

test('the host chooses the steps and the drawing time; only the host, only from the lobby, only what is on offer; four at least', () => {
  const m = room(3);
  assert.match(startBlock(m)!, new RegExp(String(MIN_PLAYERS)));
  assert.equal(startMatch(m.id, 'u0', T0).ok, false);
  joinMatch(m.id, 'u3', 's3', 'P3', {});
  assert.equal(setOptions(m.id, 'u0', { steps: 8, time: 90 }).ok, true);
  assert.deepEqual([m.steps, m.drawSecs], [8, 90]);
  assert.equal(setOptions(m.id, 'u1', { steps: 4 }).ok, false);
  assert.equal(setOptions(m.id, 'u0', { steps: 5 }).ok, false);
  assert.equal(setOptions(m.id, 'u0', { time: 10 }).ok, false);
  assert.equal(startMatch(m.id, 'u1', T0).ok, false, 'not the host');
  assert.equal(startMatch(m.id, 'u0', T0).ok, true);
  assert.equal(m.totalSteps, 4, 'never more steps than people, so that nobody gets a chain twice');
  assert.equal(setOptions(m.id, 'u0', { steps: 4 }).ok, false);
});

test('a phrase, then a drawing, then a sentence…: the kinds alternate; each player starts a chain and is passed the next one at every step', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(kindOf), ['text', 'draw', 'text', 'draw', 'text']);
  const m = room(4, 4);
  const now = toActing(m);
  assert.deepEqual(m.order, ['u0', 'u1', 'u2', 'u3']);
  assert.equal(chainIndexOf(m, 'u1', 1), 1);
  assert.equal(chainIndexOf(m, 'u1', 2), 2);
  assert.equal(chainIndexOf(m, 'u3', 2), 0);
  // at step one nobody is given anything
  assert.equal(taskOf(m, 'u0')!.text, '');
  let t = doStep(m, now);
  assert.equal(m.step, 2);
  assert.equal(m.phase, 'act');
  // at step two u1 draws what u0 wrote? no: u1 works on chain 2, which u2 began — it is handed that phrase and nothing else
  const task = taskOf(m, 'u1')!;
  assert.equal(task.kind, 'draw');
  assert.equal(task.text, 's1 by 2');
  assert.equal(task.strokes.length, 0);
  t = doStep(m, t);
  const task3 = taskOf(m, 'u1')!;
  assert.equal(task3.kind, 'text');
  assert.equal(task3.strokes.length, 1, 'a drawing to describe');
  assert.equal(task3.text, '');
  assert.equal(taskOf(m, 'nobody'), null);
  // every chain has had one entry from each of the players who had it
  for (const c of m.chains) assert.equal(c.entries.length, 2);
  assert.equal(new Set(m.chains[0]!.entries.map(e => e.userId)).size, 2);
});

test('nobody ever sees a chain they have not worked on: the state carries only their own task', () => {
  const m = room(4, 4);
  const now = toActing(m);
  doStep(m, now);
  const st0 = stateFor(m, 'u0', now + 100);
  const st1 = stateFor(m, 'u1', now + 100);
  assert.notEqual(st0.task!.text, st1.task!.text);
  assert.equal(stateFor(m, 'w', now).task, null);
  assert.equal(chainsOf(m), null, 'no chains before the reveal');
  assert.ok(!JSON.stringify(st0).includes(st1.task!.text), 'the state has no other chain in it');
});

test('what is handed in: a phrase is cleaned, a drawing is cleaned, and the wrong kind of thing is not a drawing', () => {
  assert.equal(cleanText('  hello   <b>world</b>\n\t!  '), 'hello b world /b !');
  assert.equal(cleanText('x'.repeat(500)).length, MAX_TEXT);
  assert.equal(cleanText(42), '');
  const m = room(4, 4);
  const now = toActing(m);
  assert.equal(submit(m.id, 'stranger', { text: 'a' }, now).ok, false);
  assert.equal(submit(m.id, 'u0', { text: 'a phrase' }, now).ok, true);
  assert.equal(submit(m.id, 'u0', { text: 'another' }, now + 500).ok, true, 'a second replaces the first');
  assert.equal(m.pending.get('u0')!.text, 'another');
  assert.equal(stateFor(m, 'u1', now).players.find(p => p.userId === 'u0')!.done, true);
  assert.equal(submit(m.id, 'u1', { text: 'late' }, now + 600_000).ok, false, 'too late');
  doStep(m, now, [1, 2, 3]);
  assert.equal(submit(m.id, 'u0', { text: 'in words' }, now + 100).ok, false, 'a drawing is wanted now; strokes are not text');
  assert.equal(submit(m.id, 'u0', { strokes: 'junk' }, now + 100).ok, false);
  assert.equal(submit(m.id, 'u0', { strokes: [line] }, now + 100).ok, true);
});

test('somebody who hands in nothing is filled in by the room: a phrase for a phrase, an empty sheet for a drawing, and the match goes on', () => {
  const m = room(4, 4);
  const now = toActing(m);
  advance(m, now + 1000);
  assert.equal(m.phase, 'act', 'nobody has handed in; it waits for the clock');
  advance(m, now + (WRITE_SECS + 5) * 1000 + 3000);
  assert.equal(m.step, 2);
  assert.ok(m.chains.every(c => c.entries.length === 1 && c.entries[0]!.kind === 'text' && c.entries[0]!.text.length > 0), 'a phrase was found for everybody');
  doStep(m, now + 80_000, [0, 1, 2]);
  advance(m, now + 80_000 + 60_000);
  assert.ok(m.chains.some(c => c.entries[1]!.strokes.length === 0), 'an empty sheet for the one who drew nothing');
});

test('a player who leaves has their places filled in; one who is left alone ends the match', () => {
  const m = room(5, 4);
  const now = toActing(m);
  leaveMatch(m.id, 'u4');
  assert.equal(m.players.find(p => p.userId === 'u4')!.left, true);
  const t = doStep(m, now, [0, 1, 2, 3]);
  assert.equal(m.step, 2, 'everybody who is left has handed in: no waiting');
  assert.equal(m.chains.length, 5, 'the chain of the one who left goes on');
  void t;
  const lonely = room(4, 4);
  toActing(lonely);
  leaveMatch(lonely.id, 'u1'); leaveMatch(lonely.id, 'u2'); leaveMatch(lonely.id, 'u3');
  assert.equal(lonely.status, 'results');
});

test('the reveal: every chain from its first phrase to its last, one entry at a time, with time to laugh at the end; the host may hurry it', () => {
  const m = room(4, 4);
  let now = toActing(m);
  for (let s = 1; s <= 4; s++) now = doStep(m, now);
  assert.equal(m.phase, 'reveal');
  assert.deepEqual([m.ri, m.ei], [0, 1]);
  const all = chainsOf(m)!;
  assert.equal(all.final, false); assert.equal(all.chains.length, 4);
  assert.equal(all.chains[0]!.entries.length, 4);
  assert.deepEqual(all.chains[0]!.entries.map(e => e.kind), ['text', 'draw', 'text', 'draw']);
  assert.equal(advance(m, now + 100), null);
  now += SHOW_TEXT_SECS * 1000 + 100; advance(m, now);
  assert.deepEqual([m.ri, m.ei], [0, 2]);
  now += SHOW_DRAW_SECS * 1000 + 100; advance(m, now);
  assert.equal(m.ei, 3);
  now += SHOW_TEXT_SECS * 1000 + 100; advance(m, now);
  now += SHOW_DRAW_SECS * 1000 + 100; advance(m, now);
  assert.equal(m.ei, 5, 'all four are shown, and then there is time to laugh');
  now += END_CHAIN_SECS * 1000 + 100; advance(m, now);
  assert.deepEqual([m.ri, m.ei], [1, 1], 'the next chain begins');
  assert.equal(hostNext(m.id, 'u1', 'chain', now).ok, false, 'not the host');
  assert.equal(hostNext(m.id, 'u0', 'chain', now).ok, true);
  advance(m, now + 10);
  assert.deepEqual([m.ri, m.ei], [2, 1], 'the host skipped the rest of that chain');
  assert.equal(hostNext(m.id, 'u0', 'entry', now).ok, true);
  advance(m, now + 20);
  assert.equal(m.ei, 2, 'and hurried one entry');
  assert.equal(stateFor(m, 'u0', now).chainCount, 4);
});

test('laughs: at an entry that is on the screen, never one\'s own, once each (a second tap takes it back); they are the points', () => {
  const m = room(4, 4);
  let now = toActing(m);
  for (let s = 1; s <= 4; s++) now = doStep(m, now);
  const author = m.chains[0]!.entries[0]!.userId;
  assert.equal(laugh(m.id, 'w', 0).ok, false, 'a watcher does not laugh');
  assert.equal(laugh(m.id, 'u1', 3).ok, false, 'not shown yet');
  assert.equal(laugh(m.id, 'u1', 99).ok, false);
  assert.equal(laugh(m.id, author, 0).ok, false, 'not at one\'s own');
  const other = ['u0', 'u1', 'u2', 'u3'].filter(u => u !== author);
  assert.equal(laugh(m.id, other[0]!, 0).ok, true);
  assert.equal(laugh(m.id, other[1]!, 0).ok, true);
  assert.deepEqual(stateFor(m, other[0]!, now).laughs[0], 2);
  assert.deepEqual(stateFor(m, other[0]!, now).myLaughs, [0]);
  assert.equal(m.players.find(p => p.userId === author)!.score, 2);
  assert.equal(laugh(m.id, other[1]!, 0).ok, true);
  assert.equal(m.players.find(p => p.userId === author)!.score, 1, 'taken back');
});

test('the end: the one whose entries got most laughs wins; the whole of every chain is there to look at; and the record goes to the board', () => {
  const got: Array<import('./telStats.js').MatchRecord> = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room(4, 4);
    let now = toActing(m);
    for (let s = 1; s <= 4; s++) now = doStep(m, now);
    // laugh at everything by u1's entries on the first chain it is in
    for (let guard = 0; guard < 40 && m.status === 'play'; guard++) {
      const c = m.chains[m.ri]!;
      for (let e = 0; e < Math.min(m.ei, c.entries.length); e++) {
        if (c.entries[e]!.userId === 'u1') for (const v of ['u0', 'u2', 'u3']) laugh(m.id, v, e);
      }
      now += 8000; advance(m, now);
    }
    assert.equal(m.status, 'results');
    assert.deepEqual(m.winnerIds, ['u1']);
    assert.ok(m.players.find(p => p.userId === 'u1')!.score >= 3);
    const end = chainsOf(m)!;
    assert.equal(end.final, true);
    assert.ok(end.chains[0]!.entries.some(e => e.laughs > 0) || end.chains.some(c => c.entries.some(e => e.laughs > 0)));
    assert.equal(got.length, 1);
    assert.ok(countable(got[0]!));
    assert.ok(got[0]!.fame && got[0]!.fame.laughs > 0);
    assert.equal(countable({ ...got[0]!, players: got[0]!.players.slice(0, 3) }), false, 'three people are not a match for the board');
    assert.equal(rematch(m.id, 'u1').ok, false);
    assert.equal(rematch(m.id, 'u0').ok, true);
    assert.equal(m.status, 'lobby'); assert.equal(m.steps, 4); assert.ok(m.players.every(p => p.score === 0));
  } finally { setMatchRecorder(null); }
});

test('a drop keeps the seat; coming back on a new socket is the same seat; a room nobody is at is swept; removal works', () => {
  const m = room(4, 4);
  const now = toActing(m);
  assert.equal(disconnectSocket('s1'), m.id);
  assert.equal(resumeForUser('u1', 's1b')!.id, m.id);
  assert.equal(m.players[1]!.socketId, 's1b');
  assert.equal(resumeForUser('nobody', 'x'), null);
  assert.equal(kickFromTable(m.id, 'u1', 'u2'), null);
  for (const s of ['s0', 's1b', 's2', 's3']) disconnectSocket(s, now);
  assert.deepEqual(sweepIdle(now + 1000), []);
  assert.deepEqual(sweepIdle(now + IDLE_CLOSE_MS + 2000), [m.id]);
  const k = room(4, 4);
  assert.ok(kickFromTable(k.id, 'u0', 'u3'));
  assert.ok(joinMatch(k.id, 'u3', 's3', 'P3', {}), 'a removed player may come back');
});

test('what a screen is sent, voice and shouts', () => {
  const m = room(4, 4);
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  const st = stateFor(m, 'u1', T0);
  assert.equal(st.engine, ENGINE); assert.equal(st.status, 'lobby'); assert.equal(st.steps, 4);
  assert.equal(stateFor(m, 'w', T0).amSpectator, true);
  assert.deepEqual(Object.keys(stateFor(m, 'u0', T0)).sort(), Object.keys(stateFor(m, 'u1', T0)).sort());
  assert.equal(telVoiceRoom(m.id), `tel_${m.id}`);
  assert.deepEqual(telVoiceRights(telVoiceRoom(m.id), 'u0'), { canPublish: true });
  assert.deepEqual(telVoiceRights(telVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.equal(telVoiceRights('gal_x', 'u0'), null);
  assert.deepEqual(emote(m.id, 'u0', '😂', T0), { u: 'u0', e: '😂' });
  assert.equal(emote(m.id, 'u0', '😂', T0 + 10), null);
  assert.ok(emote(m.id, 'u0', '😂', T0 + EMOTE_GAP_MS + 10));
});
