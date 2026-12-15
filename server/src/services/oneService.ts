/**
 * ერთი ღამე — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in oneCore.ts. This file is the table: who sits, the phase and its clock (deal -> night, one fixed-length
 * step after another -> day -> vote -> reveal -> results), and the one rule that matters most: every card and every night
 * action lives HERE only. `stateFor` sends each viewer their own cards and what they have learned, never anybody else's,
 * and the clock of a night step is the same whether or not the role exists, so neither the cards nor the timing give
 * anything away.
 */
import { randomBytes } from 'crypto';
import {
  type Role, type Step, type Board, type Info, type Chron, type ChronBody, type NightAction, type RoleCounts, type OneSettings, type VoteOutcome, type Verdict,
  ENGINE, MIN_PLAYERS, MAX_PLAYERS, nightSteps, DEFAULT_SETTINGS, cleanSettings, presetFor, validateRoles, countCards, deal, rememberDeal, openStep, actionStep, actorsOf,
  cleanAction, autoAction, doAction, snapshot, resolveVote, judge, seatRoles, midRoles, roleAt, fastMode,
} from './oneCore.js';
import { E } from './oneStrings.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, type ChatLine } from './tableChat.js';
import { aiAvailable, generateStory, type StoryInput } from './oneAi.js';
import { ROLE_NAME } from './oneStrings.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const DEAL_MS = 8_000;
export const VOTE_MS = 45_000;
/** Once everybody has voted: this long to change a mind. */
export const LOCK_MS = 3_000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export const REVEAL_MS = 10_000;
export const HOLD_MS = 6_000;
/** The dead and the winning side. */
export const DEATH_MS = 8_000;
export const DEATH_HOLD_MS = 3_000;
/** Everybody is ready to vote: the vote opens after this notice. */
export const GRACE_MS = 3_000;
/** A finished game stays on the screen this long (the chronicle and the cards are read here) before everybody goes back to the lobby. */
export const RESULTS_MS = 180_000;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;

export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'death' | 'results';
export interface OnePlayer extends Seat { left: boolean }

interface Game {
  no: number;
  seats: string[];
  names: Record<string, string>;
  counts: RoleCounts;
  start: Record<string, Role>;
  mid0: Role[];
  board: Board;
  notes: Record<string, Array<{ s: number; i: Info }>>;
  /** This game's night: only the roles in the set (see nightSteps). */
  steps: Step[];
  stepApplied: boolean;
  chron: Chron[];
  votes: Record<string, string>;
  ready: Set<string>;
  /** "Continue" on the vote reveal and the death screen; when everybody here was ready to vote (the notice started); when the phase began. */
  cont: Set<string>; readyAt: number | null; phaseAt: number;
  /** Bots: when each one's next move is due in this phase (cleared when the phase or step changes), and what it has already done. */
  botKey: string; botAt: Map<string, number>; botDone: Set<string>;
  outcome: VoteOutcome | null;
  verdict: Verdict | null;
  endRoles: Record<string, Role> | null;
  endMid: Role[] | null;
}

export interface OneMatch extends Table<OnePlayer> {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; step: number; deadline: number;
  game: Game | null;
  gameNo: number;
  story: 'off' | 'pending' | 'ready' | 'failed'; storyText: string | null;
  createdAt: number; idleSince: number | null;
}

export interface OneRecord { at: number; bots?: boolean; players: Array<{ userId: string; nickname: string; won: boolean }>; winners: string[] }
let recorder: ((r: OneRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: OneRecord) => void) | null): void { recorder = fn; }
let botChatHook: ((m: OneMatch, line: ChatLine) => void) | null = null;
export function setBotChatHook(fn: ((m: OneMatch, line: ChatLine) => void) | null): void { botChatHook = fn; }
let changeHook: ((m: OneMatch) => void) | null = null;
export function setChangeHook(fn: ((m: OneMatch) => void) | null): void { changeHook = fn; }
let storyGen: (i: StoryInput) => Promise<string | null> = i => generateStory(i);
export function _setStoryGen(fn: ((i: StoryInput) => Promise<string | null>) | null): void { storyGen = fn ?? (i => generateStory(i)); }

