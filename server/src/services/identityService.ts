/**
 * «IDENTITY — ვინ ვარ მე?»: everybody is given a name from the owner's player list (the auction's, aucStats.loadPool) as a
 * secret identity, and finds out whose it is by asking.
 *
 * THE ONE RULE: a seated player is never sent their own identity (nor, in team battle, a teammate's) until it is found or
 * the game is over. `stateFor` is the only thing that leaves this file for a screen, and `sees` decides every name in it.
 * The list's strength values are dropped at the door: only names are kept.
 */
import { randomBytes } from 'crypto';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher,
} from './tableKit.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { hasWatchPass, isInvisible, isWatchHidden } from '../lib/stealth.js';
import { nameKey } from './playerSearch.js';

export const ENGINE = 1;
export const MAX_PLAYERS = 12;
export const INTRO_MS = 6_000;
export const ANSWER_MS = 30_000;
export const DECIDE_MS = 20_000;
/** A turn of somebody who is offline is not waited for longer than this. */
export const AWAY_MS = 10_000;
/** Too few players left (they walked out): this long to come back before the game is closed with what there is. */
export const SHORT_MS = 30_000;
export const IDLE_CLOSE_MS = 90_000;
export const RESULTS_RETURN_MS = 90_000;
export const QUESTION_MAX = 140;
export const HISTORY_MAX = 200;
const GC_MS = 3 * 60 * 60 * 1000;

export type Mode = 'duel' | 'party' | 'team';
export interface Settings { mode: Mode; minutes: 5 | 10 | 15 | 20; turnSecs: 30 | 45 | 60 | 90 }
export const DEFAULT_SETTINGS: Settings = { mode: 'party', minutes: 10, turnSecs: 45 };
export type AnswerKind = 'yes' | 'no' | 'partly' | 'unknown';
export const ANSWERS: readonly AnswerKind[] = ['yes', 'no', 'partly', 'unknown'];
export type IdStatus = 'lobby' | 'play' | 'results';
export type IdPhase = 'lobby' | 'intro' | 'ask' | 'answer' | 'decide' | 'results';

export interface IdPlayer extends Seat { left: boolean; ready: boolean; team: 0 | 1 }
/** One seat's game: the secret, and what was done about it. */
export interface Quest { identity: string; attempts: number; hint: string | null; solvedMs: number | null; points: number }
export type Entry =
  | { n: number; kind: 'question'; by: string; q: string; answers: Array<{ userId: string; a: AnswerKind }> }
  | { n: number; kind: 'guess'; by: string; name: string; correct: boolean };

export interface IdentityMatch extends Table<IdPlayer> {
  id: string; code: string; status: IdStatus; phase: IdPhase; hostId: string; maxPlayers: number;
  settings: Settings;
  /** Everybody who sat when it started, in turn order. They keep their seat (and their blindness) if they walk out. */
  seats: string[];
  quests: Map<string, Quest>;
  /** The list's names as they were at the start (what «გამოცნობა» searches). */
  pool: string[];
  used: Set<string>;
  turn: number; turnAt: number; asker: string | null;
  current: { q: string; answers: Map<string, AnswerKind> } | null;
  history: Entry[];
  startedAt: number; endsAt: number; deadline: number;
  shortSince: number | null; idleSince: number | null; awayCut: boolean;
  final: null | { places: Array<{ id: string; place: number }>; winners: string[]; winnerTeam: 0 | 1 | null; teamPoints: [number, number] | null; fastest: { id: string; ms: number } | null };
  createdAt: number;
}

export interface MatchRecord {
  at: number; team: boolean; bots?: boolean;
  players: Array<{ userId: string; place: number; won: boolean; score: number }>;
}
let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

