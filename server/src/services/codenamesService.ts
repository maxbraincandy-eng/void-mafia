/**
 * Codenames — two teams, a 5×5 word grid secretly coloured (9/8 team words,
 * 7 neutral, 1 assassin). Each team's spymaster (who alone sees the key) gives
 * a one-word clue + number; their operatives tap words. Reveal your own colour
 * to keep going, anything else ends the turn; the assassin loses instantly.
 * First team to reveal all its words wins. Untimed. UNO/Blackout conventions.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared
 * kit's (tableKit.ts); what happens to the game when somebody walks out is here.
 */
import { randomBytes } from 'crypto';
import { CODENAMES_WORDS } from './codenamesWords.js';
import { isListed, bornPrivate } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };

export type CnStatus = 'waiting' | 'play' | 'finished';
// Card colour: 0/1 = team, 2 = neutral, 3 = assassin.
export type CnColor = 0 | 1 | 2 | 3;

export interface CnPlayer extends Seat { seat: number; team: 0 | 1; isSpymaster: boolean }
export interface CnCard { word: string; color: CnColor; revealed: boolean }
export interface CnLogEntry { kind: 'clue' | 'guess' | 'pass' | 'end'; team: 0 | 1; text: string }

export interface CnMatch extends Table<CnPlayer> {
  id: string; code: string; status: CnStatus; hostId: string; maxPlayers: number;
  players: CnPlayer[];
  board: CnCard[];
  startingTeam: 0 | 1;
  turnTeam: 0 | 1;
  clue: { word: string; number: number } | null;
  guessesLeft: number;
  remaining: [number, number];
  winner: 0 | 1 | null;
  assassinFired: boolean;
  dissolved: boolean;
  log: CnLogEntry[];
  createdAt: number;
}

export interface CnPublicCard { word: string; revealed: boolean; color: CnColor | null }
export interface CnPublicState {
  id: string; code: string; status: CnStatus; hostId: string; maxPlayers: number;
  players: { userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1; isSpymaster: boolean; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  board: CnPublicCard[];
  startingTeam: 0 | 1;
  turnTeam: 0 | 1;
  clue: { word: string; number: number } | null;
  guessesLeft: number;
  remaining: [number, number];
  winner: 0 | 1 | null;
  assassinFired: boolean;
  dissolved: boolean;
  log: CnLogEntry[];
  myTeam: 0 | 1 | null;
  amSpymaster: boolean;
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: they are the host, or staff. */
  canModerate: boolean;
  myUserId: string;
}

export interface CnListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: CnStatus }
/** A table that can be watched: still in its lobby or being played. */
export interface CnWatchItem extends CnListItem { spectatorCount: number }

const matches = new Map<string, CnMatch>();
/** Which table each person is at — as a player or as a watcher. One at a time. */
const playerMatch = new Map<string, string>();
const code6 = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join(''); };
function shuffle<T>(a: T[]): T[] { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; }

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { maxPlayers?: number }, who?: Who): CnMatch {
  const id = randomBytes(8).toString('hex');
  const m: CnMatch = {
    id, code: code6(), status: 'waiting', hostId,
    maxPlayers: Math.min(16, Math.max(4, Number(opts.maxPlayers ?? 8))),
    players: [{ userId: hostId, socketId, nickname, seat: 0, connected: true, team: 0, isSpymaster: false, ...person(who) }],
    spectators: [], kicked: new Set(), ...bornPrivate('cn', hostId), nudgedAt: new Map(),
    board: [], startingTeam: 0, turnTeam: 0, clue: null, guessesLeft: 0, remaining: [0, 0], winner: null, assassinFired: false, dissolved: false, log: [], createdAt: Date.now(),
  };
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref();
  return m;
}

export function getMatch(id: string): CnMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): CnMatch | null { for (const m of matches.values()) if (m.code === code && m.status !== 'finished') return m; return null; }
export function getMatchForSocket(socketId: string): CnMatch | null { for (const m of matches.values()) if (m.players.some(p => p.socketId === socketId)) return m; return null; }
function getWatchedMatchForSocket(socketId: string): CnMatch | null { for (const m of matches.values()) if (m.spectators.some(s => s.socketId === socketId)) return m; return null; }
export function isSpectator(m: CnMatch, userId: string): boolean { return isWatcher(m, userId); }

