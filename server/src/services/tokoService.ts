/**
 * თოკო და ქაშაყუნები — ბადის დერბი: the rooms, the rounds, and what a phone is allowed to claim.
 *
 * Everybody in a room plays the same lake (one seed, see derbyCore.ts) at the same moment, each on their own phone,
 * and a phone says only what it did: where, and when, it threw a net. It is never told what that came to. The server
 * plays the same throws on the same lake with the same rules, and what it comes to there is the score — so no number
 * ever travels from a phone to the table, only the throws, and the points cannot be made up.
 *
 * That is not a proof an honest hand threw them — nothing short of watching the finger is — but a phone cannot be
 * quicker than the arm allows, cannot throw before the round begins or after it has ended, cannot throw from the
 * future, and cannot score more than the lake holds. What is left is a perfect round, which is a ceiling.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts); what happens
 * to a round when somebody walks out is here: whoever leaves in the middle keeps the score they had made.
 *
 * Rooms are held in memory, like the other table games: a restart ends the round in progress.
 */

import { randomBytes } from 'crypto';
import { Run, ROUND_MS, MAX_THROWS, ENGINE, type Cast, type Tally, type Throw } from './derbyCore.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const MAX_PLAYERS = 6;
/** From "start" to the first fish: time to see who is in, and to get a thumb ready. */
export const COUNTDOWN_MS = 5000;
/** After the round has ended, how long the last throws may still arrive on a slow network. */
export const GRACE_MS = 6000;
/** A phone is not heard more often than this; its final word always is. (What it did not get through is sent again.) */
export const MIN_MSG_GAP_MS = 120;
/** How far ahead of the server's clock a phone may say it has thrown — a slow network, not a head start. */
export const CLOCK_SLACK_MS = 1500;
/**
 * A round counts toward somebody's record only if they threw this many nets in it. Anyone can sit in a room and let
 * the round pass; that is not a hand, and it is not somebody to have beaten.
 */
export const MIN_PLAYED_THROWS = 8;
/** One message holds this many throws at most. */
export const MAX_CASTS_PER_MESSAGE = 80;
const GC_MS = 3 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** What a player may shout across a room — and nothing else, so that the room is never sent a stranger's text. */
export const EMOTES = ['🔥', '😂', '👏', '😱', '🐟', '👑', '😎', '🤯'] as const;
export const EMOTE_GAP_MS = 1200;

export type TkStatus = 'lobby' | 'round' | 'results';

export interface TkPlayer extends Seat {
  seat: number;
  /** Has a profile, so what they win can be kept. A guest plays, and keeps nothing. */
  saved: boolean;
  /** The server's own count of this player's round: what their throws came to, played here. */
  run: Run | null;
  /** The throws that were allowed, in order — kept for the record (a best round can be raced again as a ghost). */
  casts: Cast[];
  /** How many throws were heard from this phone this round, allowed or not: where it must start sending again from. */
  received: number;
  lastMsgAt: number;
  /** Said it was done, or went. Their score is what it is. */
  finished: boolean;
  /** Walked out in the middle of a round: not at the table any more, but the score they made stays on the board. */
  left: boolean;
}

export interface TkResult {
  userId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
  rank: number;
  score: number;
  throws: number;
  hits: number;
  bestCombo: number;
  /** Good fish landed, and golden ones among them; and what was brought up that was no fish. */
  fish: number;
  golden: number;
  junk: number;
  won: boolean;
  /** 1, 2, 3 for the first three who played (and only in a room of two or more who did); else 0. */
  podium: 0 | 1 | 2 | 3;
  played: boolean;
  saved: boolean;
  left: boolean;
  /** A private room's round: nothing of it is kept. */
  closed?: boolean;
  /** Set once the round has been written down: it beat the best this player had made before. */
  newBest?: boolean;
}

export interface TkMatch extends Table<TkPlayer> {
  id: string;
  code: string;
  status: TkStatus;
  hostId: string;
  maxPlayers: number;
  /** Made by a challenge: two seats, and the room is for the two of them. */
  duel: boolean;
  round: number;
  seed: number;
  /** The server's clock at the moment of the lake's t = 0. */
  startAt: number;
  /** How many were in the room when the round began — a win needs somebody to beat. */
  startedWith: number;
  results: TkResult[] | null;
  createdAt: number;
  emoteAt: Map<string, number>;
}

