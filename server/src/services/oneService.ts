/**
 * აზაზელი — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in oneCore.ts. This file is the table: who sits, the phase and its clock (deal -> night -> day -> vote
 * [-> runoff] -> reveal -> expulsion -> night ... -> results), and the one rule that matters most: where the demons are
 * lives HERE only. `stateFor` sends each viewer whether HE is possessed, never anybody else's state, until the table
 * expels somebody (then only "possessed or not" of that person) or the game is over. The night is the same length and
 * shows the same thing whoever acts, so neither the screens nor the timing give anything away.
 */
import { randomBytes } from 'crypto';
import {
  type Role, type Demon, type Move, type Winner, type OneSettings, type RoleCounts,
  ENGINE, MIN_PLAYERS, MAX_PLAYERS, TWO_AZAZEL_MIN, EXORCIST_WINDOW, DEFAULT_SETTINGS, cleanSettings, settingsIssue, roleCounts, pickHosts, cleanProtect, autoProtect, moveDemons, resolveRound, judge, fastMode,
} from './oneCore.js';
import { E, BOT_LINES } from './oneStrings.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, chatHistory, chatMute, type ChatLine } from './tableChat.js';
import { aiAvailable, generateStory, type StoryInput } from './oneAi.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const DEAL_MS = 8_000;
export const VOTE_MS = 45_000;
/** Once everybody has voted: this long to change a mind. */
export const LOCK_MS = 3_000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export const REVEAL_MS = 12_000;
export const HOLD_MS = 6_000;
/** The expelled one and what was inside. */
export const EXPEL_MS = 9_000;
export const EXPEL_HOLD_MS = 4_000;
/** Everybody is ready to vote: the vote opens after this notice. */
export const GRACE_MS = 3_000;
/** A finished game stays on the screen this long (the journey and the votes are read here) before everybody goes back to the lobby. */
export const RESULTS_MS = 180_000;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;

export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export interface OnePlayer extends Seat { left: boolean }

export interface DayRecord {
  day: number;
  votes: Record<string, string>; counts: Record<string, number>;
  runoff: null | { candidates: string[]; votes: Record<string, string>; counts: Record<string, number> };
  expelled: string | null; possessed: boolean | null;
}
export interface NightRecord { n: number; protectedId: string | null; auto: boolean }

interface Game {
  no: number;
  seats: string[];
  names: Record<string, string>;
  roles: Record<string, 'exorcist' | 'citizen'>;
  exorcistId: string | null;
  demons: Demon[];
  /** The expelled, in order, and whether a demon was in them. */
  out: Array<{ id: string; day: number; possessed: boolean }>;
  nights: NightRecord[]; days: DayRecord[];
  /** 1-based number of the current night / day. */
  n: number;
  /** What each seat has been told about HIMSELF: n = 0 after the deal, then every morning. */
  log: Record<string, Array<{ n: number; possessed: boolean }>>;
  nightAt: number; protect: string | null;
  round: 'main' | 'runoff'; votes: Record<string, string>; votes2: Record<string, string>; candidates: string[];
  ready: Set<string>;
  /** "Continue" on the vote reveal and the expulsion; when everybody here was ready to vote; when the phase began. */
  cont: Set<string>; readyAt: number | null; phaseAt: number;
  /** Bots: when each one's next move is due in this phase (cleared when the phase changes), and what it has already done. */
  botKey: string; botAt: Map<string, number>; botDone: Set<string>;
  expel: null | { id: string | null; possessed: boolean | null };
  winner: Winner | null;
  winners: string[];
}

