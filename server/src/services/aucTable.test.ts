/**
 * მაფიის აუქციონი — a whole match on the room's clock: the rooms, the auction with every person a captain and the lots
 * from the list, the passes, the hand-out, the drum roll, the places and the record; and that nothing a screen is sent
 * carries a strength or a sum.
 *
 *   npx tsx --test src/services/aucTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, leaveMatch, kickFromTable, startMatch, advance, bid, passBid, rematch, stateFor, startBlock, listMatches,
  listWatchable, aucVoiceRights, aucVoiceRoom, setMatchRecorder, emote, disconnectSocket, resumeForUser, sweepIdle, getMatch, _reset, _setRng,
  INTRO_MS, SOLD_GAP_MS, HANDOUT_MS, REVEAL_MS, MAX_PLAYERS, EMOTE_GAP_MS, IDLE_CLOSE_MS, type AucMatch,
} from './aucService.js';
import { COINS, TEAM_SIZE, LOT_FIRST_MS, type PoolEntry } from './aucCore.js';
import type { MatchRecord } from './aucStats.js';
import { countable } from './aucStats.js';

beforeEach(() => {
  _reset();
  let s = 42;
  _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; });
});

const T0 = 1_800_000_000_000;
/** A list of ten: names and strengths (the strengths go only to the room). */
const POOL: PoolEntry[] = Array.from({ length: 10 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: i + 1 }));

function twoPlayers(): AucMatch {
  const m = createMatch('h0', 's0', 'Alpha', undefined, T0);
  joinMatch(m.id, 'h1', 's1', 'Beta');
  return m;
}

/**
 * The auction, the way two people might play it: the captain whose turn it is bids the least on each lot, the others
 * pass, so a lot goes at once. Returns the clock at the end of the auction.
 */
function runAuction(m: AucMatch, now: number, who: (lotNo: number) => string | null = n => m.captains[n % m.captains.length]!): number {
  now = Math.max(now, m.deadline); advance(m, now);
  let guard = 0;
  while (m.phase === 'auction' && guard++ < 400) {
    const st = m.auction!;
    if (st.lot) {
      const buyer = who(st.shown);
      let bought = false;
      if (buyer && bid(m.id, buyer, st.lot.price + 1, now).ok) bought = true;
      for (const c of m.captains) if (c !== st.lot.leader) passBid(m.id, c);
      if (!bought && buyer) { /* the buyer is full: the others passed */ }
      advance(m, now);
    } else {
      now = Math.max(now, m.nextLotAt); advance(m, now);
    }
  }
  return now;
}

test('a room: the host first, up to twelve, and two people at least to start', () => {
  const m = createMatch('h0', 's0', 'Alpha', undefined, T0);
  assert.match(startBlock(m)!, /2/);
  for (let i = 1; i < MAX_PLAYERS; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.equal(joinMatch(m.id, 'late', 'sl', 'Late'), null);
  assert.equal(listMatches().length, 0);
  leaveMatch(m.id, 'u11');
  assert.equal(listMatches().length, 1);
  assert.equal(startBlock(m), null);
  assert.ok(spectateMatch(m.id, 'w', 'sw', 'Watcher'));
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
});

test('starting: the host only, every person a captain, no computer players, and the list must hold three for each', () => {
  const m = twoPlayers();
  assert.equal(startMatch(m.id, 'h1', POOL, T0).ok, false, 'not the host');
  const empty = startMatch(m.id, 'h0', [], T0);
  assert.equal(empty.ok, false);
  assert.match((empty as { error: string }).error, /ცარიელია/);
  const short = startMatch(m.id, 'h0', POOL.slice(0, 5), T0);
  assert.match((short as { error: string }).error, /6/);
  const r = startMatch(m.id, 'h0', POOL, T0);
  assert.equal(r.ok, true);
  assert.deepEqual(m.captains, ['h0', 'h1']);
  assert.equal(m.lots.size, 10);
  assert.equal(m.auction!.queue.length, 10);
  assert.equal(m.phase, 'intro');
  assert.equal(startMatch(m.id, 'h0', POOL, T0).ok, false, 'already begun');
  // twelve people need thirty-six on the list
  _reset();
  const big = createMatch('a0', 'x0', 'A0', undefined, T0);
  for (let i = 1; i < 12; i++) joinMatch(big.id, `a${i}`, `x${i}`, `A${i}`);
  assert.match((startMatch(big.id, 'a0', POOL, T0) as { error: string }).error, /36/);
});

test('the lots come up one at a time; a bid leads, a pass is a pass; when everybody else has passed it is sold at once', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', POOL, T0);
  assert.equal(advance(m, T0 + INTRO_MS - 1), null);
  let now = T0 + INTRO_MS;
  advance(m, now);
  assert.equal(m.phase, 'auction');
  const lot = m.auction!.lot!;
  assert.equal(m.deadline, now + LOT_FIRST_MS);
  assert.equal(bid(m.id, 'h1', 1, now).ok, true);
  const view = stateFor(m, 'h0', now);
  assert.equal(view.lot!.price, 1);
  assert.equal(view.lot!.leaderName, 'Beta');
  assert.equal(view.lot!.number, 1);
  assert.equal(view.me.canBid, true);
  assert.equal(view.me.minBid, 2);
  assert.equal(view.me.maxBid, COINS - (TEAM_SIZE - 1));
  assert.equal(bid(m.id, 'h0', 1, now).ok, false, 'not below the leader + 1');
  assert.equal(passBid(m.id, 'h1').ok, false, 'the leader cannot pass');
  assert.equal(stateFor(m, 'h0', now).me.canPass, true);
  assert.equal(passBid(m.id, 'h0').ok, true);
  now += 300;
  advance(m, now);
  assert.equal(m.auction!.lot, null, 'sold at once, not at the end of the time');
  assert.deepEqual(m.auction!.teams.h1!.members, [lot.id]);
  const between = stateFor(m, 'h0', now);
  assert.equal(between.lastSale!.captainName, 'Beta');
  assert.equal(between.lastSale!.price, 1);
  assert.equal(between.lastSale!.name, m.lots.get(lot.id)!.name);
  assert.equal(advance(m, now + SOLD_GAP_MS - 1), null, 'a moment to see who got it');
  advance(m, now + SOLD_GAP_MS);
  assert.ok(m.auction!.lot && m.auction!.lot.id !== lot.id, 'the next lot');
  // nobody wants it: both pass, it is set aside
  passBid(m.id, 'h0'); passBid(m.id, 'h1');
  advance(m, now + SOLD_GAP_MS + 10);
  assert.equal(m.auction!.unsold.length, 1);
  assert.equal(stateFor(m, 'h0', now + SOLD_GAP_MS + 10).lastSale!.captain, null);
});

