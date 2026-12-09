/**
 * გამოიცანი მოთამაშე — the rules, and nothing else: the host's settings, what a clue may be, when a guess is right, and
 * what it is worth.
 *
 * Two teams. On a team's turn one of them (the describer, in turn) sees a name from the community's list and gets their
 * team to say it: with a clue of two words (or one word, or only emoji), or by talking in the room's voice. A name
 * guessed on the first clue is worth 3, on the second 2, on the third 1 (talking: 1 each). A name given up on goes to the
 * other team for a moment: one guess each, and a right one steals a point.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */
export declare const ENGINE = 1;
export type GuessMode = 'words2' | 'words1' | 'emoji' | 'voice';
export type GuessSource = 'all' | 'famous' | 'room';
export interface GuessSettings {
    mode: GuessMode;
    /** Points to win. */
    target: 15 | 20 | 30;
    /** Seconds a turn lasts. */
    turn: 45 | 60 | 90;
    /** Whose names come up: the whole list, only the strongest ("the famous"), or the list and the people in the room. */
    source: GuessSource;
    /** Whether the other team may steal a name given up on. */
    steal: boolean;
    /** Whether giving up on a name costs a point. */
    skipPenalty: boolean;
}
export declare const DEFAULT_SETTINGS: GuessSettings;
export declare function cleanSettings(input: unknown, base?: GuessSettings): GuessSettings;
/** The strongest on the list, for "the famous": a strength of this or more. */
export declare const FAMOUS_FROM = 7;
/** At most this many clues for one name. */
export declare const MAX_CLUES = 3;
/** After the last clue, this many wrong guesses and the name is given up on. */
export declare const WRONG_AFTER_LAST = 3;
/** A name's letters and digits, lowercased: how a guess and a clue are compared with it. */
export declare function letters(s: string): string;
/** Whether a clue may be given for this name in this mode; and the clue, tidied. */
export declare function checkClue(raw: unknown, name: string, mode: GuessMode): {
    ok: true;
    clue: string;
} | {
    ok: false;
    error: string;
};
/** Whether a guess is the name: exactly, or the same letters and digits (an emoji, a dash or a capital do not matter). */
export declare function isRight(guess: unknown, name: string): boolean;
/** What a name is worth when guessed after `clues` clues (talking: always 1). */
export declare function pointsFor(mode: GuessMode, clues: number): number;
/** The names a match draws from. */
export declare function namesFor(pool: Array<{
    name: string;
    strength: number;
}>, source: GuessSource, roomNames: string[]): string[];
/** Two teams from the people in the room: as they chose, the rest filled in to even them out. */
export declare function balanceTeams(ids: string[], chosen: Record<string, 'red' | 'blue' | undefined>, shuffle: <T>(a: T[]) => T[]): Record<string, 'red' | 'blue'>;
//# sourceMappingURL=guessCore.d.ts.map