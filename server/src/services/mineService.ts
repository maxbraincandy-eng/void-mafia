/**
 * «ნაღმი»: 2–16 people open boxes in turn; some hide a bomb, and whoever opens one performs the room's «სასჯელი».
 *
 * THE ONE SECRET: what is inside a box that has not been opened. It lives in `board` and `stateFor` — the only thing
 * that leaves this file for a screen — sends a box's content only once it is open. The single exception is «რადარი»,
 * whose one row of bombs goes to the one person who opened it.
 */
import { randomBytes } from 'crypto';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher,
} from './tableKit.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { hasWatchPass, isInvisible, isWatchHidden } from '../lib/stealth.js';
import { isAbusive } from './autoModService.js';
import { MINE_PUNISHMENTS, MINE_CATS, type MineCat } from './minePunishments.js';

export const ENGINE = 1;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
export const INTRO_MS = 3_000;
export const BOOM_MS = 3_200;
export const ADVISE_MS = 15_000;
export const JUDGE_MS = 60_000;
export const PICK_MS = 10_000;
export const ROUND_MS = 4_000;
/** A player who is offline is not waited for longer than this. */
export const AWAY_MS = 5_000;
export const IDLE_CLOSE_MS = 90_000;
export const RESULTS_RETURN_MS = 90_000;
export const CUSTOM_MAX = 20;
export const CUSTOM_LEN = 120;
export const PTS = { safe: 10, round: 20, done: 30, failed: -10, refused: -30 } as const;
const GC_MS = 3 * 60 * 60 * 1000;

export const SIZES = [9, 16, 25, 36] as const;
export const SPECIALS = ['shield', 'skip', 'reverse', 'double', 'radar', 'pass'] as const;
export type Special = (typeof SPECIALS)[number];
export type Kind = 'empty' | 'bomb' | Special;
export type Format = 'one' | 'series' | 'last';
export type Source = 'preset' | 'custom' | 'vote';
export interface Settings {
  boxes: (typeof SIZES)[number]; bombs: number; format: Format; rounds: 3 | 5 | 7; turnSecs: 10 | 15 | 30;
  source: Source; cats: MineCat[]; custom: string[]; specials: Special[];
}
export const DEFAULT_SETTINGS: Settings = {
  boxes: 16, bombs: 3, format: 'one', rounds: 3, turnSecs: 15, source: 'preset', cats: [...MINE_CATS], custom: [], specials: ['shield', 'reverse', 'radar'],
};
/** Never more than half the board. */
export const maxBombs = (boxes: number): number => Math.min(5, Math.floor(boxes / 2));

export type MineStatus = 'lobby' | 'play' | 'results';
export type MinePhase = 'lobby' | 'intro' | 'turn' | 'pick' | 'boom' | 'advise' | 'judge' | 'round' | 'results';
export interface MinePlayer extends Seat {
  left: boolean; ready: boolean; points: number; safe: number; hits: number; survived: number; done: number; refused: number;
  /** The one «უარი» of the game is spent. */
  refuseUsed: boolean; shield: boolean;
  /** 0 while still in; otherwise the order of being knocked out (elimination). */
  out: number;
}
export interface Cell { kind: Kind; by: string | null }
export type Outcome = 'done' | 'failed' | 'refused' | 'gone';
export interface Boom {
  n: number; victim: string; box: number; text: string | null; options: string[];
  ballots: Map<string, number>; votes: Map<string, 'yes' | 'no'>;
  /** Watchers and knocked-out players who named this victim. */
  correct: string[];
}
export interface Last { n: number; by: string; box: number; kind: Kind; auto: boolean; shielded: boolean }

