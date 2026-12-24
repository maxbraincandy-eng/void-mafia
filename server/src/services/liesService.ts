/**
 * ტყუილების ოსტატი (Master of Lies / Fibbage) — social bluffing.
 *
 * Each round the game shows a trivia prompt with a blank. Every player secretly
 * writes a fake answer (a "bluff"). The bluffs plus the one real answer are
 * shuffled; everyone then picks which option they believe is the truth.
 *
 * Scoring per round:
 *   guess the truth            → +1000
 *   someone picks YOUR bluff   → +500 per player fooled (shared if the bluff was
 *                                written by more than one player)
 *
 * A bluff that matches the real answer is rejected — the writer is told and must
 * try again. Identical bluffs are merged into one option; all of its authors
 * share the "fooled" credit.
 *
 * Pure logic — no socket.io. Follows the Spyfall/Alias service conventions:
 * in-memory Maps, reconnect-aware join, per-viewer safe state, 3h GC. Phase
 * timing lives in the socket layer.
 */
import { randomBytes } from 'crypto';
import { LIES_QUESTIONS, normalizeAnswer, type LiesQuestion } from '../liesQuestions.js';
import {
  type Who, type Seat, person, hasSomeoneIn, addWatcher, dropWatcher, isWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, freeSeats,
} from './tableKit.js';
import { addBotSeat, removeBotSeat, peopleIn, botDue } from './tableBots.js';
import { botBluff, botGuess } from './liesBot.js';
import { isListed, bornPrivate } from './tablePrivacy.js';


export type LiesStatus = 'waiting' | 'writing' | 'guessing' | 'reveal' | 'finished';

export const TRUTH_POINTS = 1000;
export const FOOL_POINTS = 500;

export interface LiesPlayer extends Seat {
  seat: number;
  score: number;
  bluff: string | null;   // this round's submitted bluff (null until submitted)
  guessId: string | null; // option id this player picked this round
}

/** A shuffled option shown in the guessing phase. */
interface LiesOption {
  id: string;
  text: string;
  isTruth: boolean;
  authorIds: string[]; // empty for the truth; 1+ for a (possibly merged) bluff
}

export interface LiesRevealEntry {
  optionId: string;
  text: string;
  isTruth: boolean;
  authorNames: string[];
  pickedBy: { userId: string; nickname: string }[];
}

export interface LiesReveal {
  prompt: string;
  truth: string;
  category: string;
  entries: LiesRevealEntry[];
  deltas: { userId: string; nickname: string; delta: number }[];
}

/**
 * Somebody who walked out (or was removed) after the game had begun. They are no longer at the table — no
 * turn, nothing to wait for, no win, no voice — but the points they had stay on the scoreboard as a dimmed line,
 * so the others can still see what the game was.
 */
