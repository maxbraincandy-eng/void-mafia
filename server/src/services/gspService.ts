/**
 * ჭორიანი სოფელი — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in gspCore.ts. This file is the table: who sits, the phase and its clock (deal -> night -> morning -> day -> vote
 * [-> runoff] -> reveal -> expel -> night ... -> results), and the one rule that matters most: who the Gossipers are lives HERE only.
 * `stateFor` sends each viewer his OWN role (and, if he is a Gossiper at night, his own options); the village board is public; the rest
 * comes only with an expulsion (only "gossiper / innocent") or the end of the game. The night has the same length and the same
 * screen for everybody, so neither the screens nor the timing give anything away.
 */
import { randomBytes } from 'crypto';
import {
  type Role, type Winner, type GspSettings, type RoleCounts,
  ENGINE, MIN_PLAYERS, MAX_PLAYERS, TWO_GOSSIPER_MIN, DEFAULT_SETTINGS, cleanSettings, settingsIssue, roleCounts, pickGossipers, resolveRound, judge, fastMode,
  drawOptions, validTargets, pickOne, listenerCount, pickListeners, renderRumor, templateText,
} from './gspCore.js';
import { E, BOT_LINES } from './gspStrings.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, chatHistory, chatMute, type ChatLine } from './tableChat.js';
import { aiAvailable, generateRecap, type RecapInput } from './gspAi.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const DEAL_MS = 7_000;
/** The morning: the rumor pops on the board, is typed out, and the silenced are named. */
export const MORNING_MS = 9_000;
export const VOTE_MS = 45_000;
/** Once everybody has voted: this long to change a mind. */
export const LOCK_MS = 3_000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export const REVEAL_MS = 12_000;
export const HOLD_MS = 6_000;
/** The expelled one and what was found out. */
export const EXPEL_MS = 9_000;
export const EXPEL_HOLD_MS = 4_000;
/** Everybody is ready to vote: the vote opens after this notice. */
export const GRACE_MS = 3_000;
/** A finished game stays on the screen this long (the chronicle is read here) before everybody goes back to the lobby. */
export const RESULTS_MS = 180_000;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;

export type GspStatus = 'lobby' | 'play' | 'results';
export type GspPhase = 'deal' | 'night' | 'morning' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export interface GspPlayer extends Seat { left: boolean; /** "🙈 არ მინდა ჩემზე ჭორები": never offered as a target. */ noGossip: boolean }

export interface DayRecord {
  day: number;
  votes: Record<string, string>; counts: Record<string, number>;
  runoff: null | { candidates: string[]; votes: Record<string, string>; counts: Record<string, number> };
  expelled: string | null; gossiper: boolean | null;
}
/** One rumor as it was: who said it, about whom, which template, the finished text and who heard it. */
export interface RumorRecord { by: string; target: string; tpl: number; text: string; listeners: string[] }
export interface NightRecord { n: number; rumors: RumorRecord[]; silenced: string[] }
interface NightPick { target: string | null; opts: number[]; rumor: number | null }

interface Game {
  no: number;
  seats: string[];
  names: Record<string, string>;
  roles: Record<string, Role>;
  gossipers: string[];
  noGossip: Set<string>;
  out: Array<{ id: string; day: number; gossiper: boolean }>;
  nights: NightRecord[]; days: DayRecord[];
  /** 1-based number of the current night / day. */
  n: number;
  /** The Gossipers' choices for the night that is going on. */
  picks: Record<string, NightPick>;
  usedTpl: Set<number>;
  /** Who may not speak, react or use the voice (from the morning to the next night). */
  silenced: Set<string>;
  round: 'main' | 'runoff'; votes: Record<string, string>; votes2: Record<string, string>; candidates: string[];
  ready: Set<string>;
  cont: Set<string>; readyAt: number | null; phaseAt: number;
  botKey: string; botAt: Map<string, number>; botDone: Set<string>;
  expel: null | { id: string | null; gossiper: boolean | null };
  winner: Winner | null;
  winners: string[];
}

export interface GspMatch extends Table<GspPlayer> {
  id: string; code: string; status: GspStatus; hostId: string; maxPlayers: number; settings: GspSettings;
  phase: GspPhase; deadline: number;
  game: Game | null;
  gameNo: number;
  recap: 'off' | 'pending' | 'ready' | 'failed'; recapText: string | null;
  createdAt: number; idleSince: number | null;
}

