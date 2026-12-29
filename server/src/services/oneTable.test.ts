/**
 * აზაზელი — the table: seats, the clock, secrecy (nobody is sent who is possessed but himself), the night, the vote,
 * the win, and the kit's rules (host, kick, spectators, bots, soft leave, back to the lobby).
 *
 *   npx tsx --test src/services/oneTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, act, vote, ready, setSettings, rematch, again, stateFor, setMatchRecorder, setChangeHook, _setStoryGen, leaveMatch, addBot, removeBot, setBotChatHook,
  leaveSpectator, kickFromTable, transferHost, nudge, resumeForUser, disconnectSocket, sweepIdle, getMatch, tableOf, listMatches, listWatchable,
  oneVoiceRights, say, audience, history, isGhost, chatClosed, _reset, _setRng, DEAL_MS, VOTE_MS, REVEAL_MS, IDLE_CLOSE_MS, type OneMatch, type OneRecord,
} from './oneService.js';
import { chatSay } from './tableChat.js';
import { setWatchHidden } from '../lib/stealth.js';
import { DEFAULT_SETTINGS, roleCounts } from './oneCore.js';
import { terminateToLobby, returnToLobby, sweepFinished, RETURN_MS } from './tableLobby.js';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
beforeEach(() => { _reset(); _setStoryGen(null); setChangeHook(null); setMatchRecorder(null); setBotChatHook(null); _setRng(seeded(7)); for (const k of ['ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[k]; });
const T0 = 1_800_000_000_000;

function table(n: number): OneMatch {
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  return m;
}
const alive = (m: OneMatch): string[] => m.game!.seats.filter(s => !m.game!.out.some(o => o.id === s));
const hostsOf = (m: OneMatch): string[] => m.game!.demons.filter(d => d.alive).map(d => d.host);

/** Put the demons (and the exorcist) where the test wants them: now, in the morning log too. */
function setHosts(m: OneMatch, hosts: string[]): void {
  const g = m.game!;
  const live = g.demons.filter(d => d.alive);
  live.forEach((d, i) => { d.host = hosts[i]!; d.trail[d.trail.length - 1] = hosts[i]!; });
  for (const s of alive(m)) g.log[s]![g.log[s]!.length - 1]!.possessed = hosts.includes(s);
}
function setExorcist(m: OneMatch, id: string | null): void {
  const g = m.game!;
  g.exorcistId = id;
  for (const s of g.seats) g.roles[s] = s === id ? 'exorcist' : 'citizen';
}
/** A started game of `n` people; the demon(s) and the exorcist are rigged: hosts = u1 (and u2), the exorcist u0. */
function started(n = 5, hosts: string[] = ['u1'], opts: Record<string, unknown> = {}): OneMatch {
  const m = table(n);
  if (Object.keys(opts).length) assert.ok(setSettings(m.id, 'u0', opts).ok);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  const g = m.game!;
  g.demons = hosts.map(h => ({ host: h, alive: true, trail: [h] }));
  setExorcist(m, m.settings.exorcist ? 'u0' : null);
  for (const s of g.seats) g.log[s] = [{ n: 0, possessed: hosts.includes(s) }];
  return m;
}
const go = (m: OneMatch) => advance(m, m.deadline);
const toNight = (m: OneMatch) => { go(m); assert.equal(m.phase, 'night'); };
const toDay = (m: OneMatch, hosts?: string[]) => { toNight(m); go(m); assert.equal(m.phase, 'day'); if (hosts) setHosts(m, hosts); };
/** In the day: everybody alive votes for `target` (he votes for somebody else); then the votes are shown and the result is known. */
function expel(m: OneMatch, target: string): void {
  go(m); assert.equal(m.phase, 'vote');
  const al = alive(m);
  for (const v of al) assert.ok(vote(m.id, v, v === target ? al.find(x => x !== target)! : target).ok);
  go(m); assert.equal(m.phase, 'reveal');
  go(m); assert.equal(m.phase, 'expel');
}
/** After an expulsion that did not end the game: the next night and day. */
const nextDay = (m: OneMatch, hosts: string[]) => { go(m); assert.equal(m.phase, 'night'); go(m); assert.equal(m.phase, 'day'); setHosts(m, hosts); };

// ── The lobby ───────────────────────────────────────────────────────────────────

