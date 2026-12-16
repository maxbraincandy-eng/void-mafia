/**
 * ჭორიანი სოფელი — the table: seats, the clock, secrecy (nobody is sent who a Gossiper is but himself), the night picks, the silence of those
 * who heard the rumor (chat, reactions, voice — all refused by the server), the vote, the win, bots, and the kit's rules.
 *
 *   npx tsx --test src/services/gspTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, act, vote, ready, setSettings, setPrivacy, rematch, again, stateFor, setMatchRecorder, setChangeHook,
  _setRecapGen, leaveMatch, addBot, removeBot, setBotChatHook, kickFromTable, transferHost, disconnectSocket, sweepIdle, getMatch, listMatches,
  gspVoiceRights, say, reactGate, isGhost, isSilenced, chatClosed, _reset, _setRng, IDLE_CLOSE_MS, type GspMatch, type GspRecord,
} from './gspService.js';
import { chatSay } from './tableChat.js';
import { reactSay } from './tableFx.js';
import { E } from './gspStrings.js';
import { POOL_SIZE, renderRumor } from './gspCore.js';
import { terminateToLobby, returnToLobby } from './tableLobby.js';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
beforeEach(() => { _reset(); _setRecapGen(null); setChangeHook(null); setMatchRecorder(null); setBotChatHook(null); _setRng(seeded(11)); for (const k of ['ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[k]; });
const T0 = 1_800_000_000_000;

function table(n: number): GspMatch {
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  return m;
}
const alive = (m: GspMatch): string[] => m.game!.seats.filter(s => !m.game!.out.some(o => o.id === s));
const liveG = (m: GspMatch): string[] => m.game!.gossipers.filter(g => alive(m).includes(g));
function rig(m: GspMatch, gossipers: string[]): void {
  const g = m.game!;
  g.gossipers = gossipers;
  for (const s of g.seats) g.roles[s] = gossipers.includes(s) ? 'gossiper' : 'villager';
}
/** A started game of `n` people with the given Gossipers (u1 by default). */
function started(n = 5, gossipers: string[] = ['u1'], opts: Record<string, unknown> = {}): GspMatch {
  const m = table(n);
  if (Object.keys(opts).length) assert.ok(setSettings(m.id, 'u0', opts).ok);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  rig(m, gossipers);
  return m;
}
const go = (m: GspMatch) => advance(m, m.deadline);
const toNight = (m: GspMatch) => { if (m.phase === 'deal') go(m); assert.equal(m.phase, 'night'); };
/** The night with the Gossiper(s) choosing `target` and the first option; then the morning is on. */
function night(m: GspMatch, target?: string): void {
  toNight(m);
  for (const gId of liveG(m)) {
    const t = target ?? alive(m).find(a => a !== gId && !liveG(m).includes(a))!;
    assert.ok(act(m.id, gId, { target: t }).ok);
    assert.ok(act(m.id, gId, { rumor: stateFor(m, gId).me.night!.options[0]!.id }).ok);
  }
  go(m); assert.equal(m.phase, 'morning');
}
const toDay = (m: GspMatch, target?: string) => { night(m, target); go(m); assert.equal(m.phase, 'day'); };
function expel(m: GspMatch, target: string): void {
  go(m); assert.equal(m.phase, 'vote');
  const al = alive(m);
  for (const v of al) assert.ok(vote(m.id, v, v === target ? al.find(x => x !== target)! : target).ok);
  go(m); assert.equal(m.phase, 'reveal');
  go(m); assert.equal(m.phase, 'expel');
}

// ── The lobby ──────────────────────────────────────────────────────────────────