export interface MineMatch extends Table<MinePlayer> {
  id: string; code: string; status: MineStatus; phase: MinePhase; hostId: string; maxPlayers: number;
  settings: Settings;
  seats: string[];
  board: Cell[]; bombsTotal: number; round: number;
  dir: 1 | -1; current: string | null; turn: number;
  /** Boxes the current player still has to open; what the next one will owe. */
  owe: number; nextOwe: number; skipNext: boolean; mayPick: boolean;
  radar: Map<string, { row: number; bombs: number[] }>;
  guesses: Map<string, string>; prophets: Map<string, { name: string; n: number }>;
  boom: Boom | null; last: Last | null; outcome: { n: number; victim: string; result: Outcome } | null;
  opens: number; manual: number; booms: number; outs: number;
  used: Set<string>;
  deadline: number; awayCut: boolean; idleSince: number | null;
  final: null | Final;
  createdAt: number;
}

export interface Final {
  ranking: Array<{ id: string; place: number; points: number; safe: number; hits: number; survived: number; done: number; refused: number }>;
  awards: Array<{ icon: string; label: string; ids: string[]; names: string; n: number }>;
}

export interface MatchRecord { at: number; players: Array<{ userId: string; place: number; won: boolean; score: number }> }
let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const pick = <T>(a: T[]): T => a[Math.floor(rng() * a.length)]!;

const matches = new Map<string, MineMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const present = (m: MineMatch): MinePlayer[] => m.players.filter(p => !p.left);
const seatIn = (m: MineMatch, id: string): MinePlayer | undefined => m.players.find(p => p.userId === id);
/** Seated at the start and not walked out (knocked out or not). */
const inGame = (m: MineMatch, id: string): boolean => { const p = seatIn(m, id); return !!p && !p.left && m.seats.includes(id); };
/** Still opening boxes. */
const alive = (m: MineMatch): string[] => m.seats.filter(id => inGame(m, id) && !seatIn(m, id)!.out);
const fresh = { left: false, ready: false, points: 0, safe: 0, hits: 0, survived: 0, done: 0, refused: 0, refuseUsed: false, shield: false, out: 0 };
const seatOf = (userId: string, socketId: string, nickname: string, who?: Who): MinePlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), ...fresh });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): MineMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): MineMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: MineMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): MineMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

const cleanSlate = () => ({
  seats: [] as string[], board: [] as Cell[], bombsTotal: 0, round: 0, dir: 1 as const, current: null, turn: 0, owe: 1, nextOwe: 1, skipNext: false, mayPick: false,
  radar: new Map(), guesses: new Map(), prophets: new Map(), boom: null, last: null, outcome: null, opens: 0, manual: 0, booms: 0, outs: 0,
  used: new Set<string>(), deadline: 0, awayCut: false, final: null,
});
const copySettings = (s: Settings): Settings => ({ ...s, cats: [...s.cats], custom: [...s.custom], specials: [...s.specials] });

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): MineMatch {
  const id = randomBytes(8).toString('hex');
  const m: MineMatch = {
    id, code: code6(), status: 'lobby', phase: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: copySettings(DEFAULT_SETTINGS),
    ...cleanSlate(), idleSince: null, createdAt: now,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('mine', hostId), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: MineMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

/** A seat that is already mine: back in it (also after walking out of a running game). */
function sitBack(m: MineMatch, p: MinePlayer, socketId: string): void {
  p.socketId = socketId; p.connected = true; p.left = false; playerMatch.set(p.userId, m.id); m.idleSince = null;
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: MineMatch; isNew: boolean } | null {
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
  m.players.push(seatOf(userId, socketId, nickname, who));
  playerMatch.set(userId, matchId);
  m.idleSince = null;
  return { match: m, isNew: true };
}

/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export const unseenAllowed = (m: MineMatch, userId: string): boolean =>
  !m.isPrivate || !isWatchHidden(userId) || isInvisible(userId) || hasWatchPass(userId, `mine:${m.id}`);

/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export function dropForbiddenWatchers(m: MineMatch): Seat[] {
  const out = m.spectators.filter(s => !unseenAllowed(m, s.userId));
  for (const s of out) { dropWatcher(m, s.userId); if (playerMatch.get(s.userId) === m.id) playerMatch.delete(s.userId); }
  return out;
}

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: MineMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(present(m)) || m.kicked.has(userId)) return null;
  const seat = m.players.find(p => p.userId === userId);
  if (seat) { sitBack(m, seat, socketId); return { match: m, isNew: false }; }
  if (!unseenAllowed(m, userId)) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): MineMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  m.guesses.delete(userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (present(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

function removePlayer(m: MineMatch, userId: string, now: number = Date.now()): MineMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  // during a game and on its result screen the seat stays (the game's story belongs to it)
  if (m.status !== 'lobby') { p.left = true; p.connected = false; }
  else m.players = m.players.filter(x => x.userId !== userId);
  if (present(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(present(m)) ?? m.hostId;
  // a leaver never stalls the table
  if (m.status === 'play') advance(m, now);
  return m;
}

export function leaveMatch(matchId: string, userId: string, now?: number): MineMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId, now) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: MineMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): MineMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: MinePlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): MineMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as MinePlayer).left) { playerMatch.delete(userId); return null; }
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
    removePlayer(m, p.userId, now);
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