export interface LiesDeparted {
  userId: string;
  nickname: string;
  score: number;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

export interface LiesMatch {
  id: string;
  code: string;
  /** პირადი ოთახი (services/tablePrivacy.ts). */
  isPrivate?: boolean;
  allowWatch?: boolean;
  status: LiesStatus;
  hostId: string;
  maxPlayers: number;
  players: LiesPlayer[];
  /** Watching: the screen and the sound, never a seat. */
  spectators: Seat[];
  /** Removed by the host or by staff: they do not get back in. */
  kicked: Set<string>;
  /** When each "wake up" was last sent, by `from>to`. */
  nudgedAt: Map<string, number>;
  /** Who left a game under way, with what they had scored (see LiesDeparted). */
  departed: LiesDeparted[];
  /**
   * Bluffs written this round by somebody who has since left. They stay in the round as options: the others
   * may already be reading them, and a round whose choices change under the guessers is a worse round.
   */
  orphanBluffs: { userId: string; text: string }[];
  settings: { rounds: number; writeSeconds: number; guessSeconds: number };
  round: number;
  question: LiesQuestion | null;
  usedQuestionIds: string[];
  options: LiesOption[] | null; // built when guessing starts
  endsAt: number;               // phase deadline (writing/guessing)
  reveal: LiesReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  createdAt: number;
}

export interface LiesPublicState {
  id: string;
  code: string;
  status: LiesStatus;
  hostId: string;
  maxPlayers: number;
  players: { userId: string; nickname: string; seat: number; bot: boolean; connected: boolean; score: number; done: boolean; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Left a game under way: shown dimmed on the scoreboard, never a winner. */
  departed: LiesDeparted[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  /** Seats a watcher could still take (0 = none); only meaningful to a watcher (the shared "take a seat" bar). */
  seatsFree: number;
  /** The viewer may remove people from this table: the host, or staff. */
  canModerate: boolean;
  settings: { rounds: number; writeSeconds: number; guessSeconds: number };
  round: number;
  prompt: string | null;
  category: string | null;
  endsAt: number;
  myBluff: string | null;
  bluffRejected: boolean; // set transiently when the last bluff matched the truth
  options: { id: string; text: string; mine: boolean }[] | null;
  myGuess: string | null;
  reveal: LiesReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  myUserId: string;
}

export interface LiesListItem {
  id: string; code: string; hostName: string; playerCount: number; bots: number; maxPlayers: number; status: LiesStatus; rounds: number;
}

/** A table that can be watched: in its lobby or being played. */
export interface LiesWatchItem extends LiesListItem { spectatorCount: number }

const matches = new Map<string, LiesMatch>();
const playerMatch = new Map<string, string>();
// Transient "your bluff was the truth, try again" flag, keyed by userId.
const rejectedBluff = new Set<string>();

function code6(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}
function shuffle<T>(a: T[]): T[] { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; }

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { maxPlayers?: number; rounds?: number }, who?: Who): LiesMatch {
  const id = randomBytes(8).toString('hex');
  const m: LiesMatch = {
    id, code: code6(), status: 'waiting', hostId,
    maxPlayers: Math.min(12, Math.max(3, Number(opts.maxPlayers ?? 8))),
    players: [{ userId: hostId, socketId, nickname, seat: 0, connected: true, score: 0, bluff: null, guessId: null, ...person(who) }],
    spectators: [], kicked: new Set(), ...bornPrivate('lies', hostId), nudgedAt: new Map(), departed: [], orphanBluffs: [],
    settings: {
      rounds: Math.min(12, Math.max(1, Number(opts.rounds ?? 5))),
      writeSeconds: 75,
      guessSeconds: 45,
    },
    round: 0, question: null, usedQuestionIds: [], options: null, endsAt: 0,
    reveal: null, winnerIds: [], dissolved: false, createdAt: Date.now(),
  };
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref();
  return m;
}

export function getMatch(id: string): LiesMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): LiesMatch | null { for (const m of matches.values()) if (m.code === code && m.status !== 'finished') return m; return null; }
export function getMatchForSocket(socketId: string): LiesMatch | null { for (const m of matches.values()) if (m.players.some(p => p.socketId === socketId)) return m; return null; }
function getWatchedMatchForSocket(socketId: string): LiesMatch | null { for (const m of matches.values()) if (m.spectators.some(s => s.socketId === socketId)) return m; return null; }
export function isSpectator(m: LiesMatch, userId: string): boolean { return isWatcher(m, userId); }

const listItem = (m: LiesMatch): LiesListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: m.players.length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds,
});