export interface GspRecord { at: number; bots?: boolean; players: Array<{ userId: string; nickname: string; won: boolean }>; winners: string[] }
let recorder: ((r: GspRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: GspRecord) => void) | null): void { recorder = fn; }
let botChatHook: ((m: GspMatch, line: ChatLine) => void) | null = null;
export function setBotChatHook(fn: ((m: GspMatch, line: ChatLine) => void) | null): void { botChatHook = fn; }
let changeHook: ((m: GspMatch) => void) | null = null;
export function setChangeHook(fn: ((m: GspMatch) => void) | null): void { changeHook = fn; }
let recapGen: (i: RecapInput) => Promise<string | null> = i => generateRecap(i);
export function _setRecapGen(fn: ((i: RecapInput) => Promise<string | null>) | null): void { recapGen = fn ?? (i => generateRecap(i)); }

let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }
/** Test-only: shorter phases. */
const timing = { deal: DEAL_MS, morning: MORNING_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS };
export function _setTiming(t: Partial<typeof timing> | null): void { Object.assign(timing, { deal: DEAL_MS, morning: MORNING_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS }, t ?? {}); }
if (fastMode()) _setTiming({ deal: 4500, morning: 3500, vote: 6000, reveal: 5500, lock: 800, hold: 1500, expel: 6500, expelHold: 800, grace: 800 });

const matches = new Map<string, GspMatch>();
const playerMatch = new Map<string, string>();
const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
/** Everyone seated (bots too): they are dealt cards, vote and win like anyone. */
const humans = (m: Pick<GspMatch, 'players'>): GspPlayer[] => m.players.filter(p => !p.left);
/** The people: no bots. A room with none is over, the host is one of them, and only they keep it alive. */
const real = (m: Pick<GspMatch, 'players'>): GspPlayer[] => m.players.filter(p => !p.left && !p.bot);
const seatOf = (userId: string, socketId: string, nickname: string, who: Who | undefined): GspPlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false, noGossip: false });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): GspMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): GspMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: GspMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): GspMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): GspMatch {
  const id = randomBytes(8).toString('hex');
  const m: GspMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, ...(fastMode() ? { night: 4, day: 25 } : {}) },
    phase: 'deal', deadline: 0, game: null, gameNo: 0, recap: 'off', recapText: null, createdAt: now, idleSince: null,
    players: [], spectators: [], kicked: new Set(), ...bornPrivate('gsp', hostId), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: GspMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: GspMatch; isNew: boolean } | null {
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

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: GspMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(real(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): GspMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (real(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/** In the lobby the seat goes. In a game the seat stays (the card is still on the table), the person is "gone". */
function removePlayer(m: GspMatch, userId: string): GspMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (real(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(real(m)) ?? m.hostId;
  return m;
}
export function leaveMatch(matchId: string, userId: string): GspMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: GspMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target || (target.bot && m.status !== 'lobby')) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): GspMatch | null {
  const m = matches.get(matchId);
  return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: GspPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): GspMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as GspPlayer).left) { playerMatch.delete(userId); return null; }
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

export interface GspListItem { id: string; code: string; hostName: string; playerCount: number; bots: number; maxPlayers: number; status: GspStatus }
export interface GspWatchItem extends GspListItem { spectatorCount: number }
const listItem = (m: GspMatch): GspListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = (): GspListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = (): GspWatchItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = GspMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

/** The roles that would be dealt to the people at the table now. */
export const effectiveCounts = (m: Pick<GspMatch, 'settings' | 'players'>): RoleCounts => roleCounts(m.settings, humans(m).length);

export function startBlock(m: GspMatch): string | null {
  const n = humans(m).length;
  if (n < MIN_PLAYERS) return E.minPlayers(MIN_PLAYERS);
  if (humans(m).filter(p => p.connected).length < n) return E.offline;
  if (settingsIssue(m.settings, n)) return E.twoGossipers(TWO_GOSSIPER_MIN);
  return null;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlySettings);
  if (m.status !== 'lobby') return no(E.started);
  const next = cleanSettings(input, m.settings);
  if (next.gossipers === 2 && m.settings.gossipers !== 2 && settingsIssue(next, humans(m).length)) return no(E.twoGossipers(TWO_GOSSIPER_MIN));
  m.settings = next;
  return { ok: true, match: m };
}

