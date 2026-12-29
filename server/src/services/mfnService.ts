/**
 * მაფიის ღამე — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in mfnCore.ts. This file is the table: who sits, the phases and their clocks
 *   deal -> night 0 (meeting) -> [ day: (discuss) -> turn x N -> vote (-> re-vote | decide) -> verdict -> last word ]
 *        -> night k -> morning -> last words -> day k+1 ... -> results
 * and the rule that matters most: WHO HAS WHICH ROLE lives here only. `stateFor` sends each viewer his own role, his team-mates where the rules
 * say so, the public numbered board, and the game log FILTERED for him (night actions of others never reach him).
 */
import { randomBytes } from 'crypto';
import {
  type RoleId, type Winner, type MfnSettings, type BotLevel, type ActKind, type NightPick, type CheckResult,
  ENGINE, MIN_PLAYERS, MAX_PLAYERS, DEFAULT_SETTINGS, ROLES, ROLE_ORDER, cleanSettings, roleCounts, dealIssue, dealRoles, fastMode, shuffle, pickOne,
  firstSpeaker, speakingOrder, tally, peopleDecide, donMode, donNeeded, policeResult, donResult, actionsOf, resolveNight, validTargets, healBlocked, judge, winningIds, isKiller, isMafiaTeam, isRoleId,
} from './mfnCore.js';
import { E } from './mfnStrings.js';
import { newTurnVoice, nextVoiceSpeaker, stallVerdict, applyVerdict, relaySilent, relayVerdict, type TurnVoice, type StallVerdict } from './bnkVoiceHealth.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, chatHistory, chatMute, type ChatLine } from './tableChat.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher,
} from './tableKit.js';

export { ENGINE };
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';

export const DEAL_MS = 7_000;
export const NIGHT0_MS = 14_000;
export const MORNING_MS = 7_000;
export const VOTE_MS = 40_000;
export const LOCK_MS = 2_500;
export const VERDICT_MS = 5_000;
export const LAST_MS = 30_000;
export const DON_NIGHT0_MS = 60_000;
export const SPLIT_MS = 15_000;
export const RESULTS_MS = 180_000;
export const IDLE_CLOSE_MS = 60_000;
export const PAST_KEEP = 20;
/** A player who drops out of a running game keeps his seat; his turn / the closer's choice is skipped after this long (a reload takes a few seconds; never longer than 8 s). */
export const ABSENT_MS = 5_000;
const GC_MS = 3 * 60 * 60 * 1000;

export type MfnStatus = 'lobby' | 'play' | 'results';
export type MfnPhase = 'deal' | 'night' | 'morning' | 'discuss' | 'turn' | 'vote' | 'verdict' | 'last' | 'split' | 'defend' | 'results';
export interface MfnPlayer extends Seat { left: boolean }
type Cause = 'night' | 'vote' | 'left' | 'cult';

/** One line of the game log. `vis`: everybody, the mafia team (Mafia + Don) or one person. */
export interface LogLine {
  n: number; sec: 'd' | 'n'; no: number; k: string;
  a?: number; b?: number; r?: RoleId; x?: string; l?: number[];
  vis: 'all' | 'mafia' | { to: string };
}
interface VoteRound { round: 'main' | 'runoff' | 'decide' | 'redo' | 'pair'; candidates: string[]; votes: Record<string, string> }
interface TurnState { order: string[]; idx: number; at: number; silenced: boolean }

interface Game {
  no: number;
  seats: string[];
  names: Record<string, string>;
  roles: Record<string, RoleId>;
  out: Array<{ id: string; cause: Cause; day: number; night: number; sec: 'd' | 'n' }>;
  log: LogLine[]; seq: number;
  day: number; night: number; cur: { sec: 'd' | 'n'; no: number };
  picks: Record<string, NightPick>;
  vestUsed: Set<string>; lastHeal: Record<string, string | null>;
  cultPending: string[];
  silenced: Set<string>;
  firstIdx: number | null; firstNow: number | null;
  turn: TurnState | null;
  noms: Record<string, string>;
  claims: Record<string, RoleId>;
  vote: VoteRound | null;
  verdict: null | { ids: string[]; how: 'vote' | 'runoff' | 'people' | 'random' | 'none' | 'empty' | 'pair' | 'stay' };
  skips: Set<string>;
  queue: string[]; after: 'day' | 'night' | 'end'; speaker: string | null;
  lastDeaths: string[];
  /** Don mode: the living player who spoke last today, the tie being split, the two defending, the last-word length. */
  closer: string | null; split: null | { closer: string; tied: string[] }; defend: string[]; pair: string[]; lastMs: number | null;
  checkSeen: Record<string, { target: string; result: string }>;
  winner: Winner | null; winners: string[]; dealt: Record<string, number>;
  phaseAt: number;
  /** userId → when his phone dropped (a running game keeps his seat), and the voice line of the one-person turn that is on (see bnkVoiceHealth.ts). */
  dropAt: Record<string, number>; vh: TurnVoice | null; relayAt: Map<string, number>; botHealed: Record<string, Set<string>>;
  botKey: string; botAt: Map<string, number>; botDone: Set<string>; botPlan: string | null; botFound: Record<string, Set<string>>; botChecked: Record<string, Set<string>>;
}

export interface PastGame { no: number; at: number; winner: Winner; days: number; players: Array<{ no: number; nickname: string; role: RoleId; alive: boolean; bot: boolean }> }

export interface MfnMatch extends Table<MfnPlayer> {
  id: string; code: string; status: MfnStatus; hostId: string; maxPlayers: number; settings: MfnSettings;
  phase: MfnPhase; deadline: number;
  game: Game | null; gameNo: number; past: PastGame[]; lastRoles: Record<string, RoleId>;
  /** MFN_TEST_FAST only (browser runs): give the host a role / the last seat for the NEXT game, and make the bots' ballots split evenly. */
  test?: { role?: RoleId; last?: boolean; tie?: boolean };
  createdAt: number; idleSince: number | null;
}

export interface MfnRecord { at: number; bots?: boolean; players: Array<{ userId: string; nickname: string; won: boolean }>; winners: string[] }
let recorder: ((r: MfnRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MfnRecord) => void) | null): void { recorder = fn; }
let botChatHook: ((m: MfnMatch, line: ChatLine) => void) | null = null;
export function setBotChatHook(fn: ((m: MfnMatch, line: ChatLine) => void) | null): void { botChatHook = fn; }
void botChatHook;
let rng: () => number = Math.random;
export function _setRng(fn: () => number): void { rng = fn; }

const timing = { donNight0: DON_NIGHT0_MS, split: SPLIT_MS, deal: DEAL_MS, night0: NIGHT0_MS, morning: MORNING_MS, vote: VOTE_MS, lock: LOCK_MS, verdict: VERDICT_MS, last: LAST_MS, absent: ABSENT_MS };
const BASE = { ...timing };
export function _setTiming(t: Partial<typeof timing> | null): void { Object.assign(timing, BASE, t ?? {}); }
if (fastMode()) _setTiming({ donNight0: 4000, split: 3000, deal: 2500, night0: 3000, morning: 2500, vote: 7000, lock: 700, verdict: 2000, last: 4000, absent: 600 });

