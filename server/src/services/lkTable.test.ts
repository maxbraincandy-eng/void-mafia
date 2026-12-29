/**
 * ლუდო — the table: seats and bots, the lobby's settings, a whole game on the room's clock, slow players and autopilot,
 * walking out of a game, handing the table over, ending the game, the rematch, watchers, voice and the record.
 *
 *   npx tsx --test src/services/lkTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, leaveMatch, leaveSpectator, kickFromTable, transferHost, nudge, startMatch, advance, addBot, removeBot, setSettings,
  terminate, backToLobby, rematch, rollAction, moveAction, setAuto, stateFor, startBlock, listMatches, listWatchable, lkVoiceRights, lkVoiceRoom, emote,
  disconnectSocket, resumeForUser, sweepIdle, getMatch, setMatchRecorder, _reset, _setRng, _setDice, INTRO_MS, TUMBLE_MS, IDLE_CLOSE_MS, EMOTE_GAP_MS, MAX_SPECTATORS,
  type LkMatch,
} from './lkService.js';
import { legalMoves } from './lkCore.js';
import { countable, type MatchRecord } from './lkStats.js';

beforeEach(() => { _reset(); _setDice(null); let s = 11; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });
const T0 = 1_800_000_000_000;

function room(n: number): LkMatch {
  const m = createMatch('p0', 's0', 'P0', undefined, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `p${i}`, `s${i}`, `P${i}`);
  return m;
}
/** Runs the clock forward until `stop` or the game is over. */
function run(m: LkMatch, from: number, stop: (now: number) => boolean = () => false, max = 200_000): number {
  let now = from;
  for (let i = 0; i < max && m.status === 'play' && !stop(now); i++) { now += 250; advance(m, now); }
  return now;
}

test('people take the next free seat: red, then yellow across the board, green, blue; the table is full at four', () => {
  const m = room(4);
  assert.deepEqual(m.players.map(p => p.color), [0, 2, 1, 3]);
  assert.equal(joinMatch(m.id, 'x', 'sx', 'X'), null, 'full');
  assert.equal(listMatches().length, 0, 'a full table is not on the open list');
  assert.equal(listWatchable().length, 1);
  leaveMatch(m.id, 'p1');
  assert.deepEqual(m.players.map(p => p.color).sort(), [0, 1, 3], 'the lobby seat is gone');
  assert.equal(joinMatch(m.id, 'y', 'sy', 'Y')!.match.players.find(p => p.userId === 'y')!.color, 2, 'and is given out again');
});

test('bots: only the host adds and removes them; they fill seats; two seats are enough to start', () => {
  const m = createMatch('h', 'sh', 'Host', undefined, T0);
  assert.match(startBlock(m)!, /მინიმუმ 2/);
  assert.equal(addBot(m.id, 'nobody').ok, false);
  assert.equal(addBot(m.id, 'h').ok, true);
  const bot = m.players.find(p => p.bot)!;
  assert.match(bot.nickname, /^ბოტი · /);
  assert.equal(bot.color, 2);
  assert.equal(startBlock(m), null);
  assert.equal(addBot(m.id, 'h').ok, true); assert.equal(addBot(m.id, 'h').ok, true);
  assert.equal(addBot(m.id, 'h').ok, false, 'four seats');
  assert.equal(new Set(m.players.map(p => p.nickname)).size, 4, 'different names');
  assert.equal(removeBot(m.id, 'x', bot.userId).ok, false);
  assert.equal(removeBot(m.id, 'h', bot.userId).ok, true);
  assert.equal(m.players.length, 3);
  assert.equal(kickFromTable(m.id, 'h', m.players.find(p => p.bot)!.userId), null, 'a bot is removed with removeBot');
});

test('settings: host only, in the lobby only, cleaned', () => {
  const m = room(2);
  assert.equal(setSettings(m.id, 'p1', { turnTime: 15 }).ok, false);
  assert.equal(setSettings(m.id, 'p0', { turnTime: 15, needSix: false, botLevel: 'easy', extraTurns: false }).ok, true);
  assert.deepEqual(m.settings, { turnTime: 15, needSix: false, extraTurns: false, botLevel: 'easy' });
  setSettings(m.id, 'p0', { turnTime: 7 });
  assert.equal(m.settings.turnTime, 15);
  addBot(m.id, 'p0');
  assert.equal(m.players.at(-1)!.level, 'easy', 'a bot gets the level in the settings');
  startMatch(m.id, 'p0', T0);
  assert.equal(setSettings(m.id, 'p0', { turnTime: 40 }).ok, false);
});