export function listMatches(): LiesListItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && !m.dissolved && hasSomeoneIn(peopleIn(m)) && (m.status === 'waiting' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
}

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): LiesWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && hasSomeoneIn(peopleIn(m)))
    .map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: LiesMatch; isNew: boolean } | null {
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
  // Somebody watching who takes a seat is a player now, not both.
  dropWatcher(m, userId);
  m.players.push({ userId, socketId, nickname, seat: m.players.length, connected: true, score: 0, bluff: null, guessId: null, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Watch a table: in the lobby or in play, never one that is over. A watcher is not a player — no seat, no
 * bluff, no guess — and is not counted when the table is full, when it is time to start, or when everyone
 * has written or picked. A player asking to watch their own table is simply back at it.
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: LiesMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished' || m.dissolved) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

/** A watcher walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/** Nobody can play any more: the table ends for whoever is still looking at it. */
function dissolve(m: LiesMatch): LiesMatch {
  m.status = 'finished';
  m.dissolved = true;
  m.reveal = null;
  m.options = null;
  m.endsAt = 0;
  m.winnerIds = [];
  return m;
}

/**
 * The last player has gone. A table with people still watching stays, so they are told it is over instead of
 * staring at a game that will never move; with nobody left it is deleted. A game that had already ended keeps
 * its results on the watchers' screens.
 */
function closeOrDelete(m: LiesMatch): LiesMatch | null {
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  if (m.status !== 'finished') dissolve(m);
  return m;
}

/** A game under way needs this many people who are there to go on. */
export const MIN_TO_GO_ON = 2;

const inPlay = (m: LiesMatch): boolean => m.status === 'writing' || m.status === 'guessing' || m.status === 'reveal';

/**
 * A player leaves the table — by choice, or because they were removed. The table goes on without them:
 *
 * - the host passes to somebody still there;
 * - in a game under way (or over) their points stay on the scoreboard as a dimmed line (`departed`) — they
 *   cannot win, and nobody waits for them;
 * - a bluff they had already written this round stays in it as an option (the others may already be reading
 *   it); if somebody falls for it, that player is fooled all the same, but nobody is paid for it — its author
 *   has gone. A guess they had made goes with them;
 * - whatever the round was waiting for is asked again, so it closes the moment everyone still there is done;
 * - with fewer than two players still there the game cannot go on: it ends as `dissolved` for the rest, the
 *   watchers included.
 *
 * It used to end the game for everybody the moment anybody walked out (and the host's leaving closed even the
 * lobby), which threw the rest of the table out of a game they were enjoying.
 */
function removePlayer(m: LiesMatch, userId: string): LiesMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(pl => pl.userId === userId);
  if (!p) return m;
  rejectedBluff.delete(userId);
  if (inPlay(m) || m.status === 'finished') {
    m.departed = m.departed.filter(d => d.userId !== userId);
    m.departed.push({ userId, nickname: p.nickname, score: p.score, ...lookOf(p) });
  }
  if (m.status === 'writing' && p.bluff) m.orphanBluffs.push({ userId, text: p.bluff });
  m.players = m.players.filter(pl => pl.userId !== userId);
  m.players.forEach((pl, i) => { pl.seat = i; });
  if (peopleIn(m).length === 0) return closeOrDelete(m);
  if (m.hostId === userId) m.hostId = nextHost(peopleIn(m))!;
  if (inPlay(m)) {
    if (m.players.filter(pl => pl.connected).length < MIN_TO_GO_ON) return dissolve(m);
    if (m.status === 'writing') maybeCloseWriting(m);
    else if (m.status === 'guessing') maybeCloseGuessing(m);
  }
  return m;
}

/** Stand up from the table as a player. The game goes on without them — see removePlayer. */
export function leaveMatch(matchId: string, userId: string): LiesMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): LiesMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

/**
 * Remove someone from the table: the host may, and so may staff at the table. A host can be removed too (by
 * staff), and the table passes on. The person removed cannot sit back down here, to play or to watch.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: LiesMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const isPl = m.players.some(p => p.userId === targetUserId);
  return { match: isPl ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): LiesMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}

/** "Wake up": players only, rate-limited per pair (see tableKit.nudgeTarget). */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: LiesPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

/**
 * Re-attach a player who came back on a new socket.
 *
 * A phone that locks its screen for half a minute gets a fresh socket id, and
 * the match still holds the dead one — so the player stops receiving state and
 * their screen freezes mid-round while their voice, on a separate connection,
 * carries on as if nothing happened. Identity is what survives that, so this
 * looks the player up by id and re-points the row.
 *
 * Also the answer to a full page reload: the client keeps nothing, the server
 * remembers which match this player is in, so asking is enough to get back.
 * A watcher is re-pointed the same way while they are still listed; one who
 * was dropped sits down again from the client.
 */
export function resumeForUser(userId: string, socketId: string): LiesMatch | null {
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
  // A watcher who drops is simply gone — nothing waits for them. A reload sits them down again.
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
  // Mid-game a drop is not a departure: the seat is kept for a phone that comes back. Nobody waits for it in
  // the meantime, so the round may be complete now (everyone else already acted).
  p.connected = false;
  if (m.status === 'writing') maybeCloseWriting(m);
  else if (m.status === 'guessing') maybeCloseGuessing(m);
  return m.id;
}

// Questions used recently across ALL matches, so consecutive games (and
// rematches) don't reopen with the same prompt. Ring buffer of ~60% of the bank.
const recentQuestionIds: string[] = [];
const RECENT_CAP = Math.max(8, Math.floor(LIES_QUESTIONS.length * 0.6));

function setupRound(m: LiesMatch): void {
  // Never repeat within a match (primary). When possible, also skip anything
  // used recently server-wide, so a fresh game feels genuinely fresh.
  const notInMatch = LIES_QUESTIONS.filter(q => !m.usedQuestionIds.includes(q.id));
  let pool = notInMatch.filter(q => !recentQuestionIds.includes(q.id));
  if (pool.length === 0) pool = notInMatch;                                // recent filter too tight
  if (pool.length === 0) { m.usedQuestionIds = []; pool = [...LIES_QUESTIONS]; } // match exhausted the bank
  const q = pool[Math.floor(Math.random() * pool.length)]!;
  m.question = q;
  m.usedQuestionIds.push(q.id);
  recentQuestionIds.push(q.id);
  while (recentQuestionIds.length > RECENT_CAP) recentQuestionIds.shift();
  m.options = null;
  m.reveal = null;
  m.orphanBluffs = [];
  // A rejection belongs to the question that caused it. Carried into the next
  // round it would show the "that IS the answer" card over a prompt the player
  // has not even read yet.
  for (const p of m.players) { p.bluff = null; p.guessId = null; rejectedBluff.delete(p.userId); }
  m.status = 'writing';
  m.endsAt = Date.now() + m.settings.writeSeconds * 1000;
}

export function addBot(matchId: string, byUserId: string): { ok: boolean; error?: string } {
  const m = matches.get(matchId);
  if (!m) return { ok: false, error: 'ოთახი ვერ ვიპოვე.' };
  const r = addBotSeat<LiesPlayer>(m, 'waiting', 'lies', byUserId, b => ({ ...b, seat: m.players.length, score: 0, bluff: null, guessId: null }));
  return typeof r === 'string' ? { ok: false, error: r } : { ok: true };
}
export function removeBot(matchId: string, byUserId: string, botId: string): { ok: boolean; error?: string } {
  const m = matches.get(matchId);
  if (!m || !removeBotSeat(m, 'waiting', byUserId, botId)) return { ok: false, error: 'ბოტი ვერ ვიპოვე.' };
  m.players.forEach((p, i) => { p.seat = i; });
  return { ok: true };
}

/** Bots write a lie and later pick an option, each after a human-like pause. True when somebody acted. */
export function botsAct(m: LiesMatch, now: number, timers: Map<string, number>, rnd: () => number = Math.random): boolean {
  let did = false;
  for (const p of m.players.filter(x => x.bot)) {
    if (m.status === 'writing' && p.bluff === null) {
      if (!botDue(timers, `${m.round}:w:${p.userId}`, now, rnd)) continue;
      const tried: string[] = [];
      for (let i = 0; i < 6 && p.bluff === null; i++) { const t = botBluff(m.question?.category ?? null, tried, rnd); tried.push(t); submitBluff(m.id, p.userId, t); }
      clearRejected(p.userId); did = true;
    } else if (m.status === 'guessing' && p.guessId === null && m.options) {
      if (!botDue(timers, `${m.round}:g:${p.userId}`, now, rnd)) continue;
      const id = botGuess(m.options.map(o => ({ id: o.id, mine: o.authorIds.includes(p.userId) })), rnd);
      if (id) { submitGuess(m.id, p.userId, id); did = true; }
    }
    if (m.status === 'reveal' || m.status === 'finished') break;
  }
  return did;
}

export function startMatch(matchId: string, byUserId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'waiting') return null;
  if (m.players.length < 3) return null;
  m.round = 1;
  for (const p of m.players) p.score = 0;
  m.winnerIds = [];
  m.usedQuestionIds = [];
  setupRound(m);
  return m;
}

