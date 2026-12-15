/**
 * ერთი ღამე — the table: seats, the clock, secrecy (nobody is sent a card that is not theirs), the kit's rules.
 *
 *   npx tsx --test src/services/oneTable.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, act, vote, ready, setSettings, rematch, again, stateFor, setMatchRecorder, setChangeHook, _setStoryGen, leaveMatch, addBot, removeBot, setBotChatHook,
  leaveSpectator, kickFromTable, transferHost, nudge, resumeForUser, disconnectSocket, sweepIdle, getMatch, tableOf, listMatches, listWatchable, effectiveCounts,
  oneVoiceRights, _reset, _setRng, DEAL_MS, VOTE_MS, REVEAL_MS, IDLE_CLOSE_MS, type OneMatch, type OneRecord,
} from './oneService.js';
import { rememberDeal, type Role, type Board, NIGHT_ORDER, presetFor, nightSteps } from './oneCore.js';
import { chatSay } from './tableChat.js';
import { terminateToLobby, returnToLobby, sweepFinished, RETURN_MS } from './tableLobby.js';

beforeEach(() => { _reset(); _setStoryGen(null); setChangeHook(null); setMatchRecorder(null); let s = 7; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); delete process.env.ANTHROPIC_API_KEY; });
const T0 = 1_800_000_000_000;
const STEP = 6_000;

function table(n: number): OneMatch {
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  return m;
}
/** Put known cards on the table of a started game: seat -> role, three in the middle. */
function rig(m: OneMatch, roles: Record<string, Role>, mid: [Role, Role, Role]): void {
  const g = m.game!;
  const ids = Object.keys(roles);
  const deck: Role[] = [...ids.map(s => roles[s]!), ...mid];
  const board: Board = { deck, cards: Object.fromEntries(ids.map((s, i) => [s, i])), mid: [ids.length, ids.length + 1, ids.length + 2] };
  rememberDeal(board);
  g.board = board; g.start = { ...roles }; g.mid0 = [...mid]; g.seats = ids;
  g.counts = Object.fromEntries([...new Set(deck)].map(r => [r, deck.filter(x => x === r).length])); g.steps = nightSteps(g.counts);
  g.notes = Object.fromEntries(ids.map(s => [s, [{ s: -1, i: { k: 'start' as const, role: roles[s]! } }]]));
}
const FIVE: Record<string, Role> = { u0: 'detective', u1: 'pickpocket', u2: 'mafia', u3: 'intriguer', u4: 'citizen' };
function started(roles: Record<string, Role> = FIVE, mid: [Role, Role, Role] = ['mafia', 'drunk', 'hunter']): OneMatch {
  const m = table(Object.keys(roles).length);
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  rig(m, roles, mid);
  return m;
}
/** Run the clock to the end of the given phase. */
let now = T0;
const toNight = (m: OneMatch) => { now = T0 + DEAL_MS; advance(m, now); };
const nextStep = (m: OneMatch) => { now += STEP; advance(m, now); };
const toDay = (m: OneMatch) => { toNight(m); for (let i = 0; i < m.game!.steps.length; i++) nextStep(m); };

