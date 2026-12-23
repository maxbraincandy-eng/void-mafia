/**
 * What the profile page and other players' profile cards need beyond the public profile: level and XP as of now
 * (the client's copy is from sign-in), the standing in the all-games ranking, the favourite gifts, how often you two
 * have played together and, for yourself, today's free coins.
 */
import { sql } from '../db.js';
import { AURA_TIERS, auraFor, levelProgress } from './legacyService.js';
import { getKingStanding } from './kingStats.js';
import { dailyRewardState } from './coinService.js';
import { getPinnedGifts } from './giftService.js';
import { playedTogether } from './playLog.js';
export async function getProfileSummary(profileId, viewerId) {
    const [p] = await sql `SELECT xp, level FROM players WHERE id = ${profileId}`;
    if (!p)
        return null;
    const xp = Number(p.xp ?? 0);
    const prog = levelProgress(xp);
    // The stored level is what the rest of the app shows; it is never below what the XP says.
    const level = Math.max(prog.level, Number(p.level ?? 1));
    const tier = auraFor(level);
    const t = AURA_TIERS.find(a => a.tier === tier);
    const [king, favorites, together, daily] = await Promise.all([
        getKingStanding(profileId),
        getPinnedGifts(profileId, viewerId),
        viewerId && viewerId !== profileId ? playedTogether(viewerId, profileId) : Promise.resolve(null),
        viewerId === profileId ? dailyRewardState(profileId) : Promise.resolve(null),
    ]);
    return { profileId, xp, ...prog, level, aura: t ? { tier: t.tier, label: t.label, color: t.color } : null, king, favorites, together, daily };
}
//# sourceMappingURL=profileSummary.js.map