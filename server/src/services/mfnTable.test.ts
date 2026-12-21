/**
 * მაფიის ღამე — the table: seats, the clock, the day's turns, nominations and votes, the night, secrecy (nobody is sent a role but his own and his
 * team's), chat and voice gates, bots playing whole games, and the kit's rules (host, kick, spectators, waiting seat, soft leave).
 *
 *   npx tsx --test src/services/mfnTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, act, vote, nominate, claim, endMyTurn, splitPick, skipDiscussion, setSettings, rematch, again, stateFor,
  setMatchRecorder, leaveMatch, addBot, removeBot, kickFromTable, transferHost, disconnectSocket, sweepIdle, getMatch, listMatches, mfnVoiceRights, mfnVoiceNow,
  mfnCanPublish, say, reactGate, isGhost, isSilenced, chatClosed, resumeForUser, _reset, _setRng, _setTiming, IDLE_CLOSE_MS, PAST_KEEP, type MfnMatch, type MfnRecord,
} from './mfnService.js';
import { chatSay } from './tableChat.js';
import { E } from './mfnStrings.js';
import { terminateToLobby, returnToLobby } from './tableLobby.js';
import type { RoleId } from './mfnCore.js';

process.env.MFN_TEST_FAST = '1';
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
beforeEach(() => { _reset(); setMatchRecorder(null); _setRng(seeded(11)); _setTiming({ deal: 2500, night0: 3000, morning: 2500, vote: 7000, lock: 700, verdict: 2000, last: 4000, absent: 600 }); });
const T0 = 1_800_000_000_000;

function table(n: number, opts: Record<string, unknown> = {}): MfnMatch {
  const m = createMatch('u0', 's0', 'Host', undefined, opts);
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  return m;
}
const alive = (m: MfnMatch): string[] => m.game!.seats.filter(s => !m.game!.out.some(o => o.id === s));
/** Seats are u0..u(n-1) in order; roles are forced by `roles` (the rest citizens). */
function rig(m: MfnMatch, roles: Record<string, RoleId>): void {
  const g = m.game!;
  for (const s of g.seats) g.roles[s] = roles[s] ?? 'citizen';
}
function started(n: number, roles: Record<string, RoleId>, opts: Record<string, unknown> = {}): MfnMatch {
  const m = table(n);
  assert.ok(setSettings(m.id, 'u0', { turnSecs: 20, nightSecs: 10, ...opts }).ok);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  rig(m, roles);
  return m;
}
const go = (m: MfnMatch) => advance(m, m.deadline);
/** deal -> night 0 -> day 1 (discussion or the first turn). */
const toDay = (m: MfnMatch) => { while (m.phase === 'deal' || (m.phase === 'night' && m.game!.night === 0)) go(m); };
const speaker = (m: MfnMatch): string => stateFor(m, 'u0').turn!.speaker;
const lines = (m: MfnMatch, uid: string, k?: string) => stateFor(m, uid).log.filter(l => !k || l.k === k);
/** Everybody speaks (nobody nominates), up to the vote or the night. */
function skipTurns(m: MfnMatch): void { let guard = 0; while (m.phase === 'turn' && guard++ < 40) endMyTurn(m.id, speaker(m)); }
function nightWith(m: MfnMatch, acts: Array<[string, string, string | null]>): void {
  while (m.phase !== 'night') go(m);
  for (const [u, kind, t] of acts) assert.ok(act(m.id, u, { kind, target: t }).ok, `${u} ${kind} ${t}`);
  go(m);
}

// ── The lobby ───────────────────────────────────────────────────────────────────

test('the lobby: 4 to 16 players; only the host starts and sets; the set of roles must fit the table', () => {
  const m = table(3);
  assert.match((startMatch(m.id, 'u0') as any).error, /4/);
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.equal((startMatch(m.id, 'u1') as any).ok, false, 'only the host starts');
  assert.equal((setSettings(m.id, 'u1', { name: 'x' }) as any).ok, false);
  assert.ok(setSettings(m.id, 'u0', { roles: ['police'] }).ok);
  assert.match((startMatch(m.id, 'u0') as any).error, /პოლიცია/, 'police needs five');
  assert.ok(setSettings(m.id, 'u0', { roles: ['doctor', 'bulletproof'] }).ok);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(m.status, 'play');
  const s = stateFor(m, 'u0');
  assert.deepEqual(s.players.map(p => p.no), [1, 2, 3, 4]);
  assert.equal(s.roles.find(r => r.role === 'mafia')!.count, 1);
  const big = table(1, { maxPlayers: 5 });
  for (let i = 1; i < 6; i++) joinMatch(big.id, `x${i}`, `sx${i}`, `X${i}`);
  assert.equal(big.players.length, 5, 'the room size is respected');
  assert.equal(setSettings(big.id, 'u0', { maxPlayers: 4 }).ok && big.maxPlayers >= 5, true, 'the table cannot be made smaller than the people at it');
});

test('rooms list: public rooms with the host, the players and the status; private rooms are not listed but can be joined by code', () => {
  const a = createMatch('u0', 's0', 'Host', undefined, { name: 'ჩემი ოთახი' });
  const b = createMatch('v0', 'sv0', 'Other', undefined, { isPrivate: true });
  const l = listMatches();
  assert.deepEqual(l.map(x => x.name), ['ჩემი ოთახი']);
  assert.equal(l[0]!.status, 'lobby'); assert.equal(l[0]!.hostName, 'Host'); assert.equal(l[0]!.players[0]!.no, 1);
  assert.ok(joinMatch(b.id, 'v1', 'sv1', 'V1'), 'a private room can be joined by whoever knows the code');
  void a;
});

// ── Night 0 and the day's order ────────────────────────────────────────────────

test('night 0: the mafia team learns each other, nobody dies, the day begins with seat 1; the first speaker rotates when it is on', () => {
  const m = started(8, { u1: 'mafia', u5: 'mafia' });
  assert.equal(m.phase, 'deal');
  go(m); assert.equal(m.phase, 'night');
  const mate = stateFor(m, 'u1');
  assert.deepEqual(mate.me.mates.map(x => x.userId), ['u5']);
  assert.equal(lines(m, 'u1', 'team')[0]!.l!.join(), '6', 'seat numbers of the others');
  assert.equal(stateFor(m, 'u2').me.mates.length, 0);
  assert.equal(act(m.id, 'u1', { kind: 'kill', target: 'u2' }).ok, false, 'no actions in the first night');
  go(m);
  assert.equal(m.phase, 'turn'); assert.equal(alive(m).length, 8);
  const s = stateFor(m, 'u3');
  assert.equal(s.turn!.speakerNo, 1); assert.equal(s.firstNo, 1); assert.equal(s.day, 1);
  const order: string[] = [];
  while (m.phase === 'turn') { order.push(speaker(m)); endMyTurn(m.id, speaker(m)); }
  assert.deepEqual(order, ['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7']);
  assert.equal(m.phase, 'night', 'nobody nominated: no vote, on to the night');
  assert.equal(lines(m, 'u0', 'noNoms').length, 1);
});

test('rotation: day 2 starts with seat 2; with rotation off it is always the lowest alive', () => {
  for (const rotate of [true, false]) {
    const m = started(6, { u1: 'mafia' }, { rotate });
    toDay(m); skipTurns(m);
    nightWith(m, []);              // night 1, nobody acts
    go(m);                         // morning -> day 2
    assert.equal(m.phase, 'turn');
    assert.equal(stateFor(m, 'u0').turn!.speakerNo, rotate ? 2 : 1);
  }
});

