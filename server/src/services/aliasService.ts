/**
 * ალიასი (Alias / Taboo) — team word-guessing game. Two teams; on each turn a
 * describer from the active team explains words (out loud, via voice/chat)
 * while teammates guess. Describer marks ✓ (correct, +1) or → (skip, −1 or 0, the host's choice).
 * First team to the target score wins. Turn timing lives in the socket layer.
 *
 * The host may also name the teams, filter the words by category and difficulty, and switch on
 * „აკრძალული!“: the other team then sees the word and may call out a describer who used its root.
 *
 * Pure logic — no socket.io. Follows the UNO/Blackout service conventions:
 * in-memory Maps, reconnect-aware join, per-viewer safe state, 3h GC.
 */
import { waitAtTable, seatWaiting, canWait, dropWatcher, isWaiting, freeSeats } from './tableKit.js';
import { randomBytes } from 'crypto';
import { ALIAS_WORDS, ALIAS_CARDS, ALIAS_CATEGORIES, ALIAS_DIFFICULTIES, type AliasCategory, type AliasDifficulty } from './aliasWords.js';
import { visibleWatchers } from '../lib/stealth.js';
import { cleanText, isCrude, defaultVorCards, parseVorImport, shuffledDeck, type VorCard } from './vorPack.js';
import { isListed, bornPrivate } from './tablePrivacy.js';

/**
 * A room is only open while somebody is still in it.
 *
 * Every listing used to go by status alone, so a lobby whose players had all
 * closed the app went on being advertised until the three-hour sweep — and a
 * player tapping it walked into an empty table. Presence is the honest test.
 */
function hasSomeoneIn(players: Array<{ connected: boolean }>): boolean {
  return players.some(p => p.connected);
}


export type AliasStatus = 'waiting' | 'play' | 'finished';

/**
 * What the table knows about someone beyond their name: how they look, and whether they are staff.
 * Looked up from their profile when they sit down; a guest has none of it.
 */
export interface AliasWho {
  avatar?: string;
  avatarUrl?: string | null;
  frame?: string | null;
  /** A moderator or admin, who may remove people from any table they are in. */
  staff?: boolean;
}

export interface AliasPlayer extends Required<AliasWho> {
  userId: string;
  socketId: string;
  nickname: string;
  seat: number;
  connected: boolean;
  team: 0 | 1;
}

/** Someone watching: at the table's screen, on its voice, but not at the table. */
export interface AliasSpectator extends Required<AliasWho> {
  userId: string;
  socketId: string;
  nickname: string;
  connected: boolean;
}

const person = (who: AliasWho = {}): Required<AliasWho> =>
  ({ avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null, staff: !!who.staff });

/** The same engine plays two games: plain ალიასი, and ვოროვსკოი ალიასი (explain the MEANING of a thieves' slang word). */
export type AliasPack = 'alias' | 'vor';
/** ✓ guessed (+1) · ½ partly (+½) · ✗ skipped (the host's penalty, 0 or −1). */
export type VorMark = 'ok' | 'half' | 'skip';
export interface VorRoundCard extends VorCard { status: VorMark }

export const VOR_ROUND_SECONDS = [45, 60, 90] as const;
export const VOR_TARGETS = [20, 30, 50] as const;
export const VOR_TEAM_NAME_MAX = 16;

/** ალიასი — what the host may choose in the lobby. */
export const ALIAS_ROUND_SECONDS = [30, 45, 60, 90] as const;
export const ALIAS_TARGETS = [20, 30, 50, 75] as const;
export const ALIAS_TEAM_NAMES: [string, string] = ['ლურჯები', 'წითლები'];
export const ALIAS_TEAM_NAME_MAX = 16;
/** A filtered deck smaller than this is widened: a team would be playing it from memory. */
export const ALIAS_MIN_DECK = 60;
/** „აკრძალული!“: how often the other team may call it in one turn, and how soon after a new card. */
export const FORBIDDEN_PER_TURN = 3;
export const FORBIDDEN_GRACE_MS = 2500;

export interface AliasSettings {
  targetScore: number;
  roundSeconds: number;
  /** What a skipped word costs the team: 0 or 1. */
  skipPenalty: 0 | 1;
  teamNames: [string, string];
  /** „აკრძალული!“ is on. */
  forbidden: boolean;
  /** Empty = all of them. */
  difficulties: AliasDifficulty[];
  categories: AliasCategory[];
}

/**
 * The words these settings deal from. A choice too narrow to play keeps its categories and takes
 * every difficulty; narrower still (no category is, today) it is the whole bank. `matched` is what
 * the choice itself holds, so the host can be told when the deck is wider than what was asked for.
 */
export function aliasPool(f: Pick<AliasSettings, 'difficulties' | 'categories'>): { words: string[]; matched: number } {
  const cat = (c: AliasCategory) => f.categories.length === 0 || f.categories.includes(c);
  const dif = (d: AliasDifficulty) => f.difficulties.length === 0 || f.difficulties.includes(d);
  const exact = ALIAS_CARDS.filter(c => cat(c.category) && dif(c.difficulty));
  let cards = exact;
  if (cards.length < ALIAS_MIN_DECK) cards = ALIAS_CARDS.filter(c => cat(c.category));
  if (cards.length < ALIAS_MIN_DECK) cards = ALIAS_CARDS;
  return { words: cards.map(c => c.word), matched: exact.length };
}

