/**
 * «არისტოკრატები და გლეხები» — the rooms, the clock, the rules and what each person is allowed to see.
 *
 * An estate is one aristocrat (lord) and his peasants. 4–5 players: one estate. 6+: the peasants are auctioned for play gold.
 * Then each season: assign → ready → work (tap game) → [share → report → penalties] → [revolt → swap] → stage challenge → summary.
 * After the last season every lord may give his seal to one of his OWN peasants (one real coin), then the thank-you speeches.
 *
 * Every phase has a deadline and a default (`timeUp`), so nobody leaving or losing signal can stall the table; the host may skip.
 * Secrets (traits, sacks, secret tasks, the share choice, votes, the animal) live here only: `stateFor` gives each viewer his own.
 */
import { randomBytes } from 'crypto';
import {
  SHOUTS, REPLIES, CHALLENGES, TASKS, WHIMS, TOAST_WORDS, SHAIRI_THEMES, ANIMALS, EXCUSE_HINTS, TRAITS, type TraitId,
} from './agPhrases.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { addBotSeat, removeBotSeat, isTableBot, peopleIn } from './tableBots.js';
import { visibleWatchers } from '../lib/stealth.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher,
} from './tableKit.js';

export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
/** From this many players there are two estates and an auction; from TRIO_MIN the host may choose three. */
export const DUO_MIN = 6;
export const TRIO_MIN = 9;
export const SEASON_OPTIONS = [1, 2, 3] as const;
export const CHALLENGE_TYPES = ['shairoba', 'toast', 'excuse', 'animal'] as const;
export type ChallengeType = typeof CHALLENGE_TYPES[number];
export const START_GOLD = 100;
export const MIN_BID = 5;
/** One estate: the harvest it must bring in, per peasant per season. */
export const QUOTA_PER = 50;
export const STAGE_BONUS = 16;
export const TASK_BONUS = 10;
export const CATCH_BONUS = 5;
export const WRONG_CATCH = 3;
export const WHIM_FINE = 3;
/** How many distinct real accounts must still be in for a seal (a real coin) to be given. */
export const SEAL_ACCOUNTS = 4;
export const IDLE_CLOSE_MS = 60_000;
export const RESULTS_MS = 180_000;
export const BEAT_MS = 900;
const GC_MS = 3 * 60 * 60 * 1000;
const DROP_GRACE_MS = 60_000;

const DEFAULT_TIMING = {
  roles: 30_000, pitch: 10_000, bid: 12_000, bidTail: 5_000, sold: 3_500, assign: 20_000, ready: 6_000, work: 30_000, share: 15_000,
  report: 45_000, penalty: 25_000, autopick: 8_000, revolt: 15_000, swap: 60_000, intro: 8_000, speak: 20_000, vote: 15_000, verdict: 8_000,
  season: 15_000, seal: 45_000, thanks: 15_000, hold: 2_500, gone: 5_000, doze: 8_000, boost: 5_000,
  wasps: 5_000, goat: 6_000, fog: 4_500, trickCool: 8_000, shoutCool: 6_000, catchCool: 20_000, whimCool: 8_000, replyFor: 12_000,
  event: 18_000, aftermath: 6_000, kingWindow: 4_000,
  /** A multiplier on the bots' pauses (tests make them quick). */
  botPace: 1,
};
const timing = { ...DEFAULT_TIMING };
export const timingOf = (): Readonly<typeof DEFAULT_TIMING> => timing;
export function _setTiming(t: Partial<typeof timing> | null): void { Object.assign(timing, DEFAULT_TIMING, t ?? {}); }
/** For browser play-throughs: the long waits are short, the game itself the same. */
if (process.env.AG_TEST_FAST === '1') _setTiming({ roles: 12_000, pitch: 4_000, bid: 8_000, assign: 12_000, ready: 4_000, work: 14_000, share: 12_000, report: 25_000, speak: 9_000, vote: 14_000, verdict: 7_000, season: 9_000, penalty: 14_000 });

let rng: () => number = Math.random;
export function _setRng(fn: (() => number) | null): void { rng = fn ?? Math.random; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const some = <T>(a: readonly T[], n: number): T[] => shuffle([...a]).slice(0, n);
const one = <T>(a: readonly T[]): T => a[Math.floor(rng() * a.length)]!;

export type AgStatus = 'lobby' | 'play' | 'results';
export type AgPhase = 'roles' | 'pitch' | 'bid' | 'sold' | 'assign' | 'ready' | 'work' | 'share' | 'report' | 'penalty' | 'revolt' | 'swap'
  | 'intro' | 'speak' | 'vote' | 'verdict' | 'season' | 'seal' | 'thanks' | 'results' | 'event' | 'aftermath';
/** What may happen to the whole village at once (host's switch, at most one a season). */
export const EVENTS = ['king', 'hail', 'fox', 'fire'] as const;
export type EventKind = typeof EVENTS[number];
/** Where the fox is at a moment of the event: the same hole on every phone. */
export const FOX_MS = 1100;
export const foxAt = (seed: number, t: number): number => { const k = Math.floor(Math.max(0, t) / FOX_MS); return (seed + k * 5 + Math.floor(k / 3)) % 6; };
export const EVENT_WIN = 10;
export const EVENT_LOSS = 8;
export type WorkKind = 'milk' | 'hoe' | 'grape';
export const WORKS: readonly WorkKind[] = ['milk', 'hoe', 'grape'];
export type TrickKind = 'wasps' | 'goat' | 'fog';
const TRICKS: readonly TrickKind[] = ['wasps', 'goat', 'fog'];

export type TestRole = 'any' | 'lord' | 'peasant';
export interface AgSettings { seasons: number; theft: boolean; challenges: ChallengeType[]; rebellion: boolean; estates: 2 | 3; events: boolean; /** the owner trying the game with bots: which side he takes */ testRole: TestRole }
export const DEFAULT_SETTINGS: AgSettings = { seasons: 3, theft: true, challenges: [...CHALLENGE_TYPES], rebellion: false, estates: 2, events: false, testRole: 'any' };

export interface AgPlayer extends Seat { left: boolean; /** signed in with a real account (not a guest) */ account: boolean; droppedAt: number }

interface Work {
  units: number; taps: number; lastT: number; recent: number[]; heat: number; stunUntil: number; kicks: number;
  dozeAt: number[]; dozing: number | null; boostUntil: number; dozes: number;
  trick: null | { kind: TrickKind; until: number; shoo: number; by: string | null };
  natural: null | { at: number; kind: TrickKind };
  hit: Set<number>; grid: boolean[]; good: number; flash: string | null;
}
interface Person {
  trait: TraitId | null; sack: number; earned: number; produced: number; marked: boolean; caught: number; dozes: number; spoke: number;
  work: Work | null; share: number | null; prize: number;
  shout: null | { n: number; from: string; id: string; at: number; replied: boolean };
  task: null | { id: number; claimed: boolean; caught: boolean };
  catchUntil: number; whimHits: number;
}
export interface Estate {
  id: number; lord: string; peasants: string[]; size: number; gold: number; harvest: number; discontent: number;
  foreman: string | null; assigned: boolean; shoutUntil: number; trickUntil: number; whimUntil: number; offer: string[];
  /** This season's search: who and what was found. */
  search: null | { peasant: string; caught: boolean; found: number };
  trusted: boolean; bribes: Record<string, { amount: number; status: 'offer' | 'yes' | 'no' }>;
  seasonBarn: number; swapped: boolean;
}
export interface Penalty { kind: 'search' | 'revolt'; lord: string; peasant: string | null; estate: number; options: number[]; chosen: number | null }
interface Stage {
  type: ChallengeType; speakers: string[]; at: number; words: string[]; theme: string | null; animal: string | null; options: string[]; hint: string | null;
  votes: Record<string, string>;
  result: null | { winners: string[]; passed: boolean; tally: Record<string, number>; bonus: Array<{ estate: number; points: number }> };
}
export interface Happening {
  kind: EventKind; seed: number; startAt: number; /** when the king steps in (ms from the start) */ arriveAt: number;
  /** per estate: what was done and what is needed */
  count: Record<number, number>; goal: Record<number, number>;
  /** per person: how much he did, and what his last tap was for (the fox's hole, the king's bow) */
  mine: Record<string, number>; last: Record<string, number>;
  result: null | Array<{ estate: number; ok: boolean; points: number }>;
}
interface Game {
  /** A bot sat at this table: nothing of it is paid, counted or ranked. */
  bots: boolean;
  event: Happening | null; eventsUsed: Set<EventKind>;
  /** What a bot (who has no voice) is saying. */
  say: null | { n: number; who: string; text: string };
  botAt: Map<string, number>; botDone: Set<string>;
  uid: string; no: number; season: number; seasons: number; seasonsPlayed: number; names: Record<string, string>; order: string[];
  people: Record<string, Person>; estates: Estate[];
  auction: null | { queue: string[]; at: number; bid: number; bidder: number | null; passed: Set<number>; total: number; last: { peasant: string; estate: number; price: number } | null };
  stageOrder: ChallengeType[]; stage: Stage | null;
  whim: number; usedWhims: Set<number>; usedTasks: Set<number>; taskOptions: number[];
  penalties: Penalty[]; penAt: number; revolt: Record<string, boolean>; swapDone: Set<number>;
  cont: Set<string>; feed: Array<{ n: number; kind: string; text: string; clip?: string; to?: string }>; feedN: number; shoutN: number;
  workStart: number; stones: number[]; stepNo: number; phaseAt: number;
  /** null: not decided. lord -> peasant he sealed, or '' for nobody. */
  seals: Record<string, string>; thanks: string[]; thanksAt: number; sealNote: string | null; aborted: boolean;
  winners: number[]; cunning: string | null; summary: null | { barns: Array<{ estate: number; gained: number }>; tasks: Array<{ who: string; task: string; ok: boolean }>; dozed: string[]; caught: string[] };
}

export interface AgMatch extends Table<AgPlayer> {
  id: string; code: string; status: AgStatus; hostId: string; maxPlayers: number; settings: AgSettings;
  phase: AgPhase; deadline: number; total: number; game: Game | null; gameNo: number; createdAt: number; idleSince: number | null;
  /** Who has been a lord at this table: the others get the next turn. */
  lords: Set<string>;
  /** Something changed quietly (taps): told at the next beat. */
  dirty: boolean;
}

export interface AgRecord {
  at: number; bots: boolean; teams: number;
  /** Every season's work was really done (not skipped through). */
  full: boolean;
  players: Array<{ userId: string; nickname: string; score: number; won: boolean; account: boolean; lord: boolean; stolen: number; sly: boolean; dozes: number }>;
}
let recorder: ((r: AgRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: AgRecord) => void) | null): void { recorder = fn; }

