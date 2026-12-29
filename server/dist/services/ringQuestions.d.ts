/**
 * «ბეჭედი»: the questions. Each one is the END of «გადაეცი ბეჭედი იმას, ვინც …» (the screens write the prefix), so it
 * starts with no «ვინც» and its subject must be the one «ვინც» can carry: never a verb whose person stands in the dative
 * (უყვარს, აქვს, შეუძლია …, those need «ვისაც»). Teasing is fine; nothing sexual, nothing about origin, faith,
 * disability or illness. ringQuestions.test.ts holds these lines.
 */
export declare const RING_CATS: readonly ["fun", "mafia", "character", "habits", "future", "spicy", "nice"];
export type RingCat = typeof RING_CATS[number];
export declare const RING_QUESTIONS: Record<RingCat, string[]>;
//# sourceMappingURL=ringQuestions.d.ts.map