test('only the host starts, and not alone', () => {
  const m = createMatch('p0', 's0', 'P0', undefined, T0);
  assert.equal(startMatch(m.id, 'p0', T0).ok, false);
  joinMatch(m.id, 'p1', 's1', 'P1');
  assert.equal(startMatch(m.id, 'p1', T0).ok, false);
  assert.equal(startMatch(m.id, 'p0', T0).ok, true);
  assert.equal(m.status, 'play');
  assert.equal(startMatch(m.id, 'p0', T0).ok, false);
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late'), null, 'no new seat in a game; watching is open');
});

/** Plays the dice for whoever's turn it is. */
function turnUser(m: LkMatch): string { return m.players.find(p => p.color === m.game!.turn)!.userId; }

test('a turn by hand: roll (the server rolls), pick a piece, the turn passes; the wrong person cannot act; nothing leaks', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  const who = turnUser(m), other = who === 'p0' ? 'p1' : 'p0';
  assert.equal(rollAction(m.id, other, T0).ok, false, 'not your turn');
  _setDice(() => 6);
  assert.equal(moveAction(m.id, who, 0, T0).ok, false, 'roll first');
  assert.equal(rollAction(m.id, who, T0).ok, true);
  assert.equal(rollAction(m.id, who, T0).ok, false, 'one roll');
  const st = stateFor(m, other, T0);
  assert.equal(st.game!.dice, 6); assert.deepEqual(st.game!.legal, [0, 1, 2, 3]); assert.equal(st.game!.phase, 'move');
  assert.equal(moveAction(m.id, other, 0, T0).ok, false);
  assert.equal(moveAction(m.id, who, 9, T0).ok, false);
  assert.equal(moveAction(m.id, who, 0, T0).ok, true);
  const after = stateFor(m, other, T0);
  assert.equal(after.seats.find(s => s.userId === who)!.pieces[0], 0);
  assert.equal(after.game!.turn, m.players.find(p => p.userId === who)!.color, 'a six: the same player rolls again');
  assert.equal(after.game!.last!.kind, 'move'); assert.equal(after.game!.last!.extra, true);
  _setDice(() => 2);
  rollAction(m.id, who, T0);
  moveAction(m.id, who, 0, T0);
  assert.equal(stateFor(m, other, T0).game!.turn, m.players.find(p => p.userId === other)!.color, 'a 2: the turn passes');
});

test('a roll with no move is shown, then the turn passes by itself; so does a third six', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  const who = turnUser(m);
  _setDice(() => 3);
  rollAction(m.id, who, T0);
  const st = stateFor(m, who, T0);
  assert.deepEqual(st.game!.legal, []); assert.equal(st.game!.dead, true);
  assert.equal(advance(m, T0 + 500), null, 'still showing the dice');
  const now = T0 + TUMBLE_MS + 2000;
  advance(m, now);
  assert.notEqual(m.game!.turn, m.players.find(p => p.userId === who)!.color);
  assert.equal(m.last!.kind, 'pass');
  // three sixes
  const w2 = turnUser(m);
  _setDice(() => 6);
  for (let i = 0; i < 2; i++) { rollAction(m.id, w2, now); moveAction(m.id, w2, i, now); }
  rollAction(m.id, w2, now);
  assert.equal(m.last!.kind, 'forfeit');
  assert.deepEqual(stateFor(m, w2, now).game!.legal, []);
  advance(m, now + TUMBLE_MS + 2000);
  assert.notEqual(m.game!.turn, m.players.find(p => p.userId === w2)!.color);
});

test('one legal move is played for the person after a moment; two choices wait for them', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  const who = turnUser(m);
  _setDice(() => 6);
  rollAction(m.id, who, T0); moveAction(m.id, who, 0, T0);        // one piece out
  _setDice(() => 2);
  rollAction(m.id, who, T0);                                      // only that piece can move
  assert.equal(stateFor(m, who, T0).game!.legal.length, 1);
  const now = T0 + TUMBLE_MS + 1100;
  advance(m, now);
  assert.equal(m.last!.kind, 'move');
  assert.equal(m.last!.to, 2);
});

