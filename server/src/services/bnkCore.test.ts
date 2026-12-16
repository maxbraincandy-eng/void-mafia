/**
 * ბუნკერი — the rules: capacity, the elimination schedule for 4..12 players, the vote count (ties, immunity, double votes),
 * the cards and the AI answers' validation.
 *
 *   npx tsx --test src/services/bnkCore.test.ts
 */
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  capacity, defaultRounds, eliminationSchedule, roundsRange, roundQuota, maxPerRound, cleanRounds, tally, resolveVote, pickRandom, dealCards, drawCard, poolSize, CATS, parseBio, profYears, maxExperience, handConsistent, redrawCards, fixYears,
  SCENARIOS, parseScenario, parseEpilogue, ruleVerdict, SPECIAL_KINDS, type Cat,
} from './bnkCore.js';

test('capacity is half of the players, rounded down', () => {
  const want: Record<number, number> = { 4: 2, 5: 2, 6: 3, 7: 3, 8: 4, 9: 4, 10: 5, 11: 5, 12: 6 };
  for (const [n, c] of Object.entries(want)) assert.equal(capacity(Number(n)), c, `n=${n}`);
});

test('default rounds: 4-5 -> 3, 6-8 -> 4, 9-12 -> 5', () => {
  for (const n of [4, 5]) assert.equal(defaultRounds(n), 3);
  for (const n of [6, 7, 8]) assert.equal(defaultRounds(n), 4);
  for (const n of [9, 10, 11, 12]) assert.equal(defaultRounds(n), 5);
});

test('the elimination schedule, for every n from 4 to 12 and every possible number of rounds: sums to n - capacity, never negative, at most one per round for 4-5, zeros only first', () => {
  for (let n = 4; n <= 12; n++) {
    const total = n - capacity(n);
    const { min, max } = roundsRange(n);
    assert.ok(min <= defaultRounds(n) && defaultRounds(n) <= max, `default rounds are feasible for n=${n}`);
    for (let r = min; r <= max; r++) {
      const s = eliminationSchedule(n, r);
      assert.equal(s.length, r, `n=${n} r=${r}`);
      assert.equal(s.reduce((a, b) => a + b, 0), total, `n=${n} r=${r} sum`);
      assert.ok(s.every(x => x >= 0 && Number.isInteger(x)), `n=${n} r=${r} not negative`);
      assert.ok(s.every(x => x <= maxPerRound(n)), `n=${n} r=${r} cap per round`);
      if (n <= 5) assert.ok(s.every(x => x <= 1), `n=${n} r=${r}: no round above one`);
      // zeros come first (a round without anybody leaving is an early one), and the last round always has somebody
      const firstNonZero = s.findIndex(x => x > 0);
      assert.ok(s.slice(firstNonZero).every(x => x > 0), `n=${n} r=${r} zeros only at the start: ${s}`);
      assert.ok(s[r - 1]! > 0);
    }
  }
});

test('the default schedules are the intended ones', () => {
  assert.deepEqual(eliminationSchedule(4), [0, 1, 1]);
  assert.deepEqual(eliminationSchedule(5), [1, 1, 1]);
  assert.deepEqual(eliminationSchedule(6), [0, 1, 1, 1]);
  assert.deepEqual(eliminationSchedule(7), [1, 1, 1, 1]);
  assert.deepEqual(eliminationSchedule(8), [1, 1, 1, 1]);
  assert.deepEqual(eliminationSchedule(9), [1, 1, 1, 1, 1]);
  assert.deepEqual(eliminationSchedule(10), [1, 1, 1, 1, 1]);
  assert.deepEqual(eliminationSchedule(11), [1, 1, 1, 1, 2]);
  assert.deepEqual(eliminationSchedule(12), [1, 1, 1, 1, 2]);
});

test('an override outside the possible range is brought into it', () => {
  assert.equal(cleanRounds(4, 1), roundsRange(4).min);
  assert.equal(cleanRounds(4, 99), roundsRange(4).max);
  assert.equal(cleanRounds(8, undefined), 4);
});