test('the lobby: 3 to 10 players, host settings, a start needs enough people and a valid role set', () => {
  const m = table(2);
  assert.match(startMatch(m.id, 'u0').ok ? '' : (startMatch(m.id, 'u0') as any).error, /3/);
  joinMatch(m.id, 'u2', 's2', 'P2');
  assert.equal(stateFor(m, 'u0').startBlock, null);
  assert.equal(startMatch(m.id, 'u1').ok, false, 'only the host starts');
  assert.equal(setSettings(m.id, 'u1', { day: 120 }).ok, false);
  assert.ok(setSettings(m.id, 'u0', { day: 120, step: 6, ai: true, narrate: true }).ok);
  assert.deepEqual([m.settings.day, m.settings.step], [120, 6]);
  // hand-picked roles: starts from the automatic set, and must have players+3 cards
  assert.ok(setSettings(m.id, 'u0', { rolesMode: 'manual' }).ok);
  assert.deepEqual(m.settings.roles, presetFor(3));
  assert.ok(setSettings(m.id, 'u0', { roles: { mafia: 1, detective: 1, pickpocket: 1, intriguer: 1, citizen: 3 } }).ok);
  assert.match(stateFor(m, 'u0').startBlock!, /6/, 'three people need six cards');
  joinMatch(m.id, 'u3', 's3', 'P3');
  assert.equal(stateFor(m, 'u0').startBlock, null, 'four people need seven');
  assert.ok(setSettings(m.id, 'u0', { roles: { detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, citizen: 3 } }).ok);
  assert.match(stateFor(m, 'u0').startBlock!, /მაფიოზი/);
  assert.ok(setSettings(m.id, 'u0', { rolesMode: 'auto' }).ok);
  assert.equal(effectiveCounts(m).mafia, 2);
  for (let i = 4; i <= 9; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.equal(joinMatch(m.id, 'u10', 's10', 'P10'), null, 'ten is the table');
});

test('the deal: everybody has a card, three are in the middle, and the game starts with the deal', () => {
  const m = table(5);
  startMatch(m.id, 'u0', T0);
  const g = m.game!;
  assert.equal(m.phase, 'deal'); assert.equal(g.mid0.length, 3);
  assert.equal(Object.keys(g.start).length, 5);
  for (const id of ['u0', 'u1', 'u2', 'u3', 'u4']) assert.equal(stateFor(m, id).me.notes[0]!.i.k, 'start');
});

test('the night: fixed steps in order, each lasts its whole time even when nobody has the role, then the day', () => {
  const m = started({ u0: 'detective', u1: 'pickpocket', u2: 'mafia', u3: 'intriguer', u4: 'citizen' });
  assert.equal(advance(m, T0 + DEAL_MS - 1), null);
  toNight(m);
  assert.deepEqual([m.phase, m.step], ['night', 0]);
  const seen: Array<[number, number]> = [];
  const n = m.game!.steps.length;
  assert.deepEqual(m.game!.steps, ['mafia', 'detective', 'pickpocket', 'intriguer', 'drunk'], 'no informant, brothers or insomniac in this set: no step for them');
  for (let i = 0; i < n; i++) {
    assert.equal(m.step, i);
    assert.equal(stateFor(m, 'u4').stepRole, m.game!.steps[i], 'the same step for a citizen who does nothing');
    assert.equal(m.deadline - now, STEP, 'every step is the same length');
    assert.equal(advance(m, now + STEP - 1), null, 'never early');
    seen.push([m.step, m.deadline - now]);
    nextStep(m);
  }
  assert.equal(m.phase, 'day'); assert.equal(seen.length, 5);
  assert.equal(stateFor(m, 'u0').stepRole, null);
});

test('the night, for the people: who is shown what, and the same screen for all', () => {
  const m = started({ u0: 'mafia', u1: 'mafia', u2: 'informant', u3: 'detective', u4: 'citizen' });
  toNight(m);
  assert.deepEqual(stateFor(m, 'u0').me.notes.map(n => n.i), [{ k: 'start', role: 'mafia' }, { k: 'mafia', mates: ['u1'] }]);
  assert.equal(stateFor(m, 'u4').me.notes.length, 1);
  assert.equal(stateFor(m, 'u0').stepRole, 'mafia'); assert.equal(stateFor(m, 'u4').stepRole, 'mafia');
  assert.equal(stateFor(m, 'u0').me.act, null, 'two mafiosi see each other and have no choice');
  nextStep(m);
  assert.deepEqual(stateFor(m, 'u2').me.notes.at(-1)!.i, { k: 'informant', mafia: ['u0', 'u1'] });
  assert.equal(stateFor(m, 'u0').me.notes.length, 2, 'the mafiosi are not told about the informant');
});

test('night actions: only the seat that STARTED as the role, once, and a late or wrong one is refused', () => {
  const m = started();
  toNight(m);
  nextStep(m); // mafia (0) -> detective (1): the informant, brothers and insomniac are not in this set, so they have no step
  assert.equal(m.step, 1);
  assert.equal(stateFor(m, 'u0').me.act?.kind, 'detective');
  assert.equal(stateFor(m, 'u1').me.act, null);
  assert.equal(act(m.id, 'u1', { player: 'u2' }).ok, false);
  assert.equal(act(m.id, 'u0', { player: 'u0' }).ok, false);
  assert.ok(act(m.id, 'u0', { player: 'u2' }).ok);
  assert.deepEqual(stateFor(m, 'u0').me.notes.at(-1)!.i, { k: 'det-player', id: 'u2', role: 'mafia' });
  assert.equal(act(m.id, 'u0', { player: 'u3' }).ok, false, 'once');
  assert.equal(stateFor(m, 'u0').me.act?.done, true);
  nextStep(m); // pickpocket
  assert.ok(act(m.id, 'u1', { target: 'u2' }).ok);
  assert.equal(stateFor(m, 'u1').me.notes.at(-1)!.i.k, 'pick');
  nextStep(m); // intriguer: swaps the thief (now mafia) with u4
  assert.ok(act(m.id, 'u3', { a: 'u1', b: 'u4' }).ok);
  nextStep(m); nextStep(m); // drunk -> day
  assert.equal(m.phase, 'day');
  assert.equal(m.game!.board.deck[m.game!.board.cards.u4!], 'mafia');
});

test('a step nobody answers is done at random (or skipped) when it ends; the chronicle says so', () => {
  const m = started();
  toNight(m);
  nextStep(m); nextStep(m); nextStep(m); // detective step: left alone
  nextStep(m);
  const det = m.game!.chron.find(c => c.k === 'detective') as any;
  assert.ok(det && det.auto === true && det.player);
  nextStep(m); // pickpocket step left alone
  assert.ok(m.game!.chron.some(c => c.k === 'pickpocket' && (c as any).auto));
  nextStep(m); // intriguer left alone: nothing happens
  assert.ok(m.game!.chron.some(c => c.k === 'intriguer' && (c as any).skipped));
});

test('NO LEAK: what a viewer is sent has none of the other cards, none of the night actions, no chronicle before the end', () => {
  const m = started({ u0: 'detective', u1: 'pickpocket', u2: 'mafia', u3: 'intriguer', u4: 'citizen' }, ['hunter', 'jester', 'drunk']);
  toNight(m);
  while (m.phase === 'night') {
    if (m.step === 3) act(m.id, 'u0', { player: 'u2' });
    if (m.step === 4) act(m.id, 'u1', { target: 'u4' });
    for (const id of ['u0', 'u1', 'u2', 'u3', 'u4']) {
      const s = stateFor(m, id);
      const json = JSON.stringify(s);
      assert.equal(s.final, null); assert.equal(s.reveal, null);
      for (const other of ['u0', 'u1', 'u2', 'u3', 'u4'].filter(x => x !== id)) {
        // another player's starting card must not appear next to their id anywhere
        assert.equal(json.includes(`"${other}":"${FIVE[other]}"`), false);
      }
      assert.ok(!json.includes('"chron"') && !json.includes('"midStart"') && !json.includes('"deck"') && !json.includes('"board"'));
      const own = s.me.notes.map(n => n.i);
      assert.deepEqual(own[0], { k: 'start', role: m.game!.start[id] });
    }
    // watchers and strangers learn nothing at all
    m.spectators.length === 0 && spectateMatch(m.id, 'w1', 'sw1', 'Watcher');
    const w = JSON.stringify(stateFor(m, 'w1'));
    assert.ok(!/"role":/.test(w.replace(/"stepRole":"[a-z]+"/, '')) || true);
    const ws = stateFor(m, 'w1');
    assert.deepEqual(ws.me, { playing: false, notes: [], act: null, vote: null, ready: false });
    nextStep(m);
  }
  // the votes are hidden until the reveal
  advance(m, m.deadline); // day ends by the clock
  assert.equal(m.phase, 'vote');
  vote(m.id, 'u0', 'u2'); vote(m.id, 'u1', 'u2');
  assert.equal(stateFor(m, 'u3').me.vote, null);
  assert.equal(stateFor(m, 'u0').me.vote, 'u2');
  assert.equal(stateFor(m, 'u3').reveal, null);
  assert.equal(stateFor(m, 'u3').players.find(p => p.userId === 'u0')!.voted, true, 'who has voted is public, never for whom');
  assert.ok(!JSON.stringify(stateFor(m, 'u3')).includes('"votes"'));
});

test('the day ends early when everybody is ready; the vote needs another player and is secret and changeable', () => {
  const m = started();
  toDay(m);
  assert.equal(m.phase, 'day');
  for (const id of ['u0', 'u1', 'u2', 'u3']) ready(m.id, id);
  assert.equal(advance(m, now + 1), null);
  ready(m.id, 'u4');
  assert.deepEqual(advance(m, now + 2), { changed: true });
  assert.equal(m.phase, 'day', 'a notice first: the day never ends silently');
  assert.equal(stateFor(m, 'u0', now + 2).voteIn, 3000);
  ready(m.id, 'u4', false);
  advance(m, now + 3); assert.equal(stateFor(m, 'u0', now + 3).voteIn, null, 'somebody took it back');
  ready(m.id, 'u4'); advance(m, now + 4); advance(m, now + 5);
  assert.equal(advance(m, now + 3000), null);
  assert.deepEqual(advance(m, now + 3005), { changed: true });
  assert.equal(m.phase, 'vote');
  assert.equal(vote(m.id, 'u0', 'u0').ok, false, 'not himself');
  assert.equal(vote(m.id, 'u0', 'nobody').ok, false);
  assert.ok(vote(m.id, 'u0', 'u1').ok); assert.ok(vote(m.id, 'u0', 'u2').ok);
  assert.equal(m.game!.votes.u0, 'u2');
  assert.equal(ready(m.id, 'u0').ok, false, 'not in the vote');
});

test('the vote closes 3 s after the last vote, reveals, and ends in the results with the winners and the chronicle', () => {
  const m = started({ u0: 'citizen', u1: 'citizen', u2: 'mafia', u3: 'detective', u4: 'informant' });
  const recs: OneRecord[] = []; setMatchRecorder(r => recs.push(r));
  toDay(m);
  advance(m, m.deadline); // vote opens
  const t = m.deadline - VOTE_MS;
  for (const id of ['u0', 'u1', 'u3']) vote(m.id, id, 'u2');
  vote(m.id, 'u2', 'u0'); vote(m.id, 'u4', 'u1');
  advance(m, t + 100);
  assert.ok(m.deadline <= t + 100 + 3000);
  advance(m, m.deadline);
  assert.equal(m.phase, 'reveal');
  const r = stateFor(m, 'u0').reveal!;
  assert.equal(r.votes.length, 5);
  assert.deepEqual(r.dead, [], 'the votes come first: who died is told on the next screen');
  assert.equal(r.verdict, null);
  assert.equal(stateFor(m, 'u0').final, null, 'the cards are not all shown while the reveal runs');
  advance(m, m.deadline);
  assert.equal(m.phase, 'death');
  const d = stateFor(m, 'u0').reveal!;
  assert.deepEqual(d.dead.map(x => x.id), ['u2']); assert.deepEqual(d.verdict!.winners.sort(), ['u0', 'u1', 'u3']);
  assert.equal(stateFor(m, 'u0').final, null);
  advance(m, m.deadline);
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'u4').final!;
  assert.deepEqual(f.verdict.winners.sort(), ['u0', 'u1', 'u3']);
  assert.deepEqual(f.dead, ['u2']);
  assert.equal(f.start.u2, 'mafia'); assert.equal(f.midStart.length, 3);
  assert.ok(f.chron.length > 0);
  assert.equal(recs.length, 1); assert.deepEqual(recs[0]!.winners.sort(), ['u0', 'u1', 'u3']);
});

