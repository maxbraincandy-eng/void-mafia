/**
 * ბადის დერბი — the room and the round, as the server keeps them (no sockets, no database).
 *
 * What matters here is what a phone is and is not allowed to say: it says where and when it threw, and what that comes
 * to is worked out here — so a phone cannot make a score up, throw before the round, from the future, faster than the
 * arm allows, or claim again what was already heard. And what a room does about people: who may sit, who is beaten by
 * whom, what is kept when somebody walks out.
 *
 *   npx tsx --test src/services/tokoTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';

import {
  createMatch, joinMatch, spectateMatch, leaveMatch, leaveSpectator, kickFromTable, transferHost, startMatch, applyCasts, finalize, rematch,
  allFinished, closesAt, live, stateFor, resumeInfo, emote, resumeForUser, disconnectSocket, listMatches, listWatchable, tableOf, getMatch, getMatchByCode,
  soloStart, soloFinish, dailySeed, dayKey, tokoVoiceRights, tokoVoiceRoom, parseCasts, _reset,
  COUNTDOWN_MS, GRACE_MS, MAX_CASTS_PER_MESSAGE, MIN_MSG_GAP_MS, CLOCK_SLACK_MS, MIN_PLAYED_THROWS, SOLO_COUNTDOWN_MS, MAX_PLAYERS, EMOTE_GAP_MS, ENGINE,
} from './tokoService.js';
import { ROUND_MS, FLIGHT_MS, COOLDOWN_MS, buildSchedule, posOf, simulate, Run, type Cast } from './derbyCore.js';

beforeEach(() => _reset());

const T0 = 1_800_000_000_000;

/** Throws at whatever the lake offers, one every `gap` ms from `from` to `until`: a made-up player, and the casts as a phone would send them. */
function player(seed: number, gap = 700, from = 600, until = ROUND_MS - FLIGHT_MS): Cast[] {
  const run = new Run(seed);
  const casts: Cast[] = [];
  for (let t = from; t < until; t += gap) {
    const inLake = (x: (typeof run.schedule.swimmers)[number]) => { const q = posOf(x, t + FLIGHT_MS); return !!q && q.x > 20 && q.x < 580; };
    const s = run.schedule.swimmers.find(x => x.t0 <= t + FLIGHT_MS && !run.gone.has(x.id) && KINDS_GOOD.has(x.kind) && inLake(x));
    const p = s ? posOf(s, t + FLIGHT_MS)! : { x: 300, y: 400 };
    const th = run.throwNet(t, p.x, p.y);
    if (th) casts.push({ t: th.t, x: th.x, y: th.y });
  }
  return casts;
}
const KINDS_GOOD = new Set(['sprat', 'red', 'trout', 'carp', 'golden', 'catfish']);
const wire = (casts: Cast[]) => casts.map(c => [c.t, c.x, c.y]);
/** The phone's last word: all it has not yet sent, in messages of the size allowed, each asking where it got to. */
function sayDone(id: string, user: string, casts: Cast[], now: number, from = 0) {
  let have = from, last;
  do {
    last = applyCasts(id, user, have, wire(casts.slice(have)), now, true);
    if (!last || last.have === have) break;
    have = last.have;
  } while (have < casts.length);
  return last;
}

/** A room of two on a round that has begun at T0 (its lake t = 0 is T0 + COUNTDOWN_MS). */
function twoInARound(seed = 4242) {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  startMatch(m.id, 'alice', T0, seed);
  return { m, t0: T0 + COUNTDOWN_MS };
}