const matches = new Map<string, MfnMatch>();
const playerMatch = new Map<string, string>();
const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const humans = (m: Pick<MfnMatch, 'players'>): MfnPlayer[] => m.players.filter(p => !p.left);
const real = (m: Pick<MfnMatch, 'players'>): MfnPlayer[] => m.players.filter(p => !p.left && !p.bot);
const seatOf = (userId: string, socketId: string, nickname: string, who: Who | undefined): MfnPlayer =>
  ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false });

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): MfnMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): MfnMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: MfnMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): MfnMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, opts: Partial<MfnSettings> = {}, now: number = Date.now()): MfnMatch {
  const id = randomBytes(8).toString('hex');
  const nick = nickname.trim().slice(0, 24) || 'Player';
  const base: MfnSettings = { ...DEFAULT_SETTINGS, roles: [...DEFAULT_SETTINGS.roles], name: `ოთახი: ${nick}`, ...(fastMode() ? { turnSecs: 10, nightSecs: 6, donDefendSecs: 4, donLastSecs: 4 } : {}) };
  const settings = cleanSettings(opts, base);
  const m: MfnMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: settings.maxPlayers, settings, phase: 'deal', deadline: 0, game: null, gameNo: 0, past: [], lastRoles: {},
    createdAt: now, idleSince: null, players: [], spectators: [], ...bornPrivate('mfn', hostId), nudgedAt: new Map(),
  };
  m.isPrivate = !!m.isPrivate || settings.isPrivate; settings.isPrivate = m.isPrivate;   // one flag, two doors: the kit's and the lobby's settings
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: MfnMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: MfnMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const there = m.players.find(p => p.userId === userId);
  if (there) {
    if (there.left) return watchAgain(m, userId, socketId, nickname, who);
    there.socketId = socketId; there.connected = true; playerMatch.set(userId, matchId); m.idleSince = null;
    if (m.game) delete m.game.dropAt[userId];
    return { match: m, isNew: false };
  }
  if (m.status !== 'lobby') {   // a game is going on: watch it, and sit down when the next one starts
    if (!m.settings.spectators) return null;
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

/** Out of the running game (removed or left) and back: watches it, and takes a seat when the next one starts. */
function watchAgain(m: MfnMatch, userId: string, socketId: string, nickname: string, who?: Who): { match: MfnMatch; isNew: boolean } | null {
  if (m.status === 'lobby' || !m.settings.spectators) return null;
  const isNew = !m.spectators.some(s => s.userId === userId);
  m.spectators = [...m.spectators.filter(s => s.userId !== userId), { userId, socketId, nickname, connected: true, ...person(who) }];
  (m.waiting ??= new Set()).add(userId);
  playerMatch.set(userId, m.id); m.idleSince = null;
  return { match: m, isNew };
}

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: MfnMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(real(m))) return null;
  if (m.players.some(p => p.userId === userId && p.left)) return watchAgain(m, userId, socketId, nickname, who);
  if (!m.settings.spectators && !m.players.some(p => p.userId === userId)) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): MfnMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (real(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/** In the lobby the seat goes. In a game the person is out at once ("left"): his seat and number stay on the board. */
function removePlayer(m: MfnMatch, userId: string, now: number = Date.now()): MfnMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') {
    p.left = true;
    if (m.game && isAlive(m.game, userId)) {
      eliminate(m, [userId], 'left', now);
      m.game.winner = judgeNow(m.game);
      if (m.game.winner) finish(m, now);
    }
  } else if (m.status === 'results') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (real(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(real(m)) ?? m.hostId;
  return m;
}
export function leaveMatch(matchId: string, userId: string): MfnMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: MfnMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target || (target.bot && m.status !== 'lobby')) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId: string, byUserId: string, targetUserId: string): MfnMatch | null {
  const m = matches.get(matchId);
  return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: MfnPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): MfnMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId && !x.left) ?? m.spectators.find(s => s.userId === userId);
  if (!p) { playerMatch.delete(userId); return null; }
  p.socketId = socketId; p.connected = true; m.idleSince = null;
  if (m.game) delete m.game.dropAt[userId];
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
      if (m.game) m.game.dropAt[p.userId] = now;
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
    if (m.status === 'lobby') {
      // A lobby nobody is connected to any more is not worth keeping either.
      if (real(m).length && !real(m).some(h => h.connected)) { m.idleSince = m.idleSince ?? now; if (now - m.idleSince >= IDLE_CLOSE_MS) { closeMatch(m); gone.push(m.id); } } else m.idleSince = null;
      continue;
    }
    if (real(m).some(h => h.connected)) { m.idleSince = null; continue; }
    m.idleSince = m.idleSince ?? now;
    if (now - m.idleSince >= IDLE_CLOSE_MS) { closeMatch(m); gone.push(m.id); }
  }
  return gone;
}

// ── Lists ───────────────────────────────────────────────────────────────────────

export interface MfnListItem {
  id: string; code: string; name: string; hostName: string; hostAvatar: string; hostAvatarUrl: string | null; hostFrame: string | null;
  playerCount: number; bots: number; maxPlayers: number; status: MfnStatus; day: number; spectatorCount: number; canWatch: boolean; canPlay: boolean;
  players: Array<{ no: number; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; bot: boolean; alive: boolean }>;
}
const listItem = (m: MfnMatch): MfnListItem => {
  const host = m.players.find(p => p.userId === m.hostId);
  const g = m.game;
  const shown = (g && m.status !== 'lobby' ? g.seats.map(id => m.players.find(p => p.userId === id)!).filter(Boolean) : m.players.filter(p => !p.left));
  return {
    id: m.id, code: m.code, name: m.settings.name, hostName: host?.nickname ?? '?', hostAvatar: host?.avatar ?? '', hostAvatarUrl: host?.avatarUrl ?? null, hostFrame: host?.frame ?? null,
    playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status, day: g && m.status === 'play' ? g.day : 0,
    spectatorCount: watcherCount(m),
    canWatch: m.settings.spectators && hasSomeoneIn(real(m)), canPlay: m.status === 'lobby' ? m.players.length < m.maxPlayers : m.settings.spectators && canWait(m, m.maxPlayers),
    players: shown.map((p, i) => ({ no: g && m.status !== 'lobby' ? g.seats.indexOf(p.userId) + 1 : i + 1, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, bot: !!p.bot, alive: !g || m.status === 'lobby' || isAlive(g, p.userId) })),
  };
};
/** Rooms that are public and have somebody in them: the rooms list (lobby, running and just finished). */
export const listMatches = (): MfnListItem[] => [...matches.values()].filter(m => isListed(m) && !m.settings.isPrivate && hasSomeoneIn(real(m))).map(listItem);
export const listWatchable = (): Array<MfnListItem> => listMatches();

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = MfnMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

export function startBlock(m: MfnMatch): string | null {
  const n = humans(m).length;
  if (n < MIN_PLAYERS) return E.minPlayers(MIN_PLAYERS);
  if (humans(m).filter(p => p.connected).length < n) return E.offline;
  const i = dealIssue(m.settings, n);
  if (!i) return null;
  return i.code === 'few' ? E.minPlayers(i.need) : i.code === 'min' ? E.roleMin(i.role, i.need) : i.code === 'many' ? E.tooMany : E.tooManyMafia;
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no(E.hostOnlySettings);
  if (m.status !== 'lobby') return no(E.started);
  const next = cleanSettings(input, m.settings);
  if (next.maxPlayers < m.players.length) next.maxPlayers = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, m.players.length));
  m.settings = next; m.maxPlayers = next.maxPlayers; m.isPrivate = next.isPrivate;
  return { ok: true, match: m };
}

const aliveIds = (g: Game): string[] => g.seats.filter(s => !g.out.some(o => o.id === s));
const isAlive = (g: Game, id: string): boolean => g.seats.includes(id) && !g.out.some(o => o.id === id);
const seatNo = (g: Game, id: string): number => g.seats.indexOf(id) + 1;
const idOf = (g: Game, n: number): string | undefined => g.seats[n - 1];
const aliveRoles = (g: Game): Array<{ id: string; role: RoleId }> => aliveIds(g).map(id => ({ id, role: g.roles[id]! }));
const judgeNow = (g: Game): Winner | null => judge(aliveRoles(g));
const present = (m: MfnMatch, id: string): boolean => { const p = m.players.find(x => x.userId === id); return !!p && !p.left && (!!p.bot || p.connected); };
/** Not here for long enough to be skipped: absent now, and for the grace period since the turn began or since his phone dropped (whichever is later). */
const gone = (m: MfnMatch, id: string, now: number): boolean => {
  if (present(m, id)) return false;
  const g = m.game;
  return now - Math.max(g?.phaseAt ?? 0, g?.dropAt[id] ?? 0) >= timing.absent;
};

function addLog(g: Game, k: string, vis: LogLine['vis'], extra: Partial<LogLine> = {}): void {
  g.log.push({ n: ++g.seq, sec: g.cur.sec, no: g.cur.no, k, vis, ...extra });
}

export function setTestHooks(matchId: string, byUserId: string, t: { role?: unknown; last?: unknown; tie?: unknown }): Done {
  const m = matches.get(matchId);
  if (!fastMode() || !m || m.hostId !== byUserId) return no(E.notNow);
  m.test = { role: isRoleId(t.role) ? t.role : undefined, last: t.last === true, tie: t.tie === true };
  return { ok: true, match: m };
}

function beginGame(m: MfnMatch, now: number): void {
  const seats = humans(m).map(p => p.userId);
  if (m.test?.last) { seats.splice(seats.indexOf(m.hostId), 1); seats.push(m.hostId); }
  const roles = dealRoles(seats, m.settings, rng);
  if (m.test?.role) {
    const other = seats.find(x => roles[x] === m.test!.role);
    if (other && other !== m.hostId) { roles[other] = roles[m.hostId]!; roles[m.hostId] = m.test.role; }
  }
  m.gameNo++;
  m.game = {
    no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])), roles, out: [], log: [], seq: 0,
    day: 0, night: -1, cur: { sec: 'n', no: 0 }, picks: {}, vestUsed: new Set(), lastHeal: {}, cultPending: [], silenced: new Set(), firstIdx: null, firstNow: null,
    turn: null, noms: {}, claims: {}, vote: null, verdict: null, skips: new Set(), queue: [], after: 'day', speaker: null, lastDeaths: [], closer: null, split: null, defend: [], pair: [], lastMs: null, checkSeen: {},
    winner: null, winners: [], dealt: Object.fromEntries(ROLE_ORDER.map(r => [r, seats.filter(s => roles[s] === r).length])), phaseAt: now, dropAt: {}, vh: null, relayAt: new Map(), botHealed: {}, botKey: '', botAt: new Map(), botDone: new Set(), botPlan: null, botFound: {}, botChecked: {},
  };
  m.status = 'play'; m.phase = 'deal'; m.deadline = now + timing.deal;
  addLog(m.game, 'start', 'all');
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

export interface TickOut { changed: boolean }

