/**
 * Classic Mafia rules: who wins, and how a night resolves and locks.
 *
 *   npx tsx --test src/services/mafiaRules.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { createRoom, addPlayer, toPublicRoom, rematchRoom, isEjectedId, getPlayerByProfile } from './roomService.js';
import {
  startGame, setPhase, advancePhase, checkWin, isWinner, resolveNight, submitNightAction, skipNight, submitVote,
  resolveVotes, allNightActionsSubmitted, nightCanEndEarly, takeInvestigations, getTrackResult, buildGameOverResult,
  submitMafiaKillVote, allMafiaKillVotesSubmitted, submitDonCheck, ejectPlayer, SHERIFF_STEP_SECONDS,
} from './gameService.js';
import { getTeam } from './roleService.js';
import { classicTies } from './classicTie.js';
import type { Room, Player, RoleKey } from '../types/index.js';

let n = 0;
function table(roles: RoleKey[], day = 2): { room: Room; p: Player[] } {
  const room = createRoom(`r${++n}`, 'P0', null);
  const p: Player[] = [room.players.get(room.hostId)!];
  for (let i = 1; i < roles.length; i++) p.push(addPlayer(room, `r${n}-${i}`, `P${i}`, null));
  p.forEach((pl, i) => { pl.role = roles[i]!; pl.team = getTeam(roles[i]!); pl.isAlive = true; pl.isSpectator = false; });
  room.settings.dynamicEvents = { ...room.settings.dynamicEvents, enabled: false };
  room.phase = 'night'; room.day = day; room.nightActions = new Map();
  return { room, p };
}

/** The winner with only these roles alive, as judged at the start of a night. */
function verdict(roles: RoleKey[], phase: Room['phase'] = 'voting'): { winner: string | null; who: RoleKey[] } {
  const { room, p } = table(roles);
  room.phase = phase;
  checkWin(room);
  return { winner: room.winner, who: p.filter(x => isWinner(room, x)).map(x => x.role!).sort() };
}

// ── Win conditions ──────────────────────────────────────────────────────────

