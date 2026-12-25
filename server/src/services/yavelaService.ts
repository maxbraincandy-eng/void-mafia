/**
 * ყაველას თავგადასავალი — the rooms, the rounds, and what a phone is allowed to claim.
 *
 * Everybody in a room plays the same rain (one seed, see yavelaSchedule.ts) at the same moment, on
 * their own phone, and the server only keeps the score. It does not see the finger. So it cannot be
 * told anything it cannot check against the rain itself: a claim is counts of what was caught, a
 * number of hits, and how far into the run it was made — and every one of them is cut down to
 * what could have reached him by then, and to what the clock allows. The points are never taken
 * from the phone; they are worked out here from the counts.
 *
 * There is no time limit. A run ends when the third life goes, so what ends a room's round is
 * everyone having finished — and, so that nobody can hold a room hostage by walking away, a player
 * who has stopped reporting is counted finished after a while, and a round that has lasted for ever
 * is closed (see STALE_MS and MAX_ROUND_MS).
 *
 * That is not a proof an honest hand was behind the phone — nothing short of replaying the finger
 * is — but it bounds what a dishonest one can claim to a perfect round, which is a ceiling worth a
 * joke, not a leaderboard worth cheating for.
 *
 * Rooms are held in memory, like the other table games: a restart ends the round in progress.
 */

import { Rain, arrived, pointsOf, emptyCounts, LIVES, ARENA_W, type Counts } from './yavelaSchedule.js';
import { visibleWatchers } from '../lib/stealth.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';

export const MAX_PLAYERS = 8;
/** People who may sit and watch one room: no seat, no score, and nothing they do reaches the players. */
export const MAX_SPECTATORS = 30;
/** Where a player's thumb is is not told to the watchers more often than this. */
export const MIN_POS_GAP_MS = 30;
/** From "start" to the first thing appearing: time to see who is in, and to get a thumb ready. */
export const COUNTDOWN_MS = 4000;
/** After a round has been closed for being too long, how long the last claims may still arrive. */
export const GRACE_MS = 2500;
/**
 * A phone that is playing says so several times a second. One that has said nothing for this long is
 * not playing any more — its screen is off, its network gone — and the room does not wait for it.
 */
export const STALE_MS = 20_000;
/** However well they play, a round is closed after this long. It is a fence, not a rule: nobody gets near it. */
export const MAX_ROUND_MS = 20 * 60 * 1000;
/** A phone is not heard more often than this; its final word always is. */
export const MIN_REPORT_GAP_MS = 100;
/** How far ahead of the server's clock a phone may say it has played — a slow network, not a head start. */
export const CLOCK_SLACK_MS = 2000;
/**
 * A hand counts toward the rank only if the player was in the round for this long. Anyone can open
 * and close rounds as fast as they can type; this is the floor under what "played" has to mean. It
 * sits below the quickest honest end (three hits need hazards that have arrived, and a protected
 * second between each) so a real round is never turned down.
 */
export const MIN_HAND_MS = 4000;
const GC_MS = 3 * 60 * 60 * 1000;
/** A run on one's own can last as long as the player does; this is only for the ones that were walked away from. */
const SOLO_TTL_MS = 3 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type Status = 'lobby' | 'round' | 'results';

/** How someone looks and whether their medals can be kept (a guest has no profile to keep them on). */
export interface Who { avatar?: string; avatarUrl?: string | null; frame?: string | null; saved?: boolean; rounds?: number }

export interface YPlayer {
  userId: string;
  socketId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
  connected: boolean;
  saved: boolean;
  /** Hands played so far — the rank star is drawn from it. */
  rounds: number;
  counts: Counts;
  hits: number;
  /** How far into the run this player has got, as last claimed. */
  ms: number;
  finished: boolean;
  lastReportAt: number;
  /** When this player's position was last passed on to the watchers. */
  lastPosAt: number;
}

