/**
 * ბალისტიქსი — the rooms, the characters, the teams, the target and the match.
 *
 * The match itself is played HERE and nowhere else: this file runs the world of bxCore.ts thirty times a second for
 * every room that is in a match, feeds it what each player's thumbs are doing (and what a computer player decides),
 * and tells the room where everything is. A phone sends only what it did — where it steers its bumper, and that it
 * pressed the shot or the trick — and is never trusted with a position, a score or a hit; so there is nothing to cheat
 * with but the thumbs, which is what the game is.
 *
 * Two to four sit in a room, each as one of the four riders — Sensei on a khinkali, Yavela on the blue star, Mazana on
 * her pan, Toko on a herring — and nobody else can take that rider while it is taken. A room is either every rider for
 * themself ("solo") or two teams ("duo": the first two seats against the last two, or one against one), and the host
 * may fill a seat with a computer player, choose the arena and choose how far the match goes (the target score).
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts). Rooms are held
 * in memory, like the other table games: a restart ends the match in progress.
 */

import { randomBytes } from 'crypto';
import type { MatchRecord } from './bxStats.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import {
  newWorld, step, drain, pack, roundOver, botInput, newMind, forfeit, noInput, CHARS, CHAR_NAMES, TARGETS, DEFAULT_TARGET, ARENAS, DT, ENGINE,
  type World, type CharId, type Snap, type BxEvent, type BotMind, type Input, type ArenaId,
} from './bxCore.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE, TARGETS, DEFAULT_TARGET, ARENAS };

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const DT_MS = DT * 1000;
/** A stick that has not been heard from for this long is let go of: a phone that went quiet must not steer on for ever. */
export const INPUT_STALE_MS = 700;
/** The loop never plays more than this many steps in one go; a stall is skipped, not caught up. */
const MAX_CATCHUP = 6;
/** A room with nobody at it for this long (everyone who is a person has dropped) is closed. */
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** What a player may shout across a room — and nothing else, so that the room is never sent a stranger's text. */
export const EMOTES = ['🔥', '😂', '👏', '😱', '⚽', '👑', '😎', '🤯'] as const;
export const EMOTE_GAP_MS = 1200;

export type BxStatus = 'lobby' | 'round' | 'results';
export type BxMode = 'solo' | 'duo';

export interface BxPlayer extends Seat {
  /** The place at the table, which is also the body's number in the world. */
  seat: number;
  char: CharId;
  /** The side. In a solo room everybody is their own side (set when it starts); in a duo room 0 or 1. */
  team: number;
  /** A computer player: no phone, no voice, never a host. */
  bot: boolean;
  skill: number;
  mind: BotMind | null;
  /** Walked out in the middle of a match: not at the table any more, though the trophies of their side stay. */
  left: boolean;
  /** What the thumb is doing now, and the presses that have not been played yet. */
  x: number; y: number; dash: number; fire: number;
  /** The last input message heard — a phone is told it in every picture, and knows what the world already holds of what it did. */
  seq: number;
  inputAt: number;
}

export interface BxResult {
  userId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
  seat: number;
  char: CharId;
  team: number;
  bot: boolean;
  wins: number;
  won: boolean;
  rank: number;
  left: boolean;
}

export interface BxMatch extends Table<BxPlayer> {
  id: string;
  code: string;
  status: BxStatus;
  hostId: string;
  mode: BxMode;
  maxPlayers: number;
  round: number;
  /** The score that takes the match, chosen by the host; and the arena. */
  target: number;
  arena: ArenaId;
  /** Points, by side (in a solo room a side is one player), as the world has them. */
  wins: number[];
  world: World | null;
  /** The clock of the loop: when it last ran, and how much of a step has built up since. */
  lastAt: number;
  acc: number;
  /** Who took the match: a side, or −1 when nobody did. Null before it is over. */
  lastWinner: number | null;
  /** The match in play has been decided already (and the winner is being celebrated). */
  scored: boolean;
  /** Who took the match, once it is over. */
  winnerTeam: number | null;
  results: BxResult[] | null;
  createdAt: number;
  emoteAt: Map<string, number>;
  /** Since when nobody who is a person has been there; null when somebody is. */
  idleSince: number | null;
  /** By seat, what each did in this match: goals scored (a goal worth two counts two), own goals, the best combo. */
  tally: Array<{ goals: number; own: number; combo: number }>;
}

