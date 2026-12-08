/**
 * აუქციონი — the rules, and nothing else: who is a captain, who is for sale, how the bids go, how the points come.
 *
 * Eight seats at least, always a multiple of four: the people who are in the room, and computer players for the rest.
 * A quarter of the seats are captains (chosen from the people, at random); each captain has twenty coins and buys three
 * of the others, one lot at a time, the lots coming up in random order. A captain can never bid so much that they could
 * not still fill their open places at a coin each. Whoever is not bought in the end is handed out for nothing.
 *
 * Then the points: a few rounds of a reaction test, every seat in it. A seat's time is its real time, with a handicap for
 * strength (a stronger player is given less), and the four quickest score 4, 3, 2 and 1. A team is its captain and the
 * three it bought, and its score is the sum of their points. The points are kept hidden until the match is over.
 *
 * THE RULES ARE PURE: no clock, no socket, no database. The room (aucService.ts) gives them the time.
 */
export declare const ENGINE = 1;
export declare const COINS = 20;
export declare const MIN_BID = 1;
export declare const TEAM_SIZE = 3;
export declare const MIN_SEATS = 8;
export declare const ROUNDS = 5;
/** Points for the four quickest in a round. */
export declare const POINTS: readonly [4, 3, 2, 1];
export declare const DEFAULT_STRENGTH = 5;
export declare const BOT_STRENGTH = 5;
/** A stronger player is given this much less time (ms) per point of strength above the middle. */
export declare const HANDICAP_MS = 15;
export declare const FALSE_START_PENALTY_MS = 1500;
export declare const NO_TAP_MS = 4000;
export interface Seat {
    id: string;
    nickname: string;
    human: boolean;
    /** 1…10 (from the strength list); bots have the same middle. Hidden from everybody but the rules. */
    strength: number;
}
export interface Team {
    captain: string;
    members: string[];
    coinsLeft: number;
    /** Every purchase, in order: who, for how much. */
    buys: Array<{
        seat: string;
        price: number;
    }>;
}
export interface Lot {
    seat: string;
    /** Highest bid so far, the captain who made it (null before any). */
    price: number;
    leader: string | null;
    /** When the lot ends (ms since the epoch on the room's clock); pushed back by each bid, up to a hard cap. */
    endsAt: number;
    startedAt: number;
}
export interface AuctionState {
    teams: Record<string, Team>;
    order: string[];
    queue: string[];
    unsold: string[];
    lot: Lot | null;
    done: boolean;
}
/** Seats needed for `humans` people: at least eight, and a multiple of four. */
export declare function seatCount(humans: number): number;
/** Captains: a quarter of the seats. */
export declare function captainCount(seats: number): number;
/** Strength is a whole number from 1 to 10. */
export declare function clampStrength(v: unknown): number;
/** The key a name is matched by: its letters and digits, lowercased — so an emoji, a dash or a capital does not matter. */
export declare function nameKey(name: string): string;
/**
 * A pasted list: one player to a line, "name - 7". Numbering in front is ignored, and so is anything that is not a name
 * with a strength. A name repeated keeps its first strength. Returns what can be kept, and what could not be read.
 */
export declare function parseStrengthList(text: string): {
    entries: Array<{
        key: string;
        name: string;
        strength: number;
    }>;
    duplicates: number;
    skipped: number;
};
/** Hard cap on a lot: bids extend it, but not for ever. */
export declare const LOT_FIRST_MS = 15000;
export declare const LOT_AFTER_BID_MS = 8000;
export declare const LOT_CAP_MS = 35000;
/** The most a captain may bid right now: what they have, minus a coin for each place they would still have to fill after. */
export declare function maxBid(team: Team, afterWinning?: boolean): number;
export declare function openPlaces(team: Team): number;
/** Starts an auction: the captains, the lots (the others, in a random order), and everybody's coins. */
export declare function newAuction(seats: Seat[], captains: string[], shuffle: <T>(a: T[]) => T[]): AuctionState;
/** Whether a captain may bid on the lot in front (not their own, places left, enough to bid at least the minimum). */
export declare function canBid(st: AuctionState, captain: string, bid: number): {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** Puts the next lot on the table, if there is one. */
export declare function openNextLot(st: AuctionState, now: number): void;
/** A bid on the lot in front: it becomes the leader, and the lot is given a little more time (up to the cap). */
export declare function placeBid(st: AuctionState, captain: string, bid: number, now: number): {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** A lot whose time has run out: sold to the leader, or set aside. */
export declare function closeLot(st: AuctionState, now: number): {
    sold: boolean;
    seat: string;
    leader: string | null;
    price: number;
} | null;
/**
 * When every lot has been through the room: the set-aside ones go, for nothing, to whichever captains still have places
 * (in turn, so that nobody gets them all). Returns the placements.
 */
export declare function handOutUnsold(st: AuctionState, shuffle: <T>(a: T[]) => T[]): Array<{
    seat: string;
    captain: string;
}>;
/** Each team: the captain and what they bought. Every seat is on exactly one team once the auction is over. */
export declare function teamSeats(st: AuctionState, captain: string): string[];
/**
 * A round, as the times came in: each seat's time (ms from "now!"), or null for no tap. A false start counts as the worst
 * time it can be. Strength is a handicap: the stronger the seat, the more is taken off its time. Returns the four quickest
 * (by adjusted time) with their points, and everybody's adjusted time for the record.
 */
export declare function scoreRound(times: Array<{
    seat: string;
    strength: number;
    ms: number | null;
    falseStart: boolean;
}>): {
    points: Record<string, number>;
    order: string[];
};
/** A bot's reaction: a little better for a stronger bot, with some luck. Deterministic for a given draw. */
export declare function botTime(strength: number, roll: number): number;
export interface TeamResult {
    captain: string;
    members: string[];
    points: number;
    spent: number;
}
/** Every team's total, and who won (the highest total; a tie shares it). */
export declare function teamResults(st: AuctionState, points: Record<string, number>): {
    teams: TeamResult[];
    winners: string[];
};
//# sourceMappingURL=aucCore.d.ts.map