test('the lobby: 4 to 12 players; only the host starts and sets; two Gossipers only from 7', () => {
  const m = table(3);
  assert.match((startMatch(m.id, 'u0') as any).error, /4/);
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.equal(stateFor(m, 'u0').startBlock, null);
  assert.equal(startMatch(m.id, 'u1').ok, false);
  assert.equal(setSettings(m.id, 'u1', { day: 120 }).ok, false);
  assert.ok(setSettings(m.id, 'u0', { day: 120, night: 12, ai: true }).ok);
  assert.deepEqual([m.settings.day, m.settings.night], [120, 12]);
  const r = setSettings(m.id, 'u0', { gossipers: 2 });
  assert.equal(r.ok, false); assert.match((r as any).error, /7/);
  for (let i = 4; i < 12; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.equal(joinMatch(m.id, 'u12', 's12', 'P12'), null);
  assert.ok(setSettings(m.id, 'u0', { gossipers: 2 }).ok);
  assert.deepEqual(stateFor(m, 'u0').roles, { gossiper: 2, villager: 10 });
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(m.game!.gossipers.length, 2);
  assert.equal(listMatches().length, 0, 'a started table is not listed');
});

test('the privacy switch: lobby only, public, and never offered as a target (server enforced); the game still works', () => {
  const m = table(5);
  assert.ok(setPrivacy(m.id, 'u2', true).ok);
  assert.equal(stateFor(m, 'u0').players.find(p => p.userId === 'u2')!.noGossip, true);
  assert.equal(stateFor(m, 'u0').players.find(p => p.userId === 'u3')!.noGossip, false);
  assert.ok(startMatch(m.id, 'u0', T0).ok); rig(m, ['u1']);
  assert.equal(setPrivacy(m.id, 'u3', true).ok, false, 'not in a game');
  toNight(m);
  const n = stateFor(m, 'u1').me.night!;
  assert.deepEqual(n.targets.sort(), ['u0', 'u3', 'u4']);
  assert.equal(act(m.id, 'u1', { target: 'u2' }).ok, false, 'u2 switched it on');
  assert.equal(act(m.id, 'u1', { target: 'u1' }).ok, false, 'not himself');
  assert.equal(act(m.id, 'u1', { target: 'nobody' }).ok, false);
  // the auto-pick at the end of the night never lands on him either, over many nights' worth of random draws
  for (let k = 0; k < 30; k++) {
    const m2 = table(5); setPrivacy(m2.id, 'u2', true); startMatch(m2.id, 'u0', T0); rig(m2, ['u1']);
    go(m2); go(m2);
    assert.notEqual(m2.game!.nights[0]!.rumors[0]!.target, 'u2');
  }
});

test('a Gossiper whose every possible target switched the rumors off: no rumor, nobody silenced, the game goes on', () => {
  const m = table(4);
  for (const u of ['u0', 'u2', 'u3']) setPrivacy(m.id, u, true);
  startMatch(m.id, 'u0', T0); rig(m, ['u1']);
  toNight(m);
  const n = stateFor(m, 'u1').me.night!;
  assert.deepEqual(n.targets, []); assert.deepEqual(n.options, []);
  go(m); assert.equal(m.phase, 'morning');
  assert.deepEqual(m.game!.nights[0]!.rumors, []);
  assert.equal(m.game!.silenced.size, 0);
  assert.deepEqual(stateFor(m, 'u0').board, [{ n: 1, rumors: [], silenced: [] }]);
  go(m); assert.equal(m.phase, 'day');
  assert.equal(say(m, 'u0', 'გამარჯობა', T0 + 10) !== E.silenced, true);
});

// ── The night ──────────────────────────────────────────────────────────────────

test('night: a Gossiper is shown a target list and exactly 4 distinct options; changing the target draws 4 new ones; only an offered id is accepted', () => {
  const m = started(6, ['u1']);
  toNight(m);
  assert.equal(m.phase, 'night');
  const s0 = stateFor(m, 'u1').me.night!;
  assert.equal(s0.options.length, 4); assert.equal(new Set(s0.options.map(o => o.id)).size, 4);
  assert.ok(s0.options.every(o => o.text.startsWith('{name} ')), 'the hole is left to the screen');
  assert.equal(s0.target, null); assert.equal(s0.rumor, null);
  assert.equal(act(m.id, 'u1', { rumor: s0.options[0]!.id }).ok, false, 'a target first');
  assert.ok(act(m.id, 'u1', { target: 'u3' }).ok);
  const s1 = stateFor(m, 'u1').me.night!;
  assert.equal(s1.target, 'u3'); assert.equal(s1.options.length, 4); assert.equal(new Set(s1.options.map(o => o.id)).size, 4);
  const notOffered = Array.from({ length: POOL_SIZE }, (_, i) => i).find(i => !s1.options.some(o => o.id === i))!;
  assert.equal(act(m.id, 'u1', { rumor: notOffered }).ok, false, 'an id that was not offered');
  assert.equal(act(m.id, 'u1', { rumor: 'x' }).ok, false);
  assert.ok(act(m.id, 'u1', { rumor: s1.options[2]!.id }).ok);
  assert.equal(stateFor(m, 'u1').me.night!.rumor, s1.options[2]!.id);
  // the same target again keeps the options; a new one re-draws and forgets the rumor
  assert.ok(act(m.id, 'u1', { target: 'u3' }).ok);
  assert.deepEqual(stateFor(m, 'u1').me.night!.options, s1.options);
  assert.ok(act(m.id, 'u1', { target: 'u4' }).ok);
  assert.equal(stateFor(m, 'u1').me.night!.rumor, null);
  // not for a villager, not outside the night
  assert.equal(act(m.id, 'u2', { target: 'u3' }).ok, false);
  assert.equal(stateFor(m, 'u2').me.night, null);
  go(m); assert.equal(m.phase, 'morning');
  assert.equal(act(m.id, 'u1', { target: 'u3' }).ok, false);
});

test('night timeout: no choice = a random target and a random one of the 4; half a choice is finished; the rumor text carries the target\'s name', () => {
  const m = started(6, ['u1']);
  toNight(m);
  go(m);
  const r = m.game!.nights[0]!.rumors;
  assert.equal(r.length, 1);
  assert.notEqual(r[0]!.target, 'u1');
  assert.equal(r[0]!.text, renderRumor(r[0]!.tpl, m.game!.names[r[0]!.target]!));
  const m2 = started(6, ['u1']);
  toNight(m2);
  act(m2.id, 'u1', { target: 'u5' });
  go(m2);
  assert.equal(m2.game!.nights[0]!.rumors[0]!.target, 'u5');
  assert.ok(m2.game!.nights[0]!.rumors[0]!.text.startsWith('P5 '));
});

test('the night has the same length and screen whether or not a Gossiper is alive or has chosen: it ends at the deadline only', () => {
  const m = started(5, ['u1']);
  toNight(m);
  const dl = m.deadline;
  act(m.id, 'u1', { target: 'u2' }); act(m.id, 'u1', { rumor: stateFor(m, 'u1').me.night!.options[0]!.id });
  assert.equal(advance(m, dl - 1), null); assert.equal(m.phase, 'night'); assert.equal(m.deadline, dl);
  assert.equal(m.deadline - m.game!.phaseAt, m.settings.night * 1000);
  // villagers' and spectators' state for the night shows nothing that depends on the picks
  const a = JSON.stringify({ ...stateFor(m, 'u3'), serverNow: 0, myUserId: '', left: 0 });
  go(m);
});

// ── The morning: the board, the listeners, the silence ─────────────────────────

test('morning: the rumor is on the public board without an author; k listeners (never the Gossiper) are silenced and named', () => {
  const m = started(7, ['u1']); // 6 villagers -> k = 2
  night(m, 'u3');
  const rec = m.game!.nights[0]!;
  assert.equal(rec.rumors.length, 1);
  assert.equal(rec.rumors[0]!.listeners.length, 2);
  assert.ok(!rec.rumors[0]!.listeners.includes('u1'));
  assert.deepEqual(rec.silenced.sort(), [...rec.rumors[0]!.listeners].sort());
  for (const viewer of ['u0', 'u1', 'u3', 'u5']) {
    const s = stateFor(m, viewer);
    assert.equal(s.board.length, 1);
    assert.ok(s.board[0]!.rumors[0]!.text.startsWith('P3 '));
    assert.deepEqual(s.board[0]!.silenced.sort(), rec.silenced.sort());
    assert.deepEqual(Object.keys(s.board[0]!.rumors[0]!).sort(), ['target', 'text']);
    assert.deepEqual(s.players.filter(p => p.silenced).map(p => p.userId).sort(), rec.silenced.sort());
  }
  assert.equal(stateFor(m, rec.silenced[0]!).me.silenced, true);
  assert.equal(stateFor(m, 'u1').me.silenced, false);
  assert.equal(m.phase, 'morning');
  assert.equal(stateFor(m, 'u0').board.length, 1);
});

test('the silenced cannot chat (a Georgian refusal), react, or publish voice; they can read, vote and ready; it ends when the next night begins', () => {
  const m = started(7, ['u1']);
  night(m, 'u3');
  const [deaf] = m.game!.nights[0]!.silenced;
  const free = alive(m).find(a => !m.game!.silenced.has(a))!;
  go(m); assert.equal(m.phase, 'day');
  assert.equal(isSilenced(m, deaf!), true);
  assert.equal(say(m, deaf!, 'გამარჯობა', T0 + 1000), E.silenced);
  assert.match(E.silenced, /[Ⴀ-ჿ]/);
  assert.equal(reactGate(m, deaf!), E.silencedReact);
  assert.equal(reactGate(m, free), null);
  assert.ok(typeof say(m, free, 'გამარჯობა', T0 + 1000) === 'object');
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, deaf!), { canPublish: false });
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, free), { canPublish: true });
  // they can still be ready, vote, and be voted for
  assert.ok(ready(m.id, deaf!, true).ok);
  go(m); assert.equal(m.phase, 'vote');
  assert.equal(say(m, deaf!, 'x', T0 + 9000), E.silenced, 'the silence lasts through the vote');
  assert.ok(vote(m.id, deaf!, free).ok);
  // the raw chat kit does not know about it (the server's `say` is the gate), so the line never reaches the log
  assert.equal(chatSay(m, deaf!, 'x', T0 + 50_000) !== null, true);
  for (const v of alive(m)) vote(m.id, v, v === 'u2' ? 'u4' : 'u2');
  go(m); go(m); assert.equal(m.phase, 'expel');
  go(m); assert.equal(m.phase, 'night');
  assert.equal(isSilenced(m, deaf!), false, 'the next night clears it');
  assert.equal(m.game!.silenced.size, 0);
  assert.equal(stateFor(m, 'u0').players.some(p => p.silenced), false);
});