/** Truth spellings for the current question (normalized). */
function truthForms(m: LiesMatch): Set<string> {
  const q = m.question!;
  const forms = new Set<string>([normalizeAnswer(q.answer)]);
  for (const a of q.alt ?? []) forms.add(normalizeAnswer(a));
  return forms;
}

export type BluffResult = 'ok' | 'rejected_truth' | 'invalid';

/** Submit a bluff during the writing phase. Rejects an empty bluff or the truth. */
export function submitBluff(matchId: string, byUserId: string, text: string): { match: LiesMatch; result: BluffResult } | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'writing') return null;
  const p = m.players.find(pl => pl.userId === byUserId);
  if (!p) return null;
  const clean = String(text ?? '').trim().slice(0, 60);
  if (!clean) return { match: m, result: 'invalid' };
  rejectedBluff.delete(byUserId);
  if (truthForms(m).has(normalizeAnswer(clean))) {
    rejectedBluff.add(byUserId);
    return { match: m, result: 'rejected_truth' };
  }
  p.bluff = clean;
  maybeCloseWriting(m);
  return { match: m, result: 'ok' };
}

export function clearRejected(userId: string): void { rejectedBluff.delete(userId); }

function activePlayers(m: LiesMatch): LiesPlayer[] { return m.players.filter(p => p.connected); }