let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
/** Test-only: shorter phases. */
const timing = { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, death: DEATH_MS, deathHold: DEATH_HOLD_MS, grace: GRACE_MS };
export function _setTiming(t: Partial<typeof timing> | null): void { Object.assign(timing, { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, death: DEATH_MS, deathHold: DEATH_HOLD_MS, grace: GRACE_MS }, t ?? {}); }
if (fastMode()) _setTiming({ deal: 1500, vote: 6000, reveal: 3500, lock: 800, hold: 1500, death: 2500, deathHold: 800, grace: 800 });

const matches = new Map<string, OneMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
/** Everyone seated (bots too): they are dealt cards, vote and win like anyone. */
const humans = (m: Pick<OneMatch, 'players'>): OnePlayer[] => m.players.filter(p => !p.left);
/** The people: no bots. A room with none is over, the host is one of them, and only they keep it alive. */
const real = (m: Pick<OneMatch, 'players'>): OnePlayer[] => m.players.filter(p => !p.left && !p.bot);
const nameOf = (m: OneMatch, id: string): string => m.game?.names[id] ?? m.players.find(p => p.userId === id)?.nickname ?? '?';
const seatOf = (userId: string, socketId: string, nickname: string, who: Who | undefined): OnePlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): OneMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): OneMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: OneMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): OneMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): OneMatch {
  const id = randomBytes(8).toString('hex');
  const m: OneMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, roles: {}, ...(fastMode() ? { step: 4, day: 25 } : {}) },
    phase: 'deal', step: -1, deadline: 0, game: null, gameNo: 0, story: 'off', storyText: null, createdAt: now, idleSince: null,
    players: [], spectators: [], kicked: new Set(), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: OneMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: OneMatch; isNew: boolean } | null {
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

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: OneMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(real(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): OneMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (real(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/** In the lobby the seat goes. In a game the seat stays (the card is still on the table), the person is "gone". */
function removePlayer(m: OneMatch, userId: string): OneMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (real(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(real(m)) ?? m.hostId;
  return m;
}
export function leaveMatch(matchId: string, userId: string): OneMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: OneMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target || (target.bot && m.status !== 'lobby')) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): OneMatch | null {
  const m = matches.get(matchId);
  return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: OnePlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): OneMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as OnePlayer).left) { playerMatch.delete(userId); return null; }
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
      p.connected = false;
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

export interface OneListItem { id: string; code: string; hostName: string; playerCount: number; bots: number; maxPlayers: number; status: OneStatus }
export interface OneWatchItem extends OneListItem { spectatorCount: number }
const listItem = (m: OneMatch): OneListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = (): OneListItem[] => [...matches.values()].filter(m => m.status === 'lobby' && hasSomeoneIn(real(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = (): OneWatchItem[] => [...matches.values()].filter(m => hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = OneMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

/** The roles that would be dealt to the people at the table now. */
export const effectiveCounts = (m: Pick<OneMatch, 'settings' | 'players'>): RoleCounts =>
  m.settings.rolesMode === 'auto' ? presetFor(humans(m).length) : { ...m.settings.roles };

export function rolesBlock(counts: RoleCounts, n: number): string | null {
  const v = validateRoles(counts, n);
  if (!v) return null;
  if (v.code === 'cards') return E.cardsCount(v.have, v.need);
  if (v.code === 'mafia') return E.needMafia;
  if (v.code === 'brothers') return E.brotherPair;
  return E.tooMany(ROLE_NAME[v.role], v.max);
}

export function startBlock(m: OneMatch): string | null {
  const n = humans(m).length;
  if (n < MIN_PLAYERS) return E.minPlayers(MIN_PLAYERS);
  if (humans(m).filter(p => p.connected).length < n) return E.offline;
  return rolesBlock(effectiveCounts(m), n);
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlySettings);
  if (m.status !== 'lobby') return no(E.started);
  const before = m.settings;
  m.settings = cleanSettings(input, m.settings);
  // Switching to hand-picked roles starts from what the automatic set would have been.
  if (before.rolesMode === 'auto' && m.settings.rolesMode === 'manual' && countCards(m.settings.roles) === 0) m.settings.roles = presetFor(humans(m).length);
  return { ok: true, match: m };
}

function beginGame(m: OneMatch, now: number): void {
  const seats = shuffle(humans(m).map(p => p.userId));
  const counts = effectiveCounts(m);
  const board = deal(seats, counts, rng);
  rememberDeal(board);
  const start = seatRoles(board);
  m.gameNo++;
  m.game = {
    no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])), counts, start, mid0: midRoles(board), board,
    notes: Object.fromEntries(seats.map(s => [s, [{ s: -1, i: { k: 'start' as const, role: start[s]! } }]])),
    steps: nightSteps(counts), stepApplied: false, chron: [], votes: {}, ready: new Set(), cont: new Set(), readyAt: null, phaseAt: now, botKey: '', botAt: new Map(), botDone: new Set(), outcome: null, verdict: null, endRoles: null, endMid: null,
  };
  m.story = 'off'; m.storyText = null;
  m.status = 'play'; m.phase = 'deal'; m.step = -1; m.deadline = now + timing.deal;
}

export function startMatch(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlyStart);
  if (m.status !== 'lobby') return no(E.started);
  const why = startBlock(m);
  if (why) return no(why);
  for (const p of m.players) p.left = false;
  beginGame(m, now);
  return { ok: true, match: m };
}

