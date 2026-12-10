/**
 * მაფიის აუქციონი — the rules, and nothing else: the list, the host's settings, the lots, the bids (open or sealed),
 * the twists, the teams and who wins.
 *
 * Everybody in the room is a captain with the same coins. The lots are players from the owner's list (a name and a
 * strength from 1 to 10), put up one at a time in a random order — all of them, or (a "scarce market") only as many as
 * the teams need and a few more. Each captain buys a team; a captain can never bid so much that they could not still
 * fill their open places at a coin each. A lot nobody wants is set aside, and whoever is still short at the end is
 * given set-aside players for nothing.
 *
 * Then the strengths of each team are added up (with a coin bonus and a twist of fate, if the host turned them on), and
 * the biggest sum wins (on a tie, the captain who spent less; still a tie, they share it).
 *
 * THE RULES ARE PURE: no clock, no socket, no database. The room (aucService.ts) gives them the time and the dice.
 */

export const ENGINE = 3;
export const MIN_BID = 1;
/** What a theft costs on top of what the player was bought for. */
export const STEAL_FEE = 3;
/** With "the change counts": every this many coins left is a point of strength. */
export const LEFTOVER_PER_POINT = 5;

// ── The host's settings ─────────────────────────────────────────────────────────

export type AucMode = 'open' | 'sealed';
export type AucMarket = 'all' | 'scarce';
export type AucMystery = 'none' | 'few' | 'many';
export type AucSpeed = 'fast' | 'normal' | 'slow';
export type AucReveal = 'places' | 'winner' | 'all';

export interface AucSettings {
  /** Open bids (each one seen, the lot's time extended) or sealed (one secret bid each, opened together). */
  mode: AucMode;
  /** Every player on the list, or only as many as the teams need and `extra` more. */
  market: AucMarket;
  extra: 0 | 2 | 4 | 6;
  /** How many lots come up as a closed box, the name shown only once bought. */
  mystery: AucMystery;
  coins: 10 | 20 | 30;
  teamSize: 2 | 3 | 4 | 5;
  speed: AucSpeed;
  /** What the results show: only the places, the winner's sum too, or every team's sum. */
  reveal: AucReveal;
  /** Twists, each on or off. */
  steal: boolean;
  veto: boolean;
  leftover: boolean;
  fate: boolean;
}

export const DEFAULT_SETTINGS: AucSettings = {
  mode: 'open', market: 'all', extra: 2, mystery: 'none', coins: 20, teamSize: 3, speed: 'normal', reveal: 'places',
  steal: false, veto: false, leftover: false, fate: false,
};

const pick = <T>(v: unknown, allowed: readonly T[], d: T): T => (allowed as readonly unknown[]).includes(v) ? v as T : d;

/** Whatever a phone sent, made into settings: anything unknown is the default. */
export function cleanSettings(input: unknown, base: AucSettings = DEFAULT_SETTINGS): AucSettings {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(i, k);
  const b = (k: keyof AucSettings) => (has(k) ? i[k] === true : base[k] as boolean);
  return {
    mode: pick(has('mode') ? i.mode : base.mode, ['open', 'sealed'] as const, base.mode),
    market: pick(has('market') ? i.market : base.market, ['all', 'scarce'] as const, base.market),
    extra: pick(has('extra') ? i.extra : base.extra, [0, 2, 4, 6] as const, base.extra),
    mystery: pick(has('mystery') ? i.mystery : base.mystery, ['none', 'few', 'many'] as const, base.mystery),
    coins: pick(has('coins') ? i.coins : base.coins, [10, 20, 30] as const, base.coins),
    teamSize: pick(has('teamSize') ? i.teamSize : base.teamSize, [2, 3, 4, 5] as const, base.teamSize),
    speed: pick(has('speed') ? i.speed : base.speed, ['fast', 'normal', 'slow'] as const, base.speed),
    reveal: pick(has('reveal') ? i.reveal : base.reveal, ['places', 'winner', 'all'] as const, base.reveal),
    steal: b('steal'), veto: b('veto'), leftover: b('leftover'), fate: b('fate'),
  };
}

export interface Timing { first: number; after: number; cap: number; sealed: number }
export const TIMINGS: Record<AucSpeed, Timing> = {
  fast: { first: 8_000, after: 4_000, cap: 25_000, sealed: 10_000 },
  normal: { first: 12_000, after: 7_000, cap: 40_000, sealed: 15_000 },
  slow: { first: 20_000, after: 10_000, cap: 60_000, sealed: 25_000 },
};