/** "🙈 არ მინდა ჩემზე ჭორები": each person's own switch, in the lobby only (so it cannot be flipped to dodge a rumor). */
export function setPrivacy(matchId: string, userId: string, on: boolean): Done {
  const m = matches.get(matchId);
  const p = m?.players.find(x => x.userId === userId);
  if (!m || !p) return no(E.noRoom);
  if (m.status !== 'lobby') return no(E.lobbyOnly);
  p.noGossip = !!on;
  return { ok: true, match: m };
}

const aliveIds = (g: Game): string[] => g.seats.filter(s => !g.out.some(o => o.id === s));
const isAlive = (g: Game, id: string): boolean => g.seats.includes(id) && !g.out.some(o => o.id === id);
const liveGossipers = (g: Game): string[] => g.gossipers.filter(id => isAlive(g, id));

function beginGame(m: GspMatch, now: number): void {
  const seats = shuffle(humans(m).map(p => p.userId));
  const gossipers = pickGossipers(seats, m.settings.gossipers, rng);
  m.gameNo++;
  m.game = {
    no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])),
    roles: Object.fromEntries(seats.map(s => [s, gossipers.includes(s) ? 'gossiper' as const : 'villager' as const])), gossipers,
    noGossip: new Set(humans(m).filter(p => p.noGossip).map(p => p.userId)),
    out: [], nights: [], days: [], n: 0, picks: {}, usedTpl: new Set(), silenced: new Set(),
    round: 'main', votes: {}, votes2: {}, candidates: [], ready: new Set(), cont: new Set(), readyAt: null, phaseAt: now,
    botKey: '', botAt: new Map(), botDone: new Set(), expel: null, winner: null, winners: [],
  };
  m.recap = 'off'; m.recapText = null;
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
const voters = (m: GspMatch): GspPlayer[] => { const g = m.game!; return humans(m).filter(p => p.connected && isAlive(g, p.userId)); };

export interface TickOut { changed: boolean }