export function advance(m: MfnMatch, now: number = Date.now()): TickOut | null {
  if (m.status !== 'play' || !m.game) return null;
  const g = m.game;
  const bots = (): TickOut | null => (botsAct(m, now) ? { changed: true } : null);
  switch (m.phase) {
    case 'deal': return now < m.deadline ? null : startNight(m, now);
    case 'night': return now < m.deadline ? bots() : endNight(m, now);
    case 'morning': return now < m.deadline ? null : afterMorning(m, now);
    case 'discuss': {
      const who = humans(m).filter(p => p.connected && isAlive(g, p.userId));
      const all = who.length > 0 && who.every(p => g.skips.has(p.userId));
      if (now >= m.deadline || all) return startTurns(m, now);
      return bots();
    }
    case 'turn': {
      const t = g.turn!;
      const sp = t.order[t.idx]!;
      if (now >= m.deadline) return nextTurn(m, now);
      if (!isAlive(g, sp) || gone(m, sp, now)) return nextTurn(m, now);
      return bots();
    }
    case 'vote': {
      const v = g.vote!;
      if (now >= m.deadline) return closeVote(m, now);
      const who = humans(m).filter(p => p.connected && isAlive(g, p.userId) && mayVote(v, p.userId));
      const allIn = who.length > 0 && who.every(p => v.votes[p.userId] !== undefined);
      if (allIn && m.deadline > now + timing.lock) { m.deadline = now + timing.lock; return { changed: true }; }
      return bots();
    }
    case 'verdict': return now < m.deadline ? null : afterVerdict(m, now);
    case 'split': return now >= m.deadline || (g.split && gone(m, g.split.closer, now)) ? splitAuto(m, now) : bots();
    case 'defend': {
      const sp = g.speaker;
      if (now >= m.deadline || !sp || gone(m, sp, now)) return nextDefend(m, now);
      return bots();
    }
    case 'last': {
      const sp = g.speaker;
      if (now >= m.deadline || !sp || gone(m, sp, now)) return nextLast(m, now);
      return bots();
    }
    default: return null;
  }
}

/** Don mode: after the speeches, the two on the ballot (or the single nominee) can no longer press: only the others vote. */
const mayVote = (v: VoteRound, id: string): boolean => !((v.round === 'redo' || v.round === 'pair') && v.candidates.includes(id));

function startNight(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  g.night++;
  g.cur = { sec: 'n', no: g.night };
  g.silenced = g.night === 0 ? new Set() : g.silenced;
  g.picks = {}; g.checkSeen = {}; g.split = null; g.botPlan = null; g.vote = null; g.verdict = null; g.turn = null; g.speaker = null;
  // the cult: the ones converted last night join now
  if (g.night >= 1) {
    for (const id of g.cultPending) {
      if (isAlive(g, id) && g.roles[id] !== 'cultist') { g.roles[id] = 'cultist'; addLog(g, 'joined', { to: id }); }
    }
    g.cultPending = [];
  }
  const w = judgeNow(g);
  if (w) { g.winner = w; return finish(m, now); }
  if (g.night === 0) {
    const killers = aliveIds(g).filter(x => isKiller(g.roles[x]!));
    for (const id of aliveIds(g)) if (isMafiaTeam(g.roles[id]!)) addLog(g, 'team', { to: id }, { l: killers.filter(x => x !== id).map(x => seatNo(g, x)) });
    m.phase = 'night'; m.deadline = now + (donMode(m.settings) ? timing.donNight0 : timing.night0); g.phaseAt = now;
    return { changed: true };
  }
  for (const id of aliveIds(g)) if (actionsOf(g.roles[id]).length) g.picks[id] = {};
  m.phase = 'night'; m.deadline = now + m.settings.nightSecs * 1000; g.phaseAt = now;
  return { changed: true };
}

const byNo = (g: Game) => (a: string, b: string): number => seatNo(g, a) - seatNo(g, b);

/** The night is over: everything resolves at once. */
function endNight(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  if (g.night === 0) return startDay(m, now);
  const alive = aliveIds(g);
  const res = resolveNight({ alive, roles: g.roles, picks: g.picks, vestUsed: g.vestUsed, lastHeal: g.lastHeal, consensus: m.settings.consensus, absent: alive.filter(id => !present(m, id)), rng });
  for (const v of res.vestSpent) g.vestUsed.add(v);
  for (const d of alive.filter(id => g.roles[id] === 'doctor')) g.lastHeal[d] = res.healed[d] ?? null;
  for (const [by, c] of Object.entries(res.checks)) {
    const t = seatNo(g, c.target);
    if (g.roles[by] === 'police') {
      addLog(g, 'check', { to: by }, { b: t, x: c.result });
      if (c.result === 'mafia') (g.botFound[by] ??= new Set()).add(c.target);
    } else addLog(g, 'donCheck', { to: by }, { b: t, x: c.result });
    (g.botChecked[by] ??= new Set()).add(c.target);
  }
  if (res.mafiaMiss) addLog(g, 'missed', 'mafia');
  g.silenced = new Set(res.silenced);
  const dead = res.deaths.map(d => d.id).sort(byNo(g));
  const died = eliminate(m, dead, 'night', now);
  g.lastDeaths = died.filter(id => !g.out.some(o => o.id === id && o.cause === 'cult'));
  if (died.length === 0) addLog(g, 'quiet', 'all');
  for (const s of res.silenced) if (isAlive(g, s)) addLog(g, 'silenced', 'all', { b: seatNo(g, s) });
  g.cultPending = res.convert.filter(id => isAlive(g, id) && aliveIds(g).some(x => g.roles[x] === 'cult'));
  g.winner = judgeNow(g);
  m.phase = 'morning'; m.deadline = now + timing.morning; g.phaseAt = now;
  return { changed: true };
}

/** People die: the cult dies with its leader. Logs the lines and returns everybody who died (the wiped cult included). */
function eliminate(m: MfnMatch, ids: string[], cause: Cause, _now: number): string[] {
  const g = m.game!;
  const died: string[] = [];
  const kill = (id: string, c: Cause) => {
    if (!isAlive(g, id)) return;
    g.out.push({ id, cause: c, day: g.day, night: g.night, sec: g.cur.sec });
    died.push(id);
    addLog(g, 'died', 'all', { a: seatNo(g, id), r: g.roles[id], x: c });
  };
  for (const id of ids) {
    kill(id, cause);
    if (g.roles[id] === 'cult') {
      g.cultPending = [];
      for (const c of aliveIds(g).filter(x => g.roles[x] === 'cultist').sort(byNo(g))) kill(c, 'cult');
    }
  }
  return died;
}

function afterMorning(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  if (g.winner) return finish(m, now);
  g.queue = m.settings.lastWordKilled ? g.lastDeaths.filter(id => !!id && present(m, id)) : [];
  g.lastMs = null;
  g.after = 'day';
  return nextLast(m, now);
}

/** The next dead person with a last word, or on to what comes after. */
function nextLast(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const id = g.queue.shift();
  if (id) {
    g.speaker = id; m.phase = 'last'; m.deadline = now + (g.lastMs ?? timing.last); g.phaseAt = now; g.botDone = new Set(); g.botAt = new Map(); g.botKey = '';
    return { changed: true };
  }
  g.speaker = null;
  if (g.after === 'night') return startNight(m, now);
  return startDay(m, now);
}

function startDay(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  g.day++;
  g.cur = { sec: 'd', no: g.day };
  g.noms = {}; g.claims = {}; g.vote = null; g.verdict = null; g.skips = new Set(); g.turn = null; g.speaker = null;
  const alive = aliveIds(g).map(id => g.seats.indexOf(id));
  const first = firstSpeaker(alive, g.firstIdx, m.settings.rotate);
  g.firstNow = first;
  if (first !== null) g.firstIdx = first;
  if (m.settings.discussion > 0) { m.phase = 'discuss'; m.deadline = now + m.settings.discussion * 1000; g.phaseAt = now; return { changed: true }; }
  return startTurns(m, now);
}

function startTurns(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const alive = aliveIds(g).map(id => g.seats.indexOf(id));
  const order = g.firstNow === null ? [] : speakingOrder(alive, g.firstNow).map(i => g.seats[i]!);
  g.turn = { order, idx: -1, at: now, silenced: false };
  return nextTurn(m, now);
}

function nextTurn(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const t = g.turn!;
  t.idx++;
  while (t.idx < t.order.length && !isAlive(g, t.order[t.idx]!)) t.idx++;
  if (t.idx >= t.order.length) return afterTurns(m, now);
  const sp = t.order[t.idx]!;
  t.silenced = g.silenced.has(sp);
  t.at = now; g.phaseAt = now; g.botDone = new Set(); g.botAt = new Map(); g.botKey = '';
  m.phase = 'turn';
  m.deadline = now + (t.silenced ? 2500 : m.settings.turnSecs * 1000);
  return { changed: true };
}

const nominees = (g: Game): string[] => [...new Set(Object.values(g.noms))].filter(id => isAlive(g, id)).sort(byNo(g));

function afterTurns(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const rev = [...(g.turn?.order ?? [])].reverse().filter(id => isAlive(g, id));
  g.closer = rev.find(id => present(m, id)) ?? rev[0] ?? null;   // the last speaker who is still here and alive
  g.turn = null;
  const cands = nominees(g);
  if (g.day === 1 && m.settings.noNomDay1) { addLog(g, 'noVoteDay1', 'all'); return startNight(m, now); }
  if (cands.length === 0) { addLog(g, 'noNoms', 'all'); return startNight(m, now); }
  if (donMode(m.settings)) return startSplit(m, now, cands);   // Don mode: no hand vote, the closer closes
  return startVote(m, now, 'main', cands);
}