/** Everything ვოროვსკოი adds to a table. Lives on the match only when `pack === 'vor'`. */
export interface VorState {
  teamNames: [string, string];
  /** What a skipped word costs the team: 0 or 1. */
  skipPenalty: 0 | 1;
  /** This room's own pool: the default, or the host's import (replacing or added to it). */
  cards: VorCard[];
  /** How many of `cards` came from an import (0 = the default pack as is). */
  imported: number;
  deck: number[];
  deckPos: number;
  /** The card on the table now — its meaning goes to the explainer only. */
  current: VorCard | null;
  /** Words settled in the running turn. */
  round: VorRoundCard[];
  /** After the clock: the turn laid open for the host to adjust and confirm. */
  review: { team: 0 | 1; describerId: string; cards: VorRoundCard[] } | null;
  kingPaid: boolean;
}

export interface AliasTurn {
  team: 0 | 1;
  describerId: string;
  endsAt: number;
  correct: number;
  skipped: number;
  /** Words resolved this turn, for the end-of-turn recap (word + gotIt; `by` = who called „აკრძალული!“ on it). */
  log: { word: string; got: boolean; by?: string }[];
  /** Which card of the turn is in hand, and since when: a tap meant for the one before is refused. */
  cardNo: number;
  cardAt: number;
  forbidden: number;
  lastForbidden: { n: number; byId: string; byName: string; word: string } | null;
}

export interface AliasMatch {
  id: string;
  code: string;
  /** პირადი ოთახი (services/tablePrivacy.ts). */
  isPrivate?: boolean;
  allowWatch?: boolean;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: AliasPlayer[];
  spectators: AliasSpectator[];
  /** Removed by the host or by staff: they do not get back in. */
  kicked: Set<string>;
  /** When each "wake up" was last sent, by `from>to`, so nobody can be buzzed over and over. */
  nudgedAt: Map<string, number>;
  pack: AliasPack;
  vor: VorState | null;
  settings: AliasSettings;
  scores: [number, number];
  deck: string[];
  deckPos: number;
  /** Rotating describer index per team. */
  describerIdx: [number, number];
  activeTeam: 0 | 1;
  turn: AliasTurn | null;
  currentWord: string | null;
  winner: 0 | 1 | null;
  dissolved: boolean;
  round: number;
  createdAt: number;
}

export interface AliasPublicState {
  id: string;
  code: string;
  pack: AliasPack;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: { userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Who is watching — shown to everyone, so the players can see their audience. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  settings: AliasSettings;
  /** ალიასი only: cards in the deck these settings deal from, and how many match the filter itself. */
  deckInfo: { size: number; matched: number };
  scores: [number, number];
  activeTeam: 0 | 1;
  turn: {
    team: 0 | 1; describerId: string; describerName: string; endsAt: number; correct: number; skipped: number;
    cardNo: number; forbidden: number; forbiddenLeft: number; lastForbidden: { n: number; byId: string; byName: string; word: string } | null;
  } | null;
  /** The word for an opponent who may call „აკრძალული!“ on it — only while that is switched on and the turn runs. */
  rivalWord: string | null;
  /** When it's between turns, the player who may press "start" for the active team. */
  nextDescriberId: string | null;
  lastTurnLog: { word: string; got: boolean; by?: string }[] | null;
  /** ვოროვსკოი only. The meaning of the card is in here for the explainer alone; the review is for the whole table. */
  vor: {
    teamNames: [string, string];
    skipPenalty: 0 | 1;
    packSize: number;
    imported: number;
    word: string | null;
    meaning: string | null;
    progress: { ok: number; half: number; skip: number };
    review: { team: 0 | 1; describerId: string; describerName: string; cards: VorRoundCard[]; delta: number } | null;
  } | null;
  /** The word — only ever populated for the active describer. */
  myWord: string | null;
  amDescriber: boolean;
  myTeam: 0 | 1 | null;
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  amWaiting?: boolean;
  /** Seats a watcher could still take (0 = none); only meaningful to a watcher. */
  seatsFree: number;
  /** The viewer may remove people from this table: they are the host, or staff. */
  canModerate: boolean;
  winner: 0 | 1 | null;
  dissolved: boolean;
  myUserId: string;
  round: number;
}

export interface AliasListItem {
  id: string; code: string; pack: AliasPack; hostName: string; playerCount: number; maxPlayers: number; status: AliasStatus;
  /** The room's rules, as the host set them. */
  targetScore: number; roundSeconds: number;
}

/** A table that can be watched: still in its lobby or being played. */
export interface AliasWatchItem extends AliasListItem { spectatorCount: number }

/** A table has room for this many watchers; past it the screen is a crowd, not an audience. */
export const MAX_SPECTATORS = 30;

const matches = new Map<string, AliasMatch>();
const playerMatch = new Map<string, string>();

function code6(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}
function shuffle<T>(a: T[]): T[] { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; }

/**
 * Words dealt lately, by any table. A new deck puts them last, so a second game — in the same room
 * or in another — does not open with words the first has just worn out. In memory only: a restart
 * forgets them, and nothing here needs to outlive one.
 */
const recentlyDealt: string[] = [];
/** Remember at most this much of the bank, so a new deck always has plenty of fresh words to start on. */
const RECENT_CAP = Math.floor(ALIAS_WORDS.length * 0.6);

function noteDealt(word: string): void {
  recentlyDealt.push(word);
  if (recentlyDealt.length > RECENT_CAP) recentlyDealt.shift();
}

/** The whole pool once, shuffled — the words nobody has been dealt lately first. */
function freshDeck(pool: string[] = ALIAS_WORDS): string[] {
  const recent = new Set(recentlyDealt);
  return [
    ...shuffle(pool.filter(w => !recent.has(w))),
    ...shuffle(pool.filter(w => recent.has(w))),
  ];
}

export function createMatch(hostId: string, socketId: string, nickname: string, opts: { maxPlayers?: number; targetScore?: number; roundSeconds?: number; pack?: string }, who?: AliasWho): AliasMatch {
  const id = randomBytes(8).toString('hex');
  const pack: AliasPack = opts.pack === 'vor' ? 'vor' : 'alias';
  const m: AliasMatch = {
    id, code: code6(), pack, vor: null, status: 'waiting', hostId,
    maxPlayers: Math.min(12, Math.max(2, Number(opts.maxPlayers ?? 8))),
    players: [{ userId: hostId, socketId, nickname, seat: 0, connected: true, team: 0, ...person(who) }],
    spectators: [],
    kicked: new Set(), ...bornPrivate('alias', hostId),
    nudgedAt: new Map(),
    settings: {
      targetScore: Math.min(100, Math.max(10, Number(opts.targetScore ?? 30))),
      roundSeconds: Math.min(120, Math.max(30, Number(opts.roundSeconds ?? 60))),
      skipPenalty: 1, teamNames: [...ALIAS_TEAM_NAMES], forbidden: false, difficulties: [], categories: [],
    },
    scores: [0, 0], deck: pack === 'vor' ? [] : freshDeck(), deckPos: 0,
    describerIdx: [0, 0], activeTeam: 0, turn: null, currentWord: null, winner: null, dissolved: false, round: 0, createdAt: Date.now(),
  };
  if (pack === 'vor') {
    // Its own clock and goal: a round of 45/60/90 seconds, a target of 20/30/50.
    const near = <T extends number>(list: readonly T[], v: number, d: T): T => list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), list.includes(d) ? d : list[0]!);
    m.settings = { ...m.settings, roundSeconds: near(VOR_ROUND_SECONDS, Number(opts.roundSeconds ?? 60), 60), targetScore: near(VOR_TARGETS, Number(opts.targetScore ?? 30), 30) };
    const cards = defaultVorCards();
    m.vor = { teamNames: [...ALIAS_TEAM_NAMES], skipPenalty: 0, cards, imported: 0, deck: shuffledDeck(cards.length), deckPos: 0, current: null, round: [], review: null, kingPaid: false };
  }
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref();
  return m;
}

