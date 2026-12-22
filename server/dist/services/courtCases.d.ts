/**
 * «სასამართლო» — the case files. Every case is self-contained: the story everybody reads, the evidence of both sides (defence card
 * N answers prosecution card N), the witness, the punishments that fit the offence and what a bot says. All invented and harmless.
 */
/** A card: what is shown to the court, and the private line under it — „რას ამტკიცებს“. */
export interface Evidence {
    text: string;
    hint: string;
}
export interface CaseFile {
    title: string;
    /** Who, where, when and what happened. */
    story: string;
    facts: string[];
    prosecution: Evidence[];
    defense: Evidence[];
    /** `saw` is what he knows; `pro` / `anti` — the secret leaning he is told to follow. */
    witness: {
        name: string;
        saw: string;
        pro: string;
        anti: string;
    };
    /** For a guilty defendant. */
    punishments: string[];
    /** For the prosecutor, when the defendant is acquitted. */
    apology: string;
    /** Talking points: each is shown only to its own role. */
    talk: {
        prosecution: string[];
        defense: string[];
        jury: string[];
    };
    /** The question each side may put to the witness. */
    ask: {
        prosecution: string;
        defense: string;
    };
    bot: {
        accuse: string;
        defend: string;
        last: string;
    };
}
export declare const CASES: CaseFile[];
//# sourceMappingURL=courtCases.d.ts.map