/** Where a finished match is kept (the board). Set by the socket layer; nothing by default, so that rooms can be tested without a database. */
let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

const matches = new Map<string, BxMatch>();
/** Which table each person is at — as a player or as a watcher. One at a time. */
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  for (;;) {
    const c = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const pickTargetValue = (v: unknown): number => (typeof v === 'number' && TARGETS.includes(v) ? v : DEFAULT_TARGET);
const pickArenaValue = (v: unknown): ArenaId => (typeof v === 'string' && (ARENAS as readonly string[]).includes(v) ? (v as ArenaId) : 'classic');
const randomSeed = (): number => Math.floor(Math.random() * 4294967296) | 0;

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/** The people at a table, not the computers. */
const humans = (m: Pick<BxMatch, 'players'>): BxPlayer[] => m.players.filter(p => !p.bot && !p.left);
const present = (m: Pick<BxMatch, 'players'>): BxPlayer[] => m.players.filter(p => !p.left);

function freeChar(m: Pick<BxMatch, 'players'>, not?: BxPlayer): CharId | null {
  return CHARS.find(c => !m.players.some(p => p !== not && !p.left && p.char === c)) ?? null;
}

/** The side with fewer in it, for the next to join a duo room. */
function autoTeam(m: Pick<BxMatch, 'players'>): number {
  const n = [0, 0];
  for (const p of present(m)) if (p.team === 0 || p.team === 1) n[p.team]!++;
  return n[0]! <= n[1]! ? 0 : 1;
}

function seatOf(userId: string, socketId: string, nickname: string, who: Who | undefined, m: Pick<BxMatch, 'players' | 'mode'>): BxPlayer {
  return {
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who),
    seat: m.players.length, char: freeChar(m) ?? 'sensei', team: m.mode === 'duo' ? autoTeam(m) : 0, bot: false, skill: 0, mind: null, left: false,
    x: 0, y: 0, dash: 0, fire: 0, seq: 0, inputAt: 0,
  };
}

const reseat = (m: Pick<BxMatch, 'players'>): void => { m.players.forEach((p, i) => { p.seat = i; }); };

// ── Rooms ───────────────────────────────────────────────────────────────────────

export function getMatch(id: string): BxMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): BxMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: BxMatch, userId: string): boolean => isWatcher(m, userId);

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): BxMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { mode?: unknown; target?: unknown; arena?: unknown } = {}, who?: Who, now: number = Date.now()): BxMatch {
  const id = randomBytes(8).toString('hex');
  const m: BxMatch = {
    id, code: code6(), status: 'lobby', hostId, mode: opts.mode === 'duo' ? 'duo' : 'solo', maxPlayers: MAX_PLAYERS, round: 0,
    target: pickTargetValue(opts.target), arena: pickArenaValue(opts.arena),
    wins: [0, 0, 0, 0], world: null, lastAt: now, acc: 0, lastWinner: null, scored: false, winnerTeam: null, results: null, createdAt: now,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('bx', hostId), nudgedAt: new Map(), emoteAt: new Map(), idleSince: null, tally: [],
  };
  m.players.push(seatOf(hostId, socketId, nickname, who, m));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

/** The room is over: nobody is in it any more, players and watchers alike. */
function closeMatch(m: BxMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

/**
 * Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket,
 * whatever it is doing. Null when it is full, has begun, or the host took them off it.
 */
export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: BxMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) {
    if (there.left) return null;
    there.socketId = socketId; there.connected = true; playerMatch.set(userId, matchId); m.idleSince = null;
    return { match: m, isNew: false };
  }
  if (m.status !== 'lobby' || m.players.length >= m.maxPlayers) return null;
  // Somebody who was watching the lobby and now takes a seat is no longer in the audience.
  dropWatcher(m, userId);
  m.players.push(seatOf(userId, socketId, nickname, who, m));
  playerMatch.set(userId, matchId);
  m.idleSince = null;
  return { match: m, isNew: true };
}