/** Somebody watching. A phone that drops is simply not watching any more and sits down again by the code. */
export interface YSpectator {
  userId: string;
  socketId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

export interface YMatch {
  id: string;
  code: string;
  /** პირადი ოთახი (services/tablePrivacy.ts). */
  isPrivate?: boolean;
  allowWatch?: boolean;
  hostId: string;
  status: Status;
  maxPlayers: number;
  players: YPlayer[];
  spectators: YSpectator[];
  createdAt: number;
  round: number;
  seed: number;
  startAt: number;
  /** How many were in the room when the round began — a cup for winning needs somebody to beat. */
  startedWith: number;
  schedule: Rain | null;
  results: YResult[] | null;
}

export interface YResult {
  userId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
  rounds: number;
  counts: Counts;
  hits: number;
  points: number;
  rank: number;
  won: boolean;
  /** Cups added to what they hold: the ones they caught, and the one for winning. */
  cupsGained: number;
  saved: boolean;
  /** Whether this round was played long enough to count as a hand (and to keep what was won). */
  counted: boolean;
  /** A private room's round: nothing of it is kept. */
  closed?: boolean;
}

/** What to write down for someone when a round is over. */
export interface Award { userId: string; bronze: number; silver: number; gold: number; cups: number; points: number; won: boolean }

export interface Claim { counts: Counts; hits: number; ms: number }

const matches = new Map<string, YMatch>();
/** The room a person is in. One at a time. */
const playerMatch = new Map<string, string>();

const randomSeed = (): number => Math.floor(Math.random() * 4294967296) >>> 0;

function newCode(): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < 6; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
}

/** The room is over: nobody is in it any more, players and watchers alike. */
function closeMatch(m: YMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

/** Forget rooms nobody has touched for hours. */
function prune(now: number): void {
  for (const m of matches.values()) {
    if (now - m.createdAt > GC_MS) closeMatch(m);
  }
}

function seat(userId: string, socketId: string, nickname: string, who: Who = {}): YPlayer {
  return {
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null,
    frame: who.frame ?? null, connected: true, saved: !!who.saved, rounds: Math.max(0, Math.floor(who.rounds ?? 0)),
    counts: emptyCounts(), hits: 0, ms: 0, finished: false, lastReportAt: 0, lastPosAt: 0,
  };
}

// ── Claims ──────────────────────────────────────────────────────────────────────

const whole = (v: unknown, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
  return Math.max(0, Math.min(max, n));
};

/**
 * Cut a claim down to what could be true. `maxMs` is how far into the run the clock allows.
 * Anything that is not a plain count of the right kind is read as zero.
 */
export function clampClaim(schedule: Rain, raw: unknown, maxMs: number): Claim {
  const r = (raw ?? {}) as { counts?: Partial<Record<keyof Counts, unknown>>; hits?: unknown; ms?: unknown };
  const ms = whole(r.ms, Math.max(0, Math.floor(maxMs)));
  const reach = arrived(schedule, ms);
  const c = r.counts ?? {};
  return {
    ms,
    counts: {
      bronze: whole(c.bronze, reach.counts.bronze), silver: whole(c.silver, reach.counts.silver),
      gold: whole(c.gold, reach.counts.gold), cup: whole(c.cup, reach.counts.cup),
    },
    hits: whole(r.hits, Math.min(LIVES, reach.hazards)),
  };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export function getMatch(id: string): YMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): YMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export function tableOf(userId: string): YMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

export function createMatch(userId: string, socketId: string, nickname: string, who: Who = {}, now: number = Date.now()): YMatch {
  prune(now);
  const m: YMatch = {
    id: `yv_${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`, code: newCode(), ...bornPrivate('yavela', userId), hostId: userId, status: 'lobby',
    maxPlayers: MAX_PLAYERS, players: [seat(userId, socketId, nickname, who)], spectators: [], createdAt: now, round: 0, seed: 0, startAt: 0,
    startedWith: 0, schedule: null, results: null,
  };
  matches.set(m.id, m);
  playerMatch.set(userId, m.id);
  return m;
}

/** Sit down in a room that has not started. Somebody already in it is simply back on a new socket. */
export function joinMatch(code: string, userId: string, socketId: string, nickname: string, who: Who = {}): YMatch | null {
  const m = getMatchByCode(code);
  if (!m) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) { there.socketId = socketId; there.connected = true; playerMatch.set(userId, m.id); return m; }
  if (m.status !== 'lobby' || m.players.length >= m.maxPlayers) return null;
  // Somebody who was watching and takes a seat is a player now, not both.
  m.spectators = m.spectators.filter(w => w.userId !== userId);
  m.players.push(seat(userId, socketId, nickname, who));
  playerMatch.set(userId, m.id);
  return m;
}

/**
 * Sit down to watch a room: in its lobby, in the middle of a round, or over its results — never in one
 * with nobody left in it. A watcher is not a player: they take no seat, they are not counted when the
 * room is full or when it is time to close a round, and they can neither report nor start anything.
 * Somebody who is already playing here and asks to watch is simply back at their own seat.
 */
