/**
 * ჯაშუში (Spyfall) — social deduction. Each round one random player is the spy;
 * everyone else learns the round's location + a role. Players interrogate each
 * other by voice; when the discussion timer ends (or the host cuts it short)
 * everyone votes on who the spy is. The spy may instead stop the round at any
 * moment by guessing the location.
 *
 * Scoring per round:
 *   spy caught by vote      → every non-spy +1
 *   vote hits a non-spy     → spy +2
 *   vote ties (spy escapes) → spy +2
 *   spy guesses location    → spy +3
 *   spy guesses wrong       → every non-spy +1
 *
 * Pure logic — no socket.io. Follows the Alias/UNO service conventions:
 * in-memory Maps, reconnect-aware join, per-viewer safe state, 3h GC.
 * Discussion timing lives in the socket layer.
 */
import { randomBytes } from 'crypto';
import { SPYFALL_LOCATIONS, SPYFALL_LOCATION_NAMES } from './spyfallLocations.js';
import { isListed, bornPrivate } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights,
} from './tableKit.js';

export type SpyfallStatus = 'waiting' | 'play' | 'voting' | 'reveal' | 'finished';
/** `spy_left`: the spy walked out of the table mid-round — the round ends, the spy is named, the rest score as if they had caught them. */
export type SpyfallOutcome = 'spy_caught' | 'spy_escaped' | 'wrong_accused' | 'spy_guessed' | 'spy_wrong' | 'spy_left';

/** A round needs this many players at the table: a spy and at least two who know where they are. */
export const MIN_PLAYERS = 3;

/** How long jurors have to respond to a mid-round accusation before it lapses. */
export const ACCUSE_SECONDS = 30;

export interface SpyfallPlayer extends Seat {
  seat: number;
  score: number;
  isSpy: boolean;
  role: string | null;
  vote: string | null; // userId this player voted for (current round)
  accusationUsed: boolean; // spent their one mid-round accusation this round
}

/**
 * A live mid-round accusation (classic Spyfall). One player accuses another;
 * every other connected player is a juror who must agree for the round to end.
 * A single "no" (or the deadline lapsing) dismisses it and resumes discussion.
 */
export interface SpyfallAccusation {
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  agree: string[];    // juror userIds who agreed
  disagree: string[]; // juror userIds who refused
  deadline: number;   // ms epoch — jurors must answer before this
}

export interface SpyfallReveal {
  spyId: string;
  spyName: string;
  location: string;
  locationEmoji: string;
  outcome: SpyfallOutcome;
  accusedName: string | null;
  guessedLocation: string | null;
  votes: { nickname: string; targetName: string }[];
}

export interface SpyfallMatch extends Table<SpyfallPlayer> {
  id: string;
  code: string;
  status: SpyfallStatus;
  hostId: string;
  maxPlayers: number;
  players: SpyfallPlayer[];
  /** Watching: the table's screen and its voice (listening) — never a role, the location, a ballot or a jury seat. */
  spectators: Seat[];
  kicked: Set<string>;
  nudgedAt: Map<string, number>;
  settings: { rounds: number; discussSeconds: number };
  round: number;
  locationIdx: number | null;
  usedLocationIdxs: number[];
  endsAt: number;
  accusation: SpyfallAccusation | null;
  pausedMsLeft: number | null; // discussion time frozen while an accusation is live
  reveal: SpyfallReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  createdAt: number;
}

export interface SpyfallAccusationView {
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  agreeIds: string[];
  disagreeIds: string[];
  jurorCount: number;
  deadline: number;
}

