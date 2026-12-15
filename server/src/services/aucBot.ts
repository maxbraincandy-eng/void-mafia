/**
 * მაფიის აუქციონი — the bot captain's head. Pure: it is given what a human captain's screen shows (the AucState made
 * for the bot's own seat, which never carries a strength or a sum) and returns what to do. Nothing else reaches it, so it
 * cannot read a hidden strength; its only hint about a lot is the public 📊 market (what players of that name went for
 * before), and a fair share of its own purse otherwise.
 */
import type { AucState } from './aucService.js';

export type BotMove = { act: 'bid'; amount: number } | { act: 'pass' } | { act: 'wait' };

/** The part of a captain's screen the bot looks at. */
export type BotView = Pick<AucState, 'phase'> & {
  settings: Pick<AucState['settings'], 'mode'>;
  lot: Pick<NonNullable<AucState['lot']>, 'price' | 'leader' | 'market' | 'hot' | 'potato' | 'mystery'> | null;
  me: Pick<AucState['me'], 'canBid' | 'canPass' | 'passed' | 'maxBid' | 'minBid' | 'coins' | 'places' | 'sealed'>;
};

/** What the bot thinks a lot is worth to it, in coins (never above what it may bid). */
export function worth(v: BotView, rnd: () => number): number {
  const fair = v.me.coins / Math.max(1, v.me.places);
  const l = v.lot!;
  let w = l.market && l.market.count > 0 ? l.market.avg * (0.9 + 0.35 * rnd()) : fair * (0.65 + 0.35 * rnd());
  if (l.potato) w = fair * 0.4;          // a secret strength: a gamble the bot declines
  else if (l.mystery) w = Math.min(w, fair);
  return Math.min(Math.round(w), v.me.maxBid);
}

export function botBid(v: BotView, myId: string, rnd: () => number): BotMove {
  const l = v.lot;
  if (v.phase !== 'auction' || !l || !v.me.canBid) return v.me.canPass && !v.me.passed ? { act: 'pass' } : { act: 'wait' };
  const w = worth(v, rnd);
  if (v.settings.mode === 'sealed') {
    if (v.me.sealed !== null) return { act: 'wait' };
    if (w < v.me.minBid) return { act: 'pass' };
    return { act: 'bid', amount: Math.max(v.me.minBid, Math.min(v.me.maxBid, Math.round(w * (0.85 + 0.3 * rnd())))) };
  }
  if (l.leader === myId) return { act: 'wait' };
  if (v.me.minBid > w || v.me.minBid > v.me.maxBid) return { act: 'pass' };
  return { act: 'bid', amount: Math.min(v.me.maxBid, v.me.minBid + (rnd() < 0.2 && w > v.me.minBid ? 1 : 0)) };
}

/** 🗳 "ხალხი გადაწყვეტს": its own team about half the time, otherwise another one at random. */
export function botVote(candidates: string[], myId: string, rnd: () => number): string {
  const others = candidates.filter(c => c !== myId);
  if (candidates.includes(myId) && (rnd() < 0.5 || others.length === 0)) return myId;
  return others[Math.floor(rnd() * others.length)] ?? candidates[0]!;
}