const matches = new Map<string, IdentityMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const present = (m: IdentityMatch): IdPlayer[] => m.players.filter(p => !p.left);
const smallerTeam = (m: IdentityMatch): 0 | 1 => (present(m).filter(p => p.team === 0).length <= present(m).filter(p => p.team === 1).length ? 0 : 1);
const seatOf = (userId: string, socketId: string, nickname: string, who: Who | undefined, team: 0 | 1): IdPlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false, ready: false, team });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): IdentityMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): IdentityMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: IdentityMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): IdentityMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): IdentityMatch {
  const id = randomBytes(8).toString('hex');
  const m: IdentityMatch = {
    id, code: code6(), status: 'lobby', phase: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
    seats: [], quests: new Map(), pool: [], used: new Set(), turn: 0, turnAt: 0, asker: null, current: null, history: [],
    startedAt: 0, endsAt: 0, deadline: 0, shortSince: null, idleSince: null, awayCut: false, final: null, createdAt: now,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('identity', hostId), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who, 0));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: IdentityMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

/** A seat that is already mine: back in it (also after walking out of a running game, with the same secret). */
function sitBack(m: IdentityMatch, p: IdPlayer, socketId: string): void {
  p.socketId = socketId; p.connected = true; p.left = false; playerMatch.set(p.userId, m.id); m.idleSince = null;
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: IdentityMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) { const back = there.left; sitBack(m, there, socketId); return { match: m, isNew: back }; }
  if (m.status !== 'lobby') {
    const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
    if (!w) return null;
    playerMatch.set(userId, matchId); m.idleSince = null;
    return { match: m, isNew: w.isNew };
  }
  if (m.players.length >= m.maxPlayers) return null;
  dropWatcher(m, userId);
  m.players.push(seatOf(userId, socketId, nickname, who, smallerTeam(m)));
  playerMatch.set(userId, matchId);
  m.idleSince = null;
  return { match: m, isNew: true };
}

/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export const unseenAllowed = (m: IdentityMatch, userId: string): boolean =>
  !m.isPrivate || !isWatchHidden(userId) || isInvisible(userId) || hasWatchPass(userId, `identity:${m.id}`);

/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export function dropForbiddenWatchers(m: IdentityMatch): Seat[] {
  const out = m.spectators.filter(s => !unseenAllowed(m, s.userId));
  for (const s of out) { dropWatcher(m, s.userId); if (playerMatch.get(s.userId) === m.id) playerMatch.delete(s.userId); }
  return out;
}

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: IdentityMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(present(m)) || m.kicked.has(userId)) return null;
  // Somebody with a seat never watches: that would show them their own name.
  const seat = m.players.find(p => p.userId === userId);
  if (seat) { sitBack(m, seat, socketId); return { match: m, isNew: false }; }
  if (m.status === 'play' && m.seats.includes(userId)) return null;
  if (!unseenAllowed(m, userId)) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): IdentityMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (present(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

function removePlayer(m: IdentityMatch, userId: string, now: number = Date.now()): IdentityMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  // during a game and on its result screen the seat stays (the secret, and then the reveal, belong to it)
  if (m.status !== 'lobby') { p.left = true; p.connected = false; }
  else m.players = m.players.filter(x => x.userId !== userId);
  if (present(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(present(m)) ?? m.hostId;
  if (m.status === 'play' && m.asker === userId && m.phase !== 'intro') nextTurn(m, now);
  return m;
}

export function leaveMatch(matchId: string, userId: string): IdentityMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: IdentityMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): IdentityMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: IdPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): IdentityMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as IdPlayer).left) { playerMatch.delete(userId); return null; }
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
      if (!present(m).some(h => h.connected)) m.idleSince = m.idleSince ?? now;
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
    if (present(m).some(h => h.connected)) { m.idleSince = null; continue; }
    m.idleSince = m.idleSince ?? now;
    if (now - m.idleSince >= IDLE_CLOSE_MS) { closeMatch(m); gone.push(m.id); }
  }
  return gone;
}

// ── Lists ───────────────────────────────────────────────────────────────────────

