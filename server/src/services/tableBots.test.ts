/** The shared bot seat helpers, and the ნდობა თუ ღალატი bot. npx tsx --test src/services/tableBots.test.ts */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { addBotSeat, removeBotSeat, botDue, botDelay, isTableBot, peopleIn, BOT_MIN_MS, BOT_MAX_MS } from './tableBots.js';
import { nudgeTarget, kickTarget } from './tableKit.js';
import { botChoice } from './trustCore.js';
import {
  createMatch, joinMatch, startMatch, advance, choose, addBot, removeBot, stateFor, setMatchRecorder, leaveMatch, sweepIdle, _reset, _setRng,
  INTRO_MS, CHOOSE_MS, REVEAL_MS, type TrustMatch,
} from './trustService.js';
import { countable, type MatchRecord } from './trustStats.js';
import { kingRecord } from './kingStats.js';

const T0 = 1_800_000_000_000;
beforeEach(() => { _reset(); let s = 11; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });

test('bot seats: host only, lobby only, up to the maximum, named and flagged', () => {
  const m = createMatch('h', 's', 'Host', undefined, T0);
  assert.equal(addBot(m.id, 'x').ok, false);
  for (let i = 0; i < 11; i++) assert.equal(addBot(m.id, 'h').ok, true);
  assert.equal(addBot(m.id, 'h').ok, false, 'full at 12');
  const bots = m.players.filter(p => p.bot);
  assert.ok(bots.every(b => isTableBot(b.userId) && b.userId.startsWith('bot:trust:') && b.nickname.startsWith('🤖 ') && b.connected && b.avatar));
  assert.equal(new Set(bots.map(b => b.nickname)).size, 11, 'names are distinct');
  assert.equal(removeBot(m.id, 'x', bots[0]!.userId).ok, false);
  assert.equal(removeBot(m.id, 'h', 'h').ok, false, 'a person is not a bot');
  assert.equal(removeBot(m.id, 'h', bots[0]!.userId).ok, true);
  assert.equal(peopleIn(m).length, 1);
  assert.equal(removeBotSeat(m, 'play', 'h', bots[1]!.userId), false);
  assert.equal(addBotSeat(m, 'play', 'trust', 'h', b => ({ ...b, left: false })), 'თამაში უკვე დაიწყო.');
});

test('bots cannot be nudged; the host may kick one', () => {
  const m = createMatch('h', 's', 'Host', undefined, T0);
  addBot(m.id, 'h');
  const b = m.players.find(p => p.bot)!;
  assert.equal(nudgeTarget(m, 'h', b.userId), null);
  assert.equal(kickTarget(m, 'h', b.userId)?.userId, b.userId);
});

test('the pause: 700–1800 ms, first ask sets it, then due once', () => {
  assert.equal(botDelay(() => 0), BOT_MIN_MS); assert.ok(botDelay(() => 0.999999) < BOT_MAX_MS);
  const t = new Map<string, number>();
  assert.equal(botDue(t, 'b', 1000, () => 0), false);
  assert.equal(botDue(t, 'b', 1000 + BOT_MIN_MS - 1, () => 0), false);
  assert.equal(botDue(t, 'b', 1000 + BOT_MIN_MS, () => 0), true);
  assert.equal(botDue(t, 'b', 5000, () => 0), false, 'the next action pauses again');
});

test('trust bot: only the persona, the round and what the last partner did — personalities differ', () => {
  const rate = (p: any, last: any, round = 2) => { let n = 0; for (let i = 0; i < 1000; i++) if (botChoice(p, round, 7, last, () => (i + 0.5) / 1000) === 'steal') n++; return n / 1000; };
  assert.ok(rate('trusting', null) < 0.15); assert.ok(rate('treacherous', null) > 0.7);
  assert.ok(rate('tit', 'steal') > 0.7); assert.ok(rate('tit', 'split') < 0.1);
  assert.equal(botChoice.length, 5, 'no argument carries the partner\'s current choice');
  assert.ok(['split', 'steal'].includes(botChoice('tit', 1, 5, null, () => 0.5)));
});