test('a room: the host first, then up to six; a duel holds two; once it has begun nobody else sits down', () => {
  const m = createMatch('h', 'sh', 'Host', {}, {}, true);
  assert.equal(m.maxPlayers, MAX_PLAYERS);
  for (let i = 1; i < MAX_PLAYERS; i++) assert.ok(joinMatch(m.id, `p${i}`, `s${i}`, `P${i}`, {}, true));
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late', {}, true), null, 'a seventh sat down');
  assert.equal(listMatches().length, 0, 'a full room is offered as one to join');
  const d = createMatch('d1', 'sd1', 'Duellist', { duel: true }, {}, true);
  assert.equal(d.maxPlayers, 2);
  assert.ok(joinMatch(d.id, 'd2', 'sd2', 'Rival', {}, true));
  assert.equal(joinMatch(d.id, 'd3', 'sd3', 'Third', {}, true), null, 'a duel held three');
  const e = createMatch('e1', 'se1', 'E1', {}, {}, true);
  assert.equal(listMatches().filter(x => x.id === e.id).length, 1);
  joinMatch(e.id, 'e2', 'se2', 'E2', {}, true);
  startMatch(e.id, 'e1', T0, 5);
  assert.equal(joinMatch(e.id, 'e3', 'se3', 'E3', {}, true), null, 'somebody sat down in a round that had begun');
  assert.equal(listMatches().filter(x => x.id === e.id).length, 0, 'a room in its round is offered as one to join');
  // somebody already in it is simply back on a new socket
  const back = joinMatch(e.id, 'e2', 'se2b', 'E2', {}, true);
  assert.ok(back && !back.isNew && getMatch(e.id)!.players.find(p => p.userId === 'e2')!.socketId === 'se2b');
});

test('the round: only the host starts it, with two who are there; the seed is a secret until then; every player gets their own count', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  assert.equal(startMatch(m.id, 'alice', T0, 1), null, 'a room of one began');
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  assert.equal(stateFor(m, 'alice').seed, null, 'the lake was shown in the lobby');
  assert.equal(startMatch(m.id, 'bob', T0, 1), null, 'a player who is not the host began it');
  const s = startMatch(m.id, 'alice', T0, 77)!;
  assert.equal(s.status, 'round');
  assert.equal(s.startAt, T0 + COUNTDOWN_MS);
  assert.equal(stateFor(s, 'bob').seed, 77);
  assert.equal(stateFor(s, 'bob').startAt, T0 + COUNTDOWN_MS);
  assert.equal(stateFor(s, 'bob').engine, ENGINE);
  assert.ok(s.players.every(p => p.run && p.run.seed === 77 && p.run !== s.players[0]!.run || p === s.players[0]));
  assert.equal(startMatch(m.id, 'alice', T0 + 1, 2), null, 'a round began twice');
});

test('throws are played on the lake as a phone would have played them: what they come to is the score, and it is the same as the phone\'s', () => {
  const { m, t0 } = twoInARound();
  const casts = player(4242);
  assert.ok(casts.length > 60);
  // sent in pieces, as they will be, each a moment after its last throw
  let have = 0;
  for (let i = 0; i < casts.length; i += 9) {
    const piece = casts.slice(i, i + 9);
    const r = applyCasts(m.id, 'alice', have, wire(piece), t0 + piece[piece.length - 1]!.t + 100)!;
    assert.ok(r, `a message was turned away at piece ${i}`);
    have = r.have;
  }
  assert.equal(have, casts.length);
  const mine = m.players.find(p => p.userId === 'alice')!;
  assert.deepEqual({ ...mine.run!.tally(), refused: 0 }, { ...simulate(4242, casts), refused: 0 });
  assert.equal(mine.casts.length, casts.length);
  assert.equal(live(m).find(r => r.u === 'alice')!.s, mine.run!.score);
  assert.equal(live(m).find(r => r.u === 'bob')!.s, 0);
});

