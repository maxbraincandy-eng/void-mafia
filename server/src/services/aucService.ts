/**
 * მაფიის აუქციონი — the rooms, the captains, the auction, the rounds and the results.
 *
 * The rules are in aucCore.ts; the strengths are in aucStats.ts (and are only ever looked at here). This file is the table:
 * who is in it, what phase it is in, and the clock that moves it on. A room is a state with deadlines; nothing is played
 * in real time except the reaction test, where a phone's tap is compared with the moment "now!" was shown.
 *
 * Two to twelve people sit; computer players fill the seats up to eight (or to the next four). A quarter of the seats are
 * captains, chosen at random from the people. Watchers see the same and cannot bid or tap. Nobody sees a strength number,
 * and nobody sees the points until the end.
 */

import { randomBytes } from 'crypto';
import {
  type Seat as CoreSeat, type AuctionState, COINS, ROUNDS, TEAM_SIZE, ENGINE, DEFAULT_STRENGTH, BOT_STRENGTH, NO_TAP_MS,
  seatCount, captainCount, clampStrength, newAuction, openNextLot, placeBid, closeLot, handOutUnsold, canBid, maxBid, openPlaces,
  teamSeats, scoreRound, botTime, teamResults, LOT_FIRST_MS,
} from './aucCore.js';
import type { MatchRecord } from './aucStats.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 2;
export const INTRO_MS = 6_000;
export const HANDOUT_MS = 2_500;
export const REVEAL_MS = 2_500;
export const WAIT_MIN_MS = 1_500;
export const WAIT_SPREAD_MS = 2_000;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '👏', '😱', '💰', '👑', '🤯', '🤝'] as const;
export const EMOTE_GAP_MS = 1200;

export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'wait' | 'go' | 'reveal' | 'results';

export interface AucPlayer extends Seat {
  /** Strength (1–10): kept here, sent to nobody. */
  strength: number;
  left: boolean;
}

export interface AucBot { id: string; nickname: string; strength: number }

export interface AucMatch extends Table<AucPlayer> {
  id: string;
  code: string;
  status: AucStatus;
  hostId: string;
  maxPlayers: number;
  bots: AucBot[];
  /** Everybody on the table, humans and computer players, in seat order. */
  seatIds: string[];
  captains: string[];
  auction: AuctionState | null;
  phase: AucPhase;
  /** When the phase ends (ms). */
  deadline: number;
  /** The reaction test: which round (1…ROUNDS), when "now!" was shown, what each seat did, and whether every seat has tapped. */
  round: number;
  goAt: number;
  taps: Map<string, { ms: number | null; falseStart: boolean }>;
  botRolls: Map<string, number>;
  /** Points as they come in, by seat; shown only at the end. */
  points: Record<string, number>;
  /** Each seat's points by round (for the best buy, the awards). */
  lastRound: Record<string, number> | null;
  winners: string[];
  createdAt: number;
  emoteAt: Map<string, number>;
  idleSince: number | null;
  /** What the room knows about the auction's end: the captains and their teams, for the results. */
  finalTeams: ReturnType<typeof teamResults> | null;
}

let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

let rng: () => number = Math.random;
/** For tests: the room's dice. */
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

const matches = new Map<string, AucMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const humans = (m: Pick<AucMatch, 'players'>): AucPlayer[] => m.players.filter(p => !p.left);
const nameOf = (m: AucMatch, id: string): string => m.players.find(p => p.userId === id)?.nickname ?? m.bots.find(b => b.id === id)?.nickname ?? '?';
const strengthOf = (m: AucMatch, id: string): number => m.players.find(p => p.userId === id)?.strength ?? m.bots.find(b => b.id === id)?.strength ?? DEFAULT_STRENGTH;

