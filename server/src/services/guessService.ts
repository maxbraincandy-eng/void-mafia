/**
 * გამოიცანი მოთამაშე — the rooms, the turns, the clues and the guesses.
 *
 * The rules are in guessCore.ts; the names come from the auction's list (aucStats.loadPool), handed to a room when it
 * starts. Two teams; on a team's turn its describer sees a name and gives clues (or talks), the others guess. Only the
 * describer sees the name (and watchers, who cannot play); the other team sees the clues and the guesses, and may
 * steal a name given up on.
 */

import { randomBytes } from 'crypto';
import {
  type GuessSettings, ENGINE, DEFAULT_SETTINGS, MAX_CLUES, WRONG_AFTER_LAST, cleanSettings, checkClue, isRight, pointsFor, namesFor, balanceTeams,
} from './guessCore.js';
import type { MatchRecord } from './guessStats.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 4;
export const READY_MS = 5_000;
export const STEAL_MS = 12_000;
export const MAX_TURNS = 30;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '👏', '🤯', '🤦', '🕵️', '🎯', '🤡'] as const;
export const EMOTE_GAP_MS = 1200;

export type GuessStatus = 'lobby' | 'play' | 'results';
export type GuessPhase = 'ready' | 'turn' | 'steal' | 'results';
export type TeamId = 'red' | 'blue';
const other = (t: TeamId): TeamId => (t === 'red' ? 'blue' : 'red');

export interface GuessPlayer extends Seat { left: boolean }
export interface FeedItem { by: string; text: string; right: boolean; steal?: boolean }
export interface LogItem { name: string; team: TeamId; describer: string; result: 'guessed' | 'stolen' | 'skipped' | 'foul' | 'timeout'; points: number; clues: string[]; ms: number; by?: string }

export interface GuessMatch extends Table<GuessPlayer> {
  id: string;
  code: string;
  status: GuessStatus;
  hostId: string;
  maxPlayers: number;
  settings: GuessSettings;
  /** The teams as chosen in the lobby, and as they are once it starts. */
  chosen: Record<string, TeamId | undefined>;
  team: Record<string, TeamId>;
  order: Record<TeamId, string[]>;
  turnIdx: Record<TeamId, number>;
  deck: string[];
  deckPos: number;
  turnTeam: TeamId;
  turnNo: number;
  describer: string | null;
  phase: GuessPhase;
  deadline: number;
  /** While the other team tries to steal, the turn's clock stands still here. */
  turnLeftMs: number;
  current: { name: string; clues: string[]; wrongAfterLast: number; shownAt: number; fouled: boolean } | null;
  feed: FeedItem[];
  stealers: Set<string>;
  score: Record<TeamId, number>;
  per: Record<string, { described: number; guessed: number; steals: number }>;
  log: LogItem[];
  /** The last thing that happened, for a sound and a word on every screen. */
  event: { id: number; kind: 'right' | 'skip' | 'stolen' | 'steal-miss' | 'foul' | 'timeout' | 'turn'; text: string } | null;
  final: { winner: TeamId | null } | null;
  createdAt: number;
  emoteAt: Map<string, number>;
  idleSince: number | null;
}

let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

const matches = new Map<string, GuessMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const humans = (m: Pick<GuessMatch, 'players'>): GuessPlayer[] => m.players.filter(p => !p.left);
const nameOf = (m: GuessMatch, id: string): string => m.players.find(p => p.userId === id)?.nickname ?? '?';
const present = (m: GuessMatch, id: string): boolean => m.players.some(p => p.userId === id && !p.left);