export function spectateMatch(code: string, userId: string, socketId: string, nickname: string, who: Who = {}): { match: YMatch; isNew: boolean } | null {
  const m = getMatchByCode(code);
  if (!m || !m.players.some(p => p.connected)) return null;
  const player = m.players.find(p => p.userId === userId);
  if (player) { player.socketId = socketId; player.connected = true; playerMatch.set(userId, m.id); return { match: m, isNew: false }; }
  const there = m.spectators.find(w => w.userId === userId);
  if (there) { there.socketId = socketId; playerMatch.set(userId, m.id); return { match: m, isNew: false }; }
  if (m.spectators.length >= MAX_SPECTATORS) return null;
  m.spectators.push({
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Viewer', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null,
  });
  playerMatch.set(userId, m.id);
  return { match: m, isNew: true };
}

export const isWatcher = (m: YMatch, userId: string): boolean => m.spectators.some(w => w.userId === userId);

/** Walk out. The room goes on without them — the host passes to someone still there. */
export function leaveMatch(matchId: string, userId: string): YMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  // A watcher getting up changes nothing about the room.
  if (m.spectators.some(w => w.userId === userId)) { m.spectators = m.spectators.filter(w => w.userId !== userId); return m; }
  m.players = m.players.filter(p => p.userId !== userId);
  // Nobody left to play: the room is over, and anyone still watching it is told by the caller.
  if (m.players.length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = (m.players.find(p => p.connected) ?? m.players[0]!).userId;
  return m;
}

export function listMatches(): Array<{ id: string; code: string; hostName: string; playerCount: number; maxPlayers: number }> {
  return [...matches.values()]
    .filter(m => isListed(m) && m.status === 'lobby')
    .map(m => ({
      id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '', playerCount: m.players.length, maxPlayers: m.maxPlayers,
    }));
}

export interface YWatchItem { id: string; code: string; hostName: string; status: Status; playerCount: number; maxPlayers: number; spectatorCount: number; names: string[] }
/** Rooms somebody can sit down to watch: any with a player still on the line, whatever it is doing. */
export function listWatchable(): YWatchItem[] {
  return [...matches.values()]
    .filter(m => isListed(m) && m.players.some(p => p.connected) && m.spectators.length < MAX_SPECTATORS)
    .map(m => ({
      id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '', status: m.status,
      playerCount: m.players.length, maxPlayers: m.maxPlayers, spectatorCount: visibleWatchers(m.spectators).length, names: m.players.map(p => p.nickname),
    }));
}

/**
 * The host starts the round. The seed is chosen now and not before, so nobody can have worked out
 * the rain while they were still waiting in the lobby.
 */
export function startMatch(matchId: string, byUserId: string, now: number = Date.now(), seed: number = randomSeed()): YMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'lobby') return null;
  gameStarts(m);
  m.status = 'round';
  m.round += 1;
  m.seed = seed >>> 0;
  m.schedule = new Rain(m.seed);
  m.startAt = now + COUNTDOWN_MS;
  m.startedWith = m.players.length;
  m.results = null;
  for (const p of m.players) { p.counts = emptyCounts(); p.hits = 0; p.ms = 0; p.finished = false; p.lastReportAt = 0; p.lastPosAt = 0; }
  return m;
}

/**
 * Take a phone's word for how it is going. Returns whether it was taken. Claims only ever go up: a
 * late or repeated one cannot take back what an earlier one said.
 */
export function report(matchId: string, userId: string, raw: unknown, now: number = Date.now(), final = false): boolean {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round' || !m.schedule) return false;
  const p = m.players.find(x => x.userId === userId);
  if (!p || p.finished) return false;
  if (now < m.startAt - 200) return false;
  if (!final && now - p.lastReportAt < MIN_REPORT_GAP_MS) return false;
  p.lastReportAt = now;
  const c = clampClaim(m.schedule, raw, Math.max(0, now - m.startAt + CLOCK_SLACK_MS));
  p.counts = {
    bronze: Math.max(p.counts.bronze, c.counts.bronze), silver: Math.max(p.counts.silver, c.counts.silver),
    gold: Math.max(p.counts.gold, c.counts.gold), cup: Math.max(p.counts.cup, c.counts.cup),
  };
  p.hits = Math.max(p.hits, c.hits);
  p.ms = Math.max(p.ms, c.ms);
  if (final || p.hits >= LIVES) p.finished = true;
  return true;
}