test('what a phone may not do: throw before the round, from the future, faster than the arm, again what was heard, or after the end', () => {
  const { m, t0 } = twoInARound();
  const one = [[1000, 300, 400]];
  assert.equal(applyCasts(m.id, 'alice', 0, one, t0 - 2000), null, 'a throw before the round was heard');
  // from the future: the clock says the round is only 500 ms old
  const r1 = applyCasts(m.id, 'alice', 0, [[500 + CLOCK_SLACK_MS + 5000, 300, 400], [1200, 300, 400]], t0 + 500)!;
  assert.equal(r1.fresh.length, 1, 'a throw from the future was played, or the one after it was lost');
  assert.equal(r1.fresh[0]!.t, 1200);
  // the same again: skipped, not played twice
  const r2 = applyCasts(m.id, 'alice', 0, [[500 + CLOCK_SLACK_MS + 5000, 300, 400], [1200, 300, 400]], t0 + 2000)!;
  assert.equal(r2.fresh.length, 0);
  assert.equal(r2.have, 2);
  // faster than the arm: the net before its time does not happen
  const r3 = applyCasts(m.id, 'alice', 2, [[1200 + COOLDOWN_MS - 5, 300, 400]], t0 + 3000)!;
  assert.equal(r3.fresh.length, 0);
  assert.equal(r3.have, 3, 'the refused throw was not counted as heard, so the phone would send it again for ever');
  // a gap: the phone is ahead of what was heard — told where to start again, nothing played
  const r4 = applyCasts(m.id, 'alice', 9, [[2500, 300, 400]], t0 + 4000)!;
  assert.deepEqual({ have: r4.have, n: r4.fresh.length }, { have: 3, n: 0 });
  // not more often than every MIN_MSG_GAP_MS
  assert.ok(applyCasts(m.id, 'alice', 3, [], t0 + 5000));
  assert.equal(applyCasts(m.id, 'alice', 3, [[2600, 300, 400]], t0 + 5000 + MIN_MSG_GAP_MS - 1), null);
  assert.ok(applyCasts(m.id, 'alice', 3, [[2600, 300, 400]], t0 + 5000 + MIN_MSG_GAP_MS));
  // garbage is read as nothing
  assert.ok(applyCasts(m.id, 'alice', 4, [['x', 1, 2], null, [NaN, 1, 1], [3000, 1e9, 5], { t: 3100, x: 50, y: 60 }], t0 + 6000));
  // somebody who is not in the round, and after its end
  assert.equal(applyCasts(m.id, 'nobody', 0, one, t0 + 1000), null);
  assert.equal(applyCasts(m.id, 'alice', 0, one, closesAt(m) + 1), null);
  assert.equal(applyCasts('no-such-room', 'alice', 0, one, t0 + 1000), null);
});

test('a final message that was cut short is not the last word: the rest is sent when the phone is told where it got to', () => {
  const { m, t0 } = twoInARound(7);
  const casts = player(7);
  assert.ok(casts.length > MAX_CASTS_PER_MESSAGE);
  const first = applyCasts(m.id, 'alice', 0, wire(casts), t0 + ROUND_MS + 100, true)!;
  assert.equal(first.have, MAX_CASTS_PER_MESSAGE, 'a message held more than it should');
  assert.equal(first.finished, false, 'the player was finished with throws still unheard');
  const rest = applyCasts(m.id, 'alice', first.have, wire(casts.slice(first.have)), t0 + ROUND_MS + 120, true)!;
  assert.equal(rest.have, casts.length);
  assert.equal(rest.finished, true);
  assert.equal(m.players.find(p => p.userId === 'alice')!.run!.score, simulate(7, casts).score);
});

test('the end: the host\'s clock closes it; everyone saying they are done closes it sooner; whoever has not said anything keeps what they made', () => {
  const { m, t0 } = twoInARound(99);
  const a = player(99);
  const b = player(99, 900);
  sayDone(m.id, 'alice', a, t0 + ROUND_MS + 100);
  assert.equal(allFinished(m), false, 'the round was over with Bob still playing');
  sayDone(m.id, 'bob', b, t0 + ROUND_MS + 200);
  assert.equal(allFinished(m), true);
  const done = finalize(m.id)!;
  assert.equal(done.match.status, 'results');
  const [first, second] = done.match.results!;
  assert.ok(first!.score >= second!.score && first!.rank === 1 && second!.rank === 2);
  assert.equal(first!.won, true);
  assert.equal(first!.podium, 1);
  assert.equal(second!.podium, 2);
  assert.equal(second!.won, false);
  assert.equal(finalize(m.id), null, 'a round was closed twice');
  assert.equal(done.awards.length, 2);
  assert.ok(done.awards.every(x => x.room && x.seed === 99 && x.casts.length > 50));
  // after the end, a late throw is not heard
  assert.equal(applyCasts(m.id, 'alice', 0, [[1, 1, 1]], t0 + 1000), null);
});

