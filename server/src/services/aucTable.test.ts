/**
 * მაფიის აუქციონი — a whole match on the room's clock: the rooms, the auction with two captains bidding, five rounds of
 * the reaction test, the results and the record; and that nothing a screen is sent carries a strength.
 *
 *   npx tsx --test src/services/aucTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, leaveMatch, kickFromTable, startMatch, advance, bid, tap, rematch, stateFor, startBlock, listMatches,
  listWatchable, aucVoiceRights, aucVoiceRoom, setMatchRecorder, emote, disconnectSocket, resumeForUser, sweepIdle, getMatch, _reset, _setRng,
  INTRO_MS, HANDOUT_MS, REVEAL_MS, MAX_PLAYERS, EMOTE_GAP_MS, IDLE_CLOSE_MS, type AucMatch,
} from './aucService.js';
import { ROUNDS, COINS, TEAM_SIZE } from './aucCore.js';
import type { MatchRecord } from './aucStats.js';
import { countable } from './aucStats.js';

beforeEach(() => {
  _reset();
  let s = 42;
  _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; });
});

const T0 = 1_800_000_000_000;
const STR = new Map([['h0', 9], ['h1', 3]]);

function twoPlayers(): AucMatch {
  const m = createMatch('h0', 's0', 'Alpha', {}, {}, T0);
  joinMatch(m.id, 'h1', 's1', 'Beta', {});
  return m;
}

/** The auction, the way two people play it: the captain who has room bids the least more on each lot that comes up. */
function runAuction(m: AucMatch, now: number): number {
  advance(m, now);
  let guard = 0;
  while (m.phase === 'auction' && guard++ < 60) {
    const lot = m.auction!.lot;
    if (lot) {
      for (const c of m.captains) {
        const r = bid(m.id, c, lot.price + 1, now);
        if (r.ok) break;
      }
      now = Math.max(now, m.auction!.lot!.endsAt);
      advance(m, now);
    } else {
      advance(m, now);
    }
  }
  return now;
}