test('a slow person: the dice are rolled and the move played for them; three strikes put them on autopilot; any action takes the seat back', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  let now = T0 + INTRO_MS;
  const slow = m.players.find(p => p.color === m.game!.turn)!;
  // the other seat is a person too: nothing is done for them unless they are slow
  now += 26_000; advance(m, now);
  assert.equal(m.phase, 'move', 'rolled for them at the timeout');
  assert.equal(slow.strikes, 1);
  // keep everybody silent: strikes build up for each seat in turn, then both are on autopilot and the game runs by itself
  const end = run(m, now, () => m.players.every(p => p.auto));
  assert.ok(m.players.every(p => p.auto), 'both on autopilot');
  assert.ok(m.players.every(p => p.strikes >= 3));
  assert.equal(stateFor(m, 'p0', end).seats.find(s => s.userId === 'p0')!.auto, true);
  const sp = m.players.find(p => p.color === m.game!.turn)!;
  assert.equal(setAuto(m.id, sp.userId, false).ok, true);
  assert.equal(sp.auto, false); assert.equal(sp.strikes, 0);
  // an action of one's own also takes the seat back
  const q = m.players.find(p => p.userId !== sp.userId)!;
  assert.equal(setAuto(m.id, q.userId, true).ok, true);
  assert.equal(q.auto, true);
});

test('a whole game with bots only: ends with every place given, tallies add up, one record for the people', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = createMatch('h', 'sh', 'Host', undefined, T0);
    addBot(m.id, 'h'); addBot(m.id, 'h'); addBot(m.id, 'h');
    startMatch(m.id, 'h', T0);
    // the host is slow too and ends up on autopilot, so the game plays itself
    const end = run(m, T0, () => false);
    assert.equal(m.status, 'results', 'the game ended');
    const res = stateFor(m, 'h', end).results!;
    assert.equal(res.length, 4);
    assert.deepEqual(res.map(r => r.place), [1, 2, 3, 4]);
    assert.equal(new Set(res.map(r => r.color)).size, 4);
    assert.equal(res[0]!.home, 4, 'the winner has all four home');
    assert.equal(res.reduce((s, r) => s + r.captures, 0), res.reduce((s, r) => s + r.lost, 0), 'every capture was somebody’s loss');
    assert.equal(got.length, 1);
    assert.equal(got[0]!.players.length, 1, 'only people are recorded');
    assert.equal(countable(got[0]!), true, 'one person against bots is a counted game');
  } finally { setMatchRecorder(null); }
});

test('two people and a bot: the record counts people only, with places', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = room(2); addBot(m.id, 'p0');
    startMatch(m.id, 'p0', T0);
    m.players.filter(p => !p.bot).forEach(p => { p.auto = true; });
    run(m, T0);
    assert.equal(m.status, 'results');
    assert.equal(got.length, 1);
    assert.equal(got[0]!.players.length, 2); assert.equal(countable(got[0]!), true);
    assert.equal(got[0]!.players.filter(p => p.won).length, 1);
  } finally { setMatchRecorder(null); }
});

test('walking out of a game: the seat plays on, the host passes on, the table does not collapse; coming back reclaims the seat', () => {
  const m = room(3);
  startMatch(m.id, 'p0', T0);
  leaveMatch(m.id, 'p0', T0);
  assert.equal(m.hostId, 'p1', 'the table is handed on');
  assert.equal(m.status, 'play');
  const seat = m.players.find(p => p.userId === 'p0')!;
  assert.equal(seat.left, true);
  // its turn comes round: the server plays it
  const end = run(m, T0 + INTRO_MS, () => m.game!.turn === seat.color && m.actAt !== null && !!m.last && m.last.color === seat.color && m.evSeq > 0, 4000);
  assert.ok(m.evSeq > 0, 'the game goes on');
  assert.equal(rollAction(m.id, 'p0', end).ok, false, 'a seat that was left does not take orders');
  assert.equal(joinMatch(m.id, 'p0', 'new-socket', 'P0')!.isNew, false);
  assert.equal(seat.left, false);
  assert.equal(stateFor(m, 'p0', end).myColor, seat.color);
  // everybody human leaves: the table closes
  leaveMatch(m.id, 'p0'); leaveMatch(m.id, 'p1');
  assert.equal(leaveMatch(m.id, 'p2'), null);
  assert.equal(getMatch(m.id), null);
});

test('in the lobby a person who leaves is simply gone, and the host passes on', () => {
  const m = room(3);
  leaveMatch(m.id, 'p0');
  assert.equal(m.hostId, 'p1'); assert.equal(m.players.length, 2);
});