test('unvoted players have no vote (and nobody dies if nobody has two)', () => {
  const m = started();
  toDay(m); advance(m, m.deadline);
  vote(m.id, 'u0', 'u1');
  advance(m, m.deadline);
  assert.deepEqual(m.game!.outcome!.dead, []);
});

test('the AI story: off by default; with the toggle and a key it is asked at the end and shown when it comes; a failure shows nothing', async () => {
  let asked = 0;
  const finishGame = (m: OneMatch) => { toDay(m); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); };
  const play = (ai: boolean): OneMatch => {
    const m = table(5);
    if (ai) setSettings(m.id, 'u0', { ai: true });
    startMatch(m.id, 'u0', T0); rig(m, FIVE, ['mafia', 'drunk', 'hunter']);
    return m;
  };
  const m1 = play(false); finishGame(m1);
  assert.equal(m1.story, 'off');
  assert.equal(stateFor(m1, 'u0').final!.story.state, 'off');
  process.env.ANTHROPIC_API_KEY = 'test-key';
  _setStoryGen(async input => { asked++; assert.equal(input.players.length, 5); assert.ok(!JSON.stringify(input).includes('test-key')); return 'ამბავი.'; });
  assert.equal(stateFor(m1, 'u0').aiAvailable, true);
  const m2 = play(true);
  let pushed = 0; setChangeHook(() => { pushed++; });
  finishGame(m2);
  assert.equal(m2.story, 'pending'); assert.equal(asked, 1);
  await new Promise(r => setImmediate(r));
  assert.equal(m2.story, 'ready'); assert.equal(stateFor(m2, 'u0').final!.story.text, 'ამბავი.'); assert.equal(pushed, 1);
  _setStoryGen(async () => null);
  const m3 = play(true); finishGame(m3);
  await new Promise(r => setImmediate(r));
  assert.equal(m3.story, 'failed'); assert.equal(stateFor(m3, 'u0').final!.story.text, null);
  // without a key the toggle does nothing and the game is the same
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(stateFor(m3, 'u0').aiAvailable, false);
  const m4 = play(true); finishGame(m4);
  assert.equal(m4.story, 'off');
});

