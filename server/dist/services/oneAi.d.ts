export declare const AI_ATTEMPTS = 3;
export declare const AI_BACKOFF_MS = 1000;
export declare const aiModel: () => string;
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
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    apiKey?: string;
    backoffMs?: number;
}
/** The model's answer -> a story, or null if it is not strict JSON with a sensible Georgian text of 3-8 sentences. */
export declare function parseStory(raw: string): string | null;
/** The story, or null (no key, errors after the attempts, or an answer that is not valid). Never throws. */
export declare function generateStory(input: StoryInput, deps?: AiDeps): Promise<string | null>;
//# sourceMappingURL=oneAi.d.ts.map