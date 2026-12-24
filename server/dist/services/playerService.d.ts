import { PlayerProfile, PlayerProfilePublic, ModeratorLevel, BanRecord, MuteRecord, Warning, PlayerCosmetics } from '../types/index.js';
export declare function getModPermissions(level: ModeratorLevel | null): string[];
export declare function getPlayerByFriendCode(code: string): Promise<PlayerProfile | null>;
export declare function setGrantedModLevel(uid: string, level: ModeratorLevel | null): Promise<void>;
export declare function registerWithEmail(email: string, password: string, username: string): Promise<PlayerProfile>;
export declare function authenticateWithEmail(email: string, password: string): Promise<PlayerProfile>;
export declare function getOrCreatePlayer(uid: string, username: string): Promise<PlayerProfile>;
export declare function getPlayer(uid: string): Promise<PlayerProfile | null>;
export declare function getPlayerByPublicId(publicId: number): Promise<PlayerProfile | null>;
export declare function getAllPlayers(): Promise<PlayerProfile[]>;
export declare function incrementSpaceKnockouts(profileId: string): Promise<void>;
export interface KnockoutLeader {
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    publicId: number | null;
    knockouts: number;
}
export declare function getKnockoutLeaderboard(): Promise<KnockoutLeader[]>;
export declare function getWinsLeaderboard(): Promise<KnockoutLeader[]>;
export declare function getLevelLeaderboard(): Promise<KnockoutLeader[]>;
export declare function getLeaderboard(): Promise<PlayerProfilePublic[]>;
export declare function getPlayersFast(): Promise<PlayerProfilePublic[]>;
export declare function toPublicProfile(p: PlayerProfile): PlayerProfilePublic;
export declare function addGameResult(uid: string, won: boolean): Promise<void>;
export declare function getActiveBan(uid: string): Promise<BanRecord | null>;
export declare function setBan(uid: string, record: BanRecord): Promise<void>;
export declare function clearBan(uid: string): Promise<void>;
export declare function getActiveMute(uid: string): Promise<MuteRecord | null>;
export declare function setMute(uid: string, record: MuteRecord): Promise<void>;
export declare function clearMute(uid: string): Promise<void>;
export declare function getWarnings(uid: string): Promise<Warning[]>;
export declare function addWarning(uid: string, warning: Warning): Promise<void>;
export declare function findSocketByProfile(io: import('socket.io').Server, profileId: string): import('socket.io').Socket | null;
export declare const MAX_LEVEL = 100;
export declare const LEVEL_THRESHOLDS: readonly number[];
export declare function getLevel(xp: number): number;
export declare function addXP(profileId: string, amount: number): Promise<{
    newXP: number;
    newLevel: number;
    leveledUp: boolean;
}>;
export declare function getCosmetics(profileId: string): Promise<PlayerCosmetics>;
/**
 * Profile ids that carry a verification badge — the game's owners.
 *
 * This is a tiny, near-static set, so it is fetched as a whole list ONCE and
 * cached rather than looked up per name. The alternative (a batch lookup beside
 * name colours) would run a query every time a feed page renders, to answer a
 * question whose answer changes about once a year.
 */
export type VerifiedTier = 'owner' | 'vip';
/**
 * profileId → tier. Owners outrank a granted badge, so if someone is both they
 * show gold: the higher claim wins rather than whichever row came back last.
 */
export declare function getVerifiedMap(): Promise<Record<string, VerifiedTier>>;
/** Grant or remove the blue (vip) badge. Owners are unaffected — their gold
 *  comes from their role and is not something to hand out or take back here. */
export declare function setVerifiedTier(targetId: string, tier: VerifiedTier | null): Promise<void>;
/** Everyone currently carrying a badge, for the moderation panel's list. */
export declare function listVerified(): Promise<Array<{
    id: string;
    username: string;
    avatarUrl: string | null;
    tier: VerifiedTier;
}>>;
/** Drop the cache so a just-promoted owner is badged without waiting out the TTL. */
export declare function invalidateVerifiedCache(): void;
export declare function getNameColors(profileIds: string[]): Promise<Record<string, string>>;
/**
 * The only staff signal that ever leaves the server for name painting: 'admin'
 * and 'owner' map to themselves, everything else (moderator, senior_moderator,
 * none, junk) maps to null so it is never sent.
 */
export declare function shapeStaffFlag(level: unknown): 'admin' | 'owner' | 'sr' | null;
/**
 * Batch name styling: equipped colour ids plus the admin/owner flag, in one
 * query. `staff` only lists admins and owners.
 */
export declare const OWNER_SHINES: readonly ["white", "blue", "gold", "wine", "lilac", "plum"];
export type OwnerShine = typeof OWNER_SHINES[number];
/** Only an owner's name moves, and only in one of the offered colours. */
export declare function shapeShine(level: unknown, shine: unknown): OwnerShine | null;
/** An owner picks their own name's look (null: back to green). Refused for everyone else by the row itself. */
export declare function setOwnerShine(profileId: string, shine: unknown): Promise<OwnerShine | null>;
export declare function getNameStyles(profileIds: string[]): Promise<{
    colors: Record<string, string>;
    staff: Record<string, 'admin' | 'owner' | 'sr'>;
    shine: Record<string, OwnerShine>;
}>;
export declare function equipCosmetic(profileId: string, type: 'name_color' | 'frame' | 'title' | 'role_skin' | 'wallpaper' | 'border', itemId: string | null): Promise<PlayerCosmetics>;
export declare function grantStarterCosmetics(profileId: string): Promise<void>;
/**
 * Unlock one cosmetic item. True when it was new — so the caller can say so —
 * and false when the player already had it, which makes it safe to call at the
 * end of every game.
 */
export declare function grantCosmeticItem(profileId: string, itemId: string): Promise<boolean>;
export declare function checkLevelCosmetics(profileId: string, level: number): Promise<void>;
export declare function updateAvatarUrl(uid: string, url: string | null): Promise<void>;
export declare function updateUsername(uid: string, newName: string): Promise<void>;
//# sourceMappingURL=playerService.d.ts.map