test('the quota of a round: the plan plus what was missed, capped, and never more than is needed', () => {
  const s = eliminationSchedule(6); // [0,1,1,1], cap 3
  assert.equal(roundQuota(6, s, 1, 6, 0), 0);
  assert.equal(roundQuota(6, s, 2, 6, 0), 1);
  assert.equal(roundQuota(6, s, 3, 6, 0), 2, 'round 2 failed: round 3 owes two');
  assert.equal(roundQuota(6, s, 4, 5, 1), 2);
  assert.equal(roundQuota(6, s, 5, 4, 2), 1, 'an extra round past the plan owes what is left');
  assert.equal(roundQuota(6, s, 5, 3, 3), 0, 'nothing is owed at capacity');
  const s4 = eliminationSchedule(4);
  assert.equal(roundQuota(4, s4, 3, 4, 0), 1, 'with 4 players it is never more than one a round');
});

test('tally: immune targets get nothing, a vetoed voter counts for nothing, a double vote counts twice', () => {
  const votes = { a: 'x', b: 'x', c: 'y', d: 'y' };
  assert.deepEqual(tally({ votes }), { x: 2, y: 2 });
  assert.deepEqual(tally({ votes, immune: new Set(['x']) }), { y: 2 });
  assert.deepEqual(tally({ votes, double: new Set(['a']) }), { x: 3, y: 2 });
  assert.deepEqual(tally({ votes, veto: new Set(['a', 'b']) }), { y: 2 });
});

test('resolveVote: a clear winner, a tie at the edge, several places, nobody with a vote', () => {
  assert.deepEqual(resolveVote({ a: 3, b: 1 }, 1), { out: ['a'], tied: [], tieSlots: 0, shortfall: 0 });
  const t = resolveVote({ a: 2, b: 2, c: 1 }, 1);
  assert.deepEqual([t.out, t.tied.sort(), t.tieSlots], [[], ['a', 'b'], 1]);
  const two = resolveVote({ a: 4, b: 2, c: 2, d: 1 }, 2);
  assert.deepEqual([two.out, two.tied.sort(), two.tieSlots], [['a'], ['b', 'c'], 1]);
  assert.deepEqual(resolveVote({ a: 2, b: 2 }, 2).out.sort(), ['a', 'b'], 'two places for two tied: both go');
  const none = resolveVote({}, 1);
  assert.deepEqual([none.out, none.shortfall], [[], 1]);
  assert.equal(resolveVote({ a: 5 }, 2).shortfall, 1, 'one person with votes, two places: one is not filled');
});

test('pickRandom takes k of the list and never repeats', () => {
  let s = 3; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
  const r = pickRandom(['a', 'b', 'c', 'd'], 2, rnd);
  assert.equal(r.length, 2); assert.notEqual(r[0], r[1]);
});

test('cards: seven kinds, about forty of each, a profession comes with years, a hand has one of each', () => {
  for (const c of CATS) assert.ok(poolSize(c) >= 40, c);
  let s = 11; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
  const hand = dealCards(rnd);
  assert.deepEqual(hand.map(c => c.cat), CATS);
  assert.match(hand[0]!.text, /\d+ წლის გამოცდილება|დამწყები/);
  assert.match(hand[1]!.text, /წლის/);
  const again = drawCard('bag' as Cat, rnd, [hand[5]!.text]);
  assert.notEqual(again.text, hand[5]!.text, 'a replacement is a different card');
  assert.equal(SPECIAL_KINDS.length, 11);
});

test('the ten written scenarios are valid scenarios (3-4 sentences, 1-5 years, 2-3 facilities)', () => {
  assert.equal(SCENARIOS.length, 10);
  for (const sc of SCENARIOS) {
    assert.ok(parseScenario(JSON.stringify({ catastrophe: { title: sc.title, description: sc.description, outside: sc.outside }, years: sc.years, bunker: sc.bunker })), sc.title);
  }
});