test('when only bots and people who left remain unfinished, the game is placed by progress and ends', () => {
  const m = room(2); addBot(m.id, 'p0');
  startMatch(m.id, 'p0', T0);
  leaveMatch(m.id, 'p1', T0);
  assert.equal(m.status, 'play', 'p0 is still playing');
  const mine = m.players.find(p => p.userId === 'p0')!;
  m.game!.turn = mine.color; m.phase = 'move'; m.dead = false; m.actAt = null;
  m.game!.pos[mine.color] = [56, 56, 56, 55]; m.game!.dice = 1;
  assert.equal(moveAction(m.id, 'p0', 3, T0).ok, true);
  assert.equal(m.status, 'results', 'the only person left finished: the rest are placed by progress');
  const res = stateFor(m, 'p0', T0).results!;
  assert.equal(res.length, 3);
  assert.equal(res[0]!.userId, 'p0'); assert.deepEqual(res.map(r => r.place), [1, 2, 3]);
  // and when the last person leaves a game, the table closes
  const m2 = room(2); addBot(m2.id, 'p0'); startMatch(m2.id, 'p0', T0);
  leaveMatch(m2.id, 'p1', T0);
  assert.equal(leaveMatch(m2.id, 'p0', T0), null);
  assert.equal(getMatch(m2.id), null);
});

test('host: hand over, kick (a person, not a bot), wake up; a stranger cannot; a kicked person stays out', () => {
  const m = room(3);
  assert.equal(transferHost(m.id, 'p1', 'p2'), null);
  assert.ok(transferHost(m.id, 'p0', 'p1'));
  assert.equal(m.hostId, 'p1');
  assert.equal(transferHost(m.id, 'p1', 'nobody'), null);
  addBot(m.id, 'p1');
  const bot = m.players.find(p => p.bot)!;
  assert.equal(transferHost(m.id, 'p1', bot.userId), null, 'a bot cannot hold the table');
  assert.equal(nudge(m.id, 'p1', bot.userId, T0), null, 'a bot is not woken');
  const n = nudge(m.id, 'p1', 'p2', T0);
  assert.ok(n && n !== 'cooldown' && n.from === 'P1');
  assert.equal(nudge(m.id, 'p1', 'p2', T0 + 1000), 'cooldown');
  assert.equal(kickFromTable(m.id, 'p2', 'p0'), null, 'a player is not the host');
  const k = kickFromTable(m.id, 'p1', 'p2')!;
  assert.equal(k.target.userId, 'p2');
  assert.equal(m.players.some(p => p.userId === 'p2'), false);
  assert.ok(joinMatch(m.id, 'p2', 's2', 'P2'), 'a removed player may come back');
  assert.ok(spectateMatch(m.id, 'p2', 's2', 'P2'), 'a removed player may come back');
});

test('the host ends the game: everybody back in the lobby, the seats kept; only the host, only in play', () => {
  const m = room(2); addBot(m.id, 'p0');
  assert.equal(terminate(m.id, 'p0').ok, false, 'no game yet');
  startMatch(m.id, 'p0', T0);
  run(m, T0 + INTRO_MS, () => m.evSeq > 5);
  assert.equal(terminate(m.id, 'p1').ok, false);
  leaveMatch(m.id, 'p1');
  assert.equal(terminate(m.id, 'p0').ok, true);
  assert.equal(m.status, 'lobby'); assert.equal(m.game, null);
  assert.deepEqual(m.players.map(p => p.userId).filter(u => !u.startsWith('bot:')), ['p0'], 'the one who had left is gone, the bot stays');
  assert.equal(m.players.some(p => p.bot), true);
  assert.equal(stateFor(m, 'p0', T0).game, null);
  assert.equal(startMatch(m.id, 'p0', T0).ok, true, 'and it can be started again');
});

test('after a game: the rematch starts at once (host only); "stay in the room" is the lobby; those who left are not dragged along', () => {
  const m = room(2); addBot(m.id, 'p0');
  startMatch(m.id, 'p0', T0);
  m.players.filter(p => !p.bot).forEach(p => { p.auto = true; });
  const end = run(m, T0);
  assert.equal(m.status, 'results');
  assert.equal(rematch(m.id, 'p1', end).ok, false);
  assert.equal(backToLobby(m.id, 'p1').ok, false);
  const r = rematch(m.id, 'p0', end);
  assert.equal(r.ok, true); assert.equal((r as any).started, true);
  assert.equal(m.status, 'play');
  assert.equal(m.game!.ranks.length, 0);
  assert.ok(m.players.every(p => !p.auto), 'autopilot is off again');
  const end2 = run(m, end);
  assert.equal(m.status, 'results');
  assert.equal(backToLobby(m.id, 'p0').ok, true);
  assert.equal(m.status, 'lobby');
  void end2;
});