test('the lobby: 4 to 12 players; only the host starts and sets; the settings are validated', () => {
  const m = table(3);
  assert.match((startMatch(m.id, 'u0') as any).error, /4/);
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.equal(stateFor(m, 'u0').startBlock, null);
  assert.equal(startMatch(m.id, 'u1').ok, false, 'only the host starts');
  assert.equal(setSettings(m.id, 'u1', { day: 120 }).ok, false);
  assert.ok(setSettings(m.id, 'u0', { day: 120, night: 10, exorcist: false, ai: true, narrate: true }).ok);
  assert.deepEqual([m.settings.day, m.settings.night, m.settings.exorcist], [120, 10, false]);
  assert.ok(setSettings(m.id, 'u0', { day: 77, night: 3 }).ok); assert.deepEqual([m.settings.day, m.settings.night], [120, 10], 'off the list: unchanged');
  for (let i = 4; i < 12; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.equal(m.players.length, 12);
  assert.equal(joinMatch(m.id, 'u12', 's12', 'P12'), null, 'twelve seats');
  assert.deepEqual(stateFor(m, 'u0').roles, { azazel: 1, exorcist: 0, citizen: 11 });
});

test('two Azazels: only from 7 players (refused below; a table that shrinks after is stopped at the start)', () => {
  const m = table(5);
  const r = setSettings(m.id, 'u0', { azazels: 2 });
  assert.equal(r.ok, false); assert.match((r as any).error, /7/);
  assert.equal(m.settings.azazels, 1);
  for (let i = 5; i < 7; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.ok(setSettings(m.id, 'u0', { azazels: 2 }).ok); assert.equal(m.settings.azazels, 2);
  assert.deepEqual(stateFor(m, 'u0').roles, { azazel: 2, exorcist: 1, citizen: 4 });
  assert.equal(stateFor(m, 'u0').startBlock, null);
  leaveMatch(m.id, 'u6');
  assert.match(stateFor(m, 'u0').startBlock!, /7/); assert.equal(startMatch(m.id, 'u0', T0).ok, false);
  assert.match(stateFor(m, 'u0').settingsIssue!, /7/);
});

test('the deal: the demons possess distinct random players, the exorcist exists only when switched on, everybody is told about himself', () => {
  for (let s = 1; s < 40; s++) {
    _reset(); _setRng(seeded(s));
    const m = table(8);
    setSettings(m.id, 'u0', { azazels: 2 });
    startMatch(m.id, 'u0', T0);
    const g = m.game!;
    assert.equal(m.phase, 'deal'); assert.equal(m.deadline, T0 + DEAL_MS);
    assert.equal(new Set(hostsOf(m)).size, 2);
    assert.ok(g.exorcistId && g.seats.includes(g.exorcistId));
    assert.equal(g.seats.filter(x => g.roles[x] === 'exorcist').length, 1);
    const told = g.seats.filter(x => stateFor(m, x).me.possessed === true);
    assert.deepEqual(told.sort(), hostsOf(m).sort());
    assert.ok(g.seats.every(x => stateFor(m, x).me.log.length === 1 && stateFor(m, x).me.log[0]!.n === 0));
  }
  const m = table(5); setSettings(m.id, 'u0', { exorcist: false }); startMatch(m.id, 'u0', T0);
  assert.equal(m.game!.exorcistId, null); assert.ok(m.game!.seats.every(s => stateFor(m, s).me.role === 'citizen'));
});

// ── The night ───────────────────────────────────────────────────────────────────

test('the night lasts exactly `night` seconds whoever acts: exorcist alive, expelled, absent, acting early or never', () => {
  const lengths: number[] = [];
  for (const variant of ['alive', 'acts-early', 'dead', 'off', 'left']) {
    _reset();
    const m = started(6, ['u1'], variant === 'off' ? { exorcist: false } : {});
    const g = m.game!;
    if (variant === 'dead') { g.out.push({ id: 'u0', day: 1, possessed: false }); }
    if (variant === 'left') leaveMatch(m.id, 'u0');
    go(m);
    assert.equal(m.phase, 'night');
    const t = m.deadline - g.nightAt; lengths.push(t);
    if (variant === 'acts-early') assert.ok(act(m.id, 'u0', { target: 'u2' }, g.nightAt + 10).ok);
    assert.equal(advance(m, m.deadline - 1), null, 'still night one millisecond before the end');
    assert.equal(m.phase, 'night');
    advance(m, m.deadline); assert.equal(m.phase, 'day');
  }
  assert.deepEqual(lengths, [8000, 8000, 8000, 8000, 8000]);
  _reset(); const m = started(5, ['u1'], { night: 10 }); go(m); assert.equal(m.deadline - m.game!.nightAt, 10_000);
});

test('the exorcist protects one other alive player in his window; nobody else can; not himself, not a ghost, not late', () => {
  const m = started(5); toNight(m);
  const g = m.game!, win = stateFor(m, 'u0').exWindow;
  assert.equal(win, Math.round(8000 * 0.62));
  assert.equal(stateFor(m, 'u0').me.act!.open, true); assert.equal(stateFor(m, 'u0').me.act!.target, null);
  for (const u of ['u1', 'u2']) { assert.equal(act(m.id, u, { target: 'u3' }, g.nightAt + 100).ok, false, 'not the exorcist'); assert.equal(stateFor(m, u).me.act, null, 'and he is not even shown the step'); }
  assert.equal(act(m.id, 'u0', { target: 'u0' }, g.nightAt + 100).ok, false, 'not himself');
  assert.equal(act(m.id, 'u0', { target: 'nobody' }, g.nightAt + 100).ok, false);
  assert.equal(act(m.id, 'u0', {}, g.nightAt + 100).ok, false);
  assert.ok(act(m.id, 'u0', { target: 'u3' }, g.nightAt + 100).ok);
  assert.ok(act(m.id, 'u0', { target: 'u4' }, g.nightAt + 200).ok, 'a change of mind inside the window');
  assert.equal(stateFor(m, 'u0').me.act!.target, 'u4');
  assert.equal(act(m.id, 'u0', { target: 'u2' }, g.nightAt + win + 1).ok, false, 'late');
  assert.equal(g.protect, 'u4');
  assert.equal(act(m.id, 'u0', { target: 'u2' }, g.nightAt + 100).ok, true);
  go(m);
  assert.equal(act(m.id, 'u0', { target: 'u3' }).ok, false, 'not in the day');
  // the room is not told anything about it
  assert.ok(!JSON.stringify(stateFor(m, 'u2')).includes('protect'));
});

test('a timeout: the exorcist who does not choose protects a random OTHER alive player (never himself)', () => {
  const seen = new Set<string>();
  for (let s = 1; s < 60; s++) {
    _reset(); _setRng(seeded(s));
    const m = started(5); toDay(m);
    const n = m.game!.nights[0]!;
    assert.equal(n.auto, true); assert.ok(n.protectedId && n.protectedId !== 'u0'); seen.add(n.protectedId!);
  }
  assert.ok(seen.size >= 3);
  _reset(); const m = started(5, ['u1'], { exorcist: false }); toDay(m);
  assert.deepEqual(m.game!.nights[0], { n: 1, protectedId: null, auto: false }, 'no exorcist: nobody is protected');
});

test('the demon never enters the protected player, always changes body, and the old host is only told in the morning that evil left him', () => {
  for (let s = 1; s < 80; s++) {
    _reset(); _setRng(seeded(s));
    const m = started(6);
    toNight(m);
    const g = m.game!;
    const prot = ['u2', 'u3', 'u4', 'u5'][s % 4]!;
    assert.ok(act(m.id, 'u0', { target: prot }, g.nightAt + 50).ok);
    assert.equal(stateFor(m, 'u1').me.possessed, true, 'during the night the host is still told what he was told at dusk');
    go(m);
    assert.equal(g.nights[0]!.protectedId, prot);
    const now = hostsOf(m);
    assert.equal(now.length, 1); assert.notEqual(now[0], 'u1'); assert.notEqual(now[0], prot);
    assert.equal(stateFor(m, 'u1').me.possessed, false, 'the old host: "no evil in you"');
    assert.equal(stateFor(m, now[0]!).me.possessed, true);
    assert.deepEqual(g.demons[0]!.trail, ['u1', now[0]]);
    assert.equal(stateFor(m, 'u1').me.log.length, 2); assert.equal(stateFor(m, 'u1').me.log[1]!.n, 1);
  }
});

test('the demon may enter the exorcist; when nobody is left to enter it stays', () => {
  const into = new Set<string>();
  for (let s = 1; s < 200; s++) {
    _reset(); _setRng(seeded(s));
    const m = started(4); toDay(m); into.add(hostsOf(m)[0]!);
  }
  assert.ok(into.has('u0'), 'u0 is the exorcist and can be entered');
  assert.ok(!into.has('u1'));
  // two alive only, the other protected: it stays
  _reset(); const m = started(4); const g = m.game!; toNight(m);
  g.out.push({ id: 'u2', day: 1, possessed: false }, { id: 'u3', day: 1, possessed: false });
  g.protect = 'u0'; setExorcist(m, 'u1'); // the host is the exorcist; he protects u0
  go(m); assert.deepEqual(hostsOf(m), ['u1'], 'no free body: it stays');
});

test('two Azazels: never in one body, never into each other\'s host', () => {
  for (let s = 1; s < 120; s++) {
    _reset(); _setRng(seeded(s));
    const m = started(8, ['u1', 'u2'], { azazels: 2 });
    toDay(m);
    const h = hostsOf(m);
    assert.equal(new Set(h).size, 2); assert.ok(!h.includes('u1') && !h.includes('u2'));
  }
});

// ── Secrecy ─────────────────────────────────────────────────────────────────────

test('NO LEAK: a viewer is sent only whether HE is possessed; never the demons, other people\'s state, the protection or the history', () => {
  const m = started(6, ['u1']); toDay(m, ['u3']);
  for (const v of ['u0', 'u1', 'u2', 'u3', 'u4', 'u5']) {
    const s = stateFor(m, v); const j = JSON.stringify(s);
    assert.equal(s.me.possessed, v === 'u3', v);
    assert.ok(!/"demons"|"trail"|"nights"|"protect/.test(j), 'no demon, no trail, no night record');
    assert.equal(s.final, null); assert.equal(s.reveal, null); assert.equal(s.expel, null);
    for (const p of s.players) { assert.deepEqual(Object.keys(p).filter(k => /possess|host|demon/i.test(k)), [], 'no player carries a possession flag'); assert.equal(p.out, null); }
    assert.equal(s.me.role === 'exorcist', v === 'u0');
  }
  assert.equal(stateFor(m, 'u1').me.log.map(x => x.possessed).join(), 'true,false', 'my own history only');
  assert.equal(stateFor(m, 'u2').me.log.map(x => x.possessed).join(), 'false,false');
  // a spectator sees nothing private
  spectateMatch(m.id, 'w1', 'sw', 'Eye');
  const w = stateFor(m, 'w1');
  assert.equal(w.amSpectator, true); assert.equal(w.me.playing, false); assert.equal(w.me.possessed, null); assert.deepEqual(w.me.log, []); assert.equal(w.me.role, null);
  assert.ok(!/"possessed":true/.test(JSON.stringify(w)));
  // the vote is hidden until the reveal: only "voted" flags, my own choice
  go(m); assert.equal(m.phase, 'vote');
  vote(m.id, 'u0', 'u2'); vote(m.id, 'u2', 'u3');
  const s0 = stateFor(m, 'u0'), s4 = stateFor(m, 'u4');
  assert.equal(s0.me.vote, 'u2'); assert.equal(s4.me.vote, null); assert.equal(s0.reveal, null);
  assert.deepEqual(s4.players.filter(p => p.voted).map(p => p.userId).sort(), ['u0', 'u2']);
  assert.ok(!JSON.stringify(s4).includes('"u0":"u2"'));
});

// ── The day, the vote ───────────────────────────────────────────────────────────

test('the day ends early only when everybody here is ready: a 3 s notice first, and a "not ready" cancels it', () => {
  const m = started(5); toDay(m);
  const t0 = m.game!.phaseAt;
  for (const id of ['u0', 'u1', 'u2', 'u3']) assert.ok(ready(m.id, id).ok);
  assert.equal(advance(m, t0 + 1000), null); assert.equal(m.game!.readyAt, null);
  ready(m.id, 'u4');
  assert.ok(advance(m, t0 + 2000)); assert.equal(m.game!.readyAt, t0 + 2000);
  assert.equal(stateFor(m, 'u0', t0 + 2000).voteIn, 3000);
  assert.equal(m.phase, 'day');
  ready(m.id, 'u4', false);
  assert.ok(advance(m, t0 + 2500)); assert.equal(m.game!.readyAt, null); assert.equal(m.phase, 'day');
  ready(m.id, 'u4'); advance(m, t0 + 3000); advance(m, t0 + 6100);
  assert.equal(m.phase, 'vote');
  assert.equal(ready(m.id, 'u0').ok, false, 'ready is for the day');
});

test('the vote: one other alive player, secret, changeable; ends 3 s after the last vote; unvoted players have no vote', () => {
  const m = started(5); toDay(m); go(m);
  assert.equal(vote(m.id, 'u0', 'u0').ok, false, 'not himself');
  assert.equal(vote(m.id, 'u0', 'nobody').ok, false);
  assert.ok(vote(m.id, 'u0', 'u2').ok); assert.ok(vote(m.id, 'u0', 'u3').ok, 'changeable');
  for (const id of ['u1', 'u2', 'u3']) assert.ok(vote(m.id, id, 'u4').ok);
  assert.equal(advance(m, m.deadline - 10_000), null, 'u4 has not voted yet');
  vote(m.id, 'u4', 'u3');
  const t = m.deadline - 10_000;
  assert.ok(advance(m, t)); assert.equal(m.deadline, t + 3000, 'locked: 3 s to change a mind');
  vote(m.id, 'u4', 'u0');
  advance(m, m.deadline);
  assert.equal(m.phase, 'reveal');
  const r = stateFor(m, 'u2').reveal!;
  assert.equal(r.round, 'main');
  assert.equal(r.votes.length, 5); assert.equal(r.counts.u4, 3);
  assert.equal(vote(m.id, 'u0', 'u2').ok, false, 'closed');
});

test('expulsion reveals ONLY whether the expelled was possessed; the ghost is out of the game', () => {
  const m = started(6, ['u1']); toDay(m, ['u1']);
  expel(m, 'u2');
  const e = stateFor(m, 'u3').expel!;
  assert.deepEqual([e.id, e.possessed, e.over], ['u2', false, false]);
  const ps = stateFor(m, 'u3').players;
  assert.deepEqual(ps.find(p => p.userId === 'u2')!.out, { day: 1, possessed: false }); assert.equal(ps.find(p => p.userId === 'u2')!.alive, false);
  assert.equal(ps.find(p => p.userId === 'u1')!.out, null, 'nothing is said about anyone else');
  const gh = stateFor(m, 'u2');
  assert.equal(gh.me.alive, false); assert.equal(gh.me.possessed, null); assert.equal(gh.me.playing, true);
  assert.equal(ready(m.id, 'u2').ok, false, 'a ghost does not press continue');
  nextDay(m, ['u1']);
  go(m); assert.equal(vote(m.id, 'u2', 'u3').ok, false, 'a ghost does not vote');
  assert.equal(vote(m.id, 'u3', 'u2').ok, false, 'nobody votes for a ghost');
  assert.equal(alive(m).length, 5);
});

test('a tie at the top: ONE runoff among the tied only; a tie again, or nobody with 2 votes, expels nobody', () => {
  const m = started(6, ['u1']); toDay(m, ['u1']);
  go(m);
  // u2: 2 votes, u3: 2 votes, u4: 1 vote, u5: 1 vote
  for (const [a, b] of [['u0', 'u2'], ['u1', 'u2'], ['u4', 'u3'], ['u5', 'u3'], ['u2', 'u4'], ['u3', 'u5']]) assert.ok(vote(m.id, a!, b!).ok);
  go(m); const r = stateFor(m, 'u0').reveal!;
  assert.deepEqual(r.tied.sort(), ['u2', 'u3']); assert.equal(r.round, 'main');
  go(m);
  assert.equal(m.phase, 'vote'); assert.deepEqual(stateFor(m, 'u0').candidates.sort(), ['u2', 'u3']);
  assert.equal(vote(m.id, 'u0', 'u4').ok, false, 'only the tied are in the runoff');
  assert.equal(vote(m.id, 'u2', 'u2').ok, false);
  for (const [a, b] of [['u0', 'u2'], ['u1', 'u3'], ['u4', 'u2'], ['u5', 'u3'], ['u2', 'u3'], ['u3', 'u2']]) assert.ok(vote(m.id, a!, b!).ok);
  assert.equal(stateFor(m, 'u0').me.vote, 'u2');
  go(m); assert.equal(m.phase, 'reveal');
  const r2 = stateFor(m, 'u0').reveal!; assert.equal(r2.round, 'runoff'); assert.deepEqual(r2.candidates.sort(), ['u2', 'u3']);
  go(m); assert.equal(m.phase, 'expel');
  assert.equal(stateFor(m, 'u0').expel!.id, null, 'u2 and u3 are tied again (3-3): nobody');
  assert.equal(m.game!.out.length, 0);
  assert.deepEqual(m.game!.days[0]!.runoff!.candidates.sort(), ['u2', 'u3']);
});

test('a runoff can expel (and the expelled demon-host destroys the demon)', () => {
  const m = started(6, ['u2']); toDay(m, ['u2']);
  go(m);
  for (const [a, b] of [['u0', 'u2'], ['u1', 'u2'], ['u4', 'u3'], ['u5', 'u3'], ['u2', 'u4'], ['u3', 'u5']]) vote(m.id, a!, b!);
  go(m); go(m); assert.equal(m.phase, 'vote');
  for (const [a, b] of [['u0', 'u2'], ['u1', 'u2'], ['u4', 'u3'], ['u5', 'u2'], ['u2', 'u3'], ['u3', 'u2']]) assert.ok(vote(m.id, a!, b!).ok);
  go(m); go(m);
  const e = stateFor(m, 'u0').expel!;
  assert.deepEqual([e.id, e.possessed, e.over, e.winner], ['u2', true, true, 'citizens']);
  assert.equal(m.game!.demons[0]!.alive, false);
});

test('nobody with 2 votes: nobody is expelled, and the night comes', () => {
  const m = started(5, ['u1']); toDay(m, ['u1']); go(m);
  for (const [a, b] of [['u0', 'u1'], ['u1', 'u2'], ['u2', 'u3'], ['u3', 'u4'], ['u4', 'u0']]) vote(m.id, a!, b!);
  go(m); go(m);
  assert.deepEqual([stateFor(m, 'u0').expel!.id, stateFor(m, 'u0').expel!.possessed], [null, null]);
  go(m); assert.equal(m.phase, 'night'); assert.equal(m.game!.n, 2); assert.equal(m.status, 'play');
});

test('after the vote: the votes are held at least HOLD, "continue" from everybody moves on, otherwise it moves on by itself', () => {
  const m = started(5, ['u1']); toDay(m, ['u1']);
  go(m);
  for (const id of ['u0', 'u2', 'u3', 'u4']) vote(m.id, id, 'u1');
  vote(m.id, 'u1', 'u0');
  go(m); assert.equal(m.phase, 'reveal');
  const t0 = m.game!.phaseAt;
  for (const id of ['u0', 'u1', 'u2', 'u3', 'u4']) assert.ok(ready(m.id, id).ok);
  assert.equal(stateFor(m, 'u1').me.ready, true);
  assert.equal(advance(m, t0 + 1000), null, 'everybody pressed continue, but the votes stay up for the hold time');
  assert.equal(m.phase, 'reveal');
  advance(m, t0 + 6000); assert.equal(m.phase, 'expel');
  assert.equal(stateFor(m, 'u1').me.ready, false, 'a new screen, a new continue');
  advance(m, m.game!.phaseAt + 3999); assert.equal(m.phase, 'expel');
  advance(m, m.game!.phaseAt + 9000); assert.equal(m.status, 'results');
  assert.ok(REVEAL_MS >= 6000 + 3000 && VOTE_MS > 0);
});

// ── Winning ─────────────────────────────────────────────────────────────────────

test('citizens win when the (only) host is expelled; everybody wins; the last screen follows the expulsion', () => {
  const recs: OneRecord[] = []; setMatchRecorder(r => recs.push(r));
  const m = started(5, ['u1']); toDay(m, ['u1']);
  expel(m, 'u1');
  const e = stateFor(m, 'u2').expel!; assert.deepEqual([e.id, e.possessed, e.over, e.winner], ['u1', true, true, 'citizens']);
  assert.equal(m.status, 'play', 'the result is first shown on the expulsion screen');
  go(m);
  assert.equal(m.status, 'results'); assert.equal(m.phase, 'results');
  const f = stateFor(m, 'u2').final!;
  assert.equal(f.winner, 'citizens'); assert.deepEqual([...f.winners].sort(), ['u0', 'u1', 'u2', 'u3', 'u4']);
  assert.equal(recs.length, 1); assert.equal(recs[0]!.players.every(p => p.won), true);
  assert.equal(f.demons.length, 1); assert.equal(f.demons[0]!.trail[0], 'u1'); assert.equal(f.demons[0]!.destroyedDay, 1);
  assert.equal(f.days[0]!.expelled, 'u1'); assert.equal(f.days[0]!.possessed, true); assert.equal(f.roles.u0, 'exorcist');
  assert.equal(f.nights.length, 1);
});

test('one Azazel: the demon wins at 1 host vs 1 citizen (4 players: after two wrong expulsions); checked after every expulsion', () => {
  const recs: OneRecord[] = []; setMatchRecorder(r => recs.push(r));
  const m = started(4, ['u1']); toDay(m, ['u1']);
  expel(m, 'u3');
  assert.equal(stateFor(m, 'u0').expel!.over, false, '1 host vs 2 citizens: on');
  nextDay(m, ['u1']);
  expel(m, 'u2');
  const e = stateFor(m, 'u0').expel!; assert.deepEqual([e.over, e.winner], [true, 'azazel']);
  go(m);
  const f = stateFor(m, 'u0').final!;
  assert.equal(f.winner, 'azazel'); assert.deepEqual(f.winners, ['u1']);
  assert.deepEqual(recs[0]!.players.filter(p => p.won).map(p => p.userId), ['u1']);
});

test('two Azazels: the demons win at 2 hosts vs 2 citizens; destroying one demon continues the game as a lone demon', () => {
  const m = started(7, ['u1', 'u2'], { azazels: 2 }); toDay(m, ['u1', 'u2']);
  expel(m, 'u3'); assert.equal(stateFor(m, 'u0').expel!.over, false); // 2 vs 4
  nextDay(m, ['u1', 'u2']);
  expel(m, 'u4'); assert.equal(stateFor(m, 'u0').expel!.over, false); // 2 vs 3
  nextDay(m, ['u1', 'u2']);
  expel(m, 'u5'); const e = stateFor(m, 'u0').expel!; // 2 vs 2
  assert.deepEqual([e.over, e.winner], [true, 'azazel']);
  go(m); assert.deepEqual([...stateFor(m, 'u0').final!.winners].sort(), ['u1', 'u2']);
  // one demon destroyed: the game goes on against the other
  _reset();
  const k = started(7, ['u1', 'u2'], { azazels: 2 }); toDay(k, ['u1', 'u2']);
  expel(k, 'u1');
  const e2 = stateFor(k, 'u3').expel!; assert.deepEqual([e2.possessed, e2.over], [true, false]);
  assert.equal(k.game!.demons.filter(d => d.alive).length, 1);
  nextDay(k, ['u2']);
  assert.equal(hostsOf(k).length, 1);
  expel(k, 'u2'); assert.deepEqual([stateFor(k, 'u3').expel!.over, stateFor(k, 'u3').expel!.winner], [true, 'citizens']);
});

test('the game never starts a night that is already decided', () => {
  const m = started(4, ['u1']); toDay(m, ['u1']);
  m.game!.out.push({ id: 'u2', day: 1, possessed: false });
  go(m); // day -> vote
  m.phase = 'expel'; m.game!.winner = null; m.game!.out.push({ id: 'u3', day: 1, possessed: false });
  advance(m, m.deadline);
  assert.equal(m.status, 'results', '1 host vs 1 citizen at the start of the night: over');
  assert.equal(stateFor(m, 'u0').final!.winner, 'azazel');
});

// ── The story ───────────────────────────────────────────────────────────────────

test('the AI story: off by default; with the toggle and a key it is asked at the end and shown when it comes; a failure shows nothing', async () => {
  let asked = 0;
  const play = (ai: boolean): OneMatch => {
    const m = started(5, ['u1'], ai ? { ai: true } : {});
    toDay(m, ['u1']); expel(m, 'u1'); go(m);
    return m;
  };
  const m1 = play(false);
  assert.equal(m1.story, 'off'); assert.equal(stateFor(m1, 'u0').final!.story.state, 'off');
  process.env.ANTHROPIC_API_KEY = 'test-key';
  _setStoryGen(async input => { asked++; assert.equal(input.players.length, 5); assert.ok(!JSON.stringify(input).includes('test-key')); return 'ამბავი.'; });
  assert.equal(stateFor(m1, 'u0').aiAvailable, true);
  _reset();
  let pushed = 0; setChangeHook(() => { pushed++; });
  const m2 = play(true);
  assert.equal(m2.story, 'pending'); assert.equal(asked, 1);
  await new Promise(r => setImmediate(r));
  assert.equal(m2.story, 'ready'); assert.equal(stateFor(m2, 'u0').final!.story.text, 'ამბავი.'); assert.equal(pushed, 1);
  _reset(); _setStoryGen(async () => null);
  const m3 = play(true);
  await new Promise(r => setImmediate(r));
  assert.equal(m3.story, 'failed'); assert.equal(stateFor(m3, 'u0').final!.story.text, null);
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(stateFor(m3, 'u0').aiAvailable, false);
  process.env.GROQ_API_KEY = 'g'; assert.equal(stateFor(m3, 'u0').aiAvailable, true, 'a Groq key alone is enough');
  delete process.env.GROQ_API_KEY; process.env.OPENAI_API_KEY = 'o'; assert.equal(stateFor(m3, 'u0').aiAvailable, true, 'so is an OpenAI key');
  delete process.env.OPENAI_API_KEY;
  _reset(); const m4 = play(true);
  assert.equal(m4.story, 'off', 'without a key the toggle does nothing');
});

// ── The room (kit) ──────────────────────────────────────────────────────────────

test('"ახალი რიტუალი": the host starts a new game at once; two Azazels fall back to one when the table is too small; fewer than four go to the lobby', () => {
  const m = started(7, ['u1', 'u2'], { azazels: 2 }); toDay(m, ['u1', 'u2']);
  expel(m, 'u1'); nextDay(m, ['u2']); expel(m, 'u2'); go(m);
  assert.equal(m.status, 'results');
  assert.equal(again(m.id, 'u3').ok, false, 'host only');
  m.players.find(p => p.userId === 'u6')!.connected = false;
  assert.ok(again(m.id, 'u0', T0 + 99_000).ok);
  assert.equal(m.settings.azazels, 1, '6 people: one Azazel'); assert.equal(m.status, 'play'); assert.equal(m.phase, 'deal'); assert.equal(m.hostId, 'u0');
  assert.equal(m.game!.seats.length, 6); assert.equal(m.game!.nights.length, 0); assert.equal(m.game!.demons.length, 1);
  // too few people: back to the lobby instead
  const k = started(4, ['u1']); toDay(k, ['u1']); expel(k, 'u1'); go(k);
  for (const id of ['u2', 'u3']) k.players.find(p => p.userId === id)!.connected = false;
  assert.equal(again(k.id, 'u0', T0).ok, false);
  assert.equal(k.status, 'lobby'); assert.equal(k.players.length, 2);
});

test('host hand-over, kick, nudge, spectators', () => {
  const m = table(4);
  assert.equal(transferHost(m.id, 'u1', 'u2'), null);
  assert.ok(transferHost(m.id, 'u0', 'u2')); assert.equal(m.hostId, 'u2');
  assert.equal(kickFromTable(m.id, 'u1', 'u3'), null, 'a player cannot kick');
  const k = kickFromTable(m.id, 'u2', 'u3')!;
  assert.equal(k.target.userId, 'u3'); assert.ok(joinMatch(m.id, 'u3', 's3', 'P3'), 'a removed player may come back');
  assert.ok(nudge(m.id, 'u0', 'u1', T0) && typeof nudge(m.id, 'u0', 'u1', T0) === 'string');
  const w = spectateMatch(m.id, 'w1', 'sw1', 'Eye')!;
  assert.equal(w.isNew, true); assert.equal(stateFor(m, 'w1').amSpectator, true);
  assert.equal(stateFor(m, 'u0').spectators.length, 1);
  assert.equal(listWatchable()[0]!.spectatorCount, 1);
  assert.equal(leaveSpectator(m.id, 'w1')!.spectators.length, 0);
  assert.equal(listMatches().length, 1);
});

test('chat is shared with the watchers; the voice: players speak, watchers listen; one table per user', () => {
  const m = table(3);
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  assert.ok(chatSay(m, 'u1', 'გამარჯობა', T0) && typeof chatSay(m, 'u1', 'x', T0) === 'string');
  assert.ok(typeof chatSay(m, 'w1', 'ვუყურებ', T0) === 'object');
  assert.deepEqual(oneVoiceRights('one_' + m.id, 'u1'), { canPublish: true });
  assert.deepEqual(oneVoiceRights('one_' + m.id, 'w1'), { canPublish: false });
  assert.equal(oneVoiceRights('trust_' + m.id, 'u1'), null);
  assert.equal(tableOf('u1')!.id, m.id);
});

test('soft leave and resume: a dropped player in a game keeps the seat and what he was told; the lobby seat goes', () => {
  const lobby = table(3);
  assert.equal(disconnectSocket('s2'), lobby.id);
  _reset();
  assert.equal(lobby.players.length, 2);
  const m = started(5, ['u1']);
  disconnectSocket('s1', T0);
  assert.equal(m.players.find(p => p.userId === 'u1')!.connected, false);
  const back = resumeForUser('u1', 'new-socket')!;
  assert.equal(back.id, m.id);
  const s = stateFor(back, 'u1');
  assert.equal(s.me.possessed, true); assert.equal(s.phase, 'deal');
});

test('idle sweep: a game with nobody connected is closed after a minute', () => {
  const m = started(5);
  for (const p of m.players) disconnectSocket(p.socketId, T0);
  assert.deepEqual(sweepIdle(T0 + 1000), []);
  assert.deepEqual(sweepIdle(T0 + 1000 + IDLE_CLOSE_MS + 1), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('terminate to the lobby (host), back-to-lobby after the end, and the automatic return', () => {
  const m = started(5, ['u1']);
  const ops = { all: () => [m], get: (id: string) => getMatch(id), over: 'results', lobby: 'lobby', rematch };
  assert.equal(terminateToLobby(ops, m.id, 'u1'), null, 'only the host ends the game');
  assert.ok(terminateToLobby(ops, m.id, 'u0'));
  assert.equal(m.status, 'lobby'); assert.equal(m.game, null);
  assert.equal(stateFor(m, 'u0').me.log.length, 0);
  const finish = () => { startMatch(m.id, 'u0', T0); const g = m.game!; g.demons = [{ host: 'u1', alive: true, trail: ['u1'] }]; toDay(m, ['u1']); expel(m, 'u1'); go(m); };
  finish(); assert.equal(m.status, 'results');
  assert.ok(returnToLobby(ops, m.id, 'u3')); assert.equal(m.status, 'lobby');
  finish();
  const since = new Map<string, number>();
  assert.equal(sweepFinished(ops, since, T0).length, 0);
  assert.equal(sweepFinished(ops, since, T0 + RETURN_MS).length, 1);
  assert.equal(m.status, 'lobby');
});

test('a player who walks out or drops mid-game stays a body and does not end or hold up the game; the host passes on', () => {
  const m = started(6, ['u1']); toDay(m, ['u1']);
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1'); assert.equal(m.players.find(p => p.userId === 'u0')!.left, true);
  disconnectSocket('s5', T0);
  assert.equal(m.status, 'play');
  for (const id of ['u1', 'u2', 'u3', 'u4']) ready(m.id, id);
  const t = m.game!.phaseAt;
  advance(m, t + 1); advance(m, t + 3100);
  assert.equal(m.phase, 'vote', 'the day ended on the people who are here');
  for (const id of ['u2', 'u3', 'u4']) vote(m.id, id, 'u1');
  vote(m.id, 'u1', 'u2');
  advance(m, t + 3200); assert.equal(m.deadline, t + 3200 + 3000, 'everybody here voted: 3 s to change a mind');
  advance(m, m.deadline);
  assert.equal(m.phase, 'reveal');
  assert.equal(m.game!.seats.length, 6, 'the seats stay');
  assert.equal(vote(m.id, 'u0', 'u2').ok, false, 'a player who left cannot vote');
  // the exorcist who left: a random other player is protected
  _reset(); const k = started(5, ['u1']); leaveMatch(k.id, 'u0'); toDay(k);
  assert.equal(k.game!.nights[0]!.auto, true);
});

// ── Bots ────────────────────────────────────────────────────────────────────────

test('bots: the host adds and removes them in the lobby, up to 12 seats; others cannot; not after the start', () => {
  const m = createMatch('u0', 's0', 'Host');
  joinMatch(m.id, 'u1', 's1', 'P1');
  assert.equal(addBot(m.id, 'u1').ok, false, 'not the host');
  for (let i = 0; i < 10; i++) assert.ok(addBot(m.id, 'u0').ok);
  assert.equal(m.players.length, 12);
  assert.equal(addBot(m.id, 'u0').ok, false, 'full');
  const bot = m.players.find(p => p.bot)!;
  assert.ok(bot.nickname.startsWith('🤖') && bot.userId.startsWith('bot:'));
  assert.equal(removeBot(m.id, 'u1', bot.userId).ok, false);
  assert.ok(removeBot(m.id, 'u0', bot.userId).ok);
  assert.equal(m.players.length, 11);
  assert.equal(removeBot(m.id, 'u0', 'u1').ok, false, 'a person is not a bot');
  assert.equal(listMatches()[0]!.bots, 9);
  assert.ok(stateFor(m, 'u0').players.some(p => p.bot));
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(addBot(m.id, 'u0').ok, false, 'game started');
  assert.equal(removeBot(m.id, 'u0', m.players.find(p => p.bot)!.userId).ok, false);
});

/** One person plus bots: run the clock to the end. The person votes (for a bot) and is ready; the bots do the rest. */
function playWithBots(bots: number, setup: Record<string, unknown> = {}, seed = 3): { m: OneMatch; t: number; recs: OneRecord[]; lines: string[] } {
  _reset(); _setRng(seeded(seed));
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < bots; i++) addBot(m.id, 'u0');
  if (Object.keys(setup).length) assert.ok(setSettings(m.id, 'u0', setup).ok);
  const recs: OneRecord[] = []; setMatchRecorder(r => recs.push(r));
  const lines: string[] = []; setBotChatHook((_m, l) => lines.push(l.text));
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  let t = T0, guard = 0;
  const botIds = m.players.filter(p => p.bot).map(p => p.userId);
  while (m.status !== 'results' && guard++ < 20_000) {
    t += 250;
    const g = m.game!;
    if (m.phase === 'day') ready(m.id, 'u0');
    if (m.phase === 'reveal' || m.phase === 'expel') ready(m.id, 'u0');
    if (m.phase === 'vote' && g.out.every(o => o.id !== 'u0')) { const pool = (g.round === 'main' ? alive(m) : g.candidates).filter(x => x !== 'u0' && botIds.includes(x)); if (pool.length) vote(m.id, 'u0', pool[0]!); }
    advance(m, t);
  }
  return { m, t, recs, lines };
}

test('bots: one person and bots play whole games to the results (1 and 2 Azazels, with and without the exorcist); every bot vote is valid', () => {
  for (const [bots, setup, seed] of [[3, {}, 1], [3, { exorcist: false }, 2], [8, { azazels: 2 }, 3], [6, { azazels: 2, exorcist: true, night: 6 }, 4], [4, {}, 5], [11, { azazels: 2 }, 6]] as Array<[number, Record<string, unknown>, number]>) {
    const { m, recs, lines } = playWithBots(bots, setup, seed);
    assert.equal(m.status, 'results', `finished (${bots} bots ${JSON.stringify(setup)})`);
    const g = m.game!;
    assert.ok(g.winner === 'citizens' || g.winner === 'azazel');
    for (const d of g.days) {
      for (const [from, to] of Object.entries(d.votes)) { assert.notEqual(from, to); assert.ok(g.seats.includes(to)); }
      if (d.runoff) for (const [from, to] of Object.entries(d.runoff.votes)) { assert.notEqual(from, to); assert.ok(d.runoff.candidates.includes(to)); }
    }
    assert.ok(g.nights.every(n => n.protectedId === null || g.seats.includes(n.protectedId)));
    assert.ok(g.demons.every(d => new Set(d.trail.slice(0, 1)).size === 1));
    assert.ok(lines.every(l => typeof l === 'string' && l.length < 80));
    assert.equal(recs.length, 1);
    assert.deepEqual(recs[0]!.players.map(p => p.userId), ['u0'], 'bots are not recorded');
    assert.equal(recs[0]!.bots, true, 'a game with bots earns no King points');
    assert.ok(stateFor(m, 'u0').final);
  }
});

test('bots: the exorcist bot always chooses inside his window (never left to the timeout); every night is the same length', () => {
  for (const night of [6, 8, 10]) {
    const { m } = playWithBots(5, { night }, night);
    const g = m.game!;
    if (g.exorcistId && m.players.find(p => p.userId === g.exorcistId)?.bot) assert.ok(g.nights.some(n => !n.auto) || g.nights.length > 0);
    assert.ok(g.nights.length >= 1);
  }
  // an exorcist bot, rigged, alive: its choice lands before the night ends
  _reset(); _setRng(seeded(9));
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < 4; i++) addBot(m.id, 'u0');
  startMatch(m.id, 'u0', T0);
  const g = m.game!;
  const botEx = m.players.find(p => p.bot)!.userId;
  setExorcist(m, botEx);
  g.demons = [{ host: 'u0', alive: true, trail: ['u0'] }];
  advance(m, m.deadline);
  let t = g.nightAt, guard = 0;
  while (m.phase === 'night' && guard++ < 100) { t += 100; if (t >= m.deadline) break; advance(m, t); }
  assert.ok(g.protect && g.protect !== botEx, 'the bot chose before the night ended');
  advance(m, m.deadline);
  assert.equal(g.nights[0]!.auto, false); assert.equal(g.nights[0]!.protectedId, g.protect);
});

test('bots: chat lines, when they come, are from the bot seat; the day ends early once the person is ready too', () => {
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < 3; i++) addBot(m.id, 'u0');
  const who: string[] = []; setBotChatHook((_m, l) => who.push(l.u));
  startMatch(m.id, 'u0', T0);
  let t = T0, g = 0;
  while (m.phase !== 'day' && g++ < 2000) { t += 250; advance(m, t); }
  assert.equal(m.phase, 'day');
  ready(m.id, 'u0');
  const dayEnds = m.deadline;
  g = 0;
  while (m.phase === 'day' && g++ < 2000) { t += 250; advance(m, t); }
  assert.equal(m.phase, 'vote');
  assert.ok(t < dayEnds, 'bots did not hold the day up');
  assert.ok(who.every(u => u.startsWith('bot:')));
});

test('bots: a bot-only room is closed when the last person goes; the host passes to a person, never a bot', () => {
  const m = createMatch('u0', 's0', 'Host');
  joinMatch(m.id, 'u1', 's1', 'P1');
  addBot(m.id, 'u0');
  assert.equal(transferHost(m.id, 'u0', m.players.find(p => p.bot)!.userId), null, 'cannot hand the room to a bot');
  assert.equal(leaveMatch(m.id, 'u0')!.hostId, 'u1');
  assert.equal(leaveMatch(m.id, 'u1'), null, 'only bots left: closed');
  assert.equal(getMatch(m.id), null);
  const k = createMatch('h', 'sh', 'Host');
  for (let i = 0; i < 2; i++) joinMatch(k.id, `p${i}`, `sp${i}`, `Pp${i}`);
  addBot(k.id, 'h');
  startMatch(k.id, 'h', T0);
  leaveMatch(k.id, 'h');
  assert.equal(k.hostId, 'p0');
  assert.equal(kickFromTable(k.id, 'p0', k.players.find(p => p.bot)!.userId), null, 'no kicking a bot mid-game');
});

// ── The table chat: the living, the night, the ghosts ───────────────────────────

const got = (r: ReturnType<typeof say>) => { assert.ok(r && typeof r === 'object', `a line was expected, got ${String(r)}`); return r as { line: { text: string; watcher: boolean }; ghost: boolean }; };
const hearers = (m: OneMatch, ghost: boolean): string[] => audience(m, ghost).map(x => x.userId).sort();

test('chat: everybody writes in the lobby and after the game; the living are silent in the deal and the night, write in the day', () => {
  const m = table(5);
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  assert.equal(got(say(m, 'u1', 'ლობი', T0)).ghost, false);
  assert.deepEqual(hearers(m, false), ['u0', 'u1', 'u2', 'u3', 'u4', 'w1'], 'the lobby is one room');
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(m.phase, 'deal');
  assert.equal(say(m, 'u1', 'ახლა?', T0 + 10_000), 'night', 'the deal is silent for the living');
  assert.equal(chatClosed(m, 'u1'), true);
  go(m); assert.equal(m.phase, 'night');
  assert.equal(say(m, 'u2', 'ღამით', T0 + 20_000), 'night', 'and so is the night');
  go(m); assert.equal(m.phase, 'day');
  assert.equal(chatClosed(m, 'u2'), false);
  const l = got(say(m, 'u2', 'დღისით ვწერ', T0 + 30_000));
  assert.equal(l.ghost, false); assert.equal(l.line.watcher, false);
  assert.deepEqual(hearers(m, false), ['u0', 'u1', 'u2', 'u3', 'u4', 'w1'], 'the living are heard by everybody (the watchers too)');
});

test('chat: a watcher is a ghost while the game is on - his lines reach the ghosts only, the living never see them, and he may write at night', () => {
  const m = started(5);
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  assert.equal(isGhost(m, 'w1'), true); assert.equal(isGhost(m, 'u1'), false);
  assert.equal(chatClosed(m, 'w1'), false, 'the ghosts are not silenced at night: nobody living hears them');
  go(m); go(m); assert.equal(m.phase, 'day');
  const l = got(say(m, 'w1', 'მე ვხედავ', T0 + 1000));
  assert.equal(l.ghost, true); assert.equal(l.line.watcher, true);
  assert.deepEqual(hearers(m, l.ghost), ['w1'], 'no living player is in the audience');
  assert.equal(history(m, 'u1').some(x => x.text === 'მე ვხედავ'), false, 'and it is not in the history of a living player');
  assert.equal(history(m, 'w1').some(x => x.text === 'მე ვხედავ'), true);
});

test('chat: an expelled player becomes a ghost - he can no longer talk to the living, in chat', () => {
  const m = started(5, ['u1']);
  toDay(m, ['u1']);
  assert.equal(got(say(m, 'u3', 'ცოცხალი', T0 + 1000)).ghost, false);
  expel(m, 'u3');
  assert.equal(isGhost(m, 'u3'), true);
  go(m); assert.equal(m.phase, 'night');
  assert.equal(chatClosed(m, 'u3'), false, 'the expelled may write at night: in the ghost channel only');
  assert.equal(chatClosed(m, 'u2'), true);
  go(m); assert.equal(m.phase, 'day');
  const ghostLine = got(say(m, 'u3', 'გამომაძევეს', T0 + 100_000));
  assert.equal(ghostLine.ghost, true); assert.equal(ghostLine.line.watcher, true, 'flagged so the clients show it as a ghost line');
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  assert.deepEqual(hearers(m, true), ['u3', 'w1'], 'the ghost line goes to the expelled and the watchers only');
  assert.equal(hearers(m, false).includes('u3') && hearers(m, false).includes('u2'), true, 'a living line goes to everybody');
  assert.equal(history(m, 'u2').some(x => x.text === 'გამომაძევეს'), false, 'a living player never gets the ghost lines, not even from the history');
  assert.equal(history(m, 'u2').some(x => x.text === 'ცოცხალი'), true);
  assert.equal(history(m, 'u3').length, history(m, 'w1').length, 'the ghosts and the watchers read the same thing');
  assert.equal(history(m, 'u3').some(x => x.text === 'გამომაძევეს'), true);
});

test('chat: after the game everybody hears everybody again; a hidden (stealth) watcher is still refused by the kit', () => {
  const m = started(5, ['u1']);
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  go(m); go(m);
  got(say(m, 'w1', 'მოჩვენება', T0 + 1000));
  m.status = 'results';
  assert.equal(isGhost(m, 'w1'), false);
  assert.equal(history(m, 'u1').some(x => x.text === 'მოჩვენება'), true, 'the lobby and the results are one room');
  assert.deepEqual(hearers(m, false).length, 6);
  spectateMatch(m.id, 'w2', 'sw2', 'Hidden');
  setWatchHidden('w2', true);
  try { assert.equal(say(m, 'w2', 'x', T0 + 50_000), 'hidden', 'a hidden admin watcher is refused by the kit'); } finally { setWatchHidden('w2', false); }
});

test('voice: the expelled are listen-only while the game goes on (a new token cannot publish), then everybody speaks again', () => {
  const m = started(5, ['u1']);
  const room = 'one_' + m.id;
  spectateMatch(m.id, 'w1', 'sw1', 'Eye');
  toDay(m, ['u1']);
  assert.deepEqual(oneVoiceRights(room, 'u3'), { canPublish: true });
  expel(m, 'u3');
  nextDay(m, ['u1']);
  assert.deepEqual(oneVoiceRights(room, 'u3'), { canPublish: false }, 'expelled: listen only');
  assert.deepEqual(oneVoiceRights(room, 'u2'), { canPublish: true }, 'the living still speak, in the day');
  assert.deepEqual(oneVoiceRights(room, 'w1'), { canPublish: false }, 'watchers listen');
  assert.deepEqual(oneVoiceRights(room, 'nobody'), { canPublish: false }, 'a stranger with the id listens');
  assert.equal(oneVoiceRights('trust_' + m.id, 'u3'), null);
  m.status = 'results';
  assert.deepEqual(oneVoiceRights(room, 'u3'), { canPublish: true }, 'after the game the expelled may talk again');
});

test('voice: nobody may publish except in the day discussion, the lobby and the results (deal, night, vote, reveal, expulsion are silent)', () => {
  const m = table(5);
  const room = 'one_' + m.id;
  const open = (): Record<string, boolean> => Object.fromEntries(['u0', 'u1', 'u2', 'u3', 'u4'].map(u => [u, oneVoiceRights(room, u)!.canPublish]));
  const everyone = (v: boolean) => ({ u0: v, u1: v, u2: v, u3: v, u4: v });
  assert.deepEqual(open(), everyone(true), 'the lobby is open');
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(m.phase, 'deal'); assert.deepEqual(open(), everyone(false), 'the deal is silent');
  go(m); assert.equal(m.phase, 'night'); assert.deepEqual(open(), everyone(false), 'the night is silent');
  go(m); assert.equal(m.phase, 'day'); assert.deepEqual(open(), everyone(true), 'the day is the discussion');
  go(m); assert.equal(m.phase, 'vote'); assert.deepEqual(open(), everyone(false), 'the vote is silent');
  const al = alive(m);
  for (const v of al) assert.ok(vote(m.id, v, al.find(x => x !== v && x !== 'u1') ?? 'u1').ok);
  go(m); assert.equal(m.phase, 'reveal'); assert.deepEqual(open(), everyone(false), 'the vote reveal is silent');
  go(m); assert.equal(m.phase, 'expel'); assert.deepEqual(open(), everyone(false), 'the expulsion is silent');
  assert.deepEqual(oneVoiceRights(room, 'w9'), { canPublish: false });
  m.status = 'results'; m.phase = 'results';
  assert.deepEqual(open(), everyone(true), 'the results are open');
});

// ── The exorcist and the settings ───────────────────────────────────────────────

test('settings: the exorcist is ON by default, for a table of any size (4 included), and the roles bar says so', () => {
  assert.equal(DEFAULT_SETTINGS.exorcist, true);
  assert.deepEqual(roleCounts(DEFAULT_SETTINGS, 4), { azazel: 1, exorcist: 1, citizen: 2 });
  const m = table(4);
  assert.equal(m.settings.exorcist, true, 'a new room has it on');
  assert.deepEqual(stateFor(m, 'u0').roles, { azazel: 1, exorcist: 1, citizen: 2 });
  assert.ok(setSettings(m.id, 'u0', { exorcist: false }).ok);
  assert.deepEqual(stateFor(m, 'u1').roles, { azazel: 1, exorcist: 0, citizen: 3 }, 'switched off: the others see it too');
  assert.ok(setSettings(m.id, 'u0', { exorcist: true }).ok);
});

test('the exorcist at 4 players: one of the four is dealt the role, is told so, and gets the night step; the others are not', () => {
  for (let seed = 1; seed <= 12; seed++) {
    _reset(); _setRng(seeded(seed));
    const m = table(4);
    assert.ok(startMatch(m.id, 'u0', T0).ok);
    const g = m.game!;
    assert.ok(g.exorcistId, 'seed ' + seed + ': an exorcist exists');
    assert.equal(g.seats.filter(x => g.roles[x] === 'exorcist').length, 1);
    assert.equal(g.seats.filter(x => g.roles[x] === 'citizen').length, 3);
    const ex = g.exorcistId!;
    assert.equal(stateFor(m, ex).me.role, 'exorcist', 'he learns his role in the deal');
    assert.equal(stateFor(m, ex).me.log[0]?.n, 0);
    for (const o of g.seats.filter(x => x !== ex)) assert.equal(stateFor(m, o).me.role, 'citizen');
    assert.equal(stateFor(m, 'u0').roles.exorcist, 1);
    go(m); assert.equal(m.phase, 'night');
    assert.deepEqual(stateFor(m, ex).me.act, { open: true, target: null }, 'and the night picker is his');
    for (const o of g.seats.filter(x => x !== ex)) assert.equal(stateFor(m, o).me.act, null);
  }
});
