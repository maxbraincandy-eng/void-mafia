/**
 * ალიასი (Alias / Taboo) — team word-guessing game. Two teams; on each turn a
 * describer from the active team explains words (out loud, via voice/chat)
 * while teammates guess. Describer marks ✓ (correct, +1) or → (skip, −1).
 * First team to the target score wins. Turn timing lives in the socket layer.
 *
 * Pure logic — no socket.io. Follows the UNO/Blackout service conventions:
 * in-memory Maps, reconnect-aware join, per-viewer safe state, 3h GC.
 */
import { waitAtTable, seatWaiting, canWait } from './tableKit.js';
import { randomBytes } from 'crypto';
import { ALIAS_WORDS } from './aliasWords.js';
import { visibleWatchers } from '../lib/stealth.js';

/**
 * A room is only open while somebody is still in it.
 *
 * Every listing used to go by status alone, so a lobby whose players had all
 * closed the app went on being advertised until the three-hour sweep — and a
 * player tapping it walked into an empty table. Presence is the honest test.
 */
function hasSomeoneIn(players: Array<{ connected: boolean }>): boolean {
  return players.some(p => p.connected);
}


export type AliasStatus = 'waiting' | 'play' | 'finished';

/**
 * What the table knows about someone beyond their name: how they look, and whether they are staff.
 * Looked up from their profile when they sit down; a guest has none of it.
 */
export interface AliasWho {
  avatar?: string;
  avatarUrl?: string | null;
  frame?: string | null;
  /** A moderator or admin, who may remove people from any table they are in. */
  staff?: boolean;
}

export interface AliasPlayer extends Required<AliasWho> {
  userId: string;
  socketId: string;
  nickname: string;
  seat: number;
  connected: boolean;
  team: 0 | 1;
}

/** Someone watching: at the table's screen, on its voice, but not at the table. */
export interface AliasSpectator extends Required<AliasWho> {
  userId: string;
  socketId: string;
  nickname: string;
  connected: boolean;
}

const person = (who: AliasWho = {}): Required<AliasWho> =>
  ({ avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null, staff: !!who.staff });

export interface AliasTurn {
  team: 0 | 1;
  describerId: string;
  endsAt: number;
  correct: number;
  skipped: number;
  /** Words resolved this turn, for the end-of-turn recap (word + gotIt). */
  log: { word: string; got: boolean }[];
}

export interface AliasMatch {
  id: string;
  code: string;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: AliasPlayer[];
  spectators: AliasSpectator[];
  /** Removed by the host or by staff: they do not get back in. */
  kicked: Set<string>;
  /** When each "wake up" was last sent, by `from>to`, so nobody can be buzzed over and over. */
  nudgedAt: Map<string, number>;
  settings: { targetScore: number; roundSeconds: number };
  scores: [number, number];
  deck: string[];
  deckPos: number;
  /** Rotating describer index per team. */
  describerIdx: [number, number];
  activeTeam: 0 | 1;
  turn: AliasTurn | null;
  currentWord: string | null;
  winner: 0 | 1 | null;
  dissolved: boolean;
  round: number;
  createdAt: number;
}

