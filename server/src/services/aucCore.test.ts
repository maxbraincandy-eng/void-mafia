/**
 * მაფიის აუქციონი — the rules: the pasted list, the reserve, the bids, the passes, the lots, the hand-out and who wins.
 *
 *   npx tsx --test src/services/aucCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  parsePoolList, poolName, clampStrength, newAuction, openNextLot, placeBid, pass, everyonePassed, closeLot, handOutUnsold, canBid, canStillBid,
  maxBid, minBidOf, allFull, teamResults, beatenBy, DEFAULT_SETTINGS, PLAIN_SETTINGS, TIMINGS, cleanSettings, lotCount, mysteryCount, veto, steal,
  canSteal, STEAL_FEE, leftoverBonus, openEnvelopes, settingsLabel, type AuctionState,
} from './aucCore.js';

const COINS = DEFAULT_SETTINGS.coins, TEAM_SIZE = DEFAULT_SETTINGS.teamSize;
const LOT_FIRST_MS = TIMINGS.normal.first, LOT_AFTER_BID_MS = TIMINGS.normal.after, LOT_CAP_MS = TIMINGS.normal.cap;

const keep = <T>(a: T[]): T[] => a;

test('a pasted list: numbering, a word after the number, dashes in a name, emoji, capitals — and what is not read', () => {
  const r = parsePoolList([
    '1. Alpha One - 6',
    '  Bravo 🐉 - 7  ',
    'Lord Charlie - 10 legendary',
    'ZETA-13- - 6',
    '- Y o Y o - - 9',
    'Givi 777 - 5',
    'KING - 7',
    'king - 8',
    'Alpha One - 3',
    'Echo - 14',
    'no number here',
    '',
    '『 Frame 』 - 10',
  ].join('\n'));
  assert.deepEqual(r.entries, [
    { name: 'Alpha One', strength: 6 },
    { name: 'Bravo 🐉', strength: 7 },
    { name: 'Lord Charlie', strength: 10 },
    { name: 'ZETA-13-', strength: 6 },
    { name: '- Y o Y o -', strength: 9 },
    { name: 'Givi 777', strength: 5 },
    { name: 'KING', strength: 7 },
    { name: 'king', strength: 8 },
    { name: '『 Frame 』', strength: 10 },
  ]);
  assert.deepEqual(r.duplicates, ['Alpha One']);
  assert.deepEqual(r.skipped, ['Echo - 14', 'no number here']);
  assert.equal(poolName('  a   b  '), 'a b');
});

function auction(captains = ['A', 'B'], lots = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8']): AuctionState {
  return newAuction(captains, lots, keep);
}

test('the reserve: a coin is kept back for every place still to fill', () => {
  const st = auction();
  const t = st.teams.A!;
  assert.equal(t.coinsLeft, COINS);
  assert.equal(maxBid(t), COINS - (TEAM_SIZE - 1));
  t.members.push('x'); t.coinsLeft = 5;
  assert.equal(maxBid(t), 4);
  t.members.push('y'); t.coinsLeft = 5;
  assert.equal(maxBid(t), 5);
});

test('bids: from one, each above the last, within the reserve; each bid gives the lot more time, up to the cap', () => {
  const st = auction();
  openNextLot(st, 0);
  assert.equal(st.lot!.id, 'l1');
  assert.equal(st.shown, 1);
  assert.equal(st.lot!.endsAt, LOT_FIRST_MS);
  assert.equal(minBidOf(st), 1);
  assert.equal(canBid(st, 'A', 0).ok, false);
  assert.equal(placeBid(st, 'A', 1, 1000).ok, true);
  assert.equal(st.lot!.endsAt, LOT_FIRST_MS, 'still the first time: more than a bid would give');
  assert.equal(placeBid(st, 'A', 2, 1000).ok, false, 'not over oneself');
  assert.equal(placeBid(st, 'B', 1, 1000).ok, false, 'not the same');
  assert.equal(placeBid(st, 'B', 19, 1000).ok, false, 'not past the reserve');
  assert.equal(placeBid(st, 'B', 18, 11_000).ok, true);
  assert.equal(st.lot!.endsAt, 11_000 + LOT_AFTER_BID_MS);
  st.lot!.price = 2; st.lot!.leader = 'B';
  placeBid(st, 'A', 3, 39_000);
  assert.equal(st.lot!.endsAt, LOT_CAP_MS);
  const sold = closeLot(st)!;
  assert.deepEqual(sold, { sold: true, lot: 'l1', leader: 'A', price: 3 });
  assert.deepEqual(st.teams.A!.members, ['l1']);
  assert.equal(st.teams.A!.coinsLeft, 17);
});

test('passes: a lot ends early when everybody who still has a say has passed; the leader is not asked', () => {
  const st = auction(['A', 'B', 'C']);
  openNextLot(st, 0);
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), false);
  pass(st, 'A'); pass(st, 'B');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), false);
  assert.equal(everyonePassed(st, ['A', 'B']), true, 'a captain who has gone is not waited for');
  pass(st, 'C');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), true);
  assert.deepEqual(closeLot(st), { sold: false, lot: 'l1', leader: null, price: 0 });
  assert.deepEqual(st.unsold, ['l1']);

  openNextLot(st, 100);
  placeBid(st, 'B', 1, 100);
  assert.equal(pass(st, 'B').ok, false, 'the leader cannot pass');
  pass(st, 'A');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), false);
  pass(st, 'C');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), true);
  // a bid after a pass takes the pass back
  placeBid(st, 'C', 2, 200);
  assert.equal(st.lot!.passed.includes('C'), false);
  // a captain with a full team, or who cannot pay the minimum, has no say
  st.teams.A!.members = ['p', 'q', 'r'];
  assert.equal(canStillBid(st, 'A'), false);
  st.teams.B!.coinsLeft = 3; st.teams.B!.members = [];
  assert.equal(maxBid(st.teams.B!), 1);
  assert.equal(canStillBid(st, 'B'), false);
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), true);
});

test('the lots stop coming once every team is full; the rest are not needed', () => {
  const st = auction(['A', 'B'], ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9']);
  let now = 0;
  for (let i = 0; i < 6; i++) {
    openNextLot(st, now);
    placeBid(st, i % 2 ? 'B' : 'A', 1, now);
    now = st.lot!.endsAt;
    closeLot(st);
  }
  assert.equal(allFull(st), true);
  openNextLot(st, now);
  assert.equal(st.lot, null);
  assert.equal(st.done, true);
  assert.deepEqual(st.queue, ['l7', 'l8', 'l9']);
});

test('the hand-out: the set-aside go free to whoever is short, the shortest first', () => {
  const st = auction(['A', 'B'], ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']);
  st.teams.A!.members = ['x', 'y']; st.teams.A!.buys = [{ lot: 'x', price: 4 }, { lot: 'y', price: 1 }];
  st.unsold = ['u1', 'u2'];
  st.queue = ['q1', 'q2', 'q3'];
  const out = handOutUnsold(st, keep);
  assert.equal(out.length, 4);
  assert.equal(st.teams.A!.members.length, 3);
  assert.equal(st.teams.B!.members.length, 3);
  assert.deepEqual(st.teams.B!.buys.map(b => b.price), [0, 0, 0]);
  assert.deepEqual(out[0], { lot: 'u1', captain: 'B' });
  assert.equal(st.done, true);
});

test('who wins: the biggest sum of strengths; on a tie, who spent less; still a tie, shared', () => {
  const st = auction(['A', 'B', 'C', 'D']);
  const S: Record<string, number> = { a1: 9, a2: 5, a3: 4, b1: 6, b2: 6, b3: 6, c1: 10, c2: 4, c3: 4, d1: 1, d2: 2, d3: 3 };
  const give = (c: string, ids: string[], prices: number[]) => { st.teams[c]!.members = ids; st.teams[c]!.buys = ids.map((lot, i) => ({ lot, price: prices[i]! })); };
  give('A', ['a1', 'a2', 'a3'], [10, 3, 2]); // 18, spent 15
  give('B', ['b1', 'b2', 'b3'], [3, 3, 3]);  // 18, spent 9
  give('C', ['c1', 'c2', 'c3'], [5, 2, 2]);  // 18, spent 9
  give('D', ['d1', 'd2', 'd3'], [1, 1, 1]);  // 6
  const r = teamResults(st, id => S[id]!);
  assert.deepEqual(r.winners.sort(), ['B', 'C']);
  assert.deepEqual(r.teams.map(t => [t.captain, t.place]), [['B', 1], ['C', 1], ['A', 3], ['D', 4]]);
  assert.equal(r.teams.find(t => t.captain === 'A')!.power, 18);
  assert.equal(beatenBy(r.teams, 'B'), 2);
  assert.equal(beatenBy(r.teams, 'A'), 1);
  assert.equal(beatenBy(r.teams, 'D'), 0);
});

test('settings: whatever a phone sends is cleaned; the scarce market and the boxes count right', () => {
  assert.deepEqual(cleanSettings({}), DEFAULT_SETTINGS);
  const s = cleanSettings({ mode: 'sealed', market: 'scarce', extra: 4, mystery: 'many', coins: 30, teamSize: 5, speed: 'fast', reveal: 'all', steal: true, veto: 'yes', leftover: true, fate: true, junk: 1 });
  assert.equal(s.mode, 'sealed'); assert.equal(s.extra, 4); assert.equal(s.coins, 30); assert.equal(s.teamSize, 5);
  assert.equal(s.veto, false, 'only true is true'); assert.equal(s.steal, true);
  assert.equal(cleanSettings({ coins: 999, teamSize: 7, mode: 'x' }).coins, 20);
  // a change keeps what it does not mention
  assert.equal(cleanSettings({ coins: 10 }, s).mode, 'sealed');
  assert.equal(lotCount({ ...PLAIN_SETTINGS }, 4, 83), 83);
  assert.equal(lotCount({ ...PLAIN_SETTINGS, market: 'scarce', extra: 2 }, 4, 83), 14);
  assert.equal(lotCount({ ...PLAIN_SETTINGS, market: 'scarce', extra: 6, teamSize: 5 }, 12, 40), 40);
  assert.equal(mysteryCount({ ...PLAIN_SETTINGS }, 14), 0);
  assert.equal(mysteryCount({ ...PLAIN_SETTINGS, mystery: 'few' }, 14), 3);
  assert.equal(mysteryCount({ ...PLAIN_SETTINGS, mystery: 'many' }, 14), 7);
  assert.match(settingsLabel(s), /კონვერტი.*მწირი.*ყუთები/);
});

test('sealed: one envelope each, nobody sees the others; the highest wins and pays its own; an earlier one wins a tie', () => {
  const st = newAuction(['A', 'B', 'C'], ['l1', 'l2'], keep, { coins: 20, size: 3, mode: 'sealed', timing: TIMINGS.normal });
  openNextLot(st, 0);
  assert.equal(st.lot!.endsAt, TIMINGS.normal.sealed);
  assert.equal(minBidOf(st), 1);
  assert.equal(placeBid(st, 'A', 5, 100).ok, true);
  assert.equal(placeBid(st, 'A', 6, 200).ok, false, 'one envelope');
  assert.equal(placeBid(st, 'B', 5, 300).ok, true, 'the same amount is allowed');
  assert.equal(placeBid(st, 'C', 19, 300).ok, false, 'the reserve still holds');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), false);
  pass(st, 'C');
  assert.equal(everyonePassed(st, ['A', 'B', 'C']), true, 'all decided: it opens at once');
  assert.deepEqual(openEnvelopes(st.lot!).bids, [{ captain: 'A', amount: 5 }, { captain: 'B', amount: 5 }]);
  const r = closeLot(st)!;
  assert.equal(r.leader, 'A'); assert.equal(r.price, 5);
  assert.equal(st.teams.A!.coinsLeft, 15);
  openNextLot(st, 1000);
  pass(st, 'A'); pass(st, 'B'); pass(st, 'C');
  assert.equal(closeLot(st)!.sold, false);
});

test('veto: once a match, the lot goes off the table; it is handed out only if nothing else is left', () => {
  const st = auction(['A', 'B'], ['l1', 'l2']);
  openNextLot(st, 0);
  placeBid(st, 'B', 3, 0);
  assert.equal(veto(st, 'A').ok, true);
  assert.equal(st.lot, null, 'the bid on it is void');
  assert.equal(st.teams.B!.coinsLeft, 20);
  openNextLot(st, 10);
  assert.equal(veto(st, 'A').ok, false, 'once');
  pass(st, 'A'); pass(st, 'B'); closeLot(st);
  const out = handOutUnsold(st, keep);
  assert.deepEqual(out.map(o => o.lot), ['l2', 'l1'], 'the set-aside first, the vetoed last');
});

test('theft: once, the price and the fee; the victim is paid back and has a place again; a stolen player is safe after', () => {
  const st = auction(['A', 'B', 'C']);
  st.teams.B!.members = ['x']; st.teams.B!.buys = [{ lot: 'x', price: 6 }]; st.teams.B!.coinsLeft = 14;
  assert.equal(canSteal(st, 'A', 'A', 'x').ok, false);
  const r = steal(st, 'A', 'B', 'x');
  assert.deepEqual(r, { ok: true, cost: 6 + STEAL_FEE, refund: 6 });
  assert.deepEqual(st.teams.A!.members, ['x']);
  assert.equal(st.teams.A!.coinsLeft, 20 - 9);
  assert.equal(st.teams.B!.coinsLeft, 20);
  assert.equal(st.teams.B!.members.length, 0);
  assert.equal(steal(st, 'A', 'B', 'x').ok, false, 'once');
  assert.match((canSteal(st, 'C', 'A', 'x') as { error: string }).error, /დაცულია/);
  // not while leading the lot in front, and not past the reserve
  st.teams.C!.coinsLeft = 4; st.teams.B!.members = ['y']; st.teams.B!.buys = [{ lot: 'y', price: 2 }];
  assert.match((canSteal(st, 'C', 'B', 'y') as { error: string }).error, /არ გყოფნის/);
  st.teams.C!.coinsLeft = 20;
  openNextLot(st, 0); placeBid(st, 'C', 1, 0);
  assert.match((canSteal(st, 'C', 'B', 'y') as { error: string }).error, /ბიდავ/);
});

test('the change counts, and fate: a coin bonus per five left; one player a point up or down', () => {
  assert.equal(leftoverBonus(4), 0); assert.equal(leftoverBonus(5), 1); assert.equal(leftoverBonus(17), 3);
  const st = auction(['A', 'B']);
  st.teams.A!.members = ['a1', 'a2', 'a3']; st.teams.A!.buys = [{ lot: 'a1', price: 1 }, { lot: 'a2', price: 1 }, { lot: 'a3', price: 1 }]; st.teams.A!.coinsLeft = 17;
  st.teams.B!.members = ['b1', 'b2', 'b3']; st.teams.B!.buys = [{ lot: 'b1', price: 10 }, { lot: 'b2', price: 5 }, { lot: 'b3', price: 3 }]; st.teams.B!.coinsLeft = 2;
  const S: Record<string, number> = { a1: 5, a2: 5, a3: 5, b1: 7, b2: 6, b3: 4 };
  assert.deepEqual(teamResults(st, id => S[id]!).winners, ['B'], 'without the bonus, B (17 to 15)');
  const r = teamResults(st, id => S[id]!, { leftover: true });
  assert.deepEqual(r.winners, ['A'], 'with it, A (15 + 3 = 18)');
  assert.equal(r.teams.find(t => t.captain === 'A')!.bonus, 3);
  const f = teamResults(st, id => S[id]!, { leftover: true, fate: { a1: -1, b1: +1 } });
  assert.deepEqual(f.teams.map(t => [t.captain, t.power]), [['B', 18], ['A', 17]]);
});

test('strengths may have a decimal (7,4 and 7.4), tenths add up exactly, and the range still holds', () => {
  const r = parsePoolList('Aaa - 7,4\nBbb - 6.25\nCcc - 10.5\nDdd - 0.9\nEee - 7');
  assert.deepEqual(r.entries.map(e => [e.name, e.strength]), [['Aaa', 7.4], ['Bbb', 6.3], ['Eee', 7]]);
  assert.deepEqual(r.skipped, ['Ccc - 10.5', 'Ddd - 0.9']);
  assert.equal(clampStrength('7,4'), 7.4);
  assert.equal(clampStrength(11), 10);
  assert.equal(clampStrength(0.2), 1);
  assert.equal(clampStrength('abc'), 5);
});

test('a new room starts the way the host usually plays: a scarce market, a few boxes, hot lots, every twist but fate and the potato', () => {
  assert.deepEqual(DEFAULT_SETTINGS, {
    mode: 'open', market: 'scarce', extra: 2, mystery: 'few', coins: 20, teamSize: 3, speed: 'normal', reveal: 'all',
    steal: true, veto: true, leftover: true, fate: false, potato: false, hot: 'some', ally: true, gift: true, timeout: true, people: false,
  });
  assert.deepEqual(cleanSettings({}), DEFAULT_SETTINGS);
  assert.equal(PLAIN_SETTINGS.steal, false);
});
