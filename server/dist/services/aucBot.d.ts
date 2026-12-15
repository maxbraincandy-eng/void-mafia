/**
 * მაფიის აუქციონი — the bot captain's head. Pure: it is given what a human captain's screen shows (the AucState made
 * for the bot's own seat, which never carries a strength or a sum) and returns what to do. Nothing else reaches it, so it
 * cannot read a hidden strength; its only hint about a lot is the public 📊 market (what players of that name went for
 * before), and a fair share of its own purse otherwise.
 */
import type { AucState } from './aucService.js';
export type BotMove = {
    act: 'bid';
    amount: number;
} | {
    act: 'pass';
} | {
    act: 'wait';
};
/** The part of a captain's screen the bot looks at. */
export type BotView = Pick<AucState, 'phase'> & {
    settings: Pick<AucState['settings'], 'mode'>;
    lot: Pick<NonNullable<AucState['lot']>, 'price' | 'leader' | 'market' | 'hot' | 'potato' | 'mystery'> | null;
    me: Pick<AucState['me'], 'canBid' | 'canPass' | 'passed' | 'maxBid' | 'minBid' | 'coins' | 'places' | 'sealed'>;
};
/** What the bot thinks a lot is worth to it, in coins (never above what it may bid). */
export declare function worth(v: BotView, rnd: () => number): number;
export declare function botBid(v: BotView, myId: string, rnd: () => number): BotMove;
/** 🗳 "ხალხი გადაწყვეტს": its own team about half the time, otherwise another one at random. */
export declare function botVote(candidates: string[], myId: string, rnd: () => number): string;
//# sourceMappingURL=aucBot.d.ts.map