export interface IdListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: IdStatus; mode: Mode }
export interface IdWatchItem extends IdListItem { spectatorCount: number }
const listItem = (m: IdentityMatch): IdListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?', playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status, mode: m.settings.mode,
});
export const listMatches = (): IdListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = (): IdWatchItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const allMatches = () => [...matches.values()];
export const activeMatches = (): IdentityMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── Lobby and start ─────────────────────────────────────────────────────────────

export type Done = { ok: true; match: IdentityMatch } | { ok: false; error: string };
const no = (error: string): Done => ({ ok: false, error });

export function startBlock(m: IdentityMatch): string | null {
  const ps = present(m);
  const n = ps.length;
  if (m.settings.mode === 'duel' && n !== 2) return 'დუელისთვის ზუსტად 2 მოთამაშეა საჭირო.';
  if (m.settings.mode === 'party' && n < 3) return 'წვეულებისთვის მინიმუმ 3 მოთამაშეა საჭირო.';
  if (m.settings.mode === 'team') {
    const a = ps.filter(p => p.team === 0).length;
    if (n < 4) return 'გუნდური ბრძოლისთვის მინიმუმ 4 მოთამაშეა საჭირო.';
    if (a !== n - a) return 'გუნდები თანაბარი უნდა იყოს.';
  }
  if (ps.some(p => !p.connected)) return 'ყველა მოთამაშე ხაზზე არ არის.';
  if (ps.some(p => p.userId !== m.hostId && !p.ready)) return 'ველოდებით, სანამ ყველა დააჭერს «მზად ვარ»-ს.';
  return null;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const i = (input ?? {}) as Partial<Record<keyof Settings, unknown>>;
  const next = { ...m.settings };
  if (i.mode === 'duel' || i.mode === 'party' || i.mode === 'team') next.mode = i.mode;
  if ([5, 10, 15, 20].includes(i.minutes as number)) next.minutes = i.minutes as Settings['minutes'];
  if ([30, 45, 60, 90].includes(i.turnSecs as number)) next.turnSecs = i.turnSecs as Settings['turnSecs'];
  if (next.mode === 'duel' && m.players.length > 2) return no('დუელი ორისთვისაა — ოთახში უკვე მეტია.');
  m.settings = next;
  m.maxPlayers = next.mode === 'duel' ? 2 : MAX_PLAYERS;
  return { ok: true, match: m };
}

export function setReady(matchId: string, userId: string, on: unknown): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId);
  if (!m || !p || m.status !== 'lobby') return no('ახლა ვერ შეცვლი.');
  p.ready = on === true;
  return { ok: true, match: m };
}
export function switchTeam(matchId: string, userId: string): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId);
  if (!m || !p || m.status !== 'lobby') return no('ახლა ვერ შეცვლი.');
  p.team = p.team === 0 ? 1 : 0; p.ready = false;
  return { ok: true, match: m };
}

/**
 * One name per seat from the list. Never twice; not a participant's own nickname while the list has others (and never
 * one's own); names of the last games at this table only when the list is otherwise too short.
 */
export function drawIdentities(names: string[], seats: Array<{ userId: string; nickname: string }>, others: string[], used: Set<string>): Map<string, string> | null {
  const byKey = new Map<string, string>();
  for (const n of names) { const k = nameKey(n); if (k && !byKey.has(k)) byKey.set(k, n); }
  const nicks = new Set([...seats.map(s => s.nickname), ...others].map(nameKey));
  const all = shuffle([...byKey]);
  const rank = (k: string) => (nicks.has(k) ? 2 : 0) + (used.has(k) ? 1 : 0);
  all.sort((a, b) => rank(a[0]) - rank(b[0]));
  if (all.length < seats.length) return null;
  const out = new Map<string, string>();
  const free = all.slice();
  for (const s of shuffle(seats.slice())) {
    const own = nameKey(s.nickname);
    const i = free.findIndex(([k]) => k !== own);
    if (i < 0) return null;
    out.set(s.userId, free.splice(i, 1)[0]![1]);
  }
  return out;
}