const GOOD = { catastrophe: { title: 'ნაცრის წვიმა', description: 'უზარმაზარი ვულკანი ღამით ააფეთქდა. ცა რამდენიმე საათში ნაცრით დაიფარა. ქალაქები წყვდიადშია და გზები დაკეტილია. ხალხი სასოწარკვეთილი თავშესაფარს ეძებს.', outside: 'გარეთ ცივა, ჰაერი მძიმეა და საჭმელი თითქმის აღარსად არის.' }, years: 3, bunker: { size: 'საშუალო, 300 კვადრატული მეტრი', supplies: 'კონსერვები ორი წლისთვის', facilities: ['გენერატორი', 'სამედიცინო ოთახი'], problem: 'ვენტილაცია ხშირად ფუჭდება' } };
test('parseScenario: strict JSON only; every field, Georgian text, sentence count, years and facilities are checked', () => {
  assert.ok(parseScenario(JSON.stringify(GOOD)));
  assert.ok(parseScenario('```json\n' + JSON.stringify(GOOD) + '\n```'));
  assert.equal(parseScenario('not json'), null);
  assert.equal(parseScenario(JSON.stringify({ ...GOOD, years: 9 })), null);
  assert.equal(parseScenario(JSON.stringify({ ...GOOD, bunker: { ...GOOD.bunker, facilities: ['ერთი'] } })), null);
  assert.equal(parseScenario(JSON.stringify({ ...GOOD, catastrophe: { ...GOOD.catastrophe, description: 'Ash falls from the sky. The cities are dark. People hide in the basements. Nobody comes to help us now.' } })), null, 'English is refused');
  assert.equal(parseScenario(JSON.stringify({ ...GOOD, catastrophe: { ...GOOD.catastrophe, description: 'ერთი წინადადება მხოლოდ და ძალიან მოკლე ტექსტი ამაზე მეტი არაფერია აქ საერთოდ.' } })), null, 'sentence count');
  assert.equal(parseScenario(JSON.stringify({ catastrophe: GOOD.catastrophe })), null);
});

const EPI = 'ბუნკერის კარი დაიხურა და ჯგუფმა ახალი ცხოვრება დაიწყო. ექიმმა პირველივე კვირას მოაწესრიგა სამედიცინო ოთახი. ფერმერმა თესლები მიწისქვეშა ბაღში დათესა. ელექტრიკოსმა გენერატორი გამართა. ზამთარი რთული იყო, მაგრამ ყველას გაუძლო. ხუთი წლის შემდეგ ისინი პირველად გავიდნენ გარეთ.';
test('parseEpilogue: needs 5+ Georgian sentences, an allowed verdict word and a line for every eliminated name', () => {
  const ok = { epilogue: EPI, verdict: 'გადარჩნენ', eliminated: { გიო: 'გიომ ბუნკერის კარი გარედან მიაკაკუნა.' } };
  assert.equal(parseEpilogue(JSON.stringify(ok), ['გიო'])?.verdict, 'survived');
  assert.equal(parseEpilogue(JSON.stringify({ ...ok, verdict: 'ნაწილობრივ გადარჩნენ' }), ['გიო'])?.verdict, 'partly');
  assert.equal(parseEpilogue(JSON.stringify({ ...ok, verdict: 'ვერ გადარჩნენ' }), ['გიო'])?.verdict, 'failed');
  assert.equal(parseEpilogue(JSON.stringify({ ...ok, verdict: 'ალბათ' }), ['გიო']), null, 'an unknown verdict');
  assert.equal(parseEpilogue(JSON.stringify({ ...ok, eliminated: {} }), ['გიო']), null, 'a missing line');
  assert.equal(parseEpilogue(JSON.stringify({ ...ok, epilogue: 'მოკლე.' }), ['გიო']), null);
  assert.ok(parseEpilogue(JSON.stringify({ epilogue: EPI, verdict: 'გადარჩნენ' }), []), 'nobody eliminated, no lines needed');
});