function seatOf(userId: string, socketId: string, nickname: string, who: Who | undefined): AucPlayer {
  return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), strength: DEFAULT_STRENGTH, left: false };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): AucMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): AucMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: AucMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): AucMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): AucMatch {
  const id = randomBytes(8).toString('hex');
  const m: AucMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, bots: [], seatIds: [], captains: [], auction: null,
    phase: 'intro', deadline: 0, round: 0, goAt: 0, taps: new Map(), botRolls: new Map(), points: {}, lastRound: null, winners: [],
    createdAt: now, emoteAt: new Map(), idleSince: null, finalTeams: null,
    players: [], spectators: [], kicked: new Set(), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: AucMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: AucMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) {
    if (there.left) return null;
    there.socketId = socketId; there.connected = true; playerMatch.set(userId, matchId); m.idleSince = null;
    return { match: m, isNew: false };
  }
  if (m.status !== 'lobby' || m.players.length >= m.maxPlayers) return null;
  dropWatcher(m, userId);
  m.players.push(seatOf(userId, socketId, nickname, who));
  playerMatch.set(userId, matchId);
  m.idleSince = null;
  return { match: m, isNew: true };
}

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: AucMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(humans(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): AucMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (humans(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/**
 * A player walks out, or is taken out. In the lobby the seat goes. In a match the seat stays, played by the room (a
 * computer player's time, and no bids for a captain who has gone); the points they have stay with the team.
 */
function removePlayer(m: AucMatch, userId: string): AucMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (humans(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(humans(m)) ?? m.hostId;
  return m;
}

export function leaveMatch(matchId: string, userId: string): AucMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: AucMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

export function transferHost(matchId: string, byUserId: string, targetUserId: string): AucMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: AucPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): AucMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as AucPlayer).left) { playerMatch.delete(userId); return null; }
  p.socketId = socketId; p.connected = true; m.idleSince = null;
  return m;
}

export function disconnectSocket(socketId: string, now: number = Date.now()): string | null {
  for (const m of matches.values()) {
    const w = m.spectators.find(s => s.socketId === socketId);
    if (w) { leaveSpectator(m.id, w.userId); return m.id; }
    const p = m.players.find(x => x.socketId === socketId);
    if (!p) continue;
    if (m.status === 'play') {
      p.connected = false;
      if (!humans(m).some(h => h.connected)) m.idleSince = m.idleSince ?? now;
      return m.id;
    }
    removePlayer(m, p.userId);
    return m.id;
  }
  return null;
}

export function sweepIdle(now: number = Date.now()): string[] {
  const gone: string[] = [];
  for (const m of [...matches.values()]) {
    if (m.status === 'lobby') continue;
    if (humans(m).some(h => h.connected)) { m.idleSince = null; continue; }
    m.idleSince = m.idleSince ?? now;
    if (now - m.idleSince >= IDLE_CLOSE_MS) { closeMatch(m); gone.push(m.id); }
  }
  return gone;
}

// ── Lists ───────────────────────────────────────────────────────────────────────