// ── The clock ───────────────────────────────────────────────────────────────────

const present = (m: OneMatch, id: string): boolean => m.players.some(p => p.userId === id && !p.left && p.connected);
const stepMs = (m: OneMatch): number => m.settings.step * 1000;

function pushChron(g: Game, body: ChronBody | null): void { if (body) g.chron.push({ ...body, after: snapshot(g.board) } as Chron); }
function mergeInfo(g: Game, info: Record<string, Info[]>, step: number): void {
  for (const [seat, list] of Object.entries(info)) for (const i of list) (g.notes[seat] ??= []).push({ s: step, i });
}

function enterStep(m: OneMatch, i: number, now: number): void {
  const g = m.game!;
  m.phase = 'night'; m.step = i; m.deadline = now + stepMs(m); g.stepApplied = false;
  const r = openStep(g.board, g.start, g.steps[i]!);
  mergeInfo(g, r.info, i);
  pushChron(g, r.chron);
}

/** The step's own choice, if it was not made in time: random, or nothing where that is logical. */
function closeStep(m: OneMatch): void {
  const g = m.game!;
  const step = g.steps[m.step]!;
  if (!actionStep(g.start, step) || g.stepApplied) return;
  const actor = actorsOf(g.start, step)[0]!;
  const r = doAction(g.board, step, actor, autoAction(step, actor, g.board, rng), true);
  mergeInfo(g, r.info, m.step);
  pushChron(g, r.chron);
  g.stepApplied = true;
}

export interface TickOut { changed: boolean }

export function advance(m: OneMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play' || !m.game) return null;
  const g = m.game;
  switch (m.phase) {
    case 'deal':
      if (now < m.deadline) return null;
      enterStep(m, 0, now);
      return { changed: true };
    case 'night':
      if (now < m.deadline) return botsAct(m, now) ? { changed: true } : null;
      closeStep(m);
      if (m.step + 1 < g.steps.length) enterStep(m, m.step + 1, now);
      else { m.phase = 'day'; m.step = -1; m.deadline = now + m.settings.day * 1000; g.ready = new Set(); g.readyAt = null; g.phaseAt = now; }
      return { changed: true };
    case 'day': {
      const who = humans(m).filter(p => p.connected);
      if (now >= m.deadline) return openVote(m, now);
      // Everybody here is ready: a short notice ("the vote starts in 3…") first, so the day never ends silently.
      const all = who.length > 0 && who.every(p => g.ready.has(p.userId));
      if (!all && g.readyAt !== null) { g.readyAt = null; return { changed: true }; }
      if (all) {
        if (g.readyAt === null) { g.readyAt = now; return { changed: true }; }
        if (now - g.readyAt >= timing.grace) return openVote(m, now);
      }
      return botsAct(m, now) ? { changed: true } : null;
    }
    case 'vote': {
      if (now >= m.deadline) return reveal(m, now);
      const voters = humans(m).filter(p => p.connected);
      const allIn = voters.length > 0 && voters.every(p => g.votes[p.userId]);
      if (allIn && m.deadline > now + timing.lock) { m.deadline = now + timing.lock; return { changed: true }; }
      return botsAct(m, now) ? { changed: true } : null;
    }
    case 'reveal':
    case 'death': {
      const who = humans(m).filter(p => p.connected);
      const hold = m.phase === 'reveal' ? timing.hold : timing.deathHold;
      const all = who.length > 0 && who.every(p => g.cont.has(p.userId));
      if (now >= m.deadline || (all && now - g.phaseAt >= hold)) return m.phase === 'reveal' ? death(m, now) : finish(m, now);
      return botsAct(m, now) ? { changed: true } : null;
    }
    default: return null;
  }
}