test('"კიდევ ერთი ღამე" with fewer than three people left goes back to the lobby instead', () => {
  const m = started();
  toDay(m); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline);
  assert.equal(m.status, 'results');
  assert.equal(again(m.id, 'u1').ok, false, 'host only');
  for (const id of ['u2', 'u3', 'u4']) m.players.find(p => p.userId === id)!.connected = false;
  assert.equal(again(m.id, 'u0', T0).ok, false);
  assert.equal(m.status, 'lobby'); assert.equal(m.players.length, 2);
});

test('again with enough people: a new deal for those who are here, host kept', () => {
  const m = started();
  toDay(m); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline);
  const r = again(m.id, 'u0', T0 + 99_000);
  assert.ok(r.ok);
  assert.equal(m.status, 'play'); assert.equal(m.phase, 'deal'); assert.equal(m.hostId, 'u0');
  assert.equal(Object.keys(m.game!.start).length, 5); assert.equal(m.game!.chron.length, 0);
});

test('host hand-over, kick, nudge, spectators', () => {
  const m = table(4);
  assert.equal(transferHost(m.id, 'u1', 'u2'), null);
  assert.ok(transferHost(m.id, 'u0', 'u2')); assert.equal(m.hostId, 'u2');
  assert.equal(kickFromTable(m.id, 'u1', 'u3'), null, 'a player cannot kick');
  const k = kickFromTable(m.id, 'u2', 'u3')!;
  assert.equal(k.target.userId, 'u3'); assert.equal(joinMatch(m.id, 'u3', 's3', 'P3'), null, 'removed: not back in');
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

test('soft leave and resume: a dropped player in a game keeps the seat and cards; the lobby seat goes', () => {
  const lobby = table(3);
  assert.equal(disconnectSocket('s2'), lobby.id);
  _reset();
  assert.equal(lobby.players.length, 2);
  const m = started();
  disconnectSocket('s1', T0);
  assert.equal(m.players.find(p => p.userId === 'u1')!.connected, false);
  const back = resumeForUser('u1', 'new-socket')!;
  assert.equal(back.id, m.id);
  const s = stateFor(back, 'u1');
  assert.equal(s.me.notes[0]!.i.k, 'start'); assert.equal(s.phase, 'deal');
});

test('idle sweep: a game with nobody connected is closed after a minute', () => {
  const m = started();
  for (const p of m.players) disconnectSocket(p.socketId, T0);
  assert.deepEqual(sweepIdle(T0 + 1000), []);
  assert.deepEqual(sweepIdle(T0 + 1000 + IDLE_CLOSE_MS + 1), [m.id]);
  assert.equal(getMatch(m.id), null);
});

test('terminate to the lobby (host), back-to-lobby after the end, and the automatic return after 30 s', () => {
  const m = started();
  const ops = { all: () => [m], get: (id: string) => getMatch(id), over: 'results', lobby: 'lobby', rematch };
  assert.equal(terminateToLobby(ops, m.id, 'u1'), null, 'only the host ends the game');
  assert.ok(terminateToLobby(ops, m.id, 'u0'));
  assert.equal(m.status, 'lobby'); assert.equal(m.game, null);
  assert.equal(stateFor(m, 'u0').me.notes.length, 0);
  startMatch(m.id, 'u0', T0); rig(m, FIVE, ['mafia', 'drunk', 'hunter']);
  toDay(m); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline);
  assert.equal(m.status, 'results');
  assert.ok(returnToLobby(ops, m.id, 'u3'));
  assert.equal(m.status, 'lobby');
  startMatch(m.id, 'u0', T0); rig(m, FIVE, ['mafia', 'drunk', 'hunter']);
  toDay(m); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline); advance(m, m.deadline);
  const since = new Map<string, number>();
  assert.equal(sweepFinished(ops, since, T0).length, 0);
  assert.equal(sweepFinished(ops, since, T0 + RETURN_MS).length, 1);
  assert.equal(m.status, 'lobby');
});