export interface SpyfallPublicState {
  id: string;
  code: string;
  status: SpyfallStatus;
  hostId: string;
  maxPlayers: number;
  players: { userId: string; socketId: string; nickname: string; seat: number; connected: boolean; score: number; hasVoted: boolean; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** The viewer is watching: they are sent what a player with no role would be — no location, no role, no spy. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: the host, or staff. */
  canModerate: boolean;
  settings: { rounds: number; discussSeconds: number };
  round: number;
  endsAt: number;
  pausedMsLeft: number | null;
  locations: { name: string; emoji: string }[];
  amSpy: boolean;
  myLocation: string | null;
  myLocationEmoji: string | null;
  myRole: string | null;
  myVote: string | null;
  accusation: SpyfallAccusationView | null;
  myAccusationUsed: boolean;
  reveal: SpyfallReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  myUserId: string;
}

export interface SpyfallListItem {
  id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: SpyfallStatus;
  /** The table's settings, for the card (shared table entry). */
  rounds: number; discussSeconds: number;
}

/** A table that can be watched: in its lobby or being played. */
export interface SpyfallWatchItem extends SpyfallListItem { spectatorCount: number }

const matches = new Map<string, SpyfallMatch>();
const playerMatch = new Map<string, string>();

function code6(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}
function shuffle<T>(a: T[]): T[] { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; }

function newPlayer(userId: string, socketId: string, nickname: string, seat: number, who?: Who): SpyfallPlayer {
  return { userId, socketId, nickname, seat, connected: true, score: 0, isSpy: false, role: null, vote: null, accusationUsed: false, ...person(who) };
}

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { maxPlayers?: number; rounds?: number; discussSeconds?: number }, who?: Who): SpyfallMatch {
  const id = randomBytes(8).toString('hex');
  const m: SpyfallMatch = {
    id, code: code6(), status: 'waiting', hostId,
    maxPlayers: Math.min(10, Math.max(3, Number(opts.maxPlayers ?? 8))),
    players: [newPlayer(hostId, socketId, nickname, 0, who)],
    spectators: [], kicked: new Set(), ...bornPrivate('spy', hostId), nudgedAt: new Map(),
    settings: {
      rounds: Math.min(10, Math.max(1, Number(opts.rounds ?? 3))),
      discussSeconds: Math.min(600, Math.max(120, Number(opts.discussSeconds ?? 300))),
    },
    round: 0, locationIdx: null, usedLocationIdxs: [], endsAt: 0, accusation: null, pausedMsLeft: null,
    reveal: null, winnerIds: [], dissolved: false, createdAt: Date.now(),
  };
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref();
  return m;
}

export function getMatch(id: string): SpyfallMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): SpyfallMatch | null { for (const m of matches.values()) if (m.code === code && m.status !== 'finished') return m; return null; }
export function getMatchForSocket(socketId: string): SpyfallMatch | null { for (const m of matches.values()) if (m.players.some(p => p.socketId === socketId)) return m; return null; }
function getWatchedMatchForSocket(socketId: string): SpyfallMatch | null { for (const m of matches.values()) if (m.spectators.some(s => s.socketId === socketId)) return m; return null; }
export function isSpectator(m: SpyfallMatch, userId: string): boolean { return m.spectators.some(s => s.userId === userId); }

const hostName = (m: SpyfallMatch): string => m.players.find(p => p.userId === m.hostId)?.nickname ?? '?';

export function listMatches(): SpyfallListItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status === 'waiting' && hasSomeoneIn(m.players)).map(m => ({
    id: m.id, code: m.code, hostName: hostName(m),
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds, discussSeconds: m.settings.discussSeconds,
  }));
}

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): SpyfallWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && hasSomeoneIn(m.players)).map(m => ({
    id: m.id, code: m.code, hostName: hostName(m),
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds, discussSeconds: m.settings.discussSeconds, spectatorCount: watcherCount(m),
  }));
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: SpyfallMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const ex = m.players.find(p => p.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.status !== 'waiting' || m.players.length >= m.maxPlayers) return null;
  // Somebody watching who takes a seat is a player from now on, not both.
  dropWatcher(m, userId);
  m.players.push(newPlayer(userId, socketId, nickname, m.players.length, who));
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Watch a table — in the lobby or mid-round, never one that has finished. A watcher is not a player: not
 * counted for "full" or for the three a round needs, never dealt a role, never a juror or a voter, and sent
 * only what a player without a role would see (see getSafeState).
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: SpyfallMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished') return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

/** A watcher walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): SpyfallMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

/** The game cannot go on: it ends for everyone still there, watchers included, who are told why. */
function dissolve(m: SpyfallMatch): void {
  m.status = 'finished';
  m.dissolved = true;
  m.accusation = null;
  m.pausedMsLeft = null;
  m.reveal = null;
  for (const p of m.players) p.vote = null;
}

/**
 * The last player has gone. A table with people still watching stays, closed, so they are told it is over
 * instead of staring at a game that will never move; with nobody left it is deleted.
 */
function closeOrDelete(m: SpyfallMatch): SpyfallMatch | null {
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  dissolve(m);
  return m;
}