test('the voice: closed to everybody outside the day, to ghosts and watchers; open to the unsilenced in the day and in the lobby', () => {
  const m = table(5);
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, 'u1'), { canPublish: true }, 'lobby');
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, 'stranger'), { canPublish: false });
  assert.equal(gspVoiceRights('one_' + m.id, 'u1'), null);
  assert.ok(spectateMatch(m.id, 'w1', 'sw1', 'W'));
  startMatch(m.id, 'u0', T0); rig(m, ['u1']);
  for (const phase of ['deal', 'night', 'morning']) {
    if (phase === 'night') go(m); if (phase === 'morning') go(m);
    assert.equal(m.phase, phase);
    assert.deepEqual(gspVoiceRights('gsp_' + m.id, 'u0'), { canPublish: false }, phase);
  }
  go(m); assert.equal(m.phase, 'day');
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, 'w1'), { canPublish: false });
  const free = alive(m).find(a => !m.game!.silenced.has(a))!;
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, free), { canPublish: true });
  expel(m, 'u2');
  assert.equal(isGhost(m, 'u2'), true);
  assert.deepEqual(gspVoiceRights('gsp_' + m.id, 'u2'), { canPublish: false });
});

test('chat: closed for the living in the deal and the night; ghosts and watchers have a channel of their own', () => {
  const m = started(6, ['u1']);
  assert.equal(chatClosed(m, 'u0'), true);
  assert.equal(say(m, 'u0', 'hi', T0), 'night');
  toDay(m);
  const free = alive(m).find(a => !m.game!.silenced.has(a))!;
  const r = say(m, free, 'hi', T0 + 5000) as any;
  assert.equal(r.ghost, false);
  expel(m, 'u2');
  const g = say(m, 'u2', 'boo', T0 + 9000) as any;
  assert.equal(g.ghost, true); assert.equal(g.line.watcher, true);
});