export interface MineListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: MineStatus; boxes: number; bombs: number }
export interface MineWatchItem extends MineListItem { spectatorCount: number }
const listItem = (m: MineMatch): MineListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?', playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status,
  boxes: m.settings.boxes, bombs: m.settings.bombs,
});
export const listMatches = (): MineListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = (): MineWatchItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const allMatches = () => [...matches.values()];
export const activeMatches = (): MineMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── Lobby and start ─────────────────────────────────────────────────────────────

export type Done = { ok: true; match: MineMatch } | { ok: false; error: string };
const no = (error: string): Done => ({ ok: false, error });

export function startBlock(m: MineMatch): string | null {
  const ps = present(m);
  if (ps.length < MIN_PLAYERS) return `მინიმუმ ${MIN_PLAYERS} მოთამაშეა საჭირო.`;
  if (ps.some(p => !p.connected)) return 'ყველა მოთამაშე ხაზზე არ არის.';
  if (ps.some(p => p.userId !== m.hostId && !p.ready)) return 'ველოდებით, სანამ ყველა დააჭერს «მზად ვარ»-ს.';
  if (m.settings.source === 'custom' && !m.settings.custom.length) return 'ჩაწერე შენი სასჯელები ან აირჩიე მზა სია.';
  return null;
}

/** The host's own punishments: one a line, trimmed, no control characters, no repeats. */
export function cleanCustom(input: unknown): string[] | null {
  if (!Array.isArray(input)) return null;
  const out: string[] = [];
  for (const x of input) {
    if (typeof x !== 'string') continue;
    const line = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CUSTOM_LEN);
    if (line && !out.includes(line)) out.push(line);
    if (out.length >= CUSTOM_MAX) break;
  }
  return out;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const i = (input ?? {}) as Partial<Record<keyof Settings, unknown>>;
  const next = copySettings(m.settings);
  if ((SIZES as readonly unknown[]).includes(i.boxes)) next.boxes = i.boxes as Settings['boxes'];
  if (Number.isInteger(i.bombs)) next.bombs = i.bombs as number;
  next.bombs = Math.max(1, Math.min(maxBombs(next.boxes), next.bombs));
  if (i.format === 'one' || i.format === 'series' || i.format === 'last') next.format = i.format;
  if ([3, 5, 7].includes(i.rounds as number)) next.rounds = i.rounds as Settings['rounds'];
  if ([10, 15, 30].includes(i.turnSecs as number)) next.turnSecs = i.turnSecs as Settings['turnSecs'];
  if (i.source === 'preset' || i.source === 'custom' || i.source === 'vote') next.source = i.source;
  if (Array.isArray(i.cats)) {
    const cats = MINE_CATS.filter(c => (i.cats as unknown[]).includes(c));
    if (!cats.length) return no('ერთი კატეგორია მაინც დატოვე.');
    next.cats = cats;
  }
  if (i.custom !== undefined) {
    const lines = cleanCustom(i.custom);
    if (!lines) return no('სასჯელები ვერ წავიკითხე.');
    if (lines.some(isAbusive)) return no('შეურაცხმყოფელი სიტყვები არ დაიშვება.');
    next.custom = lines;
  }
  if (Array.isArray(i.specials)) next.specials = SPECIALS.filter(s => (i.specials as unknown[]).includes(s));
  m.settings = next;
  return { ok: true, match: m };
}