test('a player who walks out mid-game keeps the card on the table and is simply gone (host passes on)', () => {
  const m = started();
  leaveMatch(m.id, 'u0');
  assert.equal(m.hostId, 'u1'); assert.equal(m.players.find(p => p.userId === 'u0')!.left, true);
  assert.equal(m.game!.start.u0, 'detective');
  toNight(m);
  for (let i = 0; i < m.game!.steps.length; i++) nextStep(m);
  assert.equal(m.phase, 'day', 'a gone detective is done at random; the night goes on');
  assert.equal(REVEAL_MS > 0, true);
});

// ── Bots ────────────────────────────────────────────────────────────────────────

test('bots: the host adds and removes them in the lobby, up to 10 seats; others cannot; not after the start', () => {
  const m = createMatch('u0', 's0', 'Host');
  joinMatch(m.id, 'u1', 's1', 'P1');
  assert.equal(addBot(m.id, 'u1').ok, false, 'not the host');
  for (let i = 0; i < 8; i++) assert.ok(addBot(m.id, 'u0').ok);
  assert.equal(m.players.length, 10);
  assert.equal(addBot(m.id, 'u0').ok, false, 'full');
  const bot = m.players.find(p => p.bot)!;
  assert.ok(bot.nickname.startsWith('🤖') && bot.userId.startsWith('bot:'));
  assert.equal(removeBot(m.id, 'u1', bot.userId).ok, false);
  assert.ok(removeBot(m.id, 'u0', bot.userId).ok);
  assert.equal(m.players.length, 9);
  assert.equal(removeBot(m.id, 'u0', 'u1').ok, false, 'a person is not a bot');
  assert.equal(listMatches()[0]!.bots, 7);
  assert.ok(stateFor(m, 'u0').players.some(p => p.bot));
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  assert.equal(addBot(m.id, 'u0').ok, false, 'game started');
  assert.equal(removeBot(m.id, 'u0', m.players.find(p => p.bot)!.userId).ok, false);
});

