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
  listWatchable, aucVoiceRights, aucVoiceRoom, setMatchRecorder, emote, disconnectSocket, resumeForUser, sweepIdle, getMatch, _reset, _setRng, _setStartSettings,
  INTRO_MS, SOLD_GAP_MS, HANDOUT_MS, REVEAL_MS, MAX_PLAYERS, EMOTE_GAP_MS, IDLE_CLOSE_MS, type AucMatch,
} from './aucService.js';
import { DEFAULT_SETTINGS, PLAIN_SETTINGS, TIMINGS, STEAL_FEE, type PoolEntry } from './aucCore.js';
import { setSettings, vetoBid, stealPlayer } from './aucService.js';
const COINS = DEFAULT_SETTINGS.coins, TEAM_SIZE = DEFAULT_SETTINGS.teamSize, LOT_FIRST_MS = TIMINGS.normal.first;
import type { MatchRecord } from './aucStats.js';
import { countable } from './aucStats.js';

beforeEach(() => {
  _reset();
  _setStartSettings(PLAIN_SETTINGS);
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
      assert.equal(/strength/i.test(json), false, `nothing of strength for ${who}`);
      assert.ok(stateFor(m, who, now).final!.teams.every(t => t.power === null && t.bonus === null), 'places only: no sums');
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
  assert.ok(joinMatch(k.id, 'h1', 's1', 'Beta'), 'a removed player may come back');
  spectateMatch(k.id, 'w', 'sw', 'W');
  assert.ok(kickFromTable(k.id, 'h0', 'w'));
  assert.equal(k.spectators.some(s => s.userId === 'w'), false);
});

test('the host\'s settings: only the host, only in the lobby; everybody sees them', () => {
  const m = twoPlayers();
  assert.equal(setSettings(m.id, 'h1', { coins: 10 }).ok, false);
  assert.equal(setSettings(m.id, 'h0', { coins: 10, teamSize: 2, market: 'scarce', extra: 0 }).ok, true);
  assert.equal(stateFor(m, 'h1', T0).settings.coins, 10);
  startMatch(m.id, 'h0', POOL, T0);
  assert.equal(setSettings(m.id, 'h0', { coins: 30 }).ok, false, 'not after the start');
  assert.equal(m.lots.size, 4, 'scarce, no extra: two teams of two');
  assert.equal(m.auction!.teams.h0!.coinsLeft, 10);
  assert.equal(stateFor(m, 'h0', T0).lotsLeft, 4);
});

test('a scarce market with closed boxes: the box has no name until it is bought; then everybody sees who it was', () => {
  const m = twoPlayers();
  setSettings(m.id, 'h0', { market: 'scarce', extra: 2, mystery: 'many' });
  startMatch(m.id, 'h0', POOL, T0);
  assert.equal(m.lots.size, 8);
  assert.equal(m.mystery.size, 4);
  let now = T0 + INTRO_MS; advance(m, now);
  // walk to a box
  let guard = 0;
  while (!m.mystery.has(m.auction!.lot!.id) && guard++ < 10) { passBid(m.id, 'h0'); passBid(m.id, 'h1'); advance(m, now); now += SOLD_GAP_MS; advance(m, now); }
  const id = m.auction!.lot!.id;
  const v = stateFor(m, 'h1', now);
  assert.equal(v.lot!.mystery, true);
  assert.equal(v.lot!.name, '🎁 საიდუმლო მოთამაშე');
  assert.equal(JSON.stringify(v).includes(m.lots.get(id)!.name), false, 'its name is nowhere');
  bid(m.id, 'h0', 1, now); passBid(m.id, 'h1'); advance(m, now);
  const after = stateFor(m, 'h1', now);
  assert.equal(after.lastSale!.name, m.lots.get(id)!.name, 'bought: the name is out');
  assert.ok(after.teams.find(t => t.captain === 'h0')!.members.some(x => x.name === m.lots.get(id)!.name));
});

test('sealed bids in a room: envelopes are not seen, then opened together for everybody', () => {
  const m = twoPlayers();
  setSettings(m.id, 'h0', { mode: 'sealed' });
  startMatch(m.id, 'h0', POOL, T0);
  const now = T0 + INTRO_MS; advance(m, now);
  assert.equal(bid(m.id, 'h0', 4, now).ok, true);
  const seen = stateFor(m, 'h1', now);
  assert.deepEqual(seen.lot!.sealedBy, ['h0']);
  assert.equal(seen.lot!.price, 0, 'not how much');
  assert.equal(seen.me.sealed, null);
  assert.equal(/"amount"/.test(JSON.stringify(seen)), false);
  assert.equal(stateFor(m, 'h0', now).me.sealed, 4);
  bid(m.id, 'h1', 2, now);
  advance(m, now + 10);
  const open = stateFor(m, 'h1', now + 10).lastSale!;
  assert.equal(open.captainName, 'Alpha'); assert.equal(open.price, 4);
  assert.deepEqual(open.bids, [{ captainName: 'Alpha', amount: 4 }, { captainName: 'Beta', amount: 2 }]);
});