/** How many lots a match needs, and how many it puts up: every one on the list, or the teams' need and a few more. */
export function lotCount(s: AucSettings, captains: number, poolSize: number): number {
  const need = captains * s.teamSize;
  return s.market === 'scarce' ? Math.min(poolSize, need + s.extra) : poolSize;
}

/** How many of `lots` are closed boxes. */
export function mysteryCount(s: AucSettings, lots: number): number {
  if (s.mystery === 'none') return 0;
  return Math.max(1, Math.round(lots * (s.mystery === 'few' ? 0.2 : 0.5)));
}

// ── The list ────────────────────────────────────────────────────────────────────

/** A player on the list: kept by the room, never sent to a screen with its strength. */
export interface PoolEntry { name: string; strength: number }

/** Strength is a number from 1 to 10 with at most one decimal (7 or 7.4; a comma works as the point). */
export function clampStrength(v: unknown): number {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(10, Math.round(n * 10) / 10));
}

/** A name as it is kept: exactly as written (capitals, emoji and all), spaces tidied. "DON" and "don" are two players. */
export function poolName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * A pasted list: one player to a line, "name - 7". Numbering in front ("12. ") is ignored, and so is a word after the
 * number ("- 10 ლეგენდარული"). The last dash with a number after it is the one that counts, so a name may have dashes
 * of its own ("DEIMOS-13- - 6"). A name written twice keeps its first strength. A line with no number from 1 to 10 (one decimal is
 * fine: "7.4" or "7,4") is not read.
 */
export function parsePoolList(text: string): { entries: PoolEntry[]; duplicates: string[]; skipped: string[] } {
  const entries: PoolEntry[] = [];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.+)[-–—]\s*(\d{1,3}(?:[.,]\d{1,2})?)(?:\s+\D.*)?$/u);
    if (!m) { skipped.push(line); continue; }
    const name = poolName(m[1]!.replace(/^\s*\d{1,3}[.)]\s*/, ''));
    const strength = Math.round(Number(m[2]!.replace(',', '.')) * 10) / 10;
    if (!name || !Number.isFinite(strength) || strength < 1 || strength > 10) { skipped.push(line); continue; }
    if (seen.has(name)) { duplicates.push(name); continue; }
    seen.add(name);
    entries.push({ name, strength });
  }
  return { entries, duplicates, skipped };
}

// ── The auction ─────────────────────────────────────────────────────────────────

export interface Team {
  captain: string;
  size: number;
  /** The lots it has (lot ids), in order. */
  members: string[];
  coinsLeft: number;
  /** Every purchase, in order: which lot, for how much (0 = handed out). A theft is a purchase at its cost. */
  buys: Array<{ lot: string; price: number; stolen?: boolean }>;
  /** The twists, once each per match. */
  stole: boolean;
  vetoed: boolean;
}

export interface Lot {
  id: string;
  /** Highest bid so far, and the captain who made it (null before any). Sealed: filled in when the envelopes open. */
  price: number;
  leader: string | null;
  /** When the lot ends (ms on the room's clock). Open: pushed back by each bid, up to a cap. */
  endsAt: number;
  startedAt: number;
  /** Captains who said they will not bid on it. */
  passed: string[];
  /** Sealed: each captain's secret bid, and when it came (an earlier envelope wins a tie). */
  sealed: Record<string, { amount: number; at: number }>;
}

export interface AuctionState {
  mode: AucMode;
  timing: Timing;
  teams: Record<string, Team>;
  order: string[];        // captains, in seat order
  queue: string[];        // lots still to come, in random order
  unsold: string[];       // lots nobody bid on
  vetoed: string[];       // lots taken off the table by a veto (handed out only if nothing else is left)
  /** Players stolen once may not be stolen again. */
  protected: string[];
  lot: Lot | null;
  /** How many lots have been up so far (the one in front included). */
  shown: number;
  done: boolean;
}

export function openPlaces(team: Team): number { return team.size - team.members.length; }

/** The most a captain may pay right now for one more player: what they have, minus a coin for each place still open after. */
export function maxBid(team: Team): number {
  const open = openPlaces(team) - 1;
  return Math.max(0, team.coinsLeft - Math.max(0, open));
}

export const minBidOf = (st: AuctionState): number => st.mode === 'sealed' ? MIN_BID : Math.max(MIN_BID, (st.lot?.price ?? 0) + 1);