export function getMatch(id: string): AliasMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): AliasMatch | null { for (const m of matches.values()) if (m.code === code && m.status !== 'finished') return m; return null; }
export function getMatchForSocket(socketId: string): AliasMatch | null { for (const m of matches.values()) if (m.players.some(p => p.socketId === socketId)) return m; return null; }
function getWatchedMatchForSocket(socketId: string): AliasMatch | null { for (const m of matches.values()) if (m.spectators.some(s => s.socketId === socketId)) return m; return null; }
export function isSpectator(m: AliasMatch, userId: string): boolean { return m.spectators.some(s => s.userId === userId); }
export function listMatches(): AliasListItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && !m.dissolved && hasSomeoneIn(m.players) && (m.status === 'waiting' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(m => ({
    id: m.id, code: m.code, pack: m.pack, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status,
    targetScore: m.settings.targetScore, roundSeconds: m.settings.roundSeconds,
  }));
}

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): AliasWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && hasSomeoneIn(m.players)).map(m => ({
    id: m.id, code: m.code, pack: m.pack, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, spectatorCount: visibleWatchers(m.spectators).length,
    targetScore: m.settings.targetScore, roundSeconds: m.settings.roundSeconds,
  }));
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): { match: AliasMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const ex = m.players.find(p => p.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.status !== 'waiting') {   // a game is going on: watch it, and sit down when the next one starts
    if (m.status === 'finished' || m.dissolved) return null;
    const was = isWaiting(m, userId);
    const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
    if (!w) return null;
    playerMatch.set(userId, matchId);
    // A watcher who asks for a seat is news too (the state they see changes to "waiting for the next game").
    return { match: m, isNew: w.isNew || !was };
  }
  if (m.players.length >= m.maxPlayers) return null;
  // A watcher who takes a seat in the lobby stops being one: no seat and a place in the audience at once would be two people.
  dropWatcher(m as never, userId);
  // Auto-balance onto the smaller team.
  const t0 = m.players.filter(p => p.team === 0).length, t1 = m.players.filter(p => p.team === 1).length;
  m.players.push({ userId, socketId, nickname, seat: m.players.length, connected: true, team: t0 <= t1 ? 0 : 1, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Watch a table. Allowed in the lobby and in play, never at a table that has finished.
 *
 * A spectator is not a player: no team, no seat, no word, and they are not counted when the table
 * is full or when it is time to start. Someone who is already playing and asks to watch their own
 * table is simply back at it. `isNew` is true when the audience grew, so the players can be told.
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): { match: AliasMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished' || m.kicked.has(userId)) return null;
  const player = m.players.find(p => p.userId === userId);
  if (player) { player.socketId = socketId; player.connected = true; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  const ex = m.spectators.find(s => s.userId === userId);
  if (ex) { ex.socketId = socketId; ex.connected = true; ex.nickname = nickname; playerMatch.set(userId, matchId); return { match: m, isNew: false }; }
  if (m.spectators.length >= MAX_SPECTATORS) return null;
  m.spectators.push({ userId, socketId, nickname, connected: true, ...person(who) });
  playerMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/** A spectator walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  (m as { waiting?: Set<string> }).waiting?.delete(userId);
  m.spectators = m.spectators.filter(s => s.userId !== userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (m.players.length === 0 && m.spectators.length === 0) { matches.delete(matchId); return null; }
  return m;
}

/**
 * The last player has gone. A table with people still watching stays, closed, so they are told it
 * is over instead of staring at a game that will never move; with nobody left it is deleted.
 */
function closeOrDelete(m: AliasMatch): AliasMatch | null {
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  m.status = 'finished';
  m.dissolved = true;
  m.turn = null; m.currentWord = null; resetVorRound(m);
  return m;
}

export function switchTeam(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'waiting') return null;
  const p = m.players.find(pl => pl.userId === userId);
  if (!p) return null;
  p.team = p.team === 0 ? 1 : 0;
  return m;
}

/**
 * A player leaves the table — by choice, or because they were removed. The table goes on without
 * them: the host passes to someone else, the turn of a describer who left is cut short, and the
 * game ends only if a team is left with nobody to play it (or nobody is left at all).
 *
 * It used to end the match for everybody the moment anyone walked out mid-game, which threw the
 * rest of the table out of a game they were enjoying — and left some of them holding a screen for
 * a table that no longer existed.
 */
function removePlayer(m: AliasMatch, userId: string): AliasMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  if (!m.players.some(p => p.userId === userId)) return m;
  m.players = m.players.filter(p => p.userId !== userId);
  m.players.forEach((p, i) => { p.seat = i; });
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === userId) m.hostId = (m.players.find(p => p.connected) ?? m.players[0]!).userId;
  if (m.status === 'play') {
    const bothTeams = [0, 1].every(t => m.players.some(p => p.team === t));
    if (!bothTeams) { m.status = 'finished'; m.dissolved = true; m.turn = null; m.currentWord = null; resetVorRound(m); return m; }
    // The describer left: their clock stops now, and the other team's turn comes round.
    if (m.turn && m.turn.describerId === userId) m.turn.endsAt = Date.now();
  }
  return m;
}

export function leaveMatch(matchId: string, userId: string): AliasMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/** The table someone is at, as a player or a watcher. */
export function tableOf(userId: string): AliasMatch | null {
  const id = playerMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

/**
 * Remove someone from the table. The host may, and so may staff — a moderator or admin who is at
 * the table. A host can be removed too (by staff), and the table passes to someone else. The
 * person removed cannot sit back down at this table.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: AliasMatch | null; target: AliasPlayer | AliasSpectator } | null {
  const m = matches.get(matchId);
  if (!m || targetUserId === byUserId) return null;
  const by = m.players.find(p => p.userId === byUserId) ?? m.spectators.find(s => s.userId === byUserId);
  if (byUserId !== m.hostId && !by?.staff) return null;
  const player = m.players.find(p => p.userId === targetUserId);
  const target = player ?? m.spectators.find(s => s.userId === targetUserId);
  if (!target) return null;
  m.kicked.add(targetUserId);
  return { match: player ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

/** The host hands the table to another player who is there. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || targetUserId === byUserId) return null;
  if (!m.players.some(p => p.userId === targetUserId && p.connected)) return null;
  m.hostId = targetUserId;
  return m;
}

/** A player can be buzzed by the same person only this often. */
export const NUDGE_COOLDOWN_MS = 8_000;

/**
 * "Wake up": one player pokes another. Players only — a watcher is not heard, and does not poke
 * either. Returns who it is from, `'cooldown'` if they did it a moment ago, or null if it is not
 * allowed.
 */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: AliasPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  const by = m?.players.find(p => p.userId === byUserId);
  const to = m?.players.find(p => p.userId === targetUserId);
  if (!m || !by || !to || by === to) return null;
  const key = `${byUserId}>${targetUserId}`;
  if (now - (m.nudgedAt.get(key) ?? 0) < NUDGE_COOLDOWN_MS) return 'cooldown';
  m.nudgedAt.set(key, now);
  return { from: by.nickname, to };
}

/** Re-attach a player who came back on a new socket. See liesService.resumeForUser. */
export function resumeForUser(userId: string, socketId: string): AliasMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m || m.dissolved || m.status === 'finished') { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(pl => pl.userId === userId);
  if (p) { p.socketId = socketId; p.connected = true; return m; }
  const s = m.spectators.find(sp => sp.userId === userId);
  if (s) { s.socketId = socketId; s.connected = true; return m; }
  playerMatch.delete(userId);
  return null;
}