/** What to write down for somebody when a round is over. */
export interface Award {
  userId: string;
  score: number;
  bestCombo: number;
  fish: number;
  golden: number;
  throws: number;
  hits: number;
  won: boolean;
  podium: 0 | 1 | 2 | 3;
  seed: number;
  casts: Cast[];
  /** Played in a room against others (a win and a podium can be had), or alone. */
  room: boolean;
}

const matches = new Map<string, TkMatch>();
/** Which table each person is at — as a player or as a watcher. One at a time. */
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  for (;;) {
    const c = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const randomSeed = (): number => Math.floor(Math.random() * 4294967296) >>> 0;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

function seatOf(userId: string, socketId: string, nickname: string, who: Who | undefined, saved: boolean, n: number): TkPlayer {
  return {
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), seat: n, saved,
    run: null, casts: [], received: 0, lastMsgAt: 0, finished: false, left: false,
  };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export function getMatch(id: string): TkMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): TkMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: TkMatch, userId: string): boolean => isWatcher(m, userId);

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): TkMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { duel?: boolean } = {}, who?: Who, saved = false, now: number = Date.now()): TkMatch {
  const id = randomBytes(8).toString('hex');
  const m: TkMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: opts.duel ? 2 : MAX_PLAYERS, duel: !!opts.duel,
    players: [seatOf(hostId, socketId, nickname, who, saved, 0)], spectators: [], kicked: new Set(), ...bornPrivate('toko', hostId), nudgedAt: new Map(),
    round: 0, seed: 0, startAt: 0, startedWith: 0, results: null, createdAt: now, emoteAt: new Map(),
  };
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

/** The room is over: nobody is in it any more, players and watchers alike. */
function closeMatch(m: TkMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

/**
 * Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket,
 * whatever it is doing. Null when it is full, has begun, or the host took them off it.
 */
export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, saved = false): { match: TkMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) {
    if (there.left) return null;
    there.socketId = socketId; there.connected = true; playerMatch.set(userId, matchId);
    return { match: m, isNew: false };
  }
  if (m.status !== 'lobby' || m.players.length >= m.maxPlayers) return null;
  // Somebody who was watching the lobby and now takes a seat is no longer in the audience.
  dropWatcher(m, userId);
  m.players.push(seatOf(userId, socketId, nickname, who, saved, m.players.length));
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/** Watch a room — in its lobby, in the middle of a round, or over its results; never one with nobody left in it. */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: TkMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(m.players)) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

/** A watcher gets up. Nothing happens to the round; a room nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): TkMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/**
 * A player walks out, or is taken out. The room goes on without them: the host passes to somebody still there; in the
 * lobby and over the results they are simply gone; in the middle of a round the score they had made stays on the board.
 * Null when nobody is left to play — the room is over, and the caller tells whoever is still watching.
 */
function removePlayer(m: TkMatch, userId: string): TkMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'round') { p.connected = false; p.left = true; p.finished = true; }
  else { m.players = m.players.filter(x => x.userId !== userId); m.players.forEach((x, i) => { x.seat = i; }); }
  if (!m.players.some(x => x.connected && !x.left)) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(m.players.filter(x => !x.left)) ?? m.hostId;
  return m;
}

export function leaveMatch(matchId: string, userId: string): TkMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** Remove someone from the table (the host, or staff). They cannot sit back down at this table. */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: TkMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): TkMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}

/** "Wake up": players only, never oneself, once every few seconds per pair. */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: TkPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

/** Re-attach a player or a watcher who came back on a new socket (after a drop, or a reload). */
export function resumeForUser(userId: string, socketId: string): TkMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as TkPlayer).left) { playerMatch.delete(userId); return null; }
  p.socketId = socketId;
  p.connected = true;
  return m;
}

/**
 * A connection went. A watcher is simply not watching any more. In a lobby, or over the results, a player is as good
 * as gone; in a round the seat is kept — they may be back in a moment, and what they threw stays — but the room no
 * longer waits for them.
 */