/** Turn order: as seated; in team battle the teams alternate. */
function order(m: IdentityMatch): string[] {
  const ps = present(m);
  if (m.settings.mode !== 'team') return shuffle(ps.map(p => p.userId));
  const a = shuffle(ps.filter(p => p.team === 0).map(p => p.userId)), b = shuffle(ps.filter(p => p.team === 1).map(p => p.userId));
  return a.flatMap((id, i) => [id, b[i]!]);
}

export function startMatch(matchId: string, byUserId: string, pool: Array<{ name: string }>, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  const names = pool.map(e => e.name);   // the list's other values stop here
  const drawn = drawIdentities(names, present(m), m.spectators.map(s => s.nickname), m.used);
  if (!drawn) return no(names.length === 0 ? 'მოთამაშეების სია ცარიელია — ოუნერმა უნდა ატვირთოს.' : `სიაში ძალიან ცოტა სახელია ამდენი მოთამაშისთვის (${names.length}).`);
  gameStarts(m);
  m.pool = [...new Set(names)];
  m.seats = order(m);
  m.quests = new Map(m.seats.map(id => [id, { identity: drawn.get(id)!, attempts: 0, hint: null, solvedMs: null, points: 0 }]));
  for (const n of drawn.values()) m.used.add(nameKey(n));
  m.history = []; m.final = null; m.current = null; m.turn = 0; m.turnAt = -1; m.asker = null; m.shortSince = null;
  m.status = 'play'; m.phase = 'intro';
  m.deadline = now + INTRO_MS; m.startedAt = m.deadline; m.endsAt = m.startedAt + m.settings.minutes * 60_000;
  return { ok: true, match: m };
}

// ── Turns ───────────────────────────────────────────────────────────────────────

const seatIn = (m: IdentityMatch, id: string): IdPlayer | undefined => m.players.find(p => p.userId === id);
/** Still playing this round: seated, not gone, not solved. */
const open = (m: IdentityMatch, id: string): boolean => { const p = seatIn(m, id); return !!p && !p.left && m.quests.get(id)?.solvedMs === null; };
/** Who answers about `asker`: whoever is shown that identity and has a seat. */
export const answerers = (m: IdentityMatch, asker: string): string[] =>
  present(m).filter(p => p.userId !== asker && m.seats.includes(p.userId) && (m.settings.mode !== 'team' || p.team !== seatIn(m, asker)?.team)).map(p => p.userId);

function nextTurn(m: IdentityMatch, now: number): void {
  m.current = null; m.awayCut = false;
  const n = m.seats.length;
  // one who is here goes before one who is offline
  let at = -1;
  for (const online of [true, false]) {
    for (let i = 1; i <= n && at < 0; i++) {
      const k = (m.turnAt + i) % n;
      if (open(m, m.seats[k]!) && (!online || seatIn(m, m.seats[k]!)!.connected)) at = k;
    }
  }
  if (at < 0) { finish(m, now); return; }
  m.turnAt = at; m.asker = m.seats[at]!; m.turn += 1;
  m.phase = 'ask'; m.deadline = now + m.settings.turnSecs * 1000;
}

/** Too few left to play: nobody to answer, or nobody to ask. */
function short(m: IdentityMatch): boolean {
  const ps = present(m).filter(p => m.seats.includes(p.userId));
  if (m.settings.mode === 'team') return !ps.some(p => p.team === 0) || !ps.some(p => p.team === 1);
  return ps.length < 2;
}