test('twists in a room: veto and theft only when the host turned them on; everybody is told; the sums as far as allowed', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = twoPlayers();
    startMatch(m.id, 'h0', POOL, T0);
    let now = T0 + INTRO_MS; advance(m, now);
    assert.match((vetoBid(m.id, 'h0', now) as { error: string }).error, /გამორთულია/);
    _reset();
    const n = twoPlayers();
    setSettings(n.id, 'h0', { veto: true, steal: true, leftover: true, fate: true, reveal: 'all' });
    startMatch(n.id, 'h0', POOL, T0);
    now = T0 + INTRO_MS; advance(n, now);
    const first = n.auction!.lot!.id;
    bid(n.id, 'h1', 2, now);
    assert.equal(vetoBid(n.id, 'h0', now).ok, true);
    assert.equal(stateFor(n, 'h1', now).news!.kind, 'veto');
    assert.equal(stateFor(n, 'h1', now).lastSale!.vetoedByName, 'Alpha');
    assert.equal(n.auction!.teams.h1!.coinsLeft, 20);
    now += SOLD_GAP_MS; advance(n, now);
    assert.notEqual(n.auction!.lot!.id, first);
    bid(n.id, 'h1', 3, now); passBid(n.id, 'h0'); advance(n, now);
    const bought = n.auction!.teams.h1!.members[0]!;
    const targets = stateFor(n, 'h0', now).me.stealTargets;
    assert.equal(targets.length, 1);
    assert.equal(targets[0]!.cost, 3 + STEAL_FEE);
    assert.equal(stealPlayer(n.id, 'h0', 'h1', bought).ok, true);
    assert.equal(stateFor(n, 'h1', now).news!.kind, 'steal');
    assert.equal(stateFor(n, 'h1', now).news!.victimName, 'Beta');
    assert.equal(stateFor(n, 'h0', now).me.canSteal, false, 'once');
    now = runAuction(n, now);
    now += REVEAL_MS + HANDOUT_MS; advance(n, now); advance(n, now + REVEAL_MS + HANDOUT_MS); now += 2 * (REVEAL_MS + HANDOUT_MS); advance(n, now);
    assert.equal(n.status, 'results');
    const fin = stateFor(n, 'h1', now).final!;
    assert.ok(fin.teams.every(t => typeof t.power === 'number'), 'reveal: all — the sums are shown');
    assert.ok(fin.teams.every(t => typeof t.bonus === 'number'));
    assert.equal(fin.teams.flatMap(t => t.members).filter(x => x.fate).length, 2, 'fate touched one in each team');
    assert.ok(fin.teams.flatMap(t => t.members).some(x => x.stolen));
    assert.match(got[got.length - 1]!.mode!, /🦹🚫💰🎰/);
  } finally { setMatchRecorder(null); }
});

test('reveal "winner": only the first place shows its sum', () => {
  const m = twoPlayers();
  setSettings(m.id, 'h0', { reveal: 'winner' });
  startMatch(m.id, 'h0', POOL, T0);
  let now = runAuction(m, T0 + INTRO_MS);
  now += REVEAL_MS; advance(m, now);
  const fin = stateFor(m, 'h0', now).final!;
  for (const t of fin.teams) assert.equal(t.power !== null, t.place === 1);
});

test('📊 the market: a lot shows what it went for before (not a box); a sale above the best is a record; the match keeps its sales', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = twoPlayers();
    const market = new Map(POOL.map(e => [e.name, { count: 2, avg: 1.5, max: 2 }]));
    startMatch(m.id, 'h0', POOL, T0, market);
    let now = T0 + INTRO_MS; advance(m, now);
    const v = stateFor(m, 'h1', now);
    assert.deepEqual(v.lot!.market, { count: 2, avg: 1.5, max: 2 });
    bid(m.id, 'h0', 3, now); passBid(m.id, 'h1'); advance(m, now);
    const sale = stateFor(m, 'h1', now).lastSale!;
    assert.equal(sale.record, true, '3 beats the old best of 2');
    now += SOLD_GAP_MS; advance(m, now);
    bid(m.id, 'h1', 1, now); passBid(m.id, 'h0'); advance(m, now);
    assert.equal(stateFor(m, 'h1', now).lastSale!.record, false);
    now = runAuction(m, now + SOLD_GAP_MS);
    now += REVEAL_MS; advance(m, now);
    const sales = got[0]!.sales!;
    assert.equal(sales[0]!.price, 3);
    assert.ok(sales.every(s => s.price > 0));
    assert.equal(JSON.stringify(got[0]).includes('strength'), false);
  } finally { setMatchRecorder(null); }
});