export function setReady(matchId: string, userId: string, on: unknown): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId);
  if (!m || !p || m.status !== 'lobby') return no('ახლა ვერ შეცვლი.');
  p.ready = on === true;
  return { ok: true, match: m };
}

export function startMatch(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  gameStarts(m);
  Object.assign(m, cleanSlate());
  m.seats = shuffle(present(m).map(p => p.userId));
  for (const p of m.players) Object.assign(p, fresh);
  m.current = pick(m.seats);
  m.status = 'play';
  deal(m);
  m.phase = 'intro'; m.deadline = now + INTRO_MS;
  return { ok: true, match: m };
}

// ── The board and the turns ─────────────────────────────────────────────────────

/** A new board for a new round: the bombs, then as many of the switched-on specials as leave one box plain. */
function deal(m: MineMatch): void {
  const { boxes, bombs, specials } = m.settings;
  const kinds: Kind[] = Array.from({ length: bombs }, () => 'bomb' as Kind);
  const extras = shuffle(specials.flatMap(s => (boxes >= 25 ? [s, s] : [s])));
  kinds.push(...extras.slice(0, Math.max(0, boxes - bombs - 1)));
  while (kinds.length < boxes) kinds.push('empty');
  m.board = shuffle(kinds).map(kind => ({ kind, by: null }));
  m.bombsTotal = bombs; m.round += 1;
  m.radar.clear(); m.last = null; m.boom = null;
  m.dir = 1; m.owe = 1; m.nextOwe = 1; m.skipNext = false; m.mayPick = false;
  for (const p of m.players) p.shield = false;
}

export const bombsLeft = (m: MineMatch): number => m.board.filter(c => c.kind === 'bomb' && !c.by).length;
const closed = (m: MineMatch): number[] => m.board.flatMap((c, i) => (c.by ? [] : [i]));

/** The next one still in after `from`, the way the table is going round. */
function after(m: MineMatch, from: string | null): string | null {
  const n = m.seats.length;
  const at = from ? m.seats.indexOf(from) : -1;
  const ok = new Set(alive(m));
  for (let k = 1; k <= n; k++) {
    const id = m.seats[(((at + m.dir * k) % n) + n) % n]!;
    if (ok.has(id)) return id;
  }
  return null;
}

function turnTo(m: MineMatch, id: string, now: number): void {
  m.current = id; m.turn += 1; m.owe = m.nextOwe; m.nextOwe = 1; m.mayPick = false; m.awayCut = false; m.boom = null;
  m.phase = 'turn'; m.deadline = now + m.settings.turnSecs * 1000;
}

/** The turn is over: whoever is next gets it. */
function passOn(m: MineMatch, now: number): void {
  let next = after(m, m.current);
  if (next && m.skipNext) next = after(m, next);
  m.skipNext = false;
  if (!next) { finish(m, now); return; }
  turnTo(m, next, now);
}

function endTurn(m: MineMatch, now: number): void {
  if (m.mayPick && m.current && alive(m).includes(m.current)) {
    m.phase = 'pick'; m.turn += 1; m.deadline = now + PICK_MS; m.awayCut = false;
    return;
  }
  passOn(m, now);
}

/** The bombs are all found: another round, or the end. Returns false while the round goes on. */
function roundOver(m: MineMatch, now: number): boolean {
  const { format, rounds } = m.settings;
  const lastStands = format === 'last' && alive(m).length <= 1;
  if (bombsLeft(m) > 0 && !lastStands) return false;
  for (const id of alive(m)) { const p = seatIn(m, id)!; p.survived += 1; p.points += PTS.round; }
  if (format === 'one' || lastStands || (format === 'series' && m.round >= rounds)) { finish(m, now); return true; }
  m.phase = 'round'; m.boom = null; m.turn += 1; m.deadline = now + ROUND_MS;
  return true;
}