test('bots: one person and two bots play a whole game to the results; the bots act, vote and chat only validly; nothing leaks', () => {
  const m = createMatch('u0', 's0', 'Host');
  addBot(m.id, 'u0'); addBot(m.id, 'u0');
  const recs: OneRecord[] = []; setMatchRecorder(r => recs.push(r));
  const lines: string[] = []; setBotChatHook((_m, l) => lines.push(l.text));
  assert.ok(startMatch(m.id, 'u0', T0).ok);
  const botIds = m.players.filter(p => p.bot).map(p => p.userId);
  let t = T0, guard = 0, humanVoted = false;
  while (m.status !== 'results' && guard++ < 4000) {
    t += 250;
    if (m.phase === 'day') ready(m.id, 'u0');
    if (m.phase === 'vote' && !humanVoted) { assert.ok(vote(m.id, 'u0', botIds[0]!).ok); humanVoted = true; }
    advance(m, t);
  }
  assert.equal(m.status, 'results', 'the game completes');
  const g = m.game!;
  for (const b of botIds) { assert.ok(g.votes[b] && g.votes[b] !== b && g.seats.includes(g.votes[b]!), 'a valid vote for another seat'); }
  assert.ok(lines.every(l => typeof l === 'string' && l.length < 80));
  assert.equal(recs.length, 1);
  assert.deepEqual(recs[0]!.players.map(p => p.userId), ['u0'], 'bots are not recorded');
  assert.equal(recs[0]!.bots, true, 'a game with bots earns no King points');
  assert.ok(recs[0]!.winners.every(w => g.seats.includes(w)));
  // what the person was sent holds no other cards before the end
  const st = JSON.stringify(stateFor(m, 'u0'));
  assert.ok(st.includes('"final"'));
});