export function disconnectSocket(socketId: string): string | null {
  for (const m of matches.values()) {
    const w = m.spectators.find(s => s.socketId === socketId);
    if (w) { leaveSpectator(m.id, w.userId); return m.id; }
    const p = m.players.find(x => x.socketId === socketId);
    if (!p) continue;
    if (m.status === 'round') { p.connected = false; if (!hasSomeoneIn(m.players)) closeMatch(m); return m.id; }
    removePlayer(m, p.userId);
    return m.id;
  }
  return null;
}

// ── Lists ───────────────────────────────────────────────────────────────────────

export interface TkListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: TkStatus; duel: boolean }
export interface TkWatchItem extends TkListItem { spectatorCount: number }

const listItem = (m: TkMatch): TkListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, duel: m.duel,
});
/** Rooms somebody can walk into: still in their lobby, with somebody in them, and a seat free. */
export function listMatches(): TkListItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(m.players) && m.players.length < m.maxPlayers).map(listItem);
}
/** Rooms somebody can sit down to watch: any with a player still on the line, whatever it is doing. */
export function listWatchable(): TkWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(m.players)).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
}

// ── A round ─────────────────────────────────────────────────────────────────────

/**
 * The host starts the round. The seed is chosen now and not before, so nobody can have worked out the lake while they
 * were still waiting in the lobby. It takes two who are there: a room is for competing; being alone has its own way
 * to play (and its own leaderboard).
 */
export function startMatch(matchId: string, byUserId: string, now: number = Date.now(), seed: number = randomSeed()): TkMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'lobby') return null;
  if (m.players.filter(p => p.connected).length < 2) return null;
  gameStarts(m);
  m.status = 'round';
  m.round += 1;
  m.seed = seed >>> 0;
  m.startAt = now + COUNTDOWN_MS;
  m.startedWith = m.players.length;
  m.results = null;
  for (const p of m.players) { p.run = new Run(m.seed); p.casts = []; p.received = 0; p.lastMsgAt = 0; p.finished = false; p.left = false; }
  return m;
}

/** When the round must be closed whatever anyone says. */
export function closesAt(m: TkMatch): number { return m.startAt + ROUND_MS + GRACE_MS; }

/** What is worth telling the room as it happens. */
export interface TkFeed { u: string; k: 'golden' | 'catfish' | 'combo' | 'school' | 'firework'; n?: number; pts?: number }

export interface Heard { have: number; fresh: Throw[]; feed: TkFeed[]; finished: boolean }

/**
 * Take a phone's throws. `from` is how many it believes were already heard; what was heard twice is skipped, and when
 * the phone is ahead of what was heard (a message lost on the way) it is told where to start again. Every throw is
 * played on the lake as it would have been on the phone — or does not happen: too soon for the arm, outside the lake,
 * or from a moment the clock says has not come.
 */
export function applyCasts(matchId: string, userId: string, fromRaw: unknown, raw: unknown, now: number = Date.now(), final = false): Heard | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round') return null;
  const p = m.players.find(x => x.userId === userId);
  if (!p || !p.run || p.finished || p.left) return null;
  if (now < m.startAt - 300 || now > closesAt(m)) return null;
  if (!final && now - p.lastMsgAt < MIN_MSG_GAP_MS) return null;
  p.lastMsgAt = now;

  // A message holds so many throws; a phone with more to say (a long time offline) sends the rest when told where it got to.
  const truncated = Array.isArray(raw) && raw.length > MAX_CASTS_PER_MESSAGE;
  const list = Array.isArray(raw) ? raw.slice(0, MAX_CASTS_PER_MESSAGE) : [];
  const from = Math.max(0, Math.floor(num(fromRaw)) || 0);
  if (from > p.received) return { have: p.received, fresh: [], feed: [], finished: p.finished };
  const rel = now - m.startAt;
  const fresh: Throw[] = [];
  for (const c of list.slice(p.received - from)) {
    p.received++;
    // A throw is [t, x, y]; {t, x, y} is read too.
    const arr = Array.isArray(c) ? c : [(c as Cast | null)?.t, (c as Cast | null)?.x, (c as Cast | null)?.y];
    const t = num(arr[0]), x = num(arr[1]), y = num(arr[2]);
    if (!(t === t && x === x && y === y)) continue;
    if (t > rel + CLOCK_SLACK_MS) continue;
    const th = p.run.throwNet(t, x, y);
    if (th) { p.casts.push({ t: th.t, x: th.x, y: th.y }); fresh.push(th); }
  }
  // Done means done only when everything it had was heard: a final message that was cut short is not the last word.
  if (final && !truncated) p.finished = true;
  return { have: p.received, fresh, feed: feedOf(userId, fresh), finished: p.finished };
}