export interface AliasPublicState {
  id: string;
  code: string;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: { userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  settings: { targetScore: number; roundSeconds: number };
  scores: [number, number];
  activeTeam: 0 | 1;
  turn: { team: 0 | 1; describerId: string; describerName: string; endsAt: number; correct: number; skipped: number } | null;
  /** When it's between turns, the player who may press "start" for the active team. */
  nextDescriberId: string | null;
  lastTurnLog: { word: string; got: boolean }[] | null;
  /** The word — only ever populated for the active describer. */
  myWord: string | null;
  amDescriber: boolean;
  myTeam: 0 | 1 | null;
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  amWaiting?: boolean;
  /** The viewer may remove people from this table: they are the host, or staff. */
  canModerate: boolean;
  winner: 0 | 1 | null;
  dissolved: boolean;
  myUserId: string;
  round: number;
}

export interface AliasListItem {
  id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: AliasStatus;
}

/** A table that can be watched: still in its lobby or being played. */
export interface AliasWatchItem extends AliasListItem { spectatorCount: number }

/** A table has room for this many watchers; past it the screen is a crowd, not an audience. */
export const MAX_SPECTATORS = 30;

const matches = new Map<string, AliasMatch>();
const playerMatch = new Map<string, string>();

function code6(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}
function shuffle<T>(a: T[]): T[] { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; }

/**
 * Words dealt lately, by any table. A new deck puts them last, so a second game — in the same room
 * or in another — does not open with words the first has just worn out. In memory only: a restart
 * forgets them, and nothing here needs to outlive one.
 */
const recentlyDealt: string[] = [];
/** Remember at most this much of the bank, so a new deck always has plenty of fresh words to start on. */
const RECENT_CAP = Math.floor(ALIAS_WORDS.length * 0.6);

function noteDealt(word: string): void {
  recentlyDealt.push(word);
  if (recentlyDealt.length > RECENT_CAP) recentlyDealt.shift();
}

/** The whole bank once, shuffled — the words nobody has been dealt lately first. */
function freshDeck(): string[] {
  const recent = new Set(recentlyDealt);
  return [
    ...shuffle(ALIAS_WORDS.filter(w => !recent.has(w))),
    ...shuffle(ALIAS_WORDS.filter(w => recent.has(w))),
  ];
}

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { maxPlayers?: number; targetScore?: number; roundSeconds?: number }, who?: AliasWho): AliasMatch {
  const id = randomBytes(8).toString('hex');
  const m: AliasMatch = {
    id, code: code6(), status: 'waiting', hostId,
    maxPlayers: Math.min(12, Math.max(2, Number(opts.maxPlayers ?? 8))),
    players: [{ userId: hostId, socketId, nickname, seat: 0, connected: true, team: 0, ...person(who) }],
    spectators: [],
    kicked: new Set(),
    nudgedAt: new Map(),
    settings: {
      targetScore: Math.min(100, Math.max(10, Number(opts.targetScore ?? 30))),
      roundSeconds: Math.min(120, Math.max(30, Number(opts.roundSeconds ?? 60))),
    },
    scores: [0, 0], deck: freshDeck(), deckPos: 0,
    describerIdx: [0, 0], activeTeam: 0, turn: null, currentWord: null, winner: null, dissolved: false, round: 0, createdAt: Date.now(),
  };
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref();
  return m;
}