function open(m: MineMatch, box: number, auto: boolean, now: number): void {
  const id = m.current!, p = seatIn(m, id)!, cell = m.board[box]!;
  cell.by = id;
  m.opens += 1; if (!auto) m.manual += 1;
  const shielded = cell.kind === 'bomb' && p.shield;
  m.last = { n: m.opens, by: id, box, kind: cell.kind, auto, shielded };
  if (cell.kind === 'bomb' && !shielded) { explode(m, id, box, now); return; }
  if (shielded) { p.shield = false; p.survived += 1; }
  p.safe += 1; p.points += PTS.safe;
  switch (cell.kind) {
    case 'shield': p.shield = true; break;
    case 'skip': m.skipNext = true; break;
    case 'reverse': m.dir = m.dir === 1 ? -1 : 1; break;
    case 'double': m.nextOwe = 2; break;
    case 'radar': scan(m, id); break;
    case 'pass': m.mayPick = true; break;
    default: break;
  }
  if (roundOver(m, now)) return;
  m.owe -= 1;
  if (m.owe > 0 && closed(m).length) { m.turn += 1; m.awayCut = false; m.deadline = now + m.settings.turnSecs * 1000; return; }
  endTurn(m, now);
}

/** «რადარი»: the bombs of one row that still has closed boxes, for this one person. */
function scan(m: MineMatch, id: string): void {
  const side = Math.sqrt(m.settings.boxes);
  const rows = [...new Set(closed(m).map(i => Math.floor(i / side)))];
  if (!rows.length) return;
  const row = pick(rows);
  m.radar.set(id, { row, bombs: closed(m).filter(i => Math.floor(i / side) === row && m.board[i]!.kind === 'bomb') });
}

// ── The bomb and the «სასჯელი» ───────────────────────────────────────────────────

const pool = (m: MineMatch): string[] => (m.settings.source === 'custom' ? m.settings.custom : m.settings.cats.flatMap(c => MINE_PUNISHMENTS[c]));
/** Punishments this table has not had yet; a long evening starts the pile over. */
function draw(m: MineMatch, n: number): string[] {
  const all = pool(m);
  let free = all.filter(x => !m.used.has(x));
  if (free.length < n) { m.used.clear(); free = all.slice(); }
  const got = shuffle(free).slice(0, n);
  for (const x of got) m.used.add(x);
  return got;
}

function explode(m: MineMatch, victim: string, box: number, now: number): void {
  const p = seatIn(m, victim)!;
  p.hits += 1;
  m.booms += 1;
  const correct = [...m.guesses].filter(([, t]) => t === victim).map(([u]) => u);
  for (const u of correct) {
    const name = seatIn(m, u)?.nickname ?? publicWatchers(m).find(w => w.userId === u)?.nickname;
    if (name) m.prophets.set(u, { name, n: (m.prophets.get(u)?.n ?? 0) + 1 });
  }
  m.guesses.clear();
  if (m.settings.format === 'last') p.out = ++m.outs;
  m.owe = 0;
  m.boom = { n: m.booms, victim, box, text: null, options: [], ballots: new Map(), votes: new Map(), correct };
  m.phase = 'boom'; m.turn += 1; m.deadline = now + BOOM_MS;
}

/** Everybody else still at the table and online has a say. */
const voters = (m: MineMatch): string[] => m.seats.filter(id => inGame(m, id) && id !== m.boom?.victim && seatIn(m, id)!.connected);
const allSaid = (m: MineMatch, said: Map<string, unknown>): boolean => { const v = voters(m); return v.length > 0 && v.every(id => said.has(id)); };

function judge(m: MineMatch, text: string, now: number): void {
  m.boom!.text = text;
  m.phase = 'judge'; m.turn += 1; m.deadline = now + JUDGE_MS;
}