function openVote(m: OneMatch, now: number): TickOut { m.phase = 'vote'; m.deadline = now + timing.vote; m.game!.readyAt = null; m.game!.phaseAt = now; return { changed: true }; }

function reveal(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  g.endRoles = seatRoles(g.board); g.endMid = midRoles(g.board);
  g.outcome = resolveVote(g.votes, g.endRoles);
  g.verdict = judge(g.endRoles, g.outcome.dead);
  m.phase = 'reveal'; m.deadline = now + timing.reveal; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

/** After the votes were shown: the dead and the winning side. */
function death(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  m.phase = 'death'; m.deadline = now + timing.death; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

function finish(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  m.status = 'results'; m.phase = 'results'; m.deadline = now + RESULTS_MS;
  if (recorder) {
    try { recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s]!, won: !!g.verdict!.won[s] }))), winners: g.verdict!.winners }); } catch { /* the board is not worth a game */ }
  }
  if (m.settings.ai && aiAvailable()) requestStory(m);
  return { changed: true };
}

// ── Bots (the host seats them in the lobby; they play from the same public facts a player has) ──

const BOT_LINES = ['ჰმ, ძნელია გასაგები.', 'ვის რა აქვს სათქმელი?', 'ცოტა დაბნეული ვარ ამ ღამით 🤔', 'მოდი ყველამ ჩვენი ვერსია თქვას.', 'არ ვიცი, ვის ვენდო...', 'ჯერ ვუსმენ.', 'ვინმე ძალიან ჩუმადაა 👀'];

export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m) return no(E.noRoom);
  const r = addBotSeat<OnePlayer>(m, 'lobby', 'one', byUserId, b => ({ ...b, left: false }), rng);
  return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId: string, byUserId: string, botId: string): Done {
  const m = matches.get(matchId);
  return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no('ბოტი ვერ ვიპოვე.');
}

/** True the first time `key` is due: its moment is picked (between `min` and `max` ms from first asked) and kept until the phase changes. */
function botWhen(g: Game, key: string, now: number, min: number, max: number): boolean {
  if (g.botDone.has(key)) return false;
  const at = g.botAt.get(key);
  if (at === undefined) { g.botAt.set(key, now + min + Math.floor(rng() * Math.max(1, max - min))); return false; }
  if (now < at) return false;
  g.botDone.add(key);
  return true;
}

/** A bot's night choice: always valid, random (the intriguer swaps two others). */
function botNightAction(step: Step, actor: string, board: Board): NightAction | null {
  if (step === 'intriguer') {
    const others = Object.keys(board.cards).filter(s => s !== actor);
    if (others.length < 2) return null;
    const a = others.splice(Math.floor(rng() * others.length), 1)[0]!;
    return { kind: 'intriguer', a, b: others[Math.floor(rng() * others.length)]! };
  }
  if (step === 'detective' && rng() < 0.3) { const a = Math.floor(rng() * 3), b = (a + 1 + Math.floor(rng() * 2)) % 3; return { kind: 'detective', mid: [a, b] }; }
  return autoAction(step, actor, board, rng);
}