/** Watch a room — in its lobby, in the middle of a round, or over its results; never one with nobody left in it. */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: BxMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(humans(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

/** A watcher gets up. Nothing happens to the round; a room nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): BxMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (humans(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/**
 * A player walks out, or is taken out. The room goes on without them: the host passes to a person still there; in the
 * lobby and over the results they are simply gone; in a match their bumper leaves the arena (the side becomes a wall) and the points of their side
 * stay. Null when no person is left to play — the room is over, and the caller tells whoever is still watching.
 */
function removePlayer(m: BxMatch, userId: string): BxMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'round') {
    p.connected = false; p.left = true; p.dash = 0; p.fire = 0; p.x = 0; p.y = 0;
    if (m.world) forfeit(m.world, p.seat);
  } else {
    m.players = m.players.filter(x => x.userId !== userId);
    reseat(m);
    // Computer players do not stay in a room for nobody.
    if (humans(m).length === 0) m.players = [];
  }
  if (humans(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(humans(m)) ?? m.hostId;
  if (m.status === 'round') walkOver(m);
  return m;
}

/** In a match: if everybody on one side has gone, the other side has won — there is nobody left to play. */
function walkOver(m: BxMatch): void {
  if (m.status !== 'round') return;
  const sides = new Set(present(m).map(p => p.team));
  if (sides.size < 2) finishMatch(m, sides.size === 1 ? [...sides][0]! : -1);
}

export function leaveMatch(matchId: string, userId: string): BxMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** Remove someone from the table (the host, or staff). They cannot sit back down at this table. */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: BxMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another person who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): BxMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const to = m.players.find(p => p.userId === targetUserId);
  if (!to || to.bot) return null;
  return handOver(m, byUserId, targetUserId) ? m : null;
}

/** "Wake up": players only, never oneself, once every few seconds per pair. */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: BxPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  if (!m || m.players.find(p => p.userId === targetUserId)?.bot) return null;
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

/** Re-attach a player or a watcher who came back on a new socket (after a drop, or a reload). */
export function resumeForUser(userId: string, socketId: string): BxMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as BxPlayer).left) { playerMatch.delete(userId); return null; }
  p.socketId = socketId;
  p.connected = true;
  m.idleSince = null;
  return m;
}

/**
 * A connection went. A watcher is simply not watching any more. In a lobby, or over the results, a player is as good
 * as gone; in a match the seat is kept — they may be back in a moment — and the body stands still meanwhile.
 */
export function disconnectSocket(socketId: string, now: number = Date.now()): string | null {
  for (const m of matches.values()) {
    const w = m.spectators.find(s => s.socketId === socketId);
    if (w) { leaveSpectator(m.id, w.userId); return m.id; }
    const p = m.players.find(x => x.socketId === socketId && !x.bot);
    if (!p) continue;
    if (m.status === 'round') {
      p.connected = false; p.x = 0; p.y = 0;
      if (!humans(m).some(h => h.connected)) m.idleSince = m.idleSince ?? now;
      return m.id;
    }
    removePlayer(m, p.userId);
    return m.id;
  }
  return null;
}

/** Rooms in a round or over it with no person at them for long enough are closed; the ids of those that were. */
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

export interface BxListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: BxStatus; mode: BxMode; target: number; arena: ArenaId }
export interface BxWatchItem extends BxListItem { spectatorCount: number }

const listItem = (m: BxMatch): BxListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status, mode: m.mode, target: m.target, arena: m.arena,
});
/** Rooms somebody can walk into: still in their lobby, with a person in them, and a seat free. */
export function listMatches(): BxListItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
}
/** Rooms somebody can sit down to watch: any with a person still on the line, whatever it is doing. */
export function listWatchable(): BxWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
}

// ── The lobby ───────────────────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = BxMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