function seatOf(userId: string, socketId: string, nickname: string, who: Who | undefined): GuessPlayer {
  return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): GuessMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): GuessMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: GuessMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): GuessMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): GuessMatch {
  const id = randomBytes(8).toString('hex');
  const m: GuessMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
    chosen: {}, team: {}, order: { red: [], blue: [] }, turnIdx: { red: 0, blue: 0 }, deck: [], deckPos: 0, turnTeam: 'red', turnNo: 0, describer: null,
    phase: 'ready', deadline: 0, turnLeftMs: 0, current: null, feed: [], stealers: new Set(), score: { red: 0, blue: 0 }, per: {}, log: [], event: null, final: null,
    createdAt: now, emoteAt: new Map(), idleSince: null,
    players: [], spectators: [], kicked: new Set(), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: GuessMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: GuessMatch; isNew: boolean } | null {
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

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: GuessMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(humans(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): GuessMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (humans(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/**
 * A player walks out, or is taken out. In the lobby the seat goes. In a match their team stays as it is (no more bids;
 * what is short is handed out at the end), and it is still placed.
 */
function removePlayer(m: GuessMatch, userId: string): GuessMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (humans(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(humans(m)) ?? m.hostId;
  return m;
}

export function leaveMatch(matchId: string, userId: string): GuessMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: GuessMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

export function transferHost(matchId: string, byUserId: string, targetUserId: string): GuessMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: GuessPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): GuessMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as GuessPlayer).left) { playerMatch.delete(userId); return null; }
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

export interface GuessListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: GuessStatus }
export interface GuessWatchItem extends GuessListItem { spectatorCount: number }
const listItem = (m: GuessMatch): GuessListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = (): GuessListItem[] => [...matches.values()].filter(m => m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = (): GuessWatchItem[] => [...matches.values()].filter(m => hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = GuessMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

export function startBlock(m: GuessMatch): string | null {
  const hs = humans(m);
  if (hs.length < MIN_PLAYERS) return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს (ორი გუნდი, ორ-ორი).`;
  if (hs.filter(p => p.connected).length < MIN_PLAYERS) return 'ყველა მოთამაშე ხაზზე არ არის.';
  const red = hs.filter(p => m.chosen[p.userId] === 'red').length, blue = hs.filter(p => m.chosen[p.userId] === 'blue').length;
  const free = hs.length - red - blue;
  if (red + free < 2 || blue + free < 2 || Math.abs(red - blue) > free + 1) return 'გუნდები ძალიან არათანაბარია.';
  return null;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  m.settings = cleanSettings(input, m.settings);
  return { ok: true, match: m };
}

/** A player picks a team in the lobby (or none: the room puts them where they are needed). */
export function chooseTeam(matchId: string, userId: string, t: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'lobby' || !present(m, userId)) return no('ახლა გუნდს ვერ შეცვლი.');
  m.chosen[userId] = t === 'red' || t === 'blue' ? t : undefined;
  return { ok: true, match: m };
}

/** The host deals the teams out at random. */
export function shuffleTeams(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'lobby') return no('გუნდებს მხოლოდ ჰოსტი არევს.');
  const ids = shuffle(humans(m).map(p => p.userId));
  m.chosen = Object.fromEntries(ids.map((id, i) => [id, i % 2 ? 'blue' : 'red']));
  return { ok: true, match: m };
}

export function startMatch(matchId: string, byUserId: string, pool: Array<{ name: string; strength: number }>, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  const hs = humans(m);
  const names = namesFor(pool, m.settings.source, hs.map(p => p.nickname));
  if (names.length < 10) return no(pool.length === 0 ? 'მოთამაშეების სია ცარიელია — ოუნერმა უნდა ატვირთოს.' : 'სიაში ძალიან ცოტა სახელია ამ არჩევანით.');
  for (const p of m.players) p.left = false;
  m.team = balanceTeams(hs.map(p => p.userId), m.chosen, shuffle);
  m.order = { red: shuffle(hs.filter(p => m.team[p.userId] === 'red').map(p => p.userId)), blue: shuffle(hs.filter(p => m.team[p.userId] === 'blue').map(p => p.userId)) };
  m.turnIdx = { red: 0, blue: 0 };
  m.deck = shuffle(names); m.deckPos = 0;
  m.turnTeam = rng() < 0.5 ? 'red' : 'blue'; m.turnNo = 0; m.describer = null;
  m.score = { red: 0, blue: 0 };
  m.per = Object.fromEntries(hs.map(p => [p.userId, { described: 0, guessed: 0, steals: 0 }]));
  m.log = []; m.feed = []; m.current = null; m.event = null; m.final = null; m.stealers = new Set();
  m.status = 'play';
  beginReady(m, now, true);
  return { ok: true, match: m };
}

// ── The clock ───────────────────────────────────────────────────────────────────

export interface TickOut { changed: boolean }
let eventSeq = 0;
const say = (m: GuessMatch, kind: NonNullable<GuessMatch['event']>['kind'], text: string): void => { m.event = { id: ++eventSeq, kind, text }; };

/** The pause before a turn: whose turn, who describes. */
function beginReady(m: GuessMatch, now: number, first = false): void {
  if (!first) m.turnTeam = other(m.turnTeam);
  m.turnNo += 1;
  const team = m.order[m.turnTeam].filter(id => present(m, id));
  const list = team.length ? team : m.order[m.turnTeam];
  m.describer = list[m.turnIdx[m.turnTeam] % list.length] ?? null;
  m.turnIdx[m.turnTeam] += 1;
  m.current = null; m.feed = []; m.stealers = new Set();
  m.phase = 'ready'; m.deadline = now + READY_MS;
}

function drawName(m: GuessMatch, now: number): void {
  if (m.deckPos >= m.deck.length) { m.deck = shuffle(m.deck); m.deckPos = 0; }
  const name = m.deck[m.deckPos++]!;
  m.current = { name, clues: [], wrongAfterLast: 0, shownAt: now, fouled: false };
  m.feed = [];
}

function logName(m: GuessMatch, result: LogItem['result'], points: number, now: number, by?: string): void {
  const c = m.current!;
  m.log.push({ name: c.name, team: m.turnTeam, describer: m.describer ?? '', result, points, clues: [...c.clues], ms: now - c.shownAt, by });
}

/** Points to a team; true when that ends the game. */
function score(m: GuessMatch, t: TeamId, pts: number, now: number): boolean {
  m.score[t] = Math.max(-99, m.score[t] + pts);
  if (m.score[t] >= m.settings.target) { finish(m, now, t); return true; }
  return false;
}

export function advance(m: GuessMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play') return null;
  switch (m.phase) {
    case 'ready':
      if (now < m.deadline) return null;
      m.phase = 'turn'; m.deadline = now + m.settings.turn * 1000;
      drawName(m, now);
      say(m, 'turn', `${m.turnTeam === 'red' ? '🔴' : '🔵'} ${nameOf(m, m.describer ?? '')} ხსნის!`);
      return { changed: true };
    case 'turn':
      if (now < m.deadline) return null;
      if (m.current) logName(m, 'timeout', 0, now);
      say(m, 'timeout', '⏰ დრო ამოიწურა!');
      return endTurn(m, now);
    case 'steal':
      if (now < m.deadline) return null;
      return endSteal(m, now, null);
    default:
      return null;
  }
}

function endTurn(m: GuessMatch, now: number): TickOut {
  if (m.turnNo >= MAX_TURNS) { finish(m, now, m.score.red === m.score.blue ? null : m.score.red > m.score.blue ? 'red' : 'blue'); return { changed: true }; }
  beginReady(m, now);
  return { changed: true };
}

/** A name given up on: to the other team for a moment, if the host allowed it; else the next name. */
function giveUp(m: GuessMatch, now: number, result: 'skipped' | 'foul'): TickOut {
  const canSteal = m.settings.steal && result === 'skipped' && (m.settings.mode === 'voice' || (m.current?.clues.length ?? 0) > 0)
    && m.order[other(m.turnTeam)].some(id => present(m, id));
  if (canSteal) {
    m.turnLeftMs = Math.max(0, m.deadline - now);
    m.phase = 'steal'; m.deadline = now + STEAL_MS; m.stealers = new Set();
    return { changed: true };
  }
  logName(m, result, 0, now);
  drawName(m, now);
  return { changed: true };
}

/** The steal is over (a right guess, everybody tried, or time): back to the turn, with the next name. */
function endSteal(m: GuessMatch, now: number, thief: string | null): TickOut {
  const c = m.current!;
  if (thief) {
    logName(m, 'stolen', 1, now, thief);
    m.per[thief] && (m.per[thief]!.steals += 1);
    say(m, 'stolen', `🕵️ ${nameOf(m, thief)}-მა მოიპარა: ${c.name}!`);
    if (score(m, other(m.turnTeam), 1, now)) return { changed: true };
  } else {
    logName(m, 'skipped', m.settings.skipPenalty ? -1 : 0, now);
    say(m, 'steal-miss', `🤷 ვერავინ მიხვდა — ეს იყო ${c.name}`);
  }
  m.phase = 'turn'; m.deadline = now + Math.max(3000, m.turnLeftMs);
  drawName(m, now);
  return { changed: true };
}

function finish(m: GuessMatch, now: number, winner: TeamId | null): void {
  m.status = 'results'; m.phase = 'results';
  m.final = { winner };
  if (recorder) { try { recorder(recordOf(m, now)); } catch { /* the board is not worth a match */ } }
}

function recordOf(m: GuessMatch, now: number): MatchRecord {
  const w = m.final!.winner;
  return {
    at: now,
    players: Object.keys(m.team).map(id => ({
      userId: id, nickname: nameOf(m, id), won: !!w && m.team[id] === w,
      described: m.per[id]?.described ?? 0, guessed: m.per[id]?.guessed ?? 0, steals: m.per[id]?.steals ?? 0,
    })),
    score: { ...m.score }, winner: w,
    names: m.log.map(l => ({ name: l.name, guessed: l.result === 'guessed' || l.result === 'stolen', ms: l.ms })),
  };
}

// ── The turn ────────────────────────────────────────────────────────────────────

/** Right — unless it is exactly another name on the list that only looks the same ("ნინა 🫸👑🫷" is not "ნინა❤️‍🔥"). */
const rightFor = (m: GuessMatch, g: string, name: string): boolean =>
  isRight(g, name) && !m.deck.some(n => n !== name && n.normalize('NFC') === g.normalize('NFC'));

const inTurn = (m: GuessMatch | undefined): m is GuessMatch => !!m && m.status === 'play' && m.phase === 'turn' && !!m.current;

/** The describer's clue (not when talking). */
export function giveClue(matchId: string, userId: string, text: unknown): Done {
  const m = matches.get(matchId);
  if (!inTurn(m) || m.describer !== userId) return no('ახლა მინიშნებას ვერ მისცემ.');
  if (m.current!.clues.length >= MAX_CLUES) return no(`მაქსიმუმ ${MAX_CLUES} მინიშნება.`);
  const r = checkClue(text, m.current!.name, m.settings.mode);
  if (!r.ok) return no(r.error);
  m.current!.clues.push(r.clue);
  return { ok: true, match: m };
}

/** A guess: from the team whose turn it is (not the describer), or, while stealing, from the other team, once each. */
export function guess(matchId: string, userId: string, text: unknown, now: number = Date.now()): Done & { right?: boolean } {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.current || !present(m, userId)) return no('ახლა ვერ გამოიცნობ.');
  const g = String(text ?? '').trim().slice(0, 60);
  if (!g) return no('ცარიელია.');
  const c = m.current;
  if (m.phase === 'steal') {
    if (m.team[userId] !== other(m.turnTeam)) return no('ახლა მოწინააღმდეგე გუნდი იპარავს.');
    if (m.stealers.has(userId)) return no('ერთი ცდა გქონდა.');
    m.stealers.add(userId);
    const right = rightFor(m, g, c.name);
    m.feed.push({ by: userId, text: g, right, steal: true });
    if (right) { endSteal(m, now, userId); return { ok: true, match: m, right }; }
    const thieves = m.order[other(m.turnTeam)].filter(id => present(m, id));
    if (thieves.every(id => m.stealers.has(id))) endSteal(m, now, null);
    return { ok: true, match: m, right };
  }
  if (m.phase !== 'turn') return no('ახლა ვერ გამოიცნობ.');
  if (m.team[userId] !== m.turnTeam || userId === m.describer) return no('ახლა სხვა გუნდი ხსნის.');
  if (m.settings.mode !== 'voice' && c.clues.length === 0) return no('ჯერ მინიშნებას დაელოდე.');
  const right = rightFor(m, g, c.name);
  m.feed.push({ by: userId, text: g, right });
  if (m.feed.length > 14) m.feed = m.feed.slice(-14);
  if (right) {
    const pts = pointsFor(m.settings.mode, c.clues.length);
    logName(m, 'guessed', pts, now, userId);
    if (m.describer && m.per[m.describer]) m.per[m.describer]!.described += 1;
    if (m.per[userId]) m.per[userId]!.guessed += 1;
    say(m, 'right', `🎯 ${nameOf(m, userId)}: ${c.name} (+${pts})`);
    if (score(m, m.turnTeam, pts, now)) return { ok: true, match: m, right };
    drawName(m, now);
    return { ok: true, match: m, right };
  }
  if (m.settings.mode !== 'voice' && c.clues.length >= MAX_CLUES) {
    c.wrongAfterLast += 1;
    if (c.wrongAfterLast >= WRONG_AFTER_LAST) { say(m, 'skip', '😵 ვერ მიხვდნენ…'); giveUp(m, now, 'skipped'); }
  }
  return { ok: true, match: m, right };
}

/** The describer gives up on the name (a point lost, if the host said so). */
export function skip(matchId: string, userId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!inTurn(m) || m.describer !== userId) return no('ახლა ვერ გამოტოვებ.');
  if (m.settings.skipPenalty) m.score[m.turnTeam] -= 1;
  say(m, 'skip', `⏭ ${nameOf(m, userId)}-მა გამოტოვა`);
  giveUp(m, now, 'skipped');
  return { ok: true, match: m };
}

/** 🚨 Talking: the other team heard the name said. The name is lost, with a point. */
export function foul(matchId: string, userId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!inTurn(m) || m.settings.mode !== 'voice') return no('ახლა ვერ დაიძახებ.');
  if (m.team[userId] !== other(m.turnTeam)) return no('ფოლს მოწინააღმდეგე იძახებს.');
  if (m.current!.fouled) return no('უკვე დაიძახეს.');
  m.current!.fouled = true;
  m.score[m.turnTeam] -= 1;
  say(m, 'foul', `🚨 ${nameOf(m, userId)}: სახელი თქვა! (−1) — ეს იყო ${m.current!.name}`);
  giveUp(m, now, 'foul');
  return { ok: true, match: m };
}

export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no('ახალი თამაში ვერ დაიწყება.');
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (humans(m).length === 0) { closeMatch(m); return no('ოთახი დაიხურა.'); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(humans(m))!;
  m.chosen = Object.fromEntries(Object.entries(m.team).filter(([id]) => present(m, id)));
  m.status = 'lobby'; m.phase = 'ready'; m.current = null; m.feed = []; m.log = []; m.event = null; m.final = null; m.score = { red: 0, blue: 0 }; m.team = {};
  return { ok: true, match: m };
}

export const activeMatches = (): GuessMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── What is sent to the screens (the name only to the describer and to watchers) ─

export interface GuessState {
  id: string; code: string; status: GuessStatus; hostId: string; maxPlayers: number;
  settings: GuessSettings;
  phase: GuessPhase; left: number; turnTotal: number;
  turnTeam: TeamId; turnNo: number; describer: string | null; describerName: string | null;
  score: Record<TeamId, number>;
  teams: Record<TeamId, Array<{ id: string; name: string; connected: boolean; left: boolean }>>;
  /** The lobby's picks. */
  chosen: Record<string, TeamId | null>;
  /** Only for the describer and for watchers. */
  name: string | null;
  clues: string[]; maxClues: number;
  feed: Array<{ byName: string; text: string; right: boolean; steal: boolean }>;
  event: GuessMatch['event'];
  /** Every name of the match for the search box (the names on the list are no secret; which one is, is). */
  names: string[];
  me: { team: TeamId | null; describing: boolean; canGuess: boolean; canClue: boolean; canFoul: boolean; stole: boolean };
  done: Array<{ name: string; team: TeamId; result: LogItem['result']; points: number }>;
  final: null | {
    winner: TeamId | null;
    awards: { describer: { name: string; n: number } | null; guesser: { name: string; n: number } | null; thief: { name: string; n: number } | null };
    log: Array<{ name: string; team: TeamId; result: LogItem['result']; points: number; clues: string[]; describerName: string; byName: string | null; secs: number }>;
  };
  players: Array<{ userId: string; nickname: string; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null }>;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: GuessMatch, viewerUserId: string, now: number = Date.now()): GuessState {
  const flags = viewerFlags(m, viewerUserId);
  const myTeam = m.status === 'lobby' ? (m.chosen[viewerUserId] ?? null) : (m.team[viewerUserId] ?? null);
  const describing = m.status === 'play' && m.describer === viewerUserId;
  const watcher = flags.amSpectator;
  const showName = !!m.current && (describing || watcher || m.status !== 'play');
  const teamList = (t: TeamId) => (m.status === 'lobby'
    ? humans(m).filter(p => m.chosen[p.userId] === t).map(p => p.userId)
    : m.order[t]).map(id => ({ id, name: nameOf(m, id), connected: !!m.players.find(p => p.userId === id)?.connected, left: !present(m, id) }));
  const best = (k: 'described' | 'guessed' | 'steals') => {
    const e = Object.entries(m.per).sort((a, b) => b[1][k] - a[1][k])[0];
    return e && e[1][k] > 0 ? { name: nameOf(m, e[0]), n: e[1][k] } : null;
  };
  const inPlay = m.status === 'play';
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
    phase: m.phase, left: inPlay ? Math.max(0, m.deadline - now) : 0,
    turnTotal: m.phase === 'steal' ? STEAL_MS : m.phase === 'ready' ? READY_MS : m.settings.turn * 1000,
    turnTeam: m.turnTeam, turnNo: m.turnNo, describer: m.describer, describerName: m.describer ? nameOf(m, m.describer) : null,
    score: { ...m.score },
    teams: { red: teamList('red'), blue: teamList('blue') },
    chosen: Object.fromEntries(humans(m).map(p => [p.userId, m.chosen[p.userId] ?? null])),
    name: showName ? m.current!.name : null,
    clues: m.current ? [...m.current.clues] : [], maxClues: MAX_CLUES,
    feed: m.feed.map(f => ({ byName: nameOf(m, f.by), text: f.text, right: f.right, steal: !!f.steal })),
    event: m.event,
    names: m.status === 'lobby' ? [] : [...m.deck].sort((a, b) => a.localeCompare(b)),
    me: {
      team: myTeam, describing,
      canGuess: inPlay && !!m.current && present(m, viewerUserId) && (
        (m.phase === 'turn' && myTeam === m.turnTeam && !describing && (m.settings.mode === 'voice' || m.current.clues.length > 0))
        || (m.phase === 'steal' && myTeam === other(m.turnTeam) && !m.stealers.has(viewerUserId))),
      canClue: inPlay && m.phase === 'turn' && describing && m.settings.mode !== 'voice' && !!m.current && m.current.clues.length < MAX_CLUES,
      canFoul: inPlay && m.phase === 'turn' && m.settings.mode === 'voice' && myTeam === other(m.turnTeam) && !!m.current && !m.current.fouled,
      stole: m.stealers.has(viewerUserId),
    },
    done: m.log.filter(l => l.team === m.turnTeam || true).slice(-6).map(l => ({ name: l.name, team: l.team, result: l.result, points: l.points })),
    final: m.status === 'results' && m.final ? {
      winner: m.final.winner,
      awards: { describer: best('described'), guesser: best('guessed'), thief: best('steals') },
      log: m.log.map(l => ({ name: l.name, team: l.team, result: l.result, points: l.points, clues: l.clues, describerName: nameOf(m, l.describer), byName: l.by ? nameOf(m, l.by) : null, secs: Math.round(l.ms / 100) / 10 })),
    } : null,
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({ userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ...lookOf(p) })),
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    serverNow: now, engine: ENGINE, ...flags, myUserId: viewerUserId,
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

export const guessVoiceRoom = (matchId: string): string => `guess_${matchId}`;
export const guessVoiceRights = voiceRights('guess', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }
