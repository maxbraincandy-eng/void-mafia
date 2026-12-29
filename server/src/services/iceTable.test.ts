/**
 * ყინულის ბიძგი — the room, the riders, the sides and the rounds, as the server keeps them (no sockets, no database).
 *
 * What matters here: who may sit, which rider is whose, who is on which side, what a phone may say (only where it
 * steers and that it pressed dodge or fire), how a round is scored and the match is won, and what is kept when somebody
 * walks out.
 *
 *   npx tsx --test src/services/iceTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';

import {
  createMatch, joinMatch, spectateMatch, leaveMatch, leaveSpectator, kickFromTable, transferHost, nudge, startMatch, advance, applyInput, pickChar,
  pickTeam, setMode, addBot, removeBot, startBlock, rematch, stateFor, snapshotOf, emote, resumeForUser, disconnectSocket, sweepIdle, listMatches,
  listWatchable, tableOf, getMatch, getMatchByCode, activeMatches, iceVoiceRights, iceVoiceRoom, _reset,
  MAX_PLAYERS, DT_MS, INPUT_STALE_MS, IDLE_CLOSE_MS, EMOTE_GAP_MS, ENGINE, type IceMatch,
} from './iceService.js';
import { WINS_TO_WIN, COUNT_SECS, OVER_SECS, ROUND_SECS, CHARS } from './iceCore.js';

beforeEach(() => _reset());

const T0 = 1_800_000_000_000;
/** The loop, with a clock we hold: calls it every 16 ms for `ms` and collects what it said. */
function run(m: IceMatch, ms: number, from: number): { now: number; outs: NonNullable<ReturnType<typeof advance>>[] } {
  const outs: NonNullable<ReturnType<typeof advance>>[] = [];
  let now = from;
  for (let t = 0; t < ms; t += 16) {
    now += 16;
    const o = advance(m, now);
    if (o) outs.push(o);
    if (m.status !== 'round') break;
  }
  return { now, outs };
}
const room = (n = 2, mode: 'solo' | 'duo' = 'solo'): IceMatch => {
  const m = createMatch('u0', 's0', 'Host', { mode }, {}, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {});
  return m;
};
/** Only body `i` of the world is left on the ice (everybody else is gone). */
const leaveOnly = (m: IceMatch, ...keep: number[]): void => { m.world!.bodies.forEach((b, i) => { if (!keep.includes(i)) b.state = 'dead'; }); };

test('a room: the host first, then up to four, each with a rider of their own; once it has begun nobody else sits down', () => {
  const m = room(1);
  assert.equal(m.status, 'lobby');
  assert.equal(m.mode, 'solo');
  assert.equal(m.maxPlayers, MAX_PLAYERS);
  assert.equal(m.players.length, 1);
  assert.equal(m.hostId, 'u0');
  for (let i = 1; i < 4; i++) assert.ok(joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {}));
  assert.equal(m.players.length, 4);
  assert.equal(new Set(m.players.map(p => p.char)).size, 4, 'four different riders');
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2, 3]);
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late', {}), null, 'full');
  assert.equal(joinMatch(m.id, 'u2', 'new-socket', 'P2', {})!.isNew, false, 'a drop and a come-back is the same seat');
  assert.equal(m.players[2]!.socketId, 'new-socket');
  assert.equal(listMatches().length, 0, 'a full room is not open');
  leaveMatch(m.id, 'u3');
  assert.equal(listMatches().length, 1);
  assert.equal(getMatchByCode(m.code.toLowerCase())!.id, m.id);
  startMatch(m.id, 'u0', T0);
  assert.equal(joinMatch(m.id, 'x', 'sx', 'X', {}), null, 'begun');
  assert.equal(tableOf('u1')!.id, m.id);
  assert.equal(tableOf('nobody'), null);
});

test('a duo room puts people on two sides, and the sides stay in balance as they come', () => {
  const m = room(4, 'duo');
  assert.deepEqual(m.players.map(p => p.team), [0, 1, 0, 1]);
  assert.equal(startBlock(m), null);
  // a third on one side is not allowed
  assert.equal(pickTeam(m.id, 'u1', 0).ok, false);
  assert.equal(pickTeam(m.id, 'u0', 1).ok, false);
  leaveMatch(m.id, 'u3');
  assert.match(startBlock(m)!, /თანაბარი/, 'two against one: the host is told');
  assert.equal(pickTeam(m.id, 'u2', 1).ok, true, 'one of the two crosses over: now 1 against 2');
  assert.match(startBlock(m)!, /თანაბარი/);
  assert.equal(pickTeam(m.id, 'u2', 0).ok, true);
  assert.equal(addBot(m.id, 'u0').ok, true);
  assert.equal(m.players[3]!.team, 1, 'the computer player joins the short side');
  assert.equal(startBlock(m), null);
  // a solo room has no sides to pick
  const s = room(2, 'solo');
  assert.equal(pickTeam(s.id, 'u0', 1).ok, false);
});