const matches = new Map<string, AgMatch>();
const playerMatch = new Map<string, string>();
const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
/** Still at the table, bots included. */
const humans = (m: Pick<AgMatch, 'players'>): AgPlayer[] => m.players.filter(p => !p.left);
/** The people: a room with only bots in it is empty. */
const real = (m: Pick<AgMatch, 'players'>): AgPlayer[] => peopleIn<AgPlayer>(m);
export const isAccount = (userId: string, profileId: string | null | undefined): boolean => !!profileId && profileId === userId && !userId.startsWith('guest_');
const seatOf = (userId: string, socketId: string, nickname: string, who: Who | undefined, account: boolean): AgPlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false, account, droppedAt: 0 });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): AgMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): AgMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: AgMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): AgMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

/** Watchers who are real accounts, so that a seat taken in the next game keeps the flag. */
const accounts = new Set<string>();

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, account = false, now: number = Date.now()): AgMatch {
  const id = randomBytes(8).toString('hex');
  const m: AgMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, challenges: [...CHALLENGE_TYPES] },
    phase: 'roles', deadline: 0, total: 0, game: null, gameNo: 0, createdAt: now, idleSince: null, lords: new Set(), dirty: false,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('ag', hostId), nudgedAt: new Map(),
  };
  if (account) accounts.add(hostId);
  m.players.push(seatOf(hostId, socketId, nickname, who, account));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: AgMatch): void {
  matches.delete(m.id);
  for (const p of [...m.players, ...m.spectators]) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, account = false): { match: AgMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  if (account) accounts.add(userId);
  const there = m.players.find(p => p.userId === userId);
  if (there) {
    if (there.left) return null;
    there.socketId = socketId; there.connected = true; playerMatch.set(userId, matchId); m.idleSince = null;
    return { match: m, isNew: false };
  }
  if (m.status !== 'lobby') {
    const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
    if (!w) return null;
    playerMatch.set(userId, matchId); m.idleSince = null;
    return { match: m, isNew: w.isNew };
  }
  if (m.players.length >= m.maxPlayers) return null;
  dropWatcher(m, userId);
  m.players.push(seatOf(userId, socketId, nickname, who, account));
  playerMatch.set(userId, matchId);
  m.idleSince = null;
  return { match: m, isNew: true };
}

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who, account = false): { match: AgMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(real(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  if (account) accounts.add(userId);
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): AgMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (real(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/** In the lobby the seat goes. In a game it stays (his harvest is in the barn), the person is "gone"; a lord gets an heir. */
function removePlayer(m: AgMatch, userId: string): AgMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (real(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(real(m)) ?? m.hostId;
  if (m.status === 'play') heir(m, userId);
  return m;
}
function heir(m: AgMatch, gone: string): void {
  const g = m.game!;
  const e = g.estates.find(x => x.lord === gone);
  if (!e || m.phase === 'seal' || m.phase === 'thanks') return;
  const there = e.peasants.filter(id => here(m, id));
  if (there.length < 2) return;
  const next = there.find(id => online(m, id)) ?? there[0]!;
  e.peasants = e.peasants.filter(id => id !== next);
  e.size = Math.max(1, e.size - 1);
  e.lord = next;
  if (e.foreman === next) e.foreman = null;
  delete e.bribes[next];
  const d = g.people[next]!; d.work = null; d.share = null; d.shout = null;
  say(g, 'heir', `👑 ${g.names[next]} ახალი თავადია!`);
}
export function leaveMatch(matchId: string, userId: string): AgMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: AgMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  // A bot leaves only by the owner's own button (removeBot).
  if (!target || target.bot) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): AgMatch | null {
  const m = matches.get(matchId);
  return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: AgPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): AgMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as AgPlayer).left) { playerMatch.delete(userId); return null; }
  p.socketId = socketId; p.connected = true; m.idleSince = null;
  return m;
}

export function disconnectSocket(socketId: string, now: number = Date.now()): string | null {
  for (const m of matches.values()) {
    const w = m.spectators.find(s => s.socketId === socketId);
    if (w) { leaveSpectator(m.id, w.userId); return m.id; }
    const p = m.players.find(x => x.socketId === socketId);
    if (!p) continue;
    if (m.status !== 'lobby') {
      p.connected = false; p.droppedAt = now;
      if (!real(m).some(h => h.connected)) m.idleSince = m.idleSince ?? now;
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
    if (real(m).some(h => h.connected)) { m.idleSince = null; continue; }
    m.idleSince = m.idleSince ?? now;
    if (now - m.idleSince >= IDLE_CLOSE_MS) { closeMatch(m); gone.push(m.id); }
  }
  return gone;
}

// ── Lists ───────────────────────────────────────────────────────────────────────

export interface AgListItem { id: string; code: string; hostName: string; playerCount: number; bots: number; maxPlayers: number; status: AgStatus; seasons: number }
const listItem = (m: AgMatch): AgListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status, seasons: m.settings.seasons,
});
export const listMatches = (): AgListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const activeMatches = (): AgMatch[] => [...matches.values()].filter(m => m.status === 'play');
export const allMatches = () => [...matches.values()];

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Done = { ok: true; match: AgMatch; mint?: { userId: string; ref: string; lord: string } | null } | { ok: false; error: string };
const no = (error: string): Done => ({ ok: false, error });
export const E = {
  noRoom: 'ოთახი ვერ მოიძებნა.', cannotJoin: 'ამ ოთახში ვერ შეხვალ.', stale: 'გვერდი განაახლე — თამაში ახალ ვერსიაზეა.',
  hostOnly: 'ამას მხოლოდ ჰოსტი აკეთებს.', started: 'თამაში უკვე დაიწყო.', notNow: 'ახლა ამის დრო არ არის.', notYou: 'ეს შენი საქმე არ არის.',
  minPlayers: `საჭიროა მინიმუმ ${MIN_PLAYERS} მოთამაშე.`, offline: 'ვიღაც კავშირს აღადგენს — დაელოდე.', badChoice: 'ასე არ შეიძლება.',
  cool: 'ცოტა მოიცადე.', gold: 'ამდენი ოქრო არ გაქვს.', low: 'ფასი უფრო მაღალი უნდა იყოს.', full: 'შენი მამული სავსეა.',
  sealAccounts: `ბეჭედს ${SEAL_ACCOUNTS} რეალური ანგარიში სჭირდება.`, closed: 'ოთახი დაიხურა.', test: 'სატესტო — ქოინი არ ირიცხება', closedRoom: 'დახურულ ოთახებში XP და ქულები არ აისახება.',
};

export function startBlock(m: AgMatch): string | null {
  const ps = humans(m);
  if (ps.length < MIN_PLAYERS) return E.minPlayers;
  if (ps.some(p => !p.connected)) return E.offline;
  return null;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnly);
  if (m.status !== 'lobby') return no(E.started);
  const s = (input ?? {}) as Partial<Record<keyof AgSettings, unknown>>;
  const next: AgSettings = { ...m.settings };
  if (s.seasons !== undefined) { if (!(SEASON_OPTIONS as readonly unknown[]).includes(s.seasons)) return no(E.badChoice); next.seasons = s.seasons as number; }
  if (s.theft !== undefined) { if (typeof s.theft !== 'boolean') return no(E.badChoice); next.theft = s.theft; }
  if (s.rebellion !== undefined) { if (typeof s.rebellion !== 'boolean') return no(E.badChoice); next.rebellion = s.rebellion; }
  if (s.events !== undefined) { if (typeof s.events !== 'boolean') return no(E.badChoice); next.events = s.events; }
  if (s.estates !== undefined) { if (s.estates !== 2 && s.estates !== 3) return no(E.badChoice); next.estates = s.estates; }
  if (s.challenges !== undefined) {
    if (!Array.isArray(s.challenges)) return no(E.badChoice);
    const list = CHALLENGE_TYPES.filter(t => (s.challenges as unknown[]).includes(t));
    if (!list.length) return no('ერთი გამოწვევა მაინც დატოვე.');
    next.challenges = list;
  }
  m.settings = next;
  return { ok: true, match: m };
}

/** 🤖 For the owner trying the game: ag.ts asks the database who he is before calling these three. */
export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m) return no(E.noRoom);
  const r = addBotSeat<AgPlayer>(m, 'lobby', 'ag', byUserId, b => ({ ...b, left: false, account: false, droppedAt: 0 }), rng);
  return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId: string, byUserId: string, botId: string): Done {
  const m = matches.get(matchId);
  return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.notNow);
}
export function setTestRole(matchId: string, byUserId: string, role: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnly);
  if (m.status !== 'lobby' || (role !== 'any' && role !== 'lord' && role !== 'peasant')) return no(E.badChoice);
  m.settings = { ...m.settings, testRole: role };
  return { ok: true, match: m };
}

export const estateCount = (players: number, wanted: 2 | 3): number => (players < DUO_MIN ? 1 : players >= TRIO_MIN ? wanted : 2);

// ── Small helpers ───────────────────────────────────────────────────────────────

const seatIn = (m: AgMatch, id: string | null | undefined): AgPlayer | undefined => (id ? m.players.find(p => p.userId === id) : undefined);
const here = (m: AgMatch, id: string | null | undefined): boolean => { const p = seatIn(m, id); return !!p && !p.left; };
const online = (m: AgMatch, id: string | null | undefined): boolean => { const p = seatIn(m, id); return !!p && !p.left && p.connected; };
const seated = (m: AgMatch): string[] => m.game!.order.filter(id => here(m, id));
const connected = (m: AgMatch): string[] => m.game!.order.filter(id => online(m, id));
export const estateOf = (g: Game, id: string): Estate | undefined => g.estates.find(e => e.lord === id || e.peasants.includes(id));
const lordOf = (g: Game, id: string): Estate | undefined => g.estates.find(e => e.lord === id);
const isPeasant = (g: Game, id: string): boolean => g.estates.some(e => e.peasants.includes(id)) || (!!g.auction && g.auction.queue.includes(id));
const peasantsHere = (m: AgMatch): string[] => m.game!.estates.flatMap(e => e.peasants).filter(id => here(m, id));
const shoutById = (id: unknown) => SHOUTS.find(x => x.id === id);
const replyById = (id: unknown) => REPLIES.find(x => x.id === id);
const nameOf = (g: Game, id: string): string => (g.estates.some(e => e.lord === id) ? `თავადი ${g.names[id] ?? '?'}` : `ხიხო ${g.names[id] ?? '?'}`);
function say(g: Game, kind: string, text: string, sound: { clip?: string; to?: string } = {}): void {
  g.feed.push({ n: ++g.feedN, kind, text, ...sound });
  if (g.feed.length > 8) g.feed.splice(0, g.feed.length - 8);
}
function anger(m: AgMatch, e: Estate, n: number): void { if (m.settings.rebellion) e.discontent = Math.min(100, e.discontent + n); }

function enter(m: AgMatch, phase: AgPhase, ms: number, now: number): void {
  m.phase = phase; m.deadline = now + ms; m.total = ms;
  const g = m.game!;
  g.stepNo++; g.phaseAt = now; g.cont.clear(); g.say = null; g.botAt = new Map(); g.botDone = new Set();
}

const newPerson = (): Person => ({ trait: null, sack: 0, earned: 0, produced: 0, marked: false, caught: 0, dozes: 0, spoke: 0, work: null, share: null, prize: 0, shout: null, task: null, catchUntil: 0, whimHits: 0 });