const listItem = (m: CnMatch): CnListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status,
});
export function listMatches(): CnListItem[] { return [...matches.values()].filter(m => isListed(m) && m.status === 'waiting' && hasSomeoneIn(m.players)).map(listItem); }

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): CnWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && hasSomeoneIn(m.players))
    .map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: CnMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const ex = m.players.find(p => p.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.status !== 'waiting' || m.players.length >= m.maxPlayers) return null;
  // Somebody who was watching the lobby and now takes a seat is no longer in the audience.
  dropWatcher(m, userId);
  const t0 = m.players.filter(p => p.team === 0).length, t1 = m.players.filter(p => p.team === 1).length;
  m.players.push({ userId, socketId, nickname, seat: m.players.length, connected: true, team: t0 <= t1 ? 0 : 1, isSpymaster: false, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Watch a table — in the lobby or in play, never one that has finished. A watcher sees exactly what an
 * operative sees: the words, and the colours of the cards already turned over. Never the key.
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: CnMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished') return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/** The game is over for whoever is left: nobody wins, and everyone — the watchers too — is told. */
function dissolve(m: CnMatch): CnMatch {
  m.status = 'finished';
  m.dissolved = true;
  m.winner = null;
  m.clue = null;
  m.guessesLeft = 0;
  return m;
}

/**
 * The last player has gone. A table with people still watching stays, closed, so they are told it is
 * over instead of staring at a board that will never move; with nobody left it is deleted.
 */
function closeOrDelete(m: CnMatch): CnMatch | null {
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  return dissolve(m);
}

export function switchTeam(matchId: string, userId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'waiting') return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p) return null;
  p.team = p.team === 0 ? 1 : 0;
  p.isSpymaster = false;
  return m;
}

export function setSpymaster(matchId: string, userId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'waiting') return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p) return null;
  // One spymaster per team — clear teammates', toggle self.
  const wasIt = p.isSpymaster;
  m.players.filter(pl => pl.team === p.team).forEach(pl => { pl.isSpymaster = false; });
  p.isSpymaster = !wasIt;
  return m;
}

/**
 * A player leaves the table — by choice, or because they were removed. The table goes on without them
 * whenever it can:
 *  - the host passes to somebody still there (a connected player first);
 *  - in the lobby and on the results screen they are simply gone;
 *  - in play, each team needs a spymaster AND at least one operative, as it did to start. If a spymaster
 *    walks out, an operative of the same team (a connected one, if there is one) takes over the key. If a
 *    team is left with fewer than two players nobody can play it any more, and the game ends for everyone
 *    as `dissolved`. So the team whose turn it is always still has somebody to give the clue and somebody
 *    to guess: a turn never waits on a person who has gone.
 *
 * It used to end the match for everybody the moment anyone walked out mid-game (and the host walking out
 * of a lobby closed it), which threw the rest of the table out of a game they were playing.
 */
function removePlayer(m: CnMatch, userId: string): CnMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  if (!m.players.some(p => p.userId === userId)) return m;
  m.players = m.players.filter(p => p.userId !== userId);
  m.players.forEach((p, i) => { p.seat = i; });
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === userId) m.hostId = nextHost(m.players)!;
  if (m.status === 'play') {
    for (const team of [0, 1] as const) {
      const tp = m.players.filter(p => p.team === team);
      if (tp.length < 2) return dissolve(m);
      if (!tp.some(p => p.isSpymaster)) (tp.find(p => p.connected) ?? tp[0]!).isSpymaster = true;
    }
  }
  return m;
}

export function leaveMatch(matchId: string, userId: string): CnMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): CnMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

/**
 * Remove someone from the table. The host may, and so may staff at the table. A host can be removed too
 * (by staff), and the table passes on. The person removed cannot sit back down at this table.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: CnMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): CnMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}

/** "Wake up": players only, never oneself, once every few seconds per pair. */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: CnPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

/** Re-attach a player or a watcher who came back on a new socket. See liesService.resumeForUser. */
export function resumeForUser(userId: string, socketId: string): CnMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m || m.dissolved || m.status === 'finished') { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(pl => pl.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p) { playerMatch.delete(userId); return null; }
  p.socketId = socketId;
  p.connected = true;
  return m;
}

export function disconnectSocket(socketId: string): string | null {
  // A watcher who drops is simply gone — nothing waits for them. A reload sits them down again.
  const watched = getWatchedMatchForSocket(socketId);
  if (watched) {
    const who = watched.spectators.find(s => s.socketId === socketId)!;
    leaveSpectator(watched.id, who.userId);
    return watched.id;
  }
  const m = getMatchForSocket(socketId);
  if (!m) return null;
  const p = m.players.find(pl => pl.socketId === socketId)!;
  if (m.status === 'waiting' || m.status === 'finished') { leaveMatch(m.id, p.userId); return m.id; }
  // In play the seat is kept: a dropped phone comes back through resume.
  p.connected = false;
  return m.id;
}

function buildBoard(startingTeam: 0 | 1): { board: CnCard[]; remaining: [number, number] } {
  const words = shuffle(CODENAMES_WORDS).slice(0, 25);
  const other = startingTeam === 0 ? 1 : 0;
  const colors: CnColor[] = [];
  for (let i = 0; i < 9; i++) colors.push(startingTeam);
  for (let i = 0; i < 8; i++) colors.push(other);
  for (let i = 0; i < 7; i++) colors.push(2);
  colors.push(3);
  const shuffled = shuffle(colors);
  const board = words.map((word, i) => ({ word, color: shuffled[i]!, revealed: false }));
  const remaining: [number, number] = [0, 0];
  remaining[startingTeam] = 9; remaining[other] = 8;
  return { board, remaining };
}