function feedOf(u: string, fresh: Throw[]): TkFeed[] {
  const out: TkFeed[] = [];
  for (const th of fresh) {
    for (const e of th.events) {
      if (e.type === 'catch' && e.kind === 'golden') out.push({ u, k: 'golden', pts: e.pts });
      else if (e.type === 'catch' && e.kind === 'catfish') out.push({ u, k: 'catfish', pts: e.pts });
      else if (e.type === 'multi' && e.n >= 5) out.push({ u, k: 'school', n: e.n });
      else if (e.type === 'combo' && !e.broke && e.combo >= 10 && e.mult >= 3) out.push({ u, k: 'combo', n: e.combo });
      else if (e.type === 'firework') out.push({ u, k: 'firework' });
    }
  }
  return out.slice(0, 3);
}

/** Everyone who can still play has said they are done (or is gone). */
export function allFinished(m: TkMatch): boolean {
  return m.players.every(p => p.finished || !p.connected);
}

export interface TkLive { u: string; s: number; c: number; f: 0 | 1 }
/** The standings as they are now, for the strip of scores everyone sees. */
export function live(m: TkMatch): TkLive[] {
  return m.players.map(p => ({ u: p.userId, s: p.run?.score ?? 0, c: p.run?.combo ?? 0, f: p.finished ? 1 : 0 }));
}

/**
 * Close the round: put them in order, name the winner and the podium, and say what to write down. Only the first
 * call does anything — the clock and the last finisher may both ask.
 */
export function finalize(matchId: string): { match: TkMatch; awards: Award[] } | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round') return null;
  const score = (p: TkPlayer) => p.run?.score ?? 0;
  const throws = (p: TkPlayer) => p.run?.throws ?? 0;
  const order = [...m.players].sort((a, b) =>
    score(b) - score(a) || (b.run?.bestCombo ?? 0) - (a.run?.bestCombo ?? 0) || throws(a) - throws(b) || a.userId.localeCompare(b.userId));
  const played = (p: TkPlayer) => throws(p) >= MIN_PLAYED_THROWS;
  // Winning needs somebody to beat: two who actually played.
  const contested = order.filter(played).length >= 2;
  let medal = 0;
  m.results = order.map((p, i) => {
    const run = p.run;
    const caught = run?.caught ?? {};
    const good = Object.values(caught).reduce((s, n) => s + (n ?? 0), 0);
    const junk = Object.values(run?.junk ?? {}).reduce((s, n) => s + (n ?? 0), 0);
    const isPlayed = played(p);
    const podium = (contested && isPlayed && medal < 3 ? ++medal : 0) as 0 | 1 | 2 | 3;
    return {
      userId: p.userId, nickname: p.nickname, ...lookOf(p), rank: i + 1, score: score(p), throws: throws(p), hits: run?.hits ?? 0,
      bestCombo: run?.bestCombo ?? 0, fish: good, golden: caught.golden ?? 0, junk, won: podium === 1 && score(p) > 0, podium,
      played: isPlayed, saved: p.saved, left: p.left, ...(countsForRewards(m) ? {} : { closed: true }),
    };
  });
  m.status = 'results';
  const awards: Award[] = m.results.filter(r => r.saved && r.played && !r.closed).map(r => ({
    userId: r.userId, score: r.score, bestCombo: r.bestCombo, fish: r.fish, golden: r.golden, throws: r.throws, hits: r.hits,
    won: r.won, podium: r.podium, seed: m.seed, casts: m.players.find(p => p.userId === r.userId)?.casts ?? [], room: contested,
  }));
  return { match: m, awards };
}