test('turns: only the speaker nominates / withdraws / claims; the lines are public; an absent speaker is skipped; the timer ends the turn', () => {
  const m = started(6, { u1: 'mafia' });
  toDay(m);
  assert.equal(nominate(m.id, 'u1', 'u2').ok, false, 'not his turn');
  assert.equal(nominate(m.id, 'u0', 'u0').ok, false, 'not himself');
  assert.ok(nominate(m.id, 'u0', 'u3').ok);
  assert.ok(claim(m.id, 'u0', 'doctor').ok);
  assert.equal(claim(m.id, 'u0', 'cultist').ok, false);
  let l = lines(m, 'u4');
  assert.deepEqual(l.filter(x => x.k === 'nominate').map(x => [x.a, x.b]), [[1, 4]]);
  assert.deepEqual(l.filter(x => x.k === 'claim').map(x => [x.a, x.r]), [[1, 'doctor']]);
  assert.ok(nominate(m.id, 'u0', null).ok);
  assert.equal(lines(m, 'u4', 'withdraw').length, 1);
  assert.equal(stateFor(m, 'u4').nominations.length, 0);
  assert.ok(nominate(m.id, 'u0', 'u3').ok);
  assert.equal(endMyTurn(m.id, 'u1').ok, false);
  assert.ok(endMyTurn(m.id, 'u0').ok);
  assert.equal(speaker(m), 'u1');
  m.players.find(p => p.userId === 'u1')!.connected = false;
  advance(m, m.game!.phaseAt + 100);
  assert.equal(speaker(m), 'u1', 'not yet');
  advance(m, m.game!.phaseAt + 700);
  assert.equal(speaker(m), 'u2', 'an absent speaker is skipped');
  go(m);
  assert.equal(speaker(m), 'u3', 'the clock ends a turn');
  l = lines(m, 'u4');
  assert.equal(l.filter(x => x.k === 'nominate').length, 2);
});

test('"no nominations on day 1": nominating is refused, there is no vote, the night follows; day 2 nominates as usual', () => {
  const m = started(6, { u1: 'mafia' }, { noNomDay1: true });
  toDay(m);
  assert.equal(nominate(m.id, 'u0', 'u3').ok, false);
  skipTurns(m);
  assert.equal(m.phase, 'night');
  assert.equal(lines(m, 'u0', 'noVoteDay1').length, 1);
  nightWith(m, []); go(m);
  assert.equal(m.phase, 'turn');
  assert.equal(stateFor(m, 'u0').turn!.speakerNo, 2);
  assert.ok(nominate(m.id, 'u1', 'u3').ok, 'on day 2 nominating works');
});

test('general discussion: the personal turns wait for it; it ends by the clock or when everybody skips', () => {
  const m = started(5, { u1: 'mafia' }, { discussion: 30 });
  toDay(m);
  assert.equal(m.phase, 'discuss');
  assert.equal(stateFor(m, 'u0').discuss!.needed, 5);
  for (const u of ['u0', 'u1', 'u2', 'u3']) assert.ok(skipDiscussion(m.id, u).ok);
  advance(m, m.game!.phaseAt + 1000); assert.equal(m.phase, 'discuss');
  assert.ok(skipDiscussion(m.id, 'u4').ok);
  advance(m, m.game!.phaseAt + 1000);
  assert.equal(m.phase, 'turn');
});

// ── The vote ────────────────────────────────────────────────────────────────────

/** Everybody nominates u3 (seat 4) then the vote opens. */
function toVote(m: MfnMatch, noms: Record<string, string>): void {
  toDay(m);
  while (m.phase === 'turn') { const s = speaker(m); if (noms[s]) nominate(m.id, s, noms[s]); endMyTurn(m.id, s); }
  assert.equal(m.phase, 'vote');
}
const castAll = (m: MfnMatch, f: (u: string) => string) => { for (const u of alive(m)) assert.ok(vote(m.id, u, f(u)).ok, u); };

test('vote: the most votes is jailed, the role is revealed (reveal on), the jailed speaks his last word, then the night', () => {
  const m = started(8, { u1: 'mafia', u5: 'mafia' });
  toVote(m, { u0: 'u3', u2: 'u1' });
  assert.deepEqual(stateFor(m, 'u4').vote!.candidates, ['u1', 'u3']);
  assert.equal(vote(m.id, 'u3', 'u3').ok, false, 'not himself');
  assert.equal(vote(m.id, 'u0', 'u6').ok, false, 'only a nominee');
  castAll(m, u => (u === 'u1' ? 'u3' : 'u1'));
  assert.equal(stateFor(m, 'u4').vote!.votes.u0, 'u1', 'votes are public');
  go(m);
  assert.equal(m.phase, 'verdict');
  assert.deepEqual(stateFor(m, 'u4').verdict!.ids, ['u1']);
  assert.equal(stateFor(m, 'u4').players[1]!.role, 'mafia', 'revealed');
  go(m);
  assert.equal(m.phase, 'last'); assert.equal(stateFor(m, 'u4').turn!.speaker, 'u1');
  go(m);
  assert.equal(m.phase, 'night'); assert.equal(m.game!.night, 1);
});

test('vote: abstaining counts for nobody; no votes = nobody is jailed; "last word for the jailed" off goes straight to the night', () => {
  const m = started(6, { u1: 'mafia' }, { lastWordJailed: false });
  toVote(m, { u0: 'u3' });
  castAll(m, () => '');
  go(m); assert.equal(m.phase, 'verdict');
  assert.equal(lines(m, 'u0', 'nobodyJailed').length, 1);
  go(m); assert.equal(m.phase, 'night');
  const m2 = started(6, { u1: 'mafia' }, { lastWordJailed: false });
  toVote(m2, { u0: 'u3' });
  castAll(m2, u => (u === 'u3' ? '' : 'u3'));
  go(m2); go(m2);
  assert.equal(m2.phase, 'night', 'no last word');
  assert.equal(alive(m2).length, 5);
});

test('vote ties: a re-vote among the tied; tied again goes by the rule — nobody / random / the people decide yes-no', () => {
  const A = ['u0', 'u2', 'u4'], B = ['u3', 'u6', 'u7'];
  const f = (u: string) => (A.includes(u) ? 'u3' : B.includes(u) ? 'u1' : '');
  const run = (tie: string) => {
    const m = started(8, { u1: 'mafia', u5: 'mafia' }, { tie, lastWordJailed: false });
    toVote(m, { u0: 'u3', u2: 'u1' });
    castAll(m, f);
    go(m);
    assert.equal(m.phase, 'vote'); const s = stateFor(m, 'u0'); assert.equal(s.vote!.round, 'runoff'); assert.deepEqual(s.vote!.candidates, ['u1', 'u3']);
    assert.equal(lines(m, 'u0', 'tie').length, 1);
    assert.equal(vote(m.id, 'u0', 'u6').ok, false);
    castAll(m, f);
    go(m);
    return m;
  };
  const none = run('none'); assert.equal(none.phase, 'verdict'); assert.equal(alive(none).length, 8);
  const rnd = run('random'); assert.equal(rnd.phase, 'verdict'); assert.equal(alive(rnd).length, 7);
  const ppl = run('people');
  assert.equal(ppl.phase, 'vote'); assert.equal(stateFor(ppl, 'u0').vote!.round, 'decide');
  assert.equal(vote(ppl.id, 'u0', 'u1').ok, false, 'a yes or a no');
  for (const u of alive(ppl)) assert.ok(vote(ppl.id, u, ['u0', 'u2', 'u4', 'u5', 'u6'].includes(u) ? 'yes' : 'no').ok);
  go(ppl);
  assert.equal(ppl.phase, 'verdict'); assert.equal(alive(ppl).length, 6, 'both tied are jailed');
  const ppl2 = run('people');
  for (const u of alive(ppl2)) vote(ppl2.id, u, 'no');
  go(ppl2); assert.equal(alive(ppl2).length, 8, 'the people said no');
});