function botsAct(m: OneMatch, now: number): boolean {
  const g = m.game;
  if (!g) return false;
  const bots = g.seats.filter(id => m.players.some(p => p.userId === id && p.bot && !p.left));
  if (bots.length === 0) return false;
  const key = `${m.phase}:${m.step}`;
  if (g.botKey !== key) { g.botKey = key; g.botAt = new Map(); g.botDone = new Set(); }
  let did = false;
  for (const id of bots) {
    if (m.phase === 'night') {
      const step = g.steps[m.step]!;
      if (!actionStep(g.start, step) || g.stepApplied || actorsOf(g.start, step)[0] !== id) continue;
      if (!botWhen(g, `act:${id}`, now, 300, Math.max(400, stepMs(m) * 0.6))) continue;
      const a = botNightAction(step, id, g.board);
      const r = doAction(g.board, step, id, a);
      mergeInfo(g, r.info, m.step); pushChron(g, r.chron); g.stepApplied = true; did = true;
    } else if (m.phase === 'day') {
      const dayMs = m.settings.day * 1000;
      for (const i of [0, 1]) {
        // 0–2 short lines, each only sometimes; never anything about a card.
        if (!g.botAt.has(`say${i}:${id}`) && rng() < 0.45) g.botDone.add(`say${i}:${id}`);
        if (botWhen(g, `say${i}:${id}`, now, 2000 + i * 5000, Math.max(3000, dayMs * 0.5))) {
          const line = chatSay(m, id, BOT_LINES[Math.floor(rng() * BOT_LINES.length)], now);
          if (line && typeof line !== 'string') botChatHook?.(m, line);
        }
      }
      if (!g.ready.has(id) && botWhen(g, `ready:${id}`, now, 2500, Math.max(3500, Math.min(20_000, dayMs * 0.6)))) { g.ready.add(id); did = true; }
    } else if (m.phase === 'reveal' || m.phase === 'death') {
      const lo = (m.phase === 'reveal' ? timing.hold : timing.deathHold) + 300;
      if (!g.cont.has(id) && botWhen(g, `cont:${id}`, now, lo, lo + 2500)) { g.cont.add(id); did = true; }
    } else if (m.phase === 'vote') {
      if (g.votes[id] || !botWhen(g, `vote:${id}`, now, 800, Math.max(1200, Math.min(6000, timing.vote * 0.4)))) continue;
      const others = g.seats.filter(s => s !== id);
      if (others.length === 0) continue;
      g.votes[id] = others[Math.floor(rng() * others.length)]!; did = true;
    }
  }
  return did;
}

// ── The story (optional, and never waited for) ──────────────────────────────────

function storyInput(m: OneMatch): StoryInput {
  const g = m.game!; const o = g.outcome!; const v = g.verdict!;
  const n = (id: string) => g.names[id] ?? '?';
  const night = g.chron.map(c => {
    const base = { ეტაპი: ROLE_NAME[c.k === 'mafia' ? 'mafia' : c.k === 'brother' ? 'brother' : c.k] };
    switch (c.k) {
      case 'mafia': return { ...base, მოქმედი: c.by.map(n), ...(c.role ? { შუა_ბარათი: ROLE_NAME[c.role] } : {}) };
      case 'informant': return { ...base, მოქმედი: n(c.by), ნახა_მაფიოზები: c.saw.map(n) };
      case 'brother': return { ...base, მოქმედი: c.by.map(n) };
      case 'detective': return { ...base, მოქმედი: n(c.by), ...(c.player ? { შეხედა: n(c.player) } : { შუა_ბარათებს: c.saw.map(r => ROLE_NAME[r]) }) };
      case 'pickpocket': return { ...base, მოქმედი: n(c.by), ბარათი_წაართვა: n(c.target), აიღო: ROLE_NAME[c.took], მისცა: ROLE_NAME[c.gave] };
      case 'intriguer': return c.skipped ? { ...base, მოქმედი: n(c.by), არაფერი_გააკეთა: true } : { ...base, მოქმედი: n(c.by), გაცვალა: [n(c.a!), n(c.b!)] };
      case 'drunk': return { ...base, მოქმედი: n(c.by), აიღო_შუადან: ROLE_NAME[c.took], დატოვა_შუაში: ROLE_NAME[c.gave] };
      case 'insomniac': return { ...base, მოქმედი: n(c.by), ბარათი_შეიცვალა: c.changed };
    }
  });
  return {
    players: g.seats.map(s => ({ name: n(s), start: ROLE_NAME[g.start[s]!], final: ROLE_NAME[g.endRoles![s]!], dead: o.dead.includes(s), won: !!v.won[s] })),
    middle: { start: g.mid0.map(r => ROLE_NAME[r]), final: g.endMid!.map(r => ROLE_NAME[r]) },
    night, votes: Object.entries(g.votes).map(([from, to]) => ({ from: n(from), to: n(to) })), winners: v.winners.map(n),
  };
}