/** Take another of the four riders. A rider who is taken cannot be had — except from a computer player, who takes yours. */
export function pickChar(matchId: string, userId: string, char: unknown): Done {
  const m = matches.get(matchId);
  const me = m?.players.find(p => p.userId === userId && !p.left);
  if (!m || !me) return no('ოთახი ვერ ვიპოვე.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  if (typeof char !== 'string' || !(CHARS as readonly string[]).includes(char)) return no('ასეთი პერსონაჟი არ არის.');
  const c = char as CharId;
  if (me.char === c) return { ok: true, match: m };
  const holder = m.players.find(p => p !== me && !p.left && p.char === c);
  if (holder && !holder.bot) return no(`${CHAR_NAMES[c]} უკვე აიყვანეს.`);
  if (holder) holder.char = me.char;
  me.char = c;
  return { ok: true, match: m };
}

/** Change side, in a duo room, if the other side has room. */
export function pickTeam(matchId: string, userId: string, team: unknown): Done {
  const m = matches.get(matchId);
  const me = m?.players.find(p => p.userId === userId && !p.left);
  if (!m || !me) return no('ოთახი ვერ ვიპოვე.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  if (m.mode !== 'duo') return no('ეს ოთახი ყველა თავისთვისაა.');
  const t = team === 1 ? 1 : 0;
  if (me.team === t) return { ok: true, match: m };
  if (present(m).filter(p => p.team === t).length >= 2) return no('ეს გუნდი სავსეა.');
  me.team = t;
  return { ok: true, match: m };
}

/** The host changes the room's kind: everybody for themself, or two teams. */
export function setMode(matchId: string, byUserId: string, mode: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ოთახს მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const next: BxMode = mode === 'duo' ? 'duo' : 'solo';
  if (m.mode === next) return { ok: true, match: m };
  m.mode = next;
  // To teams: split the table in two, in the order they sat down.
  present(m).forEach((p, i) => { p.team = i % 2; });
  return { ok: true, match: m };
}

/** The host chooses how far the match goes: the score that wins it. */
export function setTarget(matchId: string, byUserId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ქულას მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  if (typeof target !== 'number' || !TARGETS.includes(target)) return no('ასეთი ქულა არ არის.');
  m.target = target;
  return { ok: true, match: m };
}

/** The host chooses the arena. */
export function setArena(matchId: string, byUserId: string, arena: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('არენას მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  if (typeof arena !== 'string' || !(ARENAS as readonly string[]).includes(arena)) return no('ასეთი არენა არ არის.');
  m.arena = arena as ArenaId;
  return { ok: true, match: m };
}

const BOT_SKILLS = [0.55, 0.65, 0.75, 0.85];

/** The host puts a computer player in a free seat. */
export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ბოტს მხოლოდ ჰოსტი ამატებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  if (m.players.length >= m.maxPlayers) return no('ოთახი სავსეა.');
  const char = freeChar(m);
  if (!char) return no('ოთახი სავსეა.');
  const n = m.players.filter(p => p.bot).length;
  m.players.push({
    userId: `bot:${m.id}:${randomBytes(3).toString('hex')}`, socketId: '', nickname: `${CHAR_NAMES[char]} 🤖`, connected: true, ...person(),
    seat: m.players.length, char, team: m.mode === 'duo' ? autoTeam(m) : 0, bot: true, skill: BOT_SKILLS[n % BOT_SKILLS.length]!, mind: newMind(randomSeed()),
    left: false, x: 0, y: 0, dash: 0, fire: 0, seq: 0, inputAt: 0,
  });
  return { ok: true, match: m };
}

export function removeBot(matchId: string, byUserId: string, botId: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ბოტს მხოლოდ ჰოსტი ხსნის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const bot = m.players.find(p => p.bot && p.userId === botId);
  if (!bot) return no('ასეთი ბოტი არ არის.');
  m.players = m.players.filter(p => p !== bot);
  reseat(m);
  return { ok: true, match: m };
}

/** Why the room cannot begin yet, in words for the host; null when it can. */
export function startBlock(m: BxMatch): string | null {
  const ps = present(m);
  if (ps.length < MIN_PLAYERS) return 'ორი მოთამაშე მაინც უნდა იყოს — დაამატე ბოტი ან დაელოდე ვინმეს.';
  if (humans(m).filter(p => p.connected).length < 1) return 'ოთახში ადამიანი არ არის.';
  if (m.mode === 'duo') {
    const a = ps.filter(p => p.team === 0).length, b = ps.filter(p => p.team === 1).length;
    if (a !== b || a === 0) return 'დუოში გუნდები თანაბარი უნდა იყოს (1 და 1, ან 2 და 2) — დაამატე ბოტი ან გადაიყვანე ვინმე მეორე გუნდში.';
  }
  return null;
}

// ── The match ───────────────────────────────────────────────────────────────────

/** The host starts the match: sides are fixed, trophies are zero, and the first round's count-down begins. */
export function startMatch(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('თამაშს მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  gameStarts(m);
  // Disconnected ones have been dropped from the lobby already; what is here is everybody who is playing.
  if (m.mode === 'duo') {
    // The two sides face each other: one side's bodies are next to each other in the world's order.
    m.players = [...m.players.filter(p => p.team === 0), ...m.players.filter(p => p.team === 1)];
  } else {
    m.players.forEach((p, i) => { p.team = i; });
  }
  reseat(m);
  m.round = 0;
  m.wins = [0, 0, 0, 0];
  m.tally = m.players.map(() => ({ goals: 0, own: 0, combo: 0 }));
  m.lastWinner = null;
  m.winnerTeam = null;
  m.results = null;
  m.status = 'round';
  startRound(m, now);
  return { ok: true, match: m };
}

function startRound(m: BxMatch, now: number): void {
  m.round += 1;
  m.scored = false;
  m.world = newWorld(m.players.map(p => ({ char: p.char, team: p.team })), randomSeed(), { arena: m.arena, target: m.target });
  m.wins = [0, 0, 0, 0];
  for (const p of m.players) {
    p.dash = 0; p.fire = 0; p.x = 0; p.y = 0;
    if (p.mind) p.mind = newMind(randomSeed());
    if (p.left) forfeit(m.world, p.seat);
  }
  m.lastAt = now;
  m.acc = 0;
}

/** The match has been decided (a side reached the target): true the first time. The score is kept up with the world's at every step. */
function scoreRound(m: BxMatch): boolean {
  if (m.scored || !m.world || m.world.phase !== 'over') return false;
  m.scored = true;
  m.lastWinner = m.world.winner;
  return true;
}

/** The winner has been celebrated: the match is over. */
function endRound(m: BxMatch, _now: number): void {
  finishMatch(m, m.lastWinner ?? -1);
}

function finishMatch(m: BxMatch, winnerTeam: number): void {
  m.status = 'results';
  m.winnerTeam = winnerTeam >= 0 ? winnerTeam : null;
  const order = [...m.players].sort((a, b) => (m.wins[b.team] ?? 0) - (m.wins[a.team] ?? 0) || a.seat - b.seat);
  let rank = 0, last = -1;
  m.results = order.map((p, i) => {
    const w = m.wins[p.team] ?? 0;
    if (w !== last) { rank = i + 1; last = w; }
    return { userId: p.userId, nickname: p.nickname, ...lookOf(p), seat: p.seat, char: p.char, team: p.team, bot: p.bot, wins: w, won: p.team === winnerTeam, rank, left: p.left };
  });
  if (recorder && winnerTeam >= 0 && countsForRewards(m)) {
    try {
      recorder({
        at: Date.now(), mode: m.mode, target: m.target, arena: m.arena, scores: m.wins.slice(),
        players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, char: p.char, team: p.team, won: p.team === winnerTeam, goals: m.tally[p.seat]?.goals ?? 0, own: m.tally[p.seat]?.own ?? 0, bestCombo: m.tally[p.seat]?.combo ?? 0 })),
      });
    } catch { /* the board is not worth a match */ }
  }
}