export interface OneMatch extends Table<OnePlayer> {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; deadline: number;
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
/** Test-only: shorter phases. */
const timing = { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS };
export function _setTiming(t: Partial<typeof timing> | null): void { Object.assign(timing, { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS }, t ?? {}); }
if (fastMode()) _setTiming({ deal: 2800, vote: 6000, reveal: 5500, lock: 800, hold: 1500, expel: 6500, expelHold: 800, grace: 800 });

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
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, ...(fastMode() ? { night: 4, day: 25 } : {}) },
    phase: 'deal', deadline: 0, game: null, gameNo: 0, story: 'off', storyText: null, createdAt: now, idleSince: null,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('one', hostId), nudgedAt: new Map(),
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
  if (m.status !== 'lobby') {   // a game is going on: watch it, and sit down when the next one starts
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
export const listMatches = (): OneListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = (): OneWatchItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────
// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = OneMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

/** The roles that would be dealt to the people at the table now. */
export const effectiveCounts = (m: Pick<OneMatch, 'settings' | 'players'>): RoleCounts => roleCounts(m.settings, humans(m).length);

export function startBlock(m: OneMatch): string | null {
  const n = humans(m).length;
  if (n < MIN_PLAYERS) return E.minPlayers(MIN_PLAYERS);
  if (humans(m).filter(p => p.connected).length < n) return E.offline;
  if (settingsIssue(m.settings, n)) return E.twoAzazels(TWO_AZAZEL_MIN);
  return null;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlySettings);
  if (m.status !== 'lobby') return no(E.started);
  const next = cleanSettings(input, m.settings);
  // Two Azazels are chosen only while the table is big enough (a table that shrinks later is stopped at the start).
  if (next.azazels === 2 && m.settings.azazels !== 2 && settingsIssue(next, humans(m).length)) return no(E.twoAzazels(TWO_AZAZEL_MIN));
  m.settings = next;
  return { ok: true, match: m };
}

const aliveIds = (g: Game): string[] => g.seats.filter(s => !g.out.some(o => o.id === s));
const isAlive = (g: Game, id: string): boolean => g.seats.includes(id) && !g.out.some(o => o.id === id);
const liveDemons = (g: Game): Demon[] => g.demons.filter(d => d.alive);
const hostsNow = (g: Game): string[] => liveDemons(g).map(d => d.host);
const exWindowMs = (m: OneMatch): number => Math.round(m.settings.night * 1000 * EXORCIST_WINDOW);

function beginGame(m: OneMatch, now: number): void {
  const seats = shuffle(humans(m).map(p => p.userId));
  const hosts = pickHosts(seats, m.settings.azazels, rng);
  const exorcistId = m.settings.exorcist ? seats[Math.floor(rng() * seats.length)]! : null;
  m.gameNo++;
  m.game = {
    no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])),
    roles: Object.fromEntries(seats.map(s => [s, s === exorcistId ? 'exorcist' as const : 'citizen' as const])), exorcistId,
    demons: hosts.map(h => ({ host: h, alive: true, trail: [h] })), out: [], nights: [], days: [], n: 0,
    log: Object.fromEntries(seats.map(s => [s, [{ n: 0, possessed: hosts.includes(s) }]])),
    nightAt: 0, protect: null, round: 'main', votes: {}, votes2: {}, candidates: [], ready: new Set(), cont: new Set(), readyAt: null, phaseAt: now,
    botKey: '', botAt: new Map(), botDone: new Set(), expel: null, winner: null, winners: [],
  };
  m.story = 'off'; m.storyText = null;
  m.status = 'play'; m.phase = 'deal'; m.deadline = now + timing.deal;
}

export function startMatch(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlyStart);
  if (m.status !== 'lobby') return no(E.started);
  const why = startBlock(m);
  if (why) return no(why);
  gameStarts(m);
  for (const p of m.players) p.left = false;
  beginGame(m, now);
  return { ok: true, match: m };
}

// ── The clock ───────────────────────────────────────────────────────────────────

/** Everybody who still has a say: alive, here and connected. Nobody waits for the rest. */
const voters = (m: OneMatch): OnePlayer[] => { const g = m.game!; return humans(m).filter(p => p.connected && isAlive(g, p.userId)); };

export interface TickOut { changed: boolean }

