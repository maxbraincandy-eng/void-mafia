import { aiAvailable, aiProviders, type AiDeps } from './oneAi.js';
export { aiAvailable, aiProviders };
export interface RecapInput {
    players: Array<{
        name: string;
        role: string;
        expelledOnDay: number | null;
    }>;
    nights: Array<Record<string, unknown>>;
    days: Array<Record<string, unknown>>;
    winner: string;
    winners: string[];
}
/** The recap, or null (no key, errors after the attempts of every provider, or answers that are not valid). Never throws. */
export declare const generateRecap: (input: RecapInput, deps?: AiDeps) => Promise<string | null>;
//# sourceMappingURL=gspAi.d.ts.map