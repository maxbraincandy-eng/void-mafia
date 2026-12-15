import { CommunityLounge, VoidNewsPost, MaxRecommendation, RecommendCategory, DailyThought, CommunityPost, CommunityComment, CommunityEvent, CommunityEventCategory, CommunityNotification, CommunityProfile, CommunityPostV2, CommunityProfileV2, CommunityBadge, CommunitySearchResult, PollResult, PostType, FeedCategory } from '../types/index.js';
export declare function listNews(): Promise<VoidNewsPost[]>;
export declare function createNews(authorId: string, title: string, content: string, pinned: boolean): Promise<VoidNewsPost>;
export declare function deleteNews(id: string): Promise<void>;
export declare function listRecommends(): Promise<MaxRecommendation[]>;
export declare function createRecommend(category: RecommendCategory, title: string, review: string, imageUrl: string | null): Promise<MaxRecommendation>;
export declare function deleteRecommend(id: string): Promise<void>;
export declare function listThoughts(): Promise<DailyThought[]>;
export declare function createThought(content: string, pinned: boolean): Promise<DailyThought>;
export declare function deleteThought(id: string): Promise<void>;
export declare function listFeed(viewerId: string | null, before?: number): Promise<CommunityPost[]>;
export declare function createPost(authorId: string, content: string, imageUrl: string | null): Promise<CommunityPost>;
export declare function deletePost(id: string, requesterId: string, requesterIsMod: boolean): Promise<void>;
export declare function toggleLike(postId: string, playerId: string): Promise<{
    likesCount: number;
    likedByMe: boolean;
}>;
export declare function getComments(postId: string, viewerId?: string): Promise<CommunityComment[]>;
export declare function addComment(postId: string, authorId: string, content: string, opts?: {
    parentId?: string | null;
    gifUrl?: string | null;
}): Promise<CommunityComment>;
/** Toggle ❤️ on a comment. Returns the new state + count. */
export declare function toggleCommentLike(commentId: string, playerId: string): Promise<{
    liked: boolean;
    likes: number;
}>;
export declare function toggleCommentReaction(commentId: string, playerId: string, emoji: string): Promise<{
    added: boolean;
    authorId: string;
    reactions: Record<string, number>;
    myReaction: string | null;
}>;
/**
 * Notify mentioned players (excluding the actor). Supports `@[Name](id)` tokens and legacy `@name`.
 * `oldText` (post edit) suppresses re-notifying people already mentioned there.
 */
