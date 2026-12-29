/**
 * მაფიის აუქციონი — the rooms, the auction and the results.
 *
 * The rules are in aucCore.ts; the list (names and strengths) is in aucStats.ts, and is handed to a room when it starts.
 * This file is the table: who is in it, what phase it is in, and the clock that moves it on.
 *
 * Two to twelve people sit, and every one of them is a captain. No computer players. The lots are players from the
 * owner's list; nobody sees a strength, nor a team's sum — only who came first, second and so on. Watchers see the same
 * and cannot bid.
 */

import { randomBytes } from 'crypto';
import {
  type AuctionState, type PoolEntry, type TeamResult, type AucSettings, ENGINE, DEFAULT_SETTINGS, TIMINGS, STEAL_FEE,
  newAuction, openNextLot, placeBid, pass as passLot, closeLot, handOutUnsold, canBid, canStillBid, maxBid, minBidOf,
  openPlaces, everyonePassed, teamResults, beatenBy, clampStrength, cleanSettings, lotCount, mysteryCount, veto as vetoLot,
  steal as stealLot, canSteal, stealCost, settingsLabel, maxBidFor, partnerOf, canAlly, formAlly, canGift, gift as giftLot, extendLot,
  GIFT_FEE, TIMEOUT_MS, tallyVotes,
} from './aucCore.js';
import type { MatchRecord, MarketStat } from './aucStats.js';
import {
  type Who, type Seat, type Table, person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost,
  nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS,
} from './tableKit.js';
import { addBotSeat, removeBotSeat, peopleIn, botDue, isTableBot } from './tableBots.js';
import { botBid, botVote } from './aucBot.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';

export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };

export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 2;
export const INTRO_MS = 5_000;
/** The pause after a lot is sold (or set aside), so that everybody sees who got it. */
export const SOLD_GAP_MS = 2_200;
export const HANDOUT_MS = 3_000;
/** The drum roll before the places. */
export const REVEAL_MS = 4_000;
/** 🗳 How long the players have to vote, and for the run-off between teams that tied. */
export const VOTE_MS = 45_000;
export const RUNOFF_MS = 20_000;
export const IDLE_CLOSE_MS = 60_000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '👏', '😱', '💰', '👑', '🤯', '🤝'] as const;
export const EMOTE_GAP_MS = 1200;
/** 🥔 The extra lot of the "hot potato" twist: its name is plain, its strength is a secret. */
export const POTATO_NAME = '🥔 ცხელი კარტოფილი';
/** 🤝 How long the other captain has to answer an offer of an alliance. */
export const ALLY_OFFER_MS = 10_000;
/** 💬 What may be said, how often, and how many are kept. */
export const SAY_MAX = 90;
export const SAY_GAP_MS = 2500;

export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'reveal' | 'vote' | 'results';

export interface AucPlayer extends Seat { left: boolean }

/** Something that happened that everybody should see at once (a theft, a veto). */
export interface AucNews { id: number; kind: 'steal' | 'veto' | 'gift' | 'timeout' | 'ally' | 'allyno'; by: string; victim?: string; lot: string; cost?: number }

export interface AucMatch extends Table<AucPlayer> {
  id: string;
  code: string;
  status: AucStatus;
  hostId: string;
  maxPlayers: number;
  /** The host's choices, made in the lobby. */
  settings: AucSettings;
  /** The lots that come up as closed boxes (their names shown once bought). */
  mystery: Set<string>;
  /** Fate's twist at the end: a lot's strength changed by one, up or down. */
  fate: Record<string, number>;
  news: AucNews | null;
  /** 📊 What each player of the match has gone for before (by name), and what this match has sold. */
  market: Map<string, MarketStat>;
  sales: Array<{ name: string; price: number }>;
  /** Everybody who sat when it started, in seat order. */
  captains: string[];
  /** The lots of this match, by id: a name and its strength. The strength never leaves this file but for the sum. */
  lots: Map<string, PoolEntry>;
  auction: AuctionState | null;
  phase: AucPhase;
  /** When the phase (or the pause between lots) ends (ms). */
  deadline: number;
  /** The last lot to go, for the moment between lots. */
  lastSale: { lot: string; captain: string | null; price: number; bids?: Array<{ captain: string; amount: number }>; vetoedBy?: string; record?: boolean; ally?: string; giftBy?: string } | null;
  /** When the next lot comes up (between lots), or 0. */
  nextLotAt: number;
  handedOut: Array<{ lot: string; captain: string }>;
  final: { teams: TeamResult[]; winners: string[] } | null;
  /** 🗳 The vote going on (round 1, or the run-off between the tied teams); the ballots are secret until it closes. */
  vote: { round: 1 | 2; candidates: string[]; ballots: Record<string, string> } | null;
  /** 🗳 After the end: each round's count, and whether the winners are a draw. */
  voteResult: { rounds: Array<{ candidates: string[]; counts: Record<string, number> }>; draw: boolean } | null;
  createdAt: number;
  emoteAt: Map<string, number>;
  idleSince: number | null;
  /** 🥔 The id of the potato lot, if the twist is on. */
  potato: string | null;
  /** 🤝 An offer of an alliance waiting for an answer. */
  allyOffer: { from: string; to: string; lot: string; until: number } | null;
  /** 💬 People the host has silenced, when each last spoke, and the number of the last line. */
  muted: Set<string>;
  sayAt: Map<string, number>;
  saySeq: number;
  /** When each bot captain will act next, and what it was looking at when it set that. */
  botAt: Map<string, number>;
  botSig: Map<string, string>;
}

let recorder: ((r: MatchRecord) => void) | null = null;
export function setMatchRecorder(fn: ((r: MatchRecord) => void) | null): void { recorder = fn; }

let rng: () => number = Math.random;
/** What a new room's settings start from (tests start from the plain rules). */
let startSettings: AucSettings = DEFAULT_SETTINGS;
export function _setStartSettings(s: AucSettings): void { startSettings = s; }
/** For tests: the room's dice. */
export function _setRng(fn: () => number): void { rng = fn; }
const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

