/**
 * თოკო და ქაშაყუნები — the names of things. Fish and rubbish, so that the rules, the pictures, the
 * words and the save can all refer to them by one spelling.
 */

export const FISH_IDS = ['small', 'common', 'shiny', 'stingy', 'sleepy', 'old', 'golden'] as const;
export type FishId = typeof FISH_IDS[number];

/** What comes up on the hook that is not a fish. */
export const JUNK_IDS = ['shoe', 'bottle', 'branch'] as const;
export type JunkId = typeof JUNK_IDS[number];

export const isFishId = (v: unknown): v is FishId => typeof v === 'string' && (FISH_IDS as readonly string[]).includes(v);
export const isJunkId = (v: unknown): v is JunkId => typeof v === 'string' && (JUNK_IDS as readonly string[]).includes(v);