/** The host opens the room again for another match, with whoever is still there (and the computer players it had). */
export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no('ახალი მატჩი ვერ დაიწყება.');
  for (const p of m.players.filter(x => !x.bot && (!x.connected || x.left))) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.bot || (p.connected && !p.left));
  if (humans(m).length === 0) { closeMatch(m); return no('ოთახი დაიხურა.'); }
  reseat(m);
  for (const p of m.players) { p.dash = 0; p.fire = 0; p.x = 0; p.y = 0; p.left = false; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(humans(m))!;
  if (m.mode === 'duo') {
    // The sides may have lost somebody: put them back in balance as well as can be.
    const ps = present(m);
    if (ps.filter(p => p.team === 0).length > 2 || ps.filter(p => p.team === 1).length > 2) ps.forEach((p, i) => { p.team = i % 2; });
  }
  m.status = 'lobby';
  m.world = null;
  m.round = 0;
  m.wins = [0, 0, 0, 0];
  m.lastWinner = null;
  m.winnerTeam = null;
  m.results = null;
  return { ok: true, match: m };
}

// ── What a phone says it is doing ───────────────────────────────────────────────

/**
 * A phone's thumbs: the stick (−1…1 each way), how many times it pressed dodge and fire since its last message, and
 * a number that goes up with every message. Nothing else is believed. Whoever is not in the round (a watcher, a player
 * who has left, anybody else) is not heard at all.
 */