export function getMatch(id: string): AliasMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): AliasMatch | null { for (const m of matches.values()) if (m.code === code && m.status !== 'finished') return m; return null; }
export function getMatchForSocket(socketId: string): AliasMatch | null { for (const m of matches.values()) if (m.players.some(p => p.socketId === socketId)) return m; return null; }
function getWatchedMatchForSocket(socketId: string): AliasMatch | null { for (const m of matches.values()) if (m.spectators.some(s => s.socketId === socketId)) return m; return null; }
export function isSpectator(m: AliasMatch, userId: string): boolean { return m.spectators.some(s => s.userId === userId); }
export function listMatches(): AliasListItem[] {
  return [...matches.values()].filter(m => m.status !== 'finished' && !m.dissolved && hasSomeoneIn(m.players) && (m.status === 'waiting' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(m => ({
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status,
  }));
}

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): AliasWatchItem[] {
  return [...matches.values()].filter(m => m.status !== 'finished' && hasSomeoneIn(m.players)).map(m => ({
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, spectatorCount: visibleWatchers(m.spectators).length,
  }));
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): { match: AliasMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const ex = m.players.find(p => p.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.status !== 'waiting') {   // a game is going on: watch it, and sit down when the next one starts
    if (m.status === 'finished' || m.dissolved) return null;
    const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
    if (!w) return null;
    playerMatch.set(userId, matchId);
    return { match: m, isNew: w.isNew };
  }
  if (m.players.length >= m.maxPlayers) return null;
  // Auto-balance onto the smaller team.
  const t0 = m.players.filter(p => p.team === 0).length, t1 = m.players.filter(p => p.team === 1).length;
  m.players.push({ userId, socketId, nickname, seat: m.players.length, connected: true, team: t0 <= t1 ? 0 : 1, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Watch a table. Allowed in the lobby and in play, never at a table that has finished.
 *
 * A spectator is not a player: no team, no seat, no word, and they are not counted when the table
 * is full or when it is time to start. Someone who is already playing and asks to watch their own
 * table is simply back at it. `isNew` is true when the audience grew, so the players can be told.
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): { match: AliasMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished' || m.kicked.has(userId)) return null;
  const player = m.players.find(p => p.userId === userId);
  if (player) { player.socketId = socketId; player.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  const ex = m.spectators.find(s => s.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; ex.nickname = nickname; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.spectators.length >= MAX_SPECTATORS) return null;
  m.spectators.push({ userId, socketId, nickname, connected: true, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/** A spectator walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  (m as { waiting?: Set<string> }).waiting?.delete(userId);
  m.spectators = m.spectators.filter(s => s.userId !== userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/**
 * The last player has gone. A table with people still watching stays, closed, so they are told it
 * is over instead of staring at a game that will never move; with nobody left it is deleted.
 */
function closeOrDelete(m: AliasMatch): AliasMatch | null {
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  m.status = 'finished';
  m.dissolved = true;
  m.turn = null; m.currentWord = null;
  return m;
}

export function switchTeam(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'waiting') return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p) return null;
  p.team = p.team === 0 ? 1 : 0;
  return m;
}

/**
 * A player leaves the table — by choice, or because they were removed. The table goes on without
 * them: the host passes to someone else, the turn of a describer who left is cut short, and the
 * game ends only if a team is left with nobody to play it (or nobody is left at all).
 *
 * It used to end the match for everybody the moment anyone walked out mid-game, which threw the
 * rest of the table out of a game they were enjoying — and left some of them holding a screen for
 * a table that no longer existed.
 */
function removePlayer(m: AliasMatch, userId: string): AliasMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  if (!m.players.some(p => p.userId === userId)) return m;
  m.players = m.players.filter(p => p.userId !== userId);
  m.players.forEach((p, i) => { p.seat = i; });
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === userId) m.hostId = (m.players.find(p => p.connected) ?? m.players[0]!).userId;
  if (m.status === 'play') {
    const bothTeams = [0, 1].every(t => m.players.some(p => p.team === t));
    if (!bothTeams) { m.status = 'finished'; m.dissolved = true; m.turn = null; m.currentWord = null; return m; }
    // The describer left: their clock stops now, and the other team's turn comes round.
    if (m.turn && m.turn.describerId === userId) m.turn.endsAt = Date.now();
  }
  return m;
}

export function leaveMatch(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): AliasMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

/**
 * Remove someone from the table. The host may, and so may staff — a moderator or admin who is at
 * the table. A host can be removed too (by staff), and the table passes to someone else. The
 * person removed cannot sit back down at this table.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: AliasMatch | null; target: AliasPlayer | AliasSpectator } | null {
  const m = matches.get(matchId);
  if (!m || targetUserId === byUserId) return null;
  const by = m.players.find(p => p.userId === byUserId) ?? m.spectators.find(s => s.userId === byUserId);
  if (byUserId !== m.hostId && !by?.staff) return null;
  const player = m.players.find(p => p.userId === targetUserId);
  const target = player ?? m.spectators.find(s => s.userId === targetUserId);
  if (!target) return null;
  m.kicked.add(targetUserId);
  return { match: player ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || targetUserId === byUserId) return null;
  if (!m.players.some(p => p.userId === targetUserId && p.connected)) return null;
  m.hostId = targetUserId;
  return m;
}

/** A player can be buzzed by the same person only this often. */
export const NUDGE_COOLDOWN_MS = 8_000;

/**
 * "Wake up": one player pokes another. Players only — a watcher is not heard, and does not poke
 * either. Returns who it is from, `'cooldown'` if they did it a moment ago, or null if it is not
 * allowed.
 */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: AliasPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  const by = m?.players.find(p => p.userId === byUserId);
  const to = m?.players.find(p => p.userId === targetUserId);
  if (!m || !by || !to || by === to) return null;
  const key = `${byUserId}>${targetUserId}`;
  if (now - (m.nudgedAt.get(key) ?? 0) < NUDGE_COOLDOWN_MS) return 'cooldown';
  m.nudgedAt.set(key, now);
  return { from: by.nickname, to };
}

/** Re-attach a player who came back on a new socket. See liesService.resumeForUser. */
export function resumeForUser(userId: string, socketId: string): AliasMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m || m.dissolved || m.status === 'finished') { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(pl => pl.userId === userId);
  if (p) { p.socketId = socketId; p.connected = true; return m; }
  const s = m.spectators.find(sp => sp.userId === userId);
  if (s) { s.socketId = socketId; s.connected = true; return m; }
  playerMatch.delete(userId);
  return null;
}

export function disconnectSocket(socketId: string): string | null {
  // A watcher who drops is simply gone — nothing waits for them. If they are back in a moment (a
  // reload), the client sits down to watch again.
  const watched = getWatchedMatchForSocket(socketId);
  if (watched) {
    const who = watched.spectators.find(sp => sp.socketId === socketId)!;
    leaveSpectator(watched.id, who.userId);
    return watched.id;
  }
  const m = getMatchForSocket(socketId);
  if (!m) return null;
  const p = m.players.find(pl => pl.socketId === socketId)!;
  if (m.status === 'waiting' || m.status === 'finished') { leaveMatch(m.id, p.userId); return m.id; }
  p.connected = false;
  return m.id;
}

/** Explicit leave during active play — end the match for everyone. */
export function dissolveMatch(matchId: string, leaverId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  playerMatch.delete(leaverId);
  m.players = m.players.filter(p => p.userId !== leaverId);
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === leaverId) m.hostId = m.players[0]!.userId;
  m.status = 'finished';
  m.dissolved = true;
  m.turn = null; m.currentWord = null;
  return m;
}