/** Starts an auction: the captains with their coins, and the lots in a random order. */
export function newAuction(
  captains: string[], lots: string[], shuffle: <T>(a: T[]) => T[],
  opts: { coins: number; size: number; mode?: AucMode; timing?: Timing } = { coins: DEFAULT_SETTINGS.coins, size: DEFAULT_SETTINGS.teamSize },
): AuctionState {
  const teams: Record<string, Team> = {};
  for (const c of captains) teams[c] = { captain: c, size: opts.size, members: [], coinsLeft: opts.coins, buys: [], stole: false, vetoed: false };
  return {
    mode: opts.mode ?? 'open', timing: opts.timing ?? TIMINGS.normal,
    teams, order: [...captains], queue: shuffle([...lots]), unsold: [], vetoed: [], protected: [], lot: null, shown: 0, done: false,
  };
}

export const allFull = (st: AuctionState): boolean => st.order.every(c => openPlaces(st.teams[c]!) <= 0);

type Ok = { ok: true } | { ok: false; error: string };

/** Whether a captain may make this (open) bid on the lot in front. */
export function canBid(st: AuctionState, captain: string, bid: number): Ok {
  const t = st.teams[captain];
  if (!t || st.done || !st.lot) return { ok: false, error: 'ახლა ვერ ბიდავ.' };
  if (openPlaces(t) <= 0) return { ok: false, error: 'შენი გუნდი უკვე სავსეა.' };
  if (st.mode === 'sealed') {
    if (st.lot.sealed[captain]) return { ok: false, error: 'კონვერტი უკვე ჩადე.' };
    if (st.lot.passed.includes(captain)) return { ok: false, error: 'ამ ლოტზე დაპასე.' };
  } else if (st.lot.leader === captain) return { ok: false, error: 'შენ უკვე ხარ ყველაზე მაღალი.' };
  if (!Number.isInteger(bid) || bid < MIN_BID) return { ok: false, error: 'ბიდი მთელი რიცხვი უნდა იყოს.' };
  const min = minBidOf(st);
  if (bid < min) return { ok: false, error: `ბიდი ${min}-ზე ნაკლები არ უნდა იყოს.` };
  if (bid > maxBid(t)) return { ok: false, error: `ამდენს ვერ გაიღებ — მაქსიმუმ ${maxBid(t)} ქოინი.` };
  return { ok: true };
}

/** Whether this captain still has a say on the lot in front. */
export function canStillBid(st: AuctionState, captain: string): boolean {
  const t = st.teams[captain];
  if (!t || !st.lot || st.done) return false;
  if (openPlaces(t) <= 0 || maxBid(t) < minBidOf(st)) return false;
  if (st.mode === 'sealed') return !st.lot.sealed[captain];
  return st.lot.leader !== captain;
}

/** Puts the next lot on the table — unless every team is full, or there are no more. */
export function openNextLot(st: AuctionState, now: number): void {
  if (st.lot || st.done) return;
  if (allFull(st)) { st.done = true; return; }
  const next = st.queue.shift();
  if (next === undefined) { st.done = true; return; }
  st.shown += 1;
  const len = st.mode === 'sealed' ? st.timing.sealed : st.timing.first;
  st.lot = { id: next, price: 0, leader: null, endsAt: now + len, startedAt: now, passed: [], sealed: {} };
}

/** A bid on the lot in front. Open: it leads, and the lot gets a little more time. Sealed: the envelope goes in. */
export function placeBid(st: AuctionState, captain: string, bid: number, now: number): Ok {
  const c = canBid(st, captain, bid);
  if (!c.ok) return c;
  const lot = st.lot!;
  if (st.mode === 'sealed') {
    lot.sealed[captain] = { amount: bid, at: now };
    return { ok: true };
  }
  lot.price = bid;
  lot.leader = captain;
  lot.passed = lot.passed.filter(x => x !== captain);
  lot.endsAt = Math.min(lot.startedAt + st.timing.cap, Math.max(lot.endsAt, now + st.timing.after));
  return { ok: true };
}

/** A captain will not bid on this one. */
export function pass(st: AuctionState, captain: string): Ok {
  if (!st.lot || st.done || !st.teams[captain]) return { ok: false, error: 'ახლა ვერ იპასებ.' };
  if (st.mode === 'open' && st.lot.leader === captain) return { ok: false, error: 'შენ ხარ ყველაზე მაღალი — პასი არ შეიძლება.' };
  if (st.mode === 'sealed' && st.lot.sealed[captain]) return { ok: false, error: 'კონვერტი უკვე ჩადე.' };
  if (!st.lot.passed.includes(captain)) st.lot.passed.push(captain);
  return { ok: true };
}