export function applyInput(matchId: string, userId: string, d: { seq?: unknown; x?: unknown; y?: unknown; dash?: unknown; fire?: unknown }, now: number = Date.now()): boolean {
  const m = matches.get(matchId);
  if (!m || m.status !== 'round') return false;
  const p = m.players.find(x => x.userId === userId);
  if (!p || p.left || p.bot) return false;
  const seq = Math.floor(num(d.seq, -1));
  if (seq < 0 || seq <= p.seq) return false;                                // an old message that arrived late
  p.seq = seq;
  p.inputAt = now;
  p.connected = true;
  let x = clamp1(num(d.x)), y = clamp1(num(d.y));
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  p.x = x; p.y = y;
  p.dash = Math.min(2, p.dash + Math.max(0, Math.min(2, Math.floor(num(d.dash)))));
  p.fire = Math.min(2, p.fire + Math.max(0, Math.min(2, Math.floor(num(d.fire)))));
  return true;
}

function inputOf(w: World, p: BxPlayer, now: number): Input {
  if (p.left || w.paddles[p.seat] === undefined) return noInput();
  if (p.bot) return botInput(w, p.seat, p.mind ?? (p.mind = newMind(randomSeed())), DT, p.skill);
  const live = p.connected && now - p.inputAt < INPUT_STALE_MS;
  return { x: live ? p.x : 0, y: live ? p.y : 0, dash: p.dash, fire: p.fire };
}

// ── The loop ────────────────────────────────────────────────────────────────────

export interface TickOut {
  /** The world as it is now. */
  snap: Snap;
  /** What happened in it since the last picture, for the sounds and the sparks. */
  events: BxEvent[];
  /** By seat: the last input message of each player that the world has taken in. */
  acks: number[];
  /** Something a screen shows beyond the picture changed (a goal was scored, the match ended): send everybody the state. */
  changed: boolean;
  /** The room is over (nobody who is a person was left in it). */
  closed?: boolean;
}

/**
 * Play what time has come for: as many steps of the world as `now` has made due (the loop calls this a few times a step,
 * so usually one or none). Null when nothing was played. A round that ends is scored, and the next one begins — or the
 * match is over — inside here.
 */