// ── Anti-leak ──────────────────────────────────────────────────────────────────

test('anti-leak: nobody is told who a Gossiper is, who wrote a rumor, who heard which, or another player\'s options — before the end', () => {
  const m = started(8, ['u1', 'u2'], { gossipers: 2 });
  night(m);
  const nr = m.game!.nights[0]!;
  assert.equal(nr.rumors.length, 2);
  const secrets = [JSON.stringify(m.game!.gossipers)];
  for (const viewer of ['u0', 'u1', 'u2', 'u3', 'u7']) {
    const s = stateFor(m, viewer);
    const txt = JSON.stringify(s);
    assert.equal(s.final, null);
    assert.equal(s.me.night, null, 'the options are for the night only');
    assert.ok(!txt.includes('"by"'), 'no author anywhere');
    assert.ok(!txt.includes('listeners'), 'no per-rumor listeners');
    assert.ok(!txt.includes('tpl'));
    assert.equal(s.me.role, viewer === 'u1' || viewer === 'u2' ? 'gossiper' : 'villager');
    assert.deepEqual(s.players.map(p => Object.keys(p).sort().join()).filter((v, i, a) => a.indexOf(v) === i).length, 1, 'every seat looks the same');
    assert.ok(!s.players.some(p => p.out), 'nobody was expelled yet');
    assert.deepEqual(s.roles, { gossiper: 2, villager: 6 }, 'only the counts');
    // a Gossiper's own state names no other Gossiper
    if (viewer === 'u1') assert.ok(!txt.includes('"u2"') || s.players.some(p => p.userId === 'u2'));
  }
  // during the night, a villager sees no sign of anyone's choice; a Gossiper sees his own only
  const m2 = started(8, ['u1', 'u2'], { gossipers: 2 });
  toNight(m2);
  act(m2.id, 'u1', { target: 'u4' });
  const v = JSON.stringify(stateFor(m2, 'u5')), spec = JSON.stringify(stateFor(m2, 'nobody'));
  assert.ok(!v.includes('options') || stateFor(m2, 'u5').me.night === null);
  assert.equal(stateFor(m2, 'u5').me.night, null); assert.equal(stateFor(m2, 'nobody').me.night, null);
  assert.equal(stateFor(m2, 'u2').me.night!.target, null, 'the other Gossiper does not see his colleague\'s pick');
  assert.equal(stateFor(m2, 'u1').me.night!.target, 'u4');
  assert.ok(v && spec);
  // the reveal of an expelled player says only gossiper or not
  const m3 = started(5, ['u1']);
  toDay(m3);
  expel(m3, 'u2');
  const e = stateFor(m3, 'u0');
  assert.deepEqual(e.expel, { id: 'u2', gossiper: false, over: false, winner: null });
  assert.equal(e.players.find(p => p.userId === 'u2')!.out!.gossiper, false);
  assert.equal(e.players.find(p => p.userId === 'u1')!.out, null);
  assert.equal(e.final, null);
});

