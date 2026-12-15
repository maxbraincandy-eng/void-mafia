/**
 * ნდობა თუ ღალატი — the rules, and nothing else: who meets whom, what is in the pot, and what each pair takes home.
 *
 * Every round the room is paired off (an odd one out rests, in turn). Each pair has a pot. They talk, and then each
 * chooses in secret: 🤝 split or 🗡 steal.
 *   both split  → each takes half the pot
 *   one steals  → the thief takes the whole pot, the trusting one nothing
 *   both steal  → nobody takes anything
 * The pot grows from round to round, and the last round is worth double. Most points at the end wins.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */
export declare const ENGINE = 1;
export type Choice = 'split' | 'steal';
export interface TrustSettings {
    /** How many rounds. */
    rounds: 5 | 7 | 10;
    /** Seconds to talk before the choice. */
    talk: 20 | 30 | 45;
    /** Whether everybody's record of trust (how often they split) is shown during the game. */
    reputation: boolean;
}
export declare const DEFAULT_SETTINGS: TrustSettings;
export declare function cleanSettings(input: unknown, base?: TrustSettings): TrustSettings;
/** The pot of a round (1-based): 4, 6, 8, … and the last round is worth double. */
export declare function potOf(round: number, rounds: number): number;
/** What a pair takes home. */
export declare function payoff(a: Choice, b: Choice, pot: number): [number, number];
/**
 * The pairs of every round, by the circle method: in n−1 rounds (n even) everybody meets everybody once; then it goes
 * round again. With an odd number a "rest" seat is added, and whoever meets it rests that round.
 */
export declare function schedule(players: string[], rounds: number): Array<{
    pairs: Array<[string, string]>;
    rest: string | null;
}>;
export interface Tally {
    points: number;
    splits: number;
    steals: number;
    betrayed: number;
    betrayals: number;
    rests: number;
}
export declare const emptyTally: () => Tally;
/** One pair's round, added to both tallies. Returns what each took. */
export declare function settle(ta: Tally, tb: Tally, a: Choice, b: Choice, pot: number): [number, number];
/** How often someone has trusted (split), as a whole percentage; null before their first choice. */
export declare function trustRate(t: Tally): number | null;
/** The final places: most points first; on a tie, more trust first; still a tie, the same place. */
export declare function ranking(tallies: Record<string, Tally>): Array<{
    id: string;
    place: number;
}>;
/** How a bot plays: believes in people, answers in kind, or takes. */
export type Persona = 'trusting' | 'tit' | 'treacherous';
export declare const PERSONAS: readonly Persona[];
/**
 * A bot's choice. It sees only the round number and what its LAST partner did to it (null before the first round) —
 * never the choice its partner is making now.
 */
export declare function botChoice(persona: Persona, round: number, rounds: number, lastTheirs: Choice | null, rnd: () => number): Choice;
//# sourceMappingURL=trustCore.d.ts.map