test('the rule-based verdict: no doctor with sick people, nobody who can have children, no food - all count', () => {
  const p = (name: string, cards: Partial<Record<Cat, string>>) => ({ name, cards: { prof: 'მასწავლებელი', bio: 'მამაკაცი, 30 წლის', health: 'სრულიად ჯანმრთელი', hobby: 'ჭადრაკი', phobia: 'სიბნელის შიში', bag: 'გიტარა', fact: 'x', ...cards } as Record<Cat, string> });
  const good = ruleVerdict([p('a', { prof: 'ქირურგი · 10 წლის გამოცდილება' }), p('b', { bio: 'ქალი, 28 წლის', prof: 'ფერმერი · 5 წლის გამოცდილება' }), p('c', { prof: 'ელექტრიკოსი · 8 წლის გამოცდილება' })]);
  assert.equal(good.verdict, 'survived');
  const bad = ruleVerdict([p('a', { health: 'შაქრიანი დიაბეტი, ინსულინი სჭირდება' }), p('b', { bio: 'ქალი, 60 წლის, შვილების გაჩენა აღარ შეუძლია', health: 'გულის უკმარისობა' })]);
  assert.equal(bad.verdict, 'failed');
  assert.ok(bad.reasons.includes('noMedicSick') && bad.reasons.includes('noKids') && bad.reasons.includes('noFood'));
});

test('the card pools: no duplicates, no leftover placeholder or half-written phrases, only Georgian text, every written scenario is clean', () => {
  const pools = JSON.parse(readFileSync(new URL('../data/bunkerCards.json', import.meta.url), 'utf8')) as Record<string, string[]>;
  for (const cat of CATS) {
    const list = pools[cat]!;
    assert.equal(new Set(list).size, list.length, `no duplicates in ${cat}`);
    for (const t of list) {
      assert.ok(/[Ⴀ-ჿ]/.test(t), `${cat}: Georgian text "${t}"`);
      assert.ok(!/[A-Za-z]/.test(t) && !/\s{2,}|^\s|\s$/.test(t), `${cat}: clean "${t}"`);
      assert.ok(t.length >= 3 && t.length <= 90, `${cat}: length "${t}"`);
    }
  }
  assert.ok(!pools.bag!.some(t => t.includes('უფირო')) && !pools.bag!.some(t => t.includes('უძილობა მოსწონს')));
  for (const sc of SCENARIOS) {
    for (const t of [sc.title, sc.description, sc.outside, sc.bunker.size, sc.bunker.supplies, sc.bunker.problem, ...sc.bunker.facilities]) assert.ok(!/\s{2,}|^\s|\s$/.test(t), `clean scenario text "${t.slice(0, 30)}"`);
  }
  assert.equal(new Set(SCENARIOS.map(x => x.title)).size, SCENARIOS.length, 'ten different titles');
});

function lcg(seed: number) { let s = seed; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; }

test('cards: thousands of hands are consistent — years <= age-18, age 18..70, no forbidden pairs', () => {
  const rnd = lcg(7);
  let beginners = 0, withYears = 0;
  for (let i = 0; i < 6000; i++) {
    const hand = dealCards(rnd);
    const bio = parseBio(hand[1]!.text)!;
    assert.ok(bio, hand[1]!.text);
    assert.ok(bio.age >= 18 && bio.age <= 70, hand[1]!.text);
    const y = profYears(hand[0]!.text)!;
    assert.ok(y <= bio.age - 18, `${hand[0]!.text} at ${bio.age}`);
    assert.ok(y <= 45);
    y === 0 ? beginners++ : withYears++;
    assert.ok(handConsistent(hand), hand.map(c => c.text).join(' | '));
  }
  assert.ok(withYears > beginners);
});

