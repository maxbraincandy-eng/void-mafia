/**
 * მაფიის ღამე — the rules: dealing, the night's resolution, the day's order, the tally and the win.
 *   npx tsx --test src/services/mfnCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  DEFAULT_SETTINGS, cleanSettings, mafiaCount, roleCounts, dealIssue, dealRoles, firstSpeaker, speakingOrder, tally, peopleDecide, resolveNight, validTargets,
  judge, ROLES, ROLE_ORDER, PICKABLE, type RoleId, type NightIn,
} from './mfnCore.js';
import { setPrivateRoomsAllowed } from './tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
const S = (roles: RoleId[] = [], maxMafia = 0) => ({ roles, maxMafia });

test('mafia count: one per 4 players, at least one, lowered by "max mafias"', () => {
  assert.deepEqual([4, 5, 7, 8, 11, 12, 16].map(n => mafiaCount(n, 0)), [1, 1, 1, 2, 2, 3, 4]);
  assert.equal(mafiaCount(12, 2), 2);
  assert.equal(mafiaCount(8, 5), 2, 'a cap above the automatic count changes nothing');
  assert.equal(mafiaCount(4, 1), 1);
});

test('dealing: the mafia count, the selected roles once each, citizens fill the rest', () => {
  const c = roleCounts(S(['police', 'doctor']), 8);
  assert.deepEqual([c.mafia, c.police, c.doctor, c.citizen], [2, 1, 1, 4]);
  const d = dealRoles(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], S(['don', 'police', 'doctor', 'spy']), seeded(3));
  const n = (r: RoleId) => Object.values(d).filter(x => x === r).length;
  assert.deepEqual([n('don'), n('mafia'), n('spy'), n('police'), n('doctor'), n('citizen')], [1, 1, 1, 1, 1, 5], 'the Don takes one of the two mafia places; the Spy is extra');
  assert.equal(Object.keys(d).length, 10);
});

test('validation: 4 players minimum, each role its own minimum, the total fits, the mafia team stays under half', () => {
  assert.deepEqual(dealIssue(S(), 3), { code: 'few', need: 4 });
  assert.equal(dealIssue(S(), 4), null);
  assert.deepEqual(dealIssue(S(['police']), 4), { code: 'min', role: 'police', need: 5 });
  assert.equal(dealIssue(S(['police']), 5), null);
  assert.deepEqual(dealIssue(S(['don']), 9), { code: 'min', role: 'don', need: 10 });
  assert.equal(dealIssue(S(['don']), 10), null);
  assert.deepEqual(dealIssue(S(['serial']), 5), { code: 'min', role: 'serial', need: 6 });
  assert.deepEqual(dealIssue(S(['cult']), 11), { code: 'min', role: 'cult', need: 12 });
  assert.deepEqual(dealIssue(S(['lady']), 5), { code: 'min', role: 'lady', need: 6 });
  assert.deepEqual(dealIssue(S(['spy']), 4), { code: 'min', role: 'spy', need: 5 });
  assert.equal(dealIssue(S(['bulletproof', 'doctor']), 4), null);
  assert.deepEqual(dealIssue(S(['doctor', 'bulletproof', 'police', 'spy', 'lady', 'serial']), 6), { code: 'many' }, 'one mafia + six specials is seven people');
  assert.equal(dealIssue(S(['doctor', 'bulletproof', 'police', 'spy', 'lady']), 6), null, 'one mafia + five specials is exactly six');
  assert.deepEqual(dealIssue(S(['spy'], 0), 5), null);
  assert.equal(dealIssue(S(['spy', 'doctor', 'police', 'bulletproof']), 5), null, 'exactly five: no plain citizen');
  assert.ok(PICKABLE.every(r => ROLES[r].pick));
  assert.throws(() => dealRoles(['a', 'b', 'c'], S(), seeded(1)));
});

test('settings are cleaned: unknown values ignored, limits kept', () => {
  const s = cleanSettings({ maxPlayers: 99, name: '  Hi   there ', discussion: 60, turnSecs: 7, tie: 'x', roles: ['police', 'citizen', 'mafia', 'zzz'], isPrivate: true, consensus: 'no' }, DEFAULT_SETTINGS);
  assert.equal(s.maxPlayers, 16);
  assert.equal(s.name, 'Hi there');
  assert.equal(s.discussion, 60);
  assert.equal(s.turnSecs, DEFAULT_SETTINGS.turnSecs, 'a turn length that is not offered is ignored');
  assert.equal(s.tie, 'people');
  assert.deepEqual(s.roles, ['police'], 'only the selectable roles, once');
  assert.equal(s.isPrivate, true);
  assert.equal(s.consensus, true);
  assert.equal(cleanSettings({ maxPlayers: 1 }, DEFAULT_SETTINGS).maxPlayers, 4);
});

// ── The night ───────────────────────────────────────────────────────────────────

function nightOf(roles: Record<string, RoleId>, picks: NightIn['picks'], extra: Partial<NightIn> = {}) {
  return resolveNight({ alive: Object.keys(roles), roles, picks, vestUsed: new Set(), lastHeal: {}, consensus: true, rng: seeded(5), ...extra });
}
const R6: Record<string, RoleId> = { m1: 'mafia', d1: 'doctor', c1: 'citizen', c2: 'citizen', p1: 'police', b1: 'bulletproof' };

test('night: a lone mafia kills; the doctor saves; healing the same person twice in a row does nothing', () => {
  assert.deepEqual(nightOf(R6, { m1: { kill: 'c1' } }).deaths, [{ id: 'c1', cause: 'mafia' }]);
  const saved = nightOf(R6, { m1: { kill: 'c1' }, d1: { heal: 'c1' } });
  assert.deepEqual(saved.deaths, []); assert.deepEqual(saved.saved, ['c1']);
  const twice = nightOf(R6, { m1: { kill: 'c1' }, d1: { heal: 'c1' } }, { lastHeal: { d1: 'c1' } });
  assert.deepEqual(twice.deaths, [{ id: 'c1', cause: 'mafia' }], 'the same person two nights running is not healed');
  const self = nightOf(R6, { m1: { kill: 'd1' }, d1: { heal: 'd1' } });
  assert.deepEqual(self.deaths, [], 'the doctor may heal himself');
  assert.equal(validTargets('heal', 'd1', 'doctor', Object.keys(R6), R6, 'c1').includes('c1'), false);
  assert.equal(validTargets('heal', 'd1', 'doctor', Object.keys(R6), R6, 'c1').includes('d1'), true, 'himself is a valid target');
});

test('night: with agreement ON the mafia must pick the same victim, or the shot misses; OFF: the Don decides, else the most chosen', () => {
  const r: Record<string, RoleId> = { m1: 'mafia', m2: 'mafia', c1: 'citizen', c2: 'citizen', c3: 'citizen', c4: 'citizen', c5: 'citizen', c6: 'citizen' };
  const agree = nightOf(r, { m1: { kill: 'c1' }, m2: { kill: 'c1' } });
  assert.deepEqual(agree.deaths.map(d => d.id), ['c1']);
  const split = nightOf(r, { m1: { kill: 'c1' }, m2: { kill: 'c2' } });
  assert.deepEqual(split.deaths, []); assert.equal(split.mafiaMiss, true);
  const one = nightOf(r, { m1: { kill: 'c1' } });
  assert.deepEqual(one.deaths, [], 'one of them chose nothing = no agreement'); assert.equal(one.mafiaMiss, true);
  const none = nightOf(r, {});
  assert.equal(none.mafiaMiss, false, 'nobody tried: not a miss, just no shot');
  const free = nightOf(r, { m1: { kill: 'c1' } }, { consensus: false });
  assert.deepEqual(free.deaths.map(d => d.id), ['c1']);
  const don: Record<string, RoleId> = { dn: 'don', m2: 'mafia', c1: 'citizen', c2: 'citizen', c3: 'citizen', c4: 'citizen', c5: 'citizen', c6: 'citizen', c7: 'citizen', c8: 'citizen' };
  assert.deepEqual(nightOf(don, { dn: { kill: 'c2' }, m2: { kill: 'c1' } }, { consensus: false }).deaths.map(d => d.id), ['c2'], 'the Don\'s choice wins when agreement is off');
  assert.deepEqual(nightOf(don, { dn: { kill: 'c2' }, m2: { kill: 'c2' } }).deaths.map(d => d.id), ['c2']);
});

test('night: the bulletproof survives ONE attack (the vest is destroyed) and dies the next time; a heal comes first and keeps the vest', () => {
  const first = nightOf(R6, { m1: { kill: 'b1' } });
  assert.deepEqual(first.deaths, []); assert.deepEqual(first.vestSpent, ['b1']);
  const second = nightOf(R6, { m1: { kill: 'b1' } }, { vestUsed: new Set(['b1']) });
  assert.deepEqual(second.deaths, [{ id: 'b1', cause: 'mafia' }]);
  const healed = nightOf(R6, { m1: { kill: 'b1' }, d1: { heal: 'b1' } });
  assert.deepEqual(healed.vestSpent, [], 'the doctor saved him first, the vest is untouched');
});

test('night: the serial killer kills; the doctor stops him too; mafia + serial on one person = one death, vest takes the first', () => {
  const r: Record<string, RoleId> = { m1: 'mafia', s1: 'serial', d1: 'doctor', c1: 'citizen', c2: 'citizen', c3: 'citizen', b1: 'bulletproof' };
  assert.deepEqual(nightOf(r, { s1: { kill: 'c1' } }).deaths, [{ id: 'c1', cause: 'serial' }]);
  assert.deepEqual(nightOf(r, { s1: { kill: 'c1' }, d1: { heal: 'c1' } }).deaths, []);
  const both = nightOf(r, { m1: { kill: 'c2' }, s1: { kill: 'c3' } });
  assert.deepEqual(both.deaths.map(d => d.id).sort(), ['c2', 'c3'], 'two attacks on two people: two deaths');
  const same = nightOf(r, { m1: { kill: 'c2' }, s1: { kill: 'c2' } });
  assert.equal(same.deaths.length, 1);
  const vest = nightOf(r, { m1: { kill: 'b1' }, s1: { kill: 'b1' } });
  assert.deepEqual(vest.deaths, [{ id: 'b1', cause: 'serial' }], 'the vest stops the mafia, the serial killer\'s shot is the second attack');
});

test('police: mafia and don show as mafia; the spy, citizens and the cultist do not; the serial killer and the cult leader only once the mafia is dead', () => {
  const r: Record<string, RoleId> = { p1: 'police', m1: 'mafia', dn: 'don', sp: 'spy', s1: 'serial', cl: 'cult', cx: 'cultist', c1: 'citizen' };
  const res = (t: string, alive = Object.keys(r)) => nightOf(Object.fromEntries(alive.map(a => [a, r[a]!])), { p1: { check: t } }).checks.p1!.result;
  assert.equal(res('m1'), 'mafia'); assert.equal(res('dn'), 'mafia');
  assert.equal(res('sp'), 'clean', 'the spy cannot be detected');
  assert.equal(res('c1'), 'clean'); assert.equal(res('cx'), 'clean');
  assert.equal(res('s1'), 'clean', 'with the mafia alive the serial killer shows clean');
  assert.equal(res('cl'), 'clean');
  const noMafia = Object.keys(r).filter(a => a !== 'm1' && a !== 'dn');
  assert.equal(res('s1', noMafia), 'mafia'); assert.equal(res('cl', noMafia), 'mafia', 'once all the mafia is dead they show up');
  assert.equal(nightOf(r, { p1: { check: 'p1' } }).checks.p1, undefined, 'no self check');
});

test('the don checks for the police, privately', () => {
  const r: Record<string, RoleId> = { dn: 'don', p1: 'police', c1: 'citizen', c2: 'citizen' };
  assert.equal(nightOf(r, { dn: { check: 'p1' } }).checks.dn!.result, 'police');
  assert.equal(nightOf(r, { dn: { check: 'c1' } }).checks.dn!.result, 'notpolice');
  assert.equal(validTargets('check', 'dn', 'don', Object.keys(r), r, null).includes('dn'), false);
});

test('lady: her pick is silenced for the day; cult: the pick is converted unless the leader or the target died, or the target cannot be converted', () => {
  const r: Record<string, RoleId> = { l1: 'lady', cl: 'cult', m1: 'mafia', c1: 'citizen', c2: 'citizen', c3: 'citizen', c4: 'citizen', sp: 'spy', p1: 'police' };
  assert.deepEqual(nightOf(r, { l1: { silence: 'c1' } }).silenced, ['c1']);
  assert.deepEqual(nightOf(r, { cl: { convert: 'c1' } }).convert, ['c1']);
  assert.deepEqual(nightOf(r, { cl: { convert: 'c1' }, m1: { kill: 'c1' } }).convert, [], 'the target died');
  assert.deepEqual(nightOf(r, { cl: { convert: 'c1' }, m1: { kill: 'cl' } }).convert, [], 'the leader died');
  assert.deepEqual(nightOf(r, { cl: { convert: 'm1' } }).convert, [], 'the mafia cannot be converted');
  assert.deepEqual(nightOf(r, { cl: { convert: 'sp' } }).convert, []);
  assert.deepEqual(nightOf(r, { cl: { convert: 'p1' } }).convert, ['p1']);
});

// ── The day ─────────────────────────────────────────────────────────────────────

test('speaking order: ascending from the first speaker, wrapping; rotation moves the first to the next alive each day', () => {
  assert.deepEqual(speakingOrder([0, 1, 3, 4, 6], 3), [3, 4, 6, 0, 1]);
  assert.equal(firstSpeaker([0, 1, 3], null, true), 0);
  assert.equal(firstSpeaker([0, 1, 3], 0, true), 1);
  assert.equal(firstSpeaker([0, 1, 3], 1, true), 3);
  assert.equal(firstSpeaker([0, 1, 3], 3, true), 0, 'wraps');
  assert.equal(firstSpeaker([0, 2, 5], 0, true), 2);
  assert.equal(firstSpeaker([2, 5], 1, true), 2, 'the first speaker died: the next alive after him');
  assert.equal(firstSpeaker([0, 1, 3], 1, false), 0, 'without rotation it is always the lowest');
  assert.equal(firstSpeaker([], 1, true), null);
});

test('tally: most votes; ties are all on top; abstaining and nobody voting count for nobody', () => {
  assert.deepEqual(tally({ a: 'x', b: 'x', c: 'y' }, ['x', 'y']).top, ['x']);
  assert.deepEqual(tally({ a: 'x', b: 'y' }, ['x', 'y']).top, ['x', 'y']);
  assert.deepEqual(tally({ a: '', b: '' }, ['x', 'y']).top, []);
  assert.deepEqual(tally({}, ['x']).top, []);
  assert.equal(tally({ a: 'zzz' }, ['x']).counts.x, 0, 'a vote for somebody who is not a candidate is nothing');
  assert.equal(peopleDecide({ a: 'yes', b: 'no', c: 'yes' }), true);
  assert.equal(peopleDecide({ a: 'yes', b: 'no' }), false, 'a tie of the people is "no"');
});

// ── Winning ─────────────────────────────────────────────────────────────────────

const J = (...roles: RoleId[]) => judge(roles.map((role, i) => ({ id: `p${i}`, role })));
test('win: citizens when the whole mafia team is gone and no serial killer / cult leader lives', () => {
  assert.equal(J('citizen', 'citizen', 'doctor'), 'citizens');
  assert.equal(J('citizen', 'citizen', 'spy', 'citizen'), null, 'the spy is still the mafia team');
  assert.equal(J('citizen', 'serial', 'citizen'), null, 'a serial killer keeps the game on');
  assert.equal(J('citizen', 'citizen', 'cult', 'citizen'), null);
});
test('win: mafia when the mafia team is at least as many as all the others (the spy counts)', () => {
  assert.equal(J('mafia', 'citizen'), 'mafia');
  assert.equal(J('mafia', 'citizen', 'citizen'), null);
  assert.equal(J('mafia', 'don', 'citizen', 'citizen'), 'mafia');
  assert.equal(J('spy', 'citizen'), 'mafia', 'the spy alone against one is parity');
  assert.equal(J('mafia', 'serial'), 'mafia', 'mafia and a serial killer alone: the mafia is at parity');
  assert.equal(J('mafia', 'cult'), 'mafia', 'the cult leader is an "other" for the mafia count');
});
test('win: serial killer when alone or with one other who is not mafia; cult when everybody alive is cult; nobody alive is a draw', () => {
  assert.equal(J('serial'), 'serial');
  assert.equal(J('serial', 'citizen'), 'serial');
  assert.equal(J('serial', 'citizen', 'citizen'), null);
  assert.equal(J('cult', 'cultist', 'cultist'), 'cult');
  assert.equal(J('cult'), 'cult');
  assert.equal(J('cult', 'citizen'), null);
  assert.equal(J('cult', 'serial'), 'serial', 'two left, one the serial killer: his');
  assert.equal(judge([]), 'draw');
});

test('bot level setting: easy / normal / strong, default normal, anything else ignored', () => {
  assert.equal(DEFAULT_SETTINGS.botLevel, 'normal');
  assert.equal(cleanSettings({ botLevel: 'strong' }, DEFAULT_SETTINGS).botLevel, 'strong');
  assert.equal(cleanSettings({ botLevel: 'easy' }, { ...DEFAULT_SETTINGS, botLevel: 'strong' }).botLevel, 'easy');
  assert.equal(cleanSettings({ botLevel: 'god' }, { ...DEFAULT_SETTINGS, botLevel: 'strong' }).botLevel, 'strong');
  assert.equal(cleanSettings({ botLevel: 3 }, DEFAULT_SETTINGS).botLevel, 'normal');
});

test('night: an absent mafia who chose nothing does not hold the agreement up; one who chose differently still does; the Don decides without agreement', () => {
  const roles: Record<string, RoleId> = { a: 'mafia', b: 'mafia', c: 'citizen', d: 'citizen', e: 'citizen' };
  const base = { alive: ['a', 'b', 'c', 'd', 'e'], roles, vestUsed: new Set<string>(), lastHeal: {}, consensus: true } as NightIn;
  assert.equal(resolveNight({ ...base, picks: { a: { kill: 'c' }, b: {} } }).mafiaMiss, true, 'a present mafia who chose nothing: a miss');
  assert.equal(resolveNight({ ...base, picks: { a: { kill: 'c' }, b: {} }, absent: ['b'] }).mafiaTarget, 'c');
  assert.equal(resolveNight({ ...base, picks: { a: { kill: 'c' }, b: { kill: 'd' } }, absent: ['b'] }).mafiaMiss, true, 'he chose before dropping: it counts');
  assert.equal(resolveNight({ ...base, picks: { a: {}, b: {} }, absent: ['a', 'b'] }).mafiaTarget, null, 'nobody there: no shot');
  const don = { ...base, roles: { ...roles, a: 'don' as RoleId }, consensus: false };
  assert.equal(resolveNight({ ...don, picks: { a: { kill: 'c' }, b: { kill: 'd' } } }).mafiaTarget, 'c');
  assert.equal(resolveNight({ ...don, picks: { a: {}, b: { kill: 'd' } }, absent: ['a'], rng: () => 0 }).mafiaTarget, 'd', 'the absent Don has no say');
});

test('the role registry: every listed role has a team, a minimum and a place in the order; a new role is added in this table (see ROLES)', () => {
  for (const r of ROLE_ORDER) { assert.ok(ROLES[r], r); assert.equal(ROLES[r].id, r); assert.ok(ROLES[r].min >= 4); }
  assert.deepEqual(PICKABLE, ROLE_ORDER.filter(r => ROLES[r].pick));
  assert.ok(!ROLE_ORDER.includes('cultist'), 'a converted player is not a role to deal');
});