export function advance(m: GspMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play' || !m.game) return null;
  const g = m.game;
  switch (m.phase) {
    case 'deal':
      if (now < m.deadline) return null;
      return startNight(m, now);
    case 'night':
      if (now < m.deadline) return botsAct(m, now) ? { changed: true } : null;
      return endNight(m, now);
    case 'morning':
      if (now < m.deadline) return null;
      return openDay(m, now);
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

/** The options a Gossiper is shown for a (new) target: four distinct templates, none already posted in this game. */
function offer(g: Game): number[] { return drawOptions(g.usedTpl, rng); }

function startNight(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  // Checked here too, so no game can ever start a night that is already decided.
  const w = judge(aliveIds(g).length, liveGossipers(g).length);
  if (w) { g.winner = w; return finish(m, now); }
  g.n++;
  g.silenced = new Set();
  g.picks = {};
  const alive = aliveIds(g);
  for (const id of liveGossipers(g)) g.picks[id] = { target: null, opts: validTargets(id, alive, g.noGossip).length ? offer(g) : [], rumor: null };
  m.phase = 'night'; m.deadline = now + m.settings.night * 1000; g.phaseAt = now;
  return { changed: true };
}

/** The night is over: every Gossiper's rumor is made (missing choices are filled at random), then each reaches its listeners. */
function endNight(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  const alive = aliveIds(g);
  const villagers = alive.filter(a => g.roles[a] === 'villager');
  const k = listenerCount(villagers.length);
  const rumors: RumorRecord[] = [];
  for (const id of liveGossipers(g)) {
    const pick = g.picks[id];
    const targets = validTargets(id, alive, g.noGossip);
    if (!pick || targets.length === 0) continue;
    let target = pick.target && targets.includes(pick.target) ? pick.target : null;
    if (!target) { target = pickOne(targets, rng)!; pick.opts = offer(g); pick.rumor = null; }
    const tpl = pick.rumor !== null && pick.opts.includes(pick.rumor) ? pick.rumor : pickOne(pick.opts, rng);
    if (tpl === null) continue;
    g.usedTpl.add(tpl);
    rumors.push({ by: id, target, tpl, text: renderRumor(tpl, g.names[target] ?? '?'), listeners: pickListeners(villagers, k, rng) });
  }
  shuffle(rumors);
  const silenced = [...new Set(rumors.flatMap(r => r.listeners))];
  g.silenced = new Set(silenced);
  g.nights.push({ n: g.n, rumors, silenced });
  g.picks = {};
  m.phase = 'morning'; m.deadline = now + timing.morning; g.phaseAt = now;
  return { changed: true };
}

function openDay(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  m.phase = 'day'; m.deadline = now + m.settings.day * 1000;
  g.ready = new Set(); g.readyAt = null; g.phaseAt = now; g.votes = {}; g.votes2 = {}; g.candidates = []; g.round = 'main'; g.expel = null;
  return { changed: true };
}

function openVote(m: GspMatch, now: number): TickOut { m.phase = 'vote'; m.deadline = now + timing.vote; m.game!.readyAt = null; m.game!.phaseAt = now; return { changed: true }; }

function closeVote(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  m.phase = 'reveal'; m.deadline = now + timing.reveal; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

/** After the votes were shown: a tie at the top goes to ONE runoff among the tied; otherwise somebody is expelled, or nobody. */
function afterReveal(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  const r = resolveRound(g.round === 'main' ? g.votes : g.votes2);
  if (g.round === 'main' && r.tied.length > 1) {
    g.round = 'runoff'; g.candidates = r.tied; g.votes2 = {};
    m.phase = 'vote'; m.deadline = now + timing.vote; g.phaseAt = now; g.cont = new Set();
    return { changed: true };
  }
  const id = r.expelled;
  let gossiper: boolean | null = null;
  if (id) { gossiper = g.roles[id] === 'gossiper'; g.out.push({ id, day: g.n, gossiper }); }
  const main = resolveRound(g.votes);
  g.days.push({
    day: g.n, votes: { ...g.votes }, counts: main.counts,
    runoff: g.round === 'runoff' ? { candidates: [...g.candidates], votes: { ...g.votes2 }, counts: resolveRound(g.votes2).counts } : null,
    expelled: id, gossiper,
  });
  g.expel = { id, gossiper };
  g.winner = judge(aliveIds(g).length, liveGossipers(g).length);
  m.phase = 'expel'; m.deadline = now + timing.expel; g.cont = new Set(); g.phaseAt = now;
  return { changed: true };
}

function afterExpel(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  return g.winner ? finish(m, now) : startNight(m, now);
}

function finish(m: GspMatch, now: number): TickOut {
  const g = m.game!;
  g.silenced = new Set();
  g.winners = g.winner === 'villagers' ? g.seats.filter(s => g.roles[s] === 'villager') : [...g.gossipers];
  m.status = 'results'; m.phase = 'results'; m.deadline = now + RESULTS_MS;
  if (recorder && countsForRewards(m)) {
    try { recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s]!, won: g.winners.includes(s) }))), winners: g.winners }); } catch { /* the board is not worth a game */ }
  }
  if (m.settings.ai && aiAvailable()) requestRecap(m);
  return { changed: true };
}

// ── Bots (the host seats them in the lobby; they play from the same public facts a player has) ──

export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m) return no(E.noRoom);
  const r = addBotSeat<GspPlayer>(m, 'lobby', 'gsp', byUserId, b => ({ ...b, left: false, noGossip: false }), rng);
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