export function disconnectSocket(socketId: string): string | null {
  // A watcher who drops is simply gone — nothing waits for them. If they are back in a moment (a
  // reload), the client sits down to watch again.
  const watched = getWatchedMatchForSocket(socketId);
  if (watched) {
    const who = watched.spectators.find(sp => sp.socketId === socketId)!;
    leaveSpectator(watched.id, who.userId);
    return watched.id;
  }
  const m = getMatchForSocket(socketId);
  if (!m) return null;
  const p = m.players.find(pl => pl.socketId === socketId)!;
  if (m.status === 'waiting' || m.status === 'finished') { leaveMatch(m.id, p.userId); return m.id; }
  p.connected = false;
  return m.id;
}

/** Explicit leave during active play — end the match for everyone. */
export function dissolveMatch(matchId: string, leaverId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  playerMatch.delete(leaverId);
  m.players = m.players.filter(p => p.userId !== leaverId);
  if (m.players.length === 0) return closeOrDelete(m);
  if (m.hostId === leaverId) m.hostId = m.players[0]!.userId;
  m.status = 'finished';
  m.dissolved = true;
  m.turn = null; m.currentWord = null; resetVorRound(m);
  return m;
}

function drawWord(m: AliasMatch): string {
  if (m.deckPos >= m.deck.length) { m.deck = freshDeck(aliasPool(m.settings).words); m.deckPos = 0; }
  const word = m.deck[m.deckPos++]!;
  noteDealt(word);
  return word;
}