function maybeCloseWriting(m: LiesMatch): void {
  if (m.status !== 'writing') return;
  const act = activePlayers(m);
  if (act.length === 0) return;
  if (act.some(p => p.bluff === null)) return; // still writing
  beginGuessing(m);
}

/** Build shuffled options (merged bluffs + truth) and move to guessing. */
export function beginGuessing(m: LiesMatch): void {
  if (m.status !== 'writing') return;
  const q = m.question!;
  const truthNorm = normalizeAnswer(q.answer);

  // Merge identical bluffs; a bluff that equals the truth is dropped (its author
  // simply contributed nothing — they were caught at submit time in normal play,
  // but guard here too).
  const byNorm = new Map<string, { text: string; authorIds: string[] }>();
  const written = [
    ...m.players.filter(p => p.bluff).map(p => ({ userId: p.userId, text: p.bluff! })),
    ...m.orphanBluffs,
  ];
  for (const { userId, text } of written) {
    const n = normalizeAnswer(text);
    if (n === truthNorm || truthForms(m).has(n)) continue;
    const entry = byNorm.get(n);
    if (entry) entry.authorIds.push(userId);
    else byNorm.set(n, { text, authorIds: [userId] });
  }

  const opts: LiesOption[] = [];
  for (const { text, authorIds } of byNorm.values()) {
    opts.push({ id: 'o_' + randomBytes(5).toString('hex'), text, isTruth: false, authorIds });
  }
  opts.push({ id: 'o_' + randomBytes(5).toString('hex'), text: q.answer, isTruth: true, authorIds: [] });

  m.options = shuffle(opts);
  for (const p of m.players) p.guessId = null;
  m.status = 'guessing';
  m.endsAt = Date.now() + m.settings.guessSeconds * 1000;
}