const matches = new Map<string, AucMatch>();
const playerMatch = new Map<string, string>();

const code6 = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (![...matches.values()].some(m => m.code === c)) return c;
  }
};
const humans = (m: Pick<AucMatch, 'players'>): AucPlayer[] => m.players.filter(p => !p.left);
/** The people (a table with none is over, whatever bots are in it). */
const real = (m: Pick<AucMatch, 'players'>): AucPlayer[] => peopleIn(m);
const nameOf = (m: AucMatch, id: string): string => m.players.find(p => p.userId === id)?.nickname ?? '?';
const lotName = (m: AucMatch, id: string): string => m.lots.get(id)?.name ?? '?';

function seatOf(userId: string, socketId: string, nickname: string, who: Who | undefined): AucPlayer {
  return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export const getMatch = (id: string): AucMatch | null => matches.get(id) ?? null;
export function getMatchByCode(code: string): AucMatch | null {
  const c = code.trim().toUpperCase();
  for (const m of matches.values()) if (m.code === c) return m;
  return null;
}
export const isSpectator = (m: AucMatch, userId: string): boolean => isWatcher(m, userId);
export function tableOf(userId: string): AucMatch | null { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }

export function createMatch(hostId: string, socketId: string, nickname: string, who?: Who, now: number = Date.now()): AucMatch {
  const id = randomBytes(8).toString('hex');
  const m: AucMatch = {
    id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...startSettings }, mystery: new Set(), fate: {}, news: null, market: new Map(), sales: [],
    captains: [], lots: new Map(), auction: null,
    phase: 'intro', deadline: 0, lastSale: null, nextLotAt: 0, handedOut: [], final: null, vote: null, voteResult: null,
    createdAt: now, emoteAt: new Map(), idleSince: null, potato: null, allyOffer: null, muted: new Set(), sayAt: new Map(), saySeq: 0, botAt: new Map(), botSig: new Map(),
    players: [], spectators: [], ...bornPrivate('auc', hostId), nudgedAt: new Map(),
  };
  m.players.push(seatOf(hostId, socketId, nickname, who));
  matches.set(id, m);
  playerMatch.set(hostId, id);
  setTimeout(() => closeMatch(m), GC_MS).unref();
  return m;
}

function closeMatch(m: AucMatch): void {
  matches.delete(m.id);
  for (const p of m.players) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  for (const w of m.spectators) if (playerMatch.get(w.userId) === m.id) playerMatch.delete(w.userId);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: AucMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m) return null;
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

export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: AucMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || !hasSomeoneIn(real(m))) return null;
  const r = addWatcher(m, userId, socketId, nickname, who);
  if (!r) return null;
  playerMatch.set(userId, matchId);
  return { match: m, isNew: r.isNew };
}

export function leaveSpectator(matchId: string, userId: string): AucMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  dropWatcher(m, userId);
  if (playerMatch.get(userId) === matchId) playerMatch.delete(userId);
  if (real(m).length === 0 && m.spectators.length === 0) { closeMatch(m); return null; }
  return m;
}

/**
 * A player walks out, or is taken out. In the lobby the seat goes. In a match their team stays as it is (no more bids;
 * what is short is handed out at the end), and it is still placed.
 */
function removePlayer(m: AucMatch, userId: string): AucMatch | null {
  if (playerMatch.get(userId) === m.id) playerMatch.delete(userId);
  const p = m.players.find(x => x.userId === userId);
  if (!p) return m;
  if (m.status === 'play') p.left = true;
  else m.players = m.players.filter(x => x.userId !== userId);
  if (real(m).length === 0) { closeMatch(m); return null; }
  if (m.hostId === userId) m.hostId = nextHost(real(m)) ?? m.hostId;
  return m;
}

export function leaveMatch(matchId: string, userId: string): AucMatch | null { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }

export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: AucMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = kickTarget(m, byUserId, targetUserId);
  if (!target) return null;
  const wasPlayer = m.players.some(p => p.userId === targetUserId);
  return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}

export function transferHost(matchId: string, byUserId: string, targetUserId: string): AucMatch | null {
  const m = matches.get(matchId);
  return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: AucPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}

export function resumeForUser(userId: string, socketId: string): AucMatch | null {
  const id = playerMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m) { if (id) playerMatch.delete(userId); return null; }
  const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
  if (!p || (p as AucPlayer).left) { playerMatch.delete(userId); return null; }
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

export interface AucListItem { id: string; code: string; hostName: string; playerCount: number; bots: number; maxPlayers: number; status: AucStatus }
export interface AucWatchItem extends AucListItem { spectatorCount: number }
const listItem = (m: AucMatch): AucListItem => ({
  id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
  playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = (): AucListItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = (): AucWatchItem[] => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));

// ── The lobby and the start ─────────────────────────────────────────────────────

export type Refusal = { ok: false; error: string };
export type Done<T = AucMatch> = { ok: true; match: T } | Refusal;
const no = (error: string): Refusal => ({ ok: false, error });