export function startMatch(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnly);
  if (m.status !== 'lobby') return no(E.started);
  const why = startBlock(m);
  if (why) return no(why);
  gameStarts(m);
  const order = shuffle(humans(m).map(p => p.userId));
  const count = estateCount(order.length, m.settings.estates);
  // Those who have not been a lord at this table yet go first.
  const ranked = [...order].sort((a, b) => Number(m.lords.has(a)) - Number(m.lords.has(b)));
  const bots = order.some(isTableBot);
  // Trying it with bots: the owner takes the side he asked for.
  if (bots && m.settings.testRole !== 'any') {
    ranked.splice(ranked.indexOf(byUserId), 1);
    if (m.settings.testRole === 'lord') ranked.unshift(byUserId); else ranked.push(byUserId);
  }
  const lords = ranked.slice(0, count);
  for (const l of lords) m.lords.add(l);
  if (order.every(id => m.lords.has(id))) m.lords = new Set(lords);
  const peasants = order.filter(id => !lords.includes(id));
  m.gameNo++;
  const traits = shuffle(Object.keys(TRAITS) as TraitId[]);
  const people: Record<string, Person> = {};
  for (const id of order) people[id] = newPerson();
  peasants.forEach((id, i) => { people[id]!.trait = traits[i % traits.length]!; });
  const estates: Estate[] = lords.map((lord, i) => ({
    id: i, lord, peasants: count === 1 ? [...peasants] : [], size: count === 1 ? peasants.length : 0, gold: START_GOLD, harvest: 0, discontent: 0,
    foreman: null, assigned: false, shoutUntil: 0, trickUntil: 0, whimUntil: 0, offer: some(SHOUTS.map(x => x.id), 3), search: null, trusted: false, bribes: {}, seasonBarn: 0, swapped: false,
  }));
  m.game = {
    bots, event: null, eventsUsed: new Set(), say: null, botAt: new Map(), botDone: new Set(),
    uid: randomBytes(8).toString('hex'), no: m.gameNo, season: 0, seasons: m.settings.seasons, seasonsPlayed: 0,
    names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])), order, people, estates,
    auction: count === 1 ? null : { queue: shuffle([...peasants]), at: 0, bid: 0, bidder: null, passed: new Set(), total: peasants.length, last: null },
    stageOrder: shuffle([...m.settings.challenges]), stage: null, whim: -1, usedWhims: new Set(), usedTasks: new Set(), taskOptions: [],
    penalties: [], penAt: 0, revolt: {}, swapDone: new Set(), cont: new Set(), feed: [], feedN: 0, shoutN: 0, workStart: 0, stones: [], stepNo: 0, phaseAt: now,
    seals: {}, thanks: [], thanksAt: 0, sealNote: null, aborted: false, winners: [], cunning: null, summary: null,
  };
  m.status = 'play';
  enter(m, 'roles', timing.roles, now);
  return { ok: true, match: m };
}

// ── The auction ─────────────────────────────────────────────────────────────────

/** May this estate still take a peasant? Sizes end at most one apart. */
export function hasRoom(g: Pick<Game, 'estates' | 'auction'>, e: Estate): boolean {
  const total = g.auction?.total ?? 0, n = g.estates.length;
  const low = Math.floor(total / n), extra = total % n;
  if (e.peasants.length < low) return true;
  return e.peasants.length === low && g.estates.filter(x => x.peasants.length > low).length < extra;
}

function give(m: AgMatch, peasant: string, e: Estate, price: number): void {
  const g = m.game!;
  e.peasants.push(peasant); e.size = e.peasants.length; e.gold = Math.max(0, e.gold - price);
  g.auction!.last = { peasant, estate: e.id, price };
  say(g, 'sold', price ? `🔨 ხიხო ${g.names[peasant]} — თავად ${g.names[e.lord]}-ს, ${price} ოქროდ!` : `🤝 ხიხო ${g.names[peasant]} უფასოდ ერგო თავად ${g.names[e.lord]}-ს.`);
}

/** The free way out: the smallest estate with room, then the one with most gold left. */
const needy = (g: Game): Estate => [...g.estates].filter(e => hasRoom(g, e)).sort((a, b) => a.peasants.length - b.peasants.length || b.gold - a.gold || a.id - b.id)[0] ?? g.estates[0]!;

function nextLot(m: AgMatch, now: number): void {
  const g = m.game!, a = g.auction!;
  for (;;) {
    const id = a.queue[a.at];
    if (id === undefined) return startSeason(m, now);
    if (!here(m, id)) { a.at++; continue; }
    const open = g.estates.filter(e => hasRoom(g, e) && here(m, e.lord));
    a.bid = 0; a.bidder = null; a.passed = new Set();
    // Only one estate can take anybody any more: nothing to bid over.
    if (open.length <= 1) { give(m, id, open[0] ?? needy(g), 0); a.at++; continue; }
    return enter(m, 'pitch', timing.pitch, now);
  }
}

function sell(m: AgMatch, now: number): void {
  const g = m.game!, a = g.auction!, id = a.queue[a.at]!;
  const winner = a.bidder === null ? null : g.estates[a.bidder]!;
  if (winner) give(m, id, winner, a.bid); else give(m, id, needy(g), 0);
  a.at++;
  enter(m, 'sold', timing.sold, now);
}

/** Everybody who could still bid has passed. */
function allPassed(m: AgMatch): boolean {
  const g = m.game!, a = g.auction!;
  return g.estates.every(e => e.id === a.bidder || a.passed.has(e.id) || !hasRoom(g, e) || !online(m, e.lord) || e.gold < Math.max(MIN_BID, a.bid + 1));
}

export function bid(matchId: string, userId: string, amount: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || (x.m.phase !== 'pitch' && x.m.phase !== 'bid')) return no(E.notNow);
  const { m, g } = x, a = g.auction!, e = lordOf(g, userId);
  if (!e) return no(E.notYou);
  if (!hasRoom(g, e)) return no(E.full);
  if (!Number.isInteger(amount) || (amount as number) < Math.max(MIN_BID, a.bid + 1)) return no(E.low);
  if ((amount as number) > e.gold) return no(E.gold);
  if (a.bidder === e.id) return no(E.notNow);
  a.bid = amount as number; a.bidder = e.id; a.passed.delete(e.id);
  if (m.phase === 'bid' && m.deadline - now < timing.bidTail) m.deadline = now + timing.bidTail;
  return { ok: true, match: m };
}

export function pass(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  if (!x || (x.m.phase !== 'pitch' && x.m.phase !== 'bid')) return no(E.notNow);
  const e = lordOf(x.g, userId);
  if (!e || x.g.auction!.bidder === e.id) return no(E.notYou);
  x.g.auction!.passed.add(e.id);
  return { ok: true, match: x.m };
}

// ── The season ──────────────────────────────────────────────────────────────────

export const workOf = (season: number): WorkKind => WORKS[(Math.max(1, season) - 1) % WORKS.length]!;

function dealTasks(m: AgMatch): void {
  const g = m.game!;
  for (const id of g.order) g.people[id]!.task = null;
  const who = some(seated(m), Math.max(1, Math.floor(seated(m).length / 3)));
  let free = TASKS.map((_, i) => i).filter(i => !g.usedTasks.has(i));
  if (free.length < who.length) { g.usedTasks.clear(); free = TASKS.map((_, i) => i); }
  const ids = some(free, who.length);
  who.forEach((id, i) => { g.people[id]!.task = { id: ids[i]!, claimed: false, caught: false }; g.usedTasks.add(ids[i]!); });
  const decoys = some(TASKS.map((_, i) => i).filter(i => !ids.includes(i)), Math.max(0, 6 - ids.length));
  g.taskOptions = shuffle([...ids, ...decoys]);
}

function startSeason(m: AgMatch, now: number): void {
  const g = m.game!;
  if (g.auction) {
    // Anybody left over (a lord gone mid-auction) goes to somebody.
    g.auction.queue = g.auction.queue.slice(0, g.auction.at);
    for (const e of g.estates) e.size = e.peasants.length;
  }
  g.season++;
  let whims = WHIMS.map((_, i) => i).filter(i => !g.usedWhims.has(i));
  if (!whims.length) { g.usedWhims.clear(); whims = WHIMS.map((_, i) => i); }
  g.whim = one(whims); g.usedWhims.add(g.whim);
  for (const e of g.estates) { e.foreman = null; e.assigned = false; e.search = null; e.trusted = false; e.bribes = {}; e.seasonBarn = 0; e.swapped = false; }
  for (const id of g.order) { const d = g.people[id]!; d.work = null; d.share = null; d.shout = null; d.whimHits = 0; }
  g.penalties = []; g.penAt = 0; g.revolt = {}; g.swapDone = new Set(); g.stage = null; g.summary = null; g.event = null;
  dealTasks(m);
  enter(m, 'assign', timing.assign, now);
}

export function foreman(matchId: string, userId: string, peasant: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'assign') return no(E.notNow);
  const e = lordOf(x.g, userId);
  if (!e || typeof peasant !== 'string' || !e.peasants.includes(peasant) || !here(x.m, peasant)) return no(E.badChoice);
  e.foreman = peasant; e.assigned = true;
  return { ok: true, match: x.m };
}

/** Always at least three ripe bunches to pick. */
function keepRipe(g: boolean[]): boolean[] {
  for (let i = Math.floor(rng() * g.length); g.filter(Boolean).length < 3; i = (i + 2) % g.length) g[i] = true;
  return g;
}
const ripeGrid = (): boolean[] => keepRipe(Array.from({ length: 9 }, () => rng() < 0.45));

function newWork(m: AgMatch, id: string): Work {
  const g = m.game!, trait = g.people[id]!.trait;
  const n = trait === 'sleepy' ? 2 : trait === 'watchful' ? (rng() < 0.15 ? 1 : 0) : rng() < 0.65 ? 1 : 0;
  // Spread over the middle of the work, apart from one another.
  const dozeAt = Array.from({ length: n }, (_, i) => Math.floor(timing.work * (n === 2 ? 0.12 + i * 0.42 + rng() * 0.2 : 0.15 + rng() * 0.55)));
  const natural = g.estates.length === 1 && rng() < 0.7 ? { at: Math.floor(timing.work * (0.25 + rng() * 0.5)), kind: one(TRICKS) } : null;
  return { units: 0, taps: 0, lastT: -10_000, recent: [], heat: 0, stunUntil: 0, kicks: 0, dozeAt, dozing: null, boostUntil: 0, dozes: 0, trick: null, natural, hit: new Set(), grid: ripeGrid(), good: 0, flash: null };
}

function startWork(m: AgMatch, now: number): void {
  const g = m.game!;
  for (const id of peasantsHere(m)) g.people[id]!.work = newWork(m, id);
  const beats = Math.floor(timing.work / BEAT_MS);
  g.stones = [];
  for (let k = 3; k <= beats; k++) if (rng() < 0.2 && !g.stones.includes(k - 1)) g.stones.push(k);
  g.workStart = now;
  enter(m, 'work', timing.work, now);
}