test('riders: any of the four, one each; a taken one cannot be had from a person but a computer player swaps', () => {
  const m = room(3);
  const mine = m.players[1]!.char;
  const theirs = m.players[0]!.char;
  assert.equal(pickChar(m.id, 'u1', theirs).ok, false, 'taken');
  const free = CHARS.find(c => !m.players.some(p => p.char === c))!;
  assert.equal(pickChar(m.id, 'u1', free).ok, true);
  assert.equal(m.players[1]!.char, free);
  assert.equal(pickChar(m.id, 'u1', mine).ok, true, 'and back');
  assert.equal(pickChar(m.id, 'u1', 'batman').ok, false);
  assert.equal(pickChar(m.id, 'nobody', free).ok, false);
  addBot(m.id, 'u0');
  const bot = m.players[3]!;
  assert.ok(bot.bot && bot.char === free);
  assert.equal(pickChar(m.id, 'u0', bot.char).ok, true, 'a computer player gives its rider up and takes the one that was left');
  assert.equal(bot.char, theirs);
  assert.equal(new Set(m.players.map(p => p.char)).size, 4);
  startMatch(m.id, 'u0', T0);
  assert.equal(pickChar(m.id, 'u1', free).ok, false, 'not once it has begun');
});

test('computer players: only the host puts them in, in a free seat, and never as the host', () => {
  const m = room(2);
  assert.equal(addBot(m.id, 'u1').ok, false);
  assert.equal(addBot(m.id, 'u0').ok, true);
  assert.equal(addBot(m.id, 'u0').ok, true);
  assert.equal(addBot(m.id, 'u0').ok, false, 'full');
  assert.equal(m.players.filter(p => p.bot).length, 2);
  assert.ok(m.players.filter(p => p.bot).every(p => p.connected && /🤖/.test(p.nickname)));
  const bot = m.players.find(p => p.bot)!;
  assert.equal(removeBot(m.id, 'u1', bot.userId).ok, false);
  assert.equal(removeBot(m.id, 'u0', bot.userId).ok, true);
  assert.equal(m.players.length, 3);
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2]);
  assert.equal(transferHost(m.id, 'u0', m.players.find(p => p.bot)!.userId), null, 'a computer player cannot hold the room');
  assert.equal(nudge(m.id, 'u0', m.players.find(p => p.bot)!.userId, T0), null);
  // when the last person goes the room goes with its computer players
  leaveMatch(m.id, 'u1');
  assert.ok(getMatch(m.id));
  assert.equal(leaveMatch(m.id, 'u0'), null);
  assert.equal(getMatch(m.id), null);
});

test('starting: the host only, two at least, a person among them; the sides are fixed and the first round counts down', () => {
  const m = room(1);
  assert.equal(startMatch(m.id, 'u0', T0).ok, false, 'one is not a match');
  addBot(m.id, 'u0');
  assert.equal(startMatch(m.id, 'u1', T0).ok, false, 'not the host');
  const r = startMatch(m.id, 'u0', T0);
  assert.equal(r.ok, true);
  assert.equal(m.status, 'round');
  assert.equal(m.round, 1);
  assert.deepEqual(m.wins, [0, 0, 0, 0]);
  assert.equal(m.world!.bodies.length, 2);
  assert.equal(m.world!.phase, 'count');
  assert.deepEqual(m.players.map(p => p.team), [0, 1], 'each is their own side in a solo room');
  assert.equal(startMatch(m.id, 'u0', T0).ok, false, 'already begun');
  assert.deepEqual(activeMatches().map(x => x.id), [m.id]);
});

test('a duo room: the sides face each other — one side\'s bodies are next to each other in the world', () => {
  const m = room(4, 'duo');
  assert.deepEqual(m.players.map(p => p.team), [0, 1, 0, 1]);
  startMatch(m.id, 'u0', T0);
  assert.deepEqual(m.players.map(p => p.team), [0, 0, 1, 1]);
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2, 3]);
  assert.deepEqual(m.world!.bodies.map(b => b.team), [0, 0, 1, 1]);
  assert.deepEqual(m.world!.bodies.map(b => b.char), m.players.map(p => p.char));
});