export declare function notifyMentions(text: string, actorId: string, actorName: string, context: 'post' | 'comment', opts?: {
    postId?: string;
    oldText?: string;
    actorAvatarUrl?: string | null;
    push?: (targetId: string, n: CommunityNotification) => void;
}): Promise<string[]>;
/** Light autocomplete search for the @ picker (prefix matches first, then substring). */
export declare function searchMentionable(viewerId: string, q: string): Promise<Array<{
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
}>>;
export declare function deleteComment(commentId: string, requesterId: string): Promise<void>;
export declare function reportPost(postId: string, reporterId: string, reason: string): Promise<void>;
export declare function listCommunityReports(): Promise<any[]>;
export declare function resolveCommunityReport(reportId: string, status: string): Promise<void>;
export declare function follow(followerId: string, targetId: string): Promise<void>;
export declare function unfollow(followerId: string, targetId: string): Promise<void>;
export declare function isFollowing(followerId: string, targetId: string): Promise<boolean>;
export declare function getFollowerIds(targetId: string): Promise<string[]>;
export declare function getCommunityProfile(targetId: string, viewerId: string | null): Promise<CommunityProfile>;
export declare function listEvents(viewerId: string | null): Promise<CommunityEvent[]>;
export declare function createEvent(createdBy: string, title: string, description: string, category: CommunityEventCategory, eventAt: number): Promise<CommunityEvent>;
export declare function joinEvent(eventId: string, playerId: string): Promise<void>;
export declare function leaveEvent(eventId: string, playerId: string): Promise<void>;
export declare function createNotification(playerId: string, type: string, title: string, body: string, link: string | null, extra?: {
    actorId?: string;
    actorAvatarUrl?: string | null;
    postId?: string;
}): Promise<CommunityNotification>;
export declare function notifyFollowers(authorId: string, type: string, title: string, body: string, link: string | null): Promise<string[]>;
export declare function notifyAllPlayers(type: string, title: string, body: string, link: string | null): Promise<string[]>;
export declare function listNotifications(playerId: string): Promise<CommunityNotification[]>;
export declare function getUnreadNotificationCount(playerId: string): Promise<number>;
export declare function markNotificationsRead(playerId: string): Promise<void>;
declare function rowToLounge(r: any, listenerCount: number, speakerCount: number): CommunityLounge;
export declare function listLoungeRows(): Promise<any[]>;
export declare function getLoungeRow(id: string): Promise<any | null>;
export { rowToLounge };
export declare function createLounge(ownerId: string, name: string, description: string): Promise<CommunityLounge>;
export declare function deleteLounge(loungeId: string, requesterId: string, isModerator?: boolean): Promise<void>;
export declare function setLoungeLive(loungeId: string, isLive: boolean, lastTopic: string | null): Promise<CommunityLounge>;
export interface CommunityBanRecord {
    id: string;
    reason: string;
    issuedAt: number;
    expiresAt: number;
}
export declare function communityBanPlayer(targetId: string, bannedBy: string, reason: string, durationSeconds: number): Promise<CommunityBanRecord>;
export declare function communityUnbanPlayer(targetId: string): Promise<void>;
export declare function getActiveCommunityBan(targetId: string): Promise<CommunityBanRecord | null>;
export declare function extractHashtags(text: string): string[];
export declare function getPlayerBadges(playerId: string): Promise<CommunityBadge[]>;
export declare function getPrivacySettings(playerId: string): Promise<{
    hideFollowersList: boolean;
    allowFriendRequests: boolean;
    defaultPostVisibility: 'public' | 'friends_only';
    profileMode: 'public' | 'secret';
}>;
export declare function setPrivacySettings(playerId: string, settings: {
    hideFollowersList?: boolean;
    allowFriendRequests?: boolean;
    defaultPostVisibility?: string;
    profileMode?: string;
}): Promise<void>;
export declare function getCommunityProfileV2(targetId: string, viewerId: string): Promise<CommunityProfileV2 | null>;
export declare function generateAnonymousName(playerId: string): string;
export declare function updateCommunityProfile(playerId: string, data: {
    bio?: string;
    coverUrl?: string;
    favoriteRole?: string;
}): Promise<void>;
export declare function assignBadge(playerId: string, badge: CommunityBadge, grantedBy: string): Promise<void>;
export declare function revokeBadge(playerId: string, badge: CommunityBadge): Promise<void>;
export declare function setShowcaseAchievement(playerId: string, slot: number, achievementKey: string): Promise<void>;
export declare function clearShowcaseSlot(playerId: string, slot: number): Promise<void>;
export declare function logCommunityModAction(modId: string, action: string, targetId: string | null, postId: string | null, note: string): Promise<void>;
export declare function getCommunityModLogs(limit?: number): Promise<Array<{
    id: string;
    action: string;
    modId: string;
    targetId: string | null;
    postId: string | null;
    note: string;
    createdAt: number;
}>>;
/**
 * Everything a list of posts needs besides the posts themselves, fetched in one query per kind — not one query per post.
 * A feed of twenty posts used to make well over a hundred round trips (saves, likes, badges, reactions, poll and votes,
 * each once per post), which queued behind the pool and ran past the client's ten-second wait: "Connection slow".
 */
interface PostExtras {
    saved: Set<string>;
    liked: Set<string>;
    badges: Map<string, CommunityBadge[]>;
    reactions: Map<string, Record<string, number>>;
    myReaction: Map<string, string>;
    polls: Map<string, {
        question: string;
        options: string;
        ends_at: number | null;
    }>;
    votes: Map<string, Map<string, number>>;
    myVote: Map<string, string>;
}
/** Many posts at once: the extras in one go, then each post built from them. */
export declare function buildPostsV2(rows: any[], viewerId: string): Promise<CommunityPostV2[]>;
export declare function buildPostV2(row: any, viewerId: string, ex?: PostExtras): Promise<CommunityPostV2>;
export declare function createPostV2(authorId: string, data: {
    postType: PostType;
    content: string;
    imageUrl?: string | null;
    imageUrls?: string[] | null;
    gifUrl?: string | null;
    videoUrl?: string | null;
    audioUrl?: string | null;
    audioFx?: string | null;
    recTitle?: string | null;
    recCategory?: string | null;
    poll?: {
        question: string;
        options: string[];
        endsAt?: number | null;
    } | null;
    visibility?: 'public' | 'friends_only';
    isAnonymous?: boolean;
}): Promise<CommunityPostV2>;
/** Edit a post's text (author only). Re-extracts hashtags and stamps edited_at. */
export declare function editPost(postId: string, requesterId: string, newContent: string): Promise<CommunityPostV2>;
/**
 * Post Boost perk: float one of your own posts to the top of the feed.
 *
 * The perk unit is spent by the caller (socket handler) only after this
 * succeeds, so a boost aimed at someone else's post — or a deleted one — costs
 * nothing. Boosting an already-boosted post extends from the current expiry
 * rather than restarting, so stacking two never loses time.
 */