test('a win needs somebody to beat: a room where one only sat does not give the other a win, a medal, or a record of "room"', () => {
  const { m, t0 } = twoInARound(5);
  sayDone(m.id, 'alice', player(5), t0 + ROUND_MS + 100);
  // Bob throws six nets — fewer than a hand
  const few = player(5).slice(0, MIN_PLAYED_THROWS - 2);
  sayDone(m.id, 'bob', few, t0 + ROUND_MS + 150);
  const done = finalize(m.id)!;
  const alice = done.match.results!.find(r => r.userId === 'alice')!;
  const bob = done.match.results!.find(r => r.userId === 'bob')!;
  assert.equal(alice.played, true);
  assert.equal(bob.played, false);
  assert.equal(alice.won, false, 'a win against somebody who did not play');
  assert.equal(alice.podium, 0);
  assert.equal(done.awards.length, 1, 'somebody who did not play had the round written down');
  assert.equal(done.awards[0]!.userId, 'alice');
  assert.equal(done.awards[0]!.room, false);
});

test('a guest plays and is ranked, and nothing is written down for them', () => {
  const m = createMatch('g1', 's1', 'Guest', {}, {}, false);
  joinMatch(m.id, 'u2', 's2', 'User', {}, true);
  startMatch(m.id, 'g1', T0, 8);
  const t0 = T0 + COUNTDOWN_MS;
  sayDone(m.id, 'g1', player(8), t0 + ROUND_MS + 100);
  sayDone(m.id, 'u2', player(8, 800), t0 + ROUND_MS + 100);
  const done = finalize(m.id)!;
  assert.equal(done.match.results!.length, 2);
  assert.deepEqual(done.awards.map(a => a.userId), ['u2']);
});

test('walking out in the middle of a round: the score stays on the board, the host passes on, and a room with nobody left is over', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  joinMatch(m.id, 'cat', 's3', 'Cat', {}, true);
  startMatch(m.id, 'alice', T0, 12);
  const t0 = T0 + COUNTDOWN_MS;
  applyCasts(m.id, 'alice', 0, wire(player(12, 700, 600, 30_000)), t0 + 31_000);
  const mid = leaveMatch(m.id, 'alice')!;
  assert.ok(mid, 'the room ended when the host left');
  assert.equal(mid.hostId === 'alice', false, 'the host did not pass on');
  assert.ok(mid.players.find(p => p.userId === 'alice')!.left);
  assert.equal(tableOf('alice'), null, 'a person who left is still at the table');
  assert.equal(applyCasts(m.id, 'alice', 99, [[40_000, 1, 1]], t0 + 41_000), null, 'somebody who had gone could still throw');
  sayDone(m.id, 'bob', player(12), t0 + ROUND_MS + 100);
  sayDone(m.id, 'cat', player(12, 800), t0 + ROUND_MS + 100);
  const done = finalize(m.id)!;
  const alice = done.match.results!.find(r => r.userId === 'alice')!;
  assert.ok(alice.score > 0 && alice.left, 'what the leaver had made was lost, or they were not marked as gone');
  // everyone else goes: the room is over
  leaveMatch(m.id, 'bob');
  assert.equal(leaveMatch(m.id, 'cat'), null);
  assert.equal(getMatch(m.id), null);
});

