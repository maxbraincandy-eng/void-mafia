/**
 * ალიასი — the host's lobby settings and „აკრძალული!“.
 *
 *   npx tsx --test src/services/aliasSettings.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, startMatch, startTurn, markWord, endTurn, rematch, getSafeState,
  setAliasSettings, callForbidden, aliasPool, ALIAS_MIN_DECK, ALIAS_ROUND_SECONDS, ALIAS_TARGETS, FORBIDDEN_PER_TURN, FORBIDDEN_GRACE_MS,
} from './aliasService.js';
import { ALIAS_CARDS, ALIAS_CATEGORIES, ALIAS_WORDS } from './aliasWords.js';

let n = 0;
/** h (team 0), b (team 1), c (team 0), d (team 1) and a watcher w, in the lobby. */
function table(pack?: 'vor') {
  const tag = `set${++n}`;
  const id = (x: string) => `${tag}_${x}`;
  const m = createMatch(id('h'), id('sh'), 'Host', { pack });
  for (const x of ['b', 'c', 'd']) joinMatch(m.id, id(x), id('s' + x), x.toUpperCase());
  spectateMatch(m.id, id('w'), id('sw'), 'W');
  return { m, id };
}
/** A running turn: the host describes for team 0; time has passed since the card came up. */
function playing(forbidden = true) {
  const t = table();
  if (forbidden) setAliasSettings(t.m.id, t.id('h'), { forbidden: true });
  assert.ok(startMatch(t.m.id, t.id('h')));
  assert.ok(startTurn(t.m.id, t.id('h')));
  return t;
}
const later = () => Date.now() + FORBIDDEN_GRACE_MS + 50;

test('a new table plays as it always did', () => {
  const { m } = table();
  assert.deepEqual(m.settings, { targetScore: 30, roundSeconds: 60, skipPenalty: 1, teamNames: ['ლურჯები', 'წითლები'], forbidden: false, difficulties: [], categories: [] });
  assert.equal(m.deck.length, ALIAS_WORDS.length);
});

test('round time and target: only the offered values, only the host, only in the lobby', () => {
  const { m, id } = table();
  for (const r of ALIAS_ROUND_SECONDS) assert.equal(setAliasSettings(m.id, id('h'), { roundSeconds: r })!.settings.roundSeconds, r);
  for (const t of ALIAS_TARGETS) assert.equal(setAliasSettings(m.id, id('h'), { targetScore: t })!.settings.targetScore, t);
  setAliasSettings(m.id, id('h'), { roundSeconds: 5, targetScore: '20', skipPenalty: 7, forbidden: 'yes', categories: 'animals', teamNames: 'x' });
  assert.deepEqual([m.settings.roundSeconds, m.settings.targetScore, m.settings.skipPenalty, m.settings.forbidden], [90, 75, 1, false]);
  for (const who of ['b', 'w', 'nobody']) assert.equal(setAliasSettings(m.id, id(who), { roundSeconds: 30 }), null, `${who} changed a setting`);
  startMatch(m.id, id('h'));
  assert.equal(setAliasSettings(m.id, id('h'), { roundSeconds: 30 }), null, 'changed during the game');
  assert.equal(m.settings.roundSeconds, 90);
});

test('a ვოროვსკოი table keeps its own settings', () => {
  const { m, id } = table('vor');
  assert.equal(setAliasSettings(m.id, id('h'), { forbidden: true, categories: ['animals'] }), null);
  assert.equal(m.settings.forbidden, false);
});

test('skip costs a point, or nothing when the host says so', () => {
  for (const [pen, left] of [[1, 1], [0, 2]] as const) {
    const { m, id } = table();
    setAliasSettings(m.id, id('h'), { skipPenalty: pen });
    startMatch(m.id, id('h')); startTurn(m.id, id('h'));
    markWord(m.id, id('h'), true); markWord(m.id, id('h'), true);
    markWord(m.id, id('h'), false);
    assert.equal(m.scores[0], left, `penalty ${pen}`);
    assert.equal(m.turn!.skipped, 1);
  }
});

test('team names are cleaned, kept short, never crude and never the same', () => {
  const { m, id } = table();
  const set = (a: unknown, b: unknown) => setAliasSettings(m.id, id('h'), { teamNames: [a, b] })!.settings.teamNames;
  assert.deepEqual(set('  <b>არწივები</b> ', 'ძალიან გრძელი სახელი გუნდისთვის'), ['არწივები', 'ძალიან გრძელი სა']);
  assert.deepEqual(set('', 5), ['არწივები', 'ძალიან გრძელი სა'], 'an empty name keeps the old one');
  assert.deepEqual(set('მგლები', 'მგლები'), ['არწივები', 'ძალიან გრძელი სა']);
  assert.deepEqual(set('ბოზ', 'მგლები'), ['არწივები', 'მგლები']);
  assert.deepEqual(getSafeState(m, id('w')).settings.teamNames, ['არწივები', 'მგლები'], 'everyone sees them');
});

