/**
 * «არისტოკრატები და გლეხები» — the word pools. Playful village talk; nothing about real people, nothing humiliating.
 */
/** A spoken phrase. The id is stable for ever: a recording of it is a file named `<id>` (client components/ag/agAudio.ts). */
export interface Phrase {
    id: string;
    text: string;
}
export declare const SHOUTS: readonly Phrase[];
export declare const REPLIES: readonly Phrase[];
/** What the lord performs, by voice, after wronging an honest peasant (or after a rebellion). */
export declare const CHALLENGES: string[];
/** A secret task: said or done at the table without being noticed. */
export declare const TASKS: string[];
/** «ბატონის ახირება»: one rule a season, caught by the lords. */
export declare const WHIMS: string[];
export declare const TOAST_WORDS: string[];
export declare const SHAIRI_THEMES: string[];
export declare const ANIMALS: string[];
export declare const EXCUSE_HINTS: string[];
export type TraitId = 'strong' | 'sleepy' | 'quick' | 'lucky' | 'sneaky' | 'watchful' | 'stubborn' | 'light';
export declare const TRAITS: Record<TraitId, {
    name: string;
    effect: string;
}>;
/** Effects the owner may also record over. */
export declare const SFX: readonly Phrase[];
export declare const BOT_PITCH: string[];
export declare const BOT_EXCUSE: string[];
export declare const BOT_SHAIRI: string[];
export declare const BOT_TOAST: (words: readonly string[]) => string;
export declare const BOT_SOUND: Record<string, string>;
export declare const BOT_CHALLENGE: string[];
export declare const BOT_REPORT: (n: number) => string;
//# sourceMappingURL=agPhrases.d.ts.map