const MATRIX: [string, RoleKey[], string | null, RoleKey[]?][] = [
  // town wins only when the mafia AND the solo killers are gone
  ['town alone', ['citizen', 'sheriff'], 'town'],
  ['all mafia dead, maniac alive', ['maniac', 'citizen', 'citizen', 'doctor'], null],
  ['all mafia dead, arsonist alive', ['arsonist', 'citizen', 'citizen'], null],
  ['all mafia dead, jester alive', ['jester', 'citizen', 'citizen'], 'town', ['citizen', 'citizen']],
  // mafia parity does not end the game while a solo killer lives
  ['mafia + maniac + citizen', ['mafia', 'maniac', 'citizen'], null],
  ['two mafia + maniac', ['mafia', 'mafia', 'maniac'], null],
  ['mafia + maniac, one against one (both can still kill)', ['mafia', 'maniac'], null],
  ['mafia + arsonist', ['mafia', 'arsonist'], null],
  ['two mafia + citizen + maniac', ['mafia', 'mafia', 'maniac', 'citizen'], null],
  ['mafia at parity, no solo', ['mafia', 'citizen'], 'mafia'],
  ['mafia at parity with a jester', ['mafia', 'jester'], 'mafia'],
  // the solo killer wins when nobody can stop them
  ['maniac alone', ['maniac'], 'neutral', ['maniac']],
  ['maniac v citizen', ['maniac', 'citizen'], 'neutral', ['maniac']],
  ['maniac v doctor (self-heal is no way out)', ['maniac', 'doctor'], 'neutral', ['maniac']],
  ['maniac v escort', ['maniac', 'escort'], 'neutral', ['maniac']],
  ['maniac v jester: the jester does not share it', ['maniac', 'jester'], 'neutral', ['maniac']],
  ['maniac v shogun', ['maniac', 'shogun'], 'neutral', ['maniac']],
  ['maniac v orphan cultist', ['maniac', 'cultist'], 'neutral', ['maniac']],
  ['maniac v vigilante: the vigilante can still shoot', ['maniac', 'vigilante'], null],
  ['maniac v veteran: the alert can still kill', ['maniac', 'veteran'], null],
  ['maniac v cult leader: may still be converted', ['maniac', 'cult_leader'], null],
  ['maniac v yakuza', ['maniac', 'yakuza'], null],
  ['maniac v two citizens: the vote can still catch him', ['maniac', 'citizen', 'citizen'], null],
  ['two maniacs are not allies', ['maniac', 'maniac'], null],
  ['arsonist v maniac', ['arsonist', 'maniac'], null],
  ['vampire v mafia: nothing kills it at night', ['vampire', 'mafia'], 'neutral', ['vampire']],
  ['vampire v vigilante', ['vampire', 'vigilante'], 'neutral', ['vampire']],
  ['vampire v maniac', ['vampire', 'maniac'], 'neutral', ['vampire']],
  ['werewolf v mafia: the mafia can kill it', ['werewolf', 'mafia'], null],
  ['werewolf v citizen', ['werewolf', 'citizen'], 'neutral', ['werewolf']],
  ['both Halloween monsters alone', ['vampire', 'werewolf'], 'neutral', ['vampire', 'werewolf']],
  // other factions
  ['cult majority, no solo', ['cult_leader', 'cultist', 'citizen'], 'cult'],
  ['cult majority, a maniac alive', ['cult_leader', 'cultist', 'maniac'], null],
  ['yakuza parity', ['yakuza', 'citizen'], 'yakuza'],
  ['yakuza parity, a maniac alive', ['yakuza', 'maniac', 'citizen'], null],
  ['leaderless cultists who cannot be outvoted', ['cultist', 'cultist', 'citizen'], 'cult'],
  ['leaderless cultist among two citizens', ['cultist', 'citizen', 'citizen'], null],
  // nobody
  ['only a jester left', ['jester'], 'draw', []],
];

for (const [name, roles, winner, who] of MATRIX) {
  test(`win: ${name}`, () => {
    const v = verdict(roles);
    assert.equal(v.winner, winner);
    if (who) assert.deepEqual(v.who, [...who].sort());
  });
}

test('win: everyone dead at once is a draw, and nobody is a winner', () => {
  const { room, p } = table(['mafia', 'maniac', 'citizen', 'citizen']);
  p[2]!.isAlive = false; p[3]!.isAlive = false;
  submitNightAction(room, p[0]!, p[1]!.id);
  submitNightAction(room, p[1]!, p[0]!.id);
  assert.equal(advancePhase(room), 'game_over');
  assert.equal(room.winner, 'draw');
  assert.ok(p.every(x => !isWinner(room, x)));
  assert.equal(buildGameOverResult(room).winner, 'draw');
});

test('win: maniac and mafia kill each other and the town is what is left', () => {
  const { room, p } = table(['mafia', 'maniac', 'citizen']);
  submitNightAction(room, p[0]!, p[1]!.id);
  submitNightAction(room, p[1]!, p[0]!.id);
  assert.equal(advancePhase(room), 'game_over');
  assert.equal(room.winner, 'town');
});

test('win: a mayor left with a maniac before the vote can still vote him out', () => {
  const { room } = table(['maniac', 'mayor']);
  assert.equal(checkWin(room), false, 'the night just ended: the mayor votes first');
  room.phase = 'voting';
  assert.equal(checkWin(room), true);
  assert.equal(room.winner, 'neutral');
});

test('win: after the vote the last mafia falls but the maniac fights on', () => {
  const { room, p } = table(['mafia', 'maniac', 'citizen', 'citizen']);
  setPhase(room, 'voting');
  for (const v of [p[1]!, p[2]!, p[3]!]) submitVote(room, v, p[0]!.id);
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(advancePhase(room), 'night');
  assert.equal(room.winner, null);
});