function drawWord(m: AliasMatch): string {
  if (m.deckPos >= m.deck.length) { m.deck = freshDeck(); m.deckPos = 0; }
  const word = m.deck[m.deckPos++]!;
  noteDealt(word);
  return word;
}

export function startMatch(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'waiting') return null;
  if (m.players.filter(p => p.team === 0).length < 1 || m.players.filter(p => p.team === 1).length < 1) return null;
  if (m.players.length < 2) return null;
  m.status = 'play';
  m.scores = [0, 0];
  m.round = 1;
  m.activeTeam = 0;
  m.describerIdx = [0, 0];
  m.turn = null;
  m.currentWord = null;
  m.winner = null;
  return m;
}

/** The next describer of the active team starts their timed turn. */
export function startTurn(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.turn) return null;
  const team = m.activeTeam;
  const teamPlayers = m.players.filter(p => p.team === team && p.connected);
  if (teamPlayers.length === 0) return null;
  const describer = teamPlayers[m.describerIdx[team] % teamPlayers.length]!;
  // Only the designated describer may start.
  if (describer.userId !== byUserId) return null;
  m.turn = { team, describerId: describer.userId, endsAt: Date.now() + m.settings.roundSeconds * 1000, correct: 0, skipped: 0, log: [] };
  m.currentWord = drawWord(m);
  return m;
}

/** Describer marks the current word. got=true → +1, got=false → skip (−1, min 0). */
export function markWord(matchId: string, byUserId: string, got: boolean): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.turn || m.turn.describerId !== byUserId) return null;
  if (m.turn.endsAt <= Date.now()) return null;
  const word = m.currentWord ?? '';
  m.turn.log.push({ word, got });
  if (got) { m.turn.correct++; m.scores[m.turn.team]++; }
  else { m.turn.skipped++; m.scores[m.turn.team] = Math.max(0, m.scores[m.turn.team] - 1); }
  if (m.scores[m.turn.team] >= m.settings.targetScore) {
    m.winner = m.turn.team;
    m.status = 'finished';
    m.currentWord = null;
    return m;
  }
  m.currentWord = drawWord(m);
  return m;
}

/** Called by the turn timer when time is up. Advances to the other team. */
export function endTurn(matchId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.turn) return null;
  m.describerIdx[m.turn.team]++;
  (m as any)._lastTurnLog = m.turn.log;
  m.turn = null;
  m.currentWord = null;
  m.activeTeam = m.activeTeam === 0 ? 1 : 0;
  m.round++;
  return m;
}