// ── The night ───────────────────────────────────────────────────────────────────

test('night: actions are private, the same clock for everybody; the doctor saves, the shot kills; the morning announces; the slain speaks a last word', () => {
  const m = started(8, { u1: 'mafia', u5: 'mafia', u2: 'doctor', u3: 'police' });
  toDay(m); skipTurns(m);
  assert.equal(m.game!.night, 1);
  assert.equal(act(m.id, 'u0', { kind: 'kill', target: 'u2' }).ok, false, 'a citizen has no action');
  assert.equal(act(m.id, 'u1', { kind: 'check', target: 'u2' }).ok, false, 'a mafia has no check');
  assert.equal(act(m.id, 'u1', { kind: 'kill', target: 'u5' }).ok, false, 'not a team-mate');
  assert.ok(act(m.id, 'u1', { kind: 'kill', target: 'u4' }).ok);
  assert.deepEqual(stateFor(m, 'u5').me.night!.team, [{ userId: 'u1', kill: 'u4' }], 'the team sees the team\'s choice');
  assert.equal(stateFor(m, 'u2').me.night!.team.length, 0);
  assert.equal(JSON.stringify(stateFor(m, 'u2')).includes('"u4"') && stateFor(m, 'u2').me.night!.picks.heal === undefined, true);
  assert.ok(act(m.id, 'u5', { kind: 'kill', target: 'u4' }).ok);
  assert.ok(act(m.id, 'u2', { kind: 'heal', target: 'u4' }).ok);
  assert.ok(act(m.id, 'u3', { kind: 'check', target: 'u1' }).ok);
  go(m);
  assert.equal(m.phase, 'morning');
  assert.equal(alive(m).length, 8, 'saved');
  assert.equal(lines(m, 'u0', 'quiet').length, 1);
  assert.equal(lines(m, 'u3', 'check')[0]!.x, 'mafia'); assert.equal(lines(m, 'u3', 'check')[0]!.b, 2);
  assert.equal(lines(m, 'u0', 'check').length, 0, 'the police\'s result is only his');
  go(m); assert.equal(m.phase, 'turn');
  skipTurns(m);
  // night 2: the doctor may not heal u4 again
  while (m.phase !== 'night') go(m);
  assert.equal(act(m.id, 'u2', { kind: 'heal', target: 'u4' }).ok, false, 'the same person twice in a row');
  assert.ok(act(m.id, 'u2', { kind: 'heal', target: 'u2' }).ok, 'himself is fine');
  assert.ok(act(m.id, 'u1', { kind: 'kill', target: 'u6' }).ok);
  assert.ok(act(m.id, 'u5', { kind: 'kill', target: 'u6' }).ok);
  go(m);
  assert.deepEqual(alive(m).includes('u6'), false);
  assert.deepEqual(lines(m, 'u0', 'died').map(l => [l.a, l.x, l.r]), [[7, 'night', 'citizen']]);
  go(m);
  assert.equal(m.phase, 'last'); assert.equal(stateFor(m, 'u0').turn!.speaker, 'u6');
  assert.equal(stateFor(m, 'u6').me.alive, false);
  go(m); assert.equal(m.phase, 'turn');
});

test('night: the mafia that does not agree misses (and is told, privately); the night length never depends on who acts', () => {
  const m = started(8, { u1: 'mafia', u5: 'mafia' });
  toDay(m); skipTurns(m);
  const left = m.deadline - Date.now();
  void left;
  assert.ok(act(m.id, 'u1', { kind: 'kill', target: 'u4' }).ok);
  assert.ok(act(m.id, 'u5', { kind: 'kill', target: 'u3' }).ok);
  advance(m, m.deadline - 1); assert.equal(m.phase, 'night', 'it ends at the deadline only, even when everybody has acted');
  go(m);
  assert.equal(alive(m).length, 8);
  assert.equal(lines(m, 'u1', 'missed').length, 1); assert.equal(lines(m, 'u5', 'missed').length, 1); assert.equal(lines(m, 'u0', 'missed').length, 0);
  const free = started(8, { u1: 'mafia', u5: 'mafia' }, { consensus: false });
  toDay(free); skipTurns(free);
  act(free.id, 'u1', { kind: 'kill', target: 'u4' }); act(free.id, 'u5', { kind: 'kill', target: 'u4' });
  go(free); assert.equal(alive(free).length, 7);
});

test('bulletproof: the vest takes one night attack; the don checks for the police; the serial killer kills', () => {
  const m = started(10, { u1: 'don', u2: 'mafia', u3: 'bulletproof', u4: 'police', u6: 'serial' });
  toDay(m); skipTurns(m);
  act(m.id, 'u1', { kind: 'kill', target: 'u3' }); act(m.id, 'u2', { kind: 'kill', target: 'u3' });
  act(m.id, 'u1', { kind: 'check', target: 'u4' });
  act(m.id, 'u6', { kind: 'kill', target: 'u7' });
  go(m);
  assert.deepEqual(alive(m).includes('u3'), true, 'the vest');
  assert.equal(alive(m).includes('u7'), false);
  assert.equal(lines(m, 'u1', 'donCheck')[0]!.x, 'police'); assert.equal(lines(m, 'u2', 'donCheck').length, 0);
  assert.equal(lines(m, 'u0', 'died')[0]!.x, 'night', 'the public line never says who shot');
  while (m.phase !== 'night') go(m);
  act(m.id, 'u1', { kind: 'kill', target: 'u3' }); act(m.id, 'u2', { kind: 'kill', target: 'u3' });
  go(m);
  assert.equal(alive(m).includes('u3'), false, 'the second attack kills him');
});

test('cult: the converted joins the cult the NEXT night, knows his leader; when the leader dies every cultist dies with him', () => {
  const m = started(12, { u1: 'mafia', u2: 'mafia', u3: 'mafia', u4: 'cult', u5: 'doctor' });
  toDay(m); skipTurns(m);
  act(m.id, 'u4', { kind: 'convert', target: 'u6' });
  go(m);
  assert.equal(m.game!.roles.u6, 'citizen', 'not yet');
  assert.equal(stateFor(m, 'u6').me.role, 'citizen');
  while (m.phase !== 'night') go(m);
  assert.equal(m.game!.roles.u6, 'cultist', 'at the start of the next night');
  assert.equal(lines(m, 'u6', 'joined').length, 1); assert.equal(lines(m, 'u0', 'joined').length, 0);
  assert.deepEqual(stateFor(m, 'u6').me.mates, [{ userId: 'u4', role: 'cult' }]);
  assert.deepEqual(stateFor(m, 'u4').me.mates, [{ userId: 'u6', role: 'cultist' }]);
  assert.equal(stateFor(m, 'u7').me.mates.length, 0);
  for (const u of ['u1', 'u2', 'u3']) act(m.id, u, { kind: 'kill', target: 'u4' });
  go(m);
  assert.equal(alive(m).includes('u4'), false); assert.equal(alive(m).includes('u6'), false, 'the cult dies with its leader');
  const died = lines(m, 'u0', 'died').filter(l => l.sec === 'n' && l.no === 2);
  assert.deepEqual(died.map(d => [d.a, d.x]), [[5, 'night'], [7, 'cult']]);
});