test('win: the voted-out jester wins even when their death would have ended the game otherwise', () => {
  const { room, p } = table(['mafia', 'jester', 'citizen']);
  setPhase(room, 'voting');
  submitVote(room, p[0]!, p[1]!.id); submitVote(room, p[2]!, p[1]!.id);
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(advancePhase(room), 'game_over');
  assert.equal(room.winner, 'neutral');
  assert.deepEqual(p.filter(x => isWinner(room, x)), [p[1]]);
});

test('win: a jester chosen by a random tie-break or by the punish-both runoff also wins', () => {
  const a = table(['mafia', 'jester', 'citizen', 'citizen']);
  a.room.settings.tieVoteRule = 'random';
  setPhase(a.room, 'voting');
  submitVote(a.room, a.p[0]!, a.p[1]!.id); submitVote(a.room, a.p[2]!, a.p[1]!.id);
  a.room.deathSpeakerId = a.p[1]!.id; a.room.finalWordsReason = 'vote_elimination'; a.room.phase = 'final_words';
  assert.equal(advancePhase(a.room), 'game_over');
  assert.ok(isWinner(a.room, a.p[1]!));

  const b = table(['mafia', 'jester', 'citizen', 'citizen', 'citizen']);
  b.room.phase = 'double_elim_vote';
  classicTies.set(b.room, { ids: [b.p[2]!.id, b.p[1]!.id], votes: { x: true }, queue: [] });
  assert.equal(advancePhase(b.room), 'final_words');   // the citizen speaks first
  assert.equal(advancePhase(b.room), 'final_words');   // then the jester
  assert.equal(advancePhase(b.room), 'game_over');
  assert.ok(isWinner(b.room, b.p[1]!));
});

test('punish both: both fall before the winner is judged', () => {
  // After the citizen alone, 1 mafia v 1 citizen would read as a mafia win; the mafia is executed too.
  const { room, p } = table(['mafia', 'citizen', 'citizen']);
  room.phase = 'double_elim_vote';
  classicTies.set(room, { ids: [p[1]!.id, p[0]!.id], votes: { x: true }, queue: [] });
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(advancePhase(room), 'game_over');
  assert.equal(room.winner, 'town');
});

// ── Night: changing, locking, finishing ─────────────────────────────────────

test('the doctor and every killer change until they lock; the lock is final', () => {
  // Day 4: the full moon, so the werewolf is awake.
  const { room, p } = table(['mafia', 'don', 'doctor', 'maniac', 'arsonist', 'vampire', 'werewolf', 'yakuza', 'citizen', 'citizen'], 4);
  for (const actor of p.slice(0, 8)) {
    submitNightAction(room, actor, p[8]!.id);
    submitNightAction(room, actor, p[9]!.id);
    submitNightAction(room, actor, p[8]!.id);
    assert.equal(actor.hasActedThisPhase, false);
    skipNight(room, actor);
    assert.equal(actor.hasActedThisPhase, true);
    assert.throws(() => submitNightAction(room, actor, p[9]!.id), /დაფიქსირებულია/);
    assert.throws(() => skipNight(room, actor));
    assert.equal(room.nightActions.get(actor.id)!.targetId, p[8]!.id);
  }
});

test('every other role acts with one tap, finally', () => {
  const roles: RoleKey[] = ['sheriff', 'bodyguard', 'vigilante', 'escort', 'tracker', 'veteran', 'cult_leader', 'santa'];
  const { room, p } = table([...roles, 'citizen', 'citizen']);
  const other = p[roles.length]!, third = p[roles.length + 1]!;
  roles.forEach((role, i) => {
    const actor = p[i]!;
    submitNightAction(room, actor, role === 'veteran' ? actor.id : other.id);
    assert.equal(actor.hasActedThisPhase, true, role);
    assert.throws(() => submitNightAction(room, actor, third.id), Error, role);
    assert.throws(() => skipNight(room, actor), Error, role);
  });
});