export function rematch(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'finished' || m.hostId !== byUserId) return null;
  m.status = 'waiting';
  m.players = m.players.filter(p => p.connected);
  if (m.players.length === 0) { matches.delete(matchId); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = m.players[0]!.userId;
  seatWaiting(m, m.maxPlayers, w => ({ userId: w.userId, socketId: w.socketId, nickname: w.nickname, seat: m.players.length, connected: true, team: (m.players.filter(p => p.team === 0).length <= m.players.filter(p => p.team === 1).length ? 0 : 1) as 0 | 1, ...person(w) }));
  m.players.forEach((p, i) => { p.seat = i; });
  // The deck is not reshuffled: this table has already seen everything behind deckPos, and a rematch
  // that dealt those words again would be a game played from memory.
  m.scores = [0, 0];
  m.describerIdx = [0, 0]; m.activeTeam = 0; m.turn = null; m.currentWord = null; m.winner = null; m.dissolved = false; m.round = 0;
  (m as any)._lastTurnLog = null;
  return m;
}

export function getSafeState(m: AliasMatch, viewerUserId: string): AliasPublicState {
  const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
  const amDescriber = !!(m.turn && m.turn.describerId === viewerUserId);
  const describerName = m.turn ? (m.players.find(p => p.userId === m.turn!.describerId)?.nickname ?? '?') : '';
  let nextDescriberId: string | null = null;
  if (m.status === 'play' && !m.turn) {
    const tp = m.players.filter(p => p.team === m.activeTeam && p.connected);
    if (tp.length) nextDescriberId = tp[m.describerIdx[m.activeTeam] % tp.length]!.userId;
  }
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
    players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, seat: p.seat, connected: p.connected, team: p.team, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame })),
    // The owner who watches in stealth is not listed, nor counted anywhere (lib/stealth.ts) — they still get this state.
    spectators: visibleWatchers(m.spectators.filter(sp => sp.connected)).map(sp => ({ userId: sp.userId, nickname: sp.nickname, avatar: sp.avatar, avatarUrl: sp.avatarUrl, frame: sp.frame })),
    settings: m.settings, scores: m.scores, activeTeam: m.activeTeam,
    turn: m.turn ? { team: m.turn.team, describerId: m.turn.describerId, describerName, endsAt: m.turn.endsAt, correct: m.turn.correct, skipped: m.turn.skipped } : null,
    nextDescriberId,
    lastTurnLog: (m as any)._lastTurnLog ?? null,
    myWord: amDescriber ? m.currentWord : null,
    amDescriber,
    myTeam: viewer?.team ?? null,
    amSpectator: !viewer && isSpectator(m, viewerUserId),
    amWaiting: !viewer && isSpectator(m, viewerUserId) && !!(m as { waiting?: Set<string> }).waiting?.has(viewerUserId),
    canModerate: viewerUserId === m.hostId || !!(viewer?.staff || m.spectators.find(sp => sp.userId === viewerUserId)?.staff),
    winner: m.winner,
    dissolved: m.dissolved,
    myUserId: viewerUserId,
    round: m.round,
  };
}

/** The voice room of a match is named after it — the client and the token route both rely on this. */
export const aliasVoiceRoom = (matchId: string): string => `alias_${matchId}`;

/**
 * Who may be HEARD in a match's voice room.
 *
 * Only the players. A spectator listens, and so does anyone else who turns up in the room — a
 * stranger who knows the match id gets a token like anybody, but not a microphone. Returns null for
 * a room that is not an Alias one, so the token route can leave every other game alone.
 *
 * This is decided here, from who is actually at the table, and not from anything the asker says —
 * the token route takes the identity from the query string, so a spectator's own phone cannot be
 * what keeps them quiet.
 */
export function aliasVoiceRights(room: string, identity: string): { canPublish: boolean } | null {
  const prefix = aliasVoiceRoom('');
  if (!room.startsWith(prefix)) return null;
  const m = matches.get(room.slice(prefix.length));
  return { canPublish: !!m && m.players.some(p => p.userId === identity) };
}

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
