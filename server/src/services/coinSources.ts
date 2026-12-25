/**
 * Where a coin ledger row came from, in Georgian, for the owner's «ქოინების კონტროლი».
 *
 * EVERY WAY COINS ARE MADE MUST BE HERE: ownerCoins.test.ts counts the places in the server that write coins and fails
 * until a new one is listed and classified.
 *
 *  made     — new coins that did not exist before
 *  transfer — somebody else paid them (live gifts): nothing new was made
 *  back     — a refund of coins that had been spent
 *  spent    — coins that left a wallet
 *  removed  — coins an owner took away
 */
export type CoinFlow = 'made' | 'transfer' | 'back' | 'spent' | 'removed';

export const COIN_LABELS = {
  ny: 'საახალწლო კალენდარი',
  level: 'ლეველის ჯილდო',
  seal: 'არისტოკრატის ბეჭედი',
  daily: 'ყოველდღიური საჩუქარი',
  invite: 'მოწვევის ბონუსი',
  admin: 'ადმინის გაცემა',
  purchase: 'ნაყიდი ქოინები',
  profile: 'პროფილის შევსების ბონუსი',
  weekly: 'კვირის ლიდერბორდი',
  king: 'თამაშების მეფე',
  clan: 'კლანების ლიგა',
  logic_exam: 'ლოგიკის გამოცდა',
  logic: 'ლოგიკის აკადემია',
  candy: 'კანფეტის გადაცვლა',
  candy_season: 'ტკბილეულის სეზონის პრიზი',
  other: 'სხვა (აღწერის გარეშე)',
  live_in: 'ეთერის საჩუქრები (გადაცემა)',
  refund: 'დაბრუნება',
  gift: 'საჩუქრები',
  shop: 'მაღაზია',
  perk: 'უპირატესობები',
  merge: 'Merge Evolution',
  spent_other: 'სხვა ხარჯი',
  removed: 'ადმინმა ჩამოაჭრა',
} as const;
export type CoinSource = keyof typeof COIN_LABELS;

export interface LedgerFacts {
  id: string; type: string; amount: number; description: string;
  /** Written by another person (an owner's grant or deduction), not by the server or by the player's own action. */
  admin: boolean;
}

export function classifyCoin(r: LedgerFacts): { source: CoinSource; flow: CoinFlow; label: string } {
  const out = (source: CoinSource, flow: CoinFlow) => ({ source, flow, label: COIN_LABELS[source] });
  const d = r.description;
  if (r.amount < 0) {
    if (r.admin) return out('removed', 'removed');
    if (r.type === 'gift_sent') return out('gift', 'spent');
    if (d.startsWith('Purchased cosmetic')) return out('shop', 'spent');
    if (d.startsWith('Perk:')) return out('perk', 'spent');
    if (d.startsWith('Merge Evolution')) return out('merge', 'spent');
    return out('spent_other', 'spent');
  }
  // first, whatever was typed as the reason
  if (r.admin) return out('admin', 'made');
  if (r.type === 'refund') return out('refund', 'back');
  if (r.type === 'gift_received') return out('live_in', 'transfer');
  if (r.id.startsWith('ag_seal_')) return out('seal', 'made');
  if (r.id.startsWith('lvl_')) return out('level', 'made');
  if (r.id.startsWith('nyc_')) return out('ny', 'made');
  if (r.type === 'daily_reward') return out('daily', 'made');
  const by: Array<[string, CoinSource]> = [
    ['Referral bonus', 'invite'], ['Purchase ', 'purchase'], ['Profile completion bonus', 'profile'],
    ['Weekly leaderboard', 'weekly'], ['King of Games', 'king'], ['Clan League', 'clan'],
    ['ლოგიკის გამოცდა', 'logic_exam'], ['ლოგიკის აკადემია', 'logic'],
    ['ტკბილეული თუ ხრიკი — კანფეტის', 'candy'], ['ტკბილეული თუ ხრიკი — სეზონის', 'candy_season'],
  ];
  for (const [start, source] of by) if (d.startsWith(start)) return out(source, 'made');
  return out('other', 'made');
}