function requestStory(m: OneMatch): void {
  const no = m.gameNo;
  m.story = 'pending';
  const done = (text: string | null) => {
    const cur = matches.get(m.id);
    if (!cur || cur.gameNo !== no || cur.status !== 'results') return;
    cur.storyText = text; cur.story = text ? 'ready' : 'failed';
    changeHook?.(cur);
  };
  try { storyGen(storyInput(m)).then(done, () => done(null)); } catch { done(null); }
}

// ── What a player does ──────────────────────────────────────────────────────────

const seated = (m: OneMatch, id: string): boolean => !!m.game && m.game.seats.includes(id) && m.players.some(p => p.userId === id && !p.left);

/** A night action by the seat whose STARTING card is the role being woken. Applied at once; the step still lasts its whole time. */
export function act(matchId: string, userId: string, raw: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !seated(m, userId)) return no(E.notNow);
  const g = m.game;
  const step = g.steps[m.step]!;
  const kind = actionStep(g.start, step);
  if (!kind || actorsOf(g.start, step)[0] !== userId) return no(E.notYourStep);
  if (g.stepApplied) return no(E.alreadyDone);
  const a = cleanAction(step, userId, raw, g.board);
  if (!a) return no(E.badAction);
  const r = doAction(g.board, step, userId, a);
  mergeInfo(g, r.info, m.step);
  pushChron(g, r.chron);
  g.stepApplied = true;
  return { ok: true, match: m };
}

/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the death screen. */
export function ready(matchId: string, userId: string, on: boolean = true): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game || !seated(m, userId)) return no(E.notNow);
  const set = m.phase === 'day' ? m.game.ready : m.phase === 'reveal' || m.phase === 'death' ? m.game.cont : null;
  if (!set) return no(E.notNow);
  if (on) set.add(userId); else set.delete(userId);
  return { ok: true, match: m };
}

/** A secret vote for one other player; it can be changed until the vote closes. */
export function vote(matchId: string, userId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.game || !seated(m, userId)) return no(E.notNow);
  if (typeof target !== 'string' || target === userId || !m.game.seats.includes(target)) return no(E.badVote);
  m.game.votes[userId] = target;
  return { ok: true, match: m };
}

/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (real(m).length === 0) { closeMatch(m); return no(E.closed); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(real(m))!;
  m.status = 'lobby'; m.phase = 'deal'; m.step = -1; m.game = null; m.story = 'off'; m.storyText = null;
  return { ok: true, match: m };
}

/** "კიდევ ერთი ღამე": same room, same roles (the automatic set follows the number of people), a new game at once. */
export function again(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  const r = rematch(matchId, byUserId);
  if (!r.ok) return r;
  // A hand-picked set that no longer fits the number of people goes back to the automatic one.
  if (m.settings.rolesMode === 'manual' && rolesBlock(m.settings.roles, humans(m).length)) m.settings.rolesMode = 'auto';
  return startMatch(matchId, byUserId, now);
}

export const activeMatches = (): OneMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── What is sent to the screens ─────────────────────────────────────────────────

export type ActKind = 'lone' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk';

export interface OneFinal {
  start: Record<string, Role>; end: Record<string, Role>; midStart: Role[]; midEnd: Role[];
  chron: Chron[]; votes: Array<{ from: string; to: string }>; counts: Record<string, number>;
  dead: string[]; shots: Array<{ hunter: string; target: string }>;
  verdict: { town: boolean; mafia: boolean; jester: boolean; winners: string[] };
  story: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}

/** Which sides won, for the banner: town, the mafia, the informant alone, the jester. */
export function sidesOf(v: Verdict, end: Record<string, Role>): Array<'town' | 'mafia' | 'informant' | 'jester'> {
  const out: Array<'town' | 'mafia' | 'informant' | 'jester'> = [];
  if (v.town) out.push('town');
  if (v.mafia) out.push('mafia');
  else if (v.winners.some(id => end[id] === 'informant')) out.push('informant');
  if (v.winners.some(id => end[id] === 'jester')) out.push('jester');
  return out;
}

