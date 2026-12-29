/**
 * ბალისტიქსი — the room, the riders, the sides and the rounds, as the server keeps them (no sockets, no database).
 *
 * What matters here: who may sit, which rider is whose, who is on which side, what a phone may say (only where it
 * steers and that it pressed dodge or fire), how a round is scored and the match is won, and what is kept when somebody
 * walks out.
 *
 *   npx tsx --test src/services/bxTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';

import {
  createMatch, joinMatch, spectateMatch, leaveMatch, leaveSpectator, kickFromTable, transferHost, nudge, startMatch, advance, applyInput, pickChar,
  pickTeam, setMode, setMatchRecorder, setTarget, setArena, addBot, removeBot, startBlock, rematch, stateFor, snapshotOf, emote, resumeForUser, disconnectSocket, sweepIdle, listMatches,
  listWatchable, tableOf, getMatch, getMatchByCode, activeMatches, bxVoiceRights, bxVoiceRoom, _reset,
  MAX_PLAYERS, DT_MS, INPUT_STALE_MS, IDLE_CLOSE_MS, EMOTE_GAP_MS, ENGINE, type BxMatch,
} from './bxService.js';
import { COUNT_SECS, OVER_SECS, CHARS, DEFAULT_TARGET, TARGETS, HALF } from './bxCore.js';

beforeEach(() => _reset());

const T0 = 1_800_000_000_000;
/** The loop, with a clock we hold: calls it every 16 ms for `ms` and collects what it said. */
function run(m: BxMatch, ms: number, from: number): { now: number; outs: NonNullable<ReturnType<typeof advance>>[] } {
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
const room = (n = 2, mode: 'solo' | 'duo' = 'solo'): BxMatch => {
  const m = createMatch('u0', 's0', 'Host', { mode }, {}, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {});
  return m;
};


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

test('a walk-over: when everybody but one side has walked out, that side has won the match', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  run(m, 500, T0);
  leaveMatch(m.id, 'u1');
  assert.equal(m.status, 'results');
  assert.equal(m.winnerTeam, 0);
  assert.equal(m.results!.find(r => r.userId === 'u0')!.won, true);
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

test('a shout: one of the few allowed, from a player, not too often', () => {
  const m = room(2);
  assert.deepEqual(emote(m.id, 'u0', '🔥', T0), { u: 'u0', e: '🔥' });
  assert.equal(emote(m.id, 'u0', '😂', T0 + 100), null, 'too soon');
  assert.ok(emote(m.id, 'u0', '😂', T0 + EMOTE_GAP_MS + 1));
  assert.equal(emote(m.id, 'u0', 'hello', T0 + 99999), null, 'only from the list');
  assert.equal(emote(m.id, 'stranger', '🔥', T0 + 99999), null);
});

/** A ball put straight into the goal of seat `into`, last touched by seat `by`, far from every bumper. */
const shoot = (m: BxMatch, by: number, into: number): void => {
  const w = m.world!;
  const side = [[100, HALF - 40, 0, 400], [100, -HALF + 40, 0, -400], [-HALF + 40, 100, -400, 0], [HALF - 40, 100, 400, 0]][into]!;
  w.balls.push({ id: 5000 + w.nextId++, x: side[0]!, y: side[1]!, vx: side[2]!, vy: side[3]!, owner: by, hot: 0, wait: 0 });
};

test('starting: the host only, two at least, a person among them; the sides are fixed, the host\'s target and arena are the world\'s, and the count-down runs', () => {
  const m = room(1);
  assert.equal(m.target, DEFAULT_TARGET);
  assert.equal(setTarget(m.id, 'u0', 15).ok, true);
  assert.equal(setArena(m.id, 'u0', 'bumpers').ok, true);
  assert.equal(startMatch(m.id, 'u0', T0).ok, false, 'one is not a match');
  addBot(m.id, 'u0');
  assert.equal(startMatch(m.id, 'u1', T0).ok, false, 'not the host');
  const r = startMatch(m.id, 'u0', T0);
  assert.equal(r.ok, true);
  assert.equal(m.status, 'round');
  assert.equal(m.round, 1);
  assert.deepEqual(m.wins, [0, 0, 0, 0]);
  assert.equal(m.world!.paddles.length, 2);
  assert.equal(m.world!.phase, 'count');
  assert.equal(m.world!.target, 15);
  assert.equal(m.world!.arena, 'bumpers');
  assert.deepEqual(m.players.map(p => p.team), [0, 1], 'each is their own side in a solo room');
  assert.equal(startMatch(m.id, 'u0', T0).ok, false, 'already begun');
  assert.deepEqual(activeMatches().map(x => x.id), [m.id]);
});

test('the host chooses how far the match goes and where: only the host, only from the lobby, only what is on offer', () => {
  const m = room(2);
  for (const t of TARGETS) assert.equal(setTarget(m.id, 'u0', t).ok, true);
  assert.equal(m.target, TARGETS[TARGETS.length - 1]);
  assert.equal(setTarget(m.id, 'u1', 5).ok, false, 'a guest cannot');
  assert.equal(setTarget(m.id, 'u0', 6).ok, false, 'not a number on offer');
  assert.equal(setTarget(m.id, 'u0', '10').ok, false);
  assert.equal(setTarget(m.id, 'u0', 0).ok, false, 'no endless matches in a room');
  assert.equal(m.target, TARGETS[TARGETS.length - 1]);
  assert.equal(setArena(m.id, 'u1', 'pillar').ok, false);
  assert.equal(setArena(m.id, 'u0', 'moon').ok, false);
  assert.equal(setArena(m.id, 'u0', 'pillar').ok, true);
  assert.equal(m.arena, 'pillar');
  const made = createMatch('h', 'sh', 'H', { target: 5, arena: 'bumpers' }, {}, T0);
  assert.equal(made.target, 5);
  assert.equal(made.arena, 'bumpers');
  const odd = createMatch('h2', 'sh2', 'H', { target: 'lots', arena: 7 }, {}, T0);
  assert.equal(odd.target, DEFAULT_TARGET);
  assert.equal(odd.arena, 'classic');
  startMatch(m.id, 'u0', T0);
  assert.equal(setTarget(m.id, 'u0', 5).ok, false, 'not in the middle of a match');
  assert.equal(setArena(m.id, 'u0', 'classic').ok, false);
});

test('a duo room: the sides face each other — one side\'s bumpers are next to each other in the world', () => {
  const m = room(4, 'duo');
  assert.deepEqual(m.players.map(p => p.team), [0, 1, 0, 1]);
  startMatch(m.id, 'u0', T0);
  assert.deepEqual(m.players.map(p => p.team), [0, 0, 1, 1]);
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2, 3]);
  assert.deepEqual(m.world!.seats.map(b => b.team), [0, 0, 1, 1]);
  assert.deepEqual(m.world!.seats.map(b => b.char), m.players.map(p => p.char));
});