export function advance(m: IdentityMatch, now: number = Date.now()): { changed: boolean } | null {
  if (m.status !== 'play') return null;
  const changed = { changed: true };
  if (now >= m.endsAt) { finish(m, now); return changed; }
  if (short(m)) {
    m.shortSince = m.shortSince ?? now;
    if (now - m.shortSince >= SHORT_MS) { finish(m, now); return changed; }
  } else m.shortSince = null;
  if (m.phase === 'intro') { if (now < m.deadline) return null; nextTurn(m, now); return changed; }
  if (!m.asker || !open(m, m.asker)) { nextTurn(m, now); return changed; }
  if (!seatIn(m, m.asker)!.connected && m.phase !== 'answer' && !m.awayCut) {
    m.awayCut = true;
    if (m.deadline > now + AWAY_MS) { m.deadline = now + AWAY_MS; return changed; }
  }
  if (m.phase === 'answer') {
    const waiting = answerers(m, m.asker).filter(id => seatIn(m, id)!.connected && !m.current!.answers.has(id));
    if (now < m.deadline && waiting.length > 0) return null;
    m.phase = 'decide'; m.deadline = now + DECIDE_MS;
    return changed;
  }
  if (now < m.deadline) return null;
  nextTurn(m, now);
  return changed;
}

// ── What a player does ──────────────────────────────────────────────────────────

/** A name the writer can see and the others must work out may not be written where they read it. */
export function spoils(m: IdentityMatch, writerId: string, text: string): boolean {
  if (m.status !== 'play') return false;
  const t = nameKey(text);
  return [...m.quests].some(([id, q]) => q.solvedMs === null && sees(m, writerId, id) && nameKey(q.identity).length >= 2 && t.includes(nameKey(q.identity)));
}
export const E_SPOIL = 'სახელს ნუ დაწერ — ეს საიდუმლოა 🤫';

const myTurn = (m: IdentityMatch | undefined, userId: string, turn: unknown): m is IdentityMatch =>
  !!m && m.status === 'play' && m.asker === userId && m.turn === turn && open(m, userId);

export function ask(matchId: string, userId: string, turn: unknown, text: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!myTurn(m, userId, turn) || m.phase !== 'ask') return no('ახლა კითხვას ვერ დასვამ.');
  const q = typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX) : '';
  if (q.length < 3) return no('კითხვა ძალიან მოკლეა.');
  if (spoils(m, userId, q)) return no(E_SPOIL);
  m.current = { q, answers: new Map() };
  m.history.push({ n: m.turn, kind: 'question', by: userId, q, answers: [] });
  if (m.history.length > HISTORY_MAX) m.history.shift();
  m.phase = 'answer'; m.deadline = now + ANSWER_MS;
  return { ok: true, match: m };
}

export function answer(matchId: string, userId: string, turn: unknown, a: unknown): Done {
  const m = matches.get(matchId);
  // answers may still arrive (or change) while the asker is deciding
  if (!m || m.status !== 'play' || m.turn !== turn || !m.current || !m.asker || (m.phase !== 'answer' && m.phase !== 'decide')) return no('ახლა პასუხი არ მიიღება.');
  if (!answerers(m, m.asker).includes(userId)) return no('ამ კითხვას შენ ვერ უპასუხებ.');
  if (!(ANSWERS as readonly unknown[]).includes(a)) return no('უცნობი პასუხი.');
  m.current.answers.set(userId, a as AnswerKind);
  const e = m.history[m.history.length - 1];
  if (e?.kind === 'question' && e.n === m.turn) e.answers = [...m.current.answers].map(([u, v]) => ({ userId: u, a: v }));
  return { ok: true, match: m };
}

export function pass(matchId: string, userId: string, turn: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!myTurn(m, userId, turn) || (m.phase !== 'ask' && m.phase !== 'decide')) return no('ახლა ვერ გადასცემ.');
  nextTurn(m, now);
  return { ok: true, match: m };
}

export const BASE_POINTS = [100, 80, 60, 40] as const;
export const scoreFor = (attempts: number, hinted: boolean, inTime: boolean): number =>
  BASE_POINTS[Math.min(Math.max(1, attempts), 4) - 1]! + (hinted ? 0 : 20) + (inTime ? 10 : 0);