export function advance(m: BxMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'round' || !m.world) return null;
  m.acc += Math.max(0, Math.min(now - m.lastAt, DT_MS * MAX_CATCHUP));
  m.lastAt = now;
  let ran = 0, changed = false;
  const events: BxEvent[] = [];
  while (m.acc >= DT_MS && ran < MAX_CATCHUP && m.status === 'round') {
    m.acc -= DT_MS; ran++;
    const w = m.world!;
    step(w, m.players.map(p => inputOf(w, p, now)));
    const ev = drain(w);
    for (const e of ev) {
      const t = m.tally[(e.k === 'goal' || e.k === 'own') ? e.i : -1];
      if (t && e.k === 'goal') { t.goals += e.pts; t.combo = Math.max(t.combo, e.combo); }
      else if (t && e.k === 'own') t.own++;
    }
    events.push(...ev);
    for (const p of m.players) { p.dash = 0; p.fire = 0; }
    // the points are the world's; a screen is told when they change
    if (w.scores[0] !== m.wins[0] || w.scores[1] !== m.wins[1] || w.scores[2] !== m.wins[2] || w.scores[3] !== m.wins[3]) { m.wins = w.scores.slice(0, 4); changed = true; }
    if (scoreRound(m)) changed = true;
    if (roundOver(w)) {
      const before = m.round;
      endRound(m, now);
      changed = true;
      if (!matches.has(m.id)) break;
      if (m.status === 'round' && m.round !== before) m.acc = 0;
    }
  }
  if (!ran || !m.world) return null;
  return { snap: pack(m.world), events, acks: m.players.map(p => p.seq), changed, ...(matches.has(m.id) ? {} : { closed: true }) };
}

/** Every room in a round: what the loop looks after. */
export function activeMatches(): BxMatch[] { return [...matches.values()].filter(m => m.status === 'round'); }

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface BxPlayerView {
  userId: string; nickname: string; seat: number; char: CharId; team: number; bot: boolean; connected: boolean; left: boolean; wins: number;
  avatar: string; avatarUrl: string | null; frame: string | null;
}

export interface BxState {
  id: string;
  code: string;
  status: BxStatus;
  hostId: string;
  mode: BxMode;
  maxPlayers: number;
  round: number;
  target: number;
  arena: ArenaId;
  players: BxPlayerView[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: ReturnType<typeof publicWatchers>;
  /** Trophies by side. */
  wins: number[];
  lastWinner: number | null;
  winnerTeam: number | null;
  results: BxResult[] | null;
  /** In the lobby: why the host cannot start yet. */
  startBlock: string | null;
  mySeat: number;
  serverNow: number;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
}

/** One viewer's version of the table. Nothing in it is private: a watcher is told what a player is. */
export function stateFor(m: BxMatch, viewerUserId: string, now: number = Date.now()): BxState {
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, mode: m.mode, maxPlayers: m.maxPlayers, round: m.round,
    target: m.target, arena: m.arena,
    players: m.players.filter(p => !(p.left && m.status !== 'round')).map(p => ({
      userId: p.userId, nickname: p.nickname, seat: p.seat, char: p.char, team: p.team, bot: p.bot, connected: p.connected, left: p.left,
      wins: m.status === 'lobby' ? 0 : (m.wins[p.team] ?? 0), ...lookOf(p),
    })),
    spectators: publicWatchers(m), wins: m.wins.slice(), lastWinner: m.lastWinner, winnerTeam: m.winnerTeam, results: m.results,
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    mySeat: m.players.find(p => p.userId === viewerUserId && !p.left)?.seat ?? -1, serverNow: now, engine: ENGINE,
    ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

/** The picture of the world, for somebody who has just sat down or come back in the middle of a round. */
export function snapshotOf(m: BxMatch): TickOut | null {
  if (m.status === 'lobby' || !m.world) return null;
  return { snap: pack(m.world), events: [], acks: m.players.map(p => p.seq), changed: false };
}

/** A shout across the room: one of the few allowed, from a player, not too often. */
export function emote(matchId: string, userId: string, e: unknown, now: number = Date.now()): { u: string; e: string } | null {
  const m = matches.get(matchId);
  if (!m || !m.players.some(p => p.userId === userId && !p.left && !p.bot)) return null;
  if (typeof e !== 'string' || !(EMOTES as readonly string[]).includes(e)) return null;
  if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS) return null;
  m.emoteAt.set(userId, now);
  return { u: userId, e };
}

/** The voice room of a ბალისტიქსი room is named after it — the client (`bx_<id>`) and the token route both rely on this. */
export const bxVoiceRoom = (matchId: string): string => `bx_${matchId}`;
/** Who may be HEARD in a room's voice room: the players. A watcher only listens. Null for any other kind of room. */
export const bxVoiceRights = voiceRights('bx', id => matches.get(id) ?? null);

/** For tests. */
export function _reset(): void { matches.clear(); playerMatch.clear(); }

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