/** Pick which option is the truth. A player may not pick their own bluff. */
export function submitGuess(matchId: string, byUserId: string, optionId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'guessing' || !m.options) return null;
  const p = m.players.find(pl => pl.userId === byUserId);
  const opt = m.options.find(o => o.id === optionId);
  if (!p || !opt) return null;
  if (opt.authorIds.includes(byUserId)) return null; // can't pick your own lie
  p.guessId = optionId;
  maybeCloseGuessing(m);
  return m;
}

function maybeCloseGuessing(m: LiesMatch): void {
  if (m.status !== 'guessing' || !m.options) return;
  const act = activePlayers(m);
  if (act.length === 0) return;
  // A player whose only remaining choice is impossible still needs no guess to
  // finish the phase — but normally everyone can pick. Wait until all acted.
  if (act.some(p => p.guessId === null)) return;
  scoreRound(m);
}

/** Force the current phase to end (timer fired). */
export function forcePhaseEnd(matchId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  if (m.status === 'writing') beginGuessing(m);
  else if (m.status === 'guessing') scoreRound(m);
  return m;
}

function scoreRound(m: LiesMatch): void {
  if (!m.options || !m.question) return;
  const q = m.question;
  const deltas = new Map<string, number>();
  const add = (uid: string, n: number) => deltas.set(uid, (deltas.get(uid) ?? 0) + n);

  // Who picked what.
  const picksByOption = new Map<string, LiesPlayer[]>();
  for (const p of m.players) {
    if (!p.guessId) continue;
    const arr = picksByOption.get(p.guessId) ?? [];
    arr.push(p);
    picksByOption.set(p.guessId, arr);
  }

  for (const opt of m.options) {
    const pickers = picksByOption.get(opt.id) ?? [];
    if (opt.isTruth) {
      for (const pk of pickers) { pk.score += TRUTH_POINTS; add(pk.userId, TRUTH_POINTS); }
    } else if (opt.authorIds.length > 0) {
      // Each fooled player earns the authors FOOL_POINTS (split among co-authors).
      const per = Math.round((FOOL_POINTS * pickers.length) / opt.authorIds.length);
      for (const aid of opt.authorIds) {
        const author = m.players.find(p => p.userId === aid);
        if (author) { author.score += per; add(aid, per); }
      }
    }
  }

  const entries: LiesRevealEntry[] = m.options.map(opt => ({
    optionId: opt.id,
    text: opt.text,
    isTruth: opt.isTruth,
    authorNames: opt.authorIds.map(id => m.players.find(p => p.userId === id)?.nickname ?? m.departed.find(d => d.userId === id)?.nickname ?? '?'),
    pickedBy: (picksByOption.get(opt.id) ?? []).map(p => ({ userId: p.userId, nickname: p.nickname })),
  }));

  m.reveal = {
    prompt: q.prompt,
    truth: q.answer,
    category: q.category,
    entries,
    deltas: [...deltas.entries()].map(([userId, delta]) => ({
      userId, nickname: m.players.find(p => p.userId === userId)?.nickname ?? '?', delta,
    })).sort((a, b) => b.delta - a.delta),
  };
  m.status = 'reveal';
}

/**
 * Who may move the table on from the reveal: the host — or, while the host's phone is away (a locked screen,
 * a dropped connection), any player who is there, so the table is never stuck waiting for somebody who
 * cannot press the button.
 */
export function canAdvance(m: LiesMatch, userId: string): boolean {
  const by = m.players.find(p => p.userId === userId);
  if (!by) return false;
  if (m.hostId === userId) return true;
  const host = m.players.find(p => p.userId === m.hostId);
  return !host?.connected && by.connected;
}