export function guess(matchId: string, userId: string, turn: unknown, name: unknown, now: number = Date.now()): (Done & { correct?: boolean }) {
  const m = matches.get(matchId);
  if (!myTurn(m, userId, turn) || (m.phase !== 'ask' && m.phase !== 'decide')) return no('გამოცნობა მხოლოდ შენს სვლაზე შეიძლება.');
  if (now >= m.endsAt) return no('დრო ამოიწურა.');
  const key = typeof name === 'string' ? nameKey(name) : '';
  const picked = m.pool.find(n => nameKey(n) === key);
  if (!key || !picked) return no('ასეთი სახელი სიაში არ არის.');
  const q = m.quests.get(userId)!;
  q.attempts += 1;
  const correct = nameKey(q.identity) === key;
  if (correct) {
    q.solvedMs = Math.max(0, now - m.startedAt);
    // "within the time limit": found in the first half of the game
    q.points = scoreFor(q.attempts, !!q.hint, q.solvedMs <= (m.endsAt - m.startedAt) / 2);
  }
  m.history.push({ n: m.turn, kind: 'guess', by: userId, name: picked, correct });
  if (correct && m.settings.mode === 'duel') finish(m, now); else nextTurn(m, now);
  return { ok: true, match: m, correct };
}

/** One harmless fact, for the +20. */
export function takeHint(matchId: string, userId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !open(m, userId)) return no('მინიშნება ახლა მიუწვდომელია.');
  const q = m.quests.get(userId)!;
  if (!q.hint) {
    const chars = [...q.identity.replace(/\s+/g, '')];
    q.hint = rng() < 0.5 ? `სახელი იწყება ასე: «${chars[0]}»` : `სახელში ${chars.length} სიმბოლოა`;
  }
  return { ok: true, match: m };
}

export function endNow(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.hostId !== byUserId) return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
  finish(m, now);
  return { ok: true, match: m };
}

export function searchNames(m: IdentityMatch, q: unknown, limit = 30): string[] {
  const key = nameKey(String(q ?? '').slice(0, 40));
  const hits = m.pool.filter(n => !key || nameKey(n).includes(key));
  return hits.sort((a, b) => Number(!nameKey(a).startsWith(key)) - Number(!nameKey(b).startsWith(key)) || a.localeCompare(b, 'ka')).slice(0, limit);
}

// ── The end ─────────────────────────────────────────────────────────────────────

const big = Number.MAX_SAFE_INTEGER;
/** Better first: more points, then fewer attempts, then faster. Unsolved are all equal. */
const rank = (a: Quest, b: Quest): number => b.points - a.points || (a.points ? a.attempts - b.attempts || (a.solvedMs ?? big) - (b.solvedMs ?? big) : 0);

function finish(m: IdentityMatch, now: number): void {
  if (m.status !== 'play') return;
  m.status = 'results'; m.phase = 'results'; m.asker = null; m.current = null; m.deadline = now + RESULTS_RETURN_MS;
  const sorted = m.seats.slice().sort((a, b) => rank(m.quests.get(a)!, m.quests.get(b)!));
  let places = sorted.map(id => ({ id, place: 1 + sorted.filter(o => rank(m.quests.get(o)!, m.quests.get(id)!) < 0).length }));
  let winners = places.filter(p => p.place === 1 && m.quests.get(p.id)!.points > 0).map(p => p.id);
  if (winners.length === m.seats.length) winners = [];   // everybody level: a draw
  let winnerTeam: 0 | 1 | null = null, teamPoints: [number, number] | null = null;
  if (m.settings.mode === 'team') {
    const sum = (t: 0 | 1, f: (q: Quest) => number) => m.seats.filter(id => (seatIn(m, id)?.team ?? -1) === t).reduce((s, id) => s + f(m.quests.get(id)!), 0);
    teamPoints = [sum(0, q => q.points), sum(1, q => q.points)];
    const d = teamPoints[1] - teamPoints[0]
      || (teamPoints[0] ? sum(0, q => q.attempts) - sum(1, q => q.attempts) || sum(0, q => q.solvedMs ?? 0) - sum(1, q => q.solvedMs ?? 0) : 0);
    winnerTeam = d < 0 ? 0 : d > 0 ? 1 : null;
    winners = m.seats.filter(id => seatIn(m, id)?.team === winnerTeam);
  }
  const solved = m.seats.filter(id => m.quests.get(id)!.solvedMs !== null).sort((a, b) => m.quests.get(a)!.solvedMs! - m.quests.get(b)!.solvedMs!);
  m.final = { places, winners, winnerTeam, teamPoints, fastest: solved[0] ? { id: solved[0], ms: m.quests.get(solved[0])!.solvedMs! } : null };
  if (recorder && countsForRewards(m) && m.seats.length >= 2 && [...m.quests.values()].some(q => q.points > 0)) {
    try {
      recorder({ at: now, team: m.settings.mode === 'team', players: places.map(p => ({ userId: p.id, place: p.place, won: winners.includes(p.id), score: m.quests.get(p.id)!.points })) });
    } catch { /* the record is not worth a match */ }
  }
}