/** A fresh round of ვოროვსკოი: nothing in hand, nothing under review. The pool, the deck and the host's settings stay. */
function resetVorRound(m: AliasMatch): void {
  if (!m.vor) return;
  m.vor.current = null; m.vor.round = []; m.vor.review = null; m.vor.kingPaid = false;
}

/** The next card of the room's pool. Every card is dealt once before any comes round again. */
function drawVor(v: VorState): VorCard {
  if (v.deckPos >= v.deck.length) { v.deck = shuffledDeck(v.cards.length); v.deckPos = 0; }
  return v.cards[v.deck[v.deckPos++]!]!;
}

const vorHost = (matchId: string, byUserId: string): AliasMatch | null => {
  const m = matches.get(matchId);
  return m?.vor && m.hostId === byUserId ? m : null;
};

/** Cleaned team name, or the old one when what came is empty. */
const teamName = (v: unknown, old: string): string => cleanText(String(v ?? '')).slice(0, VOR_TEAM_NAME_MAX).trim() || old;

/** ალიასი's team names: cleaned, never an insult, and never the same for both teams. */
function aliasTeamNames(v: unknown[], old: [string, string]): [string, string] {
  const clean = (i: 0 | 1) => {
    const t = typeof v[i] === 'string' ? cleanText(v[i] as string).slice(0, ALIAS_TEAM_NAME_MAX).trim() : '';
    return !t ? old[i] : isCrude(t) ? old[i] : t;
  };
  const a = clean(0), b = clean(1);
  return a.toLowerCase() === b.toLowerCase() ? old : [a, b];
}

/** A multi-choice from the wire: known values only, in the list's own order; all of them is the same as none. */
function choose<T>(v: unknown, known: readonly T[]): T[] | null {
  if (!Array.isArray(v)) return null;
  const picked = known.filter(k => v.includes(k));
  return picked.length === known.length ? [] : picked;
}

/** ალიასი: the host sets the table up in the lobby. Anything that is not one of the offered values is left as it was. */
export function setAliasSettings(matchId: string, byUserId: string, patch: Partial<Record<keyof AliasSettings, unknown>>): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.vor || m.hostId !== byUserId || m.status !== 'waiting') return null;
  const st = m.settings;
  const r = patch.roundSeconds, t = patch.targetScore;
  if ((ALIAS_ROUND_SECONDS as readonly unknown[]).includes(r)) st.roundSeconds = r as number;
  if ((ALIAS_TARGETS as readonly unknown[]).includes(t)) st.targetScore = t as number;
  if (patch.skipPenalty === 0 || patch.skipPenalty === 1) st.skipPenalty = patch.skipPenalty;
  if (typeof patch.forbidden === 'boolean') st.forbidden = patch.forbidden;
  if (Array.isArray(patch.teamNames)) st.teamNames = aliasTeamNames(patch.teamNames, st.teamNames);
  const before = `${st.difficulties}|${st.categories}`;
  st.difficulties = choose(patch.difficulties, ALIAS_DIFFICULTIES) ?? st.difficulties;
  st.categories = choose(patch.categories, ALIAS_CATEGORIES) ?? st.categories;
  // Another filter is another deck; the words dealt lately still go to the back of it.
  if (`${st.difficulties}|${st.categories}` !== before) { m.deck = freshDeck(aliasPool(st).words); m.deckPos = 0; }
  return m;
}

/** The host sets the table up in the lobby: round length, target, the cost of a skip, the teams' names. */
export function setVorSettings(matchId: string, byUserId: string, patch: { roundSeconds?: unknown; targetScore?: unknown; skipPenalty?: unknown; teamNames?: unknown }): AliasMatch | null {
  const m = vorHost(matchId, byUserId);
  if (!m || !m.vor || m.status !== 'waiting') return null;
  const r = Number(patch.roundSeconds), t = Number(patch.targetScore);
  if ((VOR_ROUND_SECONDS as readonly number[]).includes(r)) m.settings.roundSeconds = r;
  if ((VOR_TARGETS as readonly number[]).includes(t)) m.settings.targetScore = t;
  if (patch.skipPenalty === 0 || patch.skipPenalty === 1) m.vor.skipPenalty = patch.skipPenalty;
  if (Array.isArray(patch.teamNames)) m.vor.teamNames = [teamName(patch.teamNames[0], m.vor.teamNames[0]), teamName(patch.teamNames[1], m.vor.teamNames[1])];
  return m;
}