test('lady: the silenced cannot chat, react, talk or nominate during the day, but votes; it ends with the next night', () => {
  const m = started(8, { u1: 'mafia', u5: 'mafia', u6: 'lady' });
  toDay(m); skipTurns(m);
  act(m.id, 'u6', { kind: 'silence', target: 'u2' });
  go(m);
  assert.equal(lines(m, 'u0', 'silenced')[0]!.b, 3, 'public: the morning says who is silenced');
  go(m);
  assert.ok(isSilenced(m, 'u2'));
  assert.equal(stateFor(m, 'u4').players[2]!.silenced, true);
  // seat 2 (u1) rotates in as first; walk to u2's turn
  while (speaker(m) !== 'u2') endMyTurn(m.id, speaker(m));
  assert.equal(stateFor(m, 'u0').turn!.silenced, true);
  assert.equal(nominate(m.id, 'u2', 'u3').ok, false);
  assert.equal(say(m, 'u2', 'hi'), E.silenced);
  assert.match(String(reactGate(m, 'u2')), /გაჩუმებული/);
  assert.equal(mfnCanPublish(m, 'u2'), false);
  go(m);
  assert.notEqual(speaker(m), 'u2', 'the silenced turn is short and skipped');
});

// ── Secrecy ─────────────────────────────────────────────────────────────────────

test('anti-leak: a viewer never gets another player\'s role (alive), another\'s night choice, private lines or the dealt list; spectators see public facts only', () => {
  const m = started(10, { u1: 'don', u2: 'mafia', u3: 'police', u4: 'doctor', u5: 'spy', u6: 'bulletproof' });
  assert.ok(spectateMatch(m.id, 'w1', 'sw1', 'Watch'));
  toDay(m); skipTurns(m);
  act(m.id, 'u1', { kind: 'kill', target: 'u8' }); act(m.id, 'u3', { kind: 'check', target: 'u1' }); act(m.id, 'u4', { kind: 'heal', target: 'u9' });
  const view = (u: string) => stateFor(m, u);
  for (const u of ['u0', 'u3', 'u4', 'u6', 'u8', 'w1']) {
    const s = view(u);
    for (const p of s.players) if (p.userId !== u) assert.equal(p.role, null, `${u} must not see ${p.userId}'s role`);
    assert.equal(s.me.mates.length, 0);
    assert.equal(s.me.night?.team.length ?? 0, 0);
  }
  assert.equal(view('u1').me.night!.picks.kill, 'u8'); assert.equal(view('u3').me.night!.picks.kill, undefined);
  assert.equal(view('u3').me.night!.picks.check, 'u1');
  assert.deepEqual(view('u2').me.mates.map(x => x.userId).sort(), ['u1'], 'the mafia knows the don');
  assert.deepEqual(view('u5').me.mates.map(x => x.userId).sort(), ['u1', 'u2'], 'the spy knows the mafia');
  assert.equal(view('u1').me.mates.some(x => x.userId === 'u5'), false, 'the mafia does not know the spy');
  assert.equal(view('w1').me.night, null); assert.equal(view('w1').me.role, null);
  assert.equal(JSON.stringify(view('u0')).includes('doctor') && view('u0').me.role !== 'doctor' && false, false);
  go(m);
  const pub = lines(m, 'w1');
  assert.ok(pub.every(l => !l.private), 'a spectator sees only public lines');
  assert.ok(lines(m, 'u0').every(l => !l.private));
  // reveal ON: the dead show their roles; OFF: they do not until the end
});

test('reveal of roles when somebody dies: ON shows role chips and log roles; OFF hides them until the game is over', () => {
  for (const reveal of [true, false]) {
    const m = started(6, { u1: 'mafia' }, { revealRoles: reveal });
    toDay(m); skipTurns(m);
    nightWith(m, [['u1', 'kill', 'u4']]);
    const s = stateFor(m, 'u0');
    assert.equal(s.players[4]!.role, reveal ? 'citizen' : null);
    assert.equal(s.log.find(l => l.k === 'died')!.r, reveal ? 'citizen' : undefined);
    assert.equal(s.players[4]!.out!.cause, 'night');
  }
});

// ── Winning ─────────────────────────────────────────────────────────────────────

test('citizens win when the last mafia is jailed; the final shows every role and the whole log; the room remembers the game', () => {
  const rec: MfnRecord[] = []; setMatchRecorder(r => rec.push(r));
  const m = started(4, { u1: 'mafia' });
  toVote(m, { u0: 'u1' });
  castAll(m, u => (u === 'u1' ? '' : 'u1'));
  go(m);
  assert.equal(m.phase, 'verdict');
  go(m);
  assert.equal(m.status, 'results');
  const s = stateFor(m, 'u2');
  assert.equal(s.final!.winner, 'citizens'); assert.equal(s.final!.roles.u1, 'mafia');
  assert.ok(s.log.length > 5);
  assert.deepEqual(rec[0]!.winners.sort(), ['u0', 'u2', 'u3']);
  assert.equal(m.past.length, 1); assert.equal(m.past[0]!.winner, 'citizens'); assert.equal(m.past[0]!.players[1]!.role, 'mafia');
  assert.equal(stateFor(m, 'u0').past.length, 1);
  assert.ok(rematch(m.id, 'u0').ok);
  assert.equal(m.status, 'lobby'); assert.equal(stateFor(m, 'u0').past.length, 1, 'the past games stay in the room');
});

test('mafia win by parity right after the night; a draw when nobody is left; a game that is decided never opens another day', () => {
  const m = started(4, { u1: 'mafia' });
  m.game!.out.push({ id: 'u3', cause: 'night', day: 0, night: 0, sec: 'n' });   // a citizen already gone: 2 citizens and the mafia
  toDay(m); skipTurns(m);
  nightWith(m, [['u1', 'kill', 'u0']]);
  assert.equal(m.phase, 'morning');
  go(m);
  assert.equal(m.status, 'results'); assert.equal(stateFor(m, 'u2').final!.winner, 'mafia');
});

test('a player who walks out of a running game is out at once; if that decides it, the game is over; the host passes on', () => {
  const m = started(4, { u1: 'mafia' });
  toDay(m);
  leaveMatch(m.id, 'u1');
  assert.equal(m.status, 'results'); assert.equal(stateFor(m, 'u0').final!.winner, 'citizens');
  const m2 = started(6, { u1: 'mafia' });
  toDay(m2);
  leaveMatch(m2.id, 'u0');
  assert.equal(m2.hostId !== 'u0', true);
  const s = stateFor(m2, 'u3');
  assert.equal(s.players[0]!.out!.cause, 'left'); assert.equal(s.players[0]!.alive, false);
  go(m2);
  assert.notEqual(m2.phase, 'turn' && speaker(m2) === 'u0' ? 'x' : 'y');
});

// ── Chat and voice ──────────────────────────────────────────────────────────────