test('cards: a 21-year-old never has 19 years of experience; a surgeon is at least 30', () => {
  assert.equal(maxExperience('ფერმერი', 21), 3);
  assert.equal(maxExperience('ფერმერი', 18), 0);
  assert.equal(maxExperience('ფერმერი', 70), 45);
  const base = ['', '', 'სრულიად ჯანმრთელი', 'ხატვა', 'სიბერის შიში', 'გიტარა', 'სრულიად ჩვეულებრივი ადამიანია, არაფრით გამოირჩევა'].map((text, i) => ({ cat: CATS[i]!, text }));
  const hand = [{ cat: 'prof' as const, text: 'ქირურგი · 19 წლის გამოცდილება' }, { cat: 'bio' as const, text: 'მამაკაცი, 21 წლის' }, ...base.slice(2)];
  assert.equal(handConsistent(hand), false);
  hand[1] = { cat: 'bio', text: 'მამაკაცი, 52 წლის' };
  assert.equal(fixYears(hand), false);
  assert.equal(handConsistent(hand.map(c => c.cat === 'prof' ? { ...c, text: 'ქირურგი · 20 წლის გამოცდილება' } : c)), true);
  const young = [{ cat: 'prof' as const, text: 'ფერმერი · 30 წლის გამოცდილება' }, { cat: 'bio' as const, text: 'ქალი, 22 წლის' }, ...base.slice(2)];
  assert.equal(fixYears(young), true);
  assert.equal(young[0]!.text, 'ფერმერი · 4 წლის გამოცდილება');
});

test('cards: the incompatibility table (blind driver, wheelchair marathon, TB cook, pregnant fighter)', () => {
  const rest = dealCards(lcg(5)).filter(c => c.cat === 'phobia' || c.cat === 'bag');
  const mk = (prof: string, bio: string, health: string, hobby: string, fact = 'სრულიად ჩვეულებრივი ადამიანია, არაფრით გამოირჩევა') => [
    { cat: 'prof' as const, text: prof }, { cat: 'bio' as const, text: bio }, { cat: 'health' as const, text: health }, { cat: 'hobby' as const, text: hobby },
    rest[0]!, rest[1]!, { cat: 'fact' as const, text: fact }].filter(c => c.cat !== 'phobia' || !/სიმაღლის|სისხლის|ცეცხლის|ბრბოს|ხალხის|ინექცი|ზღვის|წყლის|სარკეების|ძაღლების|ცხოველების/.test(c.text));
  const ok = mk('მეთევზე · 5 წლის გამოცდილება', 'მამაკაცი, 40 წლის', 'სრულიად ჯანმრთელი', 'ხატვა');
  assert.equal(handConsistent(ok), true);
  assert.equal(handConsistent(mk('მძღოლი · 5 წლის გამოცდილება', 'მამაკაცი, 40 წლის', 'ერთ თვალზე ბრმაა', 'ხატვა')), false);
  assert.equal(handConsistent(mk('ბუღალტერი · 5 წლის გამოცდილება', 'მამაკაცი, 40 წლის', 'ერთი ფეხი პროთეზია', 'ალპინიზმი')), false);
  assert.equal(handConsistent(mk('მზარეული · 5 წლის გამოცდილება', 'ქალი, 40 წლის', 'ტუბერკულოზი, გადამდებია', 'ხატვა')), false);
  assert.equal(handConsistent(mk('ბუღალტერი · 5 წლის გამოცდილება', 'ქალი, 36 წლის, ორსულადაა', 'სრულიად ჯანმრთელი', 'ჯიუ-ჯიცუ')), false);
  assert.equal(handConsistent(mk('ბუღალტერი · 5 წლის გამოცდილება', 'მამაკაცი, 24 წლის', 'სრულიად ჯანმრთელი', 'ხატვა', 'ორი წელი მეზღვაურად მუშაობდა')), true);
  assert.equal(handConsistent(mk('ბუღალტერი · 1 წლის გამოცდილება', 'მამაკაცი, 19 წლის', 'სრულიად ჯანმრთელი', 'ხატვა', 'ორი წელი მეზღვაურად მუშაობდა')), false);
});

test('cards: a replacement keeps the hand consistent (swap a card, fresh start)', () => {
  const rnd = lcg(21);
  for (let i = 0; i < 1500; i++) {
    const hand = dealCards(rnd);
    const idx = Math.floor(rnd() * CATS.length);
    redrawCards(hand, [idx], rnd);
    assert.ok(handConsistent(hand), hand.map(c => c.text).join(' | '));
    redrawCards(hand, [0, 1, 2, 3, 4, 5, 6], rnd);
    assert.ok(handConsistent(hand));
  }
});