const startTrick = (m: AgMatch, id: string, kind: TrickKind, by: string | null, now: number): void => {
  const d = m.game!.people[id]!;
  if (!d.work) return;
  d.work.trick = { kind, by, shoo: kind === 'goat' ? 3 : 0, until: now + timing[kind] * (d.trait === 'stubborn' ? 0.5 : 1) };
};

export function trick(matchId: string, userId: string, peasant: unknown, kind: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'work') return no(E.notNow);
  const mine = lordOf(x.g, userId);
  const target = typeof peasant === 'string' ? x.g.estates.find(e => e.peasants.includes(peasant)) : undefined;
  if (!mine || !target || target === mine || !TRICKS.includes(kind as TrickKind) || !x.g.people[peasant as string]?.work) return no(E.notYou);
  if (now < mine.trickUntil) return no(E.cool);
  mine.trickUntil = now + timing.trickCool;
  startTrick(x.m, peasant as string, kind as TrickKind, userId, now);
  const what = kind === 'wasps' ? '🐝 კრაზანები შეუსია' : kind === 'goat' ? '🐐 თხა შეუგდო' : '🌫 ნისლი მოუვლინა';
  say(x.g, 'trick', `თავადმა ${x.g.names[userId]} ${what} ხიხო ${x.g.names[peasant as string]}-ს!`, { clip: kind === 'wasps' ? 'sfx_wasps' : kind === 'goat' ? 'sfx_goat' : undefined });
  return { ok: true, match: x.m };
}

export function shoo(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  const w = x?.g.people[userId]?.work;
  if (!x || x.m.phase !== 'work' || !w?.trick || w.trick.kind !== 'goat') return no(E.notNow);
  if (--w.trick.shoo <= 0) w.trick = null;
  x.m.dirty = true;
  return { ok: true, match: x.m };
}

/** What the worker's own phone is told about his work (also the answer to every tap). */
function workView(m: AgMatch, id: string, now: number) {
  const g = m.game!, w = g.people[id]?.work;
  if (!w) return null;
  return {
    units: Math.round(w.units), taps: w.taps, stunned: Math.max(0, w.stunUntil - now), kicks: w.kicks, dozing: w.dozing !== null, flash: w.flash,
    trick: w.trick && w.trick.until > now ? { kind: w.trick.kind, left: w.trick.until - now, shoo: w.trick.shoo } : null,
    grid: [...w.grid], elapsed: Math.max(0, now - g.workStart), stones: [...g.stones], hit: [...w.hit].slice(-4),
  };
}
export type AgWorkView = NonNullable<ReturnType<typeof workView>>;

/** One tap. The server alone counts: the phone says when (from the start of the work) and, among the vines, which. */
export function tap(matchId: string, userId: string, data: { t?: unknown; cell?: unknown }, now: number = Date.now()): { ok: true; work: AgWorkView } | { ok: false; error: string } {
  const x = playing(matchId, userId);
  const d = x?.g.people[userId];
  const w = d?.work;
  if (!x || x.m.phase !== 'work' || !d || !w || !isPeasant(x.g, userId)) return { ok: false, error: E.notNow };
  const done = () => ({ ok: true as const, work: workView(x.m, userId, now)! });
  w.flash = null;
  if (w.dozing !== null || now < w.stunUntil || (w.trick?.kind === 'goat' && w.trick.until > now)) return done();
  // A flood is not work, whatever clock it claims.
  w.recent = w.recent.filter(a => now - a < 1000);
  if (w.recent.length >= 12) return done();
  w.recent.push(now);
  const elapsed = now - x.g.workStart;
  const claimed = typeof data.t === 'number' && Number.isFinite(data.t) ? data.t : elapsed;
  const t = Math.abs(claimed - elapsed) <= 1500 ? claimed : elapsed;
  const dt = t - w.lastT;
  if (dt < (d.trait === 'quick' ? 80 : 100)) return done();
  w.lastT = t; w.taps++;
  x.m.dirty = true;
  const kind = workOf(x.g.season), easy = d.trait === 'light';
  let gain = 0;
  const hurt = (units: number, stun: number, flash: string) => { w.units = Math.max(0, w.units - units); w.stunUntil = now + stun; w.flash = flash; };
  if (kind === 'milk') {
    w.heat = dt < (d.trait === 'quick' ? 150 : 210) ? w.heat + 1 : Math.max(0, w.heat - 1);
    if (w.heat >= 3 && !easy) { w.heat = 0; w.kicks++; hurt(3, 2500, 'kick'); } else gain = 1;
  } else if (kind === 'hoe') {
    const k = Math.round(t / BEAT_MS), err = Math.abs(t - k * BEAT_MS);
    if (k >= 1 && !w.hit.has(k)) {
      w.hit.add(k);
      if (x.g.stones.includes(k)) { if (!easy) hurt(2, 900, 'stone'); }
      else if (err <= (easy ? 260 : 180)) { gain = 3; w.flash = 'perfect'; }
      else if (err <= (easy ? 420 : 320)) { gain = 2; w.flash = 'good'; }
      else w.flash = 'miss';
    }
  } else {
    const cell = data.cell;
    if (!Number.isInteger(cell) || (cell as number) < 0 || (cell as number) > 8) return done();
    if (w.grid[cell as number]) gain = 2; else if (!easy) hurt(1, 600, 'sour');
    w.grid[cell as number] = rng() < 0.45;
    keepRipe(w.grid);
  }
  if (gain > 0) {
    const e = estateOf(x.g, userId)!;
    w.good++;
    if (d.trait === 'strong') gain *= 1.2;
    if (e.foreman === userId) gain *= 1.25;
    if (d.trait === 'lucky' && w.good % 5 === 0) gain *= 2;
    if (now < w.boostUntil) gain *= 1.5;
    if (w.trick && w.trick.until > now) gain *= w.trick.kind === 'wasps' ? 0.5 : 0.8;
    w.units += gain;
  }
  return done();
}

/** Dozing, waking and the things that wander into the field. */
function workTick(m: AgMatch, now: number): boolean {
  const g = m.game!, elapsed = now - g.workStart;
  let changed = false;
  for (const id of peasantsHere(m)) {
    const w = g.people[id]?.work;
    if (!w) continue;
    if (w.dozing !== null && now - w.dozing >= timing.doze) { w.dozing = null; changed = true; }
    if (w.dozing === null && w.dozeAt.length && elapsed >= w.dozeAt[0]!) {
      w.dozeAt.shift(); w.dozing = now; w.dozes++; g.people[id]!.dozes++; changed = true;
    }
    if (w.natural && elapsed >= w.natural.at) {
      const kind = w.natural.kind;
      startTrick(m, id, kind, null, now); w.natural = null; changed = true;
      say(g, 'trick', kind === 'goat' ? `🐐 თხა შევიდა ხიხო ${g.names[id]}-ის ყანაში!` : kind === 'wasps' ? `🐝 კრაზანები დაესია ხიხო ${g.names[id]}-ს!` : `🌫 ხიხო ${g.names[id]} ნისლმა შთანთქა!`, { clip: kind === 'wasps' ? 'sfx_wasps' : kind === 'goat' ? 'sfx_goat' : undefined });
    }
    if (w.trick && now >= w.trick.until) { w.trick = null; changed = true; }
  }
  return changed;
}

function endWork(m: AgMatch, now: number): void {
  const g = m.game!;
  const workers = peasantsHere(m).filter(id => g.people[id]!.work);
  // A season counts as played only if its work really ran and somebody worked (a seal hangs on it).
  if (now - g.workStart >= timing.work / 2 && workers.some(id => g.people[id]!.work!.taps > 0)) g.seasonsPlayed++;
  for (const id of workers) g.people[id]!.produced += Math.round(g.people[id]!.work!.units);
  if (m.settings.events) return startEvent(m, now);
  afterWork(m, now);
}

function afterWork(m: AgMatch, now: number): void {
  const g = m.game!;
  if (!m.settings.theft) {
    for (const e of g.estates) {
      for (const id of e.peasants) { const w = g.people[id]?.work; if (w) e.seasonBarn += Math.round(w.units); }
      e.harvest += e.seasonBarn;
    }
    return afterReport(m, now);
  }
  enter(m, 'share', timing.share, now);
}

// ── Things that happen to everybody ─────────────────────────────────────────────

const membersOf = (m: AgMatch, e: Estate): string[] => [e.lord, ...e.peasants].filter(id => online(m, id));

function startEvent(m: AgMatch, now: number): void {
  const g = m.game!;
  let free = EVENTS.filter(k => !g.eventsUsed.has(k));
  if (!free.length) { g.eventsUsed.clear(); free = [...EVENTS]; }
  const kind = one(free);
  g.eventsUsed.add(kind);
  const goal: Record<number, number> = {}, count: Record<number, number> = {};
  for (const e of g.estates) {
    const n = Math.max(1, membersOf(m, e).length);
    count[e.id] = 0;
    goal[e.id] = kind === 'king' ? Math.ceil(n * 2 / 3) : kind === 'fox' ? n * 6 : n * 22;
  }
  g.event = { kind, seed: Math.floor(rng() * 6), startAt: now, arriveAt: Math.floor(timing.event * (0.25 + rng() * 0.3)), count, goal, mine: {}, last: {}, result: null };
  enter(m, 'event', timing.event, now);
  say(g, 'event', EVENT_CALL[kind], { clip: kind === 'fox' ? 'sfx_fox' : kind === 'king' ? 'sfx_king' : 'sfx_alarm' });
}
export const EVENT_CALL: Record<EventKind, string> = { king: '👑 მეფე მობრძანდება!', hail: '🌨 სეტყვა მოდის!', fox: '🦊 მელა საქათმეში!', fire: '🔥 ძნას ცეცხლი მოეკიდა!' };

/** One act in the event: a bow, a cover over the harvest, a shout at the fox's hole, a bucket of water. */
export function eventTap(matchId: string, userId: string, data: { t?: unknown; cell?: unknown }, now: number = Date.now()): { ok: true; mine: number; flash: 'hit' | 'early' | 'miss' } | { ok: false; error: string } {
  const x = playing(matchId, userId);
  const ev = x?.g.event, e = x ? estateOf(x.g, userId) : undefined;
  if (!x || !ev || !e || x.m.phase !== 'event') return { ok: false, error: E.notNow };
  const elapsed = now - ev.startAt;
  const claimed = typeof data.t === 'number' && Number.isFinite(data.t) ? data.t : elapsed;
  const t = Math.abs(claimed - elapsed) <= 1500 ? claimed : elapsed;
  const done = (flash: 'hit' | 'early' | 'miss') => ({ ok: true as const, mine: ev.mine[userId] ?? 0, flash });
  const add = () => { ev.mine[userId] = (ev.mine[userId] ?? 0) + 1; ev.count[e.id] = (ev.count[e.id] ?? 0) + 1; x.m.dirty = true; return done('hit'); };
  if (ev.kind === 'king') {
    // One bow, and only once he is in; an early one is lost.
    if (ev.last[userId] !== undefined) return done('miss');
    ev.last[userId] = t;
    if (t < ev.arriveAt) return done('early');
    return t <= ev.arriveAt + timing.kingWindow ? add() : done('miss');
  }
  if (ev.kind === 'fox') {
    const turn = Math.floor(Math.max(0, t) / FOX_MS);
    if (ev.last[userId] === turn || data.cell !== foxAt(ev.seed, t)) return done('miss');
    ev.last[userId] = turn;
    return add();
  }
  if (now - (ev.last[userId] ?? 0) < 120) return done('miss');
  ev.last[userId] = now;
  return add();
}