function settle(m: MineMatch, result: Outcome, now: number): void {
  const b = m.boom!, p = seatIn(m, b.victim);
  if (p) {
    if (result === 'done') { p.done += 1; p.points += PTS.done; }
    else if (result === 'failed') p.points += PTS.failed;
    else if (result === 'refused') { p.refused += 1; p.points += PTS.refused; }
  }
  m.outcome = { n: b.n, victim: b.victim, result };
  if (roundOver(m, now)) return;
  endTurn(m, now);
}
/** The room's verdict: more «არა» than «შეასრულა» is a no. */
function tally(m: MineMatch): Outcome {
  const v = [...m.boom!.votes.values()];
  return v.filter(x => x === 'no').length > v.filter(x => x === 'yes').length ? 'failed' : 'done';
}

export function advance(m: MineMatch, now: number = Date.now()): { changed: boolean } | null {
  if (m.status !== 'play') return null;
  const changed = { changed: true };
  if (m.seats.filter(id => inGame(m, id)).length < MIN_PLAYERS) { finish(m, now); return changed; }

  if (m.phase === 'intro' || m.phase === 'round') {
    if (now < m.deadline) return null;
    if (m.phase === 'round') deal(m);
    const who = m.current && alive(m).includes(m.current) && m.phase === 'intro' ? m.current : after(m, m.current);
    if (!who) { finish(m, now); return changed; }
    turnTo(m, who, now);
    return changed;
  }
  if (m.phase === 'turn' || m.phase === 'pick') {
    const p = seatIn(m, m.current!);
    if (!p || p.left) { m.skipNext = false; m.mayPick = false; passOn(m, now); return changed; }
    if (!p.connected && !m.awayCut) {
      m.awayCut = true;
      if (m.deadline > now + AWAY_MS) { m.deadline = now + AWAY_MS; return changed; }
    }
    if (now < m.deadline) return null;
    if (m.phase === 'pick') passOn(m, now);
    else open(m, pick(closed(m)), true, now);
    return changed;
  }
  const b = m.boom!;
  const gone = !inGame(m, b.victim);
  // a victim who walked out owes nothing
  if (gone) { settle(m, 'gone', now); return changed; }
  if (m.phase === 'boom') {
    if (now < m.deadline) return null;
    if (m.settings.source === 'vote') { b.options = draw(m, 3); m.phase = 'advise'; m.turn += 1; m.deadline = now + ADVISE_MS; }
    else judge(m, draw(m, 1)[0]!, now);
    return changed;
  }
  if (m.phase === 'advise') {
    if (now < m.deadline && !allSaid(m, b.ballots)) return null;
    const count = b.options.map((_, i) => [...b.ballots.values()].filter(x => x === i).length);
    const top = Math.max(...count);
    judge(m, b.options[pick(count.flatMap((c, i) => (c === top ? [i] : [])))]!, now);
    return changed;
  }
  if (now < m.deadline && !allSaid(m, b.votes)) return null;
  settle(m, tally(m), now);
  return changed;
}

// ── What a player does ──────────────────────────────────────────────────────────

const onTurn = (m: MineMatch | undefined, userId: string, turn: unknown, phase: MinePhase): m is MineMatch =>
  !!m && m.status === 'play' && m.phase === phase && m.current === userId && m.turn === turn && inGame(m, userId);

export function openBox(matchId: string, userId: string, turn: unknown, box: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!onTurn(m, userId, turn, 'turn')) return no('ახლა შენი სვლა არ არის.');
  if (!Number.isInteger(box) || !m.board[box as number]) return no('ასეთი ყუთი არ არის.');
  if (m.board[box as number]!.by) return no('ეს ყუთი უკვე გახსნილია.');
  open(m, box as number, false, now);
  return { ok: true, match: m };
}

/** «გადაულოცე»: who opens next. */
export function choose(matchId: string, userId: string, turn: unknown, to: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!onTurn(m, userId, turn, 'pick')) return no('ახლა ვერ აირჩევ.');
  if (typeof to !== 'string' || to === userId || !alive(m).includes(to)) return no('ამ მოთამაშეს ვერ აირჩევ.');
  m.skipNext = false;
  turnTo(m, to, now);
  return { ok: true, match: m };
}

