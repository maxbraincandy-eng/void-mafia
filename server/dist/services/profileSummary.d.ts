import { type AuraTier } from './legacyService.js';
import { getKingStanding } from './kingStats.js';
import { dailyRewardState } from './coinService.js';
import { type UserGiftDTO } from './giftService.js';
import { type PlayedTogether } from './playLog.js';
export interface ProfileSummary {
    profileId: string;
    xp: number;
    level: number;
    xpIntoLevel: number;
    xpForLevel: number;
    xpToNextLevel: number;
    atMaxLevel: boolean;
    aura: {
        tier: AuraTier;
        label: string;
        color: string;
    } | null;
    king: Awaited<ReturnType<typeof getKingStanding>>;
    favorites: UserGiftDTO[];
    /** Only for a signed-in viewer looking at somebody else: the games the two of you finished. */
    together: PlayedTogether | null;
    /** Only for yourself. */
    daily: Awaited<ReturnType<typeof dailyRewardState>> | null;
}
export declare function getProfileSummary(profileId: string, viewerId: string | null): Promise<ProfileSummary | null>;
//# sourceMappingURL=profileSummary.d.ts.map