/** The host brings a word pack of his own: it replaces the default or is added to it. Checked here, never taken on trust. */
export function importVorWords(matchId: string, byUserId: string, raw: unknown, mode: unknown): { match: AliasMatch; added: number; duplicates: number } | { error: string } {
  const m = vorHost(matchId, byUserId);
  if (!m || !m.vor || m.status !== 'waiting') return { error: 'მხოლოდ ლობიში და მხოლოდ ჰოსტს შეუძლია' };
  const md = mode === 'add' ? 'add' : 'replace';
  const r = parseVorImport(raw, md);
  if (!r.ok) return { error: r.error };
  let cards = r.cards, duplicates = r.duplicates;
  if (md === 'add') {
    const have = new Set(m.vor.cards.map(c => `${c.word.toLowerCase()}|${c.meaning.toLowerCase()}`));
    const fresh = r.cards.filter(c => !have.has(`${c.word.toLowerCase()}|${c.meaning.toLowerCase()}`));
    duplicates += r.cards.length - fresh.length;
    if (fresh.length === 0) return { error: 'ეს სიტყვები უკვე არის' };
    if (m.vor.cards.length + fresh.length > 2600) return { error: 'ძალიან ბევრი სიტყვაა' };
    cards = [...m.vor.cards, ...fresh];
    m.vor.imported += fresh.length;
  } else m.vor.imported = cards.length;
  m.vor.cards = cards;
  m.vor.deck = shuffledDeck(cards.length); m.vor.deckPos = 0;
  return { match: m, added: r.cards.length - (duplicates - r.duplicates), duplicates };
}

/** Back to the built-in pack. */
export function resetVorWords(matchId: string, byUserId: string): AliasMatch | null {
  const m = vorHost(matchId, byUserId);
  if (!m || !m.vor || m.status !== 'waiting') return null;
  m.vor.cards = defaultVorCards(); m.vor.imported = 0; m.vor.deck = shuffledDeck(m.vor.cards.length); m.vor.deckPos = 0;
  return m;
}

/** The explainer settles the card in hand — guessed, partly, or skipped — and gets the next one. */
export function markVor(matchId: string, byUserId: string, mark: unknown): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m?.vor || m.status !== 'play' || !m.turn || m.turn.describerId !== byUserId || !m.vor.current) return null;
  if (mark !== 'ok' && mark !== 'half' && mark !== 'skip') return null;
  if (m.turn.endsAt <= Date.now()) return null;
  m.vor.round.push({ ...m.vor.current, status: mark });
  m.turn.log.push({ word: m.vor.current.word, got: mark !== 'skip' });
  if (mark === 'ok') m.turn.correct++; else if (mark === 'skip') m.turn.skipped++;
  m.vor.current = drawVor(m.vor);
  m.currentWord = m.vor.current.word;
  return m;
}

/** What a settled word is worth, and a whole turn. */
export const vorPoints = (status: VorMark, skipPenalty: number): number => status === 'ok' ? 1 : status === 'half' ? 0.5 : -skipPenalty;
export const vorDelta = (cards: { status: VorMark }[], skipPenalty: number): number => cards.reduce((n, c) => n + vorPoints(c.status, skipPenalty), 0);
const NEXT_MARK: Record<VorMark, VorMark> = { ok: 'half', half: 'skip', skip: 'ok' };

/** The host changes one word of the review with a tap: ✓ → ½ → ✗ → ✓. */
export function flipVorCard(matchId: string, byUserId: string, index: unknown): AliasMatch | null {
  const m = vorHost(matchId, byUserId);
  const rv = m?.vor?.review;
  const i = Number(index);
  if (!m || !rv || m.status !== 'play' || !Number.isInteger(i) || i < 0 || i >= rv.cards.length) return null;
  const c = rv.cards[i]!;
  c.status = NEXT_MARK[c.status];
  return m;
}

/**
 * The host confirms the turn: its points are added, and either the next team plays or — a team having reached
 * the target at the end of a full round, so both sides have had the same number of turns — the game is over.
 * A host who has dropped out of the room cannot hold the table: a player may confirm for him.
 */
export function confirmVorReview(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  const v = m?.vor, rv = v?.review;
  if (!m || !v || !rv || m.status !== 'play') return null;
  const host = m.players.find(p => p.userId === m.hostId);
  const asHost = m.hostId === byUserId;
  if (!asHost && !(host && !host.connected && m.players.some(p => p.userId === byUserId && p.connected))) return null;
  m.scores[rv.team] = Math.max(0, m.scores[rv.team] + vorDelta(rv.cards, v.skipPenalty));
  v.review = null;
  m.describerIdx[rv.team]++;
  const reached = m.scores[0] >= m.settings.targetScore || m.scores[1] >= m.settings.targetScore;
  if (reached && rv.team === 1 && m.scores[0] !== m.scores[1]) {
    m.winner = m.scores[0] > m.scores[1] ? 0 : 1;
    m.status = 'finished';
    return m;
  }
  m.activeTeam = rv.team === 0 ? 1 : 0;
  m.round++;
  return m;
}

