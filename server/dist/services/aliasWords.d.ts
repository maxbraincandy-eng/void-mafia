export declare const ALIAS_CATEGORIES: readonly ["animals", "food", "home", "clothes", "nature", "people", "jobs", "sport", "transport", "places", "culture", "abstract", "actions"];
export type AliasCategory = (typeof ALIAS_CATEGORIES)[number];
/** 1 მარტივი · 2 საშუალო · 3 რთული */
export declare const ALIAS_DIFFICULTIES: readonly [1, 2, 3];
export type AliasDifficulty = (typeof ALIAS_DIFFICULTIES)[number];
export interface AliasCard {
    word: string;
    category: AliasCategory;
    difficulty: AliasDifficulty;
}
export declare const ALIAS_CARDS: AliasCard[];
export declare const ALIAS_WORDS: string[];
//# sourceMappingURL=aliasWords.d.ts.map