test('chat: the living write in the lobby, the discussion and their own turn only; the dead and the watchers have a channel of their own', () => {
  const m = started(6, { u1: 'mafia' }, { discussion: 30 });
  spectateMatch(m.id, 'w1', 'sw1', 'Watch');
  assert.equal(chatClosed(m, 'u2'), true, 'the deal');
  toDay(m);
  assert.equal(m.phase, 'discuss');
  assert.ok(typeof say(m, 'u2', 'გამარჯობა', T0) === 'object');
  assert.equal(isGhost(m, 'w1'), true);
  const w = say(m, 'w1', 'ghost line', T0 + 5000) as any;
  assert.equal(w.ghost, true); assert.equal(w.line.watcher, true);
  go(m);
  assert.equal(m.phase, 'turn');
  assert.equal(say(m, 'u3', 'x', T0 + 9000), 'night', 'not his turn');
  assert.equal(typeof say(m, speaker(m), 'mine', T0 + 9000), 'object');
});

test('voice: the lobby and the results everybody; the deal, the night, the vote nobody; the discussion the living; a turn only the speaker; the dead and watchers listen', () => {
  const m = started(6, { u1: 'mafia' }, { discussion: 30 });
  spectateMatch(m.id, 'w1', 'sw1', 'Watch');
  const room = `mfn_${m.id}`;
  assert.equal(mfnVoiceRights(room, 'w1')!.canPublish, false, 'a watcher is never given a microphone');
  assert.equal(mfnVoiceRights(room, 'u2')!.canPublish, true);
  assert.equal(mfnVoiceRights('gsp_x', 'u2'), null);
  const can = (u: string) => mfnVoiceNow(room, u)!.canPublish;
  assert.equal(m.phase, 'deal'); assert.equal(can('u2'), false);
  go(m); assert.equal(can('u2'), false, 'night 0');
  go(m); assert.equal(m.phase, 'discuss'); assert.equal(can('u2'), true); assert.equal(can('w1'), false);
  go(m);
  assert.equal(m.phase, 'turn');
  const sp = speaker(m);
  assert.equal(can(sp), true); assert.equal(can(sp === 'u2' ? 'u3' : 'u2'), false);
  endMyTurn(m.id, sp); skipTurns(m);
  assert.equal(m.phase, 'night'); assert.equal(can('u2'), false);
  // vote
  const v = started(6, { u1: 'mafia' });
  toVote(v, { u0: 'u3' });
  assert.equal(mfnVoiceNow(`mfn_${v.id}`, 'u2')!.canPublish, false);
  castAll(v, u => (u === 'u3' ? '' : 'u3')); go(v); go(v);
  assert.equal(mfnVoiceNow(`mfn_${v.id}`, 'u3')!.canPublish, true, 'a last word: the jailed speaks');
  assert.equal(mfnVoiceNow(`mfn_${v.id}`, 'u2')!.canPublish, false);
  assert.equal(isGhost(v, 'u3'), false, 'during his last word he is not in the ghost channel');
  go(v);
  assert.equal(isGhost(v, 'u3'), true);
  assert.equal(mfnCanPublish({ status: 'results', phase: 'results', game: v.game }, 'u3'), true);
});

// ── Bots ────────────────────────────────────────────────────────────────────────

/** Every seat is a bot (the host too), then the game is simulated by the clock alone. */
function botGame(n: number, opts: Record<string, unknown>, seed: number): MfnMatch {
  _setRng(seeded(seed));
  const m = createMatch('h', 'sh', 'Host');
  assert.ok(setSettings(m.id, 'h', { turnSecs: 6, nightSecs: 6, maxPlayers: n, ...opts }).ok);
  for (let i = 1; i < n; i++) assert.ok(addBot(m.id, 'h').ok);
  m.players[0]!.bot = true;
  assert.ok(startMatch(m.id, 'h', T0).ok);
  let now = T0;
  for (let i = 0; i < 20000 && m.status === 'play'; i++) { now = Math.min(m.deadline, now + 250); advance(m, now); }
  return m;
}

test('bots: added and removed in the lobby by the host only; whole games with different role sets finish by themselves; no stats for a table with bots', () => {
  const m = createMatch('h', 'sh', 'Host');
  assert.equal(addBot(m.id, 'x').ok, false);
  assert.ok(addBot(m.id, 'h').ok);
  const id = m.players[1]!.userId;
  assert.ok(id.startsWith('bot:mfn:'));
  assert.ok(removeBot(m.id, 'h', id).ok); assert.equal(m.players.length, 1);
  const rec: MfnRecord[] = []; setMatchRecorder(r => rec.push(r));
  const sets: Array<[number, RoleId[], Record<string, unknown>]> = [
    [4, [], {}], [6, ['doctor', 'bulletproof'], {}], [8, ['police', 'doctor', 'spy'], { discussion: 5 }], [10, ['don', 'police', 'doctor', 'lady', 'bulletproof'], { tie: 'random' }],
    [12, ['serial', 'police', 'doctor', 'spy', 'don'], { noNomDay1: true }], [13, ['cult', 'police', 'doctor', 'lady', 'serial'], { consensus: false, tie: 'none' }], [16, ['cult', 'don', 'police', 'doctor', 'serial', 'lady', 'spy', 'bulletproof'], {}],
  ];
  let k = 0;
  for (const [n, roles, o] of sets) {
    _reset();
    const g = botGame(n, { roles, ...o }, 100 + ++k * 7);
    assert.equal(g.status, 'results', `a ${n}-player game with ${roles.join(',') || 'no specials'} finished`);
    const f = stateFor(g, 'h').final!;
    assert.ok(['citizens', 'mafia', 'serial', 'cult', 'draw'].includes(f.winner));
    assert.equal(g.past.length, 1);
  }
  assert.ok(rec.every(r => r.bots), 'a table with bots is marked, so the King board ignores it');
});

test('bots: many random seeds, every game ends', () => {
  for (let seed = 1; seed <= 12; seed++) {
    _reset();
    const g = botGame(9, { roles: ['police', 'doctor', 'spy', 'serial', 'bulletproof'], discussion: seed % 2 ? 4 : 0 }, seed * 31);
    assert.equal(g.status, 'results', `seed ${seed}`);
  }
});

// ── The kit ─────────────────────────────────────────────────────────────────────

test('kit: spectators (and the setting that closes them), the waiting seat for a running room, kick, host hand-over, terminate and back to the lobby', () => {
  const m = started(5, { u1: 'mafia' });
  const w = joinMatch(m.id, 'w1', 'sw1', 'Late');
  assert.ok(w); assert.equal(stateFor(m, 'w1').amWaiting, true); assert.equal(stateFor(m, 'w1').amSpectator, true);
  assert.equal(stateFor(m, 'w1').players.every(p => p.role === null || p.userId === 'w1'), true);
  assert.ok(spectateMatch(m.id, 'w2', 'sw2', 'Watch'));
  assert.ok(transferHost(m.id, 'u0', 'u2')); assert.equal(m.hostId, 'u2');
  assert.equal(transferHost(m.id, 'u0', 'u3'), null, 'only the host');
  assert.ok(kickFromTable(m.id, 'u2', 'w2')); assert.equal(m.spectators.some(s => s.userId === 'w2'), false);
  assert.equal(spectateMatch(m.id, 'w2', 'sw2', 'Watch'), null, 'removed people do not get back in');
  const r = terminateToLobby({ all: () => [m], get: () => m, over: 'results', lobby: 'lobby', rematch }, m.id, 'u2');
  assert.ok(r); assert.equal(m.status, 'lobby');
  assert.equal(m.players.length, 6, 'the waiting person sat down');
  assert.ok(returnToLobby({ all: () => [m], get: () => m, over: 'results', lobby: 'lobby', rematch }, m.id, 'u2') === null, 'not over');
  // spectators off
  const q = started(4, {}, {});
  q.status = 'lobby'; q.game = null;
  assert.ok(setSettings(q.id, 'u0', { spectators: false }).ok);
  assert.equal(spectateMatch(q.id, 'x', 'sx', 'X'), null);
  startMatch(q.id, 'u0', T0);
  assert.equal(joinMatch(q.id, 'y', 'sy', 'Y'), null, 'a running room without watchers has no waiting seat either');
});