export function startMatch(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'waiting') return null;
  if (m.players.filter(p => p.team === 0).length < 1 || m.players.filter(p => p.team === 1).length < 1) return null;
  if (m.players.length < 2) return null;
  m.status = 'play';
  m.scores = [0, 0];
  m.round = 1;
  m.activeTeam = 0;
  m.describerIdx = [0, 0];
  m.turn = null;
  m.currentWord = null;
  m.winner = null;
  resetVorRound(m);
  return m;
}

/** The next describer of the active team starts their timed turn. */
export function startTurn(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.turn || m.vor?.review) return null;
  const team = m.activeTeam;
  const teamPlayers = m.players.filter(p => p.team === team && p.connected);
  if (teamPlayers.length === 0) return null;
  const describer = teamPlayers[m.describerIdx[team] % teamPlayers.length]!;
  // Only the designated describer may start.
  if (describer.userId !== byUserId) return null;
  m.turn = { team, describerId: describer.userId, endsAt: Date.now() + m.settings.roundSeconds * 1000, correct: 0, skipped: 0, log: [], cardNo: 1, cardAt: Date.now(), forbidden: 0, lastForbidden: null };
  if (m.vor) { m.vor.round = []; m.vor.current = drawVor(m.vor); m.currentWord = m.vor.current.word; }
  else m.currentWord = drawWord(m);
  return m;
}

/** The next word of the running turn. */
function nextCard(m: AliasMatch): void {
  m.currentWord = drawWord(m);
  m.turn!.cardNo++; m.turn!.cardAt = Date.now();
}

/**
 * Describer marks the current word. got=true → +1, got=false → skip (the table's penalty, min 0).
 * `cardNo` is the card the describer was looking at: if the other team has just had it replaced,
 * the tap must not settle a word nobody has read.
 */
export function markWord(matchId: string, byUserId: string, got: boolean, cardNo?: unknown): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.vor || m.status !== 'play' || !m.turn || m.turn.describerId !== byUserId) return null;
  if (m.turn.endsAt <= Date.now()) return null;
  if (cardNo !== undefined && cardNo !== m.turn.cardNo) return null;
  const word = m.currentWord ?? '';
  m.turn.log.push({ word, got });
  if (got) { m.turn.correct++; m.scores[m.turn.team]++; }
  else { m.turn.skipped++; m.scores[m.turn.team] = Math.max(0, m.scores[m.turn.team] - m.settings.skipPenalty); }
  if (m.scores[m.turn.team] >= m.settings.targetScore) {
    m.winner = m.turn.team;
    m.status = 'finished';
    m.currentWord = null;
    return m;
  }
  nextCard(m);
  return m;
}

export type ForbiddenError = 'no' | 'stale' | 'soon' | 'cap';

/**
 * „აკრძალული!“ — a player of the other team says the describer used the word's root: the describing
 * team loses a point and the card is replaced. Everyone is told who called it. Kept hard to abuse:
 * opponents only, once per card (`cardNo`), not in the first moments of a card, and only
 * FORBIDDEN_PER_TURN times a turn.
 */
export function callForbidden(matchId: string, byUserId: string, cardNo: unknown, now: number = Date.now()): AliasMatch | ForbiddenError {
  const m = matches.get(matchId);
  if (!m || m.vor || !m.settings.forbidden || m.status !== 'play' || !m.turn || m.turn.endsAt <= now) return 'no';
  const by = m.players.find(p => p.userId === byUserId);
  if (!by || !by.connected || by.team === m.turn.team) return 'no';
  if (cardNo !== m.turn.cardNo) return 'stale';
  if (m.turn.forbidden >= FORBIDDEN_PER_TURN) return 'cap';
  if (now - m.turn.cardAt < FORBIDDEN_GRACE_MS) return 'soon';
  const word = m.currentWord ?? '';
  m.turn.forbidden++;
  m.turn.lastForbidden = { n: m.turn.forbidden, byId: by.userId, byName: by.nickname, word };
  m.turn.log.push({ word, got: false, by: by.nickname });
  m.scores[m.turn.team] = Math.max(0, m.scores[m.turn.team] - 1);
  nextCard(m);
  return m;
}

/** Called by the turn timer when time is up. Advances to the other team. */
export function endTurn(matchId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || !m.turn) return null;
  if (m.vor) {
    // The clock is out: the turn is laid open for the host. The card still in hand was never settled and is not counted.
    m.vor.review = { team: m.turn.team, describerId: m.turn.describerId, cards: m.vor.round };
    m.vor.round = []; m.vor.current = null;
    m.turn = null; m.currentWord = null;
    return m;
  }
  m.describerIdx[m.turn.team]++;
  (m as any)._lastTurnLog = m.turn.log;
  m.turn = null;
  m.currentWord = null;
  m.activeTeam = m.activeTeam === 0 ? 1 : 0;
  m.round++;
  return m;
}

export function rematch(matchId: string, byUserId: string): AliasMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'finished' || m.hostId !== byUserId) return null;
  m.status = 'waiting';
  m.players = m.players.filter(p => p.connected);
  if (m.players.length === 0) { matches.delete(matchId); return null; }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = m.players[0]!.userId;
  seatWaiting(m, m.maxPlayers, w => ({ userId: w.userId, socketId: w.socketId, nickname: w.nickname, seat: m.players.length, connected: true, team: (m.players.filter(p => p.team === 0).length <= m.players.filter(p => p.team === 1).length ? 0 : 1) as 0 | 1, ...person(w) }));
  m.players.forEach((p, i) => { p.seat = i; });
  // The deck is not reshuffled: this table has already seen everything behind deckPos, and a rematch
  // that dealt those words again would be a game played from memory.
  m.scores = [0, 0];
  m.describerIdx = [0, 0]; m.activeTeam = 0; m.turn = null; m.currentWord = null; m.winner = null; m.dissolved = false; m.round = 0;
  (m as any)._lastTurnLog = null;
  resetVorRound(m);
  return m;
}

