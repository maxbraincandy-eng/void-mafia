/** Pure @mention parsing. Token format: @[Display Name](profileId). Mirrored in client/src/utils/mentions.ts. */
export declare const MENTION_TOKEN_RE: RegExp;
export declare const LEGACY_MENTION_RE: RegExp;
export declare const MAX_MENTIONS = 8;
/** Replace tokens with `@Name` for plain-text contexts. */
export declare function mentionsToPlain(text: string): string;
export declare function extractMentionIds(text: string): string[];
/** Legacy plain `@name` (tokens are stripped first so their names are not re-read). */
export declare function extractLegacyNames(text: string): string[];
export declare function sanitizeMentionName(name: string): string;
//# sourceMappingURL=mentionCore.d.ts.map