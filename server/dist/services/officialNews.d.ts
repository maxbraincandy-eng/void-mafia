export declare const NEWS_KINDS: readonly ["news", "tech", "event", "important", "update"];
export type NewsKind = typeof NEWS_KINDS[number];
export declare function cleanKind(raw: unknown): NewsKind | null;
export declare function ensureNewsSchema(): Promise<void>;
export declare function officialIds(): Promise<Set<string>>;
export declare function forgetOfficialIds(): void;
/** An official post: its author is on the list, or it carries a kind. Anonymous posts never are. */
export declare function isOfficialPost(row: any): Promise<boolean>;
/** Adds `official` and `newsKind` to a built post — kept here so the post builder only has to call one function. */
export declare function withOfficial<T extends object>(post: T, row: any): Promise<T & {
    official: boolean;
    newsKind: NewsKind | null;
}>;
/** Gives a new post its kind — only if the author may (an official account or the owner). */
export declare function applyNewsKind(postId: string, authorId: string, raw: unknown): Promise<void>;
export declare function canLabel(playerId: string): Promise<boolean>;
export declare const KIND_PUSH: Record<NewsKind, string>;
export declare function subscribed(playerId: string): Promise<boolean>;
export declare function setSubscribed(playerId: string, on: boolean): Promise<boolean>;
export declare function subscriberIds(): Promise<string[]>;
export interface StripItem {
    id: string;
    kind: NewsKind | null;
    text: string;
    createdAt: number;
    pinned: boolean;
    hasMedia: boolean;
}
/** The latest official posts anybody can see (public, not hidden, not deleted), newest first. */
export declare function latestOfficial(limit?: number, days?: number): Promise<StripItem[]>;
export declare function setOfficial(username: string, on: boolean): Promise<string | null>;
/** A new official post: everybody who asked for it gets a push and a line in their notifications (never the author). */
export declare function announceOfficialPost(post: {
    id: string;
    authorId: string;
    content: string;
    official?: boolean;
    newsKind?: NewsKind | null;
}): Promise<number>;
//# sourceMappingURL=officialNews.d.ts.map