export declare const MAX_TEST_ACCOUNTS = 200;
export declare const REACTIONS: readonly ["🔥", "❤️", "😂", "💀", "🤝", "👑"];
export declare function testIds(): Promise<string[]>;
/** Makes accounts up to `total` (at most 200) and returns how many exist now. */
export declare function ensureTestAccounts(total: number): Promise<number>;
/** Removes every test account with everything it did. */
export declare function removeTestAccounts(): Promise<number>;
/** `count` test accounts that have not reacted to the post yet each react with `emoji`. */
export declare function crowdReact(postId: string, count: number, emoji: string): Promise<{
    done: number;
    reactions: Record<string, number>;
}>;
/** `count` test accounts that have not commented on the post yet each write `text` (the owner's own words). */
export declare function crowdComment(postId: string, count: number, text: string): Promise<{
    done: number;
    comments: number;
}>;
export interface CrowdPost {
    id: string;
    text: string;
    author: string;
    reactions: number;
    comments: number;
    createdAt: number;
}
export declare function recentPosts(limit?: number): Promise<CrowdPost[]>;
export interface CrowdPerson {
    id: string;
    username: string;
    avatarUrl: string | null;
    avatar: string;
    testFollowers: number;
}
/** A player by (part of) the name, for the owner to pick — the test accounts themselves are left out. */
export declare function findPeople(query: string): Promise<CrowdPerson[]>;
/** `count` test accounts that do not follow `targetId` yet follow them. Nobody is notified. */
export declare function crowdFollow(targetId: string, count: number): Promise<{
    done: number;
    testFollowers: number;
}>;
/** Every test account stops following `targetId`. */
export declare function crowdUnfollow(targetId: string): Promise<{
    removed: number;
}>;
//# sourceMappingURL=testCrowd.d.ts.map