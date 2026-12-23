/**
 * One-time repair of feed bans that came out 1000 times too long: until v841 the moderation panel's button sent
 * milliseconds where the server expects seconds („1 hour“ was 41 days).
 *
 * Which rows: issued before the fix went live, timed (not permanent), and longer than 30 days. The only other way to
 * make a feed ban (report handling) refuses anything over 30 days, so a correct ban cannot match. The old end is kept
 * in `expires_before_fix`, and a repaired row is never touched again.
 */
export declare const FIXED_SINCE: number;
export declare function repairInflatedCommunityBans(now?: number): Promise<{
    fixed: number;
    ended: number;
}>;
//# sourceMappingURL=communityBanFix.d.ts.map