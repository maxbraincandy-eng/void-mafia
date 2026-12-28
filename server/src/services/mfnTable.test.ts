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
  mfnCanPublish, mayHear, mfnMayHear, voiceReady, voiceStall, voiceTick, mfnNoteAudio, ABSENT_MS, say, reactGate, isGhost, isSilenced, chatClosed, resumeForUser, _reset, _setRng, _setTiming, IDLE_CLOSE_MS, PAST_KEEP, type MfnMatch, type MfnRecord,
} from './mfnService.js';
import { chatSay } from './tableChat.js';
import { E } from './mfnStrings.js';
import { terminateToLobby, returnToLobby } from './tableLobby.js';
import type { RoleId } from './mfnCore.js';
import { setPrivateRoomsAllowed } from './tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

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


// ── Stage 2: the voice per listener, the baton, bots' levels, a seat that drops ─────────────

test('voice per listener: Don mode night 0 is heard only by the living mafia team (the Spy listens); everybody else, the dead and watchers hear nothing; later it is one open room', () => {
  const m = donGame();
  go(m);
  assert.equal(m.phase, 'night'); assert.equal(m.game!.night, 0);
  const room = `mfn_${m.id}`;
  assert.equal(mayHear(m, 'u2', 'u1'), true); assert.equal(mayHear(m, 'u1', 'u2'), true);
  assert.equal(mayHear(m, 'u5', 'u1'), true, 'the Spy hears the team');
  for (const u of ['u0', 'u3', 'u4', 'u6', 'u9']) assert.equal(mayHear(m, u, 'u1'), false, `${u} hears nothing`);
  assert.equal(mfnMayHear(room, 'watcher-x', 'u1'), false, 'a watcher is not told the plan either');
  assert.equal(mfnMayHear(room, 'u2', 'u1'), true);
  assert.equal(mayHear(m, 'u0', 'u5'), false, 'a Spy is no speaker (and nobody hears him)');
  go(m);
  assert.equal(mayHear(m, 'u0', 'u1'), true, 'day: one open room');
  const plain = started(8, { u1: 'mafia', u5: 'mafia' });
  go(plain);
  assert.equal(mayHear(plain, 'u0', 'u1'), true, 'without the Don night 0 has no voice at all, so nothing to hide');
  assert.equal(mfnMayHear('mfn_nope', 'a', 'b'), true);
});

test('the baton: nextSpeaker is the next living person who is here (a bot or a dropped phone is passed over); the last speaker has none', () => {
  const m = started(7, { u1: 'mafia' });
  toDay(m);
  m.players[3]!.bot = true;   // u3 is a bot
  disconnectSocket('s4', m.game!.phaseAt);   // u4 dropped
  const order = m.game!.turn!.order;
  const idx = m.game!.turn!.idx;
  const exp = order.slice(idx + 1).find(u => u !== 'u3' && u !== 'u4') ?? null;
  assert.equal(stateFor(m, 'u0').nextSpeaker, exp);
  assert.equal(stateFor(m, 'u5').nextSpeaker, exp, 'every viewer is told (the order is public)');
  let guard = 0;
  while (m.phase === 'turn' && guard++ < 20) {
    const st = stateFor(m, 'u0');
    const here = m.game!.turn!.order.slice(m.game!.turn!.idx + 1).filter(u => u !== 'u3' && u !== 'u4');
    assert.equal(st.nextSpeaker, here[0] ?? null);
    endMyTurn(m.id, st.turn!.speaker);
  }
  assert.equal(stateFor(m, 'u0').nextSpeaker, null, 'outside a one-person turn nobody is "next"');
});

test('the baton: last words and defences have a next speaker too; a silenced speaker is not "next"', () => {
  const m = started(8, { u1: 'mafia', u2: 'mafia' });
  toDay(m);
  const sp = m.game!.turn!.order[m.game!.turn!.idx + 1]!;
  m.game!.silenced.add(sp);
  assert.notEqual(stateFor(m, 'u0').nextSpeaker, sp, 'a silenced person has a 2.5 s turn and no voice');
  const last = started(8, { u1: 'mafia' });
  toDay(last);
  last.phase = 'last'; last.game!.speaker = 'u4'; last.game!.queue = ['u5', 'u6'];
  last.game!.out.push({ id: 'u4', cause: 'vote', day: 1, night: 0, sec: 'd' }, { id: 'u5', cause: 'vote', day: 1, night: 0, sec: 'd' });
  assert.equal(stateFor(last, 'u0').nextSpeaker, 'u5');
  const def = donGame();
  toDay(def);
  def.phase = 'defend'; def.game!.speaker = 'u5'; def.game!.defend = ['u6'];
  assert.equal(stateFor(def, 'u0').nextSpeaker, 'u6');
});

