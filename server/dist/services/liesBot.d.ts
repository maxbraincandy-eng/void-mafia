/** A lie that has not been used yet at this table this round (the others' bluffs are not visible to it, so only its own tries). */
export declare function botBluff(category: string | null, tried: string[], rnd: () => number): string;
/** A random option that is not its own lie. Null when there is none. */
export declare function botGuess(options: Array<{
    id: string;
    mine: boolean;
}>, rnd: () => number): string | null;
//# sourceMappingURL=liesBot.d.ts.map