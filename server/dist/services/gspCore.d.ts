export declare const ENGINE = 1;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 12;
export declare const TWO_GOSSIPER_MIN = 7;
/** How many rumors a Gossiper is offered each night. */
export declare const OPTIONS = 4;
export type Role = 'gossiper' | 'villager';
export interface GspSettings {
    gossipers: 1 | 2;
    day: number;
    night: number;
    ai: boolean;
}
export declare const DAY_OPTIONS: number[];
export declare const NIGHT_OPTIONS: number[];
export declare const DEFAULT_SETTINGS: GspSettings;
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export declare const fastMode: () => boolean;
export declare function cleanSettings(input: unknown, cur: GspSettings): GspSettings;
export type SettingsIssue = {
    code: 'two';
    need: number;
} | null;
export declare const settingsIssue: (s: GspSettings, players: number) => SettingsIssue;
export interface RoleCounts {
    gossiper: number;
    villager: number;
}
export declare const roleCounts: (s: GspSettings, players: number) => RoleCounts;
export declare const POOL_SIZE: number;
export declare const templateText: (id: number) => string | null;
/** The finished rumor: the template with the target's name in its hole. */
export declare const renderRumor: (id: number, name: string) => string;
/** What a template must satisfy: `{name}` exactly once, at the start, and none of the forbidden stems. Returns the problems (empty = fine). */
export declare function templateIssues(t: string): string[];
/** `OPTIONS` DISTINCT template ids, drawn at random, avoiding `used` (the ones already offered or posted this game) while enough others are left. */
export declare function drawOptions(used: Set<number>, rnd: () => number, n?: number, pool?: number): number[];
/** Who a Gossiper may choose: alive, not himself, not somebody who switched the privacy off the rumors. */
export declare const validTargets: (gossiper: string, alive: string[], noGossip: ReadonlySet<string>) => string[];
export declare const pickOne: <T>(xs: T[], rnd: () => number) => T | null;
/** How many people one rumor reaches. */
export declare const listenerCount: (aliveNonGossipers: number) => number;
/** `k` distinct random listeners out of the alive non-Gossipers (never a Gossiper; fewer when there are fewer). */
export declare function pickListeners(candidates: string[], k: number, rnd: () => number): string[];
/** `n` distinct seats. */
export declare function pickGossipers(seats: string[], n: number, rnd: () => number): string[];
export interface Round {
    counts: Record<string, number>;
    max: number;
    top: string[];
    expelled: string | null;
    tied: string[];
}
/** `votes`: voter -> the one he voted for. The most votes expels, but only with at least 2 and a plurality. */
export declare function resolveRound(votes: Record<string, string>): Round;
export type Winner = 'villagers' | 'gossipers';
/** Null while the game goes on. Villagers first: with no Gossiper left nothing else counts. */
export declare function judge(aliveCount: number, liveGossipers: number): Winner | null;
//# sourceMappingURL=gspCore.d.ts.map