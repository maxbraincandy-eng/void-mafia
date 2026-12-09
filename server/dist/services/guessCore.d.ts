/**
 * გამოიცანი მოთამაშე — the rules, and nothing else: the host's settings, the points, the names and the teams.
 *
 * Played as Alias is: two teams; on a team's turn one of them (the describer, in turn) sees a name from the community's
 * list and explains it out loud in the room's voice, and the team shouts. The describer marks each name: ✓ guessed
 * (+1) or → skipped (−1, if the host said so; never below nothing). When the time runs out the last name is for
 * everybody: the describer says which team got it.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */
export declare const ENGINE = 2;
export type GuessSource = 'all' | 'famous' | 'room';
export interface GuessSettings {
    /** Points to win. */
    target: 15 | 20 | 30;
    /** Seconds a turn lasts. */
    turn: 45 | 60 | 90;
    /** Whose names come up: the whole list, only the strongest ("the famous"), or the list and the people in the room. */
    source: GuessSource;
    /** Whether the last name of a turn is for everybody (whichever team shouts it first). */
    lastName: boolean;
    /** Whether a skip costs a point. */
    skipPenalty: boolean;
}
export declare const DEFAULT_SETTINGS: GuessSettings;
export declare function cleanSettings(input: unknown, base?: GuessSettings): GuessSettings;
/** The strongest on the list, for "the famous": a strength of this or more. */
export declare const FAMOUS_FROM = 7;
/** A name's letters and digits, lowercased. */
export declare function letters(s: string): string;
/** A mark of a name: +1 guessed; a skip −1 if the host said so (the score never below nothing). */
export declare function applyMark(score: number, got: boolean, skipPenalty: boolean): number;
/** The names a match draws from. */
export declare function namesFor(pool: Array<{
    name: string;
    strength: number;
}>, source: GuessSource, roomNames: string[]): string[];
/** Two teams from the people in the room: as they chose, the rest filled in to even them out. */
export declare function balanceTeams(ids: string[], chosen: Record<string, 'red' | 'blue' | undefined>, shuffle: <T>(a: T[]) => T[]): Record<string, 'red' | 'blue'>;
//# sourceMappingURL=guessCore.d.ts.map