function endEvent(m: AgMatch, now: number): void {
  const g = m.game!, ev = g.event!;
  ev.result = g.estates.map(e => {
    const ok = (ev.count[e.id] ?? 0) >= (ev.goal[e.id] ?? 1);
    const points = ok ? EVENT_WIN : -Math.min(EVENT_LOSS, e.harvest);
    e.harvest += points;
    return { estate: e.id, ok, points };
  });
  enter(m, 'aftermath', timing.aftermath, now);
}

// ── What a bot does that no button does ─────────────────────────────────────────

/** A bot's labour, counted the way a person's taps are: nothing while he sleeps, is stunned or has the goat. */
export function botWork(m: AgMatch, id: string, units: number, now: number): void {
  const g = m.game, d = g?.people[id], w = d?.work;
  if (!g || !d || !w || m.phase !== 'work' || w.dozing !== null || now < w.stunUntil || (w.trick?.kind === 'goat' && w.trick.until > now)) return;
  let gain = units;
  const e = estateOf(g, id);
  if (d.trait === 'strong') gain *= 1.2;
  if (e?.foreman === id) gain *= 1.25;
  if (now < w.boostUntil) gain *= 1.5;
  if (w.trick && w.trick.until > now) gain *= w.trick.kind === 'wasps' ? 0.5 : 0.8;
  w.units += gain; w.taps++; m.dirty = true;
}
/** A bot has no voice: his words appear in a bubble. */
export function botSay(m: AgMatch, id: string, text: string, clip?: string): void {
  const g = m.game;
  if (!g) return;
  g.say = { n: g.feedN + 1, who: id, text };
  say(g, 'say', `💬 ${nameOf(g, id)}: ${text}`, clip ? { clip } : {});
}

export const SHARES = [0, 0.25, 0.5] as const;
export function share(matchId: string, userId: string, choice: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'share' || !x.g.people[userId]?.work) return no(E.notNow);
  if (choice !== 0 && choice !== 1 && choice !== 2) return no(E.badChoice);
  x.g.people[userId]!.share = choice;
  return { ok: true, match: x.m };
}

function endShare(m: AgMatch, now: number): void {
  const g = m.game!;
  for (const e of g.estates) {
    for (const id of e.peasants) {
      const d = g.people[id]!;
      if (!d.work) continue;
      const units = Math.round(d.work.units);
      // Somebody who walked out left the lot in the barn.
      const kept = here(m, id) ? Math.round(units * SHARES[d.share ?? 0]!) : 0;
      d.sack += kept;
      e.seasonBarn += units - kept;
    }
    e.harvest += e.seasonBarn;
  }
  enter(m, 'report', timing.report, now);
}

// ── The report: searches, bribes, penalties ─────────────────────────────────────

const lordBusy = (e: Estate): boolean => !e.search && !e.trusted;

export function search(matchId: string, userId: string, peasant: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'report') return no(E.notNow);
  const { m, g } = x, e = lordOf(g, userId);
  if (!e || !lordBusy(e)) return no(E.notNow);
  if (typeof peasant !== 'string' || !e.peasants.includes(peasant) || !here(m, peasant)) return no(E.badChoice);
  if (e.bribes[peasant]?.status === 'yes') return no('ქრთამი აიღე — მას ვეღარ გაჩხრეკ.');
  const d = g.people[peasant]!;
  if (d.sack > 0) {
    const found = d.trait === 'sneaky' ? Math.ceil(d.sack / 2) : d.sack;
    d.sack -= found; d.marked = true; d.caught++;
    e.harvest += found; e.seasonBarn += found;
    e.search = { peasant, caught: true, found };
    say(g, 'caught', `🚨 თავადმა ${g.names[userId]} ხიხო ${g.names[peasant]} დაიჭირა — ${found} კალათი ბეღელს დაუბრუნდა!`);
  } else {
    e.search = { peasant, caught: false, found: 0 };
    anger(m, e, 35);
    g.penalties.push({ kind: 'search', lord: userId, peasant, estate: e.id, options: some(CHALLENGES.map((_, i) => i), 3), chosen: null });
    say(g, 'honest', `😇 ხიხო ${g.names[peasant]} სუფთა აღმოჩნდა! თავადს გამოწვევა ელის.`);
  }
  const offer = e.bribes[peasant];
  if (offer?.status === 'offer') offer.status = 'no';
  return { ok: true, match: m };
}

export function trust(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'report') return no(E.notNow);
  const e = lordOf(x.g, userId);
  if (!e || !lordBusy(e)) return no(E.notNow);
  e.trusted = true;
  return { ok: true, match: x.m };
}

export const BRIBES = [5, 10, 20] as const;
export function bribe(matchId: string, userId: string, amount: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'report') return no(E.notNow);
  const e = x.g.estates.find(q => q.peasants.includes(userId));
  if (!e || !lordBusy(e) || e.bribes[userId]) return no(E.notNow);
  if (!(BRIBES as readonly unknown[]).includes(amount) || (amount as number) > x.g.people[userId]!.sack) return no(E.badChoice);
  e.bribes[userId] = { amount: amount as number, status: 'offer' };
  return { ok: true, match: x.m };
}

export function bribeAnswer(matchId: string, userId: string, peasant: unknown, accept: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'report') return no(E.notNow);
  const e = lordOf(x.g, userId);
  const b = e && typeof peasant === 'string' ? e.bribes[peasant] : undefined;
  if (!e || !b || b.status !== 'offer' || typeof accept !== 'boolean') return no(E.notNow);
  const d = x.g.people[peasant as string]!;
  if (accept && d.sack >= b.amount) {
    b.status = 'yes'; d.sack -= b.amount; x.g.people[userId]!.earned += b.amount;
  } else b.status = 'no';
  return { ok: true, match: x.m };
}

/** Penalties one by one (those whose lord is gone are dropped), then whatever comes after the report. */
function nextPenalty(m: AgMatch, now: number): void {
  const g = m.game!;
  for (;;) {
    const p = g.penalties[g.penAt];
    if (!p) return afterReport(m, now);
    if (!here(m, p.lord) || (p.peasant && !here(m, p.peasant))) { g.penAt++; continue; }
    return enter(m, 'penalty', timing.penalty, now);
  }
}

export function pickChallenge(matchId: string, userId: string, i: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || (x.m.phase !== 'penalty' && x.m.phase !== 'swap')) return no(E.notNow);
  const p = x.m.phase === 'penalty' ? x.g.penalties[x.g.penAt] : x.g.penalties.find(q => q.kind === 'revolt' && x.g.estates[q.estate]!.peasants.includes(userId));
  if (!p || p.chosen !== null) return no(E.notNow);
  if (x.m.phase === 'penalty' && p.peasant !== userId) return no(E.notYou);
  if (typeof i !== 'number' || !p.options.includes(i)) return no(E.badChoice);
  p.chosen = i;
  return { ok: true, match: x.m };
}

/** «შესრულდა»: the peasant (or, in a rebellion, the peasants) lets the lord go. */
export function challengeDone(matchId: string, userId: string, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x) return no(E.notNow);
  const { m, g } = x;
  if (m.phase === 'penalty') {
    const p = g.penalties[g.penAt]!;
    if (userId !== p.peasant && userId !== p.lord) return no(E.notYou);
    g.penAt++; nextPenalty(m, now);
  } else if (m.phase === 'swap') {
    const e = g.estates.find(q => q.swapped && q.peasants.includes(userId));
    if (!e) return no(E.notYou);
    g.swapDone.add(e.id);
  } else return no(E.notNow);
  return { ok: true, match: m };
}

// ── Rebellion ───────────────────────────────────────────────────────────────────

const angry = (m: AgMatch): Estate[] => m.settings.rebellion ? m.game!.estates.filter(e => e.discontent >= 100 && here(m, e.lord) && e.peasants.some(id => online(m, id))) : [];

function afterReport(m: AgMatch, now: number): void {
  if (angry(m).length) { m.game!.revolt = {}; return enter(m, 'revolt', timing.revolt, now); }
  startStage(m, now);
}

export function revoltVote(matchId: string, userId: string, yes: unknown): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'revolt' || typeof yes !== 'boolean') return no(E.notNow);
  if (!angry(x.m).some(e => e.peasants.includes(userId))) return no(E.notYou);
  x.g.revolt[userId] = yes;
  return { ok: true, match: x.m };
}

function endRevolt(m: AgMatch, now: number): void {
  const g = m.game!;
  let any = false;
  for (const e of angry(m)) {
    const votes = e.peasants.map(id => g.revolt[id]).filter(v => v !== undefined);
    const yes = votes.filter(Boolean).length;
    if (yes * 2 > votes.length) {
      e.swapped = true; e.discontent = 0; any = true;
      g.penalties.push({ kind: 'revolt', lord: e.lord, peasant: null, estate: e.id, options: some(CHALLENGES.map((_, i) => i), 3), chosen: null });
      say(g, 'revolt', `🔥 აჯანყება! თავადი ${g.names[e.lord]} ერთი წუთით გლეხია!`);
    } else { e.discontent = 50; say(g, 'revolt', '🤫 აჯანყება ჩაიშალა.'); }
  }
  if (any) { g.swapDone = new Set(); return enter(m, 'swap', timing.swap, now); }
  startStage(m, now);
}

// ── Shouts, replies, the whim and secret tasks ──────────────────────────────────

const SHOUT_PHASES: ReadonlySet<AgPhase> = new Set(['assign', 'ready', 'work', 'share', 'report']);
const TALK_PHASES: ReadonlySet<AgPhase> = new Set(['assign', 'ready', 'work', 'share', 'report', 'penalty', 'revolt', 'swap', 'intro', 'speak', 'vote', 'verdict', 'season', 'event', 'aftermath']);

/** A lord shouts at his own peasant (in a rebellion's swap: the peasants at their lord). */
export function shout(matchId: string, userId: string, target: unknown, phrase: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  const words = shoutById(phrase);
  if (!x || typeof target !== 'string' || !words) return no(E.notNow);
  const { m, g } = x, d = g.people[target];
  if (!d || !here(m, target)) return no(E.badChoice);
  const hail = () => { d.shout = { n: ++g.shoutN, from: userId, id: words.id, at: now, replied: false }; };
  if (m.phase === 'swap') {
    const e = g.estates.find(q => q.swapped && q.lord === target && q.peasants.includes(userId));
    if (!e) return no(E.notYou);
    if (d.shout && now - d.shout.at < 2500) return no(E.cool);
    hail();
    say(g, 'shout', `📣 ხიხო ${g.names[userId]} თავად ${g.names[target]}-ს: „${words.text}“`, { clip: words.id, to: target });
    return { ok: true, match: m };
  }
  if (!SHOUT_PHASES.has(m.phase)) return no(E.notNow);
  const e = lordOf(g, userId);
  if (!e || !e.peasants.includes(target)) return no(E.notYou);
  const dozing = m.phase === 'work' && d.work?.dozing !== null && d.work?.dozing !== undefined;
  if (dozing) {
    d.work!.dozing = null;
    if (d.trait === 'sleepy') d.work!.boostUntil = now + timing.boost;
  } else {
    if (now < e.shoutUntil) return no(E.cool);
    e.shoutUntil = now + timing.shoutCool;
    anger(m, e, 8);
  }
  hail();
  e.offer = some(SHOUTS.map(k => k.id).filter(k => k !== words.id), 3);
  say(g, 'shout', `📣 თავადი ${g.names[userId]} ხიხო ${g.names[target]}-ს: „${words.text}“`, { clip: words.id, to: target });
  return { ok: true, match: m };
}