test('what a phone may say: where it steers, and that it pressed dodge or fire — in order, in range, and only from the round', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  assert.equal(applyInput(m.id, 'u0', { seq: 1, x: 0.5, y: -2, dash: 1, fire: 0 }, T0), true);
  const p = m.players[0]!;
  assert.ok(Math.abs(p.x - 0.4472) < 1e-3 && Math.abs(p.y + 0.8944) < 1e-3, `a stick longer than one is cut to one (${p.x}, ${p.y})`);
  assert.ok(Math.hypot(p.x, p.y) <= 1.0000001);
  assert.equal(p.dash, 1);
  assert.equal(applyInput(m.id, 'u0', { seq: 1, x: 1, y: 0, dash: 1 }, T0), false, 'the same message twice');
  assert.equal(applyInput(m.id, 'u0', { seq: 0, x: 1, y: 0 }, T0), false, 'an old one that arrived late');
  assert.equal(p.dash, 1);
  applyInput(m.id, 'u0', { seq: 2, x: NaN, y: 'x' as unknown as number, dash: 99, fire: -4 }, T0);
  assert.deepEqual([p.x, p.y], [0, 0], 'nonsense is a stick at rest');
  assert.ok(p.dash <= 2 && p.fire === 0, 'a hundred presses are not a hundred dodges');
  assert.equal(applyInput(m.id, 'stranger', { seq: 3, x: 1, y: 0 }, T0), false);
  assert.equal(applyInput('nope', 'u0', { seq: 9, x: 1, y: 0 }, T0), false);
  const lobby = room(2);
  assert.equal(applyInput(lobby.id, 'u0', { seq: 1, x: 1, y: 0 }, T0), false, 'not in the lobby');
  const w = createMatch('spec', 'ss', 'Spec', {}, {}, T0);
  assert.equal(applyInput(w.id, 'spec', { seq: 1 }, T0), false);
});

test('the loop plays steps as the clock allows, and steers the body by the thumb it last heard', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  assert.equal(advance(m, T0 + 5), null, 'not a step yet');
  const o1 = advance(m, T0 + DT_MS + 1)!;
  assert.ok(o1);
  assert.equal(o1.snap.b.length, 2);
  assert.equal(o1.snap.ph, 'count');
  assert.deepEqual(o1.acks, [0, 0]);
  // through the count-down and into the round
  let { now } = run(m, (COUNT_SECS + 0.3) * 1000, T0 + DT_MS + 1);
  assert.equal(m.world!.phase, 'play');
  applyInput(m.id, 'u0', { seq: 5, x: 0, y: 1 }, now);
  const y0 = m.world!.bodies[0]!.y;
  const r = run(m, 500, now);
  now = r.now;
  assert.ok(m.world!.bodies[0]!.y > y0 + 20, `it moved the way it was steered (${y0} -> ${m.world!.bodies[0]!.y})`);
  assert.equal(r.outs[r.outs.length - 1]!.acks[0], 5, 'the picture says which of its messages it has taken in');
  // a stick that goes quiet is let go of
  const r2 = run(m, INPUT_STALE_MS + 1500, now);
  const v = m.world!.bodies[0]!;
  assert.ok(Math.hypot(v.vx, v.vy) < 40 || v.state !== 'alive', 'it slows down on its own');
  // a long stall is not caught up
  const before = m.world!.t;
  advance(m, r2.now + 60_000);
  assert.ok(m.world!.t - before < 0.3, 'at most a few steps');
});