export function startBlock(m: AucMatch): string | null {
  if (humans(m).length < MIN_PLAYERS) return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს — მოიწვიე მეგობარი.`;
  if (humans(m).filter(p => p.connected).length < MIN_PLAYERS) return 'ყველა მოთამაშე ხაზზე არ არის.';
  return null;
}

/** The host's choices, in the lobby only. */
export function addBot(matchId: string, byUserId: string, rnd: () => number = rng): Done {
  const m = matches.get(matchId);
  if (!m) return no('ოთახი ვერ ვიპოვე.');
  const r = addBotSeat<AucPlayer>(m, 'lobby', 'auc', byUserId, b => ({ ...b, left: false }), rnd);
  return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId: string, byUserId: string, botId: string): Done {
  const m = matches.get(matchId);
  return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no('ბოტი ვერ ვიპოვე.');
}

export function setSettings(matchId: string, byUserId: string, input: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  m.settings = cleanSettings(input, m.settings);
  return { ok: true, match: m };
}

/**
 * The host starts. `pool` is the owner's list: the lots of the match come from it — all of them, or (scarce) only as
 * many as the teams need and a few more, drawn at random. Everybody sitting is a captain.
 */
export function startMatch(matchId: string, byUserId: string, pool: PoolEntry[], now: number = Date.now(), market: Map<string, MarketStat> = new Map()): Done {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId) return no('ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.');
  if (m.status !== 'lobby') return no('თამაში უკვე დაიწყო.');
  const why = startBlock(m);
  if (why) return no(why);
  gameStarts(m);
  const hs = humans(m);
  const s = m.settings;
  const need = hs.length * s.teamSize;
  if (pool.length < need) return no(pool.length === 0 ? 'მოთამაშეების სია ცარიელია — ოუნერმა უნდა ატვირთოს.' : `სიაში მინიმუმ ${need} მოთამაშე უნდა იყოს (ახლა ${pool.length}).`);
  for (const p of m.players) p.left = false;
  m.captains = hs.map(p => p.userId);
  const drawn = shuffle([...pool]).slice(0, lotCount(s, hs.length, pool.length));
  m.lots = new Map(drawn.map((e, i) => [`l${i + 1}`, { name: e.name, strength: clampStrength(e.strength) }]));
  m.mystery = new Set(shuffle([...m.lots.keys()]).slice(0, mysteryCount(s, m.lots.size)));
  m.fate = {}; m.news = null; m.sales = []; m.allyOffer = null; m.potato = null;
  m.market = new Map([...m.lots.values()].filter(e => market.has(e.name)).map(e => [e.name, { ...market.get(e.name)! }]));
  const ids = [...m.lots.keys()];
  // 🥔 one extra lot that is not on the list: very strong or very weak, and nobody knows which
  if (s.potato) { m.potato = 'potato'; m.lots.set('potato', { name: POTATO_NAME, strength: rng() < 0.5 ? 10 : 1 }); }
  // 🔥 some lots come up hot
  const hotShare = s.hot === 'some' ? 0.2 : s.hot === 'many' ? 0.4 : 0;
  const hot = hotShare ? [...m.lots.keys()].filter(() => rng() < hotShare) : [];
  m.auction = newAuction(m.captains, ids, shuffle, { coins: s.coins, size: s.teamSize, mode: s.mode, timing: TIMINGS[s.speed], hot });
  // the potato comes up late: a little past the middle of what is left, so it is still there when teams start to fill
  if (m.potato) { const q = m.auction.queue; q.splice(Math.min(q.length, Math.floor(q.length * 0.6)), 0, m.potato); }
  m.final = null; m.vote = null; m.voteResult = null; m.lastSale = null; m.nextLotAt = 0; m.handedOut = []; m.botAt = new Map(); m.botSig = new Map();
  m.status = 'play';
  m.phase = 'intro'; m.deadline = now + INTRO_MS;
  return { ok: true, match: m };
}

// ── The clock ───────────────────────────────────────────────────────────────────

export interface TickOut { changed: boolean }

/** Captains still in the room (gone ones are not waited for; offline ones are, until the lot's time is up). */
const present = (m: AucMatch): string[] => m.captains.filter(c => m.players.some(p => p.userId === c && !p.left));

/** Moves the room on by the clock. Null when nothing happened. */
export function advance(m: AucMatch, now: number = Date.now()): TickOut | null {
  let cleared = false;
  if (m.allyOffer && (now > m.allyOffer.until || m.auction?.lot?.id !== m.allyOffer.lot)) { m.allyOffer = null; cleared = true; }
  const r = advanceRoom(m, now);
  return r ?? (cleared ? { changed: true } : null);
}

/** Bot captains bid, pass and vote after a human-like pause, from what their own screen shows. */
function botsAct(m: AucMatch, now: number): boolean {
  let did = false;
  for (const c of m.captains) {
    const seat = m.players.find(p => p.userId === c);
    if (!seat?.bot || seat.left) continue;
    if (m.phase === 'vote' && m.vote) {
      if (m.vote.ballots[c] !== undefined || !botDue(m.botAt, c, now, rng)) continue;
      castVote(m.id, c, botVote(m.vote.candidates, c, rng), now); did = true;
    } else if (m.phase === 'auction' && m.auction?.lot) {
      const lot = m.auction.lot, sig = `${lot.id}|${lot.price}|${lot.leader}`;
      if (m.botSig.get(c) !== sig) { m.botSig.set(c, sig); m.botAt.delete(c); }
      if (!botDue(m.botAt, c, now, rng)) continue;
      const v = stateFor(m, c, now), mv = botBid(v, c, rng);
      if (mv.act === 'bid') did = bid(m.id, c, mv.amount, now).ok || did;
      else if (mv.act === 'pass') did = passBid(m.id, c).ok || did;
    }
  }
  return did;
}

function advanceRoom(m: AucMatch, now: number): TickOut | null {
  if (m.status !== 'play' || !m.auction) return null;
  const st = m.auction;
  if (m.phase === 'vote' && botsAct(m, now)) return { changed: true };
  switch (m.phase) {
    case 'intro':
      if (now < m.deadline) return null;
      m.phase = 'auction';
      return nextLot(m, now);
    case 'auction': {
      if (st.lot) {
        const acted = botsAct(m, now) ? { changed: true } : null;
        if (now < st.lot.endsAt && !everyonePassed(st, present(m))) return acted;
        const r = closeLot(st)!;
        let record = false;
        if (r.sold && r.price > 0 && r.lot !== m.potato) {
          const name = lotName(m, r.lot);
          const before = m.market.get(name);
          record = countsForRewards(m) && !!before && before.count > 0 && r.price > before.max;
          m.sales.push({ name, price: r.price });
          const c = (before?.count ?? 0) + 1;
          m.market.set(name, { count: c, avg: Math.round((((before?.avg ?? 0) * (c - 1) + r.price) / c) * 10) / 10, max: Math.max(before?.max ?? 0, r.price) });
        }
        m.lastSale = { lot: r.lot, captain: r.leader, price: r.price, bids: r.bids, record, ...(r.ally ? { ally: r.ally } : {}) };
        m.allyOffer = null;
        m.nextLotAt = now + SOLD_GAP_MS; m.deadline = m.nextLotAt;
        return { changed: true };
      }
      if (now < m.nextLotAt) return null;
      return nextLot(m, now);
    }
    case 'handout':
      if (now < m.deadline) return null;
      return toEnd(m, now);
    case 'reveal':
      if (now < m.deadline) return null;
      return finish(m, now);
    case 'vote':
      if (now < m.deadline && !allVoted(m)) return null;
      return closeVote(m, now);
    default:
      return null;
  }
}

/** The next lot — or, when every team is full or there is nobody left to buy, the end of the auction. */
function nextLot(m: AucMatch, now: number): TickOut {
  const st = m.auction!;
  m.lastSale = null; m.nextLotAt = 0;
  // nobody still here has a place to fill: whatever is short (a team whose captain has gone) is handed out
  if (!present(m).some(c => openPlaces(st.teams[c]!) > 0)) st.done = true;
  openNextLot(st, now);
  if (st.lot) { m.deadline = st.lot.endsAt; return { changed: true }; }
  if (m.captains.some(c => openPlaces(st.teams[c]!) > 0)) {
    m.handedOut = handOutUnsold(st, shuffle);
    m.phase = 'handout'; m.deadline = now + HANDOUT_MS;
    return { changed: true };
  }
  return toEnd(m, now);
}

/** The teams are made: the drum roll before the sums — or, when the people decide, straight to the vote. */
function toEnd(m: AucMatch, now: number): TickOut {
  if (m.settings.people) return startVote(m, [...m.captains], 1, now);
  rollFate(m);
  m.phase = 'reveal'; m.deadline = now + REVEAL_MS;
  return { changed: true };
}

// ── 🗳 The vote ─────────────────────────────────────────────────────────────────

function startVote(m: AucMatch, candidates: string[], round: 1 | 2, now: number): TickOut {
  m.fate = {};
  m.vote = { round, candidates, ballots: {} };
  m.phase = 'vote'; m.deadline = now + (round === 1 ? VOTE_MS : RUNOFF_MS);
  return { changed: true };
}
/** Everybody who sits at the table (spectators never) has put in a ballot. */
const allVoted = (m: AucMatch): boolean => !!m.vote && present(m).every(c => m.vote!.ballots[c] !== undefined);

/** Counts the round: the most votes wins; a tie goes to one run-off between the tied teams, and a second tie is a draw. No votes at all is a draw. */
function closeVote(m: AucMatch, now: number): TickOut {
  const v = m.vote!;
  const t = tallyVotes(v.candidates, v.ballots);
  const rounds = [...(m.voteResult?.rounds ?? []), { candidates: [...v.candidates], counts: t.counts }];
  if (t.leaders.length > 1 && t.total > 0 && v.round === 1) {
    m.voteResult = { rounds, draw: false };
    return startVote(m, t.leaders, 2, now);
  }
  m.voteResult = { rounds, draw: t.leaders.length > 1 };
  m.vote = null;
  return finish(m, now, t.leaders);
}

/** 🗳 A player's vote for a team (a captain's id); it can be changed until the vote closes. Spectators cannot vote. */
export function castVote(matchId: string, userId: string, team: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.vote) return no('ახლა კენჭისყრა არ მიდის.');
  if (!presentCaptain(m, userId)) return no('ხმას მხოლოდ მოთამაშეები აძლევენ.');
  const t = String(team ?? '');
  if (!m.vote.candidates.includes(t)) return no('ასეთი გუნდი არ არის.');
  m.vote.ballots[userId] = t;
  if (allVoted(m)) closeVote(m, now);
  return { ok: true, match: m };
}

/** 🗳 The host closes the round now. */
export function endVote(matchId: string, byUserId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.vote) return no('ახლა კენჭისყრა არ მიდის.');
  if (m.hostId !== byUserId) return no('კენჭისყრას მხოლოდ ჰოსტი ასრულებს.');
  closeVote(m, now);
  return { ok: true, match: m };
}

/** 🎰 Fate, before the drum roll: in each team, one player at random a point stronger or weaker. */
function rollFate(m: AucMatch): void {
  m.fate = {};
  if (!m.settings.fate || !m.auction) return;
  for (const c of m.captains) {
    const mem: string[] = m.auction.teams[c]!.members;
    if (mem.length === 0) continue;
    const id = mem[Math.floor(rng() * mem.length)]!;
    m.fate[id] = rng() < 0.5 ? -1 : 1;
  }
}

function finish(m: AucMatch, now: number, byVote?: string[]): TickOut {
  m.status = 'results';
  m.phase = 'results';
  m.final = byVote ? teamsByVote(m, byVote) : teamResults(m.auction!, id => m.lots.get(id)?.strength ?? 5, { leftover: m.settings.leftover, fate: m.fate });
  if (recorder && countsForRewards(m)) {
    try { recorder(recordOf(m, now)); } catch { /* the board is not worth a match */ }
  }
  return { changed: true };
}

/** 🗳 No sums: the winners are the leaders of the vote (more than one is a draw); the others place by their votes, the last round counting first. */
function teamsByVote(m: AucMatch, winners: string[]): { teams: TeamResult[]; winners: string[] } {
  const rounds = m.voteResult!.rounds;
  const score = (c: string) => [...rounds].reverse().map(r => r.counts[c] ?? -1);
  const teams: TeamResult[] = m.captains.map(c => {
    const t = m.auction!.teams[c]!;
    return { captain: c, members: [...t.members], power: 0, bonus: 0, spent: t.buys.reduce((s, b) => s + b.price, 0), left: t.coinsLeft, place: 0 };
  });
  const win = (c: string) => (winners.includes(c) ? 1 : 0);
  const sorted = teams.sort((a, b) => win(b.captain) - win(a.captain) || score(b.captain).reduce((d, x, i) => d || x - score(a.captain)[i]!, 0));
  sorted.forEach((t, i) => { const p = sorted[i - 1]; t.place = win(t.captain) ? 1 : p && !win(p.captain) && score(p.captain).join() === score(t.captain).join() ? p.place : i + 1; });
  return { teams: sorted, winners: [...winners] };
}

function recordOf(m: AucMatch, now: number): MatchRecord {
  const st = m.auction!;
  const fin = m.final!;
  let dearest: MatchRecord['dearest'] = null;
  for (const c of m.captains) for (const b of st.teams[c]!.buys) {
    if (b.price > 0 && b.lot !== m.potato && (!dearest || b.price > dearest.price)) dearest = { name: lotName(m, b.lot), price: b.price, captain: nameOf(m, c) };
  }
  return {
    at: now,
    bots: m.players.some(p => p.bot),
    players: m.captains.filter(c => !isTableBot(c)).map(c => {
      const t = fin.teams.find(x => x.captain === c)!;
      return { userId: c, nickname: nameOf(m, c), won: fin.winners.includes(c), beaten: beatenBy(fin.teams, c), spent: t.spent, place: t.place };
    }),
    winners: fin.winners.map(c => nameOf(m, c)),
    mode: settingsLabel(m.settings),
    sales: [...m.sales],
    teams: fin.teams.map(t => ({
      captain: nameOf(m, t.captain), place: t.place, spent: t.spent,
      members: st.teams[t.captain]!.buys.map(b => ({ name: lotName(m, b.lot), price: b.price })),
    })),
    dearest,
  };
}

// ── The bids ────────────────────────────────────────────────────────────────────

function liveCaptain(m: AucMatch | undefined, userId: string): m is AucMatch {
  return !!m && m.status === 'play' && m.phase === 'auction' && !!m.auction?.lot && m.captains.includes(userId) && m.players.some(p => p.userId === userId && !p.left);
}

/** A captain's bid on the lot in front. */
export function bid(matchId: string, userId: string, amount: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ვერ ბიდავ.');
  const r = placeBid(m.auction!, userId, Number(amount), now);
  if (!r.ok) return no(r.error);
  m.deadline = m.auction!.lot?.endsAt ?? m.deadline;
  return { ok: true, match: m };
}

/** 🚫 A captain's veto (once a match, if the host turned it on): the lot in front is taken off the table. */
export function vetoBid(matchId: string, userId: string, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ვეტოს ვერ დადებ.');
  if (!m.settings.veto) return no('ვეტო ამ თამაშში გამორთულია.');
  const r = vetoLot(m.auction!, userId);
  if (!r.ok) return no(r.error);
  m.news = { id: (m.news?.id ?? 0) + 1, kind: 'veto', by: userId, lot: r.lot };
  m.lastSale = { lot: r.lot, captain: null, price: 0, vetoedBy: userId };
  m.nextLotAt = now + SOLD_GAP_MS; m.deadline = m.nextLotAt;
  return { ok: true, match: m };
}

/** 🦹 A captain's theft (once a match, if the host turned it on): a bought player from another team. */
export function stealPlayer(matchId: string, userId: string, victim: unknown, lot: unknown): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play' || m.phase !== 'auction' || !m.auction || !m.captains.includes(userId) || !m.players.some(p => p.userId === userId && !p.left)) return no('ახლა ვერ მოიპარავ.');
  if (!m.settings.steal) return no('ქურდობა ამ თამაშში გამორთულია.');
  const r = stealLot(m.auction, userId, String(victim ?? ''), String(lot ?? ''));
  if (!r.ok) return no(r.error);
  m.news = { id: (m.news?.id ?? 0) + 1, kind: 'steal', by: userId, victim: String(victim), lot: String(lot), cost: r.cost };
  return { ok: true, match: m };
}

/** A captain will not bid on the lot in front. When everybody who could has passed, it ends at once. */
export function passBid(matchId: string, userId: string): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ვერ იპასებ.');
  const r = passLot(m.auction!, userId);
  if (!r.ok) return no(r.error);
  return { ok: true, match: m };
}

export function rematch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'results' || m.hostId !== byUserId) return no('ახალი მატჩი ვერ დაიწყება.');
  return backToLobby(m);
}

/** ⛔ The host ends a match that is going on: nothing is kept, and everybody is back in the lobby. */
export function abortMatch(matchId: string, byUserId: string): Done {
  const m = matches.get(matchId);
  if (!m || m.status !== 'play') return no('ახლა დასასრულებელი არაფერია.');
  if (m.hostId !== byUserId) return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
  return backToLobby(m);
}

function backToLobby(m: AucMatch): Done {
  for (const p of m.players.filter(x => !x.connected || x.left)) if (playerMatch.get(p.userId) === m.id) playerMatch.delete(p.userId);
  m.players = m.players.filter(p => p.bot || (p.connected && !p.left));
  if (real(m).length === 0) { closeMatch(m); return no('ოთახი დაიხურა.'); }
  if (!m.players.some(p => p.userId === m.hostId)) m.hostId = nextHost(real(m))!;
  seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
  m.status = 'lobby'; m.auction = null; m.captains = []; m.lots = new Map(); m.final = null; m.vote = null; m.voteResult = null; m.lastSale = null; m.nextLotAt = 0; m.handedOut = [];
  m.mystery = new Set(); m.fate = {}; m.news = null; m.sales = []; m.market = new Map();
  m.potato = null; m.allyOffer = null;
  m.phase = 'intro';
  return { ok: true, match: m };
}

// ── 🤝 🎁 ⏱ 💬 The newer twists ──────────────────────────────────────────────────

const presentCaptain = (m: AucMatch, id: string): boolean => m.captains.includes(id) && m.players.some(p => p.userId === id && !p.left);

/** 🤝 A captain offers another to buy the lot in front together. */
export function allyPropose(matchId: string, userId: string, to: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ვერ შესთავაზებ.');
  if (!m.settings.ally) return no('ალიანსი ამ თამაშში გამორთულია.');
  const target = String(to ?? '');
  if (!presentCaptain(m, target)) return no('ასეთი კაპიტანი არ არის.');
  const c = canAlly(m.auction!, userId, target);
  if (!c.ok) return no(c.error);
  if (m.allyOffer && now <= m.allyOffer.until && m.auction!.lot?.id === m.allyOffer.lot) return no('შეთავაზება უკვე გაგზავნილია — დაელოდე პასუხს.');
  m.allyOffer = { from: userId, to: target, lot: m.auction!.lot!.id, until: now + ALLY_OFFER_MS };
  return { ok: true, match: m };
}

/** 🤝 The other captain answers: yes — they bid as one on this lot; no — nothing changes. */
export function allyAnswer(matchId: string, userId: string, yes: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  const o = m?.allyOffer;
  if (!m || !o || o.to !== userId || now > o.until || m.auction?.lot?.id !== o.lot) return no('შეთავაზება აღარ მოქმედებს.');
  m.allyOffer = null;
  if (yes !== true) {
    m.news = { id: (m.news?.id ?? 0) + 1, kind: 'allyno', by: userId, victim: o.from, lot: o.lot };
    return { ok: true, match: m };
  }
  const r = formAlly(m.auction!, o.from, o.to);
  if (!r.ok) return no(r.error);
  m.news = { id: (m.news?.id ?? 0) + 1, kind: 'ally', by: o.from, victim: o.to, lot: o.lot };
  return { ok: true, match: m };
}

/** 🎁 A captain gives the fresh lot to another (the fee is theirs; it cannot be refused). */
export function giftTo(matchId: string, userId: string, to: unknown, now: number = Date.now()): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ვერ აჩუქებ.');
  if (!m.settings.gift) return no('საჩუქარი ამ თამაშში გამორთულია.');
  const target = String(to ?? '');
  if (!presentCaptain(m, target)) return no('ასეთი კაპიტანი არ არის.');
  const r = giftLot(m.auction!, userId, target);
  if (!r.ok) return no(r.error);
  m.news = { id: (m.news?.id ?? 0) + 1, kind: 'gift', by: userId, victim: target, lot: r.lot, cost: GIFT_FEE };
  m.lastSale = { lot: r.lot, captain: target, price: 0, giftBy: userId };
  m.allyOffer = null;
  m.nextLotAt = now + SOLD_GAP_MS; m.deadline = m.nextLotAt;
  return { ok: true, match: m };
}

/** ⏱ A captain adds ten seconds to the lot in front. */
export function takeTimeout(matchId: string, userId: string): Done {
  const m = matches.get(matchId);
  if (!liveCaptain(m, userId)) return no('ახლა ტაიმაუტი არ შეიძლება.');
  if (!m.settings.timeout) return no('ტაიმაუტი ამ თამაშში გამორთულია.');
  const r = extendLot(m.auction!, userId);
  if (!r.ok) return no(r.error);
  m.deadline = m.auction!.lot?.endsAt ?? m.deadline;
  m.news = { id: (m.news?.id ?? 0) + 1, kind: 'timeout', by: userId, lot: m.auction!.lot!.id };
  return { ok: true, match: m };
}

export interface SayLine { n: number; u: string; name: string; text: string; watcher: boolean }

/** 💬 A line from a player or a watcher: short, not too often, and not from somebody the host has silenced. */
export function say(matchId: string, userId: string, text: unknown, now: number = Date.now()): SayLine | 'slow' | 'muted' | null {
  const m = matches.get(matchId);
  if (!m || typeof text !== 'string') return null;
  const player = m.players.find(p => p.userId === userId && !p.left);
  const watcher = m.spectators.find(w => w.userId === userId);
  const who = player ?? watcher;
  if (!who) return null;
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
  if (!clean) return null;
  if (m.muted.has(userId)) return 'muted';
  if (now - (m.sayAt.get(userId) ?? 0) < SAY_GAP_MS) return 'slow';
  m.sayAt.set(userId, now);
  m.saySeq += 1;
  const line: SayLine = { n: m.saySeq, u: userId, name: who.nickname, text: clean, watcher: !player };
  const log = sayLogs.get(m) ?? [];
  log.push(line);
  if (log.length > 100) log.shift();
  sayLogs.set(m, log);
  return line;
}

const sayLogs = new WeakMap<object, SayLine[]>();
/** The room's talk so far, for somebody in the room; null for anybody else. */
export function sayHistory(matchId: string, userId: string): SayLine[] | null {
  const m = matches.get(matchId);
  if (!m || !(m.players.some(p => p.userId === userId && !p.left) || m.spectators.some(w => w.userId === userId))) return null;
  return sayLogs.get(m) ?? [];
}

/** 🔇 The host (or the staff) silences somebody at this table, or lets them speak again. The host cannot be silenced. */
export function muteUser(matchId: string, byUserId: string, target: unknown, on: unknown): Done {
  const m = matches.get(matchId);
  if (!m) return no('ოთახი ვერ ვიპოვე.');
  if (!viewerFlags(m, byUserId).canModerate) return no('ამას მხოლოდ ჰოსტი ან მოდერატორი შეძლებს.');
  const t = String(target ?? '');
  if (t === m.hostId || t === byUserId) return no('ამას ვერ გააჩუმებ.');
  if (on === false) m.muted.delete(t); else m.muted.add(t);
  return { ok: true, match: m };
}

export const activeMatches = (): AucMatch[] => [...matches.values()].filter(m => m.status === 'play');

// ── What is sent to the screens (never a strength; a sum only as far as the host allowed, and only at the end) ──

const MYSTERY_NAME = '🎁 საიდუმლო მოთამაშე';

export interface AucTeamView { captain: string; captainName: string; coins: number; places: number; size: number; left: boolean; stole: boolean; vetoed: boolean; allied: boolean; gifted: boolean; paused: boolean; members: Array<{ id: string; name: string; price: number; stolen?: boolean; shared?: boolean; gift?: boolean; potato?: boolean }> }

export interface AucState {
  id: string; code: string; status: AucStatus; hostId: string; maxPlayers: number;
  settings: AucSettings;
  phase: AucPhase;
  /** Milliseconds left in the phase (or the lot, or the pause), as of the moment this was made. */
  left: number;
  teams: AucTeamView[];
  lot: {
    id: string; name: string; mystery: boolean; price: number; leader: string | null; leaderName: string | null; number: number;
    fresh: boolean; passed: string[]; total: number;
    /** 📊 What this player has gone for before (never for a closed box). */
    market: MarketStat | null;
    /** Sealed: who has put an envelope in (never how much). */
    sealedBy: string[];
    /** 🔥 a hot lot; 🤝 two captains bidding as one. */
    hot: boolean;
    ally: { a: string; aName: string; b: string; bName: string } | null;
    potato: boolean;
  } | null;
  /** The lot that has just gone, between lots (sealed: every envelope, opened). */
  lastSale: { name: string; captain: string | null; captainName: string | null; price: number; vetoedByName: string | null; bids: Array<{ captainName: string; amount: number }> | null; record: boolean; allyName: string | null; giftByName: string | null } | null;
  /** How many players are in this match's market, how many have been up, how many are still to come. */
  poolSize: number; shown: number; lotsLeft: number;
  handedOut: Array<{ name: string; captainName: string }>;
  news: { id: number; kind: AucNews['kind']; byName: string; victimName: string | null; name: string; cost: number | null } | null;
  /** 🤝 An offer waiting for an answer: everybody sees it, only the one it is made to can answer. */
  allyOffer: { from: string; fromName: string; to: string; toName: string; left: number } | null;
  /** This viewer: whether they can bid, from what, up to what; whether they have passed; the twists in their hand. */
  me: {
    captain: boolean; canBid: boolean; canPass: boolean; passed: boolean; maxBid: number; minBid: number; coins: number; places: number;
    sealed: number | null; canVeto: boolean; canSteal: boolean;
    stealTargets: Array<{ victim: string; victimName: string; lot: string; name: string; cost: number; ok: boolean }>;
    /** 🤝 🎁 ⏱ */
    partner: { id: string; name: string } | null;
    canAlly: boolean; allyTargets: Array<{ id: string; name: string }>;
    canGift: boolean; giftTargets: Array<{ id: string; name: string }>;
    canTimeout: boolean;
  };
  /** 🗳 While the people vote: how many have, and this viewer's own ballot (never anybody else's). */
  vote: null | { round: 1 | 2; candidates: string[]; voted: number; total: number; mine: string | null; canVote: boolean };
  /** After the end: the places, and the sums only as far as the host allowed. */
  final: null | {
    /** 🗳 When the people decided: the count of each round, and whether it is a draw. */
    rounds: Array<{ counts: Record<string, number> }> | null; draw: boolean;
    teams: Array<{ captain: string; captainName: string; place: number; spent: number; left: number; bonus: number | null; power: number | null; members: Array<{ name: string; price: number; stolen?: boolean; shared?: boolean; fate?: 'up' | 'down'; potato?: 'gold' | 'burnt' }> }>;
    winners: string[];
  };
  players: Array<{ userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null }>;
  spectators: ReturnType<typeof publicWatchers>;
  startBlock: string | null;
  /** How many seats a watcher could take: the lobby's free seats (a running game's next-game seats, where the table can wait). */
  seatsFree: number;
  serverNow: number; engine: number; coins: number; teamSize: number; stealFee: number; giftFee: number; timeoutSecs: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export function stateFor(m: AucMatch, viewerUserId: string, now: number = Date.now()): AucState {
  const st = m.auction;
  const lot = st?.lot ?? null;
  const mine = st?.teams[viewerUserId] ?? null;
  const amCaptain = !!mine && m.players.some(p => p.userId === viewerUserId && !p.left);
  const live = amCaptain && m.phase === 'auction' && !!lot;
  const s = m.settings;
  const shownName = (id: string, revealed: boolean) => (m.mystery.has(id) && !revealed ? MYSTERY_NAME : lotName(m, id));
  const sale = m.lastSale;
  const sealedMine = lot && st?.mode === 'sealed' ? lot.sealed[viewerUserId]?.amount ?? null : null;
  const stealTargets = amCaptain && st && s.steal && !mine!.stole && m.phase === 'auction'
    ? m.captains.filter(c => c !== viewerUserId).flatMap(c => st.teams[c]!.buys.filter(b => !st.protected.includes(b.lot)).map(b => ({
      victim: c, victimName: nameOf(m, c), lot: b.lot, name: lotName(m, b.lot), cost: stealCost(st, c, b.lot)!, ok: canSteal(st, viewerUserId, c, b.lot).ok,
    })))
    : [];
  const liveNow = live && !!st;
  const partnerId = st ? partnerOf(st, viewerUserId) : null;
  const eligible = (ok: (c: string) => boolean) => (liveNow ? m.captains.filter(c => c !== viewerUserId && presentCaptain(m, c) && !isTableBot(c) && ok(c)).map(c => ({ id: c, name: nameOf(m, c) })) : []);
  const allyTargets = liveNow && s.ally && !(m.allyOffer && m.allyOffer.lot === lot?.id && now <= m.allyOffer.until) ? eligible(c => canAlly(st!, viewerUserId, c).ok) : [];
  const giftTargets = liveNow && s.gift ? eligible(c => canGift(st!, viewerUserId, c).ok) : [];
  const offer = m.allyOffer && lot && m.allyOffer.lot === lot.id && now <= m.allyOffer.until ? m.allyOffer : null;
  const fin = m.status === 'results' ? m.final : null;
  const showPower = (place: number) => s.reveal === 'all' || (s.reveal === 'winner' && place === 1);
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...s }, phase: m.phase,
    left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
    teams: st ? m.captains.map(c => {
      const t = st.teams[c]!;
      return {
        captain: c, captainName: nameOf(m, c), coins: t.coinsLeft, places: openPlaces(t), size: t.size, stole: t.stole, vetoed: t.vetoed,
        allied: t.allied, gifted: t.gifted, paused: t.paused,
        left: !m.players.some(p => p.userId === c && !p.left),
        members: t.buys.map(b => ({ id: b.lot, name: lotName(m, b.lot), price: b.price, ...(b.stolen ? { stolen: true } : {}), ...(b.shared ? { shared: true } : {}), ...(b.gift ? { gift: true } : {}) })),
      };
    }) : [],
    lot: lot ? {
      id: lot.id, name: shownName(lot.id, false), mystery: m.mystery.has(lot.id), price: st!.mode === 'sealed' ? 0 : lot.price,
      leader: st!.mode === 'sealed' ? null : lot.leader, leaderName: st!.mode === 'sealed' || !lot.leader ? null : nameOf(m, lot.leader),
      number: st!.shown, fresh: lot.price === 0, passed: [...lot.passed],
      total: st!.mode === 'sealed' ? st!.timing.sealed : lot.price === 0 ? st!.timing.first : st!.timing.after,
      sealedBy: st!.mode === 'sealed' ? Object.keys(lot.sealed) : [],
      market: m.mystery.has(lot.id) ? null : m.market.get(lotName(m, lot.id)) ?? null,
      hot: lot.hot, potato: lot.id === m.potato,
      ally: lot.ally ? { a: lot.ally.a, aName: nameOf(m, lot.ally.a), b: lot.ally.b, bName: nameOf(m, lot.ally.b) } : null,
    } : null,
    lastSale: sale ? {
      name: shownName(sale.lot, !!sale.captain), captain: sale.captain, captainName: sale.captain ? nameOf(m, sale.captain) : null, price: sale.price,
      vetoedByName: sale.vetoedBy ? nameOf(m, sale.vetoedBy) : null,
      bids: sale.bids ? sale.bids.map(b => ({ captainName: nameOf(m, b.captain), amount: b.amount })) : null,
      record: !!sale.record,
      allyName: sale.ally ? nameOf(m, sale.ally) : null, giftByName: sale.giftBy ? nameOf(m, sale.giftBy) : null,
    } : null,
    poolSize: m.lots.size - (m.potato ? 1 : 0), shown: st?.shown ?? 0, lotsLeft: st ? st.queue.length : 0,
    handedOut: m.handedOut.map(h => ({ name: lotName(m, h.lot), captainName: nameOf(m, h.captain) })),
    news: m.news ? {
      id: m.news.id, kind: m.news.kind, byName: nameOf(m, m.news.by), victimName: m.news.victim ? nameOf(m, m.news.victim) : null,
      name: m.news.kind === 'veto' ? shownName(m.news.lot, false) : lotName(m, m.news.lot), cost: m.news.cost ?? null,
    } : null,
    allyOffer: offer ? { from: offer.from, fromName: nameOf(m, offer.from), to: offer.to, toName: nameOf(m, offer.to), left: Math.max(0, offer.until - now) } : null,
    me: {
      captain: amCaptain,
      canBid: live && canBid(st!, viewerUserId, minBidOf(st!)).ok,
      canPass: live && canStillBid(st!, viewerUserId) && !lot!.passed.includes(viewerUserId),
      passed: !!lot && lot.passed.includes(viewerUserId),
      maxBid: st && mine ? maxBidFor(st, viewerUserId) : 0, minBid: st ? minBidOf(st) : 1,
      coins: mine?.coinsLeft ?? 0, places: mine ? openPlaces(mine) : 0,
      sealed: sealedMine,
      canVeto: live && s.veto && !mine!.vetoed,
      canSteal: stealTargets.some(t => t.ok),
      stealTargets,
      partner: partnerId ? { id: partnerId, name: nameOf(m, partnerId) } : null,
      canAlly: allyTargets.length > 0, allyTargets,
      canGift: giftTargets.length > 0, giftTargets,
      canTimeout: liveNow && s.timeout && !mine!.paused && openPlaces(mine!) > 0,
    },
    vote: m.status === 'play' && m.phase === 'vote' && m.vote ? {
      round: m.vote.round, candidates: [...m.vote.candidates], voted: present(m).filter(c => m.vote!.ballots[c] !== undefined).length, total: present(m).length,
      mine: m.vote.ballots[viewerUserId] ?? null, canVote: presentCaptain(m, viewerUserId),
    } : null,
    final: fin ? {
      rounds: m.voteResult ? m.voteResult.rounds.map(r => ({ counts: { ...r.counts } })) : null, draw: !!m.voteResult?.draw,
      teams: fin.teams.map(t => ({
        captain: t.captain, captainName: nameOf(m, t.captain), place: t.place, spent: t.spent, left: t.left,
        bonus: s.leftover && !s.people ? t.bonus : null, power: !s.people && showPower(t.place) ? t.power : null,
        members: st!.teams[t.captain]!.buys.map(b => ({
          name: lotName(m, b.lot), price: b.price, ...(b.stolen ? { stolen: true } : {}), ...(b.shared ? { shared: true } : {}),
          ...(b.lot === m.potato && !s.people ? { potato: (m.lots.get(b.lot)?.strength ?? 5) >= 5 ? 'gold' as const : 'burnt' as const } : {}),
          ...(m.fate[b.lot] ? { fate: m.fate[b.lot]! > 0 ? 'up' as const : 'down' as const } : {}),
        })),
      })),
      winners: [...fin.winners],
    } : null,
    players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
      userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
    })),
    spectators: publicWatchers(m),
    startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m as never, m.maxPlayers, m.status === 'lobby'),
    serverNow: now, engine: ENGINE, coins: s.coins, teamSize: s.teamSize, stealFee: STEAL_FEE, giftFee: GIFT_FEE, timeoutSecs: TIMEOUT_MS / 1000, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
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

export const aucVoiceRoom = (matchId: string): string => `auc_${matchId}`;
export const aucVoiceRights = voiceRights('auc', id => matches.get(id) ?? null);
export function _reset(): void { matches.clear(); playerMatch.clear(); }

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const m = matches.get(id); if (m) closeMatch(m); }