export function reply(matchId: string, userId: string, phrase: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  const d = x?.g.people[userId];
  const words = replyById(phrase);
  if (!x || !d?.shout || d.shout.replied || now - d.shout.at > timing.replyFor || !words) return no(E.notNow);
  d.shout.replied = true;
  say(x.g, 'reply', `🗨 ${nameOf(x.g, userId)}: „${words.text}“`, { clip: words.id, to: d.shout.from });
  return { ok: true, match: x.m };
}

export function violation(matchId: string, userId: string, target: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || !TALK_PHASES.has(x.m.phase) || x.g.whim < 0) return no(E.notNow);
  const { m, g } = x, mine = lordOf(g, userId);
  const theirs = typeof target === 'string' ? g.estates.find(e => e.peasants.includes(target)) : undefined;
  if (!mine || !theirs || !here(m, target as string)) return no(E.notYou);
  if (now < mine.whimUntil) return no(E.cool);
  const d = g.people[target as string]!;
  if (d.whimHits >= 2) return no('ამ სეზონში საკმარისად დაისაჯა.');
  mine.whimUntil = now + timing.whimCool;
  d.whimHits++;
  theirs.harvest = Math.max(0, theirs.harvest - WHIM_FINE);
  if (theirs === mine) anger(m, mine, 8);
  say(g, 'whim', `☝️ ხიხო ${g.names[target as string]} ახირების დარღვევაზე დაიჭირეს (−${WHIM_FINE})!`);
  return { ok: true, match: m };
}

export function claimTask(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  const task = x?.g.people[userId]?.task;
  if (!x || !task || task.claimed || task.caught || !TALK_PHASES.has(x.m.phase)) return no(E.notNow);
  task.claimed = true;
  return { ok: true, match: x.m };
}

/** «დავიჭირე!»: who, and which task. Wrong either way costs the catcher's estate. */
export function catchTask(matchId: string, userId: string, suspect: unknown, taskId: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || !TALK_PHASES.has(x.m.phase) || x.g.season < 1) return no(E.notNow);
  const { m, g } = x;
  if (typeof suspect !== 'string' || suspect === userId || !here(m, suspect) || !g.people[suspect] || !g.taskOptions.includes(taskId as number)) return no(E.badChoice);
  const me = g.people[userId]!;
  if (now < me.catchUntil) return no(E.cool);
  const task = g.people[suspect]!.task, e = estateOf(g, userId);
  me.catchUntil = now + timing.catchCool;
  if (task && task.id === taskId && !task.caught) {
    task.caught = true; me.earned += CATCH_BONUS;
    if (e) e.harvest += CATCH_BONUS;
    say(g, 'catch', `🕵️ ${nameOf(g, userId)}-მა ${nameOf(g, suspect)} დაიჭირა: ${TASKS[task.id]}!`);
  } else {
    if (e) e.harvest = Math.max(0, e.harvest - WRONG_CATCH);
    say(g, 'catch', `🙈 ${nameOf(g, userId)}-მა ტყუილად დაიყვირა „დავიჭირე!“ (−${WRONG_CATCH})`);
  }
  return { ok: true, match: m };
}

// ── The stage ───────────────────────────────────────────────────────────────────

/** Fewest turns first. */
const speakerPool = (m: AgMatch): string[] => {
  const g = m.game!;
  return shuffle(peasantsHere(m).filter(id => online(m, id))).sort((a, b) => g.people[a]!.spoke - g.people[b]!.spoke);
};

function startStage(m: AgMatch, now: number): void {
  const g = m.game!;
  let type = g.stageOrder[(g.season - 1) % g.stageOrder.length];
  const pool = speakerPool(m);
  if (!type || !pool.length) return seasonEnd(m, now);
  let speakers = [pool[0]!];
  if (type === 'shairoba') {
    const first = pool[0]!, home = estateOf(g, first);
    const rival = pool.find(id => id !== first && (g.estates.length === 1 || estateOf(g, id) !== home));
    if (rival) speakers = [first, rival]; else type = 'excuse';
  }
  if (type === 'excuse') speakers = [[...pool].sort((a, b) => g.people[b]!.dozes - g.people[a]!.dozes || g.people[a]!.spoke - g.people[b]!.spoke)[0]!];
  // Nobody to guess it: a toast instead.
  if (type === 'animal' && !estateOf(g, speakers[0]!)) type = 'toast';
  for (const id of speakers) g.people[id]!.spoke++;
  const animal = type === 'animal' ? one(ANIMALS) : null;
  g.stage = {
    type, speakers, at: 0, votes: {}, result: null,
    words: type === 'toast' ? some(TOAST_WORDS, 3) : [],
    theme: type === 'shairoba' ? one(SHAIRI_THEMES) : null,
    animal, options: animal ? shuffle([animal, ...some(ANIMALS.filter(a => a !== animal), 3)]) : [],
    hint: type === 'excuse' ? one(EXCUSE_HINTS) : null,
  };
  enter(m, 'intro', timing.intro, now);
}

/** May this viewer vote now, and on whom. Never on himself; never on his own estate where there is a rival (the animal is the other way round). */
export function mayVoteFor(m: AgMatch, voter: string, speaker: string): boolean {
  const g = m.game!, s = g.stage!;
  if (voter === speaker || s.speakers.includes(voter)) return false;
  const player = g.order.includes(voter) && here(m, voter);
  if (!player && visibleWatchers(m.spectators.filter(w => w.userId === voter)).length === 0) return false;
  const mine = player ? estateOf(g, voter) : undefined, theirs = estateOf(g, speaker);
  if (s.type === 'animal') return g.estates.length === 1 ? true : !!mine && mine === theirs;
  return !(g.estates.length > 1 && mine && mine === theirs);
}
const voters = (m: AgMatch): string[] => [...connected(m), ...m.spectators.filter(w => w.connected && !m.game!.order.includes(w.userId)).map(w => w.userId)]
  .filter(v => m.game!.stage!.speakers.some(s => mayVoteFor(m, v, s)));

export function stageVote(matchId: string, userId: string, choice: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game?.stage || m.phase !== 'vote' || typeof choice !== 'string') return no(E.notNow);
  const s = m.game.stage;
  if (s.votes[userId] !== undefined) return no(E.notNow);
  if (!s.speakers.some(p => mayVoteFor(m, userId, p))) return no(E.notYou);
  if (s.type === 'shairoba') { if (choice !== 'none' && (!s.speakers.includes(choice) || !mayVoteFor(m, userId, choice))) return no(E.badChoice); }
  else if (s.type === 'animal') { if (!s.options.includes(choice)) return no(E.badChoice); }
  else if (choice !== 'yes' && choice !== 'no') return no(E.badChoice);
  s.votes[userId] = choice;
  return { ok: true, match: m };
}

export function speakDone(matchId: string, userId: string, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'speak') return no(E.notNow);
  if (x.g.stage!.speakers[x.g.stage!.at] !== userId) return no(E.notYou);
  nextSpeaker(x.m, now);
  return { ok: true, match: x.m };
}

function speak(m: AgMatch, now: number): void {
  const s = m.game!.stage!;
  while (s.at < s.speakers.length && !here(m, s.speakers[s.at])) s.at++;
  if (s.at >= s.speakers.length) return enter(m, 'vote', timing.vote, now);
  enter(m, 'speak', s.type === 'toast' ? timing.speak * 1.25 : timing.speak, now);
}
function nextSpeaker(m: AgMatch, now: number): void { m.game!.stage!.at++; speak(m, now); }

function closeVote(m: AgMatch, now: number): void {
  const g = m.game!, s = g.stage!;
  const tally: Record<string, number> = {};
  for (const v of Object.values(s.votes)) tally[v] = (tally[v] ?? 0) + 1;
  const bonus: Array<{ estate: number; points: number }> = [];
  const award = (speaker: string, points: number) => { const e = estateOf(g, speaker); if (e) { e.harvest += points; bonus.push({ estate: e.id, points }); g.people[speaker]!.earned += points; } };
  let winners: string[] = [], passed = false;
  if (s.type === 'shairoba') {
    // A share of those who could have voted for him, so a bigger estate is not louder.
    const rate = (id: string) => { const able = voters(m).filter(v => mayVoteFor(m, v, id)).length; return (tally[id] ?? 0) / Math.max(1, able, tally[id] ?? 0); };
    const best = Math.max(...s.speakers.map(rate));
    winners = best > 0 ? s.speakers.filter(id => rate(id) === best) : [];
    for (const id of winners) award(id, winners.length > 1 ? STAGE_BONUS / 2 : STAGE_BONUS);
    passed = winners.length > 0;
  } else {
    const speaker = s.speakers[0]!;
    if (s.type === 'animal') {
      const right = tally[s.animal!] ?? 0, all = Object.keys(s.votes).length;
      passed = right > 0 && right * 2 >= all;
    } else passed = (tally.yes ?? 0) > 0 && (tally.yes ?? 0) >= (tally.no ?? 0);
    if (passed && here(m, speaker)) { winners = [speaker]; award(speaker, STAGE_BONUS); }
  }
  s.result = { winners, passed, tally, bonus };
  enter(m, 'verdict', timing.verdict, now);
}

// ── The season's end and the game's ─────────────────────────────────────────────

function seasonEnd(m: AgMatch, now: number): void {
  const g = m.game!;
  const tasks: NonNullable<Game['summary']>['tasks'] = [];
  for (const id of g.order) {
    const d = g.people[id]!;
    if (!d.task) continue;
    const ok = d.task.claimed && !d.task.caught && here(m, id);
    if (ok) { d.earned += TASK_BONUS; const e = estateOf(g, id); if (e) e.harvest += TASK_BONUS; }
    tasks.push({ who: id, task: TASKS[d.task.id]!, ok });
    d.task = null;
  }
  g.summary = {
    barns: g.estates.map(e => ({ estate: e.id, gained: e.seasonBarn })), tasks,
    dozed: peasantsHere(m).filter(id => (g.people[id]!.work?.dozes ?? 0) > 0),
    caught: g.estates.filter(e => e.search?.caught).map(e => e.search!.peasant),
  };
  g.stage = null; g.taskOptions = [];
  enter(m, 'season', timing.season, now);
}