/**
 * A player leaves the table — by choice, or because they were removed. It used to end the match for
 * everybody the moment anyone walked out mid-round (and the host walking out of the lobby closed it); now
 * the table goes on without them whenever it can:
 *
 * - the host passes to somebody still there;
 * - in the lobby, between rounds (reveal) and on the results screen, they are simply gone;
 * - mid-round (play or voting) with fewer than three players left, the game ends as `dissolved`;
 * - mid-round, if the SPY walks out, the round ends there: the spy and the location are revealed as at any
 *   round's end (outcome `spy_left`) and everybody else scores +1, as if they had caught the spy — walking
 *   out is no way to deny the others their point. The host goes on to the next round as usual;
 * - mid-round, anybody else: the round goes on. An accusation they made, or that was aimed at them, is called
 *   off (the accuser keeps theirs when it was the accused who left); as a juror their answer no longer counts
 *   and the rest may now be unanimous. In the vote, ballots cast for them are handed back to be cast again,
 *   and if everybody still there has voted, the vote is counted.
 */
function removePlayer(m: SpyfallMatch, userId: string): SpyfallMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const leaver = m.players.find(p => p.userId === userId);
  if (!leaver) return m;
  const inRound = m.status === 'play' || m.status === 'voting';
  // The spy walking out ends the round — decided while they are still at the table, so the reveal can name them.
  if (inRound && leaver.isSpy && m.players.length - 1 >= MIN_PLAYERS) {
    m.accusation = null;
    m.pausedMsLeft = null;
    finishRound(m, 'spy_left', {});
  }
  m.players = m.players.filter(p => p.userId !== userId);
  m.players.forEach((p, i) => { p.seat = i; });
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === userId) m.hostId = nextHost(m.players)!;
  if (m.status !== 'play' && m.status !== 'voting') return m;
  if (m.players.length < MIN_PLAYERS) { dissolve(m); return m; }
  const a = m.accusation;
  if (a) {
    if (a.targetId === userId) cancelAccusation(m, false);
    else if (a.accuserId === userId) cancelAccusation(m);
    else {
      a.agree = a.agree.filter(id => id !== userId);
      a.disagree = a.disagree.filter(id => id !== userId);
      maybeResolveAccusation(m);
    }
  }
  if (m.status === 'voting') {
    for (const p of m.players) if (p.vote === userId) p.vote = null;
    maybeTally(m);
  }
  return m;
}

/** Stand up from the table as a player. The table carries on without them — see removePlayer. */
export function leaveMatch(matchId: string, userId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/**
 * Remove someone from the table. The host may, and so may staff — a moderator or admin who is at the table.
 * A host can be removed too (by staff), and the table passes on. The person removed cannot sit back down.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: SpyfallMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}

/** "Wake up": one player pokes another — players only, once every few seconds per pair. */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: SpyfallPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

/** Re-attach a player — or a watcher — who came back on a new socket. See liesService.resumeForUser. */
export function resumeForUser(userId: string, socketId: string): SpyfallMatch | null {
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
  // A watcher who drops is simply gone — nothing waits for them. A reload sits them down to watch again.
  const watched = getWatchedMatchForSocket(socketId);
  if (watched) {
    const who = watched.spectators.find(sp => sp.socketId === socketId)!;
    leaveSpectator(watched.id, who.userId);
    return watched.id;
  }
  const m = getMatchForSocket(socketId);
  if (!m) return null;
  const p = m.players.find(pl => pl.socketId === socketId)!;
  if (m.status === 'waiting' || m.status === 'finished') { removePlayer(m, p.userId); return m.id; }
  // Mid-game a dropped player keeps their seat and their role: they may be back in a moment.
  p.connected = false;
  // A live accusation may need cleanup: cancel if a principal dropped, else
  // the remaining jurors might now be unanimous.
  if (m.accusation) {
    if (m.accusation.accuserId === p.userId || m.accusation.targetId === p.userId) cancelAccusation(m);
    else maybeResolveAccusation(m);
  }
  // Mid-vote drop: the rest may now all have voted.
  if (m.status === 'voting') maybeTally(m);
  return m.id;
}

function setupRound(m: SpyfallMatch): void {
  // Fresh location, never repeated within the match while options remain.
  let pool = SPYFALL_LOCATIONS.map((_, i) => i).filter(i => !m.usedLocationIdxs.includes(i));
  if (pool.length === 0) { m.usedLocationIdxs = []; pool = SPYFALL_LOCATIONS.map((_, i) => i); }
  const locIdx = pool[Math.floor(Math.random() * pool.length)]!;
  m.locationIdx = locIdx;
  m.usedLocationIdxs.push(locIdx);

  const active = m.players.filter(p => p.connected);
  const spy = active[Math.floor(Math.random() * active.length)]!;
  const roles = shuffle(SPYFALL_LOCATIONS[locIdx]!.roles);
  let r = 0;
  for (const p of m.players) {
    p.vote = null;
    p.accusationUsed = false;
    p.isSpy = p.userId === spy.userId;
    p.role = p.isSpy ? null : roles[r++ % roles.length]!;
  }
  m.status = 'play';
  m.endsAt = Date.now() + m.settings.discussSeconds * 1000;
  m.accusation = null;
  m.pausedMsLeft = null;
  m.reveal = null;
}

export function startMatch(matchId: string, byUserId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'waiting') return null;
  if (m.players.length < MIN_PLAYERS) return null;
  m.round = 1;
  for (const p of m.players) p.score = 0;
  m.winnerIds = [];
  m.usedLocationIdxs = [];
  setupRound(m);
  return m;
}

