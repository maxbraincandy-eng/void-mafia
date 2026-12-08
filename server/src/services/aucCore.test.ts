/**
 * მაფიის აუქციონი — the rules: teams, the bids and what they may be, the lots, the points.
 *
 *   npx tsx --test src/services/aucCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  seatCount, captainCount, clampStrength, nameKey, parseStrengthList, newAuction, openNextLot, placeBid, closeLot, handOutUnsold, canBid,
  maxBid, scoreRound, botTime, teamResults, teamSeats, COINS, TEAM_SIZE, LOT_FIRST_MS, LOT_AFTER_BID_MS, LOT_CAP_MS, POINTS, type Seat,
} from './aucCore.js';

const id = (i: number) => `s${i}`;
const seats = (n: number): Seat[] => Array.from({ length: n }, (_, i) => ({ id: id(i), nickname: `P${i}`, human: i < 2, strength: 5 }));
const noShuffle = <T>(a: T[]): T[] => a;

test('the room: at least eight seats, always a multiple of four; a quarter of them are captains', () => {
  assert.equal(seatCount(2), 8);
  assert.equal(seatCount(5), 8);
  assert.equal(seatCount(8), 8);
  assert.equal(seatCount(9), 12);
  assert.equal(seatCount(12), 12);
  for (const h of [2, 3, 7, 9, 12]) assert.equal(seatCount(h) % 4, 0);
  assert.equal(captainCount(8), 2);
  assert.equal(captainCount(12), 3);
  // every captain fills their team from the others: seats - captains = captains * team size
  for (const S of [8, 12]) assert.equal(S - captainCount(S), captainCount(S) * TEAM_SIZE);
});

test('strength is a whole number 1 to 10, and anything else is the middle', () => {
  assert.equal(clampStrength(7), 7);
  assert.equal(clampStrength(14), 10);
  assert.equal(clampStrength(-3), 1);
  assert.equal(clampStrength('x'), 5);
  assert.equal(clampStrength(6.6), 7);
});

test('a name is matched by its letters and digits: a dash, an emoji or a capital does not matter', () => {
  assert.equal(nameKey('Y a V e L a'), nameKey('- Y a V e L a -'));
  assert.equal(nameKey('Nyx ❤️‍🔥'), nameKey('nyx'));
  assert.equal(nameKey('🎩mazana🎩'), 'mazana');
  assert.equal(nameKey('  ☆ ✧ '), '');
});

test('a pasted list: "name - 7" per line; numbering in front is ignored; repeats keep the first; unreadable lines are counted', () => {
  const text = [
    '1. Alpha - 7', '2. Beta_1 - 3', 'Gamma -', 'Delta - 14', 'Alpha - 2', '', '   ', 'junk line', '- Y a V e L a - - 9', '3 Ω - 1',
  ].join('\n');
  const r = parseStrengthList(text);
  assert.deepEqual(r.entries.map(e => [e.key, e.strength]), [['alpha', 7], ['beta1', 3], ['yavela', 9], ['ω', 1]]);
  assert.equal(r.duplicates, 1);
  assert.equal(r.skipped, 3, 'a line without a number, a number out of 1–10, and a junk line');
  const twice = parseStrengthList('a - 4\nA - 9');
  assert.equal(twice.entries[0]!.strength, 4, 'the first one stands');
});

test('the auction: the captains, the lots in a random order, twenty coins each', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  assert.deepEqual(st.order, ['s0', 's1']);
  assert.deepEqual(st.queue, ['s2', 's3', 's4', 's5', 's6', 's7']);
  assert.equal(st.teams.s0!.coinsLeft, COINS);
  assert.equal(st.lot, null);
});

test('a bid: at least one coin, each higher than the last, never more than the captain can still afford with their places to fill', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  openNextLot(st, 0);
  assert.equal(st.lot!.seat, 's2');
  assert.equal(canBid(st, 's2', 1).ok, false, 'not for oneself');
  assert.equal(canBid(st, 's0', 0).ok, false, 'at least one');
  assert.equal(placeBid(st, 's0', 1, 0).ok, true);
  assert.equal(placeBid(st, 's1', 1, 0).ok, false, 'not below the leader + 1');
  assert.equal(placeBid(st, 's1', 2, 0).ok, true);
  assert.equal(placeBid(st, 's1', 3, 0).ok, false, 'a captain who leads may not bid against themselves (s0 is behind now, s1 leads)');
  // the reserve: with 3 places open, a captain can bid at most 20 - 2 = 18
  assert.equal(maxBid(st.teams.s0!), COINS - (TEAM_SIZE - 1));
  assert.equal(placeBid(st, 's0', COINS - 1, 0).ok, false, 'above the reserve');
  assert.equal(placeBid(st, 's0', COINS - 2, 0).ok, true);
});

test('bids give the lot more time (up to a cap), and a lot with nobody\'s bid is set aside', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  openNextLot(st, 0);
  assert.equal(st.lot!.endsAt, LOT_FIRST_MS);
  placeBid(st, 's0', 1, 10_000);
  assert.equal(st.lot!.endsAt, 10_000 + LOT_AFTER_BID_MS);
  placeBid(st, 's1', 2, 60_000);
  assert.ok(st.lot!.endsAt <= LOT_CAP_MS, 'the cap holds');
  assert.equal(closeLot(st, 1000), null, 'not yet');
  const c = closeLot(st, st.lot!.endsAt)!;
  assert.equal(c.sold, true);
  assert.equal(st.teams.s1!.members[0], 's2');
  assert.equal(st.teams.s1!.coinsLeft, COINS - 2);
  openNextLot(st, 0);
  const u = closeLot(st, LOT_FIRST_MS)!;
  assert.equal(u.sold, false);
  assert.deepEqual(st.unsold, ['s3']);
});

test('the whole auction: every seat that is not a captain is bought, or set aside and handed out; teams end full', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  let now = 0;
  let guard = 0;
  while (!st.done && guard++ < 50) {
    openNextLot(st, now);
    if (!st.lot) break;
    // s0 bids on the first lot only; everyone else's lots go unsold
    if (st.lot.seat === 's2' || st.lot.seat === 's4') placeBid(st, st.teams.s0!.members.length < 3 ? 's0' : 's1', 1, now);
    now = st.lot.endsAt;
    closeLot(st, now);
  }
  assert.equal(st.done, true);
  handOutUnsold(st, noShuffle);
  for (const c of ['s0', 's1']) assert.equal(st.teams[c]!.members.length, TEAM_SIZE, `${c} is full`);
  const all = [...teamSeats(st, 's0'), ...teamSeats(st, 's1')];
  assert.equal(new Set(all).size, 8, 'every seat is on exactly one team');
  assert.ok(st.teams.s0!.buys.some(b => b.price === 1));
});

test('a captain with no places left may not bid; coins never go below the places still to fill', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  st.teams.s0!.members = ['s2', 's3', 's4'];
  st.teams.s0!.coinsLeft = 5;
  openNextLot(st, 0);
  assert.equal(canBid(st, 's0', 1).ok, false, 'full');
  assert.equal(maxBid({ ...st.teams.s1!, members: ['a'], coinsLeft: 2 }), 2 - 1, 'two places to fill with two coins: one may go');
});

test('the points: the four quickest score 4, 3, 2, 1; a false start is a penalty; no tap scores nothing', () => {
  const r = scoreRound([
    { seat: 'a', strength: 5, ms: 300, falseStart: false },
    { seat: 'b', strength: 5, ms: 250, falseStart: false },
    { seat: 'c', strength: 5, ms: 500, falseStart: false },
    { seat: 'd', strength: 5, ms: 600, falseStart: false },
    { seat: 'e', strength: 5, ms: 700, falseStart: false },
    { seat: 'f', strength: 5, ms: null, falseStart: false },
    { seat: 'g', strength: 5, ms: 100, falseStart: true },
  ]);
  assert.equal(r.points.b, POINTS[0]);
  assert.equal(r.points.a, POINTS[1]);
  assert.equal(r.points.c, POINTS[2]);
  assert.equal(r.points.d, POINTS[3]);
  assert.equal(r.points.e, 0);
  assert.equal(r.points.f, 0);
  assert.equal(r.points.g, 0, 'a false start scores nothing, however quick the tap');
});

test('strength is a handicap: a stronger seat is given less time, so the same tap is worth more to a strong player', () => {
  const r = scoreRound([
    { seat: 'slow-strong', strength: 10, ms: 400, falseStart: false },
    { seat: 'quick-weak', strength: 1, ms: 330, falseStart: false },
  ]);
  assert.equal(r.points['slow-strong'], POINTS[0], '400 - 0 beats 330 + 9 * 15');
  assert.equal(r.points['quick-weak'], POINTS[1]);
  assert.equal(botTime(10, 0) < botTime(1, 0), true, 'a stronger bot is quicker');
});

test('the result: a team is its captain and what it bought; the team with the most points wins, a tie shares it; nothing for nothing', () => {
  const st = newAuction(seats(8), ['s0', 's1'], noShuffle);
  st.teams.s0!.members = ['s2', 's3', 's4'];
  st.teams.s1!.members = ['s5', 's6', 's7'];
  const points = { s0: 4, s2: 3, s3: 2, s4: 0, s1: 1, s5: 1, s6: 0, s7: 0 };
  const r = teamResults(st, points);
  assert.deepEqual(r.winners, ['s0']);
  assert.equal(r.teams.find(t => t.captain === 's0')!.points, 9);
  const tie = teamResults(st, { s0: 3, s1: 3 });
  assert.deepEqual(tie.winners.sort(), ['s0', 's1']);
  assert.deepEqual(teamResults(st, {}).winners, [], 'nobody scored');
});