export function advance(m: OneMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play' || !m.game) return null;
  const g = m.game;
  switch (m.phase) {
    case 'deal':
      if (now < m.deadline) return null;
      return startNight(m, now);
    case 'night':
      if (now < m.deadline) return botsAct(m, now) ? { changed: true } : null;
      return endNight(m, now);
    case 'day': {
      const who = voters(m);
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
      if (now >= m.deadline) return closeVote(m, now);
      const votes = g.round === 'main' ? g.votes : g.votes2;
      const who = voters(m);
      const allIn = who.length > 0 && who.every(p => votes[p.userId]);
      if (allIn && m.deadline > now + timing.lock) { m.deadline = now + timing.lock; return { changed: true }; }
      return botsAct(m, now) ? { changed: true } : null;
    }
    case 'reveal':
    case 'expel': {
      const who = voters(m);
      const hold = m.phase === 'reveal' ? timing.hold : timing.expelHold;
      const all = who.length > 0 && who.every(p => g.cont.has(p.userId));
      if (now >= m.deadline || (all && now - g.phaseAt >= hold)) return m.phase === 'reveal' ? afterReveal(m, now) : afterExpel(m, now);
      return botsAct(m, now) ? { changed: true } : null;
    }
    default: return null;
  }
}

function startNight(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  // Checked here too, so no game can ever start a night that is already decided.
  const w = judge(aliveIds(g).length, hostsNow(g).length);
  if (w) { g.winner = w; return finish(m, now); }
  g.n++;
  m.phase = 'night'; m.deadline = now + m.settings.night * 1000; g.nightAt = now; g.protect = null; g.phaseAt = now;
  return { changed: true };
}

/** The night is over: the exorcist's protection (or a random one), then every demon moves. Everybody is told about himself only. */
function endNight(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  const alive = aliveIds(g);
  let protectedId: string | null = null, auto = false;
  if (g.exorcistId && alive.includes(g.exorcistId)) {
    protectedId = g.protect && g.protect !== g.exorcistId && alive.includes(g.protect) ? g.protect : null;
    if (!protectedId) { protectedId = autoProtect(g.exorcistId, alive, rng); auto = true; }
  }
  const moves: Move[] = moveDemons(alive, g.demons, protectedId, rng);
  for (const mv of moves) { const d = g.demons[mv.demon]!; d.host = mv.to; d.trail.push(mv.to); }
  g.nights.push({ n: g.n, protectedId, auto });
  const hosts = hostsNow(g);
  for (const s of alive) g.log[s]!.push({ n: g.n, possessed: hosts.includes(s) });
  m.phase = 'day'; m.deadline = now + m.settings.day * 1000;
  g.ready = new Set(); g.readyAt = null; g.phaseAt = now; g.votes = {}; g.votes2 = {}; g.candidates = []; g.round = 'main'; g.expel = null;
  return { changed: true };
}

function openVote(m: OneMatch, now: number): TickOut { m.phase = 'vote'; m.deadline = now + timing.vote; m.game!.readyAt = null; m.game!.phaseAt = now; return { changed: true }; }

function closeVote(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  m.phase = 'reveal'; m.deadline = now + timing.reveal; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

/** After the votes were shown: a tie at the top goes to ONE runoff among the tied; otherwise somebody is expelled, or nobody. */
function afterReveal(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  const r = resolveRound(g.round === 'main' ? g.votes : g.votes2);
  if (g.round === 'main' && r.tied.length > 1) {
    g.round = 'runoff'; g.candidates = r.tied; g.votes2 = {};
    m.phase = 'vote'; m.deadline = now + timing.vote; g.phaseAt = now; g.cont = new Set();
    return { changed: true };
  }
  const id = r.expelled;
  let possessed: boolean | null = null;
  if (id) {
    const d = g.demons.find(x => x.alive && x.host === id);
    possessed = !!d;
    if (d) d.alive = false;
    g.out.push({ id, day: g.n, possessed });
  }
  const main = resolveRound(g.votes);
  g.days.push({
    day: g.n, votes: { ...g.votes }, counts: main.counts,
    runoff: g.round === 'runoff' ? { candidates: [...g.candidates], votes: { ...g.votes2 }, counts: resolveRound(g.votes2).counts } : null,
    expelled: id, possessed,
  });
  g.expel = { id, possessed };
  g.winner = judge(aliveIds(g).length, hostsNow(g).length);
  m.phase = 'expel'; m.deadline = now + timing.expel; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

function afterExpel(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  return g.winner ? finish(m, now) : startNight(m, now);
}

function finish(m: OneMatch, now: number): TickOut {
  const g = m.game!;
  g.winners = g.winner === 'citizens' ? [...g.seats] : hostsNow(g);
  m.status = 'results'; m.phase = 'results'; m.deadline = now + RESULTS_MS;
  if (recorder && countsForRewards(m)) {
    try { recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s]!, won: g.winners.includes(s) }))), winners: g.winners }); } catch { /* the board is not worth a game */ }
  }
  if (m.settings.ai && aiAvailable()) requestStory(m);
  return { changed: true };
}

