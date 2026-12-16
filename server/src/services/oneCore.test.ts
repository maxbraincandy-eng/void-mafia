/**
 * აზაზელი — the rules: settings, where the demons move, the exorcist, the vote and who wins. No table, no sockets.
 *
 *   npx tsx --test src/services/oneCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  cleanSettings, DEFAULT_SETTINGS, settingsIssue, roleCounts, pickHosts, cleanProtect, autoProtect, moveDemons, resolveRound, judge,
  MIN_PLAYERS, MAX_PLAYERS, TWO_AZAZEL_MIN, type Demon,
} from './oneCore.js';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const demon = (host: string, alive = true): Demon => ({ host, alive, trail: [host] });

test('settings: 1 or 2 Azazels, the exorcist on/off, day 2/3/5/8 min, night 6/8/10 s (8 by default), the rest is refused', () => {
  assert.deepEqual([DEFAULT_SETTINGS.azazels, DEFAULT_SETTINGS.exorcist, DEFAULT_SETTINGS.night], [1, true, 8]);
  let s = cleanSettings({ azazels: 2, exorcist: false, day: 480, night: 10, ai: true, narrate: true }, DEFAULT_SETTINGS);
  assert.deepEqual(s, { azazels: 2, exorcist: false, day: 480, night: 10, ai: true, narrate: true });
  s = cleanSettings({ azazels: 3, day: 77, night: 1, exorcist: 'yes' }, DEFAULT_SETTINGS);
  assert.deepEqual(s, DEFAULT_SETTINGS, 'anything off the list leaves the setting as it was');
  for (const d of [120, 180, 300, 480]) assert.equal(cleanSettings({ day: d }, DEFAULT_SETTINGS).day, d);
  for (const n of [6, 8, 10]) assert.equal(cleanSettings({ night: n }, DEFAULT_SETTINGS).night, n);
  assert.equal(cleanSettings(null, DEFAULT_SETTINGS).day, DEFAULT_SETTINGS.day);
});

test('two Azazels need at least 7 players; one is always fine; the role counts follow the settings', () => {
  assert.equal(MIN_PLAYERS, 4); assert.equal(MAX_PLAYERS, 12); assert.equal(TWO_AZAZEL_MIN, 7);
  const two = { ...DEFAULT_SETTINGS, azazels: 2 as const };
  for (const n of [4, 5, 6]) assert.deepEqual(settingsIssue(two, n), { code: 'two', need: 7 });
  for (const n of [7, 9, 12]) assert.equal(settingsIssue(two, n), null);
  for (const n of [4, 12]) assert.equal(settingsIssue(DEFAULT_SETTINGS, n), null);
  assert.deepEqual(roleCounts(DEFAULT_SETTINGS, 4), { azazel: 1, exorcist: 1, citizen: 2 });
  assert.deepEqual(roleCounts({ ...two, exorcist: false }, 8), { azazel: 2, exorcist: 0, citizen: 6 });
});

test('the first hosts are distinct random players', () => {
  for (let s = 1; s < 50; s++) {
    const h = pickHosts(ids(8), 2, seeded(s));
    assert.equal(new Set(h).size, 2); assert.ok(h.every(x => ids(8).includes(x)));
  }
  assert.deepEqual(pickHosts(ids(3), 5, seeded(1)).length, 3, 'never more hosts than players');
});

test('a demon never moves into its current host, the protected player, a player another demon takes, or into another demon\'s host', () => {
  for (let s = 1; s < 400; s++) {
    const n = 7 + (s % 6), alive = ids(n);
    const hosts = pickHosts(alive, 2, seeded(s));
    const prot = alive.filter(a => !hosts.includes(a))[s % (n - 2)]!;
    const moves = moveDemons(alive, hosts.map(h => demon(h)), prot, seeded(s * 7));
    assert.equal(moves.length, 2);
    const to = moves.map(m => m.to);
    assert.equal(new Set(to).size, 2, 'two demons never share a body');
    for (const m of moves) {
      assert.ok(!m.stayed);
      assert.notEqual(m.to, m.from); assert.notEqual(m.to, prot);
      assert.ok(!hosts.includes(m.to), 'a demon enters a fresh body, never a body that holds a demon');
      assert.ok(alive.includes(m.to));
    }
  }
});

test('with nobody to move into, the demon stays (all others protected, hosts, or out)', () => {
  // 3 alive: demon in p0, p1 protected, p2 free -> moves; protect p2 too is impossible, so use 2 alive
  const m1 = moveDemons(['p0', 'p1'], [demon('p0')], 'p1', seeded(3));
  assert.deepEqual(m1, [{ demon: 0, from: 'p0', to: 'p0', stayed: true }]);
  // two demons, three alive: p0 and p1 are hosts, only p2 is free; one demon takes it, the other stays
  const m2 = moveDemons(['p0', 'p1', 'p2'], [demon('p0'), demon('p1')], null, seeded(5));
  assert.equal(m2.filter(m => m.stayed).length, 1); assert.equal(m2.filter(m => !m.stayed).length, 1);
  assert.equal(m2.find(m => !m.stayed)!.to, 'p2');
  // a destroyed demon does not move
  const m3 = moveDemons(['p0', 'p1', 'p2', 'p3'], [demon('p0', false), demon('p1')], null, seeded(1));
  assert.deepEqual(m3.map(m => m.demon), [1]);
});

test('the exorcist may be possessed: a demon can move into him (every body but the barred ones is possible)', () => {
  const alive = ids(5), hits = new Set<string>();
  for (let s = 1; s < 300; s++) for (const m of moveDemons(alive, [demon('p0')], 'p2', seeded(s))) hits.add(m.to);
  assert.deepEqual([...hits].sort(), ['p1', 'p3', 'p4'], 'p0 is the host and p2 is protected; every other body is reachable, whoever it is');
});

test('the exorcist protects one OTHER alive player; a timeout picks a random other one, never himself', () => {
  const alive = ids(5);
  assert.equal(cleanProtect('p0', alive, 'p3'), 'p3');
  for (const bad of ['p0', 'ghost', 5, null, undefined, {}]) assert.equal(cleanProtect('p0', alive, bad), null);
  assert.equal(cleanProtect('p0', ['p0', 'p1'], 'p2'), null, 'not an alive player');
  const seen = new Set<string>();
  for (let s = 1; s < 200; s++) { const t = autoProtect('p0', alive, seeded(s))!; assert.notEqual(t, 'p0'); seen.add(t); }
  assert.equal(seen.size, 4);
  assert.equal(autoProtect('p0', ['p0'], seeded(1)), null);
});

test('the vote: the most votes with at least 2 is expelled; one vote each is nobody', () => {
  assert.deepEqual(resolveRound({ a: 'x', b: 'x', c: 'y' }), { counts: { x: 2, y: 1 }, max: 2, top: ['x'], expelled: 'x', tied: [] });
  const none = resolveRound({ a: 'x', b: 'y', c: 'z' });
  assert.equal(none.expelled, null); assert.deepEqual(none.tied, []);
  assert.equal(resolveRound({ a: 'x' }).expelled, null, 'one vote is not enough');
  assert.equal(resolveRound({}).expelled, null);
  const all = resolveRound({ a: 'x', b: 'x', c: 'x', d: 'y' });
  assert.equal(all.expelled, 'x');
});

test('a tie at the top (each with at least 2) is a runoff among exactly those; a tie of single votes is nobody', () => {
  const t = resolveRound({ a: 'x', b: 'x', c: 'y', d: 'y', e: 'z' });
  assert.equal(t.expelled, null); assert.deepEqual(t.tied.sort(), ['x', 'y']);
  const t3 = resolveRound({ a: 'x', b: 'x', c: 'y', d: 'y', e: 'z', f: 'z' });
  assert.deepEqual(t3.tied.sort(), ['x', 'y', 'z']);
  assert.deepEqual(resolveRound({ a: 'x', b: 'y' }).tied, [], 'one vote each: not a runoff');
});

test('who wins: citizens when no demon is left (checked first); the demons when hosts >= non-hosts', () => {
  assert.equal(judge(5, 0), 'citizens'); assert.equal(judge(2, 0), 'citizens'); assert.equal(judge(1, 0), 'citizens');
  // one Azazel
  assert.equal(judge(4, 1), null); assert.equal(judge(3, 1), null); assert.equal(judge(2, 1), 'azazel'); assert.equal(judge(1, 1), 'azazel');
  // two Azazels
  assert.equal(judge(7, 2), null); assert.equal(judge(6, 2), null); assert.equal(judge(5, 2), null);
  assert.equal(judge(4, 2), 'azazel', '2 hosts vs 2 citizens'); assert.equal(judge(3, 2), 'azazel', '2 hosts vs 1 citizen'); assert.equal(judge(2, 2), 'azazel');
  // one of two destroyed: the remaining demon is judged as a lone one
  assert.equal(judge(5, 1), null); assert.equal(judge(2, 1), 'azazel');
});