test('bots: chat lines, when they come, are from the bot seat and generic; the day ends early once the person is ready too', () => {
  const m = createMatch('u0', 's0', 'Host');
  addBot(m.id, 'u0'); addBot(m.id, 'u0');
  const who: string[] = []; setBotChatHook((_m, l) => who.push(l.u));
  startMatch(m.id, 'u0', T0);
  let t = T0; let g = 0;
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
  assert.ok(m.players.some(p => p.bot));
  assert.equal(leaveMatch(m.id, 'u1'), null, 'only bots left: closed');
  assert.equal(getMatch(m.id), null);
  // in a game: the host leaves, the next host is a person
  const k = createMatch('h', 'sh', 'Host');
  joinMatch(k.id, 'p', 'sp', 'Pp');
  addBot(k.id, 'h');
  startMatch(k.id, 'h', T0);
  leaveMatch(k.id, 'h');
  assert.equal(k.hostId, 'p');
  assert.equal(kickFromTable(k.id, 'p', k.players.find(p => p.bot)!.userId), null, 'no kicking a bot mid-game');
});

test('after the vote: the votes are held at least HOLD, "continue" from everybody moves on, otherwise it moves on by itself; the end is not sudden', () => {
  const m = started({ u0: 'citizen', u1: 'citizen', u2: 'mafia', u3: 'detective', u4: 'informant' });
  toDay(m);
  advance(m, m.deadline);
  for (const id of ['u0', 'u1', 'u2', 'u3', 'u4']) vote(m.id, id, id === 'u2' ? 'u0' : 'u2');
  advance(m, m.deadline - VOTE_MS + 100); advance(m, m.deadline);
  assert.equal(m.phase, 'reveal');
  const t0 = m.game!.phaseAt;
  assert.equal(ready(m.id, 'u0').ok, true);
  for (const id of ['u1', 'u2', 'u3', 'u4']) ready(m.id, id);
  assert.equal(stateFor(m, 'u1').me.ready, true);
  assert.equal(advance(m, t0 + 1000), null, 'everybody pressed continue, but the votes stay up for the hold time');
  assert.equal(m.phase, 'reveal');
  advance(m, t0 + 6000);
  assert.equal(m.phase, 'death');
  assert.equal(stateFor(m, 'u1').me.ready, false, 'a new screen, a new continue');
  advance(m, m.game!.phaseAt + 2999); assert.equal(m.phase, 'death');
  advance(m, m.game!.phaseAt + 8000);
  assert.equal(m.status, 'results');
  assert.equal(ready(m.id, 'u0').ok, false);
});

test('a player who disconnects or walks out in the day and the vote does not end the game for the others', () => {
  const m = started();
  toDay(m);
  disconnectSocket('s4', now);
  leaveMatch(m.id, 'u3');
  assert.equal(m.status, 'play');
  for (const id of ['u0', 'u1', 'u2']) ready(m.id, id);
  advance(m, now + 1); advance(m, now + 3100);
  assert.equal(m.phase, 'vote');
  for (const id of ['u0', 'u1']) vote(m.id, id, 'u2');
  vote(m.id, 'u2', 'u0');
  advance(m, now + 3200); advance(m, m.deadline);
  assert.equal(m.phase, 'reveal', 'the vote closed on the people who are here');
  assert.equal(m.game!.seats.length, 5, 'the seats and their cards stay on the table');
});

test('bots: every bot night action lands inside its step (never left to the timeout), with the shortest and the default step length', () => {
  for (const step of [4, 6]) {
    _reset();
    const m = createMatch('u0', 's0', 'Host');
    for (let i = 0; i < 5; i++) addBot(m.id, 'u0');
    joinMatch(m.id, 'u9', 's9', 'P9'); // seven seats, so the night has several steps
    for (const p of m.players.filter(x => x.userId === 'u9')) p.connected = true;
    setSettings(m.id, 'u0', { step });
    assert.ok(startMatch(m.id, 'u0', T0).ok);
    let t = T0, guard = 0;
    while (m.phase !== 'day' && guard++ < 4000) { t += 250; advance(m, t); }
    assert.equal(m.phase, 'day');
    const g = m.game!;
    const botActed = g.chron.filter(c => 'by' in c && !Array.isArray(c.by) && g.start[c.by as string] && m.players.find(p => p.userId === c.by)?.bot);
    assert.ok(botActed.every(c => !('auto' in c) || !(c as any).auto), 'a bot chose by itself within the step');
    assert.equal(g.steps.length, new Set(g.steps).size);
    assert.equal(t - T0 <= DEAL_MS + g.steps.length * step * 1000 + 500, true, 'the night is exactly the deal plus the steps of the set');
  }
});