function startVote(m: MfnMatch, now: number, round: VoteRound['round'], candidates: string[]): TickOut {
  const g = m.game!;
  g.vote = { round, candidates, votes: {} };
  m.phase = 'vote'; m.deadline = now + timing.vote; g.phaseAt = now; g.botDone = new Set(); g.botAt = new Map(); g.botKey = '';
  return { changed: true };
}

function closeVote(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const v = g.vote!;
  const jail = (ids: string[], how: NonNullable<Game['verdict']>['how']): TickOut => {
    const cands = ids.filter(id => isAlive(g, id));
    g.verdict = { ids: cands, how };
    const died = eliminate(m, cands, 'vote', now);
    g.lastDeaths = died;
    g.winner = judgeNow(g);
    if (cands.length) for (const id of cands) addLog(g, 'jailed', 'all', { a: seatNo(g, id), r: g.roles[id] });
    m.phase = 'verdict'; m.deadline = now + timing.verdict; g.phaseAt = now;
    return { changed: true };
  };
  if (v.round === 'pair') {
    const punish = Object.entries(v.votes).filter(([id, x]) => x === 'yes' && isAlive(g, id) && mayVote(v, id)).length;
    const need = donNeeded(m.settings, aliveIds(g).length);   // counts EVERYBODY alive, the ones on the ballot included
    if (punish >= need) { addLog(g, 'cityPunish', 'all', { l: v.candidates.map(x => seatNo(g, x)), a: punish, b: need }); return jail(v.candidates, 'pair'); }
    addLog(g, 'cityRelease', 'all', { l: v.candidates.map(x => seatNo(g, x)), a: punish, b: need });
    g.verdict = { ids: [], how: 'stay' }; m.phase = 'verdict'; m.deadline = now + timing.verdict; g.phaseAt = now;
    return { changed: true };
  }
  if (v.round === 'redo') {
    const t2 = tally(v.votes, v.candidates.filter(c => isAlive(g, c)));
    if (t2.top.length === 1) return jail(t2.top, 'vote');
    addLog(g, 'tie', 'all', { l: v.candidates.map(x => seatNo(g, x)), x: 'menu' });
    return startVote(m, now, 'pair', v.candidates.filter(c => isAlive(g, c)));
  }
  if (v.round === 'decide') {
    if (peopleDecide(v.votes)) return jail(v.candidates, 'people');
    addLog(g, 'nobodyJailed', 'all', { x: 'people' });
    g.verdict = { ids: [], how: 'none' }; m.phase = 'verdict'; m.deadline = now + timing.verdict; g.phaseAt = now;
    return { changed: true };
  }
  const t = tally(v.votes, v.candidates.filter(c => isAlive(g, c)));
  if (t.top.length === 0) {
    addLog(g, 'nobodyJailed', 'all', { x: 'empty' });
    g.verdict = { ids: [], how: 'empty' }; m.phase = 'verdict'; m.deadline = now + timing.verdict; g.phaseAt = now;
    return { changed: true };
  }
  if (t.top.length === 1) return jail(t.top, v.round === 'main' ? 'vote' : 'runoff');
  if (v.round === 'main' && donMode(m.settings)) { addLog(g, 'tie', 'all', { l: t.top.map(x => seatNo(g, x)), x: 'defend' }); return startDefend(m, now, t.top); }
  if (v.round === 'main') { addLog(g, 'tie', 'all', { l: t.top.map(x => seatNo(g, x)) }); return startVote(m, now, 'runoff', t.top); }
  // a tie again: the room's rule
  addLog(g, 'tie', 'all', { l: t.top.map(x => seatNo(g, x)), x: m.settings.tie });
  if (m.settings.tie === 'people') return startVote(m, now, 'decide', t.top);
  if (m.settings.tie === 'random') return jail([pickOne(t.top, rng)!], 'random');
  addLog(g, 'nobodyJailed', 'all', { x: 'tie' });
  g.verdict = { ids: [], how: 'none' }; m.phase = 'verdict'; m.deadline = now + timing.verdict; g.phaseAt = now;
  return { changed: true };
}

function afterVerdict(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  if (g.winner) return finish(m, now);
  const ids = g.verdict?.ids.filter(id => g.out.some(o => o.id === id && o.cause === 'vote')) ?? [];
  const pair = g.verdict?.how === 'pair';
  const don = donMode(m.settings);
  g.queue = don || m.settings.lastWordJailed ? ids.filter(id => present(m, id)) : [];
  g.lastMs = don ? m.settings.donLastSecs * 1000 : null;
  g.after = 'night';
  return nextLast(m, now);
}

/**
 * Don mode, the close of the day: the closer (last speaker) puts forward ONE or TWO of the nominated as the ballot; the seat split ("1-5 on A, 6-10 on B") is
 * only SAID aloud, never enforced. One nominee only: straight to the yes/no. Two: everybody votes freely A / B / abstain; a strict leader is out, a tie goes to
 * 30 s + 30 s of speeches and one yes/no.
 */
function startSplit(m: MfnMatch, now: number, nominated: string[]): TickOut {
  const g = m.game!;
  if (nominated.length === 1) { g.pair = nominated; return startVote(m, now, 'pair', nominated); }
  const here = aliveIds(g).filter(x => present(m, x));
  const closer = g.closer && isAlive(g, g.closer) && present(m, g.closer) ? g.closer : here[here.length - 1] ?? aliveIds(g)[0]!;
  g.split = { closer, tied: [...nominated] };
  m.phase = 'split'; m.deadline = now + timing.split; g.phaseAt = now; g.botDone = new Set(); g.botAt = new Map(); g.botKey = '';
  return { changed: true };
}
/** The closer's fallback: the two most nominated (ties by seat). */
function splitAuto(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const tied = g.split?.tied ?? [];
  const count = (id: string) => Object.values(g.noms).filter(x => x === id).length;
  const top = [...tied].sort((x, y) => count(y) - count(x) || seatNo(g, x) - seatNo(g, y)).slice(0, 2);
  return putToBallot(m, now, top, true);
}
function putToBallot(m: MfnMatch, now: number, ids: string[], auto = false): TickOut {
  const g = m.game!;
  addLog(g, 'ballot', 'all', { a: g.split ? seatNo(g, g.split.closer) : undefined, l: ids.map(x => seatNo(g, x)), x: auto ? 'auto' : undefined });
  g.split = null;
  g.pair = ids;
  return startVote(m, now, ids.length === 1 ? 'pair' : 'main', ids);
}
function startDefend(m: MfnMatch, now: number, pair: string[]): TickOut {
  const g = m.game!;
  g.pair = pair; g.defend = [...pair];
  return nextDefend(m, now);
}
function nextDefend(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  const id = g.defend.shift();
  if (id) {
    g.speaker = id; m.phase = 'defend'; m.deadline = now + m.settings.donDefendSecs * 1000; g.phaseAt = now; g.botDone = new Set(); g.botAt = new Map(); g.botKey = '';
    return { changed: true };
  }
  g.speaker = null;
  return startVote(m, now, 'redo', g.pair.filter(x => isAlive(g, x)));
}
/** The closer's choice: one or two of the nominated, the ones put to the vote. */
export function splitPick(matchId: string, userId: string, ids: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'split' || !m.game?.split || !inGame(m, userId)) return no(E.notNow);
  const sp = m.game.split;
  if (sp.closer !== userId) return no(E.notYourTurn);
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length || !ids.every(x => typeof x === 'string' && sp.tied.includes(x))) return no(E.badAction);
  putToBallot(m, now, [...(ids as string[])]);
  return { ok: true, match: m };
}

function finish(m: MfnMatch, now: number): TickOut {
  const g = m.game!;
  g.winner = g.winner ?? judgeNow(g) ?? 'draw';
  g.winners = winningIds(g.winner, g.roles);
  g.speaker = null; g.turn = null;
  m.lastRoles = { ...g.roles };
  m.status = 'results'; m.phase = 'results'; m.deadline = now + RESULTS_MS;
  m.past.unshift({
    no: g.no, at: now, winner: g.winner, days: g.day,
    players: g.seats.map((id, i) => ({ no: i + 1, nickname: g.names[id] ?? '?', role: g.roles[id]!, alive: isAlive(g, id), bot: isTableBot(id) })),
  });
  if (m.past.length > PAST_KEEP) m.past.length = PAST_KEEP;
  if (recorder && g.winner !== 'draw' && countsForRewards(m)) {
    try { recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s]!, won: g.winners.includes(s) }))), winners: g.winners }); } catch { /* the board is not worth a game */ }
  }
  return { changed: true };
}

// ── Bots (the host seats them in the lobby; they play from the same facts a person has) ──

export function addBot(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m) return no(E.noRoom);
  const r = addBotSeat<MfnPlayer>(m, 'lobby', 'mfn', byUserId, b => ({ ...b, left: false }), rng);
  return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId: string, byUserId: string, botId: string): Done {
  const m = matches.get(matchId);
  return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.noBot);
}

function botWhen(g: Game, key: string, now: number, min: number, max: number): boolean {
  if (g.botDone.has(key)) return false;
  const at = g.botAt.get(key);
  if (at === undefined) { g.botAt.set(key, now + min + Math.floor(rng() * Math.max(1, max - min))); return false; }
  if (now < at) return false;
  g.botDone.add(key);
  return true;
}

const isBot = (m: MfnMatch, id: string): boolean => m.players.some(p => p.userId === id && p.bot && !p.left);