test('a lot nobody touches ends with its time; an offline captain is waited for until then', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', POOL, T0);
  const now = T0 + INTRO_MS;
  advance(m, now);
  disconnectSocket('s1', now);
  passBid(m.id, 'h0');
  assert.equal(advance(m, now + 1000), null, 'h1 is offline but still in: waited for');
  advance(m, now + LOT_FIRST_MS);
  assert.equal(m.auction!.lot, null);
  assert.equal(m.auction!.unsold.length, 1);
});

test('the whole match: three each, the coins add up, the drum roll, the places by the hidden sums, and the record', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = twoPlayers();
    spectateMatch(m.id, 'w', 'sw', 'W');
    startMatch(m.id, 'h0', POOL, T0);
    let now = runAuction(m, T0 + INTRO_MS);
    assert.equal(m.phase, 'reveal', 'every team full: no hand-out');
    const st = m.auction!;
    for (const c of m.captains) {
      assert.equal(st.teams[c]!.members.length, TEAM_SIZE);
      const spent = st.teams[c]!.buys.reduce((s, b) => s + b.price, 0);
      assert.equal(st.teams[c]!.coinsLeft, COINS - spent);
    }
    assert.equal(new Set(m.captains.flatMap(c => st.teams[c]!.members)).size, 6, 'nobody on two teams');
    assert.equal(stateFor(m, 'h0', now).final, null, 'nothing before the drum roll is over');
    now += REVEAL_MS; advance(m, now);
    assert.equal(m.status, 'results');
    const fin = stateFor(m, 'h0', now).final!;
    assert.equal(fin.teams.length, 2);
    const power = (c: string) => st.teams[c]!.members.reduce((s, id) => s + m.lots.get(id)!.strength, 0);
    const best = [...m.captains].sort((a, b) => power(b) - power(a))[0]!;
    if (power('h0') !== power('h1')) assert.deepEqual(fin.winners, [best]);
    assert.equal(fin.teams[0]!.place, 1);
    assert.equal(fin.teams[0]!.members.length, 3);
    assert.equal(got.length, 1);
    const rec = got[0]!;
    assert.equal(countable(rec), true);
    assert.equal(rec.players.length, 2);
    assert.equal(rec.teams.length, 2);
    assert.ok(rec.teams.every(t => t.members.length === 3));
    assert.equal(rec.players.find(p => p.userId === best)!.won, power('h0') !== power('h1') ? true : rec.players.find(p => p.userId === best)!.won);
    // never a strength, never a sum, for anybody — not in play, not in the results, not in the record
    for (const who of ['h0', 'h1', 'w']) {
      const json = JSON.stringify(stateFor(m, who, now));
      assert.equal(/strength|power/i.test(json), false, `nothing of strength for ${who}`);
    }
    assert.equal(/strength|power/i.test(JSON.stringify(rec)), false);
    assert.equal(rematch(m.id, 'h1').ok, false);
    assert.equal(rematch(m.id, 'h0').ok, true);
    assert.equal(m.status, 'lobby');
    assert.equal(m.lots.size, 0);
  } finally { setMatchRecorder(null); }
});