/** The host opens the room again for another round, with whoever is still there. */
export function rematch(matchId: string, byUserId: string): TkMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return null;
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  m.players.forEach((p, i) => { p.seat = i; p.run = null; p.casts = []; p.received = 0; p.finished = false; });
  if (m.players.length === 0) { closeMatch(m); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(m.players)!;
  m.status = 'lobby';
  m.results = null;
  m.seed = 0;
  m.startAt = 0;
  return m;
}

/** A shout across the room: one of the few allowed, from a player, not too often. */
export function emote(matchId: string, userId: string, e: unknown, now: number = Date.now()): { u: string; e: string } | null {
  const m = matches.get(matchId);
  if (!m || !m.players.some(p => p.userId === userId && !p.left)) return null;
  if (typeof e !== 'string' || !(EMOTES as readonly string[]).includes(e)) return null;
  if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS) return null;
  m.emoteAt.set(userId, now);
  return { u: userId, e };
}

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface TkState {
  id: string;
  code: string;
  status: TkStatus;
  hostId: string;
  maxPlayers: number;
  duel: boolean;
  round: number;
  players: Array<{ userId: string; nickname: string; seat: number; connected: boolean; avatar: string; avatarUrl: string | null; frame: string | null; finished: boolean; left: boolean; saved: boolean }>;
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: ReturnType<typeof publicWatchers>;
  /** The seed stays secret until there is a round to play. */
  seed: number | null;
  startAt: number | null;
  /** The server's clock when this was sent — a phone corrects its own by it. */
  serverNow: number;
  results: TkResult[] | null;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
}

/** One viewer's version of the table. There is nothing here that one may see and another may not once a round has begun. */
export function stateFor(m: TkMatch, viewerUserId: string, now: number = Date.now()): TkState {
  const started = m.status !== 'lobby';
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, duel: m.duel, round: m.round,
    players: m.players.filter(p => !(p.left && m.status !== 'round')).map(p => ({
      userId: p.userId, nickname: p.nickname, seat: p.seat, connected: p.connected, ...lookOf(p), finished: p.finished, left: p.left, saved: p.saved,
    })),
    spectators: publicWatchers(m),
    seed: started ? m.seed : null, startAt: started ? m.startAt : null, serverNow: now, results: m.results, engine: ENGINE,
    ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

/**
 * What a phone that came back in the middle of a round needs to carry on: the throws the server has played for it, and
 * how many it heard in all (what was turned away is counted too: it is where the phone starts sending again from).
 */
export function resumeInfo(m: TkMatch, userId: string): { myCasts: Array<[number, number, number]>; received: number } | null {
  if (m.status !== 'round') return null;
  const p = m.players.find(x => x.userId === userId);
  if (!p) return null;
  return { myCasts: p.casts.map(c => [c.t, c.x, c.y]), received: p.received };
}

/** The voice room of a Toko room is named after it — the client (`toko_<id>`) and the token route both rely on this. */
export const tokoVoiceRoom = (matchId: string): string => `toko_${matchId}`;
/** Who may be HEARD in a room's voice room: the players. A watcher only listens. Null for any other kind of room. */
export const tokoVoiceRights = voiceRights('toko', id => matches.get(id) ?? null);

// ── A round on one's own ────────────────────────────────────────────────────────

export type SoloMode = 'daily' | 'free' | 'ghost';

export const SOLO_COUNTDOWN_MS = 4000;
const SOLO_TTL_MS = 10 * 60_000;

/** "2026-12-06" — the day, as it is in Georgia (UTC+4), when one lake is given to everybody. */
export function dayKey(now: number = Date.now()): string { return new Date(now + 4 * 3600_000).toISOString().slice(0, 10); }

/** The lake of a day: the same for everybody who plays that day, and not guessable before it. */
export function dailySeed(day: string): number {
  let h = 0x811c9dc5;
  const s = `toko-derby:${day}:lake`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h ^ (h >>> 15)) >>> 0;
}

interface SoloRun { id: string; userId: string; seed: number; mode: SoloMode; day: string; startedAt: number; startAt: number; ghostOf: string | null; ghostScore: number }
const solo = new Map<string, SoloRun>();