const botLevel = (m: MfnMatch): BotLevel => m.settings.botLevel;
/** The living who said they are `role` (the Police claim of a bot or a person), not counting `except`. */
const claimersOf = (g: Game, role: RoleId, except: string): string[] => Object.entries(g.claims).filter(([by, r]) => r === role && by !== except && isAlive(g, by)).map(([by]) => by);
/** What the table has "heard": the people a police claimer nominated, who are alive and not the asker. Strong bots trust a police claim. */
function accusedByPolice(g: Game, me: string): string[] {
  return [...new Set(claimersOf(g, 'police', me).map(by => g.noms[by]).filter((t): t is string => !!t && t !== me && isAlive(g, t)))];
}

function botNightPick(m: MfnMatch, id: string): boolean {
  const g = m.game!;
  const role = g.roles[id]!;
  const level = botLevel(m);
  const alive = aliveIds(g);
  const pick = (g.picks[id] ??= {});
  let did = false;
  for (const kind of actionsOf(role)) {
    const targets = validTargets(kind, id, role, alive, g.roles, g.lastHeal[id] ?? null);
    let t: string | null = null;
    if (level === 'easy') t = pickOne(targets, rng);
    else if (kind === 'kill' && (role === 'mafia' || role === 'don')) {
      // follow a team-mate's choice (the persons first), else the bots' own plan for the night
      const mate = alive.find(x => x !== id && isKiller(g.roles[x]!) && g.picks[x]?.kill && !isBot(m, x));
      let plan = g.botPlan && targets.includes(g.botPlan) ? g.botPlan : null;
      if (!plan && level === 'strong') {
        // the most dangerous for the mafia first: a police claimer, then a doctor claimer, then anybody who claimed a role
        const danger = (x: string) => (g.claims[x] === 'police' ? 3 : g.claims[x] === 'doctor' ? 2 : g.claims[x] ? 1 : 0);
        const best = Math.max(0, ...targets.map(danger));
        plan = pickOne(targets.filter(x => danger(x) === best), rng);
      }
      t = mate ? g.picks[mate]!.kill! : plan ?? pickOne(targets, rng);
      if (!mate && t) g.botPlan = t;
    } else if ((kind === 'check' && role === 'police') || (kind === 'check' && role === 'don' && level === 'strong')) {
      const done = g.botChecked[id] ?? new Set<string>();
      const fresh = targets.filter(x => !done.has(x));
      const claimed = level === 'strong' ? fresh.filter(x => g.claims[x] === 'police' || accusedByPolice(g, id).includes(x)) : [];
      t = pickOne(claimed.length ? claimed : fresh, rng) ?? pickOne(targets, rng);
    } else if (kind === 'heal' && level === 'strong') {
      // the doctor never repeats (the rule forbids the same person twice in a row; he also prefers somebody he has not saved yet) and covers a police claimer
      const saved = g.botHealed[id] ?? new Set<string>();
      const cops = targets.filter(x => g.claims[x] === 'police' && x !== id);
      const fresh = targets.filter(x => !saved.has(x));
      t = pickOne(cops.filter(x => !saved.has(x)).length ? cops.filter(x => !saved.has(x)) : cops, rng) ?? pickOne(fresh.length ? fresh : targets, rng);
    } else t = pickOne(targets, rng);
    if (kind === 'heal' && t) (g.botHealed[id] ??= new Set()).add(t);
    if (t && pick[kind] !== t) { pick[kind] = t; did = true; }
  }
  return did;
}

function botNominate(m: MfnMatch, id: string): void {
  const g = m.game!;
  const role = g.roles[id]!;
  const level = botLevel(m);
  if (g.day === 1 && m.settings.noNomDay1) return;
  const alive = aliveIds(g).filter(x => x !== id);
  const known = new Set<string>();
  if (level !== 'easy') {
    if (isKiller(role)) for (const x of alive) if (isKiller(g.roles[x]!)) known.add(x);
    if (role === 'spy') for (const x of alive) if (isMafiaTeam(g.roles[x]!)) known.add(x);
  }
  const found = level === 'easy' ? [] : [...(g.botFound[id] ?? [])].filter(x => alive.includes(x));
  let t: string | null = null;
  if (found.length) t = pickOne(found, rng);
  else if (level === 'easy') t = pickOne(alive, rng);
  else {
    const pool = alive.filter(x => !known.has(x));
    if (level === 'strong') {
      const mafiaSide = isMafiaTeam(role);
      // the town follows a police claimer's accusation; the mafia goes after the police claimer (and never after its own)
      const accused = mafiaSide ? claimersOf(g, 'police', id).filter(x => pool.includes(x)) : accusedByPolice(g, id).filter(x => pool.includes(x));
      if (accused.length && rng() < 0.8) t = pickOne(accused, rng);
    }
    if (!t) {
      const already = nominees(g).filter(x => pool.includes(x));
      t = already.length && rng() < 0.5 ? pickOne(already, rng) : pickOne(pool, rng);
    }
  }
  if (t && rng() < (level === 'strong' ? 0.95 : 0.85)) { g.noms[id] = t; addLog(g, 'nominate', 'all', { a: seatNo(g, id), b: seatNo(g, t) }); }
  if (role === 'police' && found.length && rng() < (level === 'strong' ? 1 : 0.4)) { g.claims[id] = 'police'; addLog(g, 'claim', 'all', { a: seatNo(g, id), r: 'police' }); }
}

function botVote(m: MfnMatch, id: string): void {
  const g = m.game!;
  const v = g.vote!;
  const role = g.roles[id]!;
  const level = botLevel(m);
  if (v.round === 'decide' || v.round === 'pair') {
    const bad = v.candidates.some(c => isMafiaTeam(g.roles[c]!));
    let yes = level === 'easy' ? rng() < 0.5 : isMafiaTeam(role) ? !bad : rng() < 0.5;
    if (level === 'strong' && !isMafiaTeam(role)) {
      const accused = accusedByPolice(g, id);
      const hit = v.candidates.some(c => (g.botFound[id] ?? new Set()).has(c) || accused.includes(c));
      if (hit) yes = true; else if (v.candidates.some(c => g.claims[c] === 'police')) yes = false;
    }
    castVote(m, id, yes ? 'yes' : 'no');
    return;
  }
  if (m.test?.tie && v.round !== 'runoff') {
    // browser runs: the bots split their votes evenly (a candidate votes for the other one)
    const bots = aliveIds(g).filter(x => isBot(m, x) && !v.candidates.includes(x));
    const i = bots.indexOf(id);
    const c = v.candidates;
    castVote(m, id, v.round === 'main' && c.includes(id) ? c.find(x => x !== id) ?? '' : v.round === 'main' ? c[i % 2]! : c.includes(id) ? '' : c[i % 2]!);
    return;
  }
  let pool = v.candidates.filter(c => c !== id && isAlive(g, c));
  if (level === 'easy') { const t = pickOne(pool, rng); castVote(m, id, !t || rng() < 0.25 ? '' : t); return; }
  const found = g.botFound[id] ?? new Set<string>();
  if (isKiller(role)) pool = pool.filter(c => !isKiller(g.roles[c]!)).length ? pool.filter(c => !isKiller(g.roles[c]!)) : pool;
  let pref = pool.filter(c => found.has(c));
  if (level === 'strong' && !pref.length) {
    if (isMafiaTeam(role)) {
      const notMine = pool.filter(c => !isMafiaTeam(g.roles[c]!));
      if (notMine.length) pool = notMine;
      pref = pool.filter(c => g.claims[c] === 'police');
    } else {
      const accused = accusedByPolice(g, id);
      pref = pool.filter(c => accused.includes(c));
    }
  }
  const t = pref.length ? pref[0]! : pickOne(pool, rng);
  if (!t || rng() < (level === 'strong' && pref.length ? 0.03 : 0.12)) castVote(m, id, ''); else castVote(m, id, t);
}

