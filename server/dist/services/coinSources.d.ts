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
export declare const COIN_LABELS: {
    readonly ny: "საახალწლო კალენდარი";
    readonly level: "ლეველის ჯილდო";
    readonly seal: "არისტოკრატის ბეჭედი";
    readonly daily: "ყოველდღიური საჩუქარი";
    readonly invite: "მოწვევის ბონუსი";
    readonly admin: "ადმინის გაცემა";
    readonly purchase: "ნაყიდი ქოინები";
    readonly profile: "პროფილის შევსების ბონუსი";
    readonly weekly: "კვირის ლიდერბორდი";
    readonly king: "თამაშების მეფე";
    readonly clan: "კლანების ლიგა";
    readonly logic_exam: "ლოგიკის გამოცდა";
    readonly logic: "ლოგიკის აკადემია";
    readonly candy: "კანფეტის გადაცვლა";
    readonly candy_season: "ტკბილეულის სეზონის პრიზი";
    readonly other: "სხვა (აღწერის გარეშე)";
    readonly live_in: "ეთერის საჩუქრები (გადაცემა)";
    readonly refund: "დაბრუნება";
    readonly gift: "საჩუქრები";
    readonly shop: "მაღაზია";
    readonly perk: "უპირატესობები";
    readonly merge: "Merge Evolution";
    readonly spent_other: "სხვა ხარჯი";
    readonly removed: "ადმინმა ჩამოაჭრა";
};
export type CoinSource = keyof typeof COIN_LABELS;
export interface LedgerFacts {
    id: string;
    type: string;
    amount: number;
    description: string;
    /** Written by another person (an owner's grant or deduction), not by the server or by the player's own action. */
    admin: boolean;
}
export declare function classifyCoin(r: LedgerFacts): {
    source: CoinSource;
    flow: CoinFlow;
    label: string;
};
//# sourceMappingURL=coinSources.d.ts.map