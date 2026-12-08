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
export declare const ENGINE = 2;
export declare const COINS = 20;
export declare const MIN_BID = 1;
export declare const TEAM_SIZE = 3;
/** A player on the list: kept by the room, never sent to a screen with its strength. */
export interface PoolEntry {
    name: string;
    strength: number;
}
export interface Team {
    captain: string;
    /** The lots bought (lot ids), in order. */
    members: string[];
    coinsLeft: number;
    /** Every purchase, in order: which lot, for how much (0 = handed out). */
    buys: Array<{
        lot: string;
        price: number;
    }>;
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
    order: string[];
    queue: string[];
    unsold: string[];
    lot: Lot | null;
    /** How many lots have been up so far (the one in front included). */
    shown: number;
    done: boolean;
}
/** Strength is a whole number from 1 to 10. */
export declare function clampStrength(v: unknown): number;
/** A name as it is kept: exactly as written (capitals, emoji and all), spaces tidied. "DON" and "don" are two players. */
export declare function poolName(name: string): string;
/**
 * A pasted list: one player to a line, "name - 7". Numbering in front ("12. ") is ignored, and so is a word after the
 * number ("- 10 ლეგენდარული"). The last dash with a number after it is the one that counts, so a name may have dashes
 * of its own ("DEIMOS-13- - 6"). A name written twice keeps its first strength. A line with no number from 1 to 10 is
 * not read.
 */
export declare function parsePoolList(text: string): {
    entries: PoolEntry[];
    duplicates: string[];
    skipped: string[];
};
export declare const LOT_FIRST_MS = 12000;
export declare const LOT_AFTER_BID_MS = 7000;
/** Bids extend a lot, but not for ever. */
export declare const LOT_CAP_MS = 40000;
export declare function openPlaces(team: Team): number;
/** The most a captain may bid right now: what they have, minus a coin for each place they would still have to fill after. */
export declare function maxBid(team: Team): number;
export declare const minBidOf: (st: AuctionState) => number;
/** Starts an auction: the captains with their coins, and every lot in a random order. */
export declare function newAuction(captains: string[], lots: string[], shuffle: <T>(a: T[]) => T[]): AuctionState;
export declare const allFull: (st: AuctionState) => boolean;
/** Whether a captain may make this bid on the lot in front. */
export declare function canBid(st: AuctionState, captain: string, bid: number): {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** Whether this captain still has a say on the lot in front: places left, not leading, and able to bid the minimum. */
export declare function canStillBid(st: AuctionState, captain: string): boolean;
/** Puts the next lot on the table — unless every team is full, or there are no more. */
export declare function openNextLot(st: AuctionState, now: number): void;
/** A bid on the lot in front: it leads, and the lot is given a little more time (up to the cap). */
export declare function placeBid(st: AuctionState, captain: string, bid: number, now: number): {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** A captain will not bid on this one. */
export declare function pass(st: AuctionState, captain: string): {
    ok: true;
} | {
    ok: false;
    error: string;
};
/**
 * Whether the lot in front can end before its time: every captain in `present` who still has a say on it has passed.
 * (A captain who is not present — gone, or offline — is not waited for; one who is offline is, see the room.)
 */
export declare function everyonePassed(st: AuctionState, present: string[]): boolean;
/** Ends the lot in front: sold to the leader, or set aside. */
export declare function closeLot(st: AuctionState): {
    sold: boolean;
    lot: string;
    leader: string | null;
    price: number;
} | null;
/**
 * When the lots have run out with places still open: set-aside players go, for nothing and at random, to whoever is
 * short (the shortest first, so nobody gets them all). Returns the placements.
 */
export declare function handOutUnsold(st: AuctionState, shuffle: <T>(a: T[]) => T[]): Array<{
    lot: string;
    captain: string;
}>;
export interface TeamResult {
    captain: string;
    members: string[];
    power: number;
    spent: number;
    place: number;
}
/**
 * Every team's power (the sum of its players' strengths) and its place: the biggest power first; on a tie, the one who
 * spent less; still a tie, the same place. The winners are everybody in first place.
 */
export declare function teamResults(st: AuctionState, strengthOf: (lot: string) => number): {
    teams: TeamResult[];
    winners: string[];
};
/** How many teams finished below this one (the rating's points). */
export declare function beatenBy(teams: TeamResult[], captain: string): number;
//# sourceMappingURL=aucCore.d.ts.map