test('from the results the host opens the lobby again for whoever is there; those who left are not asked back', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  joinMatch(m.id, 'cat', 's3', 'Cat', {}, true);
  startMatch(m.id, 'alice', T0, 3);
  const t0 = T0 + COUNTDOWN_MS;
  leaveMatch(m.id, 'cat');
  for (const u of ['alice', 'bob']) applyCasts(m.id, u, 0, wire(player(3)), t0 + ROUND_MS + 100, true);
  assert.equal(rematch(m.id, 'alice'), null, 'a rematch before the results');
  finalize(m.id);
  assert.equal(rematch(m.id, 'bob'), null, 'a player who is not the host reopened it');
  const again = rematch(m.id, 'alice')!;
  assert.equal(again.status, 'lobby');
  assert.deepEqual(again.players.map(p => p.userId).sort(), ['alice', 'bob']);
  assert.ok(again.players.every(p => p.run === null && p.casts.length === 0 && p.received === 0 && !p.finished));
  assert.equal(stateFor(again, 'bob').seed, null);
  assert.equal(again.results, null);
  // and a second round, with a new lake
  const second = startMatch(m.id, 'alice', T0 + 200_000, 4)!;
  assert.equal(second.round, 2);
  assert.equal(second.seed, 4);
});

test('watching: any room with somebody in it, in any state; a watcher is not a player and cannot throw; kicked, they stay out', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  const w = spectateMatch(m.id, 'eye', 'se', 'Eye', {})!;
  assert.ok(w.isNew);
  assert.equal(stateFor(m, 'eye').amSpectator, true);
  assert.equal(stateFor(m, 'alice').spectators.length, 1);
  assert.equal(listWatchable().find(x => x.id === m.id)!.spectatorCount, 1);
  startMatch(m.id, 'alice', T0, 6);
  assert.ok(spectateMatch(m.id, 'eye2', 'se2', 'Eye2', {}), 'a round in progress could not be watched');
  assert.equal(applyCasts(m.id, 'eye', 0, [[1000, 1, 1]], T0 + COUNTDOWN_MS + 2000), null, 'a watcher threw a net');
  assert.equal(emote(m.id, 'eye', '🔥', T0), null, 'a watcher shouted');
  // alice removes the first watcher; he cannot come back
  assert.ok(kickFromTable(m.id, 'alice', 'eye'));
  assert.equal(spectateMatch(m.id, 'eye', 'se', 'Eye', {}), null);
  assert.equal(joinMatch(m.id, 'eye', 'se', 'Eye', {}, true), null);
  // a player who asks to watch their own room is back at their seat
  const own = spectateMatch(m.id, 'bob', 's2b', 'Bob', {})!;
  assert.equal(own.isNew, false);
  assert.equal(leaveSpectator(m.id, 'eye2')!.spectators.length, 0);
});

test('hand-over and removal are the host\'s; nobody else can', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  joinMatch(m.id, 'cat', 's3', 'Cat', {}, true);
  assert.equal(kickFromTable(m.id, 'bob', 'cat'), null, 'a player removed another');
  assert.equal(transferHost(m.id, 'bob', 'bob'), null);
  assert.ok(transferHost(m.id, 'alice', 'bob'));
  assert.equal(getMatch(m.id)!.hostId, 'bob');
  const k = kickFromTable(m.id, 'bob', 'cat')!;
  assert.equal(k.target.userId, 'cat');
  assert.equal(getMatch(m.id)!.players.some(p => p.userId === 'cat'), false);
  assert.equal(joinMatch(m.id, 'cat', 's3', 'Cat', {}, true), null, 'the one who was removed sat down again');
});

test('a shout: from a player, one of a few, not more than once in a while', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  assert.deepEqual(emote(m.id, 'alice', '🔥', T0), { u: 'alice', e: '🔥' });
  assert.equal(emote(m.id, 'alice', '👍🏻', T0 + EMOTE_GAP_MS + 1), null, 'a made-up emoji was relayed');
  assert.equal(emote(m.id, 'alice', 12 as unknown as string, T0 + EMOTE_GAP_MS + 1), null);
  assert.equal(emote(m.id, 'alice', '😂', T0 + 100), null, 'two shouts in a row');
  assert.ok(emote(m.id, 'alice', '😂', T0 + EMOTE_GAP_MS + 2));
  assert.ok(emote(m.id, 'bob', '👑', T0 + 100), 'one player\'s shout held up another\'s');
});