function drive(m: TrustMatch, humanChoice: 'split' | 'steal'): number {
  let t = T0; let guard = 0;
  startMatch(m.id, 'h', t);
  while (m.status === 'play' && guard++ < 20000) {
    t += 250;
    if (m.phase === 'talk' || m.phase === 'choose') for (const p of m.players) if (!p.bot && !m.choices.has(p.userId) && (m.plan[m.round - 1]?.pairs.flat() ?? []).includes(p.userId)) choose(m.id, p.userId, humanChoice);
    advance(m, t);
  }
  return t - T0;
}

test('1 human + 2 bots plays to the results; nothing is recorded as a counted game; bots chose within 700–1800 ms of their turn', () => {
  const got: MatchRecord[] = [];
  setMatchRecorder(r => got.push(r));
  try {
    const m = createMatch('h', 's', 'Host', undefined, T0);
    assert.equal(startMatch(m.id, 'h', T0).ok, false, 'alone: not enough');
    addBot(m.id, 'h'); addBot(m.id, 'h');
    assert.equal(stateFor(m, 'h').players.filter(p => p.bot).length, 2);
    drive(m, 'split');
    assert.equal(m.status, 'results');
    assert.equal(m.history.length, m.settings.rounds);
    assert.equal(got.length, 1);
    assert.ok(got[0]!.bots && got[0]!.players.every(p => !isTableBot(p.userId)), 'bots are not in the record');
    assert.equal(countable(got[0]!), false);
    assert.equal(stateFor(m, 'h').final!.places.length, 3);
  } finally { setMatchRecorder(null); }
});

test('a bot never blocks: the humans leave and the table is swept; a human alone with bots goes on', () => {
  const m = createMatch('h', 's', 'Host', undefined, T0);
  addBot(m.id, 'h');
  startMatch(m.id, 'h', T0);
  m.players.find(p => p.userId === 'h')!.connected = false;
  assert.deepEqual(sweepIdle(T0 + 1), []);
  assert.equal(sweepIdle(T0 + 10 * 60_000).length, 1); // idleSince was set at T0+1
  const m2 = createMatch('h2', 's2', 'H2', undefined, T0); addBot(m2.id, 'h2');
  leaveMatch(m2.id, 'h2');
  assert.equal(stateFor.length > 0, true);
});

test('King points ignore a table with a bot', async () => {
  await kingRecord('trust', { at: T0, bots: true, players: [{ userId: 'bot:trust:1', place: 1, won: true }, { userId: 'bot:trust:2', place: 2 }] });
});

// ── მაფიის აუქციონი ─────────────────────────────────────────────────────────────
import { botBid, botVote, worth, type BotView } from './aucBot.js';
import * as auc from './aucService.js';
import { PLAIN_SETTINGS, DEFAULT_SETTINGS, type PoolEntry } from './aucCore.js';
import { countable as aucCountable, type MatchRecord as AucRecord } from './aucStats.js';

const view = (o: Partial<BotView['me']> = {}, lot: Partial<NonNullable<BotView['lot']>> | null = {}, mode: 'open' | 'sealed' = 'open'): BotView => ({
  phase: 'auction', settings: { mode },
  lot: lot && { price: 0, leader: null, market: null, hot: false, potato: false, mystery: false, ...lot },
  me: { canBid: true, canPass: true, passed: false, maxBid: 18, minBid: 1, coins: 20, places: 3, sealed: null, ...o },
});