test('an unlocked choice still counts when the clock ends; a skip with no target does nothing', () => {
  const { room, p } = table(['mafia', 'maniac', 'doctor', 'citizen', 'citizen', 'citizen', 'citizen']);
  submitNightAction(room, p[0]!, p[3]!.id);
  skipNight(room, p[1]!);
  assert.equal(allNightActionsSubmitted(room), false);
  resolveNight(room);
  assert.equal(p[3]!.isAlive, false);
  assert.equal(room.killedLastNight.length, 1);
});

test('the night ends early only when every connected player with a move is done', () => {
  const { room, p } = table(['mafia', 'doctor', 'sheriff', 'citizen', 'citizen']);
  assert.equal(nightCanEndEarly(room), false, 'a night nobody has touched keeps its clock');
  submitNightAction(room, p[2]!, p[0]!.id);
  submitNightAction(room, p[0]!, p[3]!.id);
  assert.equal(nightCanEndEarly(room), false, 'the mafia choice is not locked');
  skipNight(room, p[0]!);
  assert.equal(nightCanEndEarly(room), false, 'the doctor has not moved');
  p[1]!.isConnected = false;
  assert.equal(nightCanEndEarly(room), true, 'a disconnected player does not stall the night');
  p[1]!.isConnected = true;
  room.isPaused = true;
  skipNight(room, p[1]!);
  assert.equal(nightCanEndEarly(room), false, 'paused');
});

test('a player the escort has chosen is not waited for', () => {
  const { room, p } = table(['mafia', 'escort', 'sheriff', 'citizen', 'citizen']);
  submitNightAction(room, p[1]!, p[2]!.id);
  skipNight(room, p[0]!);
  assert.equal(allNightActionsSubmitted(room), true);
});

test('dead and spectating players cannot act', () => {
  const { room, p } = table(['mafia', 'sheriff', 'citizen', 'citizen']);
  p[1]!.isAlive = false;
  assert.throws(() => submitNightAction(room, p[1]!, p[0]!.id));
  assert.throws(() => skipNight(room, p[1]!));
  room.phase = 'day';
  assert.throws(() => submitNightAction(room, p[0]!, p[2]!.id));
  assert.throws(() => skipNight(room, p[0]!));
});

test('the sheriff is answered at once, but an escort who has not chosen can still cancel it', () => {
  const free = table(['sheriff', 'mafia', 'citizen', 'citizen']);
  submitNightAction(free.room, free.p[0]!, free.p[1]!.id);
  const [first] = takeInvestigations(free.room);
  assert.equal(first!.result.result, 'suspicious');
  assert.equal(takeInvestigations(free.room).length, 0, 'told once');
  assert.equal(toPublicRoom(free.room, free.p[0]!.id).myNight!.investigation!.result, 'suspicious', 'survives a reconnect');
  assert.equal(toPublicRoom(free.room, free.p[1]!.id).myNight!.investigation, null, 'private');

  const blocked = table(['sheriff', 'mafia', 'escort', 'citizen']);
  submitNightAction(blocked.room, blocked.p[0]!, blocked.p[1]!.id);
  assert.equal(takeInvestigations(blocked.room).length, 0, 'the escort has not chosen yet');
  submitNightAction(blocked.room, blocked.p[2]!, blocked.p[0]!.id);
  assert.equal(takeInvestigations(blocked.room, true).length, 0, 'blocked: no answer');

  const passed = table(['sheriff', 'mafia', 'escort', 'citizen']);
  submitNightAction(passed.room, passed.p[0]!, passed.p[3]!.id);
  skipNight(passed.room, passed.p[2]!);
  assert.equal(takeInvestigations(passed.room)[0]!.result.result, 'not_suspicious');
});