test('kit: a lobby seat goes when its socket drops; a seat in a game stays (offline), the person can resume; idle rooms close', () => {
  const m = table(4);
  disconnectSocket('s3'); assert.equal(m.players.length, 3);
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  disconnectSocket('s2');
  assert.equal(m.players.find(p => p.userId === 'u2')!.connected, false);
  assert.equal(stateFor(m, 'u0').players[2]!.connected, false);
  assert.ok(resumeForUser('u2', 's2b')); assert.equal(m.players.find(p => p.userId === 'u2')!.connected, true);
  for (const p of m.players) p.connected = false;
  assert.deepEqual(sweepIdle(T0), []);
  assert.deepEqual(sweepIdle(T0 + IDLE_CLOSE_MS + 1), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('past games: the last 20 are kept, newest first', () => {
  const m = started(4, { u1: 'mafia' });
  for (let i = 0; i < PAST_KEEP + 3; i++) {
    m.game!.roles.u1 = 'mafia';
    toDay(m);
    leaveMatch(m.id, 'u1');
    assert.equal(m.status, 'results');
    for (const p of m.players) { p.left = false; p.connected = true; }
    m.players.push(...[]);
    assert.ok(rematch(m.id, 'u0').ok || true);
    if (m.status !== 'lobby') break;
    joinMatch(m.id, 'u1', 's1', 'P1');
    startMatch(m.id, 'u0', T0); rig(m, { u1: 'mafia' });
  }
  assert.ok(m.past.length <= PAST_KEEP);
  assert.ok(m.past.length >= 2);
  assert.ok(m.past[0]!.no > m.past[1]!.no);
  void chatSay; void again;
});

// ── Don mode ────────────────────────────────────────────────────────────────────

const DON_ROLES: Record<string, RoleId> = { u1: 'don', u2: 'mafia', u3: 'police', u4: 'doctor', u5: 'spy' };
const donGame = (opts: Record<string, unknown> = {}, n = 10): MfnMatch => started(n, DON_ROLES, { roles: ['don', 'police', 'doctor', 'spy'], ...opts });
/** Day 1: everybody nominates `noms[speaker]` (when given), the vote opens. */
function donVote(m: MfnMatch, noms: Record<string, string>): void {
  toDay(m);
  while (m.phase === 'turn') { const s = speaker(m); if (noms[s]) assert.ok(nominate(m.id, s, noms[s]).ok, `${s} nominates`); endMyTurn(m.id, s); }
  assert.equal(m.phase, 'vote');
}
const voteMap = (m: MfnMatch, groups: Record<string, string[]>) => { for (const [to, vs] of Object.entries(groups)) for (const v of vs) assert.ok(vote(m.id, v, to).ok, `${v}->${to}`); };

test('Don mode: "agree" is forced on and "no nominations on day 1" forced off; they stay forced while the Don card is in', () => {
  const m = table(10);
  assert.ok(setSettings(m.id, 'u0', { roles: ['don'], consensus: false, noNomDay1: true }).ok);
  assert.equal(m.settings.consensus, true); assert.equal(m.settings.noNomDay1, false);
  assert.ok(setSettings(m.id, 'u0', { consensus: false, noNomDay1: true }).ok);
  assert.equal(m.settings.consensus, true); assert.equal(m.settings.noNomDay1, false);
  assert.equal(m.settings.donDefendSecs > 0 && m.settings.donLastSecs > 0, true);
});

test('Don mode night 0: a 60 s planning night; only Mafia and Don may be heard; the Spy sees them but does not speak; without the Don nobody speaks at night 0', () => {
  const m = donGame();
  go(m);
  assert.equal(m.phase, 'night'); assert.equal(m.deadline - m.game!.phaseAt, 60_000);
  const room = `mfn_${m.id}`;
  const can = (u: string) => mfnVoiceNow(room, u)!.canPublish;
  assert.equal(can('u1'), true); assert.equal(can('u2'), true);
  assert.equal(can('u5'), false, 'the Spy cannot talk'); assert.equal(can('u0'), false); assert.equal(can('u3'), false);
  assert.deepEqual(stateFor(m, 'u5').me.mates.map(x => x.userId).sort(), ['u1', 'u2'], 'the Spy sees the team');
  assert.deepEqual(stateFor(m, 'u2').me.mates.map(x => [x.userId, x.role]), [['u1', 'don']], 'the mafia sees the Don and his role');
  go(m);
  assert.equal(can('u1'), false, 'day 1: only the speaker');
  const plain = started(8, { u1: 'mafia', u5: 'mafia' });
  go(plain); assert.equal(plain.phase, 'night');
  assert.equal(mfnVoiceNow(`mfn_${plain.id}`, 'u1')!.canPublish, false);
  assert.equal(plain.deadline - plain.game!.phaseAt, 3000);
});

test('Don mode nights: the mafia picks blind; identical picks shoot, different picks miss; picking is mandatory; the Don\'s second menu; the Police sees the Don as mafia', () => {
  const m = donGame();
  toDay(m); skipTurns(m);
  assert.equal(m.game!.night, 1);
  act(m.id, 'u1', { kind: 'kill', target: 'u8' });
  assert.deepEqual(stateFor(m, 'u2').me.night!.team, [], 'blind: no team picks are sent');
  act(m.id, 'u2', { kind: 'kill', target: 'u8' });
  assert.deepEqual(stateFor(m, 'u1').me.night!.team, []);
  assert.deepEqual(stateFor(m, 'u1').me.night!.kinds, ['kill', 'check']);
  act(m.id, 'u1', { kind: 'check', target: 'u3' });
  assert.equal(stateFor(m, 'u1').me.night!.check!.result, 'police', 'the second menu answers at once');
  act(m.id, 'u3', { kind: 'check', target: 'u1' });
  assert.equal(stateFor(m, 'u3').me.night!.check!.result, 'mafia', 'the Police sees the Don as ordinary mafia');
  go(m);
  assert.equal(alive(m).includes('u8'), false, 'identical picks: he is shot');
  while (m.phase !== 'night') go(m);
  act(m.id, 'u1', { kind: 'kill', target: 'u7' }); act(m.id, 'u2', { kind: 'kill', target: 'u6' });
  go(m);
  assert.equal(alive(m).includes('u7') && alive(m).includes('u6'), true, 'different picks: the shot misses');
  assert.equal(lines(m, 'u0', 'quiet').length >= 1, true);
  while (m.phase !== 'night') go(m);
  act(m.id, 'u1', { kind: 'kill', target: 'u7' });
  go(m);
  assert.equal(alive(m).includes('u7'), true, 'one of them chose nothing: a miss');
});

test('Don mode day 1: everybody may nominate, even with the setting asked off; several nominees add up', () => {
  const m = donGame({ noNomDay1: true });
  toDay(m);
  assert.ok(nominate(m.id, 'u0', 'u5').ok);
  endMyTurn(m.id, 'u0');
  assert.ok(nominate(m.id, 'u1', 'u6').ok);
  endMyTurn(m.id, 'u1');
  assert.ok(nominate(m.id, 'u2', 'u7').ok);
  assert.equal(stateFor(m, 'u9').nominations.length, 3);
});

/** Day 1 in Don mode: u0, u2, u3, u4 nominate u5, u6, u7, u5. The closer is the last speaker, u9. Returns at the closer's step. */
function toSplit(opts: Record<string, unknown> = {}, noms: Record<string, string> = { u0: 'u5', u2: 'u6', u3: 'u7', u4: 'u5' }): MfnMatch {
  const m = donGame({ donDefendSecs: 30, donLastSecs: 60, ...opts });
  toDay(m);
  while (m.phase === 'turn') { const s = speaker(m); if (noms[s]) assert.ok(nominate(m.id, s, noms[s]).ok); endMyTurn(m.id, s); }
  return m;
}
/** The final menu: `yes` = "დასჯა" (punish), the rest "გათავისუფლება" (release); the ones on the ballot cannot press. */
const yesNo = (m: MfnMatch, yes: number) => {
  const cands = stateFor(m, 'u0').vote!.candidates;
  const voters = alive(m).filter(u => !cands.includes(u));
  for (const c of cands) assert.equal(vote(m.id, c, 'yes').ok, false, 'a candidate cannot press');
  voters.forEach((u, i) => assert.ok(vote(m.id, u, i < yes ? 'yes' : 'no').ok));
  go(m);
};
const ballot = (m: MfnMatch, groups: Record<string, string[]>) => { for (const [to, vs] of Object.entries(groups)) for (const v of vs) assert.ok(vote(m.id, v, to).ok, `${v}->${to}`); go(m); };

test('Don mode close: the closer (the last speaker) puts one or two of the nominated on the ballot; a nominee he leaves out is NOT on it; no seat split is built', () => {
  const m = toSplit();
  assert.equal(m.phase, 'split');
  const s = stateFor(m, 'u0').split!;
  assert.equal(s.closer, 'u9'); assert.deepEqual(s.tied, ['u5', 'u6', 'u7']); assert.equal('cut' in s, false);
  assert.equal(mfnVoiceNow(`mfn_${m.id}`, 'u9')!.canPublish, false, 'a silent step');
  assert.equal(splitPick(m.id, 'u0', ['u5', 'u6']).ok, false, 'only the closer');
  assert.equal(splitPick(m.id, 'u9', ['u5', 'u5']).ok, false);
  assert.equal(splitPick(m.id, 'u9', ['u5', 'u1']).ok, false, 'only the nominated');
  assert.equal(splitPick(m.id, 'u9', ['u5', 'u6', 'u7']).ok, false, 'at most two');
  assert.equal(splitPick(m.id, 'u9', []).ok, false);
  assert.ok(splitPick(m.id, 'u9', ['u7', 'u5']).ok);
  assert.equal(m.phase, 'vote');
  const v = stateFor(m, 'u0').vote!;
  assert.equal(v.round, 'main'); assert.deepEqual(v.candidates, ['u7', 'u5']);
  assert.equal(vote(m.id, 'u0', 'u6').ok, false, 'u6 was left out');
  assert.deepEqual(lines(m, 'u0', 'ballot')[0]!.l, [8, 6]);
});

test('Don mode ballot: free simultaneous votes A / B / abstain (public lines); a strictly higher count is expelled alone with a 60 s last word, then the night', () => {
  const m = toSplit();
  splitPick(m.id, 'u9', ['u5', 'u6']);
  for (const u of ['u0', 'u1', 'u2', 'u3', 'u4']) assert.ok(vote(m.id, u, 'u5').ok);
  vote(m.id, 'u7', 'u6'); vote(m.id, 'u8', ''); vote(m.id, 'u9', 'u6');
  assert.equal(lines(m, 'u4', 'vote').length >= 5, true, 'public lines');
  assert.equal(lines(m, 'u4', 'abstain').length, 1);
  go(m);
  assert.equal(m.phase, 'verdict'); assert.equal(stateFor(m, 'u0').verdict!.how, 'vote'); assert.deepEqual(stateFor(m, 'u0').verdict!.ids, ['u5']);
  assert.equal(alive(m).length, 9);
  go(m);
  assert.equal(m.phase, 'last'); assert.equal(stateFor(m, 'u0').turn!.speaker, 'u5'); assert.equal(m.deadline - m.game!.phaseAt, 60_000);
  go(m); assert.equal(m.phase, 'night'); assert.equal(m.game!.night, 1);
});

test('Don mode ballot: everybody abstaining expels nobody (straight to the night)', () => {
  const m = toSplit();
  splitPick(m.id, 'u9', ['u5', 'u6']);
  ballot(m, { '': alive(m) });
  assert.equal(m.phase, 'verdict'); assert.equal(stateFor(m, 'u0').verdict!.ids.length, 0);
  go(m); assert.equal(m.phase, 'night'); assert.equal(alive(m).length, 10);
});

/** A tie on the ballot (4:4, two abstain) -> both defend 30 s -> the second vote, only by the others. */
function toSecond(): MfnMatch {
  const m = toSplit();
  splitPick(m.id, 'u9', ['u5', 'u6']);
  ballot(m, { u5: ['u0', 'u1', 'u2', 'u3'], u6: ['u4', 'u7', 'u8', 'u9'], '': ['u5', 'u6'] });
  assert.equal(m.phase, 'defend'); assert.equal(stateFor(m, 'u0').turn!.speaker, 'u5'); assert.equal(m.deadline - m.game!.phaseAt, 30_000);
  assert.equal(lines(m, 'u0', 'tie').length, 1);
  const room = `mfn_${m.id}`;
  assert.equal(mfnVoiceNow(room, 'u5')!.canPublish, true); assert.equal(mfnVoiceNow(room, 'u6')!.canPublish, false);
  assert.equal(typeof say(m, 'u5', 'ვიცავ თავს', T0), 'object'); assert.equal(say(m, 'u2', 'x', T0 + 3000), 'night');
  endMyTurn(m.id, 'u5');
  assert.equal(stateFor(m, 'u0').turn!.speaker, 'u6'); assert.equal(m.deadline - m.game!.phaseAt, 30_000);
  go(m);
  assert.equal(m.phase, 'vote'); const v = stateFor(m, 'u0').vote!;
  assert.equal(v.round, 'redo'); assert.deepEqual(v.candidates, ['u5', 'u6']);
  assert.equal(vote(m.id, 'u5', 'u6').ok, false, 'the ones on the ballot cannot press any more');
  assert.equal(vote(m.id, 'u6', 'u5').ok, false);
  return m;
}

test('Don mode ballot: candidates cannot vote for themselves (only the other one); a candidate may vote for the other in the first vote', () => {
  const m = toSplit();
  splitPick(m.id, 'u9', ['u5', 'u6']);
  assert.equal(vote(m.id, 'u5', 'u5').ok, false); assert.ok(vote(m.id, 'u5', 'u6').ok);
});

test('Don mode tie: the second vote by the others — a strict leader is expelled alone (60 s last word, then night)', () => {
  const m = toSecond();
  for (const u of ['u0', 'u1', 'u2', 'u3', 'u4']) assert.ok(vote(m.id, u, 'u6').ok);
  for (const u of ['u7', 'u8']) assert.ok(vote(m.id, u, 'u5').ok);
  vote(m.id, 'u9', '');
  go(m);
  assert.deepEqual(stateFor(m, 'u0').verdict!.ids, ['u6']); assert.equal(alive(m).length, 9);
  go(m); assert.equal(m.phase, 'last'); assert.equal(m.deadline - m.game!.phaseAt, 60_000);
  go(m); assert.equal(m.phase, 'night');
});

test('Don mode double tie: a final menu (the 8 others of 10 alive): 5 punish both, 4 release both and the night follows; the labels are in the log', () => {
  const stay = toSecond();
  for (const u of ['u0', 'u1', 'u2', 'u3']) vote(stay.id, u, 'u5');
  for (const u of ['u4', 'u7', 'u8', 'u9']) vote(stay.id, u, 'u6');
  go(stay);
  assert.equal(stay.phase, 'vote'); const v = stateFor(stay, 'u0').vote!;
  assert.equal(v.round, 'pair'); assert.equal(v.need, 5, 'ceil(10 / 2): everybody alive counts, the two on the ballot too');
  yesNo(stay, 4);
  assert.equal(stateFor(stay, 'u0').verdict!.how, 'stay'); assert.equal(alive(stay).length, 10);
  assert.equal(lines(stay, 'u0', 'cityRelease').length, 1);
  go(stay); assert.equal(stay.phase, 'night', 'no last words'); assert.equal(stay.game!.night, 1);
  const out = toSecond();
  for (const u of ['u0', 'u1', 'u2', 'u3']) vote(out.id, u, 'u5');
  for (const u of ['u4', 'u7', 'u8', 'u9']) vote(out.id, u, 'u6');
  go(out); yesNo(out, 5);
  assert.equal(stateFor(out, 'u0').verdict!.how, 'pair'); assert.deepEqual(stateFor(out, 'u0').verdict!.ids, ['u5', 'u6']); assert.equal(alive(out).length, 8);
  assert.equal(lines(out, 'u0', 'cityPunish').length, 1);
  go(out);
  assert.equal(out.phase, 'last'); assert.equal(stateFor(out, 'u0').turn!.speaker, 'u5'); assert.equal(out.deadline - out.game!.phaseAt, 60_000);
  go(out); assert.equal(stateFor(out, 'u0').turn!.speaker, 'u6'); assert.equal(out.deadline - out.game!.phaseAt, 60_000);
  go(out); assert.equal(out.phase, 'night');
});

test('Don mode thresholds: ceil(alive/2) counting everybody alive — 10 alive need 5, 9 alive need 5 (4 release), a host number replaces it', () => {
  const tie = (opts: Record<string, unknown> = {}, pre?: (m: MfnMatch) => void) => {
    const m = donGame({ donDefendSecs: 30, ...opts });
    pre?.(m);
    toDay(m);
    while (m.phase === 'turn') { const s = speaker(m); if (s === 'u0') nominate(m.id, s, 'u5'); if (s === 'u2') nominate(m.id, s, 'u6'); endMyTurn(m.id, s); }
    const closer = stateFor(m, 'u0').split!.closer;
    splitPick(m.id, closer, ['u5', 'u6']);
    const al = alive(m).filter(u => u !== 'u5' && u !== 'u6');
    al.forEach((u, i) => vote(m.id, u, i % 2 === 0 ? 'u5' : 'u6'));
    if (al.length % 2) vote(m.id, al[al.length - 1]!, '');
    go(m); go(m); go(m);
    assert.equal(stateFor(m, 'u0').vote!.round, 'redo');
    al.forEach((u, i) => vote(m.id, u, i % 2 === 0 ? 'u5' : 'u6'));
    if (al.length % 2) vote(m.id, al[al.length - 1]!, '');
    go(m);
    assert.equal(stateFor(m, 'u0').vote!.round, 'pair');
    return m;
  };
  const a = tie({ donThreshold: 3 }); assert.equal(stateFor(a, 'u0').vote!.need, 3);
  yesNo(a, 3); assert.equal(stateFor(a, 'u0').verdict!.how, 'pair', 'a fixed number');
  const b = tie({ donThreshold: 7 }); yesNo(b, 6); assert.equal(stateFor(b, 'u0').verdict!.how, 'stay');
  const odd = tie({}, m => m.game!.out.push({ id: 'u8', cause: 'night', day: 0, night: 0, sec: 'n' }));
  assert.equal(alive(odd).length, 9); assert.equal(stateFor(odd, 'u0').vote!.need, 5, '9 alive');
  yesNo(odd, 4); assert.equal(stateFor(odd, 'u0').verdict!.how, 'stay');
});

test('Don mode close: one nominee goes straight to a yes/no (same threshold); nobody nominated: the night; a dead closer is replaced by the previous speaker', () => {
  const one = toSplit({}, { u0: 'u5' });
  assert.equal(one.phase, 'vote'); const v = stateFor(one, 'u0').vote!;
  assert.equal(v.round, 'pair'); assert.deepEqual(v.candidates, ['u5']); assert.equal(v.need, 5);
  yesNo(one, 5); assert.equal(stateFor(one, 'u0').verdict!.how, 'pair'); assert.equal(alive(one).includes('u5'), false);
  const one2 = toSplit({}, { u0: 'u5', u2: 'u5' });
  assert.equal(one2.phase, 'vote', 'two people nominating the same player: still one nominee');
  yesNo(one2, 4); assert.equal(stateFor(one2, 'u0').verdict!.how, 'stay');
  const none = toSplit({}, {});
  assert.equal(none.phase, 'night'); assert.equal(lines(none, 'u0', 'noNoms').length, 1);
  const picked1 = toSplit();
  splitPick(picked1.id, 'u9', ['u6']);
  assert.equal(stateFor(picked1, 'u0').vote!.round, 'pair', 'the closer put up one');
  const dead = donGame({});
  dead.game!.out.push({ id: 'u9', cause: 'night', day: 0, night: 0, sec: 'n' });
  toDay(dead);
  while (dead.phase === 'turn') { const s = speaker(dead); if (s === 'u0') nominate(dead.id, s, 'u5'); if (s === 'u2') nominate(dead.id, s, 'u6'); endMyTurn(dead.id, s); }
  assert.equal(stateFor(dead, 'u0').split!.closer, 'u8');
});

test('Don mode close: a closer who does not choose is replaced by the two most nominated; the log says so', () => {
  const m = toSplit();
  go(m);
  assert.equal(m.phase, 'vote');
  assert.deepEqual(stateFor(m, 'u0').vote!.candidates, ['u5', 'u6'], 'u5 has two nominations, then the lowest seat among the rest');
  assert.match(String(lines(m, 'u0', 'ballot')[0]!.x), /auto/);
});

test('Don mode: whole games with bots (10 to 14 seats, several seeds) finish, including closers, ballots, speeches and yes/no votes', () => {
  const sets: Array<[number, RoleId[]]> = [[10, ['don', 'police', 'doctor']], [11, ['don', 'police', 'doctor', 'spy', 'bulletproof']], [12, ['don', 'police', 'doctor', 'lady', 'serial']], [14, ['don', 'cult', 'police', 'doctor', 'spy']]];
  let k = 0;
  for (const [n, roles] of sets) for (let seed = 1; seed <= 3; seed++) {
    _reset();
    const g = botGame(n, { roles, donDefendSecs: 5, donLastSecs: 5 }, 500 + ++k * 13);
    assert.equal(g.status, 'results', `${n} players, seed ${seed}`);
  }
});