/**
 * Where a player's thumb is, to be shown to the watchers — and to nobody else, since the other players
 * are busy with a rain of their own. Only somebody still playing in a round that is on may say it, and
 * not more often than a person could move: the answer is the position to pass on, cut down to the
 * arena, or null when this is not to be passed on.
 */
export function relayPos(matchId: string, userId: string, rawX: unknown, now: number = Date.now()): number | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round' || m.spectators.length === 0) return null;
  const p = m.players.find(x => x.userId === userId);
  if (!p || p.finished || now < m.startAt - 200) return null;
  if (typeof rawX !== 'number' || !Number.isFinite(rawX)) return null;
  if (now - p.lastPosAt < MIN_POS_GAP_MS) return null;
  p.lastPosAt = now;
  return Math.round(Math.max(0, Math.min(ARENA_W, rawX)));
}

/** The voice room of a Yavela room is named after it — the client and the token route both rely on this. */
export const yavelaVoiceRoom = (matchId: string): string => `yavela_${matchId}`;

/**
 * Who may be HEARD in a room's voice room: the players. Somebody watching, or a stranger who knows the
 * room's id, gets a token that can only listen. Decided here, from who is actually in the room — never
 * from anything the asker says. Null for a room that is not a Yavela one.
 */
export function yavelaVoiceRights(room: string, identity: string): { canPublish: boolean } | null {
  const prefix = yavelaVoiceRoom('');
  if (!room.startsWith(prefix)) return null;
  const m = matches.get(room.slice(prefix.length));
  return { canPublish: !!m && m.players.some(p => p.userId === identity) };
}

/**
 * Count as finished whoever has stopped reporting. A player is expected to be heard from every
 * quarter of a second; they are given `STALE_MS` before the room stops waiting. Returns whether
 * anybody was newly counted out. What they had claimed so far is what they keep.
 */
export function sweepStale(matchId: string, now: number = Date.now()): boolean {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round') return false;
  let any = false;
  for (const p of m.players) {
    if (p.finished) continue;
    const last = Math.max(p.lastReportAt, m.startAt);
    if (now - last > STALE_MS) { p.finished = true; any = true; }
  }
  return any;
}

/** Everyone who can still play has said they are done. */
export function allFinished(m: YMatch): boolean {
  return m.players.every(p => p.finished || !p.connected);
}

/** When the round must be closed whatever anyone says. */
export function closesAt(m: YMatch): number { return m.startAt + MAX_ROUND_MS + GRACE_MS; }

export interface Live { userId: string; points: number; hits: number; finished: boolean }
/** The standings as they are now, for the strip along the top of everyone's screen. */
export function live(m: YMatch): Live[] {
  return m.players.map(p => ({ userId: p.userId, points: pointsOf(p.counts), hits: p.hits, finished: p.finished }));
}

/**
 * Close the round: put them in order, name a winner, and say what to write down. Only the first call
 * does anything — the timer and the last finisher may both ask.
 */
export function finalize(matchId: string): { match: YMatch; awards: Award[] } | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round') return null;
  const order = [...m.players].sort((a, b) =>
    pointsOf(b.counts) - pointsOf(a.counts) || a.hits - b.hits || b.ms - a.ms || a.userId.localeCompare(b.userId));
  const top = order[0];
  // A cup for winning is for beating someone: it needs two in the room, and something on the board.
  const winnerId = m.startedWith >= 2 && top && pointsOf(top.counts) > 0 ? top.userId : null;
  m.results = order.map((p, i) => {
    const won = p.userId === winnerId;
    return {
      userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, rounds: p.rounds,
      counts: { ...p.counts }, hits: p.hits, points: pointsOf(p.counts), rank: i + 1, won,
      cupsGained: p.counts.cup + (won ? 1 : 0), saved: p.saved, counted: p.ms >= MIN_HAND_MS, ...(countsForRewards(m) ? {} : { closed: true }),
    };
  });
  m.status = 'results';
  const awards: Award[] = m.results.filter(r => r.saved && r.counted && !r.closed).map(r => ({
    userId: r.userId, bronze: r.counts.bronze, silver: r.counts.silver, gold: r.counts.gold, cups: r.cupsGained, points: r.points, won: r.won,
  }));
  return { match: m, awards };
}