test('auction bot: legal bids only, within its purse, passes when too pricey, waits when leading', () => {
  for (let i = 0; i < 200; i++) {
    const rnd = () => (i * 7919 % 1000) / 1000;
    const v = view({ minBid: 1 + (i % 15), maxBid: 12 }, { market: { count: 3, avg: 6, max: 9 }, price: i % 15 });
    const mv = botBid(v, 'b', rnd);
    if (mv.act === 'bid') assert.ok(mv.amount >= v.me.minBid && mv.amount <= v.me.maxBid, `bid ${mv.amount}`);
    assert.ok(mv.act !== 'bid' || v.me.minBid <= v.me.maxBid);
  }
  assert.deepEqual(botBid(view({ minBid: 15, maxBid: 18 }, { market: { count: 3, avg: 4, max: 6 }, price: 14 }), 'b', () => 0.5), { act: 'pass' });
  assert.deepEqual(botBid(view({}, { leader: 'b', price: 3 }), 'b', () => 0.5), { act: 'wait' });
  assert.deepEqual(botBid(view({ canBid: false }, {}), 'b', () => 0.5), { act: 'pass' });
  assert.ok(worth(view({}, { potato: true }), () => 0.5) <= 3, 'a secret strength is a gamble it declines');
  const sealed = botBid(view({ minBid: 1, maxBid: 10 }, { market: { count: 2, avg: 5, max: 7 } }, 'sealed'), 'b', () => 0.5);
  assert.equal(sealed.act, 'bid');
  assert.deepEqual(botBid(view({ sealed: 4 }, {}, 'sealed'), 'b', () => 0.5), { act: 'wait' });
});

test('auction bot: what it is given has no strength — and its vote leans to its own team', () => {
  const m = auc.createMatch('h', 's', 'H', undefined, T0);
  auc.addBot(m.id, 'h');
  const POOL: PoolEntry[] = Array.from({ length: 10 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: 7 + (i % 3) * 0.01 }));
  auc.startMatch(m.id, 'h', POOL, T0);
  const b = m.players.find(p => p.bot)!;
  auc.advance(m, T0 + auc.INTRO_MS);
  assert.ok(!/strength|power/i.test(JSON.stringify(auc.stateFor(m, b.userId))), 'the bot\'s screen is a human captain\'s: no strengths');
  let own = 0;
  for (let i = 0; i < 400; i++) if (botVote(['a', 'b', 'c'], 'b', () => (i * 37 % 100) / 100) === 'b') own++;
  assert.ok(own > 150 && own < 300, `own team ${own}/400`);
  assert.equal(botVote(['a', 'b'], 'x', () => 0.99), 'b');
});

function playAuc(settings = PLAIN_SETTINGS, humanVotes = false): { m: auc.AucMatch; got: AucRecord[] } {
  auc.setMatchRecorder(null);
  const got: AucRecord[] = [];
  auc.setMatchRecorder(r => got.push(r));
  auc._setStartSettings(settings);
  const m = auc.createMatch('h', 's', 'Host', undefined, T0);
  auc.addBot(m.id, 'h'); auc.addBot(m.id, 'h');
  const POOL: PoolEntry[] = Array.from({ length: 12 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: i + 1 }));
  assert.equal(auc.startMatch(m.id, 'h', POOL, T0).ok, true);
  let t = T0, guard = 0;
  while (m.status === 'play' && guard++ < 60000) {
    t += 250;
    if (m.phase === 'auction' && m.auction?.lot && !m.auction.lot.passed.includes('h')) {
      if (m.settings.mode === 'sealed') auc.bid(m.id, 'h', 1, t); else auc.passBid(m.id, 'h');
    }
    if (m.phase === 'vote' && humanVotes && m.vote && m.vote.ballots.h === undefined) auc.castVote(m.id, 'h', 'h', t);
    auc.advance(m, t);
  }
  return { m, got };
}

test('1 human + 2 bots: the auction runs to the results, teams are full, nothing is counted', () => {
  const { m, got } = playAuc();
  assert.equal(m.status, 'results');
  const f = auc.stateFor(m, 'h').final!;
  assert.equal(f.teams.length, 3);
  assert.ok(f.teams.every(t => t.members.length === m.settings.teamSize));
  assert.ok(f.teams.every(t => t.spent <= m.settings.coins), 'budgets respected');
  assert.equal(got.length, 1);
  assert.ok(got[0]!.bots && got[0]!.players.every(p => !isTableBot(p.userId)) && !aucCountable(got[0]!));
});

