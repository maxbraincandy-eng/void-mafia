/**
 * მაფიის აუქციონი — the newer twists: 🔥 hot lots, 🤝 alliances, 🎁 gifts, ⏱ time-outs, 🥔 the hot potato, 💬 the room's talk,
 * and ⛔ ending a match that is going on.
 *
 *   npx tsx --test src/services/aucTwists.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, bid, passBid, stateFor, getMatch, _reset, _setRng, _setStartSettings, setSettings, abortMatch,
  allyPropose, allyAnswer, giftTo, takeTimeout, say, muteUser, INTRO_MS, SAY_GAP_MS, ALLY_OFFER_MS, POTATO_NAME, type AucMatch,
} from './aucService.js';
import { PLAIN_SETTINGS, TIMINGS, GIFT_FEE, TIMEOUT_MS, HOT_RAISE, maxBid, type PoolEntry } from './aucCore.js';

beforeEach(() => {
  _reset();
  _setStartSettings(PLAIN_SETTINGS);
  let s = 7;
  _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; });
});

const T0 = 1_800_000_000_000;
const POOL: PoolEntry[] = Array.from({ length: 12 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: i % 10 + 1 }));

function table(n: number, settings: Record<string, unknown> = {}): AucMatch {
  const m = createMatch('p0', 's0', 'Anna', undefined, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `p${i}`, `s${i}`, `Player ${i}`);
  setSettings(m.id, 'p0', settings);
  const r = startMatch(m.id, 'p0', POOL, T0);
  assert.ok(r.ok, JSON.stringify(r));
  return m;
}
/** The first lot is up. */
function open(m: AucMatch): number {
  const now = T0 + INTRO_MS;
  advance(m, now);
  assert.ok(m.auction!.lot, 'a lot is up');
  return now;
}

test('the new settings are off by default, and only known values are taken', () => {
  const m = createMatch('p0', 's0', 'Anna', undefined, T0);
  assert.deepEqual([m.settings.potato, m.settings.hot, m.settings.ally, m.settings.gift, m.settings.timeout], [false, 'off', false, false, false]);
  joinMatch(m.id, 'p1', 's1', 'B');
  setSettings(m.id, 'p0', { hot: 'wild', ally: true, gift: 'yes', timeout: true });
  assert.equal(m.settings.hot, 'off');
  assert.equal(m.settings.ally, true);
  assert.equal(m.settings.gift, false);      // only a real `true` turns a twist on
  assert.equal(m.settings.timeout, true);
});

test('🔥 hot lots: some are hot, a bid must beat the last by two, and the clock after a bid is half as long', () => {
  const m = table(3, { hot: 'many' });
  assert.ok(m.auction!.hot.length > 0, 'with "many", some lots are hot');
  const now = open(m);
  m.auction!.lot!.hot = true;
  const st = m.auction!;
  assert.ok(bid(m.id, 'p0', 1, now).ok);
  assert.equal(st.lot!.endsAt, Math.max(T0 + INTRO_MS + TIMINGS.normal.first, now + Math.round(TIMINGS.normal.after / 2)));
  assert.equal(stateFor(m, 'p1', now).me.minBid, 1 + HOT_RAISE);
  assert.equal(bid(m.id, 'p1', 2, now).ok, false, 'one more is not enough on a hot lot');
  assert.ok(bid(m.id, 'p1', 3, now).ok);
  assert.equal(stateFor(m, 'p1', now).lot!.hot, true);
});

test('🤝 an alliance: the price is split, the player is in both teams, and the two bid as one', () => {
  const m = table(3, { ally: true });
  const now = open(m);
  const st = m.auction!;
  const lot = st.lot!.id;
  assert.equal(allyPropose(m.id, 'p0', 'p1', now).ok, true);
  assert.equal(stateFor(m, 'p2', now).allyOffer?.toName, 'Player 1', 'everybody sees the offer');
  assert.equal(allyAnswer(m.id, 'p2', true, now).ok, false, 'only the one it is made to can answer');
  assert.equal(allyAnswer(m.id, 'p1', true, now).ok, true);
  assert.deepEqual(stateFor(m, 'p0', now).lot!.ally && [stateFor(m, 'p0', now).lot!.ally!.aName, stateFor(m, 'p0', now).lot!.ally!.bName], ['Anna', 'Player 1']);
  // the two together may pay more than either alone: 20 coins each, 3 places → a team may bid 18 alone; together up to 2×18
  assert.ok(stateFor(m, 'p0', now).me.maxBid > maxBid(st.teams.p0!));
  assert.ok(bid(m.id, 'p0', 7, now).ok);                                 // 7 = 4 + 3
  assert.equal(bid(m.id, 'p1', 9, now).ok, false, 'the partner of the leader may not outbid them');
  assert.equal(passBid(m.id, 'p1').ok, false, 'nor pass: they are in the lead too');
  assert.ok(passBid(m.id, 'p2').ok);
  advance(m, now);                                                       // everybody who could has passed
  assert.equal(st.lot, null);
  const a = st.teams.p0!, b = st.teams.p1!;
  assert.deepEqual([a.members.includes(lot), b.members.includes(lot)], [true, true], 'in both teams');
  assert.deepEqual([a.coinsLeft, b.coinsLeft], [20 - 4, 20 - 3], 'the one who bid pays the odd coin');
  assert.ok(st.protected.includes(lot), 'a shared player cannot be stolen');
  assert.equal(stateFor(m, 'p0', now).lastSale!.allyName, 'Player 1');
});