function botsAct(m: GspMatch, now: number): boolean {
  const g = m.game;
  if (!g) return false;
  const bots = aliveIds(g).filter(id => m.players.some(p => p.userId === id && p.bot && !p.left));
  if (bots.length === 0) return false;
  const key = `${m.phase}:${g.n}:${g.round}`;
  if (g.botKey !== key) { g.botKey = key; g.botAt = new Map(); g.botDone = new Set(); }
  let did = false;
  for (const id of bots) {
    if (m.phase === 'night') {
      // A Gossiper bot picks a random target and a random one of the four options, some time inside the night.
      const pick = g.picks[id];
      if (!pick || pick.rumor !== null) continue;
      if (!botWhen(g, `act:${id}`, now, 500, Math.max(700, m.settings.night * 1000 * 0.6))) continue;
      const t = pickOne(validTargets(id, aliveIds(g), g.noGossip), rng);
      if (!t) continue;
      applyAct(g, id, { target: t });
      const o = pickOne(pick.opts, rng);
      if (o !== null) applyAct(g, id, { rumor: o });
      did = true;
    } else if (m.phase === 'day') {
      const dayMs = m.settings.day * 1000;
      for (const i of [0, 1]) {
        // 0–2 short lines, each only sometimes; never anything about who is what. A silenced bot is silent.
        if (!g.botAt.has(`say${i}:${id}`) && rng() < 0.45) g.botDone.add(`say${i}:${id}`);
        if (botWhen(g, `say${i}:${id}`, now, 2000 + i * 5000, Math.max(3000, dayMs * 0.5)) && !g.silenced.has(id)) {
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

// ── The recap (optional, and never waited for) ──────────────────────────────────

function recapInput(m: GspMatch): RecapInput {
  const g = m.game!;
  const n = (id: string) => g.names[id] ?? '?';
  return {
    players: g.seats.map(s => {
      const o = g.out.find(x => x.id === s);
      return { name: n(s), role: g.roles[s] === 'gossiper' ? 'ჭორიკანა' : 'მცხოვრები', expelledOnDay: o?.day ?? null };
    }),
    nights: g.nights.map(x => ({
      ღამე: x.n,
      ჭორები: x.rumors.map(r => ({ ჭორიკანა: n(r.by), ჭორი: r.text, გაიგეს: r.listeners.map(n) })),
      გაჩუმდნენ: x.silenced.map(n),
    })),
    days: g.days.map(d => ({ დღე: d.day, ხმები: Object.entries(d.votes).map(([from, to]) => `${n(from)} → ${n(to)}`), გააძევეს: d.expelled ? n(d.expelled) : null, იყო_ჭორიკანა: d.gossiper })),
    winner: g.winner === 'villagers' ? 'სოფელმა გაიმარჯვა' : 'ჭორიკანებმა გაიმარჯვეს',
    winners: g.winners.map(n),
  };
}

function requestRecap(m: GspMatch): void {
  const no = m.gameNo;
  m.recap = 'pending';
  const done = (text: string | null) => {
    const cur = matches.get(m.id);
    if (!cur || cur.gameNo !== no || cur.status !== 'results') return;
    cur.recapText = text; cur.recap = text ? 'ready' : 'failed';
    changeHook?.(cur);
  };
  try { recapGen(recapInput(m)).then(done, () => done(null)); } catch { done(null); }
}

// ── What a player does ──────────────────────────────────────────────────────────

const seated = (m: GspMatch, id: string): boolean => !!m.game && m.game.seats.includes(id) && m.players.some(p => p.userId === id && !p.left);
const inGame = (m: GspMatch, id: string): boolean => seated(m, id) && isAlive(m.game!, id);

/** A Gossiper's choices: a target (the options are drawn again when it changes) and one of the four options. false = not accepted. */
function applyAct(g: Game, id: string, raw: Record<string, unknown>): boolean {
  const pick = g.picks[id];
  if (!pick) return false;
  let any = false;
  if (raw.target !== undefined) {
    const t = raw.target;
    if (typeof t !== 'string' || !validTargets(id, aliveIds(g), g.noGossip).includes(t)) return false;
    if (t !== pick.target) { pick.target = t; pick.opts = offer(g); pick.rumor = null; }
    any = true;
  }
  if (raw.rumor !== undefined) {
    const r = Number(raw.rumor);
    if (!pick.target || !Number.isInteger(r) || !pick.opts.includes(r)) return false;
    pick.rumor = r; any = true;
  }
  return any;
}

/** The Gossiper's step of the night: `{ target }` and / or `{ rumor }` (an id out of the four he was shown); changeable until the night ends. */
export function act(matchId: string, userId: string, raw: unknown, _now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const g = m.game;
  if (!g.picks[userId]) return no(E.notGossiper);
  if (!raw || typeof raw !== 'object') return no(E.badAction);
  return applyAct(g, userId, raw as Record<string, unknown>) ? { ok: true, match: m } : no(E.badAction);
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

/** A secret vote for one other alive player (in a runoff: one of the tied); it can be changed until the vote closes. Silenced players vote too. */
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
  m.status = 'lobby'; m.phase = 'deal'; m.game = null; m.recap = 'off'; m.recapText = null;
  return { ok: true, match: m };
}

/** "ახალი ღამე": same room and settings, a new game at once (two Gossipers fall back to one when the table is too small now). */
export function again(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  const r = rematch(matchId, byUserId);
  if (!r.ok) return r;
  if (settingsIssue(m.settings, humans(m).length)) m.settings = { ...m.settings, gossipers: 1 };
  return startMatch(matchId, byUserId, now);
}

export const activeMatches = (): GspMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── The table chat: the living and the ghost channel, and the silenced ──────────

/** Expelled while the game is on (a ghost), or a watcher: they have a channel of their own that the living never see. */
export function isGhost(m: GspMatch, userId: string): boolean {
  if (m.status !== 'play' || !m.game) return false;
  if (m.players.some(p => p.userId === userId)) return m.game.seats.includes(userId) && !isAlive(m.game, userId);
  return m.spectators.some(s => s.userId === userId);
}
/** A living player who heard the rumor: no chat, no reactions, no voice until the next night. */
export const isSilenced = (m: GspMatch, userId: string): boolean => m.status === 'play' && !!m.game && m.game.silenced.has(userId) && isAlive(m.game, userId);
/** The living cannot write in the deal and the night. */
export const chatClosed = (m: GspMatch, userId: string): boolean => m.status === 'play' && (m.phase === 'deal' || m.phase === 'night') && !isGhost(m, userId);

/** Writes a line (a ghost's is marked `watcher: true` and goes to the ghosts only), or why not: 'night', 'slow', 'muted', 'hidden', or the Georgian "you are silent" text; null = not at this table. */
export function say(m: GspMatch, userId: string, text: unknown, now: number = Date.now()): { line: ChatLine; ghost: boolean } | string | null {
  if (chatClosed(m, userId)) return 'night';
  if (isSilenced(m, userId)) return E.silenced;
  const ghost = isGhost(m, userId);
  const r = chatSay(m, userId, text, now);
  if (r === null || typeof r === 'string') return r;
  if (ghost) r.watcher = true;
  return { line: r, ghost };
}
/** Why a reaction is refused for this person (null = allowed). Reactions are not for the silenced, nor for the living in the closed night. */
export function reactGate(m: GspMatch, userId: string): string | null { return isSilenced(m, userId) ? E.silencedReact : null; }
/** Who sees a line: everybody, or (a ghost's) the ghosts only. */
export function audience(m: GspMatch, ghost: boolean): Seat[] {
  const all: Seat[] = [...m.players, ...m.spectators];
  return ghost ? all.filter(s => isGhost(m, s.userId)) : all;
}
/** What a viewer is given when he sits down or comes back: the ghost channel only if he is a ghost. */
export function history(m: GspMatch, viewerUserId: string): ChatLine[] {
  const lines = chatHistory(m);
  if (m.status !== 'play') return lines;
  return isGhost(m, viewerUserId) ? lines : lines.filter(l => !l.watcher);
}
export { chatMute };

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface GspFinal {
  winner: Winner; winners: string[];
  roles: Record<string, Role>;
  nights: NightRecord[]; days: DayRecord[]; out: Array<{ id: string; day: number; gossiper: boolean }>;
  recap: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}
/** The village board: public to everybody. The rumors are anonymous (no author, no listeners) and the silenced are the union. */
export interface BoardNight { n: number; rumors: Array<{ text: string; target: string }>; silenced: string[] }

export interface GspState {
  id: string; code: string; status: GspStatus; hostId: string; maxPlayers: number; settings: GspSettings;
  phase: GspPhase; left: number;
  voteIn: number | null;
  n: number;
  roles: RoleCounts;
  settingsIssue: string | null;
  aiAvailable: boolean;
  players: Array<{ userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; voted: boolean; ready: boolean; alive: boolean; silenced: boolean; noGossip: boolean; out: { day: number; gossiper: boolean } | null }>;
  me: {
    playing: boolean; alive: boolean;
    role: Role | null;
    silenced: boolean;
    /** A Gossiper's night: the people he may choose, his choice and the four rumors on offer (the `{name}` hole is filled in by the screen). */
    night: null | { targets: string[]; target: string | null; options: Array<{ id: number; text: string }>; rumor: number | null };
    vote: string | null; ready: boolean;
  };
  board: BoardNight[];
  reveal: null | { round: 'main' | 'runoff'; votes: Array<{ from: string; to: string }>; counts: Record<string, number>; tied: string[]; candidates: string[] };
  candidates: string[];
  expel: null | { id: string | null; gossiper: boolean | null; over: boolean; winner: Winner | null };
  final: GspFinal | null;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
  seatsFree: number;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: GspMatch, viewerUserId: string, now: number = Date.now()): GspState {
  const g = m.game;
  const me = !!g && seated(m, viewerUserId);
  const alive = !!g && me && isAlive(g, viewerUserId);
  const pick = g && alive && m.phase === 'night' ? g.picks[viewerUserId] : undefined;
  const reveal: GspState['reveal'] = g && m.status === 'play' && m.phase === 'reveal'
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
    n: g && m.status !== 'lobby' ? g.n : 0,
    // The counts are public (as in the lobby); WHO is never sent.
    roles: g ? { gossiper: g.gossipers.length, villager: g.seats.length - g.gossipers.length } : effectiveCounts(m),
    settingsIssue: m.status === 'lobby' ? (settingsIssue(m.settings, humans(m).length) ? E.twoGossipers(TWO_GOSSIPER_MIN) : null) : null,
    aiAvailable: aiAvailable(),
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => {
      const o = g?.out.find(x => x.id === p.userId) ?? null;
      return {
        userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
        voted: m.phase === 'vote' && !!g && !!(g.round === 'main' ? g.votes : g.votes2)[p.userId],
        ready: !!g && ((m.phase === 'day' && g.ready.has(p.userId)) || ((m.phase === 'reveal' || m.phase === 'expel') && g.cont.has(p.userId))),
        alive: !g || m.status === 'lobby' ? true : !o, silenced: !!g && m.status === 'play' && !o && g.silenced.has(p.userId), noGossip: p.noGossip,
        out: o ? { day: o.day, gossiper: o.gossiper } : null,
      };
    }),
    me: {
      playing: me, alive,
      role: me && g ? g.roles[viewerUserId] ?? null : null,
      silenced: !!g && isSilenced(m, viewerUserId),
      night: pick ? {
        targets: validTargets(viewerUserId, aliveIds(g!), g!.noGossip), target: pick.target,
        options: pick.opts.map(id => ({ id, text: templateText(id) ?? '' })), rumor: pick.rumor,
      } : null,
      vote: alive && m.phase === 'vote' && g ? (g.round === 'main' ? g.votes : g.votes2)[viewerUserId] ?? null : null,
      ready: alive && !!g && (m.phase === 'day' ? g.ready.has(viewerUserId) : (m.phase === 'reveal' || m.phase === 'expel') ? g.cont.has(viewerUserId) : false),
    },
    board: g && m.status === 'play' && m.phase !== 'deal' ? g.nights.map(x => ({ n: x.n, rumors: x.rumors.map(r => ({ text: r.text, target: r.target })), silenced: [...x.silenced] })) : [],
    reveal,
    candidates: g && m.phase === 'vote' && g.round === 'runoff' ? [...g.candidates] : [],
    expel: g && m.phase === 'expel' && g.expel ? { id: g.expel.id, gossiper: g.expel.gossiper, over, winner: over ? g.winner : null } : null,
    final: m.status === 'results' && g && g.winner ? {
      winner: g.winner, winners: g.winners, roles: g.roles,
      nights: g.nights.map(x => ({ ...x, rumors: x.rumors.map(r => ({ ...r, listeners: [...r.listeners] })), silenced: [...x.silenced] })), days: g.days, out: g.out.map(x => ({ ...x })),
      recap: { state: m.recap, text: m.recapText },
    } : null,
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

export const gspVoiceRoom = (matchId: string): string => `gsp_${matchId}`;
const baseVoiceRights = voiceRights('gsp', id => matches.get(id) ?? null);
/**
 * Who may be HEARD in the room `gsp_<id>`: the people at the table, but not the expelled while the game is on (they are ghosts), never a
 * watcher, and not somebody who heard the rumor (silenced until the next night). And NOBODY while the game is on and it is not the day:
 * the deal, the night, the morning, the vote, its reveal and the expulsion are silent (voices are for the day's discussion, the lobby and the results).
 * The p2p relay asks again for every packet (p2pVoice.ts); every client also mutes what it hears while the phase is closed.
 */
export const voiceOpen = (m: Pick<GspMatch, 'status' | 'phase'>): boolean => m.status !== 'play' || m.phase === 'day';
export const gspVoiceRights = (room: string, identity: string): { canPublish: boolean } | null => {
  const r = baseVoiceRights(room, identity);
  if (!r || !r.canPublish) return r;
  const m = matches.get(room.slice('gsp_'.length));
  return { canPublish: !(m && (isGhost(m, identity) || isSilenced(m, identity) || !voiceOpen(m))) };
};
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