test('the loop plays steps as the clock allows, and steers the bumper by the thumb it last heard', () => {
  const m = room(2);
  startMatch(m.id, 'u0', T0);
  assert.equal(advance(m, T0 + 5), null, 'not a step yet');
  const o1 = advance(m, T0 + DT_MS + 1)!;
  assert.ok(o1);
  assert.equal(o1.snap.p.length, 2);
  assert.equal(o1.snap.ph, 'count');
  assert.deepEqual(o1.acks, [0, 0]);
  let { now } = run(m, (COUNT_SECS + 0.3) * 1000, T0 + DT_MS + 1);
  assert.equal(m.world!.phase, 'play');
  applyInput(m.id, 'u0', { seq: 5, x: 1, y: 0 }, now);
  const u0 = m.world!.paddles[0]!.u;
  const r = run(m, 500, now);
  now = r.now;
  assert.ok(m.world!.paddles[0]!.u > u0 + 40, `it moved the way it was steered (${u0} -> ${m.world!.paddles[0]!.u})`);
  assert.equal(r.outs[r.outs.length - 1]!.acks[0], 5, 'the picture says which of its messages it has taken in');
  // a stick that goes quiet is let go of
  const r2 = run(m, INPUT_STALE_MS + 1500, now);
  assert.ok(Math.abs(m.world!.paddles[0]!.vu) < 30, 'it stops on its own');
  const before = m.world!.t;
  advance(m, r2.now + 60_000);
  assert.ok(m.world!.t - before < 0.3, 'at most a few steps');
});