function botsAct(m: MfnMatch, now: number): boolean {
  const g = m.game;
  if (!g) return false;
  const key = `${m.phase}:${g.day}:${g.night}:${g.vote?.round ?? ''}:${g.turn?.idx ?? ''}:${g.speaker ?? ''}`;
  if (g.botKey !== key) { g.botKey = key; g.botAt = new Map(); g.botDone = new Set(); }
  let did = false;
  if (m.phase === 'night' && g.night >= 1) {
    for (const id of aliveIds(g).filter(x => isBot(m, x) && actionsOf(g.roles[x]).length)) {
      if (botWhen(g, `act:${id}`, now, 600, Math.max(900, m.settings.nightSecs * 1000 * 0.6))) did = botNightPick(m, id) || did;
    }
  } else if (m.phase === 'discuss') {
    for (const id of aliveIds(g).filter(x => isBot(m, x))) {
      if (!g.skips.has(id) && botWhen(g, `skip:${id}`, now, 1500, Math.max(2500, m.settings.discussion * 1000 * 0.6))) { g.skips.add(id); did = true; }
    }
  } else if (m.phase === 'turn' && g.turn) {
    const sp = g.turn.order[g.turn.idx]!;
    if (isBot(m, sp) && isAlive(g, sp) && !g.turn.silenced) {
      const ms = m.settings.turnSecs * 1000;
      if (botWhen(g, `nom:${sp}`, now, 900, Math.max(1500, ms * 0.4))) { botNominate(m, sp); did = true; }
      if (g.botDone.has(`nom:${sp}`) && botWhen(g, `end:${sp}`, now, 700, Math.max(1500, ms * 0.35))) { endTurn(m, sp, now); did = true; }
    }
  } else if (m.phase === 'vote' && g.vote) {
    for (const id of aliveIds(g).filter(x => isBot(m, x) && mayVote(g.vote!, x))) {
      if (g.vote.votes[id] === undefined && botWhen(g, `vote:${id}`, now, 700, Math.max(1500, Math.min(6000, timing.vote * 0.4)))) { botVote(m, id); did = true; }
    }
  } else if (m.phase === 'split' && g.split && isBot(m, g.split.closer)) {
    if (botWhen(g, 'split', now, 900, 2500)) { putToBallot(m, now, shuffle([...g.split.tied], rng).slice(0, rng() < 0.85 ? 2 : 1)); did = true; }
  } else if (m.phase === 'defend' && g.speaker && isBot(m, g.speaker)) {
    if (botWhen(g, `defend:${g.speaker}`, now, 1500, Math.max(2500, m.settings.donDefendSecs * 1000 * 0.5))) { nextDefend(m, now); did = true; }
  } else if (m.phase === 'last' && g.speaker && isBot(m, g.speaker)) {
    if (botWhen(g, `last:${g.speaker}`, now, 1200, 2600)) { nextLast(m, now); did = true; }
  }
  return did;
}

// ── What a player does ──────────────────────────────────────────────────────────

const seated = (m: MfnMatch, id: string): boolean => !!m.game && m.game.seats.includes(id) && m.players.some(p => p.userId === id && !p.left);
const inGame = (m: MfnMatch, id: string): boolean => seated(m, id) && isAlive(m.game!, id);

/** A night choice: `{ kind, target }` (target null = take the choice back). */
export function act(matchId: string, userId: string, raw: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !inGame(m, userId) || m.game.night < 1) return no(E.notNow);
  const g = m.game;
  const a = (raw && typeof raw === 'object' ? raw : {}) as { kind?: unknown; target?: unknown };
  const role = g.roles[userId]!;
  const kind = a.kind as ActKind;
  if (!actionsOf(role).includes(kind)) return no(E.badAction);
  const pick = (g.picks[userId] ??= {});
  if (a.target === null) { pick[kind] = null; if (kind === 'check') delete g.checkSeen[userId]; return { ok: true, match: m }; }
  if (typeof a.target !== 'string') return no(E.badAction);
  if (kind === 'heal' && healBlocked(g.lastHeal[userId], a.target)) return no(E.badAction);
  if (!validTargets(kind, userId, role, aliveIds(g), g.roles, g.lastHeal[userId] ?? null).includes(a.target)) return no(E.badAction);
  pick[kind] = a.target;
  if (kind === 'check') {
    const mafiaAlive = aliveIds(g).some(x => isKiller(g.roles[x]!));
    g.checkSeen[userId] = { target: a.target, result: role === 'don' ? donResult(g.roles[a.target]!) : policeResult(g.roles[a.target]!, mafiaAlive) };
  }
  return { ok: true, match: m };
}

const speakerOf = (g: Game): string | null => (g.turn && g.turn.idx >= 0 ? g.turn.order[g.turn.idx] ?? null : null);

/** The speaker nominates one alive player to be jailed (null = takes it back). Only in his own turn, and not when he is silenced. */
export function nominate(matchId: string, userId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'turn' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const g = m.game;
  if (speakerOf(g) !== userId || g.turn!.silenced) return no(E.notYourTurn);
  if (g.day === 1 && m.settings.noNomDay1) return no(E.notNow);
  if (target === null) {
    if (g.noms[userId]) { delete g.noms[userId]; addLog(g, 'withdraw', 'all', { a: seatNo(g, userId) }); }
    return { ok: true, match: m };
  }
  if (typeof target !== 'string' || target === userId || !isAlive(g, target)) return no(E.badAction);
  if (g.noms[userId] === target) return { ok: true, match: m };
  g.noms[userId] = target;
  addLog(g, 'nominate', 'all', { a: seatNo(g, userId), b: seatNo(g, target) });
  return { ok: true, match: m };
}

/** "(n) აცხადებს: <role>": the speaker says which role he is (true or not). */
export function claim(matchId: string, userId: string, role: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game || !inGame(m, userId)) return no(E.notNow);
  const g = m.game;
  const mine = (m.phase === 'turn' && speakerOf(g) === userId && !g.turn!.silenced) || (m.phase === 'last' && g.speaker === userId);
  if (!mine) return no(E.notYourTurn);
  if (!isRoleId(role) || role === 'cultist' || !ROLE_ORDER.includes(role)) return no(E.badAction);
  g.claims[userId] = role;
  addLog(g, 'claim', 'all', { a: seatNo(g, userId), r: role });
  return { ok: true, match: m };
}

function endTurn(m: MfnMatch, userId: string, now: number): boolean {
  const g = m.game!;
  if (m.phase === 'turn' && speakerOf(g) === userId) { nextTurn(m, now); return true; }
  if (m.phase === 'last' && g.speaker === userId) { nextLast(m, now); return true; }
  if (m.phase === 'defend' && g.speaker === userId) { nextDefend(m, now); return true; }
  return false;
}
export function endMyTurn(matchId: string, userId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game) return no(E.notNow);
  if (!seated(m, userId) || !endTurn(m, userId, now)) return no(E.notYourTurn);
  return { ok: true, match: m };
}

/** "Skip the discussion": when everybody who is here has, the personal turns begin. */
export function skipDiscussion(matchId: string, userId: string, on: boolean = true): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'discuss' || !m.game || !inGame(m, userId)) return no(E.notNow);
  if (on) m.game.skips.add(userId); else m.game.skips.delete(userId);
  return { ok: true, match: m };
}

function castVote(m: MfnMatch, id: string, target: string): void {
  const g = m.game!;
  const v = g.vote!;
  if (v.votes[id] === target) return;
  v.votes[id] = target;
  if (v.round === 'decide' || v.round === 'pair') addLog(g, 'decide', 'all', { a: seatNo(g, id), x: target });
  else if (target === '') addLog(g, 'abstain', 'all', { a: seatNo(g, id) });
  else addLog(g, 'vote', 'all', { a: seatNo(g, id), b: seatNo(g, target) });
}

/** A vote: for a nominee (not himself), '' to abstain; in the people's decision 'yes' / 'no'. It can be changed until the vote closes. */
export function vote(matchId: string, userId: string, target: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.game?.vote || !inGame(m, userId)) return no(E.notNow);
  const v = m.game.vote;
  if (typeof target !== 'string') return no(E.badVote);
  if (!mayVote(v, userId)) return no(E.badVote);
  if (v.round === 'decide' || v.round === 'pair') { if (target !== 'yes' && target !== 'no') return no(E.badVote); }
  else if (target !== '' && (target === userId || !v.candidates.includes(target) || !isAlive(m.game, target))) return no(E.badVote);
  castVote(m, userId, target);
  return { ok: true, match: m };
}

/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). The past games of the room stay. */
export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.connected && !p.left);
  if (real(m).length === 0) { closeMatch(m); return no(E.closed); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(real(m))!;
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
  m.status = 'lobby'; m.phase = 'deal'; m.game = null;
  return { ok: true, match: m };
}

export function again(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no(E.noAgain);
  const r = rematch(matchId, byUserId);
  if (!r.ok) return r;
  return startMatch(matchId, byUserId, now);
}

export const activeMatches = (): MfnMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── The table chat ──────────────────────────────────────────────────────────────

/** Dead while the game is on (a ghost), or a watcher: they have a channel of their own that the living never see. */
export function isGhost(m: MfnMatch, userId: string): boolean {
  if (m.status !== 'play' || !m.game) return false;
  if (m.players.some(p => p.userId === userId)) return m.game.seats.includes(userId) && !isAlive(m.game, userId) && m.game.speaker !== userId;
  return m.spectators.some(s => s.userId === userId);
}
/** Silenced by the Lady: a living player, until the next night. */
export const isSilenced = (m: MfnMatch, userId: string): boolean => m.status === 'play' && !!m.game && m.game.silenced.has(userId) && isAlive(m.game, userId) && m.phase !== 'night' && m.phase !== 'deal';
/** The living may write in the general discussion and in their own turn (and the dead in their last word), never otherwise while the game is on. */
export function chatClosed(m: MfnMatch, userId: string): boolean {
  if (m.status !== 'play' || !m.game) return false;
  if (isGhost(m, userId)) return false;
  const g = m.game;
  if (m.phase === 'discuss') return false;
  if (m.phase === 'turn') return speakerOf(g) !== userId;
  if (m.phase === 'last' || m.phase === 'defend') return g.speaker !== userId;
  return true;
}