test('tracker: a blocked target went nowhere, a blocked tracker learns nothing', () => {
  const a = table(['tracker', 'mafia', 'escort', 'citizen', 'citizen']);
  submitNightAction(a.room, a.p[1]!, a.p[3]!.id);
  submitNightAction(a.room, a.p[0]!, a.p[1]!.id);
  assert.equal(getTrackResult(a.room, a.p[0]!)!.visitedName, 'P3');
  submitNightAction(a.room, a.p[2]!, a.p[1]!.id);
  assert.equal(getTrackResult(a.room, a.p[0]!)!.visitedName, null);
  a.room.nightActions.set(a.p[2]!.id, { actorId: a.p[2]!.id, targetId: a.p[0]!.id, role: 'escort', submittedAt: 0 });
  assert.equal(getTrackResult(a.room, a.p[0]!), null);
});

test('resolution order: block beats heal, heal beats every night kill but the maul, the bodyguard dies instead', () => {
  const a = table(['mafia', 'doctor', 'escort', 'citizen', 'citizen']);
  submitNightAction(a.room, a.p[0]!, a.p[3]!.id);
  submitNightAction(a.room, a.p[1]!, a.p[3]!.id);
  submitNightAction(a.room, a.p[2]!, a.p[1]!.id);
  resolveNight(a.room);
  assert.equal(a.p[3]!.isAlive, false, 'a blocked doctor saves nobody');

  const b = table(['mafia', 'maniac', 'vigilante', 'doctor', 'citizen', 'citizen']);
  for (const i of [0, 1, 2, 3]) submitNightAction(b.room, b.p[i]!, b.p[4]!.id);
  resolveNight(b.room);
  assert.equal(b.p[4]!.isAlive, true);
  assert.equal(b.room.savedLastNight, true);

  const c = table(['mafia', 'bodyguard', 'citizen', 'citizen']);
  submitNightAction(c.room, c.p[0]!, c.p[2]!.id);
  submitNightAction(c.room, c.p[1]!, c.p[2]!.id);
  resolveNight(c.room);
  assert.equal(c.p[2]!.isAlive, true);
  assert.equal(c.p[1]!.isAlive, false);
});

test('santa\'s gift also protects a visitor of an alerted veteran', () => {
  const { room, p } = table(['veteran', 'santa', 'citizen', 'mafia']);
  submitNightAction(room, p[0]!, p[0]!.id);
  submitNightAction(room, p[1]!, p[1]!.id);
  room.nightActions.set(p[1]!.id, { actorId: p[1]!.id, targetId: p[3]!.id, role: 'santa', submittedAt: 0 });
  submitNightAction(room, p[3]!, p[0]!.id);
  resolveNight(room);
  assert.equal(p[3]!.isAlive, true, 'the gifted visitor cannot be killed tonight');
});

test('doctor pressure compares with last night\'s final target, not tonight\'s earlier picks', () => {
  const { room, p } = table(['mafia', 'doctor', 'citizen', 'citizen']);
  room.activeEvent = { key: 'doctor_pressure', label: '', description: '', icon: '', phase: 'night', day: 2, expiresAtPhaseEnd: true };
  submitNightAction(room, p[1]!, p[2]!.id);
  submitNightAction(room, p[1]!, p[3]!.id);
  submitNightAction(room, p[1]!, p[2]!.id);
  resolveNight(room);
  room.nightActions = new Map();
  assert.throws(() => submitNightAction(room, p[1]!, p[2]!.id), /two nights/);
});

// ── Don mode ────────────────────────────────────────────────────────────────