export interface OneState {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; left: number;
  /** Day: everybody is ready, the vote opens in this many ms (null = not yet). */
  voteIn: number | null;
  /** The wake-up step now (0..7) and whose it is — the same for everybody, whether or not anybody has that role. */
  step: number; stepRole: Step | null; steps: number;
  /** The night's steps in order — only the roles in the set, so the same for everybody. */
  stepList: Step[];
  /** The roles in the game: how many cards of each (not who has what). */
  roles: RoleCounts;
  rolesIssue: string | null;
  preset: RoleCounts;
  aiAvailable: boolean;
  players: Array<{ userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; voted: boolean; ready: boolean }>;
  me: {
    playing: boolean;
    /** What this player was told, in order (the starting card first). Only his own. */
    notes: Array<{ s: number; i: Info }>;
    /** The choice he has to make right now, if it is his step. */
    act: { kind: ActKind; done: boolean } | null;
    vote: string | null; ready: boolean;
  };
  reveal: null | { votes: Array<{ from: string; to: string }>; counts: Record<string, number>; dead: Array<{ id: string; role: Role; hunterOf: string | null }>; none: boolean; verdict: { sides: Array<'town' | 'mafia' | 'informant' | 'jester'>; winners: string[] } | null };
  final: OneFinal | null;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: OneMatch, viewerUserId: string, now: number = Date.now()): OneState {
  const g = m.game;
  const me = !!g && seated(m, viewerUserId);
  const step = g && m.status === 'play' && m.phase === 'night' ? g.steps[m.step]! : null;
  const ended = m.phase === 'reveal' || m.phase === 'death' || m.status === 'results';
  let act: OneState['me']['act'] = null;
  if (g && me && step) {
    const kind = actionStep(g.start, step);
    if (kind && actorsOf(g.start, step)[0] === viewerUserId) act = { kind, done: g.stepApplied };
  }
  const n = (id: string) => g?.names[id] ?? '?';
  const o = g?.outcome, v = g?.verdict;
  const revealInfo: OneState['reveal'] = ended && g && o && g.endRoles ? {
    votes: Object.entries(g.votes).map(([from, to]) => ({ from, to })), counts: o.counts,
    // The votes come first; who died and who won is told on the next screen, so it is not sent before.
    dead: m.phase === 'reveal' ? [] : o.dead.map(id => ({ id, role: g.endRoles![id]!, hunterOf: o.shots.find(s => s.target === id)?.hunter ?? null })), none: m.phase !== 'reveal' && o.dead.length === 0,
    verdict: m.phase === 'reveal' || !v ? null : { sides: sidesOf(v, g.endRoles), winners: v.winners },
  } : null;
  const counts = g ? g.counts : effectiveCounts(m);
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings, roles: { ...m.settings.roles } }, phase: m.phase,
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    voteIn: g && m.phase === 'day' && g.readyAt !== null ? Math.max(0, g.readyAt + timing.grace - now) : null,
    step: m.status === 'play' && m.phase === 'night' ? m.step : -1, stepRole: step, steps: nightSteps(g ? g.counts : effectiveCounts(m)).length, stepList: nightSteps(g ? g.counts : effectiveCounts(m)),
    roles: counts, rolesIssue: m.status === 'lobby' ? rolesBlock(counts, humans(m).length) : null, preset: presetFor(humans(m).length),
    aiAvailable: aiAvailable(),
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
      userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
      voted: m.phase === 'vote' && !!g?.votes[p.userId], ready: (m.phase === 'day' && !!g?.ready.has(p.userId)) || ((m.phase === 'reveal' || m.phase === 'death') && !!g?.cont.has(p.userId)),
    })),
    me: {
      playing: me, notes: me && g ? (g.notes[viewerUserId] ?? []).map(x => ({ ...x })) : [], act,
      vote: me && m.phase === 'vote' ? g!.votes[viewerUserId] ?? null : null, ready: me && (m.phase === 'day' ? !!g!.ready.has(viewerUserId) : (m.phase === 'reveal' || m.phase === 'death') ? g!.cont.has(viewerUserId) : false),
    },
    reveal: revealInfo,
    final: m.status === 'results' && g && o && v && g.endRoles && g.endMid ? {
      start: g.start, end: g.endRoles, midStart: g.mid0, midEnd: g.endMid, chron: g.chron,
      votes: Object.entries(g.votes).map(([from, to]) => ({ from, to })), counts: o.counts, dead: o.dead, shots: o.shots,
      verdict: { town: v.town, mafia: v.mafia, jester: v.jester, winners: v.winners },
      story: { state: m.story, text: m.storyText },
    } : null,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

export const oneVoiceRoom = (matchId: string): string => `one_${matchId}`;
export const oneVoiceRights = voiceRights('one', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];
export { roleAt };