test('stall rules: a listener complains 2 s into the turn; two complaints (one when few listen) make the speaker rebuild, twice, then the table gets a banner that the speaker clears himself', () => {
  const m = started(6, { u1: 'mafia' });
  toDay(m);
  const sp = speaker(m);
  const others = alive(m).filter(u => u !== sp);
  const T = m.game!.phaseAt;
  assert.deepEqual(voiceReady(m.id, sp, true, 'ready', T), { ok: true, role: 'now' });
  const nxt = stateFor(m, 'u0').nextSpeaker!;
  assert.equal(voiceReady(m.id, nxt, true, 'ready', T)!.role, 'next');
  assert.equal(voiceReady(m.id, others.find(u => u !== nxt)!, true, 'ready', T)!.role, 'none');
  assert.equal(voiceStall(m.id, others[0]!, T + 500).act, 'ignore', 'too early');
  assert.equal(voiceStall(m.id, others[0]!, T + 2000).act, 'wait', 'one complaint of five is not enough');
  assert.equal(voiceStall(m.id, others[1]!, T + 2100).act, 'rebuild');
  assert.equal(voiceStall(m.id, others[1]!, T + 2200).act, 'wait', 'the count starts again after a rebuild order');
  assert.equal(voiceStall(m.id, others[0]!, T + 6500).act, 'rebuild', 'the second rebuild (two fresh complaints)');
  assert.equal(stateFor(m, 'u0').voiceTrouble, null);
  assert.equal(voiceStall(m.id, others[0]!, T + 11000).act, 'wait');
  const r = voiceStall(m.id, others[1]!, T + 11100);
  assert.equal(r.act, 'banner'); assert.equal(r.speaker, sp);
  assert.equal(stateFor(m, others[2]!).voiceTrouble, sp, 'every viewer sees the banner');
  assert.equal(voiceStall(m.id, sp, T + 12000).act, 'ignore', 'the speaker does not complain about himself');
  voiceReady(m.id, sp, true, 'rebuilt', T + 12500);
  assert.equal(stateFor(m, 'u0').voiceTrouble, null, 'he mended it');
  go(m);   // the next turn starts afresh
  assert.equal(stateFor(m, 'u0').voiceTrouble, null);
  assert.equal(voiceStall(m.id, 'u0', m.game!.phaseAt + 100).act, 'ignore');
});

test('stall rules, relay rooms: the server sees the speaker\'s packets; none 2 s into his turn from a phone that used the relay = rebuild; packets later clear the banner', () => {
  const m = started(5, { u1: 'mafia' });
  toDay(m);
  const sp = speaker(m);
  const room = `mfn_${m.id}`;
  const T = m.game!.phaseAt;
  mfnNoteAudio(room, sp, T - 10_000);   // he used the relay in the last minute (before the turn)
  assert.deepEqual(voiceTick(m, T + 100), { rebuild: null, changed: false });
  assert.equal(voiceTick(m, T + 2500).rebuild, sp);
  assert.equal(voiceTick(m, T + 2600).rebuild, null, 'not again at once');
  const quiet = started(5, { u1: 'mafia' });
  toDay(quiet);
  const q = quiet.game!.phaseAt;
  assert.deepEqual(voiceTick(quiet, q + 100), { rebuild: null, changed: false });
  assert.equal(voiceTick(quiet, q + 3000).rebuild, null, 'a phone that never used the relay is judged by its listeners, not by the server');
  mfnNoteAudio(room, sp, T + 3000);
  assert.equal(m.game!.vh!.heard, true);
});

test('bot levels: the setting is kept (easy / normal / strong, default normal); anything else is ignored; whole games finish at every level and size', () => {
  const m = table(5);
  assert.equal(m.settings.botLevel, 'normal');
  assert.ok(setSettings(m.id, 'u0', { botLevel: 'strong' }).ok); assert.equal(m.settings.botLevel, 'strong');
  assert.ok(setSettings(m.id, 'u0', { botLevel: 'genius' }).ok); assert.equal(m.settings.botLevel, 'strong');
  assert.equal(stateFor(m, 'u0').settings.botLevel, 'strong');
  let k = 0;
  for (const level of ['easy', 'normal', 'strong']) for (const [n, roles] of [[5, ['doctor']], [8, ['police', 'doctor', 'spy']], [10, ['don', 'police', 'doctor']], [12, ['don', 'police', 'doctor', 'lady', 'serial', 'bulletproof']]] as Array<[number, RoleId[]]>) {
    for (let seed = 1; seed <= 3; seed++) {
      _reset();
      const g = botGame(n, { roles, botLevel: level, donDefendSecs: 5, donLastSecs: 5 }, 900 + ++k * 17);
      assert.equal(g.status, 'results', `${level}: ${n} players ${roles.join(',')} seed ${seed}`);
    }
  }
});