export function startMatch(matchId: string, byUserId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'waiting') return null;
  for (const team of [0, 1] as const) {
    const tp = m.players.filter(p => p.team === team);
    if (tp.length < 2) return null;                     // need spymaster + ≥1 operative
    if (!tp.some(p => p.isSpymaster)) return null;       // need a spymaster
  }
  m.startingTeam = Math.random() < 0.5 ? 0 : 1;
  const b = buildBoard(m.startingTeam);
  m.board = b.board; m.remaining = b.remaining;
  m.turnTeam = m.startingTeam;
  m.clue = null; m.guessesLeft = 0; m.winner = null; m.assassinFired = false; m.log = [];
  m.status = 'play';
  return m;
}

export function giveClue(matchId: string, userId: string, word: string, number: number): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.clue) return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p || p.team !== m.turnTeam || !p.isSpymaster) return null;
  const w = String(word ?? '').trim().slice(0, 24);
  if (!w) return null;
  const n = Math.min(9, Math.max(1, Math.floor(Number(number) || 1)));
  m.clue = { word: w, number: n };
  m.guessesLeft = n + 1;
  m.log.push({ kind: 'clue', team: m.turnTeam, text: `${w} · ${n}` });
  return m;
}

function endTurn(m: CnMatch): void {
  m.turnTeam = m.turnTeam === 0 ? 1 : 0;
  m.clue = null;
  m.guessesLeft = 0;
}

export function guessCard(matchId: string, userId: string, index: number): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.clue || m.guessesLeft <= 0) return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p || p.team !== m.turnTeam || p.isSpymaster) return null; // operatives of the active team only
  const card = m.board[index];
  if (!card || card.revealed) return null;
  card.revealed = true;
  m.log.push({ kind: 'guess', team: m.turnTeam, text: card.word });

  if (card.color === 3) { // assassin → active team loses
    m.assassinFired = true;
    m.winner = m.turnTeam === 0 ? 1 : 0;
    m.status = 'finished';
    return m;
  }
  if (card.color === 2) { endTurn(m); return m; } // neutral → turn ends

  // A team card was revealed.
  const owner = card.color as 0 | 1;
  m.remaining[owner] = Math.max(0, m.remaining[owner] - 1);
  if (m.remaining[owner] === 0) { m.winner = owner; m.status = 'finished'; return m; }

  if (owner === m.turnTeam) {
    m.guessesLeft -= 1;
    if (m.guessesLeft <= 0) endTurn(m);
  } else {
    endTurn(m); // revealed the opponent's word → free reveal, turn ends
  }
  return m;
}

export function passTurn(matchId: string, userId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.clue) return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p || p.team !== m.turnTeam || p.isSpymaster) return null;
  m.log.push({ kind: 'pass', team: m.turnTeam, text: 'გადაცემა' });
  endTurn(m);
  return m;
}

export function rematch(matchId: string, byUserId: string): CnMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'finished' || m.hostId !== byUserId) return null;
  m.status = 'waiting';
  const gone = m.players.filter(p => !p.connected);
  m.players = m.players.filter(p => p.connected);
  for (const p of gone) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players.forEach((p, i) => { p.seat = i; });
  if (m.players.length === 0) { matches.delete(matchId); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(m.players)!;
  m.board = []; m.clue = null; m.guessesLeft = 0; m.remaining = [0, 0]; m.winner = null; m.assassinFired = false; m.dissolved = false; m.log = [];
  return m;
}

export function getSafeState(m: CnMatch, viewerUserId: string): CnPublicState {
  const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
  // The key is the spymasters' alone until the game is over. A watcher is not a player, so it sees what an
  // operative sees: the words, and the colours of the cards already turned over.
  const sees = !!viewer?.isSpymaster || m.status === 'finished';
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
    players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, seat: p.seat, connected: p.connected, team: p.team, isSpymaster: p.isSpymaster, ...lookOf(p) })),
    spectators: publicWatchers(m),
    board: m.board.map(c => ({ word: c.word, revealed: c.revealed, color: (sees || c.revealed) ? c.color : null })),
    startingTeam: m.startingTeam, turnTeam: m.turnTeam, clue: m.clue, guessesLeft: m.guessesLeft, remaining: m.remaining,
    winner: m.winner, assassinFired: m.assassinFired, dissolved: m.dissolved, log: m.log.slice(-30),
    myTeam: viewer?.team ?? null, amSpymaster: !!viewer?.isSpymaster, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

/** The voice room of a match is named after it — the client (`codenames_<matchId>`) and the token route both rely on this. */
export const codenamesVoiceRoom = (matchId: string): string => `codenames_${matchId}`;

/**
 * Who may be HEARD in a match's voice room: the players. A watcher, or anybody else who knows the id, only
 * listens. Null for a room that is not a Codenames one.
 */
export const codenamesVoiceRights = voiceRights('codenames', id => matches.get(id) ?? null);

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void {
  const m = matches.get(id);
  if (!m) return;
  matches.delete(id);
  for (const p of [...m.players, ...m.spectators]) if (playerMatch.get(p.userId) === id) playerMatch.delete(p.userId);
}
