export declare const NY_CALENDAR: {
    /** the frame that the 31 December box gives, kept for good */
    readonly frameId: "frame_ny_calendar_2027";
    readonly frameDay: "2026-12-31";
    readonly lastDay: "2027-01-14";
    /** code that first runs before this (or after lastDay) starts no calendar */
    readonly earliestStart: "2026-12-11";
    readonly startKey: "ny_calendar_start_2027";
    /** every box and what is in it, in coins; a day not listed (the code released earlier) holds `otherDay` */
    readonly coins: Record<string, number>;
    readonly otherDay: 10;
    /** the boxes whose contents are shown before their day */
    readonly teasers: readonly ["2026-12-31", "2027-01-01", "2027-01-14"];
};
export declare const tbilisiDay: (now: number) => string;
export declare const nextTbilisiMidnight: (now: number) => number;
export declare const coinsOf: (day: string) => number;
/** A registered account: guests and test bots get no boxes. */
export declare const mayOpenBoxes: (playerId: string | null | undefined) => playerId is string;
export declare const ledgerLabel: (day: string) => string;
/** The calendar's first day: the stored one, or today written down as it. Null: no calendar (yet, or any more). */
export declare function calendarStart(now?: number): Promise<string | null>;
export interface CalendarBox {
    day: string;
    /** null: a surprise until it is opened */
    coins: number | null;
    frame: boolean;
    state: 'opened' | 'today' | 'locked' | 'missed';
}
export interface CalendarState {
    active: boolean;
    eligible: boolean;
    today: string;
    nextAt: number;
    now: number;
    boxes: CalendarBox[];
}
export declare function calendarState(playerId: string | null, now?: number): Promise<CalendarState>;
export interface OpenResult {
    day: string;
    coins: number;
    frame: string | null;
    already: boolean;
    balance: number;
    cosmetics: unknown;
}
/**
 * Open today's box. The claim row, the coins, the ledger line and the frame are one transaction, under the player's row lock:
 * however many taps or devices ask at once, one of them writes and the rest are told «already».
 */
export declare function openBox(playerId: string, day: unknown, now?: number): Promise<OpenResult>;
//# sourceMappingURL=newYearCalendar.d.ts.map