export function say(m: MfnMatch, userId: string, text: unknown, now: number = Date.now()): { line: ChatLine; ghost: boolean } | string | null {
  if (chatClosed(m, userId)) return 'night';
  if (isSilenced(m, userId)) return E.silenced;
  const ghost = isGhost(m, userId);
  const r = chatSay(m, userId, text, now);
  if (r === null || typeof r === 'string') return r;
  if (ghost) r.watcher = true;
  return { line: r, ghost };
}
export function reactGate(m: MfnMatch, userId: string): string | null { return isSilenced(m, userId) ? E.silencedReact : null; }
export function audience(m: MfnMatch, ghost: boolean): Seat[] {
  const all: Seat[] = [...m.players, ...m.spectators];
  return ghost ? all.filter(s => isGhost(m, s.userId)) : all;
}
export function history(m: MfnMatch, viewerUserId: string): ChatLine[] {
  const lines = chatHistory(m);
  if (m.status !== 'play') return lines;
  return isGhost(m, viewerUserId) ? lines : lines.filter(l => !l.watcher);
}
export { chatMute };

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface LogOut { n: number; sec: 'd' | 'n'; no: number; k: string; a?: number; b?: number; r?: RoleId; x?: string; l?: number[]; private?: boolean }
const seeLine = (line: LogLine, me: RoleId | null, viewer: string, all: boolean): boolean => all || line.vis === 'all' || (typeof line.vis === 'object' && line.vis.to === viewer) || (line.vis === 'mafia' && !!me && isKiller(me));

export interface MfnPublicPlayer {
  userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  no: number; alive: boolean; silenced: boolean; role: RoleId | null; lastRole: RoleId | null;
  out: { cause: Cause; day: number; night: number; sec: 'd' | 'n' } | null;
  voted: boolean; skipped: boolean;
}

export interface MfnState {
  id: string; code: string; status: MfnStatus; hostId: string; maxPlayers: number; settings: MfnSettings;
  phase: MfnPhase; left: number; day: number; night: number;
  roles: Array<{ role: RoleId; count: number }>;
  startBlock: string | null;
  players: MfnPublicPlayer[];
  me: {
    playing: boolean; alive: boolean; no: number; role: RoleId | null;
    mates: Array<{ userId: string; role: RoleId }>;
    night: null | { check: null | { target: string; result: string }; kinds: ActKind[]; picks: NightPick; targets: Partial<Record<ActKind, string[]>>; team: Array<{ userId: string; kill: string | null }>; lastHeal: string | null; vest: boolean };
    vote: string | null; skipped: boolean; silenced: boolean; claimed: RoleId | null; nominated: string | null;
  };
  split: null | { closer: string; tied: string[] };
  /** Who speaks after the current speaker (a person who is here), so his phone can get its voice line ready; and the speaker whose line is being mended. */
  nextSpeaker: string | null; voiceTrouble: string | null;
  turn: null | { kind: 'turn' | 'last' | 'defend'; speaker: string; speakerNo: number; idx: number; total: number; silenced: boolean };
  firstNo: number | null;
  nominations: Array<{ from: string; to: string }>;
  claims: Array<{ by: string; role: RoleId }>;
  vote: null | { round: 'main' | 'runoff' | 'decide' | 'redo' | 'pair'; need: number; candidates: string[]; votes: Record<string, string> };
  verdict: null | { ids: string[]; how: string };
  discuss: null | { skips: number; needed: number };
  log: LogOut[];
  past: PastGame[];
  final: null | { winner: Winner; winners: string[]; roles: Record<string, RoleId> };
  spectators: ReturnType<typeof publicWatchers>;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; amWaiting: boolean; myUserId: string;
}

export function stateFor(m: MfnMatch, viewerUserId: string, now: number = Date.now()): MfnState {
  const g = m.game;
  const playing = !!g && m.status !== 'lobby';
  const me = !!g && seated(m, viewerUserId) && playing;
  const alive = !!g && me && isAlive(g, viewerUserId);
  const myRole: RoleId | null = me ? g!.roles[viewerUserId] ?? null : null;
  const over = m.status === 'results' && !!g?.winner;
  const revealed = (id: string): boolean => over || (m.settings.revealRoles && !!g && !isAlive(g, id));
  const humansN = humans(m).length;
  const counts = (g && playing ? g.dealt : roleCounts(m.settings, Math.max(humansN, MIN_PLAYERS))) as Record<string, number>;
  const seatsList: MfnPlayer[] = g && playing ? g.seats.map(id => m.players.find(p => p.userId === id)).filter((p): p is MfnPlayer => !!p) : m.players.filter(p => !(p.left && m.status === 'lobby'));
  const players: MfnPublicPlayer[] = seatsList.map((p, i) => {
    const o = g && playing ? g.out.find(x => x.id === p.userId) ?? null : null;
    return {
      userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
      no: g && playing ? g.seats.indexOf(p.userId) + 1 : i + 1, lastRole: m.status === 'lobby' ? m.lastRoles[p.userId] ?? null : null,
      alive: !o, silenced: !!g && playing && !o && g.silenced.has(p.userId) && m.phase !== 'night' && m.phase !== 'deal',
      role: g && playing && (revealed(p.userId) || (viewerUserId === p.userId && me)) ? g.roles[p.userId] ?? null : null,
      out: o ? { cause: o.cause, day: o.day, night: o.night, sec: o.sec } : null,
      voted: !!g?.vote && g.vote.votes[p.userId] !== undefined, skipped: !!g && m.phase === 'discuss' && g.skips.has(p.userId),
    };
  });
  // The people whose roles this viewer knows by the rules: the mafia team and the cult.
  const mates: Array<{ userId: string; role: RoleId }> = [];
  if (g && alive && myRole) {
    for (const id of aliveIds(g)) {
      if (id === viewerUserId) continue;
      const r = g.roles[id]!;
      const mafiaKnows = (isKiller(myRole) && isKiller(r)) || (myRole === 'spy' && isKiller(r));
      const cultKnows = (myRole === 'cult' && r === 'cultist') || (myRole === 'cultist' && (r === 'cult' || r === 'cultist'));
      if (mafiaKnows || cultKnows) mates.push({ userId: id, role: r });
    }
  }
  let night: MfnState['me']['night'] = null;
  if (g && alive && myRole && m.phase === 'night' && g.night >= 1 && g.picks[viewerUserId]) {
    const kinds = actionsOf(myRole);
    const al = aliveIds(g);
    night = {
      check: g.checkSeen[viewerUserId] ?? null, kinds, picks: { ...g.picks[viewerUserId] },
      targets: Object.fromEntries(kinds.map(k => [k, validTargets(k, viewerUserId, myRole, al, g.roles, g.lastHeal[viewerUserId] ?? null)])),
      team: isKiller(myRole) && !donMode(m.settings) ? al.filter(x => x !== viewerUserId && isKiller(g.roles[x]!)).map(x => ({ userId: x, kill: g.picks[x]?.kill ?? null })) : [],
      lastHeal: myRole === 'doctor' ? g.lastHeal[viewerUserId] ?? null : null, vest: myRole === 'bulletproof' ? !g.vestUsed.has(viewerUserId) : false,
    };
  }
  const sp = g && m.status === 'play' ? (m.phase === 'turn' ? speakerOf(g) : m.phase === 'last' || m.phase === 'defend' ? g.speaker : null) : null;
  const t = g?.turn;
  const logAll = over;
  const log: LogOut[] = g && playing
    ? g.log.filter(l => seeLine(l, myRole, viewerUserId, logAll)).map(l => ({
      n: l.n, sec: l.sec, no: l.no, k: l.k, a: l.a, b: l.b, r: l.r === undefined ? undefined : (over || l.k === 'claim' || m.settings.revealRoles ? l.r : undefined), x: l.x, l: l.l,
      private: l.vis !== 'all' ? true : undefined,
    })) : [];
  const alives = g ? aliveIds(g).filter(id => present(m, id) && !isTableBot(id)) : [];
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings, roles: [...m.settings.roles] },
    phase: m.phase, left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0, day: g && playing ? Math.max(0, g.day) : 0, night: g && playing ? Math.max(0, g.night) : 0,
    roles: ROLE_ORDER.filter(r => counts[r] > 0).map(r => ({ role: r, count: counts[r] })),
    startBlock: m.status === 'lobby' ? startBlock(m) : null,
    players,
    me: {
      playing: me, alive, no: me && g ? seatNo(g, viewerUserId) : 0, role: myRole, mates, night,
      vote: alive && g?.vote ? g.vote.votes[viewerUserId] ?? null : null,
      skipped: !!g && alive && m.phase === 'discuss' && g.skips.has(viewerUserId),
      silenced: !!g && isSilenced(m, viewerUserId),
      claimed: me && g ? g.claims[viewerUserId] ?? null : null,
      nominated: me && g ? g.noms[viewerUserId] ?? null : null,
    },
    nextSpeaker: sp && g && m.status === 'play' ? nextSpeakerOf(m, now) : null,
    voiceTrouble: sp && g?.vh && g.vh.key === turnKey(m) && g.vh.trouble ? sp : null,
    split: g?.split && m.phase === 'split' ? { closer: g.split.closer, tied: [...g.split.tied] } : null,
    turn: g && sp && m.status === 'play' ? { kind: m.phase === 'last' ? 'last' : m.phase === 'defend' ? 'defend' : 'turn', speaker: sp, speakerNo: seatNo(g, sp), idx: m.phase === 'turn' && t ? t.idx + 1 : 0, total: m.phase === 'turn' && t ? t.order.length : 0, silenced: m.phase === 'turn' && !!t?.silenced } : null,
    firstNo: g && playing && g.day >= 1 && g.firstNow !== null ? g.firstNow + 1 : null,
    nominations: g && playing ? Object.entries(g.noms).filter(([f, to]) => isAlive(g, f) && isAlive(g, to)).map(([from, to]) => ({ from, to })) : [],
    claims: g && playing ? Object.entries(g.claims).map(([by, role]) => ({ by, role })) : [],
    vote: g?.vote && m.status === 'play' && (m.phase === 'vote') ? { round: g.vote.round, need: donNeeded(m.settings, aliveIds(g).length), candidates: [...g.vote.candidates], votes: { ...g.vote.votes } } : null,
    verdict: g?.verdict && m.status === 'play' && m.phase === 'verdict' ? { ids: [...g.verdict.ids], how: g.verdict.how } : null,
    discuss: g && m.phase === 'discuss' ? { skips: g.skips.size, needed: alives.length } : null,
    log,
    past: m.past.map(p => ({ ...p, players: p.players.map(x => ({ ...x })) })),
    final: over && g ? { winner: g.winner!, winners: g.winners, roles: { ...g.roles } } : null,
    spectators: publicWatchers(m),
    serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
  };
}