// ── Bots (the host seats them in the lobby; they play from the same public facts a player has) ──

export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m) return no(E.noRoom);
  const r = addBotSeat<OnePlayer>(m, 'lobby', 'one', byUserId, b => ({ ...b, left: false }), rng);
  return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId: string, byUserId: string, botId: string): Done {
  const m = matches.get(matchId);
  return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.noBot);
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

function botsAct(m: OneMatch, now: number): boolean {
  const g = m.game;
  if (!g) return false;
  const bots = aliveIds(g).filter(id => m.players.some(p => p.userId === id && p.bot && !p.left));
  if (bots.length === 0) return false;
  const key = `${m.phase}:${g.n}:${g.round}`;
  if (g.botKey !== key) { g.botKey = key; g.botAt = new Map(); g.botDone = new Set(); }
  let did = false;
  for (const id of bots) {
    if (m.phase === 'night') {
      // The exorcist bot protects a random other player, always inside his window.
      if (id !== g.exorcistId || g.protect) continue;
      if (!botWhen(g, `prot:${id}`, now, 300, Math.max(400, exWindowMs(m) * 0.7))) continue;
      const t = autoProtect(id, aliveIds(g), rng);
      if (t) { g.protect = t; did = true; }
    } else if (m.phase === 'day') {
      const dayMs = m.settings.day * 1000;
      for (const i of [0, 1]) {
        // 0–2 short lines, each only sometimes; never anything about who is possessed.
        if (!g.botAt.has(`say${i}:${id}`) && rng() < 0.45) g.botDone.add(`say${i}:${id}`);
        if (botWhen(g, `say${i}:${id}`, now, 2000 + i * 5000, Math.max(3000, dayMs * 0.5))) {
          const line = chatSay(m, id, BOT_LINES[Math.floor(rng() * BOT_LINES.length)], now);
          if (line && typeof line !== 'string') botChatHook?.(m, line);
        }
      }
      if (!g.ready.has(id) && botWhen(g, `ready:${id}`, now, 2500, Math.max(3500, Math.min(20_000, dayMs * 0.6)))) { g.ready.add(id); did = true; }
    } else if (m.phase === 'reveal' || m.phase === 'expel') {
      const lo = (m.phase === 'reveal' ? timing.hold : timing.expelHold) + 300;
      if (!g.cont.has(id) && botWhen(g, `cont:${id}`, now, lo, lo + 2500)) { g.cont.add(id); did = true; }
    } else if (m.phase === 'vote') {
      const votes = g.round === 'main' ? g.votes : g.votes2;
      if (votes[id] || !botWhen(g, `vote:${id}`, now, 800, Math.max(1200, Math.min(6000, timing.vote * 0.4)))) continue;
      const pool = (g.round === 'main' ? aliveIds(g) : g.candidates).filter(s => s !== id);
      if (pool.length === 0) continue;
      votes[id] = pool[Math.floor(rng() * pool.length)]!; did = true;
    }
  }
  return did;
}

// ── The story (optional, and never waited for) ──────────────────────────────────