test('don mode: the mafia kill vote changes until locked; all locked ends the step', () => {
  const { room, p } = table(['don', 'mafia', 'sheriff', 'citizen', 'citizen']);
  room.settings.donMode = true;
  room.donModeState = { planningNightCompleted: true, donCheckTargetId: null, donCheckResult: null, donCheckDone: false, sheriffCheckTargetId: null, sheriffCheckResult: null, sheriffCheckDone: false, mafiaKillVotes: {}, tieCandidates: [], defenseQueue: [], currentDefenseIdx: 0, doubleEliminationVotes: {}, executeQueue: [] };
  setPhase(room, 'don_check');
  assert.throws(() => submitDonCheck(room, p[0]!, p[0]!.id));
  submitDonCheck(room, p[0]!, p[2]!.id);   // a refused target did not spend the check
  assert.equal(room.donModeState.donCheckResult, true);
  setPhase(room, 'mafia_kill');
  submitMafiaKillVote(room, p[0]!, p[3]!.id);
  submitMafiaKillVote(room, p[1]!, p[4]!.id);
  assert.equal(allMafiaKillVotesSubmitted(room), false);
  submitMafiaKillVote(room, p[1]!, p[3]!.id);
  skipNight(room, p[0]!);
  assert.throws(() => submitMafiaKillVote(room, p[0]!, p[4]!.id));
  assert.equal(toPublicRoom(room, p[1]!.id).mafiaVotes![p[0]!.id]!.locked, true);
  assert.equal(toPublicRoom(room, p[3]!.id).mafiaVotes, null);
  skipNight(room, p[1]!);
  assert.equal(allMafiaKillVotesSubmitted(room), true);
});

test('don mode: a random tie rule does not override the tie procedure', () => {
  const { room, p } = table(['don', 'mafia', 'citizen', 'citizen', 'citizen', 'citizen']);
  room.settings.donMode = true;
  room.settings.tieVoteRule = 'random';
  room.donModeState = { planningNightCompleted: true, donCheckTargetId: null, donCheckResult: null, donCheckDone: false, sheriffCheckTargetId: null, sheriffCheckResult: null, sheriffCheckDone: false, mafiaKillVotes: {}, tieCandidates: [], defenseQueue: [], currentDefenseIdx: 0, doubleEliminationVotes: {}, executeQueue: [] };
  setPhase(room, 'voting');
  submitVote(room, p[0]!, p[2]!.id); submitVote(room, p[2]!, p[0]!.id);
  assert.equal(resolveVotes(room), null);
  assert.equal(advancePhase(room), 'tie_defense');
  assert.equal(advancePhase(room), 'tie_defense');
  assert.equal(advancePhase(room), 'revote');
  submitVote(room, p[1]!, p[2]!.id);   // revote ballots are accepted
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(room.deathSpeakerId, p[2]!.id);
});

// ── Leftovers and secrets ───────────────────────────────────────────────────

test('a new game carries nothing over: no old death speaker, locks, santa or douses', () => {
  const { room, p } = table(['mafia', 'sheriff', 'citizen', 'citizen']);
  room.deathSpeakerId = p[2]!.id; room.finalWordsReason = 'vote_elimination';
  room.dousedPlayers.add(p[3]!.id); room.lastDoctorTarget = p[3]!.id; room.winner = 'neutral'; room.winnerIds = [p[0]!.id];
  classicTies.set(room, { ids: [p[2]!.id], votes: {}, queue: [p[3]!.id] });
  rematchRoom(room);
  assert.equal(room.deathSpeakerId, null);
  assert.equal(room.winnerIds, null);
  assert.equal(classicTies.get(room), undefined);
  startGame(room);
  assert.equal(room.winner, null);
  assert.equal(room.dousedPlayers.size, 0);
});

test('the «roles in play» strip shows the deal, not who has since been converted', () => {
  const { room } = table(['mafia', 'sheriff', 'citizen', 'citizen']);
  rematchRoom(room);
  startGame(room);
  setPhase(room, 'role_reveal');
  const sheriff = [...room.players.values()].find(x => x.role === 'sheriff')!;
  sheriff.role = 'cultist'; sheriff.team = 'cult';
  const view = toPublicRoom(room, room.hostId);
  assert.equal(view.activeRoleCounts.sheriff, 1);
  assert.equal(view.activeRoleCounts.cultist, undefined);
});

