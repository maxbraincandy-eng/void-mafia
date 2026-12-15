/**
 * ბუნკერი — every player-facing sentence the SERVER can say (errors, the table's event log, the AI prompts), in one place.
 * The client's own texts are in client/src/components/bunker/bnkStrings.ts (two packages, so exactly two string files).
 */
import type { Cat, SpecialKind } from './bnkCore.js';
export declare const CAT_NAME: Record<Cat, string>;
export declare const SPECIAL_NAME: Record<SpecialKind, string>;
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    hostOnlySettings: string;
    started: string;
    hostOnlyStart: string;
    minPlayers: (n: number) => string;
    offline: string;
    notNow: string;
    notYou: string;
    badCard: string;
    already: string;
    badVote: string;
    noSpecial: string;
    specialOff: string;
    specialNotNow: string;
    badTarget: string;
    noEffect: string;
    noAgain: string;
    closed: string;
    stale: string;
    botMissing: string;
    ghostOnly: string;
};
/** The public log of the table (who used what, who revealed what). Names are never declined: nominative, then a colon or a dash. */
export declare const L: {
    revealed: (n: string, cat: Cat, text: string) => string;
    used: (n: string, k: SpecialKind) => string;
    forced: (n: string, by: string, cat: Cat) => string;
    swapped: (n: string) => string;
    healthSwap: (a: string, b: string) => string;
    cancelled: string;
    carry: (n: number) => string;
    tie: string;
    random: string;
    extra: (k: number) => string;
    out: (n: string) => string;
    none: string;
};
/**
 * The AI: the model is told what to write and must answer with strict JSON only. Both prompts are Georgian, and the
 * reply is validated by bnkCore.parseScenario / parseEpilogue (anything else is a failure, then a retry, then the fallback).
 */
export declare const AI: {
    setupSystem: string;
    setupUser: string;
    epilogueSystem: string;
    epilogueIntro: string;
};
/** The fallback epilogue, from the rules, when the AI is not there. */
export declare const FALLBACK: {
    intro: (years: number) => string;
    survived: string;
    partly: string;
    failed: string;
    noMedicSick: string;
    noFood: string;
    noFixer: string;
    noKids: string;
    manySick: string;
    gone: (n: string) => string;
};
//# sourceMappingURL=bnkStrings.d.ts.map