/** Whether the lot in front can end before its time: every captain in `present` who still has a say has passed (or sealed). */
export function everyonePassed(st: AuctionState, present: string[]): boolean {
  if (!st.lot) return false;
  const deciders = present.filter(c => canStillBid(st, c));
  return deciders.every(c => st.lot!.passed.includes(c));
}

/** Sealed: the envelopes, opened — the highest wins (an earlier one, on a tie) and pays what it wrote. */
export function openEnvelopes(lot: Lot): { leader: string | null; price: number; bids: Array<{ captain: string; amount: number }> } {
  const bids = Object.entries(lot.sealed).map(([captain, b]) => ({ captain, amount: b.amount, at: b.at }))
    .sort((a, b) => b.amount - a.amount || a.at - b.at);
  const top = bids[0];
  return { leader: top?.captain ?? null, price: top?.amount ?? 0, bids: bids.map(({ captain, amount }) => ({ captain, amount })) };
}

/** Ends the lot in front: sold to the leader (sealed: the envelopes opened), or set aside. */
export function closeLot(st: AuctionState): { sold: boolean; lot: string; leader: string | null; price: number; bids?: Array<{ captain: string; amount: number }> } | null {
  const lot = st.lot;
  if (!lot) return null;
  st.lot = null;
  let bids: Array<{ captain: string; amount: number }> | undefined;
  if (st.mode === 'sealed') {
    const o = openEnvelopes(lot);
    lot.leader = o.leader; lot.price = o.price; bids = o.bids;
  }
  if (lot.leader) {
    const t = st.teams[lot.leader]!;
    t.members.push(lot.id);
    t.coinsLeft -= lot.price;
    t.buys.push({ lot: lot.id, price: lot.price });
    return { sold: true, lot: lot.id, leader: lot.leader, price: lot.price, ...(bids ? { bids } : {}) };
  }
  st.unsold.push(lot.id);
  return { sold: false, lot: lot.id, leader: null, price: 0, ...(bids ? { bids } : {}) };
}

// ── The twists ──────────────────────────────────────────────────────────────────

/** 🚫 Veto, once a match: the lot in front is taken off the table (any bids on it are void). */
export function veto(st: AuctionState, captain: string): { ok: true; lot: string } | { ok: false; error: string } {
  const t = st.teams[captain];
  if (!t || !st.lot || st.done) return { ok: false, error: 'ახლა ვეტოს ვერ დადებ.' };
  if (t.vetoed) return { ok: false, error: 'ვეტო უკვე გამოიყენე.' };
  t.vetoed = true;
  const id = st.lot.id;
  st.vetoed.push(id);
  st.lot = null;
  return { ok: true, lot: id };
}

/** What it costs `thief` to take `lot` from `victim`: what was paid for it, and the fee. */
export function stealCost(st: AuctionState, victim: string, lot: string): number | null {
  const b = st.teams[victim]?.buys.find(x => x.lot === lot);
  return b ? b.price + STEAL_FEE : null;
}

/** Whether a theft may happen now. */
export function canSteal(st: AuctionState, thief: string, victim: string, lot: string): Ok {
  const t = st.teams[thief], v = st.teams[victim];
  if (!t || !v || thief === victim || st.done) return { ok: false, error: 'ახლა ვერ მოიპარავ.' };
  if (t.stole) return { ok: false, error: 'ქურდობა უკვე გამოიყენე.' };
  if (!v.members.includes(lot)) return { ok: false, error: 'ეს მოთამაშე იქ აღარ არის.' };
  if (st.protected.includes(lot)) return { ok: false, error: 'ეს მოთამაშე ერთხელ უკვე მოიპარეს — დაცულია.' };
  if (openPlaces(t) <= 0) return { ok: false, error: 'შენი გუნდი სავსეა.' };
  if (st.lot && (st.lot.leader === thief || st.lot.sealed[thief])) return { ok: false, error: 'ჯერ ეს ლოტი დასრულდეს — შენ მასზე ბიდავ.' };
  const cost = stealCost(st, victim, lot)!;
  if (cost > maxBid(t)) return { ok: false, error: `ქურდობა ${cost} ქოინი ღირს — არ გყოფნის.` };
  return { ok: true };
}

/**
 * 🦹 Theft, once a match: the thief takes a bought player from another team, paying what it was bought for and the
 * fee; the victim gets back what they paid, and a place to fill again. A stolen player cannot be stolen again.
 */