/** «თავიდან თამაში»: the same table, back in its lobby. */
export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no('ახალი თამაში ვერ დაიწყება.');
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (m.players.length === 0) { closeMatch(m); return no('ოთახი დაიხურა.'); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(m.players)!;
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w, smallerTeam(m)));
  for (const p of m.players) p.ready = false;
  m.status = 'lobby'; m.phase = 'lobby'; m.seats = []; m.quests = new Map(); m.history = []; m.final = null; m.current = null; m.asker = null; m.turn = 0;
  return { ok: true, match: m };
}

// ── What is sent to the screens ─────────────────────────────────────────────────

/** May `viewer` be told the identity of seat `id`? Everything secret goes through here. */
export function sees(m: IdentityMatch, viewer: string, id: string): boolean {
  if (m.status === 'results' || (m.quests.get(id)?.solvedMs ?? null) !== null) return true;
  if (m.seats.includes(viewer)) {
    if (viewer === id) return false;
    return m.settings.mode !== 'team' || seatIn(m, viewer)?.team !== seatIn(m, id)?.team;
  }
  return isWatcher(m, viewer);
}

export function stateFor(m: IdentityMatch, viewer: string, now: number = Date.now()) {
  const inGame = m.status !== 'lobby';
  const meSeat = m.seats.includes(viewer) && !!seatIn(m, viewer) && !seatIn(m, viewer)!.left;
  const players = m.players.filter(p => !(p.left && m.status === 'lobby')).map(p => {
    const q = inGame ? m.quests.get(p.userId) : undefined;
    return {
      userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ready: p.ready, team: p.team, ...lookOf(p),
      playing: !!q, identity: q && sees(m, viewer, p.userId) ? q.identity : null,
      solved: !!q && q.solvedMs !== null, solvedMs: q?.solvedMs ?? null, attempts: q?.attempts ?? 0, points: q?.points ?? 0, hinted: !!q?.hint,
    };
  });
  return {
    id: m.id, code: m.code, status: m.status, phase: m.phase, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    gameLeft: m.status === 'play' ? Math.max(0, m.endsAt - Math.max(now, m.startedAt)) : 0,
    turn: m.turn, askerId: m.asker,
    question: m.current ? { q: m.current.q, answers: [...m.current.answers].map(([userId, a]) => ({ userId, a })) } : null,
    // a missed name is told only to who tried it (and to watchers): it may be somebody else's secret, or a teammate's
    history: m.history.map(e => (e.kind === 'guess' && !e.correct && m.status === 'play' && e.by !== viewer && !(isWatcher(m, viewer) && !m.seats.includes(viewer)) ? { ...e, name: null } : { ...e })),
    me: {
      playing: meSeat,
      hint: meSeat ? m.quests.get(viewer)?.hint ?? null : null,
      canAnswer: meSeat && !!m.asker && !!m.current && answerers(m, m.asker).includes(viewer),
      answer: m.current?.answers.get(viewer) ?? null,
    },
    final: m.final,
    players,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    seatsFree: m.status === 'results' ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewer), myUserId: viewer,
  };
}
export type IdentityState = ReturnType<typeof stateFor>;

export const identityVoiceRights = voiceRights('identity', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