test('a round: the last on the ice takes a trophy, and the next begins; nobody left is nobody\'s', () => {
  const m = room(3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  leaveOnly(m, 1);
  const r = run(m, (OVER_SECS + 0.5) * 1000, now);
  now = r.now;
  assert.ok(r.outs.some(o => o.events.some(e => e.k === 'win')));
  assert.ok(r.outs.some(o => o.changed), 'everybody is told the trophy');
  assert.equal(m.round, 2);
  assert.deepEqual(m.wins, [0, 1, 0, 0]);
  assert.equal(m.lastWinner, 1);
  assert.equal(m.status, 'round');
  assert.equal(m.world!.phase, 'count', 'a new ice, the count-down again');
  assert.ok(m.world!.bodies.every(b => b.state === 'alive'));
  // everybody falls together: no trophy
  ({ now } = run(m, (COUNT_SECS + 0.2) * 1000, now));
  leaveOnly(m);
  run(m, (OVER_SECS + 0.5) * 1000, now);
  assert.equal(m.round, 3);
  assert.deepEqual(m.wins, [0, 1, 0, 0]);
  assert.equal(m.lastWinner, -1);
});

test('five trophies win the match: the results come, with the winner on top', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  let now = T0;
  for (let k = 0; k < WINS_TO_WIN; k++) {
    ({ now } = run(m, (COUNT_SECS + 0.2) * 1000, now));
    leaveOnly(m, 0);
    ({ now } = run(m, (OVER_SECS + 0.6) * 1000, now));
    if (k < WINS_TO_WIN - 1) { assert.equal(m.status, 'round'); assert.equal(m.wins[0], k + 1); }
  }
  assert.equal(m.status, 'results');
  assert.equal(m.winnerTeam, 0);
  assert.equal(m.wins[0], WINS_TO_WIN);
  assert.equal(m.results![0]!.userId, 'u0');
  assert.equal(m.results![0]!.won, true);
  assert.equal(m.results![0]!.rank, 1);
  assert.equal(m.results![1]!.won, false);
  assert.equal(m.results![1]!.rank, 2);
  assert.equal(advance(m, now + 1000), null, 'no more rounds');
  assert.equal(activeMatches().length, 0);
  assert.equal(snapshotOf(m)!.snap.b.length, 2, 'a watcher who comes now still sees the ice');
});

test('a duo match: a side wins the round when either of its two is left, and both are given the trophy', () => {
  const m = room(4, 'duo');
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  leaveOnly(m, 0, 2);                                    // one of each side is left
  ({ now } = run(m, 200, now));
  assert.equal(m.world!.phase, 'play', 'both sides still have somebody');
  m.world!.bodies[2]!.state = 'dead';                     // the other side's last one goes
  ({ now } = run(m, (OVER_SECS + 0.5) * 1000, now));
  assert.deepEqual(m.wins.slice(0, 2), [1, 0]);
  const st = stateFor(m, 'u0', now);
  assert.deepEqual(st.players.filter(p => p.team === 0).map(p => p.wins), [1, 1], 'both of the winning side show it');
  assert.deepEqual(st.players.filter(p => p.team === 1).map(p => p.wins), [0, 0]);
  for (let k = 1; k < WINS_TO_WIN; k++) {
    ({ now } = run(m, (COUNT_SECS + 0.2) * 1000, now));
    leaveOnly(m, 1);                                     // the second body is of team 0
    ({ now } = run(m, (OVER_SECS + 0.6) * 1000, now));
  }
  assert.equal(m.status, 'results');
  assert.equal(m.winnerTeam, 0);
  const won = m.results!.filter(r => r.won);
  assert.equal(won.length, 2, 'both of them won');
  assert.ok(won.every(r => r.team === 0 && r.rank === 1));
});

test('a round that nobody wins in four minutes melts: the ice shrinks until somebody has to', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  m.world!.clock = 0.05;
  ({ now } = run(m, 800, now));
  assert.equal(m.world!.sudden, true);
  const r0 = m.world!.radius;
  ({ now } = run(m, 4000, now));
  assert.ok(m.world!.radius < r0 - 20);
  assert.equal(ROUND_SECS, 240);
});

test('leaving: in the lobby the seat goes and the host passes on; in a match the body leaves the ice and the rest play on', () => {
  const m = room(3);
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1');
  assert.deepEqual(m.players.map(p => p.seat), [0, 1]);
  joinMatch(m.id, 'u0', 's0', 'Host', {});
  addBot(m.id, 'u1');
  startMatch(m.id, 'u1', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  const gone = m.players.find(p => p.userId === 'u2')!;
  leaveMatch(m.id, 'u2');
  assert.equal(gone.left, true);
  assert.notEqual(m.world!.bodies[gone.seat]!.state, 'alive');
  assert.equal(m.status, 'round', 'three are left');
  assert.equal(stateFor(m, 'u1', now).players.length, 4, 'in a round they are still listed (as having left)');
  assert.equal(m.hostId, 'u1');
  // the host walks out: the room passes to the other person
  leaveMatch(m.id, 'u1');
  assert.equal(m.hostId, 'u0');
  // the last person: the room is over
  assert.equal(leaveMatch(m.id, 'u0'), null);
  assert.equal(getMatch(m.id), null);
});

test('a walk-over: when everybody but one side has walked out, that side has won the match', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  run(m, 500, T0);
  leaveMatch(m.id, 'u1');
  assert.equal(m.status, 'results');
  assert.equal(m.winnerTeam, 0);
  assert.equal(m.results!.find(r => r.userId === 'u0')!.won, true);
});

