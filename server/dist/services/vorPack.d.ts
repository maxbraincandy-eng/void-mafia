export interface VorCard {
    word: string;
    meaning: string;
}
export declare const VOR_LIMITS: {
    /** Most cards in one import. */
    readonly entries: 2000;
    /** Longest word / meaning, after cleaning. */
    readonly word: 60;
    readonly meaning: 200;
    /** A pack that REPLACES the default must have at least this many cards, or the deck would run dry at once. */
    readonly minReplace: 10;
    /** The pasted text, in characters — 2000 cards at their longest is about 540k. */
    readonly raw: 700000;
    /** The most a room may hold once an import is ADDED to the default. */
    readonly total: 2600;
};
/** The built-in pack as cards. A fresh array each call: a room owns its copy. */
export declare function defaultVorCards(): VorCard[];
/** Markup, entities and control characters out; whitespace collapsed. */
export declare function cleanText(v: string): string;
export declare function isCrude(text: string): boolean;
export type VorImport = {
    ok: true;
    cards: VorCard[];
    duplicates: number;
} | {
    ok: false;
    error: string;
};
/** Parse and check pasted JSON: `[{"word":"…","meaning":"…"}, …]`. All or nothing, with the first problem named. */
export declare function parseVorImport(raw: unknown, mode?: 'replace' | 'add'): VorImport;
/** The whole pool once, as shuffled indices. */
export declare function shuffledDeck(n: number, rnd?: () => number): number[];
//# sourceMappingURL=vorPack.d.ts.map