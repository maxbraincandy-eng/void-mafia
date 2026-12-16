/**
 * ჭორიანი სოფელი — the pure rules: the rumor pool (every template valid), the four options, who hears a rumor, the vote, the win.
 *
 *   npx tsx --test src/services/gspCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  POOL_SIZE, OPTIONS, templateText, renderRumor, templateIssues, drawOptions, validTargets, listenerCount, pickListeners, pickGossipers,
  resolveRound, judge, cleanSettings, settingsIssue, roleCounts, DEFAULT_SETTINGS, DAY_OPTIONS, NIGHT_OPTIONS,
} from './gspCore.js';
import { TEMPLATES, FORBIDDEN_STEMS } from './gspStrings.js';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };

test('the pool: at least 60 distinct templates, each with {name} exactly once at the start and none of the forbidden words', () => {
  assert.ok(POOL_SIZE >= 60, `only ${POOL_SIZE}`);
  assert.equal(new Set(TEMPLATES).size, TEMPLATES.length, 'distinct');
  TEMPLATES.forEach((t, i) => {
    assert.equal((t.match(/\{name\}/g) ?? []).length, 1, `#${i} has {name} once`);
    assert.deepEqual(templateIssues(t), [], `#${i}: ${t}`);
    assert.ok(/[Ⴀ-ჿ]/.test(t), 'Georgian');
  });
  assert.ok(FORBIDDEN_STEMS.length >= 20);
});

test('the validator itself catches a missing / doubled hole, a late hole and a sensitive word', () => {
  assert.ok(templateIssues('გიო მაცივარს ესაუბრება და პასუხს ელოდება.').includes('name-count'));
  assert.ok(templateIssues('{name} და {name} მაცივარს ესაუბრებიან და პასუხს ელოდებიან.').includes('name-count'));
  assert.ok(templateIssues('ამბობენ, რომ {name} ღამით მაცივარს ესაუბრება და პასუხს ელოდება.').includes('name-position'));
  assert.ok(templateIssues('{name} ყოველ დღე თავის ოჯახს ესაუბრება და პასუხს ელოდება.').some(x => x.startsWith('forbidden:')));
  assert.ok(templateIssues('{name} ღამით ფულს ითვლის და მაცივარს ეუბნება, რა მოხდა.').some(x => x.startsWith('forbidden:')));
});

test('a template takes any name without declension (Georgian, Latin, with symbols), and an id out of range is nothing', () => {
  for (const name of ['გიო', 'ნინო', 'Luka', 'მარი-ანა', '🤖 ზაზა', "A$&B", 'ზ']) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const r = renderRumor(i, name);
      assert.ok(r.startsWith(`${name} `), r);
      assert.ok(!r.includes('{name}'));
    }
  }
  assert.equal(renderRumor(0, 'გიო'), 'გიო ღამით მაცივარს ესაუბრება და პასუხს ელოდება.');
  assert.equal(templateText(-1), null); assert.equal(templateText(POOL_SIZE), null); assert.equal(templateText(1.5), null);
});

test('four DISTINCT options each time, avoiding the used ones; a nearly used-up pool still gives four', () => {
  const rnd = seeded(3);
  for (let k = 0; k < 200; k++) {
    const used = new Set<number>(Array.from({ length: k % 40 }, (_, i) => i));
    const o = drawOptions(used, rnd);
    assert.equal(o.length, OPTIONS); assert.equal(new Set(o).size, OPTIONS);
    o.forEach(id => assert.ok(id >= 0 && id < POOL_SIZE));
    if (POOL_SIZE - used.size >= OPTIONS) o.forEach(id => assert.ok(!used.has(id)));
  }
  const nearly = new Set<number>(Array.from({ length: POOL_SIZE - 2 }, (_, i) => i));
  const o = drawOptions(nearly, rnd);
  assert.equal(o.length, 4); assert.equal(new Set(o).size, 4);
  // every template can come up
  const seen = new Set<number>();
  for (let k = 0; k < 400; k++) drawOptions(new Set(), rnd).forEach(id => seen.add(id));
  assert.equal(seen.size, POOL_SIZE);
});

test('targets: alive, not himself, nobody who switched the rumors off', () => {
  assert.deepEqual(validTargets('a', ['a', 'b', 'c', 'd'], new Set(['c'])), ['b', 'd']);
  assert.deepEqual(validTargets('a', ['a', 'b'], new Set(['b'])), []);
});

test('listeners: k = max(1, floor(aliveNonGossipers / 3)), distinct, never a Gossiper, fewer only when there is nobody else', () => {
  const k = (n: number) => listenerCount(n);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11].map(k), [1, 1, 1, 1, 1, 2, 2, 3, 3, 3]);
  assert.equal(k(0), 1);
  const rnd = seeded(5);
  for (let n = 3; n <= 11; n++) {
    const villagers = Array.from({ length: n }, (_, i) => `v${i}`);
    for (let t = 0; t < 30; t++) {
      const l = pickListeners(villagers, k(n), rnd);
      assert.equal(l.length, k(n)); assert.equal(new Set(l).size, l.length);
      l.forEach(x => assert.ok(villagers.includes(x) && !x.startsWith('g')));
    }
  }
  assert.deepEqual(pickListeners([], 2, rnd), []);
  assert.equal(pickListeners(['v0'], 3, rnd).length, 1);
  // every villager can be reached
  const reached = new Set<string>();
  for (let t = 0; t < 200; t++) pickListeners(['a', 'b', 'c', 'd', 'e'], 1, rnd).forEach(x => reached.add(x));
  assert.equal(reached.size, 5);
});

test('gossipers are drawn as distinct seats', () => {
  const seats = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const g = pickGossipers(seats, 2, seeded(2));
  assert.equal(g.length, 2); assert.equal(new Set(g).size, 2);
});

test('the vote: a plurality with at least two votes expels; a tie at the top is a tie; one vote is nothing', () => {
  assert.equal(resolveRound({ a: 'x', b: 'x', c: 'y' }).expelled, 'x');
  assert.deepEqual(resolveRound({ a: 'x', b: 'x', c: 'y', d: 'y' }).tied.sort(), ['x', 'y']);
  assert.equal(resolveRound({ a: 'x', b: 'y', c: 'z' }).expelled, null);
  assert.deepEqual(resolveRound({ a: 'x', b: 'y', c: 'z' }).tied, []);
  assert.equal(resolveRound({}).expelled, null);
  assert.equal(resolveRound({ a: 'x', b: 'x', c: 'x', d: 'y', e: 'y' }).expelled, 'x');
});

test('the win: villagers with no gossiper left (first); gossipers when they are as many as the rest', () => {
  assert.equal(judge(5, 0), 'villagers');
  assert.equal(judge(5, 1), null);
  assert.equal(judge(3, 1), null);      // 1 gossiper vs 2 villagers
  assert.equal(judge(2, 1), 'gossipers'); // 1 vs 1
  assert.equal(judge(4, 2), 'gossipers'); // 2 vs 2
  assert.equal(judge(5, 2), null);        // 2 vs 3
  assert.equal(judge(3, 2), 'gossipers');
  assert.equal(judge(0, 0), 'villagers');
});

test('settings: 1 or 2 gossipers (two from 7), night 8/10/12, day 2/3/5/8 minutes; anything else is ignored', () => {
  assert.deepEqual([DAY_OPTIONS, NIGHT_OPTIONS], [[120, 180, 300, 480], [8, 10, 12]]);
  assert.equal(DEFAULT_SETTINGS.day, 180);
  const s = cleanSettings({ gossipers: 2, day: 300, night: 12, ai: true }, DEFAULT_SETTINGS);
  assert.deepEqual(s, { gossipers: 2, day: 300, night: 12, ai: true });
  assert.deepEqual(cleanSettings({ gossipers: 3, day: 77, night: 5, ai: 'x' }, DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  assert.deepEqual(settingsIssue({ ...DEFAULT_SETTINGS, gossipers: 2 }, 6), { code: 'two', need: 7 });
  assert.equal(settingsIssue({ ...DEFAULT_SETTINGS, gossipers: 2 }, 7), null);
  assert.deepEqual(roleCounts(DEFAULT_SETTINGS, 5), { gossiper: 1, villager: 4 });
});