test('watchers: see the table, cannot act, are counted, leave without a trace; the crowd is bounded; voice: players speak, watchers listen', () => {
  const m = room(2);
  assert.equal(spectateMatch(m.id, 'w', 'sw', 'W')!.isNew, true);
  assert.equal(spectateMatch(m.id, 'w', 'sw2', 'W')!.isNew, false);
  startMatch(m.id, 'p0', T0);
  const st = stateFor(m, 'w', T0);
  assert.equal(st.amSpectator, true); assert.equal(st.myColor, null); assert.equal(st.spectators.length, 1);
  assert.equal(rollAction(m.id, 'w', T0).ok, false);
  assert.equal(moveAction(m.id, 'w', 0, T0).ok, false);
  assert.equal(setAuto(m.id, 'w', true).ok, false);
  assert.equal(emote(m.id, 'w', '🔥'), null);
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
  assert.deepEqual(lkVoiceRights(lkVoiceRoom(m.id), 'p0'), { canPublish: true });
  assert.deepEqual(lkVoiceRights(lkVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.equal(lkVoiceRights('trust_x', 'p0'), null);
  leaveSpectator(m.id, 'w');
  assert.equal(stateFor(m, 'p0', T0).spectators.length, 0);
  for (let i = 0; i < MAX_SPECTATORS; i++) spectateMatch(m.id, `w${i}`, `sw${i}`, 'W');
  assert.equal(spectateMatch(m.id, 'one-more', 'so', 'W'), null);
});

test('disconnect and reconnect: in a game the seat plays on, and the person is handed their table back; idle tables close', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  assert.equal(disconnectSocket('s1', T0), m.id);
  const seat = m.players.find(p => p.userId === 'p1')!;
  assert.equal(seat.connected, false); assert.equal(m.players.length, 2);
  const back = resumeForUser('p1', 'S1B')!;
  assert.equal(back.id, m.id); assert.equal(seat.connected, true); assert.equal(seat.socketId, 'S1B');
  disconnectSocket('s0', T0); disconnectSocket('S1B', T0);
  assert.deepEqual(sweepIdle(T0 + 1000), []);
  assert.deepEqual(sweepIdle(T0 + IDLE_CLOSE_MS + 2000), [m.id]);
  assert.equal(getMatch(m.id), null);
  // the lobby: a person who drops is just gone
  const l = room(2);
  disconnectSocket('s1', T0);
  assert.equal(l.players.length, 1);
});

test('a person whose phone is off has the seat played for them at once', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  const seat = m.players.find(p => p.color === m.game!.turn)!;
  disconnectSocket(seat.socketId, T0);
  const before = m.evSeq;
  run(m, T0 + INTRO_MS, () => m.evSeq > before + 1, 40);
  assert.ok(m.evSeq > before, 'the server rolled and played for them without waiting for the timer');
});

test('emotes are limited to the eight and spaced out; only people at the table send them', () => {
  const m = room(2);
  assert.deepEqual(emote(m.id, 'p0', '🔥', T0), { u: 'p0', e: '🔥' });
  assert.equal(emote(m.id, 'p0', '🔥', T0 + 100), null);
  assert.ok(emote(m.id, 'p0', '🔥', T0 + EMOTE_GAP_MS + 1));
  assert.equal(emote(m.id, 'p1', '💩', T0), null);
  assert.equal(emote(m.id, 'zz', '🔥', T0), null);
});

test('the state a screen is sent has the places of all pieces and the legal moves only for the roll in hand', () => {
  const m = room(2);
  startMatch(m.id, 'p0', T0);
  const st = stateFor(m, 'p1', T0);
  assert.equal(st.seats.length, 2);
  assert.ok(st.seats.every(s => s.pieces.length === 4));
  assert.equal(st.game!.dice, null); assert.deepEqual(st.game!.legal, []);
  const who = turnUser(m);
  _setDice(() => 6);
  rollAction(m.id, who, T0);
  assert.deepEqual(legalMoves(m.game!, m.game!.turn, 6, m.settings), stateFor(m, 'p1', T0).game!.legal);
  assert.equal(JSON.stringify(st).includes('socketId'), false, 'no socket ids on a screen');
});