export function getSafeState(m: AliasMatch, viewerUserId: string): AliasPublicState {
  const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
  const amDescriber = !!(m.turn && m.turn.describerId === viewerUserId);
  const describerName = m.turn ? (m.players.find(p => p.userId === m.turn!.describerId)?.nickname ?? '?') : '';
  let nextDescriberId: string | null = null;
  if (m.status === 'play' && !m.turn && !m.vor?.review) {
    const tp = m.players.filter(p => p.team === m.activeTeam && p.connected);
    if (tp.length) nextDescriberId = tp[m.describerIdx[m.activeTeam] % tp.length]!.userId;
  }
  const t = m.turn;
  // The other team reads the card only so as to call „აკრძალული!“ on it.
  const rival = !!(t && viewer && viewer.team !== t.team && !m.vor && m.settings.forbidden && m.status === 'play');
  const v = m.vor;
  const vorView: AliasPublicState['vor'] = v ? {
    teamNames: v.teamNames, skipPenalty: v.skipPenalty, packSize: v.cards.length, imported: v.imported,
    // The word is for the whole table; the meaning is for the explainer's own socket and for no one else.
    word: m.turn ? v.current?.word ?? null : null,
    meaning: amDescriber ? v.current?.meaning ?? null : null,
    progress: { ok: v.round.filter(c => c.status === 'ok').length, half: v.round.filter(c => c.status === 'half').length, skip: v.round.filter(c => c.status === 'skip').length },
    review: v.review ? { team: v.review.team, describerId: v.review.describerId, describerName: m.players.find(p => p.userId === v.review!.describerId)?.nickname ?? '?', cards: v.review.cards.map(c => ({ ...c })), delta: vorDelta(v.review.cards, v.skipPenalty) } : null,
  } : null;
  return {
    id: m.id, code: m.code, pack: m.pack, vor: vorView, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
    players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, seat: p.seat, connected: p.connected, team: p.team, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame })),
    // The owner who watches in stealth is not listed, nor counted anywhere (lib/stealth.ts) — they still get this state.
    spectators: visibleWatchers(m.spectators.filter(sp => sp.connected)).map(sp => ({ userId: sp.userId, nickname: sp.nickname, avatar: sp.avatar, avatarUrl: sp.avatarUrl, frame: sp.frame })),
    settings: m.settings, scores: m.scores, activeTeam: m.activeTeam,
    deckInfo: v ? { size: v.cards.length, matched: v.cards.length } : (() => { const p = aliasPool(m.settings); return { size: p.words.length, matched: p.matched }; })(),
    turn: t ? {
      team: t.team, describerId: t.describerId, describerName, endsAt: t.endsAt, correct: t.correct, skipped: t.skipped,
      cardNo: t.cardNo, forbidden: t.forbidden, forbiddenLeft: Math.max(0, FORBIDDEN_PER_TURN - t.forbidden), lastForbidden: t.lastForbidden,
    } : null,
    rivalWord: rival ? m.currentWord : null,
    nextDescriberId,
    lastTurnLog: (m as any)._lastTurnLog ?? null,
    myWord: amDescriber ? m.currentWord : null,
    amDescriber,
    myTeam: viewer?.team ?? null,
    amSpectator: !viewer && isSpectator(m, viewerUserId),
    amWaiting: !viewer && isSpectator(m, viewerUserId) && !!(m as { waiting?: Set<string> }).waiting?.has(viewerUserId),
    seatsFree: m.status === 'finished' || m.dissolved ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'waiting'),
    canModerate: viewerUserId === m.hostId || !!(viewer?.staff || m.spectators.find(sp => sp.userId === viewerUserId)?.staff),
    winner: m.winner,
    dissolved: m.dissolved,
    myUserId: viewerUserId,
    round: m.round,
  };
}

/** The voice room of a match is named after it — the client and the token route both rely on this. */
export const aliasVoiceRoom = (matchId: string): string => `alias_${matchId}`;

/**
 * Who may be HEARD in a match's voice room.
 *
 * Only the players. A spectator listens, and so does anyone else who turns up in the room — a
 * stranger who knows the match id gets a token like anybody, but not a microphone. Returns null for
 * a room that is not an Alias one, so the token route can leave every other game alone.
 *
 * This is decided here, from who is actually at the table, and not from anything the asker says —
 * the token route takes the identity from the query string, so a spectator's own phone cannot be
 * what keeps them quiet.
 */
export function aliasVoiceRights(room: string, identity: string): { canPublish: boolean } | null {
  const prefix = aliasVoiceRoom('');
  if (!room.startsWith(prefix)) return null;
  const m = matches.get(room.slice(prefix.length));
  return { canPublish: !!m && m.players.some(p => p.userId === identity) };
}

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void {
  const m = matches.get(id);
  if (!m) return;
  matches.delete(id);
  for (const p of [...m.players, ...m.spectators]) if (playerMatch.get(p.userId) === id) playerMatch.delete(p.userId);
}