test('night secrets go only to their owner; anonymous names stay anonymous', () => {
  const { room, p } = table(['mafia', 'sheriff', 'doctor', 'citizen']);
  p[3]!.anonAlias = 'ნიღაბი';
  submitNightAction(room, p[0]!, p[3]!.id);
  submitNightAction(room, p[2]!, p[1]!.id);
  const citizen = toPublicRoom(room, p[3]!.id);
  assert.equal(citizen.myNight, null);
  assert.equal(citizen.mafiaVotes, null);
  assert.equal(toPublicRoom(room, p[2]!.id).myNight!.targetId, p[1]!.id);
  assert.equal(toPublicRoom(room, p[2]!.id).mafiaVotes, null);
  assert.equal(toPublicRoom(room, p[0]!.id).mafiaVotes![p[0]!.id]!.targetName, 'ნიღაბი');
  resolveNight(room);
  assert.equal(room.killedLastNight[0]!.name, 'ნიღაბი');
});

// ── Quiet draw, removal by a moderator, the Sheriff's step ──────────────────

/** A whole day in which nobody is nominated, from a night that begins now. */
function quietCycle(room: Room): void {
  let guard = 0;
  do { advancePhase(room); } while (!['night', 'game_over'].includes(room.phase) && ++guard < 40);
}

test('three full cycles with no death at all is a draw; a death starts the count again', () => {
  const { room, p } = table(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  room.phase = 'role_reveal'; room.settings.startWithNight = true;
  advancePhase(room);
  assert.equal(room.phase, 'night');
  quietCycle(room); quietCycle(room);
  assert.equal(room.winner, null, 'two quiet cycles are not yet a draw');
  p[5]!.isAlive = false;
  quietCycle(room);
  assert.equal(room.quietMark!.quiet, 0);
  quietCycle(room); quietCycle(room);
  assert.equal(room.winner, null);
  quietCycle(room);
  assert.equal(room.phase, 'game_over');
  assert.equal(room.winner, 'draw');
  assert.equal(buildGameOverResult(room).reason, 'quiet');
  rematchRoom(room);
  assert.equal(room.quietMark, undefined);
  assert.equal(room.drawReason, undefined);
});

test('a removed player is out, their ballots go with them, and the winner is judged again', () => {
  const { room, p } = table(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen']);
  setPhase(room, 'voting');
  submitVote(room, p[1]!, p[2]!.id);
  submitVote(room, p[2]!, p[3]!.id);
  assert.equal(ejectPlayer(room, p[2]!.id), 'stay');
  assert.equal(p[2]!.isAlive, false);
  assert.equal(room.votes.size, 0);
  assert.equal(p[1]!.voteTarget, null);
  assert.equal(isEjectedId(room, p[2]!.id), true);
  assert.equal(ejectPlayer(room, p[0]!.id), 'game_over');
  assert.equal(room.winner, 'town');
  rematchRoom(room);
  assert.equal(room.players.has(p[2]!.id), false, 'their row leaves with the game');
  assert.equal(isEjectedId(room, p[2]!.id), false);
});

test('removing the speaker, or the one giving last words, ends that turn', () => {
  const { room, p } = table(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen', 'citizen']);
  setPhase(room, 'speech');
  room.speechOrder = [p[2]!.id, p[3]!.id]; room.currentSpeakerIdx = 0;
  assert.equal(ejectPlayer(room, p[2]!.id), 'advance');
  const t = table(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen']);
  t.room.deathSpeakerId = t.p[2]!.id; t.room.finalWordsReason = 'vote_elimination'; t.room.phase = 'final_words';
  assert.equal(ejectPlayer(t.room, t.p[2]!.id), 'advance');
  advancePhase(t.room);
  assert.equal(t.room.phase, 'night');
});

test('don mode: the Sheriff step runs with the same length when the Sheriff is dead', () => {
  const lengths = [true, false].map(alive => {
    const { room, p } = table(['don', 'sheriff', 'citizen', 'citizen']);
    room.settings.donMode = true;
    room.donModeState = { mafiaKillVotes: {}, tieCandidates: [], defenseQueue: [] } as any;
    p[1]!.isAlive = alive;
    setPhase(room, 'mafia_kill');
    assert.equal(advancePhase(room), 'sheriff_check');
    return room.timer;
  });
  assert.deepEqual(lengths, [SHERIFF_STEP_SECONDS, SHERIFF_STEP_SECONDS]);
});