/** Host advances from reveal: next round, or final results after the last one. */
export function nextRound(matchId: string, byUserId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'reveal' || !canAdvance(m, byUserId)) return null;
  if (m.round >= m.settings.rounds || activePlayers(m).length < 3) {
    const top = Math.max(...m.players.map(p => p.score));
    m.winnerIds = m.players.filter(p => p.score === top).map(p => p.userId);
    m.status = 'finished';
    return m;
  }
  m.round++;
  setupRound(m);
  return m;
}

export function rematch(matchId: string, byUserId: string): LiesMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'finished' || m.hostId !== byUserId) return null;
  for (const p of m.players.filter(pl => !pl.connected)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected);
  m.players.forEach((p, i) => { p.seat = i; p.score = 0; p.bluff = null; p.guessId = null; });
  if (peopleIn(m).length === 0) { matches.delete(matchId); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = peopleIn(m)[0]!.userId;
  seatWaiting(m, m.maxPlayers, w => ({ userId: w.userId, socketId: w.socketId, nickname: w.nickname, seat: m.players.length, connected: true, score: 0, bluff: null, guessId: null, ...person(w) }));
  m.departed = []; m.orphanBluffs = [];
  m.status = 'waiting';
  m.round = 0; m.question = null; m.usedQuestionIds = []; m.options = null;
  m.endsAt = 0; m.reveal = null; m.winnerIds = []; m.dissolved = false;
  return m;
}

/**
 * One viewer's version of the table. A watcher is sent what a player sees with nothing of their own: the
 * prompt, the clock, who is done, the shuffled options while everybody picks (never which is the truth, never
 * whose they are), the reveal once it comes, and the scoreboard. Nobody's bluff before the options are dealt,
 * and the truth only in the reveal — for a player and a watcher alike.
 */
export function getSafeState(m: LiesMatch, viewerUserId: string): LiesPublicState {
  const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
  const options = m.status === 'guessing' && m.options
    ? m.options.map(o => ({ id: o.id, text: o.text, mine: o.authorIds.includes(viewerUserId) }))
    : null;
  const rejected = !!viewer && rejectedBluff.has(viewerUserId);
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
    // No socket ids: nobody's screen needs them, and they are a handle on somebody else's connection.
    players: m.players.map(p => ({
      userId: p.userId, nickname: p.nickname, seat: p.seat, bot: !!p.bot,
      connected: p.connected, score: p.score,
      done: m.status === 'writing' ? p.bluff !== null : m.status === 'guessing' ? p.guessId !== null : false,
      ...lookOf(p),
    })),
    departed: m.departed.map(d => ({ ...d })),
    spectators: publicWatchers(m),
    ...viewerFlags(m, viewerUserId),
    seatsFree: m.status === 'finished' || m.dissolved ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'waiting'),
    settings: m.settings,
    round: m.round,
    prompt: (m.status === 'writing' || m.status === 'guessing') ? (m.question?.prompt ?? null) : null,
    category: (m.status === 'writing' || m.status === 'guessing') ? (m.question?.category ?? null) : null,
    endsAt: (m.status === 'writing' || m.status === 'guessing') ? m.endsAt : 0,
    myBluff: viewer?.bluff ?? null,
    bluffRejected: rejected,
    options,
    myGuess: viewer?.guessId ?? null,
    reveal: (m.status === 'reveal' || m.status === 'finished') ? m.reveal : null,
    winnerIds: m.winnerIds,
    dissolved: m.dissolved,
    myUserId: viewerUserId,
  };
}

/** The voice room of a match is named after it — the client and the token route both rely on this. */
export const liesVoiceRoom = (matchId: string): string => `lies_${matchId}`;

/** Who may be HEARD in a table's voice room: its players. A watcher, or anybody else, only listens. */
export const liesVoiceRights = voiceRights('lies', getMatch);

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void {
  const m = matches.get(id);
  if (!m) return;
  matches.delete(id);
  for (const p of [...m.players, ...m.spectators]) if (playerMatch.get(p.userId) === id) playerMatch.delete(p.userId);
}