/** Estates of different sizes are compared as if they were the same size. */
export function scoreOf(g: Pick<Game, 'estates' | 'auction'>, e: Estate): number {
  const max = Math.max(1, ...g.estates.map(x => x.size));
  const leftover = g.auction ? Math.floor(e.gold / 20) : 0;
  return Math.round(e.harvest * max / Math.max(1, e.size)) + leftover;
}
export const quotaOf = (g: Pick<Game, 'estates' | 'seasons'>): number | null => (g.estates.length === 1 ? Math.max(1, g.estates[0]!.size) * g.seasons * QUOTA_PER : null);

const accountsIn = (m: AgMatch, now: number): string[] => m.game!.order.filter(id => {
  const p = seatIn(m, id);
  return !!p && p.account && !p.left && (p.connected || now - p.droppedAt < DROP_GRACE_MS);
});

function finale(m: AgMatch, now: number): void {
  const g = m.game!;
  const quota = quotaOf(g);
  if (quota !== null) g.winners = scoreOf(g, g.estates[0]!) >= quota ? [0] : [];
  else {
    const best = Math.max(...g.estates.map(e => scoreOf(g, e)));
    g.winners = best > 0 ? g.estates.filter(e => scoreOf(g, e) === best).map(e => e.id) : [];
  }
  const sly = peasantsHere(m).filter(id => g.people[id]!.sack > 0).sort((a, b) => g.people[b]!.sack - g.people[a]!.sack);
  g.cunning = sly[0] ?? null;
  // With bots the ceremony is shown for the trying of it; no coin is behind it.
  if (g.bots) { g.sealNote = E.test; return enter(m, 'seal', timing.seal, now); }
  if (g.seasonsPlayed < g.seasons) g.sealNote = 'ბეჭედი გაიცემა მხოლოდ მაშინ, როცა ყველა სეზონი ბოლომდე ითამაშეს.';
  else if (accountsIn(m, now).length < SEAL_ACCOUNTS) g.sealNote = E.sealAccounts;
  else return enter(m, 'seal', timing.seal, now);
  finish(m, now);
}

/** May this lord seal anybody at all right now (a peasant of his own with a real account, still in). */
export const sealable = (m: AgMatch, lord: string): string[] => {
  const g = m.game!, e = lordOf(g, lord);
  if (!e) return [];
  return e.peasants.filter(id => { const p = seatIn(m, id); return !!p && !p.left && (p.account || g.bots) && id !== lord; });
};

export function seal(matchId: string, userId: string, peasant: unknown, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x) return no(E.notNow);
  const { m, g } = x, e = lordOf(g, userId);
  // A second tap (or a phone that came back and pressed again) is not a second coin.
  if (e && g.seals[userId] !== undefined) return { ok: true, match: m, mint: null };
  if (m.phase !== 'seal') return no(E.notNow);
  if (!e || !(seatIn(m, userId)!.account || g.bots)) return no(E.notYou);
  if (peasant === null) { g.seals[userId] = ''; return { ok: true, match: m, mint: null }; }
  if (typeof peasant !== 'string' || !sealable(m, userId).includes(peasant)) return no(E.badChoice);
  if (!g.bots && accountsIn(m, now).length < SEAL_ACCOUNTS) return no(E.sealAccounts);
  g.seals[userId] = peasant;
  // A game that had a bot, or was ever private, never makes money, whoever sealed whom.
  return { ok: true, match: m, mint: g.bots || !countsForRewards(m) ? null : { userId: peasant, ref: `${g.uid}_${userId}`, lord: userId } };
}
/** The coin could not be written: the lord may try again. */
export function unseal(matchId: string, lord: string): void { const g = matches.get(matchId)?.game; if (g) delete g.seals[lord]; }

function startThanks(m: AgMatch, now: number): void {
  const g = m.game!;
  g.thanks = [...new Set(Object.values(g.seals).filter(Boolean))].filter(id => online(m, id));
  g.thanksAt = 0;
  if (!g.thanks.length) return finish(m, now);
  enter(m, 'thanks', timing.thanks, now);
  say(g, 'seal', `🔏 ბეჭედი დაესვა: ${nameOf(g, g.thanks[0]!)}`, { clip: 'sfx_seal' });
}
function nextThanks(m: AgMatch, now: number): void {
  const g = m.game!;
  g.thanksAt++;
  while (g.thanksAt < g.thanks.length && !online(m, g.thanks[g.thanksAt])) g.thanksAt++;
  if (g.thanksAt >= g.thanks.length) return finish(m, now);
  enter(m, 'thanks', timing.thanks, now);
  say(g, 'seal', `🔏 ბეჭედი დაესვა: ${nameOf(g, g.thanks[g.thanksAt]!)}`, { clip: 'sfx_seal' });
}
/** «მადლობა, ბატონო!»: said over the whole table. */
export function thank(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'thanks' || x.g.thanks[x.g.thanksAt] !== userId || x.g.say) return no(E.notNow);
  x.g.say = { n: x.g.feedN + 1, who: userId, text: 'მადლობა, ბატონო!' };
  say(x.g, 'say', `🙇 ${nameOf(x.g, userId)}: მადლობა, ბატონო!`, { clip: 'sfx_thanks' });
  return { ok: true, match: x.m };
}
export function thanksDone(matchId: string, userId: string, now: number = Date.now()): Done {
  const x = playing(matchId, userId);
  if (!x || x.m.phase !== 'thanks' || x.g.thanks[x.g.thanksAt] !== userId) return no(E.notNow);
  nextThanks(x.m, now);
  return { ok: true, match: x.m };
}

function finish(m: AgMatch, now: number): void {
  const g = m.game!;
  m.status = 'results'; m.phase = 'results'; m.deadline = now + RESULTS_MS; m.total = RESULTS_MS; g.stepNo++;
  // Nothing of a game with a bot is counted: no XP, no King points, no play log, no ranking.
  if (recorder && !g.bots && !g.aborted && g.season > 0 && countsForRewards(m)) {
    try {
      recorder({
        at: now, bots: false, teams: g.estates.length, full: g.seasonsPlayed >= g.seasons,
        players: g.order.map(id => {
          const e = estateOf(g, id), d = g.people[id]!;
          return {
            userId: id, nickname: g.names[id]!, score: d.produced + d.earned, won: !!e && g.winners.includes(e.id),
            account: !!seatIn(m, id)?.account, lord: e?.lord === id, stolen: d.sack, sly: g.cunning === id, dozes: d.dozes,
          };
        }),
      });
    } catch { /* the board is not worth a game */ }
  }
}
function abort(m: AgMatch, now: number): void {
  const g = m.game!;
  g.aborted = true; g.sealNote = 'მოთამაშეები ცოტანი დარჩნენ — თამაში შეწყდა.';
  finish(m, now);
}

// ── The clock ───────────────────────────────────────────────────────────────────

/** The phase's time is up (or the host skipped it): what happens when nobody does anything. */
function timeUp(m: AgMatch, now: number): void {
  const g = m.game!;
  switch (m.phase) {
    case 'roles': if (g.auction) return nextLot(m, now); return startSeason(m, now);
    case 'pitch': return enter(m, 'bid', timing.bid, now);
    case 'bid': return sell(m, now);
    case 'sold': return nextLot(m, now);
    case 'assign': return enter(m, 'ready', timing.ready, now);
    case 'ready': return startWork(m, now);
    case 'work': return endWork(m, now);
    case 'event': return endEvent(m, now);
    case 'aftermath': return afterWork(m, now);
    case 'share': return endShare(m, now);
    case 'report': return nextPenalty(m, now);
    case 'penalty': g.penAt++; return nextPenalty(m, now);
    case 'revolt': return endRevolt(m, now);
    case 'swap': for (const e of g.estates) e.swapped = false; return startStage(m, now);
    case 'intro': return speak(m, now);
    case 'speak': return nextSpeaker(m, now);
    case 'vote': return closeVote(m, now);
    case 'verdict': return seasonEnd(m, now);
    case 'season': return g.season >= g.seasons ? finale(m, now) : startSeason(m, now);
    case 'seal': return startThanks(m, now);
    case 'thanks': return nextThanks(m, now);
    default: return;
  }
}

/** Everybody who had something to do has done it. */
function early(m: AgMatch, now: number): boolean {
  const g = m.game!, held = now - g.phaseAt >= timing.hold;
  const all = (ids: string[], f: (id: string) => boolean) => ids.length > 0 && ids.every(f);
  switch (m.phase) {
    case 'roles': case 'season': return held && all(connected(m), id => g.cont.has(id));
    case 'bid': return allPassed(m);
    case 'assign': return held && g.estates.every(e => !online(m, e.lord) || e.assigned);
    case 'share': return held && all(peasantsHere(m).filter(id => online(m, id) && g.people[id]!.work), id => g.people[id]!.share !== null);
    case 'report': return held && g.estates.every(e => !online(m, e.lord) || !lordBusy(e));
    case 'revolt': return held && angry(m).flatMap(e => e.peasants).filter(id => online(m, id)).every(id => g.revolt[id] !== undefined);
    case 'swap': return g.estates.filter(e => e.swapped).every(e => g.swapDone.has(e.id));
    case 'vote': return held && all(voters(m), id => g.stage!.votes[id] !== undefined);
    case 'event': return held && g.estates.every(e => (g.event!.count[e.id] ?? 0) >= (g.event!.goal[e.id] ?? 1));
    case 'seal': return held && g.estates.every(e => !online(m, e.lord) || g.seals[e.lord] !== undefined || !sealable(m, e.lord).length);
    default: return false;
  }
}

/** Moves a room on. True when something changed and the screens must hear of it. */
export function advance(m: AgMatch, now: number = Date.now()): boolean {
  if (m.status !== 'play' || !m.game) return false;
  const g = m.game;
  const present = seated(m).length;
  if (present < 3 && m.phase !== 'seal' && m.phase !== 'thanks') { abort(m, now); return true; }
  let changed = false;
  if (m.phase === 'work') changed = workTick(m, now);
  if (m.phase === 'penalty') {
    const p = g.penalties[g.penAt];
    if (!p || !here(m, p.lord) || (p.peasant && !here(m, p.peasant))) { g.penAt++; nextPenalty(m, now); return true; }
    if (p.chosen === null && (now - g.phaseAt >= timing.autopick || !online(m, p.peasant))) { p.chosen = p.options[0]!; changed = true; }
  }
  if (m.phase === 'swap') {
    for (const p of g.penalties) if (p.kind === 'revolt' && p.chosen === null && now - g.phaseAt >= timing.autopick) { p.chosen = p.options[0]!; changed = true; }
  }
  if (now >= m.deadline || early(m, now)) { timeUp(m, now); return true; }
  // The one everybody is waiting on has no signal: a few seconds to come back, not the whole clock.
  const waiting = m.phase === 'speak' ? g.stage!.speakers[g.stage!.at] : m.phase === 'thanks' ? g.thanks[g.thanksAt] : null;
  if (waiting && !online(m, waiting) && m.deadline > now + timing.gone) { m.deadline = now + timing.gone; return true; }
  return changed;
}

// ── What a player does ──────────────────────────────────────────────────────────