test('a drop in a round keeps the seat, the body stands still, and the player comes back on a new socket', () => {
  const m = room(3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  applyInput(m.id, 'u1', { seq: 1, x: 1, y: 0 }, now);
  assert.equal(disconnectSocket('s1'), m.id);
  const p = m.players[1]!;
  assert.equal(p.connected, false);
  assert.equal(p.left, false);
  ({ now } = run(m, 800, now));
  assert.ok(Math.abs(m.world!.bodies[1]!.vx) < 60, 'no stick is held for a phone that is gone');
  const back = resumeForUser('u1', 's1b')!;
  assert.equal(back.id, m.id);
  assert.equal(p.socketId, 's1b');
  assert.equal(p.connected, true);
  assert.equal(resumeForUser('nobody', 'x'), null);
  // everybody gone: the room is swept after a while
  disconnectSocket('s0', now); disconnectSocket('s1b', now); disconnectSocket('s2', now);
  assert.deepEqual(sweepIdle(now + 1000), []);
  assert.deepEqual(sweepIdle(now + IDLE_CLOSE_MS + 2000), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('a drop between rounds that is not undone takes the player out of the next one', () => {
  const m = room(3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  disconnectSocket('s2');
  leaveOnly(m, 0);
  ({ now } = run(m, (OVER_SECS + 0.6) * 1000, now));
  assert.equal(m.round, 2);
  assert.equal(m.players[2]!.left, true);
  assert.notEqual(m.world!.bodies[2]!.state, 'alive', 'not on the ice of the second round');
  assert.equal(m.world!.bodies.filter(b => b.state === 'alive').length, 2);
});

test('watchers: any room with a person in it, in any state; they are not players and take no seat', () => {
  const m = room(2);
  assert.ok(spectateMatch(m.id, 'w1', 'sw1', 'Watcher', {}));
  assert.equal(m.players.length, 2);
  assert.equal(stateFor(m, 'w1', T0).amSpectator, true);
  assert.equal(stateFor(m, 'w1', T0).mySeat, -1);
  assert.equal(stateFor(m, 'u0', T0).mySeat, 0);
  assert.equal(listWatchable().length, 1);
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
  startMatch(m.id, 'u0', T0);
  assert.ok(spectateMatch(m.id, 'w2', 'sw2', 'Watcher 2', {}), 'in the middle of a round');
  assert.equal(stateFor(m, 'u0', T0).spectators.length, 2);
  assert.equal(applyInput(m.id, 'w1', { seq: 1, x: 1, y: 0 }, T0), false, 'a watcher cannot steer');
  assert.equal(joinMatch(m.id, 'w1', 'sw1', 'Watcher', {}), null, 'and cannot sit down in a round');
  assert.ok(leaveSpectator(m.id, 'w1'));
  assert.equal(stateFor(m, 'u0', T0).spectators.length, 1);
  assert.equal(emote(m.id, 'w2', '🔥', T0), null, 'a watcher does not shout across the room');
  // a watcher in a lobby who takes a seat is not in the audience any more
  const l = room(1);
  spectateMatch(l.id, 'w', 'sw', 'W', {});
  joinMatch(l.id, 'w', 'sw', 'W', {});
  assert.equal(l.spectators.length, 0);
  assert.equal(l.players.length, 2);
  // no person in the room: nothing to watch
  const lone = createMatch('solo', 'ss', 'Solo', {}, {}, T0);
  disconnectSocket('ss');
  assert.equal(getMatch(lone.id), null);
});

test('removing and handing over: the host may, a stranger may not; a removed person cannot sit back down', () => {
  const m = room(3);
  assert.equal(kickFromTable(m.id, 'u1', 'u2'), null);
  const r = kickFromTable(m.id, 'u0', 'u2')!;
  assert.equal(r.target.userId, 'u2');
  assert.equal(m.players.length, 2);
  assert.ok(joinMatch(m.id, 'u2', 's2', 'P2', {}), 'a removed player may come back');
  assert.ok(transferHost(m.id, 'u0', 'u1'));
  assert.equal(m.hostId, 'u1');
  assert.equal(transferHost(m.id, 'u0', 'u1'), null, 'not the host any more');
  const n = nudge(m.id, 'u0', 'u1', T0);
  assert.ok(n && n !== 'cooldown');
  assert.equal(nudge(m.id, 'u0', 'u1', T0 + 1000), 'cooldown');
});

test('a rematch: the host opens the room again with whoever is there, trophies at zero; computer players stay', () => {
  const m = room(2);
  addBot(m.id, 'u0');
  startMatch(m.id, 'u0', T0);
  let now = T0;
  for (let k = 0; k < WINS_TO_WIN; k++) {
    ({ now } = run(m, (COUNT_SECS + 0.2) * 1000, now));
    leaveOnly(m, 0);
    ({ now } = run(m, (OVER_SECS + 0.6) * 1000, now));
  }
  assert.equal(m.status, 'results');
  assert.equal(rematch(m.id, 'u1').ok, false, 'not the host');
  disconnectSocket('s1');
  assert.equal(rematch(m.id, 'u0').ok, true);
  assert.equal(m.status, 'lobby');
  assert.deepEqual(m.wins, [0, 0, 0, 0]);
  assert.equal(m.round, 0);
  assert.equal(m.world, null);
  assert.equal(m.players.length, 2, 'the host and the computer player');
  assert.deepEqual(m.players.map(p => p.seat), [0, 1]);
  assert.equal(stateFor(m, 'u0', T0).status, 'lobby');
  assert.equal(startMatch(m.id, 'u0', now).ok, true);
});

test('what a screen is sent: the whole table, the same for everybody, with the host\'s reason not to start', () => {
  const m = room(1);
  const lobby = stateFor(m, 'u0', T0);
  assert.equal(lobby.engine, ENGINE);
  assert.equal(lobby.status, 'lobby');
  assert.equal(lobby.winsToWin, WINS_TO_WIN);
  assert.equal(lobby.roundSecs, 240);
  assert.match(lobby.startBlock!, /ორი მოთამაშე/);
  assert.equal(lobby.canModerate, true);
  assert.equal(lobby.players[0]!.char, m.players[0]!.char);
  joinMatch(m.id, 'u1', 's1', 'P1', {});
  assert.equal(stateFor(m, 'u1', T0).canModerate, false);
  assert.equal(stateFor(m, 'u0', T0).startBlock, null);
  startMatch(m.id, 'u0', T0);
  const st = stateFor(m, 'u1', T0);
  assert.equal(st.status, 'round');
  assert.equal(st.startBlock, null);
  assert.equal(st.round, 1);
  assert.equal(st.mySeat, 1);
  assert.deepEqual(Object.keys(st).sort(), Object.keys(stateFor(m, 'u0', T0)).sort());
});

test('a shout: one of the few allowed, from a player, not too often', () => {
  const m = room(2);
  assert.deepEqual(emote(m.id, 'u0', '🔥', T0), { u: 'u0', e: '🔥' });
  assert.equal(emote(m.id, 'u0', '😂', T0 + 100), null, 'too soon');
  assert.ok(emote(m.id, 'u0', '😂', T0 + EMOTE_GAP_MS + 1));
  assert.equal(emote(m.id, 'u0', 'hello', T0 + 99999), null, 'only from the list');
  assert.equal(emote(m.id, 'stranger', '🔥', T0 + 99999), null);
});

test('voice: the players may speak in the room\'s voice room; a watcher or a stranger only listens', () => {
  const m = room(2);
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  const rights = iceVoiceRights;
  assert.deepEqual(rights(iceVoiceRoom(m.id), 'u0'), { canPublish: true });
  assert.deepEqual(rights(iceVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.deepEqual(rights(iceVoiceRoom(m.id), 'stranger'), { canPublish: false });
  assert.equal(rights('toko_' + m.id, 'u0'), null, 'another game\'s room is not this one\'s');
  assert.deepEqual(rights('ice_nope', 'u0'), { canPublish: false });
});

test('a whole match of computer players ends: a trophy for somebody every round until five', () => {
  const m = room(1);
  addBot(m.id, 'u0'); addBot(m.id, 'u0'); addBot(m.id, 'u0');
  // the human stands still (never steers) and is not much of a threat; the match must end whoever wins it
  startMatch(m.id, 'u0', T0);
  let now = T0;
  let rounds = 0;
  for (let t = 0; t < 1_000_000 && m.status === 'round'; t++) {
    now += 33;
    const o = advance(m, now);
    if (o?.changed) rounds++;
  }
  assert.equal(m.status, 'results');
  assert.ok(Math.max(...m.wins) >= WINS_TO_WIN);
  assert.ok(rounds >= WINS_TO_WIN);
  assert.equal(m.results!.filter(r => r.won).length, 1);
});