/** The host opens the room again for another round, with whoever is still there. */
export function rematch(matchId: string, byUserId: string): YMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'results') return null;
  for (const p of m.players.filter(x => !x.connected)) { if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId); }
  m.players = m.players.filter(p => p.connected);
  m.status = 'lobby';
  m.results = null;
  m.schedule = null;
  m.seed = 0;
  m.startAt = 0;
  for (const p of m.players) { p.counts = emptyCounts(); p.hits = 0; p.ms = 0; p.finished = false; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = m.players[0]!.userId;
  return m;
}

/** Back on a new socket after a drop or a reload: the same seat, the same score. */
export function resumeForUser(userId: string, socketId: string): YMatch | null {
  const m = tableOf(userId);
  const p = m?.players.find(x => x.userId === userId);
  if (!m || !p) { playerMatch.delete(userId); return null; }
  p.socketId = socketId;
  p.connected = true;
  return m;
}

/**
 * A connection went. In the lobby that is the same as leaving; in a round the seat is kept — they
 * may be back in a moment — but they no longer hold anything up.
 */
export function disconnectSocket(socketId: string): string | null {
  for (const m of matches.values()) {
    // Somebody watching whose phone went is simply not watching any more.
    const w = m.spectators.find(x => x.socketId === socketId);
    if (w) { leaveMatch(m.id, w.userId); return m.id; }
    const p = m.players.find(x => x.socketId === socketId);
    if (!p) continue;
    if (m.status === 'lobby') { leaveMatch(m.id, p.userId); return m.id; }
    p.connected = false;
    if (m.players.every(x => !x.connected) && m.status === 'results') closeMatch(m);
    return m.id;
  }
  return null;
}

/** What everybody in the room is shown. The seed stays secret until there is a round to play. */
export interface YPublic {
  id: string;
  code: string;
  status: Status;
  hostId: string;
  maxPlayers: number;
  round: number;
  players: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; connected: boolean; rounds: number; finished: boolean }>;
  /** Everybody is shown who is watching, the players above all. */
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  seed: number | null;
  startAt: number | null;
  /** The server's clock when this was sent — a phone corrects its own by it. */
  serverNow: number;
  results: YResult[] | null;
}

export function publicView(m: YMatch, now: number = Date.now()): YPublic {
  const started = m.status !== 'lobby';
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, round: m.round,
    players: m.players.map(p => ({
      userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, connected: p.connected, rounds: p.rounds, finished: p.finished,
    })),
    // The owner who watches in stealth is not listed, nor counted anywhere (lib/stealth.ts) — they still get this state.
    spectators: visibleWatchers(m.spectators).map(w => ({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame })),
    seed: started ? m.seed : null, startAt: started ? m.startAt : null, serverNow: now, results: m.results,
  };
}

// ── A round on one's own ────────────────────────────────────────────────────────

interface SoloRun { userId: string; seed: number; startedAt: number; schedule: Rain }
const solo = new Map<string, SoloRun>();

/** Begin a run alone. The seed comes from here so that a result can be checked against it. */
export function soloStart(userId: string, now: number = Date.now(), seed: number = randomSeed()): { runId: string; seed: number; serverNow: number } {
  for (const [id, r] of solo) if (now - r.startedAt > SOLO_TTL_MS) solo.delete(id);
  // Three open runs at most per person: starting a fourth quietly drops the oldest.
  const mine = [...solo.entries()].filter(([, r]) => r.userId === userId).sort((a, b) => a[1].startedAt - b[1].startedAt);
  while (mine.length >= 3) solo.delete(mine.shift()![0]);
  const runId = `ys_${now.toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  solo.set(runId, { userId, seed: seed >>> 0, startedAt: now, schedule: new Rain(seed >>> 0) });
  return { runId, seed: seed >>> 0, serverNow: now };
}

/** Finish it. A run can be finished once, by the person who began it, and claims no more than the time since it began allows. */
export function soloFinish(userId: string, runId: string, raw: unknown, now: number = Date.now()): { claim: Claim; award: Award | null } | null {
  const run = solo.get(runId);
  if (!run || run.userId !== userId) return null;
  solo.delete(runId);
  const claim = clampClaim(run.schedule, raw, Math.max(0, now - run.startedAt + CLOCK_SLACK_MS));
  return {
    claim,
    // Too short to be a game: it is answered, but nothing is written down.
    award: claim.ms < MIN_HAND_MS ? null
      : { userId, bronze: claim.counts.bronze, silver: claim.counts.silver, gold: claim.counts.gold, cups: claim.counts.cup, points: pointsOf(claim.counts), won: false },
  };
}

/** For tests: forget everything. */
export function _reset(): void { matches.clear(); playerMatch.clear(); solo.clear(); }

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
