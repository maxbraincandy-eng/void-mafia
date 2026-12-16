export declare const AI_ATTEMPTS = 3;
export declare const AI_BACKOFF_MS = 1000;
export declare const aiModel: () => string;
export type AiProvider = 'anthropic' | 'groq' | 'gemini' | 'openai' | 'openrouter';
/** The chain, best first, and the environment variable each one reads. */
export declare const AI_PROVIDERS: ReadonlyArray<{
    id: AiProvider;
    env: string;
}>;
export type AiKeys = Partial<Record<AiProvider, string>>;
/** The providers that have a key, in the order they are tried. */
export declare const aiProviders: (keys?: AiKeys) => AiProvider[];
export declare const aiAvailable: () => boolean;
export interface StoryInput {
    players: Array<{
        name: string;
        role: string;
        expelledOnDay: number | null;
        wasPossessedWhenExpelled: boolean | null;
        possessedAtNights: number[];
    }>;
    nights: Array<Record<string, unknown>>;
    days: Array<Record<string, unknown>>;
    demonTrails: string[][];
    winner: string;
    winners: string[];
}
export interface AiDeps {
    system?: string;
    userIntro?: string;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    apiKey?: string;
    keys?: AiKeys;
    backoffMs?: number;
    log?: (m: string) => void;
}
/** The model's answer -> a story, or null if it is not strict JSON with a sensible Georgian text of 3-8 sentences. */
export declare function parseStory(raw: string): string | null;
/**
 * The story, or null (no key, errors after the attempts of every provider, or answers that are not valid). Never throws.
 * `deps.keys` (tests) replaces the environment; `deps.apiKey` is the Anthropic key alone (the provider is then the only one).
 */
export declare function generateStory(input: StoryInput | object, deps?: AiDeps): Promise<string | null>;
//# sourceMappingURL=oneAi.d.ts.map