// ── Voice ───────────────────────────────────────────────────────────────────────

// ── The speaker's voice line (see bnkVoiceHealth.ts; the same baton as the Bunker) ─────────────

/** The one person speaking now (a personal turn, a defence or a last word), or null. */
const speakerNow = (m: MfnMatch): string | null => {
  const g = m.game;
  if (!g || m.status !== 'play') return null;
  return m.phase === 'turn' ? speakerOf(g) : m.phase === 'last' || m.phase === 'defend' ? g.speaker : null;
};
/** One id per turn: the phase, the day / night, the place in the queue and the person. */
const turnKey = (m: MfnMatch): string => `${m.phase}:${m.game!.day}:${m.game!.night}:${m.game!.turn?.idx ?? 0}:${speakerNow(m) ?? ''}`;
/** The next person (who is really here: a bot has no microphone) after the current speaker, in the queue of the phase that is on. */
function nextSpeakerOf(m: MfnMatch, now: number = Date.now()): string | null {
  void now;
  const g = m.game!;
  const ok = (id: string) => present(m, id) && !isBot(m, id) && isAlive(g, id) && !g.silenced.has(id);
  if (m.phase === 'turn' && g.turn) return nextVoiceSpeaker(g.turn.order, g.turn.idx, ok);
  if (m.phase === 'last') return nextVoiceSpeaker(g.queue, -1, id => present(m, id) && !isBot(m, id));
  if (m.phase === 'defend') return nextVoiceSpeaker(g.defend, -1, id => present(m, id) && !isBot(m, id));
  return null;
}
/** The voice state of the turn that is on (made when the turn is first seen), or null outside a one-person turn. */
function vhTurn(m: MfnMatch, now: number): TurnVoice | null {
  const g = m.game;
  if (!g || !speakerNow(m)) return null;
  const key = turnKey(m);
  if (!g.vh || g.vh.key !== key) g.vh = newTurnVoice(key, now);
  return g.vh;
}
export type VoiceReadyRole = 'now' | 'next' | 'none';
/** A phone says its voice line is ready (or is not): diagnostics only, the turn is never held back by it. In Don mode's night 0 every living killer is 'now'. */
export function voiceReady(matchId: string, userId: string, ok: boolean, why: unknown, now: number = Date.now()): { ok: boolean; role: VoiceReadyRole } | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.game || !seated(m, userId)) return null;
  const tv = vhTurn(m, now);
  const sp = speakerNow(m);
  const role: VoiceReadyRole = !tv || !sp ? 'none' : sp === userId ? 'now' : nextSpeakerOf(m, now) === userId ? 'next' : 'none';
  if (tv && role !== 'none') {
    tv.ready.set(userId, { at: now, ok, why: String(why ?? '').slice(0, 24), forNow: role === 'now' });
    if (role === 'now' && ok) tv.trouble = false;   // he mended it himself
  }
  return { ok: true, role };
}
/** A listener hears nothing from the speaker, 2 s into his turn: `rebuild` (his phone makes its line again), `banner` (the table is told), or nothing. */
export function voiceStall(matchId: string, reporterId: string, now: number = Date.now()): { act: StallVerdict; speaker: string | null } {
  const m = matches.get(matchId);
  const none = { act: 'ignore' as StallVerdict, speaker: null };
  if (!m || m.status !== 'play' || !m.game || !seated(m, reporterId)) return none;
  const tv = vhTurn(m, now);
  const sp = speakerNow(m);
  if (!tv || !sp || sp === reporterId || isBot(m, sp) || !present(m, sp)) return none;
  const listeners = real(m).filter(p => p.connected && p.userId !== sp).length;
  const act = stallVerdict(tv, reporterId, listeners, now);
  applyVerdict(tv, act, now);
  return { act, speaker: sp };
}
/** A packet of the speaker went through the p2p relay (the server sees it; direct lines it does not). */
export function mfnNoteAudio(room: string, identity: string, now: number = Date.now()): void {
  const m = matches.get(room.slice('mfn_'.length));
  const g = m?.game;
  if (!m || !g) return;
  g.relayAt.set(identity, now);
  if (g.vh && speakerNow(m) === identity && g.vh.key === turnKey(m) && now >= g.vh.at) g.vh.heard = true;
}
/** Relay rooms: a speaker whose packets do not arrive 2 s into his turn is told to rebuild his line. `changed`: the banner went up or down. */
export function voiceTick(m: MfnMatch, now: number): { rebuild: string | null; changed: boolean } {
  const g = m.game;
  const out = { rebuild: null as string | null, changed: false };
  if (!g || m.status !== 'play') return out;
  const tv = vhTurn(m, now);
  const sp = tv ? speakerNow(m) : null;
  if (!tv || !sp) return out;
  if (tv.trouble && tv.heard) { tv.trouble = false; out.changed = true; return out; }
  if (isBot(m, sp) || !present(m, sp) || !relaySilent(tv, g.relayAt.get(sp), now)) return out;
  const v = relayVerdict(tv, now);
  applyVerdict(tv, v, now);
  if (v === 'rebuild') out.rebuild = sp;
  if (v === 'banner') out.changed = true;
  return out;
}

/**
 * RECEIVING side of the voice rule, per listener (the p2p relay asks it for every packet it would pass on; a transport that cannot be filtered per
 * listener — LiveKit, the Cloudflare SFU — is held by the phones' own mute instead, with the same rule, see client mfnVoiceMode.listenRule):
 * Don mode's night 0 is the mafia's planning — only the living Mafia / Don (who speak) and the Spy (who listens) hear it; the other players, the dead and the
 * watchers hear nothing. Every other moment is one open room whose speakers `mfnCanPublish` already limits.
 */
export function mayHear(m: Pick<MfnMatch, 'status' | 'phase' | 'game' | 'settings'>, listenerId: string, speakerId: string): boolean {
  const g = m.game;
  if (m.status !== 'play' || !g) return true;
  if (m.phase === 'night' && g.night === 0 && donMode(m.settings)) {
    const lr = g.roles[listenerId], sr = g.roles[speakerId];
    return !!lr && !!sr && isAlive(g, listenerId) && isMafiaTeam(lr) && isKiller(sr);
  }
  return true;
}
export const mfnMayHear = (room: string, listenerIdentity: string, speakerIdentity: string): boolean => {
  const m = matches.get(room.slice('mfn_'.length));
  return !m || mayHear(m, listenerIdentity, speakerIdentity);
};

export const mfnVoiceRoom = (matchId: string): string => `mfn_${matchId}`;
/**
 * Who may be HEARD in `mfn_<id>` at all (the join rule, for LiveKit tokens, the SFU and the p2p handshake): the people at the table. It does NOT
 * change per phase: the speaker changes every few seconds and a line cannot be re-made that fast. The per-phase rule is `mfnVoiceNow`
 * (the p2p relay asks it for every packet; every client also mutes what it must not hear and its own microphone).
 */
export const mfnVoiceRights = voiceRights('mfn', id => matches.get(id) ?? null);
/**
 * Who may be heard right now: the lobby and the results, everybody; the deal, the night, the morning, the vote and the verdict, nobody; the general
 * discussion, the living who are not silenced; a personal turn or a last word, only the speaker (not when silenced). Dead people and watchers only listen.
 */
export function mfnCanPublish(m: Pick<MfnMatch, 'status' | 'phase' | 'game'> & { settings?: MfnSettings }, userId: string): boolean {
  if (m.status !== 'play') return true;
  const g = m.game;
  if (!g) return true;
  if (m.phase === 'discuss') return isAlive(g, userId) && !g.silenced.has(userId);
  if (m.phase === 'turn') return speakerOf(g) === userId && isAlive(g, userId) && !g.turn!.silenced;
  if (m.phase === 'last' || m.phase === 'defend') return g.speaker === userId;
  if (m.phase === 'night' && g.night === 0 && !!m.settings && donMode(m.settings)) return isAlive(g, userId) && isKiller(g.roles[userId]!);
  return false;
}
export const mfnVoiceNow = (room: string, identity: string): { canPublish: boolean } | null => {
  const r = mfnVoiceRights(room, identity);
  if (!r || !r.canPublish) return r;
  const m = matches.get(room.slice('mfn_'.length));
  return { canPublish: !m || mfnCanPublish(m, identity) };
};
export function _reset(): void { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];
void shuffle;

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
