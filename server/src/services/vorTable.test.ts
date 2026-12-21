/**
 * ვოროვსკოი ალიასი — the pack, the import checks and the round: card, scoring, host review, end of game.
 *
 *   npx tsx --test src/services/vorTable.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'assert';

import { VOR_WORDS } from '../data/vorWords.js';
import { VOR_LIMITS, defaultVorCards, parseVorImport, isCrude, cleanText } from './vorPack.js';
import {
  createMatch, joinMatch, spectateMatch, startMatch, startTurn, endTurn, markWord, markVor, flipVorCard, confirmVorReview,
  setVorSettings, importVorWords, resetVorWords, getSafeState, rematch, vorDelta, leaveMatch,
} from './aliasService.js';

const json = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ word: `სიტყვა${i}`, meaning: `მნიშვნელობა ${i}` })));

/** Host a + b (team 0 and 1 alternate) + c + d, a watcher w. */
function table(tag: string, opts: { targetScore?: number } = {}) {
  const m = createMatch(`${tag}_a`, `${tag}_sa`, 'A', { pack: 'vor', ...opts });
  for (const x of ['b', 'c', 'd']) joinMatch(m.id, `${tag}_${x}`, `${tag}_s${x}`, x.toUpperCase());
  spectateMatch(m.id, `${tag}_w`, `${tag}_sw`, 'W');
  return m;
}
/** The explainer of the team to play, with the match started. */
function begin(tag: string, opts: { targetScore?: number } = {}) {
  const m = table(tag, opts);
  assert.ok(startMatch(m.id, `${tag}_a`));
  return m;
}
const explainer = (m: ReturnType<typeof table>) => getSafeState(m, m.hostId).nextDescriberId!;
const play = (m: ReturnType<typeof table>, marks: Array<'ok' | 'half' | 'skip'>) => {
  const d = explainer(m);
  assert.ok(startTurn(m.id, d), 'the turn did not start');
  for (const k of marks) assert.ok(markVor(m.id, d, k), `could not mark ${k}`);
  assert.ok(endTurn(m.id));
};

// ── the pack ─────────────────────────────────────────────────────────────────

test('the built-in pack: every card filled, in bounds, no repeated card, nothing crude', () => {
  assert.ok(VOR_WORDS.length >= 400);
  const seen = new Set<string>();
  for (const [word, meaning] of VOR_WORDS) {
    assert.ok(word && meaning, `empty: ${word}|${meaning}`);
    assert.equal(word, word.trim()); assert.equal(meaning, meaning.trim());
    assert.ok(word.length <= VOR_LIMITS.word && meaning.length <= VOR_LIMITS.meaning, word);
    assert.ok(!/[<>]/.test(word + meaning), `markup in ${word}`);
    const key = `${word.toLowerCase()}|${meaning.toLowerCase()}`;
    assert.ok(!seen.has(key), `twice: ${word}`);
    seen.add(key);
    assert.ok(!isCrude(word) && !isCrude(meaning), `the blocklist hits the default pack: ${word}`);
  }
  // A word may come twice only with another meaning — never as the same card.
  assert.equal(defaultVorCards().length, VOR_WORDS.length);
});

// ── importing ────────────────────────────────────────────────────────────────

test('import: a good list is accepted, cleaned and de-duplicated', () => {
  const r = parseVorImport(JSON.stringify([
    { word: ' <b>ხატა</b> ', meaning: 'საკანი   <i>ან</i> ოთახი' }, { word: 'ხატა', meaning: 'საკანი ან ოთახი' }, { word: 'ზონა', meaning: 'ციხე' },
    ...Array.from({ length: 9 }, (_, i) => ({ word: `w${i}`, meaning: `m${i}` })),
  ]));
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.cards.length, 11); assert.equal(r.duplicates, 1); assert.deepEqual(r.cards[0], { word: 'ხატა', meaning: 'საკანი ან ოთახი' }); }
});