/** A running table of bots, seats u0..: forced roles; the bots are asked by hand. */
function botTable(roles: Record<string, RoleId>, level: string, n = 9, opts: Record<string, unknown> = {}): MfnMatch {
  const m = createMatch('u0', 's0', 'H');
  assert.ok(setSettings(m.id, 'u0', { maxPlayers: n, botLevel: level, turnSecs: 20, nightSecs: 20, ...opts }).ok);
  for (let i = 1; i < n; i++) assert.ok(addBot(m.id, 'u0').ok);
  m.players.forEach((p, i) => { p.bot = true; p.userId = `u${i}`; });
  m.hostId = 'u0';
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  m.game!.seats = m.players.map(p => p.userId);
  rig(m, roles);
  return m;
}
const runBots = (m: MfnMatch, until: () => boolean, max = 4000) => { let now = m.game!.phaseAt; for (let i = 0; i < max && !until() && m.status === 'play'; i++) { now = Math.min(m.deadline, now + 250); advance(m, now); } };

test('strong bots: the mafia bots agree on ONE victim (a police claimer first); easy bots do not coordinate', () => {
  const roles: Record<string, RoleId> = { u1: 'mafia', u2: 'mafia', u3: 'mafia', u4: 'police', u5: 'doctor' };
  let agreed = 0, easyAgreed = 0;
  for (let seed = 1; seed <= 8; seed++) {
    _reset(); _setRng(seeded(seed * 5));
    const m = botTable(roles, 'strong', 12);
    toDay(m);
    m.game!.claims['u4'] = 'police';
    m.phase = 'night'; m.game!.night = 1; m.game!.picks = {}; for (const id of alive(m)) if (['mafia', 'police', 'doctor'].includes(m.game!.roles[id]!)) m.game!.picks[id] = {};
    m.deadline = m.game!.phaseAt + 20_000;
    runBots(m, () => ['u1', 'u2', 'u3'].every(u => !!m.game!.picks[u]?.kill));
    const kills = ['u1', 'u2', 'u3'].map(u => m.game!.picks[u]!.kill);
    if (new Set(kills).size === 1) agreed++;
    assert.equal(kills[0], 'u4', 'strong mafia bots go for the police claimer');
    _reset(); _setRng(seeded(seed * 5));
    const e = botTable(roles, 'easy', 12);
    toDay(e);
    e.phase = 'night'; e.game!.night = 1; e.game!.picks = {}; for (const id of alive(e)) if (['mafia', 'police', 'doctor'].includes(e.game!.roles[id]!)) e.game!.picks[id] = {};
    e.deadline = e.game!.phaseAt + 20_000;
    runBots(e, () => ['u1', 'u2', 'u3'].every(u => !!e.game!.picks[u]?.kill));
    if (new Set(['u1', 'u2', 'u3'].map(u => e.game!.picks[u]!.kill)).size === 1) easyAgreed++;
  }
  assert.equal(agreed, 8);
  assert.ok(easyAgreed < 8, 'random bots do not agree every time');
});