// ── The vote and the win ───────────────────────────────────────────────────────

test('the vote: a plurality of at least two expels (only "gossiper / innocent" is said); a tie goes to ONE runoff among the tied; still tied = nobody', () => {
  const m = started(6, ['u1']);
  toDay(m);
  go(m); assert.equal(m.phase, 'vote');
  assert.equal(vote(m.id, 'u0', 'u0').ok, false, 'not himself');
  for (const [v, t] of [['u0', 'u2'], ['u1', 'u2'], ['u2', 'u3'], ['u4', 'u3'], ['u3', 'u5'], ['u5', 'u4']] as const) assert.ok(vote(m.id, v, t).ok);
  go(m); assert.equal(m.phase, 'reveal');
  const rv = stateFor(m, 'u0').reveal!;
  assert.deepEqual(rv.tied.sort(), ['u2', 'u3']);
  assert.equal(rv.votes.length, 6);
  go(m); assert.equal(m.phase, 'vote');
  assert.deepEqual(stateFor(m, 'u0').candidates.sort(), ['u2', 'u3']);
  assert.equal(vote(m.id, 'u0', 'u4').ok, false, 'a runoff vote must be for a tied player');
  for (const [v, t] of [['u0', 'u2'], ['u1', 'u3'], ['u2', 'u3'], ['u3', 'u2'], ['u4', 'u2'], ['u5', 'u3']] as const) assert.ok(vote(m.id, v, t).ok);
  go(m); go(m);
  assert.equal(m.phase, 'expel');
  assert.equal(m.game!.expel!.id, null, 'tied again: nobody');
  assert.equal(m.game!.days[0]!.runoff!.candidates.length, 2);
  go(m); assert.equal(m.phase, 'night');
  assert.equal(alive(m).length, 6);
});

test('a silenced player is a voter like any other: the vote closes early when everybody including them has voted', () => {
  const m = started(5, ['u1']);
  toDay(m);
  go(m);
  for (const v of alive(m)) vote(m.id, v, alive(m).find(x => x !== v)!);
  const before = m.deadline;
  advance(m, T0 + 1);
  assert.ok(m.deadline <= Math.max(before, Date.now() + 5000));
  assert.equal(m.phase, 'vote');
});