test('import: limits, shape, markup and the blocklist', () => {
  const bad = (raw: unknown, mode: 'replace' | 'add' = 'replace') => { const r = parseVorImport(raw, mode); assert.equal(r.ok, false, String(raw).slice(0, 60)); return r.ok ? '' : r.error; };
  bad(''); bad(undefined); bad('not json'); bad('{"word":"a"}'); bad('[]');
  bad(json(VOR_LIMITS.entries + 1));
  assert.equal(parseVorImport(json(VOR_LIMITS.entries)).ok, true, '2000 is allowed');
  bad(JSON.stringify([{ word: 'x'.repeat(61), meaning: 'm' }]), 'add');
  bad(JSON.stringify([{ word: 'w', meaning: 'm'.repeat(201) }]), 'add');
  assert.equal(parseVorImport(JSON.stringify([{ word: 'x'.repeat(60), meaning: 'm'.repeat(200) }]), 'add').ok, true);
  bad(JSON.stringify([{ word: 'w', meaning: '' }]), 'add');
  bad(JSON.stringify([{ word: '<br>', meaning: 'm' }]), 'add');
  bad(JSON.stringify([{ word: 5, meaning: 'm' }]), 'add');
  bad(JSON.stringify(['w']), 'add');
  bad(JSON.stringify([{ word: 'ბოზი', meaning: 'რაღაც' }]), 'add');
  bad(JSON.stringify([{ word: 'w', meaning: 'это сука и мудак' }]), 'add');
  bad(json(5), 'replace');                                   // too few to replace the pack
  assert.equal(parseVorImport(json(5), 'add').ok, true);     // …but fine to add
  assert.equal(cleanText('a<b>x</b>&nbsp;c'), 'a x c');
  assert.ok(!/</.test(cleanText('<img src=x onerror=1>hi')));
});

test('import: only the host, only in the lobby, replacing or adding; reset brings the default back', () => {
  const m = table('imp1');
  assert.ok('error' in importVorWords(m.id, 'imp1_b', json(20), 'replace'), 'a player imported');
  assert.ok('error' in importVorWords(m.id, 'imp1_a', 'oops', 'replace'));
  const n = m.vor!.cards.length;
  const r = importVorWords(m.id, 'imp1_a', json(20), 'add');
  assert.ok(!('error' in r) && r.added === 20);
  assert.equal(m.vor!.cards.length, n + 20);
  assert.ok('error' in importVorWords(m.id, 'imp1_a', json(20), 'add'), 'the same cards again add nothing');
  const rep = importVorWords(m.id, 'imp1_a', json(12), 'replace');
  assert.ok(!('error' in rep)); assert.equal(m.vor!.cards.length, 12);
  assert.equal(getSafeState(m, 'imp1_a').vor!.packSize, 12);
  assert.ok(resetVorWords(m.id, 'imp1_a')); assert.equal(m.vor!.cards.length, VOR_WORDS.length);
  startMatch(m.id, 'imp1_a');
  assert.ok('error' in importVorWords(m.id, 'imp1_a', json(20), 'add'), 'imported mid-game');
});

// ── settings ─────────────────────────────────────────────────────────────────

test('settings: host only, lobby only, only the allowed values, team names cleaned', () => {
  const m = table('set1');
  assert.equal(setVorSettings(m.id, 'set1_b', { roundSeconds: 90 }), null);
  assert.ok(setVorSettings(m.id, 'set1_a', { roundSeconds: 90, targetScore: 50, skipPenalty: 1, teamNames: ['  <b>ბიჭები</b> ', '   '] }));
  assert.equal(m.settings.roundSeconds, 90); assert.equal(m.settings.targetScore, 50); assert.equal(m.vor!.skipPenalty, 1);
  assert.deepEqual(m.vor!.teamNames, ['ბიჭები', 'წითლები']);
  setVorSettings(m.id, 'set1_a', { roundSeconds: 7, targetScore: 1000, skipPenalty: 5 });
  assert.equal(m.settings.roundSeconds, 90); assert.equal(m.settings.targetScore, 50); assert.equal(m.vor!.skipPenalty, 1);
  startMatch(m.id, 'set1_a');
  assert.equal(setVorSettings(m.id, 'set1_a', { roundSeconds: 45 }), null);
  const q = createMatch('set2_a', 's', 'A', { pack: 'vor', roundSeconds: 61, targetScore: 33 });
  assert.equal(q.settings.roundSeconds, 60); assert.equal(q.settings.targetScore, 30);
});

// ── the round ────────────────────────────────────────────────────────────────

test('the meaning goes to the explainer\'s own state and to nobody else\'s', () => {
  const m = begin('lk1');
  const d = explainer(m);
  assert.ok(startTurn(m.id, d));
  const card = m.vor!.current!;
  for (const uid of ['lk1_a', 'lk1_b', 'lk1_c', 'lk1_d', 'lk1_w', 'someone-else']) {
    const st = getSafeState(m, uid);
    assert.equal(st.vor!.word, card.word, 'the word is for the table');
    if (uid === d) assert.equal(st.vor!.meaning, card.meaning);
    else assert.equal(st.vor!.meaning, null, `${uid} was sent the meaning`);
    const wire = JSON.stringify(st);
    if (uid !== d) assert.ok(!wire.includes(card.meaning), `${uid}'s state carries the meaning`);
    assert.equal(st.vor!.review, null);
  }
  // Nothing but the card in hand: no deck, no pool, no history.
  assert.ok(!JSON.stringify(getSafeState(m, 'lk1_c')).includes('"deck"'));
  // Plain Alias is untouched by it: no vor block, and its own marking works.
  const plain = createMatch('lk1p_a', 's', 'A', {}); assert.equal(getSafeState(plain, 'lk1p_a').vor, null); assert.equal(plain.pack, 'alias');
  assert.equal(markWord(m.id, d, true), null, 'the plain mark worked on a ვოროვსკოი table');
});