export declare function boostPost(postId: string, requesterId: string, durationMs: number): Promise<number>;
export declare function listFeedV2(viewerId: string, options: {
    category: FeedCategory;
    before?: number;
    hashtag?: string;
    limit?: number;
}): Promise<CommunityPostV2[]>;
export interface StoryItem {
    id: string;
    imageUrl: string;
    caption: string;
    createdAt: number;
    viewCount?: number;
    tags?: {
        id: string;
        username: string;
    }[];
    musicVideoId?: string;
    musicTitle?: string;
}
export interface StoryGroup {
    authorId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    publicId: number | null;
    stories: StoryItem[];
}
export interface StoryViewer {
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    publicId: number | null;
    viewedAt: number;
    reaction: string | null;
}
export declare function createStory(authorId: string, imageUrl: string, caption: string, tags?: {
    id: string;
    username: string;
}[], musicVideoId?: string, musicTitle?: string): Promise<StoryItem>;
export declare function listActiveStories(viewerId?: string): Promise<StoryGroup[]>;
export declare function recordStoryView(storyId: string, viewerId: string): Promise<void>;
export declare function getStoryViewers(storyId: string, requesterId: string): Promise<StoryViewer[]>;
export declare function deleteStory(id: string, requesterId: string, isMod: boolean): Promise<void>;
export declare const STORY_REACTIONS: readonly ["💜", "🔥", "👍", "⭐", "🤯", "😂"];
export interface StoryReactionResult {
    reactions: Record<string, number>;
    myReaction: string | null;
    /** True when this call added a brand-new reaction (→ notify the owner). */
    added: boolean;
    /** Story owner id (for the notification), null if the story is gone. */
    authorId: string | null;
}
/**
 * Toggle a reaction on a story. One reaction per user (composite PK):
 * same emoji → remove, different → switch, none → add. Returns fresh counts.
 */
export declare function toggleStoryReaction(storyId: string, reactorId: string, reaction: string): Promise<StoryReactionResult>;
export declare function getUnreadStoryReactionCount(playerId: string): Promise<number>;
export declare function markStoryReactionNotificationsRead(playerId: string): Promise<void>;
export declare function getStoryReactions(storyId: string, viewerId?: string): Promise<{
    reactions: Record<string, number>;
    myReaction: string | null;
}>;
export declare function getPostById(postId: string, viewerId: string): Promise<CommunityPostV2 | null>;
export declare function getUserPosts(authorId: string, viewerId: string, options?: {
    before?: number;
    limit?: number;
}): Promise<CommunityPostV2[]>;
export declare function votePoll(postId: string, playerId: string, optionId: string): Promise<PollResult[]>;
export declare function togglePostSave(postId: string, playerId: string): Promise<boolean>;
export declare function getSavedPosts(playerId: string, before?: number): Promise<CommunityPostV2[]>;
export declare function pinPost(postId: string, pin: boolean, modId: string): Promise<void>;
export declare function featurePost(postId: string, feature: boolean, modId: string): Promise<void>;
export declare function hidePost(postId: string, modId: string): Promise<void>;
export declare function listPeopleDirectory(viewerId: string): Promise<CommunityProfileV2[]>;
export declare function getFollowersList(playerId: string, viewerId: string): Promise<CommunityProfileV2[]>;
export declare function getFollowingList(playerId: string, viewerId: string): Promise<CommunityProfileV2[]>;
export declare function searchCommunity(query: string, viewerId: string): Promise<CommunitySearchResult>;
export declare function upsertOnlineSeen(playerId: string): Promise<void>;
export declare function getOnlineMembers(): Promise<Array<{
    playerId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
}>>;
export declare function computeTrending(): Promise<void>;
export declare function recalcReputation(playerId: string): Promise<void>;
export declare function togglePostReaction(postId: string, playerId: string, emoji: string): Promise<{
    emoji: string | null;
    added: boolean;
    authorId: string;
    reactions: Record<string, number>;
    myReaction: string | null;
}>;
export declare function getPostReactions(postId: string, playerId?: string): Promise<{
    reactions: Record<string, number>;
    myReaction: string | null;
}>;
export declare const WEEK_MS: number;
/** Start (ms, UTC) of the Monday-00:00 week that `t` falls in. */
export declare function weekStartMs(t: number): number;
export declare const LEADERBOARD_STORY_POINTS = 5;
export declare const LEADERBOARD_STORY_DAILY_CAP = 5;
export declare const LEADERBOARD_COMMENT_POINTS = 2;
export declare const LEADERBOARD_COMMENT_DAILY_CAP = 25;
/** Weekly leaderboard scored over a FIXED week window (resets every Monday). */
export declare function getWeeklyLeaderboard(startMs?: number, endMs?: number): Promise<Array<{
    playerId: string;
    username: string;
    avatarUrl: string | null;
    score: number;
    rank: number;
}>>;
/** #1, #2, #3, then 100 each for #4–#10. */
export declare const LEADERBOARD_PRIZES: number[];
/**
 * Pay out the most recently COMPLETED week's top 10 (500/400/300, then 100 each) exactly
 * once. Idempotent per week (a settled row guards re-payment) so it's safe to
 * run on every startup and on an hourly timer — it also back-pays a week that
 * was missed while the server was down. `grant` is injected to avoid a circular
 * import with coinService.
 */
export declare function settleWeeklyLeaderboard(grant: (playerId: string, amount: number, description: string) => Promise<void>): Promise<{
    paid: number;
    weekStart: number;
} | null>;
//# sourceMappingURL=communityService.d.ts.map