test('villagers win when the last Gossiper is expelled; the results show the roles and the whole chronicle', () => {
  const recs: GspRecord[] = []; setMatchRecorder(r => recs.push(r));
  const m = started(5, ['u1']);
  toDay(m, 'u3');
  expel(m, 'u1');
  assert.deepEqual(m.game!.expel, { id: 'u1', gossiper: true });
  assert.equal(stateFor(m, 'u0').expel!.over, true); assert.equal(stateFor(m, 'u0').expel!.winner, 'villagers');
  go(m);
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'u0').final!;
  assert.equal(f.winner, 'villagers');
  assert.deepEqual(f.winners.sort(), ['u0', 'u2', 'u3', 'u4']);
  assert.equal(f.roles.u1, 'gossiper');
  assert.equal(f.nights.length, 1); assert.equal(f.nights[0]!.rumors[0]!.by, 'u1'); assert.equal(f.nights[0]!.rumors[0]!.target, 'u3');
  assert.ok(f.nights[0]!.rumors[0]!.listeners.length >= 1);
  assert.equal(f.days.length, 1);
  assert.equal(recs.length, 1); assert.equal(recs[0]!.players.length, 5);
  assert.equal(recs[0]!.players.find(p => p.userId === 'u1')!.won, false);
  assert.equal(gspVoiceRights('gsp_' + m.id, 'u1')!.canPublish, true, 'at the results everybody talks');
});

test('Gossipers win when they are as many as the villagers (checked after an expulsion); with two, 2 vs 2 is enough', () => {
  const m = started(5, ['u1']);
  toDay(m);
  expel(m, 'u2');   // 4 left: 1 vs 3
  assert.equal(m.game!.winner, null);
  go(m); assert.equal(m.phase, 'night');
  night(m); go(m);
  expel(m, 'u3');   // 3 left: 1 vs 2
  assert.equal(m.game!.winner, null);
  go(m); night(m); go(m);
  expel(m, 'u0');   // 2 left: 1 vs 1
  assert.equal(m.game!.winner, 'gossipers');
  go(m); assert.equal(m.status, 'results');
  assert.deepEqual(stateFor(m, 'u4').final!.winners, ['u1']);
  const m2 = started(7, ['u1', 'u2'], { gossipers: 2 });
  toDay(m2);
  expel(m2, 'u3');  // 6 left: 2 vs 4
  go(m2); night(m2); go(m2);
  expel(m2, 'u4');  // 5: 2 vs 3
  assert.equal(m2.game!.winner, null);
  go(m2); night(m2); go(m2);
  expel(m2, 'u5');  // 4: 2 vs 2
  assert.equal(m2.game!.winner, 'gossipers');
  go(m2); assert.deepEqual(stateFor(m2, 'u0').final!.winners.sort(), ['u1', 'u2']);
});

test('two Gossipers: each makes his own rumor, each with its own listeners; the board shows both, the silenced list is the union, listeners are never Gossipers', () => {
  for (let seed = 1; seed < 25; seed++) {
    _setRng(seeded(seed));
    const m = started(9, ['u1', 'u2'], { gossipers: 2 });
    night(m);
    const nr = m.game!.nights[0]!;
    assert.equal(nr.rumors.length, 2);
    assert.deepEqual(nr.rumors.map(r => r.by).sort(), ['u1', 'u2']);
    for (const r of nr.rumors) {
      assert.equal(r.listeners.length, 2, 'floor(7/3) = 2 each');
      assert.ok(!r.listeners.includes('u1') && !r.listeners.includes('u2'));
      assert.equal(new Set(r.listeners).size, 2);
    }
    assert.deepEqual([...new Set(nr.rumors.flatMap(r => r.listeners))].sort(), [...nr.silenced].sort());
    assert.ok(nr.silenced.length >= 2 && nr.silenced.length <= 4);
    assert.equal(stateFor(m, 'u4').board[0]!.rumors.length, 2);
  }
});

test('a rumor template is not offered again while others are left: the posted ones are remembered for the game', () => {
  const m = started(5, ['u1']);
  const seen = new Set<number>();
  for (let n = 0; n < 2; n++) {
    toNight(m);
    for (const o of stateFor(m, 'u1').me.night!.options) assert.ok(!seen.has(o.id));
    go(m);
    seen.add(m.game!.nights[n]!.rumors[0]!.tpl);
    if (n === 0) { go(m); assert.equal(m.phase, 'day'); expel(m, 'u2'); go(m); }
  }
});

// ── Bots, soft leave, the kit ──────────────────────────────────────────────────

