/**
 * The owner's two read-only screens. The server refuses everybody whose stored level is not `owner`.
 *
 *  - `owner:stats` {}                  → today / yesterday / last 7 days, by Tbilisi days
 *  - `owner:coins` {period}            → coins made (by source) and spent, in circulation, top receivers, «საეჭვო»
 *  - `owner:coins_ledger` {playerId}   → one wallet's last 50 rows
 *
 * Owners' own activity is left out of every number and list here. Nothing here writes a coin, and no address or
 * other private field is ever selected.
 */
import type { Socket } from 'socket.io';
import { type CoinSource } from './services/coinSources.js';
export declare const dayKey: (at: number) => string;
export declare const dayStart: (at: number) => number;
export type Period = 'today' | 'yesterday' | 'week';
/** [from, to): the week is the last seven days, today among them. */
export declare function windowOf(period: Period, now: number): {
    from: number;
    to: number;
};
/** One row per player per day, written on connect (and again on leaving). Never throws. */
export declare function noteActive(playerId: string, now?: number): Promise<void>;
export interface PeriodStats {
    /** null: that day was before anybody was being written down. */
    active: number | null;
    /** The count is only from this moment on (recording began inside the window). */
    activeSince: number | null;
    registrations: number;
    games: Array<{
        title: string;
        count: number;
    }>;
    gamesTotal: number;
    reports: {
        total: number;
        players: number;
        posts: number;
        mars: number;
        auto: number;
    };
    /** The Tbilisi hour of day in which most people finished a game; null when none did. */
    busiest: {
        hour: number;
        players: number;
    } | null;
}
export interface OwnerStats {
    at: number;
    online: number;
    periods: Record<Period, PeriodStats>;
    /** Of the accounts made yesterday, how many have been back today. */
    returned: {
        came: number;
        of: number;
    };
    recording: {
        activeSince: number;
        gamesSince: number;
    };
}
export declare function ownerStats(now?: number, onlineIds?: readonly string[]): Promise<OwnerStats>;
export declare const SUSPICIOUS: {
    /** Coins received by one wallet in one day (bought coins and refunds apart). */
    readonly dayCoins: 2000;
    /** Seals from one and the same lord, within the period. */
    readonly sameLordSeals: 5;
    /** Level rewards in one day. */
    readonly dayLevels: 5;
    /** Invite bonuses to one inviter within an hour. */
    readonly invitesPerHour: 3;
};
export interface FlagRow {
    playerId: string;
    id: string;
    amount: number;
    type: string;
    description: string;
    admin: boolean;
    at: number;
}
export interface Flag {
    playerId: string;
    reasons: string[];
}
/** The «საეჭვო» rules over the period's incoming rows. Pure: tested on its own. */
export declare function suspicious(rows: readonly FlagRow[], names?: ReadonlyMap<string, string>): Flag[];
export interface CoinLine {
    source: CoinSource;
    label: string;
    coins: number;
}
export interface CoinOverview {
    period: 'today' | 'week';
    at: number;
    made: CoinLine[];
    madeTotal: number;
    spent: CoinLine[];
    spentTotal: number;
    transferred: number;
    returned: number;
    removed: number;
    circulation: number;
    ownersHold: number;
    top: Array<{
        playerId: string;
        name: string;
        avatar: string;
        avatarUrl: string | null;
        coins: number;
    }>;
    flags: Array<{
        playerId: string;
        name: string;
        avatar: string;
        avatarUrl: string | null;
        reasons: string[];
    }>;
    /** True when a list was cut off. */
    more: boolean;
}
export declare function coinOverview(period: 'today' | 'week', now?: number): Promise<CoinOverview>;
export declare function coinLedger(playerId: string): Promise<{
    playerId: string;
    name: string;
    avatar: string;
    avatarUrl: string;
    balance: number;
    rows: {
        id: string;
        amount: number;
        balance: number;
        at: number;
        label: string;
        note: string;
    }[];
}>;
export declare function registerOwnerStats(socket: Socket<any, any, any, any>): void;
//# sourceMappingURL=ownerStats.d.ts.map