/**
 * მაფიის აუქციონი — the rules, and nothing else: the list, the lots, the bids, the teams and who wins.
 *
 * Everybody in the room is a captain with twenty coins. The lots are the players on the owner's list (a name and a
 * strength from 1 to 10), put up one at a time in a random order. Each captain buys three; a captain can never bid so
 * much that they could not still fill their open places at a coin each. A lot nobody wants is set aside, and whoever is
 * still short of three at the end is given set-aside players for nothing.
 *
 * Then the strengths of each captain's three are added up, and the biggest sum wins (on a tie, the captain who spent
 * less; still a tie, they share it). Nobody ever sees a strength, nor a sum: only the places.
 *
 * THE RULES ARE PURE: no clock, no socket, no database. The room (aucService.ts) gives them the time.
 */

export const ENGINE = 2;
export const COINS = 20;
export const MIN_BID = 1;
export const TEAM_SIZE = 3;

/** A player on the list: kept by the room, never sent to a screen with its strength. */
export interface PoolEntry { name: string; strength: number }

export interface Team {
  captain: string;
  /** The lots bought (lot ids), in order. */
  members: string[];
  coinsLeft: number;
  /** Every purchase, in order: which lot, for how much (0 = handed out). */
  buys: Array<{ lot: string; price: number }>;
}

export interface Lot {
  id: string;
  /** Highest bid so far, and the captain who made it (null before any). */
  price: number;
  leader: string | null;
  /** When the lot ends (ms on the room's clock); pushed back by each bid, up to a hard cap. */
  endsAt: number;
  startedAt: number;
  /** Captains who said they will not bid on it. */
  passed: string[];
}

export interface AuctionState {
  teams: Record<string, Team>;
  order: string[];        // captains, in seat order
  queue: string[];        // lots still to come, in random order
  unsold: string[];       // lots nobody bid on
  lot: Lot | null;
  /** How many lots have been up so far (the one in front included). */
  shown: number;
  done: boolean;
}

// ── The list ────────────────────────────────────────────────────────────────────

/** Strength is a whole number from 1 to 10. */
export function clampStrength(v: unknown): number {
  const n = typeof v === 'number' ? Math.round(v) : Number.parseInt(String(v ?? ''), 10);
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(10, n));
}

/** A name as it is kept: exactly as written (capitals, emoji and all), spaces tidied. "DON" and "don" are two players. */
export function poolName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * A pasted list: one player to a line, "name - 7". Numbering in front ("12. ") is ignored, and so is a word after the
 * number ("- 10 ლეგენდარული"). The last dash with a number after it is the one that counts, so a name may have dashes
 * of its own ("DEIMOS-13- - 6"). A name written twice keeps its first strength. A line with no number from 1 to 10 is
 * not read.
 */
export function parsePoolList(text: string): { entries: PoolEntry[]; duplicates: string[]; skipped: string[] } {
  const entries: PoolEntry[] = [];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.+)[-–—]\s*(\d{1,3})(?:\s+\D.*)?$/u);
    if (!m) { skipped.push(line); continue; }
    const name = poolName(m[1]!.replace(/^\s*\d{1,3}[.)]\s*/, ''));
    const strength = Number(m[2]);
    if (!name || !Number.isInteger(strength) || strength < 1 || strength > 10) { skipped.push(line); continue; }
    if (seen.has(name)) { duplicates.push(name); continue; }
    seen.add(name);
    entries.push({ name, strength });
  }
  return { entries, duplicates, skipped };
}

// ── The auction ─────────────────────────────────────────────────────────────────

export const LOT_FIRST_MS = 12_000;
export const LOT_AFTER_BID_MS = 7_000;
/** Bids extend a lot, but not for ever. */
export const LOT_CAP_MS = 40_000;

export function openPlaces(team: Team): number { return TEAM_SIZE - team.members.length; }

/** The most a captain may bid right now: what they have, minus a coin for each place they would still have to fill after. */
export function maxBid(team: Team): number {
  const open = openPlaces(team) - 1;
  return Math.max(0, team.coinsLeft - Math.max(0, open));
}

export const minBidOf = (st: AuctionState): number => Math.max(MIN_BID, (st.lot?.price ?? 0) + 1);

/** Starts an auction: the captains with their coins, and every lot in a random order. */
export function newAuction(captains: string[], lots: string[], shuffle: <T>(a: T[]) => T[]): AuctionState {
  const teams: Record<string, Team> = {};
  for (const c of captains) teams[c] = { captain: c, members: [], coinsLeft: COINS, buys: [] };
  return { teams, order: [...captains], queue: shuffle([...lots]), unsold: [], lot: null, shown: 0, done: false };
}

export const allFull = (st: AuctionState): boolean => st.order.every(c => openPlaces(st.teams[c]!) <= 0);