test('only the explainer marks, and only while the clock runs', () => {
  const m = begin('mk1');
  const d = explainer(m);
  startTurn(m.id, d);
  const other = ['mk1_a', 'mk1_b', 'mk1_c', 'mk1_d'].find(x => x !== d)!;
  assert.equal(markVor(m.id, other, 'ok'), null);
  assert.equal(markVor(m.id, 'mk1_w', 'ok'), null);
  assert.equal(markVor(m.id, d, 'nonsense'), null);
  assert.equal(startTurn(m.id, d), null, 'a second start');
  m.turn!.endsAt = Date.now() - 1;
  assert.equal(markVor(m.id, d, 'ok'), null, 'marked after the time');
});

test('cards do not repeat until the pool is used up, then it reshuffles', () => {
  const m = begin('dk1');
  const n = m.vor!.cards.length;
  const d = explainer(m);
  startTurn(m.id, d);
  const seen = new Set<string>([m.vor!.current!.word + '|' + m.vor!.current!.meaning]);
  for (let i = 0; i < n - 1; i++) { markVor(m.id, d, 'skip'); const c = m.vor!.current!; const k = c.word + '|' + c.meaning; assert.ok(!seen.has(k), `${k} came twice before the pool ran out`); seen.add(k); }
  assert.equal(seen.size, n);
  markVor(m.id, d, 'skip'); assert.ok(m.vor!.current, 'the deck did not refill');
});

test('end of the clock: the turn is laid open to the table, with words and meanings, and nothing counts yet', () => {
  const m = begin('rv1');
  const d = explainer(m);
  startTurn(m.id, d);
  const first = m.vor!.current!;
  markVor(m.id, d, 'ok'); markVor(m.id, d, 'half'); markVor(m.id, d, 'skip');
  const inHand = m.vor!.current!;
  assert.deepEqual(getSafeState(m, d).vor!.progress, { ok: 1, half: 1, skip: 1 });
  endTurn(m.id);
  assert.deepEqual(m.scores, [0, 0], 'scored before the host confirmed');
  assert.equal(m.turn, null);
  for (const uid of ['rv1_a', 'rv1_b', 'rv1_c', 'rv1_d', 'rv1_w']) {
    const st = getSafeState(m, uid);
    const rv = st.vor!.review!;
    assert.deepEqual(rv.cards.map(c => c.status), ['ok', 'half', 'skip']);
    assert.equal(rv.cards[0]!.word, first.word); assert.equal(rv.cards[0]!.meaning, first.meaning);
    assert.ok(!JSON.stringify(rv).includes(inHand.meaning) || inHand.meaning === first.meaning, 'the unsettled card was shown');
    assert.equal(st.vor!.meaning, null);
    assert.equal(st.nextDescriberId, null, 'the next turn can not start before the confirm');
    assert.equal(rv.delta, 1.5);
  }
  assert.equal(startTurn(m.id, explainer(m) ?? d), null);
});

test('the host flips a status with one tap (✓ → ½ → ✗ → ✓), nobody else does, and the confirm applies it', () => {
  const m = begin('fl1');
  const d = explainer(m);
  startTurn(m.id, d); markVor(m.id, d, 'ok'); markVor(m.id, d, 'ok'); endTurn(m.id);
  assert.equal(flipVorCard(m.id, 'fl1_b', 0), null, 'a player flipped');
  assert.equal(flipVorCard(m.id, 'fl1_a', 5), null); assert.equal(flipVorCard(m.id, 'fl1_a', -1), null);
  const status = () => m.vor!.review!.cards.map(c => c.status);
  flipVorCard(m.id, 'fl1_a', 0); assert.deepEqual(status(), ['half', 'ok']);
  flipVorCard(m.id, 'fl1_a', 0); assert.deepEqual(status(), ['skip', 'ok']);
  flipVorCard(m.id, 'fl1_a', 0); assert.deepEqual(status(), ['ok', 'ok']);
  flipVorCard(m.id, 'fl1_a', 1); // ½
  assert.equal(confirmVorReview(m.id, 'fl1_b'), null, 'a player confirmed while the host is here');
  assert.ok(confirmVorReview(m.id, 'fl1_a'));
  assert.equal(m.scores[0], 1.5);
  assert.equal(m.vor!.review, null);
  assert.equal(m.activeTeam, 1); assert.equal(m.round, 2);
  assert.equal(confirmVorReview(m.id, 'fl1_a'), null, 'confirmed twice');
  assert.ok(startTurn(m.id, explainer(m)), 'the next team could not start');
});