test('nobody bids at all: the lots run out and the set-aside are handed out for nothing', () => {
  const m = twoPlayers();
  startMatch(m.id, 'h0', POOL, T0);
  let now = runAuction(m, T0 + INTRO_MS, () => null);
  assert.equal(m.phase, 'handout');
  assert.equal(m.auction!.unsold.length, 0);
  for (const c of m.captains) {
    assert.equal(m.auction!.teams[c]!.members.length, 3);
    assert.deepEqual(m.auction!.teams[c]!.buys.map(b => b.price), [0, 0, 0]);
  }
  assert.equal(stateFor(m, 'h0', now).handedOut.length, 6);
  now += HANDOUT_MS; advance(m, now);
  assert.equal(m.phase, 'reveal');
  now += REVEAL_MS; advance(m, now);
  assert.equal(m.status, 'results');
});

test('a captain who walks out: not waited for; their team is filled at the end and still placed', () => {
  const m = createMatch('h0', 's0', 'Alpha', undefined, T0);
  joinMatch(m.id, 'h1', 's1', 'Beta');
  joinMatch(m.id, 'h2', 's2', 'Gamma');
  startMatch(m.id, 'h0', POOL, T0);
  leaveMatch(m.id, 'h2');
  let now = runAuction(m, T0 + INTRO_MS, n => (n % 2 ? 'h0' : 'h1'));
  assert.equal(m.phase, 'handout', 'the one who left is short, and is given players');
  assert.equal(m.auction!.teams.h2!.members.length, 3);
  assert.equal(stateFor(m, 'h0', now).teams.find(t => t.captain === 'h2')!.left, true);
  now += HANDOUT_MS + REVEAL_MS; advance(m, now - REVEAL_MS); advance(m, now);
  assert.equal(m.status, 'results');
  assert.equal(stateFor(m, 'h0', now).final!.teams.length, 3);
  assert.equal(bid(m.id, 'h2', 1, now).ok, false);
});

test('a watcher, a stranger, or anybody after the auction cannot bid', () => {
  const m = twoPlayers();
  spectateMatch(m.id, 'w', 'sw', 'W');
  startMatch(m.id, 'h0', POOL, T0);
  advance(m, T0 + INTRO_MS);
  assert.equal(bid(m.id, 'w', 1, T0 + INTRO_MS).ok, false);
  assert.equal(passBid(m.id, 'w').ok, false);
  assert.equal(bid(m.id, 'stranger', 1, T0 + INTRO_MS).ok, false);
  assert.equal(bid('nope', 'h0', 1, T0).ok, false);
  const w = stateFor(m, 'w', T0 + INTRO_MS);
  assert.equal(w.amSpectator, true);
  assert.equal(w.me.captain, false);
  assert.equal(w.me.canBid, false);
  assert.deepEqual(Object.keys(stateFor(m, 'h0', T0)).sort(), Object.keys(w).sort());
  runAuction(m, T0 + INTRO_MS);
  assert.equal(bid(m.id, 'h0', 1, T0 + 999_999).ok, false);
});

test('voice: anybody at the table speaks; a watcher only listens. Shouts are few.', () => {
  const m = twoPlayers();
  spectateMatch(m.id, 'w', 'sw', 'W');
  assert.equal(aucVoiceRoom(m.id), `auc_${m.id}`);
  assert.deepEqual(aucVoiceRights(aucVoiceRoom(m.id), 'h0'), { canPublish: true });
  assert.deepEqual(aucVoiceRights(aucVoiceRoom(m.id), 'w'), { canPublish: false });
  assert.equal(aucVoiceRights('gal_x', 'h0'), null);
  assert.ok(emote(m.id, 'h0', '💰', T0));
  assert.equal(emote(m.id, 'h0', '💰', T0 + 5), null);
  assert.ok(emote(m.id, 'h0', '💰', T0 + EMOTE_GAP_MS + 5));
  assert.equal(emote(m.id, 'w', '💰', T0 + 99_999), null);
});

test('leaving, dropping and coming back; a room nobody is in is swept; a kicked player stays out', () => {
  const m = twoPlayers();
  leaveMatch(m.id, 'h1');
  assert.equal(m.players.length, 1);
  joinMatch(m.id, 'h1', 's1', 'Beta');
  startMatch(m.id, 'h0', POOL, T0);
  assert.equal(disconnectSocket('s1', T0 + 1), m.id);
  assert.equal(resumeForUser('h1', 's1b')!.id, m.id);
  assert.equal(m.players.find(p => p.userId === 'h1')!.socketId, 's1b');
  assert.equal(resumeForUser('nobody', 'x'), null);
  for (const s of ['s0', 's1b']) disconnectSocket(s, T0);
  assert.deepEqual(sweepIdle(T0 + IDLE_CLOSE_MS + 5000), [m.id]);
  assert.equal(getMatch(m.id), null);
  const k = twoPlayers();
  assert.ok(kickFromTable(k.id, 'h0', 'h1'));
  assert.equal(joinMatch(k.id, 'h1', 's1', 'Beta'), null);
  spectateMatch(k.id, 'w', 'sw', 'W');
  assert.ok(kickFromTable(k.id, 'h0', 'w'));
  assert.equal(k.spectators.some(s => s.userId === 'w'), false);
});