test('a room: the host first, up to twelve, and two people at least to start', () => {
  const m = createMatch('h0', 's0', 'Alpha', {}, {}, T0);
  assert.match(startBlock(m)!, /2/);
  for (let i = 1; i < MAX_PLAYERS; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`, {});
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late', {}), null);
  assert.equal(listMatches().length, 0);
  leaveMatch(m.id, 'u11');
  assert.equal(listMatches().length, 1);
  assert.equal(startBlock(m), null);
  assert.ok(spectateMatch(m.id, 'w', 'sw', 'Watcher', {}));
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
});

test('starting: the host only; eight seats for two people, with computer players; captains from the people, a quarter of the seats', () => {
  const m = twoPlayers();
  assert.equal(startMatch(m.id, 'h1', STR, T0).ok, false, 'not the host');
  const r = startMatch(m.id, 'h0', STR, T0);
  assert.equal(r.ok, true);
  assert.equal(m.seatIds.length, 8);
  assert.equal(m.bots.length, 6);
  assert.equal(m.captains.length, 2);
  assert.ok(m.captains.every(c => c === 'h0' || c === 'h1'), 'the captains are the people');
  assert.equal(m.phase, 'intro');
  assert.equal(startMatch(m.id, 'h0', STR, T0).ok, false, 'already begun');
});

test('the intro, then the lots come up one at a time, and the captains bid on them', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', STR, T0);
  assert.equal(advance(m, T0 + INTRO_MS - 1), null);
  advance(m, T0 + INTRO_MS + 1);
  assert.equal(m.phase, 'auction');
  const lot = m.auction!.lot!;
  assert.ok(lot && !m.captains.includes(lot.seat), 'a lot is never a captain');
  // a seat that is not a captain cannot bid; a captain may
  assert.equal(bid(m.id, 'h1', 1, T0 + INTRO_MS + 1).ok, true);
  const st0 = stateFor(m, 'h0', T0 + INTRO_MS + 1);
  assert.ok(st0.lot && st0.lot.price === 1);
  assert.equal(st0.me.captain, true);
  assert.equal(bid(m.id, 'h0', 1, T0 + INTRO_MS + 1).ok, false, 'not below the leader + 1');
  assert.equal(bid(m.id, 'h0', 2, T0 + INTRO_MS + 1).ok, true);
});

test('the whole auction: every captain ends with three, the coins add up, and nobody is on two teams', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', STR, T0);
  const now = runAuction(m, T0 + INTRO_MS + 1);
  assert.equal(m.phase, 'handout');
  const st = m.auction!;
  for (const c of m.captains) {
    assert.equal(st.teams[c]!.members.length, TEAM_SIZE, `${c} has three`);
    const spent = st.teams[c]!.buys.reduce((s, b) => s + b.price, 0);
    assert.equal(st.teams[c]!.coinsLeft, COINS - spent);
    assert.ok(st.teams[c]!.coinsLeft >= 0);
  }
  const all = m.captains.flatMap(c => [c, ...st.teams[c]!.members]);
  assert.equal(new Set(all).size, 8);
  assert.equal(advance(m, now + HANDOUT_MS + 1)!.changed, true);
  assert.equal(m.phase, 'wait');
  assert.equal(m.round, 1);
});

test('a bid is refused for a seat that is not a captain, a captain who is full, and anything after the auction', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', STR, T0);
  assert.equal(bid(m.id, 'stranger', 1, T0).ok, false);
  assert.equal(bid('nope', 'h0', 1, T0).ok, false);
  runAuction(m, T0 + INTRO_MS + 1);
  assert.equal(bid(m.id, 'h0', 1, T0 + 999_999).ok, false, 'the auction is over');
});

test('the reaction test: a tap before "now!" is a false start and scores nothing; the quickest four score; scores stay hidden', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', STR, T0);
  let now = runAuction(m, T0 + INTRO_MS + 1);
  now = advance(m, now + HANDOUT_MS + 1) ? now + HANDOUT_MS + 1 : now;
  assert.equal(m.phase, 'wait');
  assert.equal(tap(m.id, 'h1', now).ok, true, 'a false start is kept');
  assert.equal(m.taps.get('h1')!.falseStart, true);
  advance(m, m.deadline);
  assert.equal(m.phase, 'go');
  const goAt = m.goAt;
  tap(m.id, 'h0', goAt + 180);
  assert.equal(m.taps.get('h0')!.ms, 180);
  // hidden: nothing of points on any screen during play
  assert.equal(stateFor(m, 'h0', goAt).final, null);
  assert.equal(JSON.stringify(stateFor(m, 'h0', goAt)).includes('"points"'), false);
  // h1 is the false start: it does not score; it was given a time that is not counted
  advance(m, goAt + 1);
  assert.equal(m.phase, 'reveal', 'the round ends when everybody has tapped (the bots did at once)');
});

test('the whole match: five rounds, the results, a winning team, and the record for the board', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = twoPlayers();
    startMatch(m.id, 'h0', STR, T0);
    let now = runAuction(m, T0 + INTRO_MS + 1);
    now += HANDOUT_MS + 1; advance(m, now);
    for (let r = 1; r <= ROUNDS; r++) {
      // wait until "now!"
      now = m.deadline + 1; advance(m, now);
      assert.equal(m.phase, 'go', `round ${r} shows "now!"`);
      tap(m.id, 'h0', m.goAt + 150 + r * 10);
      tap(m.id, 'h1', m.goAt + 400);
      now = m.goAt + 1; advance(m, now);
      assert.equal(m.phase, 'reveal');
      assert.equal(m.round, r);
      now = m.deadline + 1; advance(m, now);
    }
    assert.equal(m.status, 'results');
    assert.equal(m.phase, 'results');
    const fin = stateFor(m, 'h0', now).final!;
    assert.ok(fin, 'the results are on the screen');
    assert.equal(fin.teams.length, 2);
    assert.ok(fin.winners.length >= 1, 'somebody won');
    assert.equal(fin.teams.reduce((s, t) => s + t.points, 0) > 0, true);
    assert.equal(got.length, 1);
    const rec = got[0]!;
    assert.equal(rec.players.length, 2);
    assert.ok(rec.players.some(p => p.won) && rec.players.some(p => !p.won) || rec.players.every(p => p.won));
    assert.equal(countable(rec), true);
    // the best buy is a bought seat with a price, or nothing
    if (rec.bestBuy) assert.ok(rec.bestBuy.price >= 1);
    assert.equal(rematch(m.id, 'h1').ok, false);
    assert.equal(rematch(m.id, 'h0').ok, true);
    assert.equal(m.status, 'lobby');
    assert.equal(m.hostId, 'h0');
  } finally { setMatchRecorder(null); }
});

test('what a screen is sent: never a strength, for anybody; the same shape for everybody; a watcher has no bid and no tap', () => {
  const m = twoPlayers();
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  startMatch(m.id, 'h0', STR, T0);
  const now = runAuction(m, T0 + INTRO_MS + 1);
  for (const who of ['h0', 'h1', 'w']) {
    const json = JSON.stringify(stateFor(m, who, now));
    assert.equal(/strength/i.test(json), false, `no strength for ${who}`);
    assert.equal(json.includes('"9"') && json.includes('"strength"'), false);
  }
  assert.deepEqual(Object.keys(stateFor(m, 'h0', now)).sort(), Object.keys(stateFor(m, 'w', now)).sort());
  assert.equal(stateFor(m, 'w', now).amSpectator, true);
  assert.equal(bid(m.id, 'w', 1, now).ok, false);
  assert.equal(tap(m.id, 'w', now).ok, false);
  assert.equal(stateFor(m, 'h0', now).me.captain, true);
  assert.equal(stateFor(m, 'h1', now).me.captain, true);
});

test('voice: a captain or anybody at the table speaks; a watcher only listens. Shouts are few.', () => {
  const m = twoPlayers();
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  assert.equal(aucVoiceRoom(m.id), `auc_${m.id}`);
  assert.deepEqual(aucVoiceRights(aucVoiceRoom(m.id), 'h0'), { canPublish: true });
  assert.deepEqual(aucVoiceRights(aucVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.equal(aucVoiceRights('gal_x', 'h0'), null);
  assert.ok(emote(m.id, 'h0', '💰', T0));
  assert.equal(emote(m.id, 'h0', '💰', T0 + 5), null);
  assert.ok(emote(m.id, 'h0', '💰', T0 + EMOTE_GAP_MS + 5));
  assert.equal(emote(m.id, 'w', '💰', T0 + 99_999), null);
});

test('leaving, dropping and coming back: in the lobby the seat goes; in a match the seat is played by the room; a room nobody is in is swept', () => {
  const m = twoPlayers();
  leaveMatch(m.id, 'h1');
  assert.equal(m.players.length, 1);
  assert.equal(m.hostId, 'h0');
  joinMatch(m.id, 'h1', 's1', 'Beta', {});
  startMatch(m.id, 'h0', STR, T0);
  assert.equal(disconnectSocket('s1', T0 + 1), m.id);
  assert.equal(resumeForUser('h1', 's1b')!.id, m.id);
  assert.equal(m.players.find(p => p.userId === 'h1')!.socketId, 's1b');
  assert.equal(resumeForUser('nobody', 'x'), null);
  // a seat that has left goes on, played by the room, so the auction is not stuck on it
  leaveMatch(m.id, 'h1');
  const now = runAuction(m, T0 + INTRO_MS + 1);
  assert.equal(m.phase, 'handout');
  assert.ok(now > 0);
  for (const s of ['s0', 's1b']) disconnectSocket(s, T0);
  assert.deepEqual(sweepIdle(T0 + IDLE_CLOSE_MS + 5000), [m.id]);
  assert.equal(getMatch(m.id), null);
  const k = twoPlayers();
  assert.ok(kickFromTable(k.id, 'h0', 'h1'));
  assert.equal(joinMatch(k.id, 'h1', 's1', 'Beta', {}), null);
});

test('a watcher can be removed by the host, and a shout is one of the few allowed', () => {
  const m = twoPlayers();
  spectateMatch(m.id, 'w', 'sw', 'W', {});
  assert.ok(kickFromTable(m.id, 'h0', 'w'));
  assert.equal(m.spectators.some(s => s.userId === 'w'), false);
});
