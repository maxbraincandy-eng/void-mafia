/** One canonical form: lower case (Mtavruli too), Latin letters, digits and single spaces. */
export declare function canon(text: string): string;
/** Edits between two words; two neighbouring letters swapped count as one. */
export declare function distance(a: string, b: string): number;
export declare const allowedTypos: (len: number) => number;
/**
 * `accepted` — the answer and its variants (a surname alone counts only when it is listed there).
 * `others` — the answers and variants of every other puzzle.
 */
export declare function matches(guess: string, accepted: string[], others?: string[]): boolean;
//# sourceMappingURL=decodeAnswer.d.ts.map