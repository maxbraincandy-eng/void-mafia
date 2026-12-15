/** Shared table chat and "back to the lobby": npx tsx --test src/services/tableChatLobby.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { chatSay, chatMute, chatHistory, CHAT_GAP_MS, CHAT_KEEP } from './tableChat.js';
import { terminateToLobby, returnToLobby, sweepFinished, RETURN_MS, type LobbyOps } from './tableLobby.js';
import { addWatcher } from './tableKit.js';
import { setWatchHidden, _resetStealthForTests } from '../lib/stealth.js';
import * as alias from './aliasService.js';
import * as guess from './guessService.js';
import * as lies from './liesService.js';
import * as www from './wwwService.js';

const seat = (userId: string, staff = false) => ({ userId, socketId: `s_${userId}`, nickname: userId.toUpperCase(), connected: true, avatar: '', avatarUrl: null, frame: null, staff });
const table = () => ({ id: 't', hostId: 'h', players: [seat('h'), seat('p')], spectators: [] as ReturnType<typeof seat>[], kicked: new Set<string>(), nudgedAt: new Map<string, number>() });

test('players and watchers write; strangers do not; lines are cleaned and capped', () => {
  const m = table(); addWatcher(m, 'w', 'sw', 'Watcher');
  const a = chatSay(m, 'p', '  hi\n there  ', 1000);
  assert.ok(a && typeof a === 'object' && a.text === 'hi there' && !a.watcher);
  const b = chatSay(m, 'w', 'x'.repeat(500), 1000);
  assert.ok(b && typeof b === 'object' && b.watcher && b.text.length === 200);
  assert.equal(chatSay(m, 'nobody', 'hi'), null);
  assert.equal(chatSay(m, 'p', '   '), null);
});

test('rate limit, mute (host or staff only, never the host) and ring buffer', () => {
  const m = table(); addWatcher(m, 'w', 'sw', 'W'); m.spectators.push(seat('mod', true));
  assert.ok(chatSay(m, 'p', 'a', 0)); assert.equal(chatSay(m, 'p', 'b', CHAT_GAP_MS - 1), 'slow'); assert.ok(chatSay(m, 'p', 'c', CHAT_GAP_MS));
  assert.equal(chatMute(m, 'p', 'w', true), false);      // a player may not
  assert.equal(chatMute(m, 'h', 'h', true), false);      // nor the host himself
  assert.equal(chatMute(m, 'h', 'w', true), true);
  assert.equal(chatSay(m, 'w', 'hello', 99999), 'muted');
  assert.equal(chatMute(m, 'mod', 'w', false), true);    // staff may, and may undo
  assert.ok(chatSay(m, 'w', 'hello', 99999));
  for (let i = 0; i < CHAT_KEEP + 20; i++) chatSay(m, 'h', `l${i}`, 1e6 + i * 5000);
  assert.equal(chatHistory(m, 500).length, CHAT_KEEP);
});

test('a watcher who sits unseen cannot write (it would give them away)', () => {
  _resetStealthForTests();
  const m = table(); addWatcher(m, 'ghost', 'sg', 'Ghost');
  setWatchHidden('ghost', true);
  assert.equal(chatSay(m, 'ghost', 'boo'), 'hidden');
  setWatchHidden('ghost', false);
  assert.ok(chatSay(m, 'ghost', 'boo'));
  _resetStealthForTests();
});

test('lobby ops: only the host terminates, only at a game going on; players return a finished game; the sweeper waits', () => {
  const m: any = { ...table(), status: 'play' };
  const ops: LobbyOps<any> = { all: () => [m], get: () => m, over: 'finished', lobby: 'waiting', rematch: (_id, by) => (m.status === 'finished' && by === m.hostId ? (m.status = 'waiting', m) : null) };
  assert.equal(terminateToLobby(ops, 't', 'p'), null);
  assert.ok(terminateToLobby(ops, 't', 'h')); assert.equal(m.status, 'waiting');
  assert.equal(terminateToLobby(ops, 't', 'h'), null);      // already the lobby
  m.status = 'finished';
  assert.equal(returnToLobby(ops, 't', 'stranger'), null);
  const since = new Map<string, number>();
  assert.equal(sweepFinished(ops, since, 0).length, 0);
  assert.equal(sweepFinished(ops, since, RETURN_MS - 1).length, 0);
  assert.equal(sweepFinished(ops, since, RETURN_MS).length, 1); assert.equal(m.status, 'waiting');
  m.status = 'finished'; assert.ok(returnToLobby(ops, 't', 'p')); assert.equal(m.status, 'waiting');
});

test('real games: terminate puts the table back in its lobby with the seats and the host kept', () => {
  const a = alias.createMatch('ah', 'as1', 'H', {}); alias.joinMatch(a.id, 'a2', 'as2', 'Two'); a.status = 'play'; a.scores = [3, 2];
  const ao: LobbyOps<any> = { all: alias.allMatches, get: alias.getMatch, over: 'finished', lobby: 'waiting', rematch: alias.rematch };
  assert.equal(terminateToLobby(ao, a.id, 'a2'), null);
  assert.ok(terminateToLobby(ao, a.id, 'ah'));
  assert.equal(alias.getMatch(a.id)!.status, 'waiting'); assert.deepEqual(alias.getMatch(a.id)!.scores, [0, 0]); assert.equal(alias.getMatch(a.id)!.players.length, 2);

  const g = guess.createMatch('gh', 'gs1', 'H'); guess.joinMatch(g.id, 'g2', 'gs2', 'Two'); g.status = 'play';
  const go: LobbyOps<any> = { all: guess.allMatches, get: guess.getMatch, over: 'results', lobby: 'lobby', rematch: guess.rematch };
  assert.ok(terminateToLobby(go, g.id, 'gh'));
  assert.equal(guess.getMatch(g.id)!.status, 'lobby'); assert.equal(guess.getMatch(g.id)!.players.length, 2);

  const l = lies.createMatch('lh', 'ls1', 'H', {}); lies.joinMatch(l.id, 'l2', 'ls2', 'Two'); l.status = 'play' as any;
  const lo: LobbyOps<any> = { all: lies.allMatches, get: lies.getMatch, over: 'finished', lobby: 'waiting', rematch: lies.rematch };
  assert.ok(terminateToLobby(lo, l.id, 'lh')); assert.equal(lies.getMatch(l.id)!.status, 'waiting');

  const w = www.createMatch('wh', 'ws1', 'H'); w.status = 'discussion'; w.scores['team_a'] = 4;
  const wo: LobbyOps<any> = { all: www.allMatches, get: www.getMatch, over: 'finished', lobby: 'waiting', rematch: www.rematch };
  assert.ok(terminateToLobby(wo, w.id, 'wh')); assert.equal(www.getMatch(w.id)!.status, 'waiting'); assert.equal(www.getMatch(w.id)!.scores['team_a'], 0);
});