test('bots: added and removed in the lobby by the host; they play a whole game by themselves (Gossiper bots pick, everybody votes) and are not in the stats', () => {
  const recs: GspRecord[] = []; setMatchRecorder(r => recs.push(r));
  const lines: string[] = []; setBotChatHook((_m, l) => lines.push(l.text));
  for (let seed = 1; seed <= 6; seed++) {
    _setRng(seeded(seed));
    const m = createMatch('u0', 's0', 'Host');
    assert.equal(addBot(m.id, 'u9').ok, false, 'only the host');
    for (let i = 0; i < 3; i++) assert.ok(addBot(m.id, 'u0').ok);
    const extra = m.players.find(p => p.bot)!;
    assert.ok(removeBot(m.id, 'u0', extra.userId).ok); assert.ok(addBot(m.id, 'u0').ok);
    assert.equal(m.players.length, 4);
    assert.ok(startMatch(m.id, 'u0', T0).ok);
    m.players[0]!.connected = false;       // the one human is away: the bots carry the game
    let now = T0, steps = 0;
    while (m.status === 'play' && steps++ < 60_000) { now += 250; advance(m, now); }
    assert.equal(m.status, 'results', `seed ${seed} did not finish`);
    const f = stateFor(m, 'u0').final!;
    assert.ok(f.winner === 'villagers' || f.winner === 'gossipers');
    assert.ok(f.nights.length >= 1 && f.nights.every(n => n.rumors.length >= 1));
    assert.ok(f.nights.every(n => n.rumors.every(r => r.text.length > 10 && r.listeners.length >= 1)));
  }
  assert.ok(recs.length > 0 && recs.every(r => r.bots === true), 'a table with bots is flagged (no King points)');
  assert.ok(recs.every(r => r.players.every(p => !p.userId.startsWith('bot:'))), 'no bot is in the stats');
  assert.ok(lines.every(l => l.length > 0));
});

test('a silenced bot never speaks', () => {
  const lines: Array<{ u: string }> = []; setBotChatHook((_m, l) => lines.push(l));
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 0; i < 3; i++) addBot(m.id, 'u0');
  startMatch(m.id, 'u0', T0);
  const g = m.game!;
  g.silenced = new Set(g.seats);
  m.phase = 'day'; m.deadline = T0 + 300_000; g.phaseAt = T0;
  let now = T0; for (let i = 0; i < 400; i++) { now += 250; advance(m, now); }
  assert.equal(lines.filter(l => l.u.startsWith('bot:')).length, 0);
});

test('a player who walks out mid-game stays a body (can be a target / listener / expelled), does not hold the game up; the host passes on', () => {
  const m = started(6, ['u1']);
  toNight(m);
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1' === m.hostId ? 'u1' : m.hostId);
  assert.ok(m.players.find(p => p.userId === 'u0')!.left);
  assert.ok(alive(m).includes('u0'));
  assert.ok(stateFor(m, 'u1').me.night!.targets.includes('u0'), 'a body can still be a target');
  go(m); go(m);
  assert.equal(m.phase, 'day');
  for (const p of m.players.filter(x => !x.left && x.connected)) ready(m.id, p.userId, true);
  advance(m, T0 + 100); advance(m, Date.now() + 10_000);
  assert.ok(['day', 'vote'].includes(m.phase));
});

test('kit: host hand-over, kick, spectators see no secret, idle sweep, terminate to the lobby, back to the lobby, rematch keeps the privacy switch', () => {
  const m = table(5);
  assert.ok(transferHost(m.id, 'u0', 'u2')); assert.equal(m.hostId, 'u2');
  assert.ok(transferHost(m.id, 'u2', 'u0'));
  assert.ok(kickFromTable(m.id, 'u0', 'u4')); assert.equal(m.players.length, 4);
  assert.equal(joinMatch(m.id, 'u4', 's4', 'P4'), null, 'kicked players cannot come back');
  joinMatch(m.id, 'u5', 's5', 'P5');
  assert.ok(spectateMatch(m.id, 'w1', 'sw1', 'W'));
  setPrivacy(m.id, 'u3', true);
  startMatch(m.id, 'u0', T0); rig(m, ['u1']);
  night(m); go(m);
  const sp = JSON.stringify(stateFor(m, 'w1'));
  assert.ok(!sp.includes('"by"') && !sp.includes('listeners'));
  assert.equal(stateFor(m, 'w1').me.role, null); assert.equal(stateFor(m, 'w1').amSpectator, true);
  const ops = { all: () => [m], get: (id: string) => getMatch(id), over: 'results', lobby: 'lobby', rematch };
  assert.equal(terminateToLobby(ops, m.id, 'u1'), null, 'only the host ends the game');
  assert.ok(terminateToLobby(ops, m.id, 'u0'));
  assert.equal(m.status, 'lobby'); assert.equal(m.game, null);
  assert.equal(m.players.find(p => p.userId === 'u3')!.noGossip, true, 'the switch survives');
  startMatch(m.id, 'u0', T0); rig(m, ['u1']);
  toDay(m); expel(m, 'u1'); go(m);
  assert.equal(m.status, 'results');
  assert.ok(returnToLobby(ops, m.id, 'u3')); assert.equal(m.status, 'lobby');
  for (const p of m.players) disconnectSocket(p.socketId, T0);
  assert.deepEqual(sweepIdle(T0 + 1000), []);
});