export function advise(matchId: string, userId: string, turn: unknown, index: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'advise' || m.turn !== turn || !m.boom) return no('არჩევის დრო არ არის.');
  if (!inGame(m, userId) || userId === m.boom.victim) return no('აქ ხმას ვერ მისცემ.');
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= m.boom.options.length) return no('უცნობი პასუხი.');
  m.boom.ballots.set(userId, index as number);
  advance(m, now);
  return { ok: true, match: m };
}

export function vote(matchId: string, userId: string, turn: unknown, v: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || !m.boom) return no('ხმის მიცემის დრო არ არის.');
  if (!inGame(m, userId) || userId === m.boom.victim) return no('აქ ხმას ვერ მისცემ.');
  if (v !== 'yes' && v !== 'no') return no('უცნობი პასუხი.');
  m.boom.votes.set(userId, v);
  advance(m, now);
  return { ok: true, match: m };
}

/** «უარი»: once a game, for points. */
export function refuse(matchId: string, userId: string, turn: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || m.boom?.victim !== userId) return no('ახლა ვერ.');
  const p = seatIn(m, userId)!;
  if (p.refuseUsed) return no('უარი ერთხელ უკვე თქვი.');
  p.refuseUsed = true;
  settle(m, 'refused', now);
  return { ok: true, match: m };
}

/** The host moves a stuck «სასჯელი» along, with whatever votes there are. */
export function hostNext(matchId: string, byUserId: string, turn: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || m.hostId !== byUserId) return no('ახლა ვერ.');
  settle(m, tally(m), now);
  return { ok: true, match: m };
}

/** Who goes up next? Watchers and the knocked-out, for bragging only. */
export function guess(matchId: string, userId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play') return no('ახლა ვერ.');
  const out = !!seatIn(m, userId)?.out;
  if (!out && !publicWatchers(m).some(w => w.userId === userId)) return no('ვარაუდი მხოლოდ მაყურებელს შეუძლია.');
  if (typeof target !== 'string' || !alive(m).includes(target)) return no('ამ მოთამაშეს ვერ აირჩევ.');
  m.guesses.set(userId, target);
  return { ok: true, match: m };
}

export function endNow(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.hostId !== byUserId) return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
  finish(m, now);
  return { ok: true, match: m };
}

// ── The end ─────────────────────────────────────────────────────────────────────

export function summary(m: MineMatch): Final {
  const ps = m.seats.map(id => seatIn(m, id)!).filter(Boolean);
  const elimination = m.settings.format === 'last';
  // elimination: the longer you stayed the higher; between those still in, and otherwise, by points
  const rank = (p: MinePlayer): number => (elimination ? (p.out || 1000) * 100_000 : 0) + p.points;
  const ranking = ps.map(p => ({
    id: p.userId, place: 1 + ps.filter(o => rank(o) > rank(p)).length, points: p.points, safe: p.safe, hits: p.hits, survived: p.survived, done: p.done, refused: p.refused,
  })).sort((a, b) => a.place - b.place);
  const awards: Final['awards'] = [];
  const give = (icon: string, label: string, list: Array<{ id: string; name: string; n: number }>) => {
    const n = Math.max(0, ...list.map(x => x.n));
    if (n <= 0) return;
    const top = list.filter(x => x.n === n);
    awards.push({ icon, label, ids: top.map(x => x.id), names: top.map(x => x.name).join(', '), n });
  };
  const by = (f: (p: MinePlayer) => number) => ps.map(p => ({ id: p.userId, name: p.nickname, n: f(p) }));
  give('🧨', 'ყველაზე გამბედავი', by(p => p.safe));
  give('💥', 'ნაღმის მაგნიტი', by(p => p.hits));
  give('🎭', 'საუკეთესო შემსრულებელი', by(p => p.done));
  give('🔮', 'წინასწარმეტყველი', [...m.prophets].map(([id, x]) => ({ id, name: x.name, n: x.n })));
  return { ranking, awards };
}