/** Host cuts discussion short, or the timer fires (byUserId=null). */
export function beginVoting(matchId: string, byUserId: string | null): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.accusation) return null;
  if (byUserId !== null && m.hostId !== byUserId) return null;
  m.status = 'voting';
  for (const p of m.players) p.vote = null;
  return m;
}

function finishRound(m: SpyfallMatch, outcome: SpyfallOutcome, extra: { accusedName?: string | null; guessedLocation?: string | null }): void {
  const spy = m.players.find(p => p.isSpy)!;
  const loc = SPYFALL_LOCATIONS[m.locationIdx!]!;
  if (outcome === 'spy_caught' || outcome === 'spy_wrong' || outcome === 'spy_left') {
    for (const p of m.players) if (!p.isSpy) p.score += 1;
  } else if (outcome === 'spy_escaped' || outcome === 'wrong_accused') {
    spy.score += 2;
  } else if (outcome === 'spy_guessed') {
    spy.score += 3;
  }
  m.reveal = {
    spyId: spy.userId, spyName: spy.nickname,
    location: loc.name, locationEmoji: loc.emoji,
    outcome,
    accusedName: extra.accusedName ?? null,
    guessedLocation: extra.guessedLocation ?? null,
    votes: m.players.filter(p => p.vote).map(p => ({
      nickname: p.nickname,
      targetName: m.players.find(t => t.userId === p.vote)?.nickname ?? '?',
    })),
  };
  m.status = 'reveal';
}

function maybeTally(m: SpyfallMatch): void {
  if (m.status !== 'voting') return;
  const voters = m.players.filter(p => p.connected);
  if (voters.length === 0 || voters.some(p => !p.vote)) return;
  const counts = new Map<string, number>();
  for (const p of m.players) if (p.vote) counts.set(p.vote, (counts.get(p.vote) ?? 0) + 1);
  let best: string | null = null; let bestN = 0; let tie = false;
  for (const [target, n] of counts) {
    if (n > bestN) { best = target; bestN = n; tie = false; }
    else if (n === bestN) tie = true;
  }
  if (tie || !best) { finishRound(m, 'spy_escaped', {}); return; }
  const accused = m.players.find(p => p.userId === best)!;
  if (accused.isSpy) finishRound(m, 'spy_caught', { accusedName: accused.nickname });
  else finishRound(m, 'wrong_accused', { accusedName: accused.nickname });
}

export function castVote(matchId: string, byUserId: string, targetId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'voting') return null;
  const voter = m.players.find(p => p.userId === byUserId);
  const target = m.players.find(p => p.userId === targetId);
  if (!voter || !target || voter.userId === target.userId) return null;
  voter.vote = targetId;
  maybeTally(m);
  return m;
}

/** The spy stops the round and names the location. Allowed during play or voting. */
export function spyGuess(matchId: string, byUserId: string, locationName: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || (m.status !== 'play' && m.status !== 'voting')) return null;
  if (m.accusation) return null; // resolve the live accusation first
  const p = m.players.find(pl => pl.userId === byUserId);
  if (!p || !p.isSpy) return null;
  const actual = SPYFALL_LOCATIONS[m.locationIdx!]!.name;
  if (locationName === actual) finishRound(m, 'spy_guessed', { guessedLocation: locationName });
  else finishRound(m, 'spy_wrong', { guessedLocation: locationName });
  return m;
}

