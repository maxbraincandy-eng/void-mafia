import { type Scenario, type Epilogue } from './bnkCore.js';
export declare const AI_ATTEMPTS = 3;
export declare const AI_BACKOFF_MS = 1000;
export declare const aiModel: () => string;
export declare const aiAvailable: () => boolean;
export interface AiDeps {
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    apiKey?: string;
    backoffMs?: number;
    timeoutMs?: number;
}
export declare const generateScenario: (deps?: AiDeps) => Promise<Scenario | null>;
export interface EpilogueInput {
    catastrophe: {
        title: string;
        description: string;
        outside: string;
    };
    years: number;
    bunker: Scenario['bunker'];
    capacity: number;
    survivors: Array<{
        name: string;
        cards: Record<string, string>;
    }>;
    eliminated: Array<{
        name: string;
        round: number;
        cards: Record<string, string>;
    }>;
}
export declare const generateEpilogue: (input: EpilogueInput, deps?: AiDeps) => Promise<Epilogue | null>;
//# sourceMappingURL=bnkAi.d.ts.map