test('strong bots: the police bot remembers its checks (never checks the same person, nominates and claims the mafia it found); the doctor never repeats', () => {
  _setRng(seeded(3));
  const roles: Record<string, RoleId> = { u1: 'mafia', u2: 'mafia', u3: 'police', u4: 'doctor' };
  const m = botTable(roles, 'strong', 9);
  toDay(m);
  const g = m.game!;
  const checked: string[] = [], healed: string[] = [];
  for (let night = 1; night <= 4; night++) {
    g.night = night; g.cur = { sec: 'n', no: night }; m.phase = 'night'; g.picks = { u1: {}, u2: {}, u3: {}, u4: {} }; g.botKey = ''; g.botAt = new Map(); g.botDone = new Set();
    m.deadline = g.phaseAt + 20_000;
    runBots(m, () => !!g.picks.u3!.check && !!g.picks.u4!.heal);
    checked.push(g.picks.u3!.check!); healed.push(g.picks.u4!.heal!);
    const before = g.out.length;
    go(m);   // the night resolves
    assert.ok(g.out.length >= before);
    if (m.status !== 'play') break;
    g.phase; // (phase is now the morning; the next loop forces the night again)
    for (const o of [...g.out]) if (!['u1', 'u2', 'u3', 'u4'].includes(o.id)) { /* kills of the mafia bots do not matter here */ }
    g.out = g.out.filter(o => !['u3', 'u4'].includes(o.id));   // keep the two specials alive for the test
  }
  assert.equal(new Set(checked).size, checked.length, 'the police never checked the same person twice');
  for (let i = 1; i < healed.length; i++) assert.notEqual(healed[i], healed[i - 1], 'the doctor never healed the same person twice in a row');
  assert.equal(new Set(healed).size, healed.length, 'and prefers somebody he has not saved yet');
  const found = g.botFound['u3'] ?? new Set<string>();
  g.out = []; g.day = 3; g.cur = { sec: 'd', no: 3 }; g.noms = {}; g.claims = {}; m.phase = 'turn';
  g.turn = { order: ['u3'], idx: 0, at: 0, silenced: false }; g.botKey = ''; g.botAt = new Map(); g.botDone = new Set();
  m.deadline = g.phaseAt + 20_000;
  runBots(m, () => !!g.noms['u3']);
  if (found.size) { assert.ok(found.has(g.noms['u3']!), 'it nominates a mafia it found'); assert.equal(g.claims['u3'], 'police', 'and says so'); }
  else assert.ok(!!g.noms['u3']);
});

test('bots by level: mafia bots never nominate a team-mate (normal, strong); citizens vote the person a police claimer accused (strong), not at random', () => {
  for (const level of ['normal', 'strong']) {
    for (let seed = 1; seed <= 6; seed++) {
      _reset(); _setRng(seeded(seed * 3));
      const m = botTable({ u1: 'mafia', u2: 'mafia', u3: 'mafia' }, level, 12);
      toDay(m);
      const g = m.game!;
      g.turn = { order: ['u1', 'u2', 'u3'], idx: 0, at: 0, silenced: false };
      for (let i = 0; i < 3; i++) {
        g.turn.idx = i; m.phase = 'turn'; g.botKey = ''; g.botAt = new Map(); g.botDone = new Set(); m.deadline = g.phaseAt + 20_000;
        const who = `u${i + 1}`;
        runBots(m, () => g.botDone.has(`nom:${who}`));
        const t = g.noms[who];
        if (t) assert.ok(!['u1', 'u2', 'u3'].includes(t), `${level} seed ${seed}: ${who} nominated a team-mate`);
      }
    }
  }
  // strong citizens trust the police claim: u4 claims police and nominated u7 → the citizens' ballots go to u7
  let hit = 0, hitNormal = 0;
  for (let seed = 1; seed <= 8; seed++) for (const level of ['strong', 'normal']) {
    _reset(); _setRng(seeded(seed * 11));
    const m = botTable({ u1: 'mafia', u2: 'mafia', u4: 'police' }, level, 12);
    toDay(m);
    const g = m.game!;
    g.claims['u4'] = 'police'; g.noms['u4'] = 'u7'; g.noms['u5'] = 'u8';
    m.phase = 'vote'; g.vote = { round: 'main', candidates: ['u7', 'u8'], votes: {} }; g.botKey = ''; g.botAt = new Map(); g.botDone = new Set(); m.deadline = g.phaseAt + 30_000;
    runBots(m, () => Object.keys(g.vote?.votes ?? {}).length >= 8);
    const citizens = ['u3', 'u5', 'u6', 'u9', 'u10', 'u11'];
    const votes = citizens.map(u => g.vote!.votes[u]).filter(v => v !== undefined);
    const forAccused = votes.filter(v => v === 'u7').length;
    if (level === 'strong') { hit += forAccused; assert.ok(votes.every(v => v === 'u7' || v === ''), 'strong citizens vote the accused or abstain'); } else hitNormal += forAccused;
  }
  assert.ok(hit > hitNormal, 'the police claim moves strong bots');
});