function storyInput(m: OneMatch): StoryInput {
  const g = m.game!;
  const n = (id: string) => g.names[id] ?? '?';
  const hostNights = (id: string): number[] => g.demons.flatMap(d => d.trail.map((h, k) => (h === id ? k : -1)).filter(k => k >= 0));
  return {
    players: g.seats.map(s => {
      const o = g.out.find(x => x.id === s);
      return { name: n(s), role: g.roles[s] === 'exorcist' ? 'ეგზორცისტი' : 'მოქალაქე', expelledOnDay: o?.day ?? null, wasPossessedWhenExpelled: o ? o.possessed : null, possessedAtNights: hostNights(s) };
    }),
    nights: g.nights.map(x => ({ ღამე: x.n, ეგზორცისტმა_დაიცვა: x.protectedId ? n(x.protectedId) : null })),
    days: g.days.map(d => ({ დღე: d.day, ხმები: Object.entries(d.votes).map(([from, to]) => `${n(from)} → ${n(to)}`), გააძევეს: d.expelled ? n(d.expelled) : null, იყო_შეპყრობილი: d.possessed })),
    demonTrails: g.demons.map(d => d.trail.map(n)),
    winner: g.winner === 'citizens' ? 'ხალხმა გაიმარჯვა' : 'აზაზელმა გაიმარჯვა',
    winners: g.winners.map(n),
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
const inGame = (m: OneMatch, id: string): boolean => seated(m, id) && isAlive(m.game!, id);

/** The exorcist's choice (an alive player other than himself), accepted during the first part of the night and changeable until it ends. */
export function act(matchId: string, userId: string, raw: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const g = m.game;
  if (g.exorcistId !== userId) return no(E.notExorcist);
  if (now - g.nightAt > exWindowMs(m)) return no(E.tooLate);
  const t = cleanProtect(userId, aliveIds(g), raw && typeof raw === 'object' ? (raw as Record<string, unknown>).target : raw);
  if (!t) return no(E.badAction);
  g.protect = t;
  return { ok: true, match: m };
}

/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the expulsion. */
export function ready(matchId: string, userId: string, on: boolean = true): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const set = m.phase === 'day' ? m.game.ready : m.phase === 'reveal' || m.phase === 'expel' ? m.game.cont : null;
  if (!set) return no(E.notNow);
  if (on) set.add(userId); else set.delete(userId);
  return { ok: true, match: m };
}

/** A secret vote for one other alive player (in a runoff: one of the tied); it can be changed until the vote closes. */
export function vote(matchId: string, userId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const g = m.game;
  if (typeof target !== 'string' || target === userId || !isAlive(g, target) || (g.round === 'runoff' && !g.candidates.includes(target))) return no(E.badVote);
  (g.round === 'main' ? g.votes : g.votes2)[userId] = target;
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
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
  m.status = 'lobby'; m.phase = 'deal'; m.game = null; m.story = 'off'; m.storyText = null;
  return { ok: true, match: m };
}

/** "ახალი რიტუალი": same room and settings, a new game at once (two Azazels fall back to one when the table is too small now). */
export function again(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  const r = rematch(matchId, byUserId);
  if (!r.ok) return r;
  if (settingsIssue(m.settings, humans(m).length)) m.settings = { ...m.settings, azazels: 1 };
  return startMatch(matchId, byUserId, now);
}

export const activeMatches = (): OneMatch[] => [...matches.values()].filter(m => m.status === 'play');


// ── The table chat: the living and the ghost channel ────────────────────────────

/**
 * While a game is going on there are TWO channels. The living talk to everybody (lobby, day, vote, reveal, expulsion, results);
 * the deal and the night are silent for the living: it is the atmosphere and it keeps secrets (a possessed player cannot signal,
 * nobody can coordinate during the move of the demon). The ghosts — the expelled and the watchers — have a channel of their own
 * that the living never see (and may write in at night too: nothing they say can reach the living). Outside a game
 * (lobby, results) everybody sees everything.
 */
export function isGhost(m: OneMatch, userId: string): boolean {
  if (m.status !== 'play' || !m.game) return false;
  if (m.players.some(p => p.userId === userId)) return m.game.seats.includes(userId) && !isAlive(m.game, userId);
  return m.spectators.some(s => s.userId === userId);
}
/** The living cannot write in the deal and the night. */
export const chatClosed = (m: OneMatch, userId: string): boolean => m.status === 'play' && (m.phase === 'deal' || m.phase === 'night') && !isGhost(m, userId);

/** Writes a line (a ghost's is marked `watcher: true` and goes to the ghosts only), or why not: 'night', 'slow', 'muted', 'hidden'; null = not at this table. */
export function say(m: OneMatch, userId: string, text: unknown, now: number = Date.now()): { line: ChatLine; ghost: boolean } | string | null {
  if (chatClosed(m, userId)) return 'night';
  const ghost = isGhost(m, userId);
  const r = chatSay(m, userId, text, now);
  if (r === null || typeof r === 'string') return r;
  if (ghost) r.watcher = true;
  return { line: r, ghost };
}
/** Who sees a line: everybody, or (a ghost's) the ghosts only. */
export function audience(m: OneMatch, ghost: boolean): Seat[] {
  const all: Seat[] = [...m.players, ...m.spectators];
  return ghost ? all.filter(s => isGhost(m, s.userId)) : all;
}
/** What a viewer is given when he sits down or comes back: the ghost channel only if he is a ghost. */
export function history(m: OneMatch, viewerUserId: string): ChatLine[] {
  const lines = chatHistory(m);
  if (m.status !== 'play') return lines;
  return isGhost(m, viewerUserId) ? lines : lines.filter(l => !l.watcher);
}
export { chatMute };

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface OneFinal {
  winner: Winner; winners: string[];
  roles: Record<string, 'exorcist' | 'citizen'>;
  /** Each demon's way: its host at the start, then after every night (it stops where the demon was destroyed). */
  demons: Array<{ trail: string[]; destroyedDay: number | null }>;
  nights: NightRecord[]; days: DayRecord[]; out: Array<{ id: string; day: number; possessed: boolean }>;
  story: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}

export interface OneState {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; left: number;
  /** Day: everybody is ready, the vote opens in this many ms (null = not yet). */
  voteIn: number | null;
  /** The number of the night / day now (0 = the deal). */
  n: number;
  /** The first part of the night, in ms, in which the exorcist chooses (the same figure for everybody). */
  exWindow: number;
  /** The roles in the game: how many of each (never who). */
  roles: RoleCounts;
  settingsIssue: string | null;
  aiAvailable: boolean;
  players: Array<{ userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; voted: boolean; ready: boolean; alive: boolean; out: { day: number; possessed: boolean } | null }>;
  me: {
    playing: boolean; alive: boolean;
    role: 'exorcist' | 'citizen' | null;
    /** Is the evil in ME now (alive players only; changes only in the morning). Nobody else's is ever sent. */
    possessed: boolean | null;
    /** What I was told about myself, in order: 0 = after the deal, then each morning. */
    log: Array<{ n: number; possessed: boolean }>;
    /** The exorcist's step: whether it can still be chosen, and his choice. */
    act: { open: boolean; target: string | null } | null;
    vote: string | null; ready: boolean;
  };
  /** The vote that was just held (who voted whom), from the reveal on. */
  reveal: null | { round: 'main' | 'runoff'; votes: Array<{ from: string; to: string }>; counts: Record<string, number>; tied: string[]; candidates: string[] };
  /** The runoff's candidates while it is voted on. */
  candidates: string[];
  expel: null | { id: string | null; possessed: boolean | null; over: boolean; winner: Winner | null };
  final: OneFinal | null;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
  seatsFree: number;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: OneMatch, viewerUserId: string, now: number = Date.now()): OneState {
  const g = m.game;
  const me = !!g && seated(m, viewerUserId);
  const alive = !!g && me && isAlive(g, viewerUserId);
  const exOpen = !!g && me && m.phase === 'night' && g.exorcistId === viewerUserId && alive && now - g.nightAt <= exWindowMs(m);
  const reveal: OneState['reveal'] = g && m.status === 'play' && m.phase === 'reveal'
    ? (() => {
      const votes = g.round === 'main' ? g.votes : g.votes2;
      const r = resolveRound(votes);
      return { round: g.round, votes: Object.entries(votes).map(([from, to]) => ({ from, to })), counts: r.counts, tied: g.round === 'main' ? r.tied : [], candidates: g.round === 'runoff' ? [...g.candidates] : [] };
    })() : null;
  const over = !!g?.winner;
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings }, phase: m.phase,
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    voteIn: g && m.phase === 'day' && g.readyAt !== null ? Math.max(0, g.readyAt + timing.grace - now) : null,
    n: g && m.status !== 'lobby' ? g.n : 0, exWindow: exWindowMs(m),
    roles: g ? { azazel: g.demons.length, exorcist: g.exorcistId ? 1 : 0, citizen: g.seats.length - g.demons.length - (g.exorcistId ? 1 : 0) } : effectiveCounts(m),
    settingsIssue: m.status === 'lobby' ? (settingsIssue(m.settings, humans(m).length) ? E.twoAzazels(TWO_AZAZEL_MIN) : null) : null,
    aiAvailable: aiAvailable(),
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => {
      const o = g?.out.find(x => x.id === p.userId) ?? null;
      return {
        userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
        voted: m.phase === 'vote' && !!g && !!(g.round === 'main' ? g.votes : g.votes2)[p.userId],
        ready: !!g && ((m.phase === 'day' && g.ready.has(p.userId)) || ((m.phase === 'reveal' || m.phase === 'expel') && g.cont.has(p.userId))),
        alive: !g || m.status === 'lobby' ? true : !o, out: o ? { day: o.day, possessed: o.possessed } : null,
      };
    }),
    me: {
      playing: me, alive,
      role: me && g ? g.roles[viewerUserId] ?? null : null,
      possessed: alive && g ? g.log[viewerUserId]?.at(-1)?.possessed ?? false : null,
      log: me && g ? (g.log[viewerUserId] ?? []).map(x => ({ ...x })) : [],
      act: g && me && g.exorcistId === viewerUserId && alive && m.phase === 'night' ? { open: exOpen, target: g.protect } : null,
      vote: alive && m.phase === 'vote' && g ? (g.round === 'main' ? g.votes : g.votes2)[viewerUserId] ?? null : null,
      ready: alive && !!g && (m.phase === 'day' ? g.ready.has(viewerUserId) : (m.phase === 'reveal' || m.phase === 'expel') ? g.cont.has(viewerUserId) : false),
    },
    reveal,
    candidates: g && m.phase === 'vote' && g.round === 'runoff' ? [...g.candidates] : [],
    expel: g && m.phase === 'expel' && g.expel ? { id: g.expel.id, possessed: g.expel.possessed, over, winner: over ? g.winner : null } : null,
    final: m.status === 'results' && g && g.winner ? {
      winner: g.winner, winners: g.winners, roles: g.roles,
      demons: g.demons.map(d => ({ trail: [...d.trail], destroyedDay: d.alive ? null : g.out.find(o => o.id === d.host)?.day ?? null })),
      nights: g.nights.map(x => ({ ...x })), days: g.days, out: g.out.map(x => ({ ...x })),
      story: { state: m.story, text: m.storyText },
    } : null,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

export const oneVoiceRoom = (matchId: string): string => `one_${matchId}`;
const baseVoiceRights = voiceRights('one', id => matches.get(id) ?? null);
/**
 * Who may be HEARD in the room `one_<id>`: the people at the table, but not the expelled while the game is on (they are ghosts:
 * they listen, they never talk to the living) and never a watcher. And NOBODY while the game is on and it is not the day: the deal,
 * the night, the vote, its reveal and the expulsion are silent (voices are for the day's discussion, the lobby and the results).
 * A token (or a p2p join) made in a closed phase is listen-only, so the client re-joins when the day comes; the p2p relay asks again for
 * every packet (p2pVoice.ts), and every client also mutes what it hears while the phase is closed (client/src/components/one/OneRoom.tsx).
 */
export const voiceOpen = (m: Pick<OneMatch, 'status' | 'phase'>): boolean => m.status !== 'play' || m.phase === 'day';
export const oneVoiceRights = (room: string, identity: string): { canPublish: boolean } | null => {
  const r = baseVoiceRights(room, identity);
  if (!r || !r.canPublish) return r;
  const m = matches.get(room.slice('one_'.length));
  return { canPublish: !(m && (isGhost(m, identity) || !voiceOpen(m))) };
};
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
