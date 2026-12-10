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
export declare const ENGINE = 3;
export declare const MIN_BID = 1;
/** What a theft costs on top of what the player was bought for. */
export declare const STEAL_FEE = 3;
/** With "the change counts": every this many coins left is a point of strength. */
export declare const LEFTOVER_PER_POINT = 5;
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
export declare const DEFAULT_SETTINGS: AucSettings;
/** Whatever a phone sent, made into settings: anything unknown is the default. */
export declare function cleanSettings(input: unknown, base?: AucSettings): AucSettings;
export interface Timing {
    first: number;
    after: number;
    cap: number;
    sealed: number;
}
export declare const TIMINGS: Record<AucSpeed, Timing>;
/** How many lots a match needs, and how many it puts up: every one on the list, or the teams' need and a few more. */
export declare function lotCount(s: AucSettings, captains: number, poolSize: number): number;
/** How many of `lots` are closed boxes. */
export declare function mysteryCount(s: AucSettings, lots: number): number;
/** A player on the list: kept by the room, never sent to a screen with its strength. */
export interface PoolEntry {
    name: string;
    strength: number;
}
/** Strength is a number from 1 to 10 with at most one decimal (7 or 7.4; a comma works as the point). */
export declare function clampStrength(v: unknown): number;
/** A name as it is kept: exactly as written (capitals, emoji and all), spaces tidied. "DON" and "don" are two players. */
export declare function poolName(name: string): string;
/**
 * A pasted list: one player to a line, "name - 7". Numbering in front ("12. ") is ignored, and so is a word after the
 * number ("- 10 ლეგენდარული"). The last dash with a number after it is the one that counts, so a name may have dashes
 * of its own ("DEIMOS-13- - 6"). A name written twice keeps its first strength. A line with no number from 1 to 10 (one decimal is
 * fine: "7.4" or "7,4") is not read.
 */
export declare function parsePoolList(text: string): {
    entries: PoolEntry[];
    duplicates: string[];
    skipped: string[];
};
export interface Team {
    captain: string;
    size: number;
    /** The lots it has (lot ids), in order. */
    members: string[];
    coinsLeft: number;
    /** Every purchase, in order: which lot, for how much (0 = handed out). A theft is a purchase at its cost. */
    buys: Array<{
        lot: string;
        price: number;
        stolen?: boolean;
    }>;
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
    sealed: Record<string, {
        amount: number;
        at: number;
    }>;
}
export interface AuctionState {
    mode: AucMode;
    timing: Timing;
    teams: Record<string, Team>;
    order: string[];
    queue: string[];
    unsold: string[];
    vetoed: string[];
    /** Players stolen once may not be stolen again. */
    protected: string[];
    lot: Lot | null;
    /** How many lots have been up so far (the one in front included). */
    shown: number;
    done: boolean;
}
export declare function openPlaces(team: Team): number;
/** The most a captain may pay right now for one more player: what they have, minus a coin for each place still open after. */
export declare function maxBid(team: Team): number;
export declare const minBidOf: (st: AuctionState) => number;
/** Starts an auction: the captains with their coins, and the lots in a random order. */
export declare function newAuction(captains: string[], lots: string[], shuffle: <T>(a: T[]) => T[], opts?: {
    coins: number;
    size: number;
    mode?: AucMode;
    timing?: Timing;
}): AuctionState;
export declare const allFull: (st: AuctionState) => boolean;
type Ok = {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** Whether a captain may make this (open) bid on the lot in front. */
export declare function canBid(st: AuctionState, captain: string, bid: number): Ok;
/** Whether this captain still has a say on the lot in front. */
export declare function canStillBid(st: AuctionState, captain: string): boolean;
/** Puts the next lot on the table — unless every team is full, or there are no more. */
export declare function openNextLot(st: AuctionState, now: number): void;
/** A bid on the lot in front. Open: it leads, and the lot gets a little more time. Sealed: the envelope goes in. */
export declare function placeBid(st: AuctionState, captain: string, bid: number, now: number): Ok;
/** A captain will not bid on this one. */
export declare function pass(st: AuctionState, captain: string): Ok;
/** Whether the lot in front can end before its time: every captain in `present` who still has a say has passed (or sealed). */
export declare function everyonePassed(st: AuctionState, present: string[]): boolean;
/** Sealed: the envelopes, opened — the highest wins (an earlier one, on a tie) and pays what it wrote. */
export declare function openEnvelopes(lot: Lot): {
    leader: string | null;
    price: number;
    bids: Array<{
        captain: string;
        amount: number;
    }>;
};
/** Ends the lot in front: sold to the leader (sealed: the envelopes opened), or set aside. */
export declare function closeLot(st: AuctionState): {
    sold: boolean;
    lot: string;
    leader: string | null;
    price: number;
    bids?: Array<{
        captain: string;
        amount: number;
    }>;
} | null;
/** 🚫 Veto, once a match: the lot in front is taken off the table (any bids on it are void). */
export declare function veto(st: AuctionState, captain: string): {
    ok: true;
    lot: string;
} | {
    ok: false;
    error: string;
};
/** What it costs `thief` to take `lot` from `victim`: what was paid for it, and the fee. */
export declare function stealCost(st: AuctionState, victim: string, lot: string): number | null;
/** Whether a theft may happen now. */
export declare function canSteal(st: AuctionState, thief: string, victim: string, lot: string): Ok;
/**
 * 🦹 Theft, once a match: the thief takes a bought player from another team, paying what it was bought for and the
 * fee; the victim gets back what they paid, and a place to fill again. A stolen player cannot be stolen again.
 */
export declare function steal(st: AuctionState, thief: string, victim: string, lot: string): {
    ok: true;
    cost: number;
    refund: number;
} | {
    ok: false;
    error: string;
};
/**
 * When the lots have run out with places still open: set-aside players go, for nothing and at random, to whoever is
 * short (the shortest first, so nobody gets them all). Vetoed players only if nothing else is left.
 */
export declare function handOutUnsold(st: AuctionState, shuffle: <T>(a: T[]) => T[]): Array<{
    lot: string;
    captain: string;
}>;
export interface TeamResult {
    captain: string;
    members: string[];
    power: number;
    bonus: number;
    spent: number;
    left: number;
    place: number;
}
/** 💰 The change counts: the strength the coins left are worth. */
export declare const leftoverBonus: (coinsLeft: number) => number;
/**
 * Every team's power (the sum of its players' strengths, each changed by fate if it was, and the coins' bonus) and its
 * place: the biggest power first; on a tie, the one who spent less; still a tie, the same place.
 */
export declare function teamResults(st: AuctionState, strengthOf: (lot: string) => number, opts?: {
    leftover?: boolean;
    fate?: Record<string, number>;
}): {
    teams: TeamResult[];
    winners: string[];
};
/** How many teams finished below this one (the rating's points). */
export declare function beatenBy(teams: TeamResult[], captain: string): number;
/** A short name for the settings, for the list of the last matches. */
export declare function settingsLabel(s: AucSettings): string;
export {};
//# sourceMappingURL=aucCore.d.ts.map