test('back after a drop: the same seat; in a round the seat is kept and the room no longer waits; in the lobby a drop is leaving', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  joinMatch(m.id, 'cat', 's3', 'Cat', {}, true);
  assert.equal(disconnectSocket('s3'), m.id);
  assert.equal(getMatch(m.id)!.players.length, 2, 'a dropped phone kept its seat in the lobby');
  startMatch(m.id, 'alice', T0, 21);
  assert.equal(disconnectSocket('s2'), m.id);
  const bob = getMatch(m.id)!.players.find(p => p.userId === 'bob')!;
  assert.equal(bob.connected, false);
  assert.equal(allFinished(m), false);
  // alice finishes: the room does not wait for a phone that is gone
  sayDone(m.id, 'alice', player(21), T0 + COUNTDOWN_MS + ROUND_MS + 100);
  assert.equal(allFinished(m), true);
  // bob is back on a new socket, in the same seat, and carries on
  const back = resumeForUser('bob', 's2b')!;
  assert.ok(back && back.players.find(p => p.userId === 'bob')!.connected);
  assert.equal(resumeForUser('stranger', 'sx'), null);
});

test('a phone that came back in the middle of a round is given the throws the server has heard, and where to start sending again from', () => {
  const { m, t0 } = twoInARound(31);
  assert.equal(resumeInfo(m, 'alice')!.received, 0);
  const casts = player(31).slice(0, 12);
  applyCasts(m.id, 'alice', 0, wire(casts), t0 + casts[casts.length - 1]!.t + 300);
  // one the arm would not allow, which is heard and turned away
  applyCasts(m.id, 'alice', 12, [[casts[casts.length - 1]!.t + 20, 300, 400]], t0 + casts[casts.length - 1]!.t + 600);
  const info = resumeInfo(m, 'alice')!;
  assert.deepEqual(info.myCasts, wire(casts));
  assert.equal(info.received, 13, 'the throw that was turned away is still counted as heard');
  assert.equal(resumeInfo(m, 'nobody'), null);
  assert.equal(resumeInfo(m, 'alice')!.myCasts.length, 12);
  finalize(m.id);
  assert.equal(resumeInfo(m, 'alice'), null, 'a finished round has nothing to carry on');
});

test('the voice room: the players may speak, a watcher and a stranger only listen', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  spectateMatch(m.id, 'eye', 'se', 'Eye', {});
  const room = tokoVoiceRoom(m.id);
  assert.deepEqual(tokoVoiceRights(room, 'alice'), { canPublish: true });
  assert.deepEqual(tokoVoiceRights(room, 'bob'), { canPublish: true });
  assert.deepEqual(tokoVoiceRights(room, 'eye'), { canPublish: false });
  assert.deepEqual(tokoVoiceRights(room, 'stranger'), { canPublish: false });
  assert.equal(tokoVoiceRights('yavela_' + m.id, 'alice'), null, 'another game\'s room was ruled on');
  assert.deepEqual(tokoVoiceRights('toko_nope', 'alice'), { canPublish: false });
});

test('a code finds a room, upper or lower case, and only a room that exists', () => {
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  assert.equal(getMatchByCode(m.code.toLowerCase())?.id, m.id);
  assert.equal(getMatchByCode('ZZZZZZ'), null);
});

// ── Alone ───────────────────────────────────────────────────────────────────────

test('a day has one lake for everybody: the same all day, another tomorrow, and the day turns over at midnight in Georgia', () => {
  const noon = Date.UTC(2026, 11, 6, 8, 0, 0);
  assert.equal(dayKey(noon), '2026-12-06');
  assert.equal(dayKey(Date.UTC(2026, 11, 6, 19, 59, 59)), '2026-12-06');
  assert.equal(dayKey(Date.UTC(2026, 11, 6, 20, 0, 0)), '2026-12-07', 'midnight in Georgia is 20:00 UTC');
  assert.equal(dailySeed('2026-12-06'), dailySeed('2026-12-06'));
  assert.notEqual(dailySeed('2026-12-06'), dailySeed('2026-12-07'));
  assert.ok(Number.isInteger(dailySeed('2026-12-06')) && dailySeed('2026-12-06') >= 0 && dailySeed('2026-12-06') < 4294967296);
  // the same lake for two players who start a minute apart
  assert.equal(soloStart('u1', 'daily', {}, noon).seed, soloStart('u2', 'daily', {}, noon + 60_000).seed);
  assert.notEqual(soloStart('u1', 'free', {}, noon).seed, soloStart('u1', 'free', {}, noon).seed);
});