/** Whether a captain may make this bid on the lot in front. */
export function canBid(st: AuctionState, captain: string, bid: number): { ok: true } | { ok: false; error: string } {
  const t = st.teams[captain];
  if (!t || st.done || !st.lot) return { ok: false, error: 'ახლა ვერ ბიდავ.' };
  if (openPlaces(t) <= 0) return { ok: false, error: 'შენი გუნდი უკვე სავსეა.' };
  if (st.lot.leader === captain) return { ok: false, error: 'შენ უკვე ხარ ყველაზე მაღალი.' };
  if (!Number.isInteger(bid) || bid < MIN_BID) return { ok: false, error: 'ბიდი მთელი რიცხვი უნდა იყოს.' };
  const min = minBidOf(st);
  if (bid < min) return { ok: false, error: `ბიდი ${min}-ზე ნაკლები არ უნდა იყოს.` };
  if (bid > maxBid(t)) return { ok: false, error: `ამდენს ვერ გაიღებ — მაქსიმუმ ${maxBid(t)} ქოინი.` };
  return { ok: true };
}

/** Whether this captain still has a say on the lot in front: places left, not leading, and able to bid the minimum. */
export function canStillBid(st: AuctionState, captain: string): boolean {
  const t = st.teams[captain];
  if (!t || !st.lot || st.done) return false;
  return openPlaces(t) > 0 && st.lot.leader !== captain && maxBid(t) >= minBidOf(st);
}

/** Puts the next lot on the table — unless every team is full, or there are no more. */
export function openNextLot(st: AuctionState, now: number): void {
  if (st.lot || st.done) return;
  if (allFull(st)) { st.done = true; return; }
  const next = st.queue.shift();
  if (next === undefined) { st.done = true; return; }
  st.shown += 1;
  st.lot = { id: next, price: 0, leader: null, endsAt: now + LOT_FIRST_MS, startedAt: now, passed: [] };
}

/** A bid on the lot in front: it leads, and the lot is given a little more time (up to the cap). */
export function placeBid(st: AuctionState, captain: string, bid: number, now: number): { ok: true } | { ok: false; error: string } {
  const c = canBid(st, captain, bid);
  if (!c.ok) return c;
  const lot = st.lot!;
  lot.price = bid;
  lot.leader = captain;
  lot.passed = lot.passed.filter(x => x !== captain);
  lot.endsAt = Math.min(lot.startedAt + LOT_CAP_MS, Math.max(lot.endsAt, now + LOT_AFTER_BID_MS));
  return { ok: true };
}

/** A captain will not bid on this one. */
export function pass(st: AuctionState, captain: string): { ok: true } | { ok: false; error: string } {
  if (!st.lot || st.done || !st.teams[captain]) return { ok: false, error: 'ახლა ვერ იპასებ.' };
  if (st.lot.leader === captain) return { ok: false, error: 'შენ ხარ ყველაზე მაღალი — პასი არ შეიძლება.' };
  if (!st.lot.passed.includes(captain)) st.lot.passed.push(captain);
  return { ok: true };
}

/**
 * Whether the lot in front can end before its time: every captain in `present` who still has a say on it has passed.
 * (A captain who is not present — gone, or offline — is not waited for; one who is offline is, see the room.)
 */
export function everyonePassed(st: AuctionState, present: string[]): boolean {
  if (!st.lot) return false;
  const deciders = present.filter(c => canStillBid(st, c));
  return deciders.every(c => st.lot!.passed.includes(c));
}

/** Ends the lot in front: sold to the leader, or set aside. */
export function closeLot(st: AuctionState): { sold: boolean; lot: string; leader: string | null; price: number } | null {
  const lot = st.lot;
  if (!lot) return null;
  st.lot = null;
  if (lot.leader) {
    const t = st.teams[lot.leader]!;
    t.members.push(lot.id);
    t.coinsLeft -= lot.price;
    t.buys.push({ lot: lot.id, price: lot.price });
    return { sold: true, lot: lot.id, leader: lot.leader, price: lot.price };
  }
  st.unsold.push(lot.id);
  return { sold: false, lot: lot.id, leader: null, price: 0 };
}

/**
 * When the lots have run out with places still open: set-aside players go, for nothing and at random, to whoever is
 * short (the shortest first, so nobody gets them all). Returns the placements.
 */
export function handOutUnsold(st: AuctionState, shuffle: <T>(a: T[]) => T[]): Array<{ lot: string; captain: string }> {
  const out: Array<{ lot: string; captain: string }> = [];
  const spare = shuffle([...st.unsold, ...st.queue]);
  st.queue = [];
  for (const lot of spare) {
    const open = st.order.filter(c => openPlaces(st.teams[c]!) > 0);
    if (open.length === 0) break;
    const cap = [...open].sort((a, b) => st.teams[a]!.members.length - st.teams[b]!.members.length)[0]!;
    st.teams[cap]!.members.push(lot);
    st.teams[cap]!.buys.push({ lot, price: 0 });
    out.push({ lot, captain: cap });
  }
  st.unsold = [];
  st.done = true;
  return out;
}

// ── Who wins ────────────────────────────────────────────────────────────────────

export interface TeamResult { captain: string; members: string[]; power: number; spent: number; place: number }

/**
 * Every team's power (the sum of its players' strengths) and its place: the biggest power first; on a tie, the one who
 * spent less; still a tie, the same place. The winners are everybody in first place.
 */
export function teamResults(st: AuctionState, strengthOf: (lot: string) => number): { teams: TeamResult[]; winners: string[] } {
  const teams = st.order.map(c => {
    const t = st.teams[c]!;
    return { captain: c, members: [...t.members], power: t.members.reduce((s, id) => s + clampStrength(strengthOf(id)), 0), spent: t.buys.reduce((s, b) => s + b.price, 0), place: 0 };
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