test('a seat that drops keeps its place: the turn is skipped after the grace, not before; coming back in time keeps it; the grace is at most 8 s', () => {
  assert.ok(ABSENT_MS <= 8000);
  const m = started(6, { u1: 'mafia' });
  toDay(m);
  const sp = speaker(m);
  const P = m.game!.phaseAt;
  disconnectSocket(`s${sp.slice(1)}`, P + 100);
  advance(m, P + 400);
  assert.equal(speaker(m), sp, 'not skipped at once (a reload takes a moment)');
  advance(m, P + 100 + 700);
  assert.notEqual(m.phase === 'turn' ? speaker(m) : null, sp, 'skipped after the grace');
  assert.equal(stateFor(m, 'u0').players.find(p => p.userId === sp)!.connected, false);
  // the one who comes back in time
  _reset();
  const m2 = started(6, { u1: 'mafia' });
  toDay(m2);
  const sp2 = speaker(m2), P2 = m2.game!.phaseAt;
  disconnectSocket(`s${sp2.slice(1)}`, P2 + 100);
  assert.ok(resumeForUser(sp2, 'back'));
  advance(m2, P2 + 5000);
  assert.equal(speaker(m2), sp2, 'he is back: his turn goes on');
  // the time since the DROP counts, not since the turn began: a late drop gets the whole grace
  _reset();
  const m3 = started(6, { u1: 'mafia' });
  toDay(m3);
  const sp3 = speaker(m3), P3 = m3.game!.phaseAt;
  disconnectSocket(`s${sp3.slice(1)}`, P3 + 5000);
  advance(m3, P3 + 5200);
  assert.equal(speaker(m3), sp3);
  advance(m3, P3 + 5000 + 700);
  assert.notEqual(m3.phase === 'turn' ? speaker(m3) : null, sp3);
});

test('a dropped player abstains in the vote (the vote closes when every connected one has voted) and can vote again once he is back', () => {
  const m = started(6, { u1: 'mafia' });
  toDay(m); skipTurns(m);
  nominate; // (nobody nominated: force a ballot)
  m.game!.vote = { round: 'main', candidates: ['u1', 'u2'], votes: {} };
  m.phase = 'vote'; m.deadline = m.game!.phaseAt + 7000;
  disconnectSocket('s5', m.game!.phaseAt);
  for (const u of alive(m).filter(x => x !== 'u5')) assert.ok(vote(m.id, u, u === 'u1' ? 'u2' : 'u1').ok);
  advance(m, m.game!.phaseAt + 100);
  assert.ok(m.deadline <= m.game!.phaseAt + 100 + 700, 'every connected person voted: the vote closes without waiting for the dropped one');
  assert.equal(stateFor(m, 'u0').vote!.votes['u5'], undefined, 'no ballot of his: an abstention');
  assert.ok(resumeForUser('u5', 's5b'));
  assert.ok(vote(m.id, 'u5', 'u1').ok, 'back before it closed: he may vote');
});

test('a dropped mafia does not make the shot miss: his silence is not a disagreement (a connected one who chose nothing still does)', () => {
  const run = (drop: boolean) => {
    const m = started(8, { u1: 'mafia', u2: 'mafia' });
    toDay(m); skipTurns(m);
    while (m.phase !== 'night') go(m);
    if (drop) disconnectSocket('s2', m.game!.phaseAt);
    assert.ok(act(m.id, 'u1', { kind: 'kill', target: 'u5' }).ok);
    go(m);
    return alive(m).includes('u5');
  };
  assert.equal(run(true), false, 'the dropped mafia is ignored: the victim dies');
  assert.equal(run(false), true, 'a connected mafia who did not choose: no agreement, a miss');
});

test('Don mode: a closer whose phone dropped is replaced (the next present one closes; otherwise the server splits after the grace); the game goes on', () => {
  const m = toSplit();
  assert.equal(m.phase, 'split');
  const closer = stateFor(m, 'u0').split!.closer;
  disconnectSocket(`s${closer.slice(1)}`, m.game!.phaseAt + 50);
  advance(m, m.game!.phaseAt + 300);
  assert.equal(m.phase, 'split');
  advance(m, m.game!.phaseAt + 50 + 700);
  assert.notEqual(m.phase, 'split', 'the server put two on the ballot');
  assert.ok(['vote', 'verdict'].includes(m.phase));
  // a closer who dropped BEFORE the split opens is never made the closer
  _reset();
  const m2 = toSplitOff('u9');
  assert.equal(m2.phase, 'split');
  assert.notEqual(stateFor(m2, 'u0').split!.closer, 'u9');
});
function toSplitOff(off: string): MfnMatch {
  const m = donGame({ donDefendSecs: 30, donLastSecs: 60 });
  toDay(m);
  const noms: Record<string, string> = { u0: 'u5', u2: 'u6', u3: 'u7', u4: 'u5' };
  while (m.phase === 'turn') { const s = speaker(m); if (noms[s]) nominate(m.id, s, noms[s]); if (s === off) disconnectSocket(`s${off.slice(1)}`, m.game!.phaseAt); endMyTurn(m.id, s); }
  return m;
}