export function steal(st: AuctionState, thief: string, victim: string, lot: string): { ok: true; cost: number; refund: number } | { ok: false; error: string } {
  const c = canSteal(st, thief, victim, lot);
  if (!c.ok) return c;
  const t = st.teams[thief]!, v = st.teams[victim]!;
  const i = v.buys.findIndex(b => b.lot === lot);
  const refund = v.buys[i]!.price;
  const cost = refund + STEAL_FEE;
  v.buys.splice(i, 1);
  v.members = v.members.filter(x => x !== lot);
  v.coinsLeft += refund;
  t.members.push(lot);
  t.coinsLeft -= cost;
  t.buys.push({ lot, price: cost, stolen: true });
  t.stole = true;
  st.protected.push(lot);
  return { ok: true, cost, refund };
}

/**
 * When the lots have run out with places still open: set-aside players go, for nothing and at random, to whoever is
 * short (the shortest first, so nobody gets them all). Vetoed players only if nothing else is left.
 */
export function handOutUnsold(st: AuctionState, shuffle: <T>(a: T[]) => T[]): Array<{ lot: string; captain: string }> {
  const out: Array<{ lot: string; captain: string }> = [];
  const spare = [...shuffle([...st.unsold, ...st.queue]), ...shuffle([...st.vetoed])];
  st.queue = [];
  for (const lot of spare) {
    const open = st.order.filter(c => openPlaces(st.teams[c]!) > 0);
    if (open.length === 0) break;
    const cap = [...open].sort((a, b) => openPlaces(st.teams[b]!) - openPlaces(st.teams[a]!))[0]!;
    st.teams[cap]!.members.push(lot);
    st.teams[cap]!.buys.push({ lot, price: 0 });
    out.push({ lot, captain: cap });
  }
  st.unsold = [];
  st.done = true;
  return out;
}

// ── Who wins ────────────────────────────────────────────────────────────────────

export interface TeamResult { captain: string; members: string[]; power: number; bonus: number; spent: number; left: number; place: number }

/** 💰 The change counts: the strength the coins left are worth. */
export const leftoverBonus = (coinsLeft: number): number => Math.floor(Math.max(0, coinsLeft) / LEFTOVER_PER_POINT);

/**
 * Every team's power (the sum of its players' strengths, each changed by fate if it was, and the coins' bonus) and its
 * place: the biggest power first; on a tie, the one who spent less; still a tie, the same place.
 */
export function teamResults(
  st: AuctionState, strengthOf: (lot: string) => number,
  opts: { leftover?: boolean; fate?: Record<string, number> } = {},
): { teams: TeamResult[]; winners: string[] } {
  const teams = st.order.map(c => {
    const t = st.teams[c]!;
    // tenths are added and rounded each time, so 7.4 + 6.2 is 13.6 and not 13.600000000000001 (two teams must tie exactly)
    const base = t.members.reduce((s, id) => Math.round((s + clampStrength(strengthOf(id)) + (opts.fate?.[id] ?? 0)) * 10) / 10, 0);
    const bonus = opts.leftover ? leftoverBonus(t.coinsLeft) : 0;
    return { captain: c, members: [...t.members], power: base + bonus, bonus, spent: t.buys.reduce((s, b) => s + b.price, 0), left: t.coinsLeft, place: 0 };
  });
  const sorted = [...teams].sort((a, b) => b.power - a.power || a.spent - b.spent);
  sorted.forEach((t, i) => {
    const prev = sorted[i - 1];
    t.place = prev && prev.power === t.power && prev.spent === t.spent ? prev.place : i + 1;
  });
  return { teams: sorted, winners: sorted.filter(t => t.place === 1).map(t => t.captain) };
}

/** How many teams finished below this one (the rating's points). */
export function beatenBy(teams: TeamResult[], captain: string): number {
  const me = teams.find(t => t.captain === captain);
  return me ? teams.filter(t => t.place > me.place).length : 0;
}

/** A short name for the settings, for the list of the last matches. */
export function settingsLabel(s: AucSettings): string {
  const parts = [s.mode === 'sealed' ? '✉️ კონვერტი' : '🔨 ღია'];
  if (s.market === 'scarce') parts.push('🎲 მწირი');
  if (s.mystery !== 'none') parts.push('🎁 ყუთები');
  if (s.coins !== 20 || s.teamSize !== 3) parts.push(`${s.coins}🪙 · ${s.teamSize} კაცი`);
  const tw = [s.steal && '🦹', s.veto && '🚫', s.leftover && '💰', s.fate && '🎰'].filter(Boolean).join('');
  if (tw) parts.push(tw);
  return parts.join(' · ');
}