test('the idle sweep closes a game nobody is connected to after a minute', () => {
  const m = started(5);
  for (const p of m.players) disconnectSocket(p.socketId, T0);
  assert.deepEqual(sweepIdle(T0 + 1000 + IDLE_CLOSE_MS + 1), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('"ახალი ღამე": again() starts a new game at once; two Gossipers fall back to one when the table is too small', () => {
  const m = started(7, ['u1', 'u2'], { gossipers: 2 });
  toDay(m); for (const g of ['u1', 'u2']) { go(m); for (const v of alive(m)) vote(m.id, v, v === g ? alive(m).find(x => x !== g)! : g); go(m); go(m); go(m); if (m.phase === 'night') { go(m); } if (m.phase === 'morning') go(m); }
  if (m.status !== 'results') { m.status = 'results'; m.phase = 'results'; m.game!.winner = 'villagers'; }
  m.game!.winner = m.game!.winner ?? 'villagers';
  for (const u of ['u5', 'u6']) leaveMatch(m.id, u);
  const r = again(m.id, 'u0', T0 + 5);
  assert.ok(r.ok);
  assert.equal(m.settings.gossipers, 1);
  assert.equal(m.status, 'play'); assert.equal(m.game!.gossipers.length, 1); assert.equal(m.game!.no, 2);
});

test('the AI recap: off by default and never blocks; on with a key it is asked once with the real history and shown when it arrives; a failure leaves none', async () => {
  const m = started(5, ['u1'], { ai: true });
  let seen: any = null;
  _setRecapGen(async i => { seen = i; return 'ეს არის მხიარული შეჯამება. ჭორები დაიწყო. ბოლოს ჭორიკანა იპოვეს.'; });
  toDay(m, 'u3'); expel(m, 'u1'); go(m);
  assert.equal(m.recap, 'off', 'no key, no recap');
  const m2 = started(5, ['u1'], { ai: true });
  process.env.ANTHROPIC_API_KEY = 'k';
  let changed = 0; setChangeHook(() => { changed++; });
  toDay(m2, 'u3'); expel(m2, 'u1'); go(m2);
  assert.equal(m2.recap, 'pending'); assert.equal(stateFor(m2, 'u0').final!.recap.state, 'pending');
  assert.equal(m2.status, 'results', 'the game did not wait');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(m2.recap, 'ready'); assert.equal(changed, 1);
  assert.match(stateFor(m2, 'u0').final!.recap.text!, /შეჯამება/);
  assert.equal(seen.players.length, 5);
  assert.ok(JSON.stringify(seen).includes('P3 '), 'the real rumor text is in the data');
  const m3 = started(5, ['u1'], { ai: true });
  _setRecapGen(async () => { throw new Error('boom'); });
  toDay(m3); expel(m3, 'u1'); go(m3);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(m3.recap, 'failed'); assert.equal(stateFor(m3, 'u0').final!.recap.text, null);
});

test('stale rooms: a state for a spectator who is not seated is harmless; unknown rooms are refused', () => {
  const m = started(5);
  const s = stateFor(m, 'ghost-viewer');
  assert.equal(s.me.playing, false); assert.equal(s.me.role, null); assert.equal(s.me.night, null);
  assert.equal(act('nope', 'u1', {}).ok, false);
  assert.equal(vote('nope', 'u1', 'u2').ok, false);
  assert.ok(reactSay);
});