export interface SoloInfo { runId: string; seed: number; mode: SoloMode; day: string; startAt: number; serverNow: number }

/** Begin a run alone. The seed comes from here so that what comes back can be checked against it. */
export function soloStart(userId: string, mode: SoloMode, opts: { seed?: number; ghostOf?: string | null; ghostScore?: number } = {}, now: number = Date.now()): SoloInfo {
  for (const [id, r] of solo) if (now - r.startedAt > SOLO_TTL_MS) solo.delete(id);
  // Three open runs at most per person: starting a fourth quietly drops the oldest.
  const mine = [...solo.entries()].filter(([, r]) => r.userId === userId).sort((a, b) => a[1].startedAt - b[1].startedAt);
  while (mine.length >= 3) solo.delete(mine.shift()![0]);
  const day = dayKey(now);
  const seed = (mode === 'daily' ? dailySeed(day) : (opts.seed ?? randomSeed())) >>> 0;
  const id = `tr_${now.toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const startAt = now + SOLO_COUNTDOWN_MS;
  solo.set(id, { id, userId, seed, mode, day, startedAt: now, startAt, ghostOf: opts.ghostOf ?? null, ghostScore: opts.ghostScore ?? 0 });
  return { runId: id, seed, mode, day, startAt, serverNow: now };
}

/** Read the throws a phone sent: [t, x, y] each (or {t, x, y}), as many as a round can hold. */
export function parseCasts(raw: unknown): Cast[] {
  if (!Array.isArray(raw)) return [];
  const out: Cast[] = [];
  for (const c of raw.slice(0, MAX_THROWS + 20)) {
    const arr = Array.isArray(c) ? c : [(c as Cast | null)?.t, (c as Cast | null)?.x, (c as Cast | null)?.y];
    const t = num(arr[0]), x = num(arr[1]), y = num(arr[2]);
    if (t === t && x === x && y === y) out.push({ t, x, y });
  }
  return out;
}

export type SoloDone =
  | { ok: true; run: Run; tally: Tally; casts: Cast[]; mode: SoloMode; day: string; seed: number; ghostOf: string | null; ghostScore: number }
  | { ok: false; reason: 'unknown' | 'early' };

/**
 * Finish a run: one run can be finished once, by the person who began it, and only after the round has run its whole
 * length here — a phone cannot hand in a round it has not played. What it throws is played again on the lake; what is
 * not allowed does not happen.
 */
export function soloFinish(userId: string, runId: string, raw: unknown, now: number = Date.now()): SoloDone {
  const r = solo.get(runId);
  if (!r || r.userId !== userId) return { ok: false, reason: 'unknown' };
  if (now < r.startAt + ROUND_MS - CLOCK_SLACK_MS) return { ok: false, reason: 'early' };   // not finished: it stays open for the real end
  solo.delete(runId);
  const run = new Run(r.seed);
  const casts: Cast[] = [];
  const rel = now - r.startAt;
  for (const c of parseCasts(raw)) {
    if (c.t > rel + CLOCK_SLACK_MS) continue;
    const th = run.throwNet(c.t, c.x, c.y);
    if (th) casts.push({ t: th.t, x: th.x, y: th.y });
  }
  return { ok: true, run, tally: run.tally(), casts, mode: r.mode, day: r.day, seed: r.seed, ghostOf: r.ghostOf, ghostScore: r.ghostScore };
}

/** What a run of this many throws and fish is worth writing down: a round with nothing in it is not a hand. */
export function soloCounts(tally: Tally): boolean { return tally.throws >= MIN_PLAYED_THROWS && tally.score > 0; }

/** The total of good things in a tally, and the golden ones. */
export function fishOf(tally: Tally): { fish: number; golden: number; junk: number } {
  const fish = Object.values(tally.caught).reduce((s, n) => s + (n ?? 0), 0);
  const junk = Object.values(tally.junk).reduce((s, n) => s + (n ?? 0), 0);
  return { fish, golden: tally.caught.golden ?? 0, junk };
}

/** For tests. */
export function _reset(): void { matches.clear(); playerMatch.clear(); solo.clear(); }

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