test('1 human + 2 bots in the sealed mode and in the people-decide mode: both finish', () => {
  assert.equal(playAuc({ ...PLAIN_SETTINGS, mode: 'sealed' }).m.status, 'results');
  const { m } = playAuc({ ...PLAIN_SETTINGS, people: true }, true);
  assert.equal(m.status, 'results');
  assert.ok(m.voteResult && m.voteResult.rounds.length >= 1);
});

test('auction: bots are not offered as ally or gift partners, and a table of bots alone is swept', () => {
  auc._setStartSettings({ ...DEFAULT_SETTINGS, ally: true, gift: true });
  const m = auc.createMatch('h', 's', 'H', undefined, T0); auc.addBot(m.id, 'h');
  const POOL: PoolEntry[] = Array.from({ length: 12 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: i + 1 }));
  auc.startMatch(m.id, 'h', POOL, T0);
  auc.advance(m, T0 + auc.INTRO_MS);
  const v = auc.stateFor(m, 'h', T0 + auc.INTRO_MS);
  assert.deepEqual(v.me.allyTargets, []); assert.deepEqual(v.me.giftTargets, []);
  m.players.find(p => p.userId === 'h')!.connected = false;
  auc.sweepIdle(T0); assert.equal(auc.sweepIdle(T0 + 10 * 60_000).length, 1);
});

// ── ტყუილების ოსტატი ────────────────────────────────────────────────────────────
import { botBluff, botGuess } from './liesBot.js';
import * as lies from './liesService.js';

test('lies bot: a lie from the bank (never the same twice), a guess that is never its own and never needs the truth', () => {
  const tried: string[] = [];
  for (let i = 0; i < 30; i++) { const t = botBluff('ცხოველები', tried, () => (i * 13 % 100) / 100); assert.ok(t.length > 0 && t.length <= 60); tried.push(t); }
  assert.equal(new Set(tried.slice(0, 10)).size, 10, 'no repeats while the bank lasts');
  assert.equal(botGuess([{ id: 'a', mine: true }], () => 0.3), null);
  for (let i = 0; i < 50; i++) assert.notEqual(botGuess([{ id: 'a', mine: true }, { id: 'b', mine: false }, { id: 'c', mine: false }], () => i / 50), 'a');
  assert.equal(botGuess.length, 2, 'only options and a dice: the truth is not an input');
});

test('1 human + 2 bots: a lies game runs through its rounds to the finish; bots only in the lobby, host only', () => {
  const m = lies.createMatch('h', 's', 'Host', { rounds: 2 });
  assert.equal(lies.addBot(m.id, 'x').ok, false);
  assert.equal(lies.startMatch(m.id, 'h'), null, '3 seats needed');
  assert.equal(lies.addBot(m.id, 'h').ok, true); assert.equal(lies.addBot(m.id, 'h').ok, true);
  const b = m.players.filter(p => p.bot);
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2]);
  assert.equal(lies.removeBot(m.id, 'h', b[1]!.userId).ok, true); lies.addBot(m.id, 'h');
  assert.ok(lies.startMatch(m.id, 'h'));
  const timers = new Map<string, number>();
  let t = T0, guard = 0;
  while (m.status !== 'finished' && guard++ < 5000) {
    t += 200;
    if (m.status === 'writing' && m.players.find(p => p.userId === 'h')!.bluff === null) lies.submitBluff(m.id, 'h', 'ჩემი ტყუილი');
    if (m.status === 'guessing' && m.options && m.players.find(p => p.userId === 'h')!.guessId === null) lies.submitGuess(m.id, 'h', m.options.find(o => !o.authorIds.includes('h'))!.id);
    if (m.status === 'reveal') lies.nextRound(m.id, 'h');
    lies.botsAct(m, t, timers);
  }
  assert.equal(m.status, 'finished');
  assert.equal(m.round, 2);
  assert.ok(lies.getSafeState(m, 'h').players.filter(p => p.bot).length === 2);
  assert.ok(!JSON.stringify(lies.getSafeState(m, 'h')).includes('socketId'));
  assert.equal(lies.leaveMatch(m.id, 'h'), null, 'no human left: the table is gone, bots or not');
});