test('a run alone: finished by the one who began it, once, and only after it has run its length; what it throws is played again', () => {
  const t = T0;
  const run = soloStart('alice', 'daily', {}, t);
  assert.equal(run.startAt, t + SOLO_COUNTDOWN_MS);
  const casts = player(run.seed);
  assert.ok(casts.length > 60);
  assert.deepEqual(soloFinish('bob', run.runId, wire(casts), t + 200_000), { ok: false, reason: 'unknown' }, 'somebody else finished it');
  assert.deepEqual(soloFinish('alice', run.runId, wire(casts), t + 30_000), { ok: false, reason: 'early' }, 'a round that had not been played was handed in');
  const done = soloFinish('alice', run.runId, wire(casts), run.startAt + ROUND_MS + 300);
  assert.ok(done.ok);
  if (!done.ok) return;
  assert.deepEqual({ ...done.tally, refused: 0 }, { ...simulate(run.seed, casts), refused: 0 });
  assert.equal(done.casts.length, casts.length);
  assert.equal(done.mode, 'daily');
  assert.deepEqual(soloFinish('alice', run.runId, wire(casts), run.startAt + ROUND_MS + 400), { ok: false, reason: 'unknown' }, 'a run was finished twice');
});

test('a run alone cannot hand in throws from a moment that has not come, nor more than the arm allows', () => {
  const run = soloStart('alice', 'free', {}, T0);
  // it is handed in just as the round ends: a throw from 40 seconds beyond is not played
  const done = soloFinish('alice', run.runId, [[1000, 300, 400], [1000 + ROUND_MS * 2, 300, 400], [1100, 300, 400]], run.startAt + ROUND_MS + 100);
  assert.ok(done.ok);
  if (done.ok) assert.equal(done.tally.throws, 1, 'the throw from the future, or the one too soon after the first, was played');
  // three runs open at a time
  const first = soloStart('carol', 'free', {}, T0);
  soloStart('carol', 'free', {}, T0 + 1); soloStart('carol', 'free', {}, T0 + 2); soloStart('carol', 'free', {}, T0 + 3);
  assert.deepEqual(soloFinish('carol', first.runId, [], first.startAt + ROUND_MS + 100), { ok: false, reason: 'unknown' }, 'a fourth run did not push out the oldest');
});

test('racing a ghost: the lake and the score to beat go with the run', () => {
  const run = soloStart('alice', 'ghost', { seed: 31337, ghostOf: 'bob', ghostScore: 1200 }, T0);
  assert.equal(run.seed, 31337);
  const done = soloFinish('alice', run.runId, [], run.startAt + ROUND_MS + 100);
  assert.ok(done.ok);
  if (done.ok) assert.deepEqual({ of: done.ghostOf, score: done.ghostScore }, { of: 'bob', score: 1200 });
});

test('throws are read from a phone as [t, x, y], or as {t, x, y}; anything else is nothing', () => {
  assert.deepEqual(parseCasts([[1, 2, 3], { t: 4, x: 5, y: 6 }, 'no', null, [1, 'a', 2], [NaN, 1, 1]]), [{ t: 1, x: 2, y: 3 }, { t: 4, x: 5, y: 6 }]);
  assert.deepEqual(parseCasts('nope'), []);
  assert.equal(parseCasts(Array.from({ length: 5000 }, () => [1, 1, 1])).length < 300, true);
});

test('the clock\'s numbers are what the screens count by', () => {
  assert.ok(COUNTDOWN_MS >= 3000 && GRACE_MS >= 2000 && MIN_MSG_GAP_MS < 500);
  assert.ok(MIN_PLAYED_THROWS >= 5 && MIN_PLAYED_THROWS < ROUND_MS / COOLDOWN_MS / 4);
});