// ── Mid-round accusations (classic Spyfall) ────────────────────────────────────

/** Connected players who must weigh in on an accusation (everyone but the two principals). */
function accusationJurors(m: SpyfallMatch): string[] {
  const a = m.accusation!;
  return m.players.filter(p => p.connected && p.userId !== a.accuserId && p.userId !== a.targetId).map(p => p.userId);
}

/** Any player (once per round) accuses another of being the spy, pausing the clock. */
export function startAccusation(matchId: string, byUserId: string, targetId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.accusation) return null;
  const accuser = m.players.find(p => p.userId === byUserId);
  const target = m.players.find(p => p.userId === targetId);
  if (!accuser || !target || accuser.userId === target.userId) return null;
  if (!accuser.connected || !target.connected) return null;
  if (accuser.accusationUsed) return null;
  // Need at least one impartial juror, otherwise there is nobody to agree.
  const jurorCount = m.players.filter(p => p.connected && p.userId !== byUserId && p.userId !== targetId).length;
  if (jurorCount < 1) return null;
  m.pausedMsLeft = Math.max(0, m.endsAt - Date.now());
  m.accusation = {
    accuserId: accuser.userId, accuserName: accuser.nickname,
    targetId: target.userId, targetName: target.nickname,
    agree: [], disagree: [],
    deadline: Date.now() + ACCUSE_SECONDS * 1000,
  };
  return m;
}

/** A juror agrees to / refuses the pending accusation. Auto-resolves when all have answered. */
export function respondAccusation(matchId: string, byUserId: string, agree: boolean): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || !m.accusation) return null;
  const a = m.accusation;
  if (byUserId === a.accuserId || byUserId === a.targetId) return null; // principals don't vote
  const p = m.players.find(pl => pl.userId === byUserId);
  if (!p || !p.connected) return null;
  a.agree = a.agree.filter(id => id !== byUserId);
  a.disagree = a.disagree.filter(id => id !== byUserId);
  if (agree) a.agree.push(byUserId); else a.disagree.push(byUserId);
  maybeResolveAccusation(m);
  return m;
}

function maybeResolveAccusation(m: SpyfallMatch): void {
  const a = m.accusation;
  if (!a) return;
  const js = accusationJurors(m);
  const answered = js.filter(id => a.agree.includes(id) || a.disagree.includes(id));
  if (answered.length < js.length) return; // still waiting on someone
  resolveAccusation(m);
}

/**
 * Resume discussion, discarding the pending accusation (a "no", a timeout, or a principal leaving). `spend`
 * false gives the accuser their accusation back — the accused walked out of the table, nobody said no.
 */
function cancelAccusation(m: SpyfallMatch, spend = true): void {
  const accuser = m.accusation ? m.players.find(p => p.userId === m.accusation!.accuserId) : null;
  if (accuser && spend) accuser.accusationUsed = true;
  m.endsAt = Date.now() + (m.pausedMsLeft ?? 0);
  m.pausedMsLeft = null;
  m.accusation = null;
}

function resolveAccusation(m: SpyfallMatch): void {
  const a = m.accusation;
  if (!a) return;
  const js = accusationJurors(m);
  const unanimous = js.length > 0 && js.every(id => a.agree.includes(id));
  const accuser = m.players.find(p => p.userId === a.accuserId);
  if (accuser) accuser.accusationUsed = true;
  if (!unanimous) { cancelAccusation(m); return; }
  const target = m.players.find(p => p.userId === a.targetId)!;
  m.accusation = null;
  m.pausedMsLeft = null;
  if (target.isSpy) finishRound(m, 'spy_caught', { accusedName: target.nickname });
  else finishRound(m, 'wrong_accused', { accusedName: target.nickname });
}

/** Deadline lapsed: any silent juror counts as a refusal, so the accusation fails. */
export function forceResolveAccusation(matchId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || !m.accusation) return null;
  const a = m.accusation;
  for (const id of accusationJurors(m)) {
    if (!a.agree.includes(id) && !a.disagree.includes(id)) a.disagree.push(id);
  }
  resolveAccusation(m);
  return m;
}