test('skip penalty: 0 costs nothing, 1 costs a point; a score never goes below 0', () => {
  assert.equal(vorDelta([{ status: 'skip' }, { status: 'ok' }, { status: 'half' }], 0), 1.5);
  assert.equal(vorDelta([{ status: 'skip' }, { status: 'ok' }, { status: 'half' }], 1), 0.5);
  const free = begin('pn1');
  play(free, ['skip', 'skip', 'ok']); confirmVorReview(free.id, 'pn1_a');
  assert.equal(free.scores[0], 1);
  const hard = table('pn2'); setVorSettings(hard.id, 'pn2_a', { skipPenalty: 1 }); startMatch(hard.id, 'pn2_a');
  play(hard, ['skip', 'skip', 'ok']); confirmVorReview(hard.id, 'pn2_a');
  assert.equal(hard.scores[0], 0, '−1 −1 +1 clamps at 0');
});

test('a flip changes the points: the host can turn a ✓ into a ✗ with the penalty on', () => {
  const m = table('pn3'); setVorSettings(m.id, 'pn3_a', { skipPenalty: 1 }); startMatch(m.id, 'pn3_a');
  play(m, ['ok', 'ok', 'ok']);
  flipVorCard(m.id, 'pn3_a', 0); flipVorCard(m.id, 'pn3_a', 0);   // ✓ → ½ → ✗
  assert.equal(getSafeState(m, 'pn3_a').vor!.review!.delta, 1);
  confirmVorReview(m.id, 'pn3_a');
  assert.equal(m.scores[0], 1);
});

test('the game ends when a team has reached the target — after the other team has had its turn', () => {
  const m = begin('en1', { targetScore: 20 });
  m.settings.targetScore = 20;
  // Team 0 reaches 20 in its turn: team 1 still plays.
  play(m, Array(20).fill('ok')); confirmVorReview(m.id, 'en1_a');
  assert.equal(m.status, 'play'); assert.equal(m.scores[0], 20); assert.equal(m.activeTeam, 1);
  // Team 1 scores less: team 0 wins.
  play(m, Array(5).fill('ok')); confirmVorReview(m.id, 'en1_a');
  assert.equal(m.status, 'finished'); assert.equal(m.winner, 0);
  assert.equal(m.dissolved, false);
  // Rematch: scores, review and card are cleared; the table is a lobby again.
  assert.ok(rematch(m.id, 'en1_a'));
  assert.equal(m.status, 'waiting'); assert.deepEqual(m.scores, [0, 0]); assert.equal(m.vor!.review, null); assert.equal(m.vor!.current, null);
});

test('a team that overtakes gets the win; a level score plays on; a team 1 win ends it too', () => {
  const m = begin('en2'); m.settings.targetScore = 20;
  play(m, Array(10).fill('ok')); confirmVorReview(m.id, 'en2_a');
  play(m, Array(20).fill('ok')); confirmVorReview(m.id, 'en2_a');
  assert.equal(m.status, 'finished'); assert.equal(m.winner, 1);
  const t = begin('en3'); t.settings.targetScore = 20;
  play(t, Array(20).fill('ok')); confirmVorReview(t.id, 'en3_a');
  play(t, Array(20).fill('ok')); confirmVorReview(t.id, 'en3_a');
  assert.equal(t.status, 'play', 'level at the target: another round');
  assert.equal(t.activeTeam, 0);
});

test('a host who dropped out cannot hold the table: a player confirms for him', () => {
  const m = begin('dr1');
  play(m, ['ok']);
  const host = m.players.find(p => p.userId === 'dr1_a')!;
  host.connected = false;
  assert.ok(confirmVorReview(m.id, 'dr1_b'));
  assert.equal(m.scores[0], 1);
});

test('the explainer leaving mid-turn: the clock stops and the table goes on to the review', () => {
  const m = begin('lv1');
  const d = explainer(m);
  startTurn(m.id, d);
  leaveMatch(m.id, d);
  assert.ok(m.turn!.endsAt <= Date.now());
  assert.ok(endTurn(m.id));
  assert.ok(m.vor!.review);
});