function finish(m: MineMatch, now: number): void {
  if (m.status !== 'play') return;
  // a «სასჯელი» cut short is judged by the votes that are in; one not yet shown counts for nothing
  if (m.boom && m.phase === 'judge' && m.boom.votes.size) {
    const p = seatIn(m, m.boom.victim);
    if (p && tally(m) === 'done') { p.done += 1; p.points += PTS.done; }
  }
  m.status = 'results'; m.phase = 'results'; m.current = null; m.boom = null; m.deadline = now + RESULTS_RETURN_MS;
  m.radar.clear(); m.guesses.clear();
  m.final = summary(m);
  // hands must have opened the boxes: a table left to the clock earns nobody anything
  if (m.seats.length >= MIN_PLAYERS && m.manual >= Math.max(4, m.seats.length)) record(m, now);
}

function record(m: MineMatch, now: number): void {
  const players = m.final!.ranking.map(r => ({ userId: r.id, place: r.place, won: r.place === 1, score: Math.max(0, r.points) }));
  if (recorder && countsForRewards(m)) {
    try { recorder({ at: now, players }); } catch { /* the record is not worth a match */ }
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
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
  for (const p of m.players) Object.assign(p, fresh);
  Object.assign(m, cleanSlate());
  m.status = 'lobby'; m.phase = 'lobby';
  return { ok: true, match: m };
}

// ── What is sent to the screens ─────────────────────────────────────────────────

export function stateFor(m: MineMatch, viewer: string, now: number = Date.now()) {
  const seated = inGame(m, viewer);
  const mine = seatIn(m, viewer);
  const players = m.players.filter(p => !(p.left && m.status === 'lobby')).map(p => ({
    userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ready: p.ready, ...lookOf(p),
    playing: m.seats.includes(p.userId), points: p.points, shield: p.shield, out: p.out > 0,
  }));
  const flags = viewerFlags(m, viewer);
  const scanned = m.radar.get(viewer);
  const b = m.boom;
  return {
    id: m.id, code: m.code, status: m.status, phase: m.phase, hostId: m.hostId, maxPlayers: m.maxPlayers,
    settings: copySettings(m.settings),
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    turn: m.turn, round: m.round, dir: m.dir, seats: m.seats.slice(), currentId: m.current, owe: m.owe, nextOwe: m.nextOwe, skipNext: m.skipNext,
    bombsLeft: bombsLeft(m), bombsTotal: m.bombsTotal,
    // A closed box says nothing at all.
    board: m.board.map(c => (c.by ? { kind: c.kind as Kind | null, by: c.by as string | null } : { kind: null, by: null })),
    last: m.last,
    boom: b ? {
      n: b.n, victim: b.victim, box: b.box, text: b.text, options: b.options.slice(), myBallot: b.ballots.get(viewer) ?? null,
      ballots: b.options.map((_, i) => [...b.ballots.values()].filter(x => x === i).length),
      yes: [...b.votes].filter(([, v]) => v === 'yes').map(([id]) => id), no: [...b.votes].filter(([, v]) => v === 'no').map(([id]) => id),
      myVote: b.votes.get(viewer) ?? null, correct: b.correct.slice(),
    } : null,
    outcome: m.outcome,
    me: {
      playing: seated, out: !!mine?.out, shield: seated && !!mine?.shield,
      canRefuse: seated && m.phase === 'judge' && b?.victim === viewer && !mine!.refuseUsed,
      canVote: seated && !!b && b.victim !== viewer,
      canGuess: m.status === 'play' && (!!mine?.out || (flags.amSpectator && publicWatchers(m).some(w => w.userId === viewer))),
      guess: m.guesses.get(viewer) ?? null,
      radar: scanned && seated ? { row: scanned.row, bombs: scanned.bombs.filter(i => !m.board[i]!.by) } : null,
    },
    final: m.final,
    players,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    seatsFree: m.status === 'results' ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, ...flags, myUserId: viewer,
  };
}
export type MineState = ReturnType<typeof stateFor>;

export const mineVoiceRights = voiceRights('mine', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
