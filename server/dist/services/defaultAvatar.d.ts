/**
 * A player who has not uploaded a picture gets one of the Void portraits (client/public/avatars/void-NN.webp).
 * The database does it, so every way an account is made or a photo is removed is covered, and an uploaded picture
 * is never looked at: the trigger only fills an empty `avatar_url`. Which portrait follows from the player's id —
 * spread evenly, and the same one comes back if a photo is uploaded and later removed.
 */
export declare const DEFAULT_AVATARS = 11;
export declare const DEFAULT_AVATAR_PREFIX = "/avatars/void-";
export declare const isDefaultAvatar: (url: string | null | undefined) => boolean;
export declare function ensureDefaultAvatars(): Promise<number>;
/** Every account, for the start-up log: how many show their own picture and how many one of ours. */
export declare function avatarCounts(): Promise<{
    total: number;
    own: number;
    portraits: number;
}>;
//# sourceMappingURL=defaultAvatar.d.ts.map