export interface AucListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: AucStatus }
export interface AucWatchItem extends AucListItem { spectatorCount: number }
const listItem = (m: AucMatch): AucListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = (): AucListItem[] => [...matches.values()].filter(m => m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = (): AucWatchItem[] => [...matches.values()].filter(m => hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = AucMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

export function startBlock(m: AucMatch): string | null {
  if (humans(m).length < MIN_PLAYERS) return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს — მოიწვიე მეგობარი.`;
  if (humans(m).filter(p => p.connected).length < MIN_PLAYERS) return 'ყველა მოთამაშე ხაზზე არ არის.';
  return null;
}

/**
 * The host starts. `strengths` is what the list says of each person (by user id); anybody not on it is in the middle.
 * Computer players fill the room to eight (or to the next four); a quarter of the seats are captains, drawn from the people.
 */
export function startMatch(matchId: string, byUserId: string, strengths: Map<string, number>, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  const hs = humans(m);
  const seats = seatCount(hs.length);
  m.bots = Array.from({ length: seats - hs.length }, (_, i) => ({ id: `bot:${m.id}:${i + 1}`, nickname: `ბოტი ${i + 1} 🤖`, strength: BOT_STRENGTH }));
  for (const p of m.players) { p.strength = clampStrength(strengths.get(p.userId) ?? DEFAULT_STRENGTH); p.left = false; }
  m.seatIds = shuffle([...hs.map(p => p.userId), ...m.bots.map(b => b.id)]);
  const C = captainCount(seats);
  m.captains = shuffle(hs.map(p => p.userId)).slice(0, C);
  m.captains = m.seatIds.filter(id => m.captains.includes(id));
  m.points = Object.fromEntries(m.seatIds.map(id => [id, 0]));
  m.lastRound = null; m.winners = []; m.finalTeams = null; m.round = 0;
  m.auction = newAuction(m.seatIds.map(id => ({ id, nickname: '', human: !id.startsWith('bot:'), strength: strengthOf(m, id) })), m.captains, shuffle);
  m.status = 'play';
  m.phase = 'intro'; m.deadline = now + INTRO_MS;
  return { ok: true, match: m };
}

// ── The clock ───────────────────────────────────────────────────────────────────

export interface TickOut { changed: boolean; closed?: boolean }

/** Moves the room on by the clock. Null when nothing happened. */
export function advance(m: AucMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play' || !m.auction) return null;
  const st = m.auction;
  switch (m.phase) {
    case 'intro':
      if (now < m.deadline) return null;
      m.phase = 'auction'; openNextLot(st, now); m.deadline = st.lot?.endsAt ?? now;
      return { changed: true };
    case 'auction': {
      if (st.lot && now >= st.lot.endsAt) {
        closeLot(st, now);
        openNextLot(st, now);
        m.deadline = st.lot?.endsAt ?? now;
        return { changed: true };
      }
      if (!st.lot && st.done) {
        handOutUnsold(st, shuffle);
        m.phase = 'handout'; m.deadline = now + HANDOUT_MS;
        return { changed: true };
      }
      return null;
    }
    case 'handout':
      if (now < m.deadline) return null;
      return startRound(m, now);
    case 'wait':
      if (now < m.deadline) return null;
      m.phase = 'go'; m.goAt = now; m.deadline = now + NO_TAP_MS;
      for (const id of m.seatIds) if (id.startsWith('bot:')) {
        const b = m.bots.find(x => x.id === id)!;
        const roll = m.botRolls.get(id) ?? rng();
        m.taps.set(id, { ms: botTime(b.strength, roll), falseStart: false });
      }
      // a seat that has gone (or is offline) is played by the room, like a computer player
      for (const p of m.players) if (p.left || !p.connected) if (!m.taps.has(p.userId)) m.taps.set(p.userId, { ms: botTime(p.strength, rng()), falseStart: false });
      return { changed: true };
    case 'go':
      if (m.taps.size < m.seatIds.length && now < m.deadline) return null;
      return endRound(m, now);
    case 'reveal':
      if (now < m.deadline) return null;
      if (m.round >= ROUNDS) return finish(m, now);
      return startRound(m, now);
    default:
      return null;
  }
}

function startRound(m: AucMatch, now: number): TickOut {
  m.round += 1;
  m.taps = new Map();
  m.botRolls = new Map(m.bots.map(b => [b.id, rng()]));
  m.phase = 'wait';
  m.deadline = now + WAIT_MIN_MS + Math.floor(rng() * WAIT_SPREAD_MS);
  return { changed: true };
}

function endRound(m: AucMatch, now: number): TickOut {
  const times = m.seatIds.map(id => {
    const t = m.taps.get(id);
    return { seat: id, strength: strengthOf(m, id), ms: t?.ms ?? null, falseStart: t?.falseStart ?? false };
  });
  const { points } = scoreRound(times);
  for (const id of m.seatIds) m.points[id] = (m.points[id] ?? 0) + (points[id] ?? 0);
  m.lastRound = points;
  m.phase = 'reveal'; m.deadline = now + REVEAL_MS;
  return { changed: true };
}

function finish(m: AucMatch, now: number): TickOut {
  m.status = 'results';
  m.phase = 'results';
  const st = m.auction!;
  m.finalTeams = teamResults(st, m.points);
  m.winners = m.finalTeams.winners;
  if (recorder) {
    try { recorder(recordOf(m, now)); } catch { /* the board is not worth a match */ }
  }
  return { changed: true };
}

function recordOf(m: AucMatch, now: number): MatchRecord {
  const st = m.auction!;
  const teams = m.finalTeams!.teams;
  const winnerTeams = new Set(m.winners);
  const teamOf = new Map<string, string>();
  for (const c of m.captains) for (const id of teamSeats(st, c)) teamOf.set(id, c);
  let bestBuy: MatchRecord['bestBuy'] = null;
  for (const c of m.captains) for (const b of st.teams[c]!.buys) {
    if (b.price < 1) continue;
    const pts = m.points[b.seat] ?? 0;
    if (!bestBuy || pts > bestBuy.points || (pts === bestBuy.points && b.price < bestBuy.price)) bestBuy = { name: nameOf(m, b.seat), price: b.price, points: pts };
  }
  return {
    at: now,
    players: m.players.map(p => {
      const cap = st.teams[p.userId];
      return { userId: p.userId, nickname: p.nickname, won: winnerTeams.has(teamOf.get(p.userId) ?? ''), points: m.points[p.userId] ?? 0, spent: cap ? cap.buys.reduce((s, b) => s + b.price, 0) : 0 };
    }),
    winners: m.winners.map(c => nameOf(m, c)),
    teams: teams.map(t => ({ captain: nameOf(m, t.captain), members: t.members.map(id => nameOf(m, id)), points: t.points })),
    bestBuy,
  };
}

// ── The bids and the taps ───────────────────────────────────────────────────────

/** A captain's bid on the lot in front. */
export function bid(matchId: string, userId: string, amount: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId && !x.left);
  if (!m || !p || m.status !== 'play' || m.phase !== 'auction' || !m.auction) return no('ახლა ვერ ბიდავ.');
  if (!m.captains.includes(userId)) return no('ბიდავს მხოლოდ კაპიტანი.');
  const r = placeBid(m.auction, userId, Number(amount), now);
  if (!r.ok) return no(r.error);
  // a bid gives the lot some more time (and the state carries the new end)
  m.deadline = m.auction.lot?.endsAt ?? m.deadline;
  return { ok: true, match: m };
}

/** A phone's tap in the reaction test: before "now!" it is a false start; after, it is the time it took. */
export function tap(matchId: string, userId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId && !x.left);
  if (!m || !p || m.status !== 'play') return no('ახლა ვერ დააჭერ.');
  if (m.phase !== 'wait' && m.phase !== 'go') return no('ეს ახლა არ არის ტესტი.');
  if (m.taps.has(userId)) return { ok: true, match: m };
  if (m.phase === 'wait' || now < m.goAt) {
    m.taps.set(userId, { ms: null, falseStart: true });
  } else {
    m.taps.set(userId, { ms: Math.max(0, Math.round(now - m.goAt)), falseStart: false });
  }
  if (m.phase === 'go' && m.taps.size >= m.seatIds.length) m.deadline = Math.min(m.deadline, now);
  return { ok: true, match: m };
}

export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no('ახალი მატჩი ვერ დაიწყება.');
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (humans(m).length === 0) { closeMatch(m); return no('ოთახი დაიხურა.'); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(humans(m))!;
  m.status = 'lobby'; m.auction = null; m.captains = []; m.seatIds = []; m.bots = []; m.points = {}; m.lastRound = null; m.winners = []; m.finalTeams = null;
  m.phase = 'intro'; m.round = 0; m.taps = new Map();
  return { ok: true, match: m };
}

export const activeMatches = (): AucMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface AucSeatView { id: string; name: string; bot: boolean; captain: boolean; team: string | null; done: boolean }
export interface AucTeamView { captain: string; captainName: string; members: Array<{ id: string; name: string; price: number }>; coins: number; places: number }

export interface AucState {
  id: string; code: string; status: AucStatus; hostId: string; maxPlayers: number;
  phase: AucPhase;
  /** Milliseconds left in the phase, as of the moment this was made. */
  left: number;
  round: number; rounds: number;
  seats: AucSeatView[];
  teams: AucTeamView[];
  lot: { seat: string; name: string; price: number; leader: string | null; leaderName: string | null; endsAt: number } | null;
  /** This viewer: whether they can bid, the most they can bid, and their own place in the test. */
  me: { captain: boolean; canBid: boolean; maxBid: number; minBid: number; team: string | null; tapped: boolean; falseStart: boolean; myMs: number | null };
  /** The reaction test: the room's own "now" for a phone, once shown. */
  goAt: number;
  /** After the end: points by seat, the teams and the winners. */
  final: null | { teams: Array<{ captain: string; captainName: string; members: string[]; points: number; spent: number }>; winners: string[]; points: Record<string, number> };
  players: Array<{ userId: string; nickname: string; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; captain: boolean }>;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: AucMatch, viewerUserId: string, now: number = Date.now()): AucState {
  const st = m.auction;
  const teamOfSeat = new Map<string, string>();
  if (st) for (const c of m.captains) for (const id of teamSeats(st, c)) teamOfSeat.set(id, c);
  const captainSet = new Set(m.captains);
  const lot = st?.lot ?? null;
  const myTeam = st?.teams[viewerUserId] ?? null;
  const tapMine = m.taps.get(viewerUserId);
  const endedFinal = m.status === 'results' && m.finalTeams;
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, phase: m.phase,
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    round: m.round, rounds: ROUNDS,
    seats: m.status === 'lobby' ? [] : m.seatIds.map(id => ({
      id, name: nameOf(m, id), bot: id.startsWith('bot:'), captain: captainSet.has(id), team: teamOfSeat.get(id) ?? null,
      done: m.taps.has(id),
    })),
    teams: st ? m.captains.map(c => ({
      captain: c, captainName: nameOf(m, c), coins: st.teams[c]!.coinsLeft, places: openPlaces(st.teams[c]!),
      members: st.teams[c]!.buys.map(b => ({ id: b.seat, name: nameOf(m, b.seat), price: b.price })),
    })) : [],
    lot: lot ? { seat: lot.seat, name: nameOf(m, lot.seat), price: lot.price, leader: lot.leader, leaderName: lot.leader ? nameOf(m, lot.leader) : null, endsAt: lot.endsAt } : null,
    me: {
      captain: captainSet.has(viewerUserId),
      canBid: !!st && !!lot && captainSet.has(viewerUserId) && canBid(st, viewerUserId, Math.max(1, (lot?.price ?? 0) + 1)).ok,
      maxBid: myTeam ? maxBid(myTeam) : 0, minBid: Math.max(1, (lot?.price ?? 0) + 1),
      team: teamOfSeat.get(viewerUserId) ?? null,
      tapped: !!tapMine, falseStart: !!tapMine?.falseStart, myMs: tapMine && !tapMine.falseStart ? tapMine.ms : null,
    },
    goAt: m.goAt,
    final: endedFinal ? {
      teams: m.finalTeams!.teams.map(t => ({ captain: t.captain, captainName: nameOf(m, t.captain), members: t.members.map(id => nameOf(m, id)), points: t.points, spent: t.spent })),
      winners: m.winners, points: { ...m.points },
    } : null,
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
      userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, captain: captainSet.has(p.userId), ...lookOf(p),
    })),
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

export function emote(matchId: string, userId: string, e: unknown, now: number = Date.now()): { u: string; e: string } | null {
  const m = matches.get(matchId);
  if (!m || !m.players.some(p => p.userId === userId && !p.left)) return null;
  if (typeof e !== 'string' || !(EMOTES as readonly string[]).includes(e)) return null;
  if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS) return null;
  m.emoteAt.set(userId, now);
  return { u: userId, e };
}

export const aucVoiceRoom = (matchId: string): string => `auc_${matchId}`;
export const aucVoiceRights = voiceRights('auc', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export { LOT_FIRST_MS, COINS, TEAM_SIZE };