test('the word filter: the deck holds only the chosen words', () => {
  const { m, id } = table();
  setAliasSettings(m.id, id('h'), { categories: ['animals', 'food', 'no-such'], difficulties: [1] });
  assert.deepEqual(m.settings.categories, ['animals', 'food']);
  const want = ALIAS_CARDS.filter(c => ['animals', 'food'].includes(c.category) && c.difficulty === 1).map(c => c.word);
  assert.deepEqual([...m.deck].sort(), [...want].sort());
  assert.deepEqual(getSafeState(m, id('b')).deckInfo, { size: want.length, matched: want.length });
  setAliasSettings(m.id, id('h'), { categories: [...ALIAS_CATEGORIES], difficulties: [3, 2, 1] });
  assert.deepEqual([m.settings.categories, m.settings.difficulties], [[], []], 'all of them is the same as none');
  assert.equal(m.deck.length, ALIAS_WORDS.length);
});

test('any choice yields a deck big enough to play, and a narrow one says so', () => {
  // More categories only add words, so the single ones are the worst case of every combination.
  const diffs = [[], [1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]] as const;
  for (const c of [null, ...ALIAS_CATEGORIES]) for (const d of diffs) {
    const p = aliasPool({ categories: c ? [c] : [], difficulties: [...d] });
    assert.ok(p.words.length >= ALIAS_MIN_DECK, `${c} ${d}: ${p.words.length}`);
    if (c) assert.ok(p.words.every(w => ALIAS_CARDS.find(x => x.word === w)!.category === c), `${c}: widened past the category`);
  }
  const { m, id } = table();
  setAliasSettings(m.id, id('h'), { categories: ['clothes'], difficulties: [3] });
  const info = getSafeState(m, id('h')).deckInfo;
  assert.ok(info.matched < ALIAS_MIN_DECK && info.size >= ALIAS_MIN_DECK, JSON.stringify(info));
});

test('the settings survive a rematch', () => {
  const { m, id } = table();
  setAliasSettings(m.id, id('h'), { roundSeconds: 45, targetScore: 20, skipPenalty: 0, forbidden: true, teamNames: ['ა', 'ბ'], categories: ['nature'], difficulties: [2] });
  const before = structuredClone(m.settings), deck = [...m.deck];
  startMatch(m.id, id('h'));
  m.status = 'finished';
  assert.ok(rematch(m.id, id('h')));
  assert.deepEqual(m.settings, before);
  assert.deepEqual(m.deck, deck);
});

test('აკრძალული: the other team sees the word only when it is on; nobody else does', () => {
  const on = playing();
  const see = (x: string) => getSafeState(on.m, on.id(x));
  assert.equal(see('b').rivalWord, on.m.currentWord);
  assert.equal(see('d').rivalWord, on.m.currentWord);
  for (const x of ['h', 'c', 'w']) assert.equal(see(x).rivalWord, null, x);
  assert.equal(see('c').myWord, null);
  const off = playing(false);
  assert.equal(getSafeState(off.m, off.id('b')).rivalWord, null);
  assert.equal(callForbidden(off.m.id, off.id('b'), off.m.turn!.cardNo, later()), 'no', 'off means off');
});

test('აკრძალული: minus one for the describing team, a new card, and everybody sees who called', () => {
  const { m, id } = playing();
  markWord(m.id, id('h'), true); markWord(m.id, id('h'), true);
  const word = m.currentWord!, card = m.turn!.cardNo;
  assert.equal(typeof callForbidden(m.id, id('b'), card, later()), 'object');
  assert.equal(m.scores[0], 1);
  assert.equal(m.scores[1], 0);
  assert.notEqual(m.currentWord, word);
  assert.equal(m.turn!.skipped, 0);
  for (const x of ['h', 'b', 'c', 'w']) assert.deepEqual(getSafeState(m, id(x)).turn!.lastForbidden, { n: 1, byId: id('b'), byName: 'B', word });
  // the describer's tap for the replaced card does not settle the new one
  assert.equal(markWord(m.id, id('h'), true, card), null);
  assert.ok(markWord(m.id, id('h'), true, m.turn!.cardNo));
  endTurn(m.id);
  assert.deepEqual(getSafeState(m, id('w')).lastTurnLog!.find(l => l.by), { word, got: false, by: 'B' });
});

test('აკრძალული: opponents only, once per card, not at once, and only so many times a turn', () => {
  const { m, id } = playing();
  const no = () => m.turn!.cardNo;
  for (const x of ['h', 'c', 'w', 'stranger']) assert.equal(callForbidden(m.id, id(x), no(), later()), 'no', x);
  assert.equal(callForbidden(m.id, id('b'), no()), 'soon', 'a card just dealt cannot have been explained yet');
  assert.equal(callForbidden(m.id, id('b'), undefined, later()), 'stale');
  const card = no();
  assert.equal(typeof callForbidden(m.id, id('b'), card, later()), 'object');
  assert.equal(callForbidden(m.id, id('d'), card, later()), 'stale', 'two players pressing for one card');
  for (let i = 1; i < FORBIDDEN_PER_TURN; i++) assert.equal(typeof callForbidden(m.id, id('d'), no(), later()), 'object');
  assert.equal(callForbidden(m.id, id('b'), no(), later()), 'cap');
  assert.equal(getSafeState(m, id('b')).turn!.forbiddenLeft, 0);
  assert.equal(m.scores[0], 0, 'the score does not go below nothing');
  assert.equal(callForbidden(m.id, id('b'), no(), m.turn!.endsAt + 1), 'no', 'after the clock');
});