/** Host advances from reveal: next round, or final results after the last one. */
export function nextRound(matchId: string, byUserId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'reveal' || m.hostId !== byUserId) return null;
  if (m.round >= m.settings.rounds || m.players.filter(p => p.connected).length < MIN_PLAYERS) {
    const top = Math.max(...m.players.map(p => p.score));
    m.winnerIds = m.players.filter(p => p.score === top).map(p => p.userId);
    m.status = 'finished';
    return m;
  }
  m.round++;
  setupRound(m);
  return m;
}

export function rematch(matchId: string, byUserId: string): SpyfallMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'finished' || m.hostId !== byUserId) return null;
  m.players = m.players.filter(p => p.connected);
  m.players.forEach((p, i) => { p.seat = i; p.score = 0; p.isSpy = false; p.role = null; p.vote = null; p.accusationUsed = false; });
  if (m.players.length === 0) { matches.delete(matchId); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = m.players[0]!.userId;
  m.status = 'waiting';
  m.round = 0; m.locationIdx = null; m.usedLocationIdxs = [];
  m.endsAt = 0; m.accusation = null; m.pausedMsLeft = null; m.reveal = null; m.winnerIds = []; m.dissolved = false;
  return m;
}

/**
 * One viewer's version of the table. The secrets — the location, every role, who the spy is — reach a player
 * only as their own card (`amSpy`, `myLocation`, `myRole`), and only while the round is on. A watcher, or anybody
 * who is not a player at this table, has no card: they get exactly what a player without a role would, and
 * learn the spy and the location with everybody else, from the round's own reveal.
 */
export function getSafeState(m: SpyfallMatch, viewerUserId: string): SpyfallPublicState {
  const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
  const inRound = m.status === 'play' || m.status === 'voting';
  const amSpy = !!(viewer && inRound && viewer.isSpy);
  const loc = inRound && m.locationIdx !== null ? SPYFALL_LOCATIONS[m.locationIdx]! : null;
  const a = m.accusation;
  const accusationView: SpyfallAccusationView | null = a ? {
    accuserId: a.accuserId, accuserName: a.accuserName,
    targetId: a.targetId, targetName: a.targetName,
    agreeIds: [...a.agree], disagreeIds: [...a.disagree],
    jurorCount: m.players.filter(p => p.connected && p.userId !== a.accuserId && p.userId !== a.targetId).length,
    deadline: a.deadline,
  } : null;
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
    players: m.players.map(p => ({ userId: p.userId, socketId: p.socketId, nickname: p.nickname, seat: p.seat, connected: p.connected, score: p.score, hasVoted: p.vote !== null, ...lookOf(p) })),
    spectators: publicWatchers(m),
    ...viewerFlags(m, viewerUserId),
    settings: m.settings,
    round: m.round,
    endsAt: m.endsAt,
    pausedMsLeft: m.pausedMsLeft,
    locations: SPYFALL_LOCATION_NAMES,
    amSpy,
    myLocation: viewer && loc && !viewer.isSpy ? loc.name : null,
    myLocationEmoji: viewer && loc && !viewer.isSpy ? loc.emoji : null,
    myRole: viewer && inRound && !viewer.isSpy ? viewer.role : null,
    myVote: viewer?.vote ?? null,
    accusation: accusationView,
    myAccusationUsed: viewer?.accusationUsed ?? false,
    reveal: (m.status === 'reveal' || m.status === 'finished') ? m.reveal : null,
    winnerIds: m.winnerIds,
    dissolved: m.dissolved,
    myUserId: viewerUserId,
  };
}

/** The voice room of a match is named after it — the client (`spyfall_<matchId>`) and the token route both rely on this. */
export const spyfallVoiceRoom = (matchId: string): string => `spyfall_${matchId}`;

/**
 * Who may be HEARD in a match's voice room: the players. A watcher listens, and so does anybody else who turns
 * up in the room. Null for a room that is not a ჯაშუში one, so the token route can leave every other game alone.
 */
export const spyfallVoiceRights = voiceRights('spyfall', id => matches.get(id) ?? null);

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void {
  const m = matches.get(id);
  if (!m) return;
  matches.delete(id);
  for (const p of [...m.players, ...m.spectators]) if (playerMatch.get(p.userId) === id) playerMatch.delete(p.userId);
}