test('🤝 an alliance is once for each captain, not with the leader, not in sealed rooms, and an unanswered offer runs out', () => {
  const m = table(3, { ally: true });
  const now = open(m);
  const st = m.auction!;
  assert.ok(bid(m.id, 'p2', 1, now).ok);
  assert.equal(allyPropose(m.id, 'p0', 'p2', now).ok, false, 'the leader cannot be asked');
  assert.equal(allyPropose(m.id, 'p0', 'p0', now).ok, false);
  assert.equal(allyPropose(m.id, 'p0', 'nobody', now).ok, false);
  assert.ok(allyPropose(m.id, 'p0', 'p1', now).ok);
  assert.equal(allyPropose(m.id, 'p0', 'p1', now).ok, false, 'one offer at a time');
  advance(m, now + ALLY_OFFER_MS + 50);
  assert.equal(m.allyOffer, null, 'the offer ran out');
  assert.equal(allyAnswer(m.id, 'p1', true, now + ALLY_OFFER_MS + 60).ok, false);
  // a refusal changes nothing and does not use the twist
  assert.ok(allyPropose(m.id, 'p0', 'p1', now + 5).ok);
  assert.ok(allyAnswer(m.id, 'p1', false, now + 6).ok);
  assert.equal(st.teams.p0!.allied, false);
  assert.equal(m.news!.kind, 'allyno');
  // sealed rooms have no alliances
  const s = table(3, { ally: true, mode: 'sealed' });
  open(s);
  assert.equal(allyPropose(s.id, 'p0', 'p1', T0 + INTRO_MS).ok, false);
});

test('🎁 a gift: the fresh lot goes to the other captain for nothing, and the giver pays the fee, once', () => {
  const m = table(3, { gift: true });
  const now = open(m);
  const st = m.auction!;
  const lot = st.lot!.id;
  assert.equal(giftTo(m.id, 'p0', 'p0', now).ok, false);
  assert.ok(giftTo(m.id, 'p0', 'p1', now).ok);
  assert.deepEqual([st.teams.p1!.members, st.teams.p1!.coinsLeft], [[lot], 20], 'a free player, no coins spent');
  assert.equal(st.teams.p0!.coinsLeft, 20 - GIFT_FEE);
  assert.equal(st.lot, null);
  const v = stateFor(m, 'p2', now);
  assert.deepEqual([v.lastSale!.captainName, v.lastSale!.giftByName], ['Player 1', 'Anna']);
  assert.equal(v.news!.kind, 'gift');
  // next lot: once only
  advance(m, m.nextLotAt);
  assert.ok(st.lot);
  assert.equal(giftTo(m.id, 'p0', 'p2', m.nextLotAt).ok, false, 'once');
  // and not once somebody has bid
  assert.ok(bid(m.id, 'p2', 1, m.nextLotAt).ok);
  assert.equal(giftTo(m.id, 'p1', 'p2', m.nextLotAt).ok, false);
});

test('⏱ a time-out adds ten seconds to the lot, once for each captain, and only if the host turned it on', () => {
  const off = table(2);
  const t0 = open(off);
  assert.equal(takeTimeout(off.id, 'p0').ok, false);
  const m = table(2, { timeout: true });
  const now = open(m);
  const end = m.auction!.lot!.endsAt;
  assert.ok(takeTimeout(m.id, 'p0').ok);
  assert.equal(m.auction!.lot!.endsAt, end + TIMEOUT_MS);
  assert.equal(m.deadline, end + TIMEOUT_MS);
  assert.equal(takeTimeout(m.id, 'p0').ok, false, 'once');
  assert.ok(takeTimeout(m.id, 'p1').ok, 'each captain has their own');
  assert.equal(stateFor(m, 'p0', now).me.canTimeout, false);
  assert.ok(t0 > 0);
});