function playing(matchId: string, userId: string): { m: AgMatch; g: Game } | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game || !here(m, userId) || !m.game.order.includes(userId)) return null;
  return { m, g: m.game };
}

export function ready(matchId: string, userId: string): Done {
  const x = playing(matchId, userId);
  if (!x || (x.m.phase !== 'roles' && x.m.phase !== 'season')) return no(E.notNow);
  x.g.cont.add(userId);
  return { ok: true, match: x.m };
}

/** The host moves on. `step` is what he was looking at, so a double tap does not skip two. */
export function skip(matchId: string, byUserId: string, step: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnly);
  if (m.status !== 'play' || !m.game || step !== m.game.stepNo) return no(E.notNow);
  timeUp(m, now);
  return { ok: true, match: m };
}

export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.hostOnly);
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (real(m).length === 0) { closeMatch(m); return no(E.closed); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(real(m))!;
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w, accounts.has(w.userId)));
  m.status = 'lobby'; m.phase = 'roles'; m.game = null;
  return { ok: true, match: m };
}
export function again(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const r = rematch(matchId, byUserId);
  return r.ok ? startMatch(matchId, byUserId, now) : r;
}

// ── What is sent to the screens ─────────────────────────────────────────────────

export function stateFor(m: AgMatch, viewerUserId: string, now: number = Date.now()) {
  const g = m.status === 'lobby' ? null : m.game;
  const playingNow = !!g && g.order.includes(viewerUserId) && here(m, viewerUserId);
  const d = playingNow ? g!.people[viewerUserId]! : null;
  const mine = playingNow ? estateOf(g!, viewerUserId) : undefined;
  const role: 'lord' | 'peasant' | null = !playingNow ? null : lordOf(g!, viewerUserId) ? 'lord' : 'peasant';
  const over = m.status === 'results' || m.phase === 'seal' || m.phase === 'thanks';
  /** The barn shows only its total while theft is on: who brought how much stays the worker's own secret. */
  const open = !m.settings.theft || over;
  const stage = g?.stage ?? null;
  const work = g && (m.phase === 'work' || m.phase === 'share');
  const ranking = work ? g!.estates.flatMap(e => e.peasants).filter(id => g!.people[id]!.work && here(m, id))
    .sort((a, b) => g!.people[b]!.work!.units - g!.people[a]!.work!.units)
    .map(id => ({ id, units: open || id === viewerUserId ? Math.round(g!.people[id]!.work!.units) : null })) : [];
  const lot = g?.auction && (m.phase === 'pitch' || m.phase === 'bid') ? g.auction.queue[g.auction.at] ?? null : null;
  const penalty = g && m.phase === 'penalty' ? g.penalties[g.penAt] ?? null : g && m.phase === 'swap' ? g.penalties.find(p => p.kind === 'revolt' && (mine ? p.estate === mine.id : true)) ?? null : null;
  const shoutNow = d?.shout && now - d.shout.at < timing.replyFor ? d.shout : null;
  const canCatch = !!d && g!.season > 0 && TALK_PHASES.has(m.phase);
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings, challenges: [...m.settings.challenges] },
    phase: m.phase, left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0, total: m.total, step: g?.stepNo ?? 0,
    season: g?.season ?? 0, seasons: g?.seasons ?? m.settings.seasons, work: g && g.season > 0 ? workOf(g.season) : null,
    estates: g ? g.estates.map(e => ({
      id: e.id, lord: e.lord, peasants: [...e.peasants], harvest: e.harvest, score: scoreOf(g, e), gold: e.gold, seasonBarn: e.seasonBarn,
      discontent: m.settings.rebellion ? e.discontent : null, foreman: e.foreman, swapped: e.swapped, room: g.auction ? hasRoom(g, e) : false,
    })) : [],
    quota: g ? quotaOf(g) : null,
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
      userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, account: p.account, ...lookOf(p),
      dozing: !!g && m.phase === 'work' && (g.people[p.userId]?.work?.dozing ?? null) !== null,
      marked: !!g && !!g.people[p.userId]?.marked,
      trick: g && m.phase === 'work' ? g.people[p.userId]?.work?.trick?.kind ?? null : null,
      ready: !!g && (g.cont.has(p.userId) || (m.phase === 'share' && g.people[p.userId]?.share !== null && g.people[p.userId]?.share !== undefined)),
    })),
    auction: g?.auction ? {
      lot, at: Math.min(g.auction.at + 1, g.auction.total), total: g.auction.total, bid: g.auction.bid, bidder: g.auction.bidder,
      passed: !!mine && g.auction.passed.has(mine.id), last: m.phase === 'sold' ? g.auction.last : null,
    } : null,
    ranking,
    stones: g && (m.phase === 'ready' || m.phase === 'work') ? [...g.stones] : [],
    whim: g && g.whim >= 0 && TALK_PHASES.has(m.phase) ? WHIMS[g.whim]! : null,
    feed: g ? [...g.feed] : [],
    /** A bot at the table (in the lobby already): nothing of this game is paid or counted. */
    test: g ? g.bots : m.players.some(p => p.bot),
    /** A private room (at any moment of this game): the seal pays no coin and nothing is counted. */
    noCoin: !countsForRewards(m),
    say: g?.say ? { ...g.say } : null,
    event: g?.event && (m.phase === 'event' || m.phase === 'aftermath') ? {
      kind: g.event.kind, seed: g.event.seed, elapsed: Math.max(0, now - g.event.startAt), arriveAt: g.event.arriveAt, window: timing.kingWindow,
      teams: g.estates.map(e => ({ estate: e.id, count: g.event!.count[e.id] ?? 0, goal: g.event!.goal[e.id] ?? 1 })),
      mine: g.event.mine[viewerUserId] ?? 0, bowed: g.event.kind === 'king' && g.event.last[viewerUserId] !== undefined,
      result: m.phase === 'aftermath' ? g.event.result : null,
    } : null,
    penalty: penalty ? {
      kind: penalty.kind, lord: penalty.lord, peasant: penalty.peasant, estate: penalty.estate,
      options: penalty.options.map(i => ({ i, text: CHALLENGES[i]! })), chosen: penalty.chosen === null ? null : CHALLENGES[penalty.chosen]!,
    } : null,
    stage: g && stage && (m.phase === 'intro' || m.phase === 'speak' || m.phase === 'vote' || m.phase === 'verdict') ? {
      type: stage.type, speakers: [...stage.speakers], speaker: m.phase === 'speak' ? stage.speakers[stage.at] ?? null : null,
      words: [...stage.words], theme: stage.theme, hint: stage.hint,
      /** The animal is the speaker's secret until the votes are in. */
      animal: stage.animal && (stage.speakers[0] === viewerUserId || m.phase === 'verdict') ? stage.animal : null,
      options: m.phase === 'vote' ? [...stage.options] : [],
      voted: Object.keys(stage.votes).length, voters: m.phase === 'vote' ? voters(m).length : 0,
      myVote: stage.votes[viewerUserId] ?? null,
      canVoteFor: m.phase === 'vote' ? stage.speakers.filter(s => mayVoteFor(m, viewerUserId, s)) : [],
      result: m.phase === 'verdict' ? stage.result : null,
    } : null,
    summary: g && m.phase === 'season' ? g.summary : null,
    thanks: g && m.phase === 'thanks' ? { who: g.thanks[g.thanksAt] ?? null, lords: g.estates.filter(e => g.seals[e.lord] === g.thanks[g.thanksAt]).map(e => e.lord) } : null,
    seals: g && over ? { ...g.seals } : null,
    catching: canCatch ? { options: g!.taskOptions.map(i => ({ id: i, text: TASKS[i]! })), wait: Math.max(0, d!.catchUntil - now) } : null,
    me: {
      playing: playingNow, role, estate: mine?.id ?? null,
      trait: d?.trait ? { id: d.trait, ...TRAITS[d.trait] } : null,
      sack: d && role === 'peasant' ? d.sack : 0,
      purse: d && role === 'lord' ? d.earned : 0,
      share: d?.share ?? null,
      ready: !!d && g!.cont.has(viewerUserId),
      task: d?.task ? { text: TASKS[d.task.id]!, claimed: d.task.claimed, caught: d.task.caught } : null,
      work: playingNow && g && m.phase === 'work' ? workView(m, viewerUserId, now) : null,
      made: d?.work ? Math.round(d.work.units) : 0,
      shout: shoutNow ? { n: shoutNow.n, from: shoutNow.from, id: shoutNow.id, text: shoutById(shoutNow.id)!.text, replied: shoutNow.replied, ago: now - shoutNow.at, replies: [0, 1, 2].map(k => REPLIES[(shoutNow.n * 5 + k * 4) % REPLIES.length]!) } : null,
      /** What this lord (or, in a swap, this peasant) can shout. */
      shouts: mine && role === 'lord' ? mine.offer.map(i => shoutById(i)!) : mine?.swapped && m.phase === 'swap' ? [0, 6, 9].map(i => SHOUTS[i]!) : [],
      shoutWait: mine && role === 'lord' ? Math.max(0, mine.shoutUntil - now) : 0,
      trickWait: mine && role === 'lord' ? Math.max(0, mine.trickUntil - now) : 0,
      whimWait: mine && role === 'lord' ? Math.max(0, mine.whimUntil - now) : 0,
      searched: mine && role === 'lord' ? mine.search : null,
      trusted: mine && role === 'lord' ? mine.trusted : false,
      bribes: mine && role === 'lord' ? Object.entries(mine.bribes).filter(([, b]) => b.status !== 'no').map(([id, b]) => ({ peasant: id, ...b })) : [],
      bribe: mine && role === 'peasant' ? mine.bribes[viewerUserId] ?? null : null,
      revolt: playingNow && m.phase === 'revolt' && role === 'peasant' && angry(m).some(e => e === mine) ? { vote: g!.revolt[viewerUserId] ?? null } : null,
      sealChoices: playingNow && m.phase === 'seal' && role === 'lord' && (seatIn(m, viewerUserId)!.account || g!.bots)
        ? sealable(m, viewerUserId).map(id => ({ id, produced: g!.people[id]!.produced, sack: g!.people[id]!.sack, caught: g!.people[id]!.caught, dozes: g!.people[id]!.dozes })) : [],
      sealed: g?.seals[viewerUserId] ?? null,
    },
    final: g && over ? {
      winners: [...g.winners], aborted: g.aborted, sealNote: countsForRewards(m) ? g.sealNote : E.closedRoom, cunning: g.cunning,
      people: g.order.map(id => {
        const p = g.people[id]!, e = estateOf(g, id);
        return { id, name: g.names[id] ?? '?', estate: e?.id ?? null, lord: !!e && e.lord === id, produced: p.produced, earned: p.earned, sack: p.sack, trait: p.trait ? TRAITS[p.trait].name : null, caught: p.caught, dozes: p.dozes };
      }),
    } : null,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}
export type AgState = ReturnType<typeof stateFor>;

// ── Voice ───────────────────────────────────────────────────────────────────────

/** Who may be heard in `ag_<id>`: the players; watchers listen. */
export const agVoiceRights = voiceRights('ag', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); accounts.clear(); }

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