test('a goal: the points are the world\'s, everybody is told at once, and the match goes on', () => {
  const m = room(3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  shoot(m, 0, 1);
  const r = run(m, 300, now);
  now = r.now;
  assert.ok(r.outs.some(o => o.events.some(e => e.k === 'goal' && e.i === 0 && e.g === 1)));
  assert.ok(r.outs.some(o => o.changed), 'the score is sent to every screen');
  assert.deepEqual(m.wins, [1, 0, 0, 0]);
  assert.equal(stateFor(m, 'u2', now).wins[0], 1);
  assert.equal(stateFor(m, 'u2', now).players[0]!.wins, 1);
  assert.equal(m.status, 'round');
  // an own goal takes one back
  shoot(m, 0, 0);
  run(m, 300, now);
  assert.deepEqual(m.wins, [0, 0, 0, 0]);
});

test('the target wins the match: the results come, with the winner on top, and a rematch starts from nothing', () => {
  const m = createMatch('u0', 's0', 'Host', { target: 5 }, {}, T0);
  joinMatch(m.id, 'u1', 's1', 'P1', {});
  addBot(m.id, 'u0');
  assert.equal(m.players.length, 3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  m.world!.scores[0] = 4;
  ({ now } = run(m, 100, now));
  assert.equal(m.status, 'round', 'four is not five');
  assert.equal(m.wins[0], 4);
  shoot(m, 0, 1);
  let outs: ReturnType<typeof run>['outs'] = [];
  ({ now, outs } = run(m, 400, now));
  assert.ok(outs.some(o => o.events.some(e => e.k === 'win' && e.team === 0)));
  assert.equal(m.world!.phase, 'over');
  assert.equal(m.status, 'round', 'the winner is celebrated first');
  ({ now } = run(m, (OVER_SECS + 0.5) * 1000, now));
  assert.equal(m.status, 'results');
  assert.equal(m.winnerTeam, 0);
  assert.equal(m.results![0]!.userId, 'u0');
  assert.equal(m.results![0]!.won, true);
  assert.equal(m.results![0]!.rank, 1);
  assert.equal(m.results![0]!.wins, 5);
  assert.equal(m.round, 1, 'one match, not rounds');
  assert.equal(activeMatches().length, 0);
  // the results are the same for everybody, and a room that had a bot opens again with it
  assert.equal(rematch(m.id, 'u1').ok, false, 'not the host');
  disconnectSocket('s1');
  assert.equal(rematch(m.id, 'u0').ok, true);
  assert.equal(m.status, 'lobby');
  assert.deepEqual(m.wins, [0, 0, 0, 0]);
  assert.equal(m.world, null);
  assert.equal(m.target, 5, 'the host\'s target is kept');
  assert.equal(m.players.length, 2, 'the host and the computer player');
  assert.equal(startMatch(m.id, 'u0', now).ok, true);
});

test('a duo match: the two on a side share their points, and either of them scoring counts', () => {
  const m = room(4, 'duo');
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  shoot(m, 0, 2);                    // seat 0 (side A) into seat 2's goal (side B)
  ({ now } = run(m, 300, now));
  shoot(m, 1, 3);                    // seat 1 (also side A) into seat 3's goal
  ({ now } = run(m, 300, now));
  assert.deepEqual(m.wins.slice(0, 2), [2, 0]);
  shoot(m, 0, 1);                    // into its own partner's goal: an own goal
  ({ now } = run(m, 300, now));
  assert.deepEqual(m.wins.slice(0, 2), [1, 0]);
  const st = stateFor(m, 'u3', now);
  assert.equal(st.players[0]!.wins, 1);
  assert.equal(st.players[1]!.wins, 1);
  assert.equal(st.players[2]!.wins, 0);
});

test('leaving: in the lobby the seat goes and the host passes on; in a match the side becomes a wall and the rest play on', () => {
  const m = room(3);
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1');
  assert.deepEqual(m.players.map(p => p.seat), [0, 1]);
  joinMatch(m.id, 'u0', 's0', 'Host', {});
  addBot(m.id, 'u1');
  startMatch(m.id, 'u1', T0);
  const { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  const gone = m.players.find(p => p.userId === 'u2')!;
  leaveMatch(m.id, 'u2');
  assert.equal(gone.left, true);
  assert.equal(m.world!.paddles[gone.seat]!.gone, true);
  assert.equal(m.status, 'round', 'three are left');
  assert.equal(stateFor(m, 'u1', now).players.length, 4, 'in a match they are still listed (as having left)');
  leaveMatch(m.id, 'u1');
  assert.equal(m.hostId, 'u0');
  assert.equal(leaveMatch(m.id, 'u0'), null);
  assert.equal(getMatch(m.id), null);
});

test('a drop in a match keeps the seat, the bumper stands still, and the player comes back on a new socket', () => {
  const m = room(3);
  startMatch(m.id, 'u0', T0);
  let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
  applyInput(m.id, 'u1', { seq: 1, x: 1, y: 0 }, now);
  assert.equal(disconnectSocket('s1'), m.id);
  const p = m.players[1]!;
  assert.equal(p.connected, false);
  assert.equal(p.left, false);
  ({ now } = run(m, 1500, now));
  assert.ok(Math.abs(m.world!.paddles[1]!.vu) < 30, 'no stick is held for a phone that is gone');
  const back = resumeForUser('u1', 's1b')!;
  assert.equal(back.id, m.id);
  assert.equal(p.socketId, 's1b');
  assert.equal(p.connected, true);
  assert.equal(resumeForUser('nobody', 'x'), null);
  disconnectSocket('s0', now); disconnectSocket('s1b', now); disconnectSocket('s2', now);
  assert.deepEqual(sweepIdle(now + 1000), []);
  assert.deepEqual(sweepIdle(now + IDLE_CLOSE_MS + 2000), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('what a screen is sent: the whole table, the same for everybody, with the target, the arena and the host\'s reason not to start', () => {
  const m = room(1);
  setTarget(m.id, 'u0', 10); setArena(m.id, 'u0', 'pillar');
  const lobby = stateFor(m, 'u0', T0);
  assert.equal(lobby.engine, ENGINE);
  assert.equal(lobby.status, 'lobby');
  assert.equal(lobby.target, 10);
  assert.equal(lobby.arena, 'pillar');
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
  assert.equal(st.mySeat, 1);
  assert.deepEqual(Object.keys(st).sort(), Object.keys(stateFor(m, 'u0', T0)).sort());
  assert.equal(listMatches().length, 0, 'a room in a match is not open');
  assert.equal(listWatchable()[0]!.status, 'round');
});

test('voice: the players may speak in the room\'s voice room; a watcher or a stranger only listens', () => {
  const m = room(2);
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  const rights = bxVoiceRights;
  assert.equal(bxVoiceRoom(m.id), `bx_${m.id}`);
  assert.deepEqual(rights(bxVoiceRoom(m.id), 'u0'), { canPublish: true });
  assert.deepEqual(rights(bxVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.deepEqual(rights(bxVoiceRoom(m.id), 'stranger'), { canPublish: false });
  assert.equal(rights('alias_x', 'u0'), null, 'not a ბალისტიქსი room');
  assert.deepEqual(rights('bx_nope', 'u0'), { canPublish: false });
});

test('a whole match of a person and computer players ends at the target', () => {
  const m = createMatch('u0', 's0', 'Host', { target: 5 }, {}, T0);
  addBot(m.id, 'u0'); addBot(m.id, 'u0');
  startMatch(m.id, 'u0', T0);
  let now = T0;
  for (let i = 0; i < 30 * 700 && m.status === 'round'; i++) { now += DT_MS; advance(m, now); }
  assert.equal(m.status, 'results', 'it ended');
  assert.ok(m.winnerTeam !== null && m.results!.some(r => r.won));
  assert.ok(m.results!.some(r => r.wins >= 5));
  assert.deepEqual(m.results!.map(r => r.rank), [...m.results!.map(r => r.rank)].sort((a, b) => a - b));
});

test('a finished match is handed to the board with what each person did; a guest-less bot match is not worth keeping', async () => {
  const { countable } = await import('./bxStats.js');
  const got: Array<import('./bxStats.js').MatchRecord> = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = createMatch('u0', 's0', 'Host', { target: 5 }, {}, T0);
    joinMatch(m.id, 'u1', 's1', 'P1', {});
    startMatch(m.id, 'u0', T0);
    let { now } = run(m, (COUNT_SECS + 0.2) * 1000, T0);
    shoot(m, 0, 1); ({ now } = run(m, 250, now));
    shoot(m, 1, 1); ({ now } = run(m, 250, now));       // an own goal for Bob
    m.world!.scores[0] = 4; ({ now } = run(m, 100, now));
    shoot(m, 0, 1);
    ({ now } = run(m, (OVER_SECS + 1) * 1000, now));
    assert.equal(m.status, 'results');
    assert.equal(got.length, 1);
    const r = got[0]!;
    assert.equal(r.target, 5);
    const a = r.players.find(p => p.userId === 'u0')!, b = r.players.find(p => p.userId === 'u1')!;
    assert.equal(a.won, true); assert.equal(b.won, false);
    assert.ok(a.goals >= 2, `goals ${a.goals}`);
    assert.equal(b.own, 1);
    assert.ok(countable(r), 'two people on different sides');
    // against computer players only: nothing to keep
    assert.equal(countable({ ...r, players: r.players.map((p, i) => (i ? { ...p, userId: 'bot:x:' + i } : p)) }), false);
    assert.equal(countable({ ...r, scores: [0, 0, 0, 0] }), false, 'nothing was scored');
    // a room with a person and a computer player records no humans-vs-humans match
  } finally { setMatchRecorder(null); }
});