test('🥔 the hot potato: one extra lot, late in the queue, with a plain name and a secret strength, shown at the end', () => {
  const m = table(2, { potato: true });
  const st = m.auction!;
  assert.equal(m.potato, 'potato');
  assert.equal(m.lots.get('potato')!.name, POTATO_NAME);
  assert.ok([1, 10].includes(m.lots.get('potato')!.strength));
  assert.ok(st.queue.includes('potato'));
  assert.equal(st.queue.length, POOL.length + 1);
  assert.ok(st.queue.indexOf('potato') > 0, 'it is not the first');
  assert.equal(stateFor(m, 'p0').poolSize, POOL.length, 'the list is the list: the potato is extra');
  // sold, it is on a team; its outcome is shown only in the results
  st.queue = ['potato'];
  const now = open(m);
  assert.equal(stateFor(m, 'p0', now).lot!.potato, true);
  assert.ok(bid(m.id, 'p0', 1, now).ok);
  assert.ok(passBid(m.id, 'p1').ok);
  advance(m, now);
  assert.equal(m.sales.length, 0, 'it does not count in the market');
  assert.ok(st.teams.p0!.members.includes('potato'));
  assert.equal((stateFor(m, 'p0', now).teams[0]!.members[0] as { potato?: boolean }).potato, undefined, 'its outcome is not shown during the match');
});

test('💬 talk: a player or a watcher may speak, briefly and not too often; the host may silence anybody but themselves', () => {
  const m = createMatch('p0', 's0', 'Anna', undefined, T0);
  joinMatch(m.id, 'p1', 's1', 'Boris');
  assert.ok(spectateMatch(m.id, 'w1', 'sw', 'Watcher'));
  const a = say(m.id, 'w1', '  გაიმარჯვე   ანამ!  ', T0);
  assert.ok(a && typeof a === 'object');
  assert.deepEqual([(a as { text: string }).text, (a as { watcher: boolean }).watcher, (a as { name: string }).name], ['გაიმარჯვე ანამ!', true, 'Watcher']);
  assert.equal(say(m.id, 'w1', 'again', T0 + 100), 'slow');
  assert.ok(say(m.id, 'w1', 'again', T0 + SAY_GAP_MS + 1) && typeof say(m.id, 'p1', 'x'.repeat(500), T0) === 'object');
  assert.equal((say(m.id, 'p0', `a\u0000b\u0007c`, T0) as { text: string }).text, 'a b c', 'control characters are not kept');
  assert.equal(say(m.id, 'stranger', 'hi', T0), null, 'only people at the table speak');
  assert.equal(say(m.id, 'p1', '   ', T0 + 99999), null);
  // silencing
  assert.equal(muteUser(m.id, 'p1', 'w1', true).ok, false, 'a player who is not the host cannot');
  assert.equal(muteUser(m.id, 'p0', 'p0', true).ok, false, 'the host cannot silence themselves');
  assert.ok(muteUser(m.id, 'p0', 'w1', true).ok);
  assert.equal(say(m.id, 'w1', 'hello', T0 + 99999), 'muted');
  assert.ok(muteUser(m.id, 'p0', 'w1', false).ok);
  assert.ok(typeof say(m.id, 'w1', 'hello', T0 + 99999) === 'object');
  assert.equal((say(m.id, 'p1', 'x'.repeat(500), T0 + 200000) as { text: string }).text.length, 90);
});

test('⛔ ending a match: only the host, only while it is going on; everybody is back in the lobby and nothing is kept', () => {
  const m = table(3, { ally: true, potato: true });
  open(m);
  assert.equal(abortMatch(m.id, 'p1').ok, false, 'not a guest');
  const r = abortMatch(m.id, 'p0');
  assert.ok(r.ok);
  const g = getMatch(m.id)!;
  assert.equal(g.status, 'lobby');
  assert.equal(g.auction, null);
  assert.equal(g.potato, null);
  assert.equal(g.players.length, 3, 'nobody was thrown out');
  assert.equal(abortMatch(m.id, 'p0').ok, false, 'nothing left to end');
  assert.equal(stateFor(g, 'p1').status, 'lobby');
  // the settings are still there for the next try
  assert.equal(g.settings.ally, true);
});
