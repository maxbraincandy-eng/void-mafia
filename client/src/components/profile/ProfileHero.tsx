import { ModBadge } from '@/components/ui/ModBadge';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { useVerifiedTier } from '@/store/verifiedStore';
import { useAuthStore } from '@/store/authStore';
import { getBorderById, getFrameById, getNameColorById, getTitleById, nameColorGlow, OWNER_SHINE } from '@/constants/cosmetics';
import { useOwnerShine } from '@/store/nameColorStore';
import type { ClanMembership, PlayerProfilePublic } from '@/types/index';
import { pinnedOf } from '@/lib/giftLogic';
import { useGiftStore } from '@/store/giftStore';
import { Favorites } from './Favorites';
import { dateKa, itemName } from './logic';
import { levelInfo, RingAvatar, XpLine } from './LevelRing';
import type { ProfileSummary } from './useProfileSummary';

/** First thing on the page: the photo and the name, and the way to change both. */
export function ProfileHero({ profile, summary, clan, onEdit }: {
  profile: PlayerProfilePublic; summary: ProfileSummary | null; clan: ClanMembership | null | undefined; onEdit: () => void;
}) {
  const localAvatar = useAuthStore(s => s.localAvatar);
  const tier = useVerifiedTier(profile.id);
  // Your own favourites come from the collection (changes show at once); the server's copy until it has loaded.
  const collection = useGiftStore(s => s.collection);
  const loaded = useGiftStore(s => s.collectionLoaded);
  const favorites = loaded ? pinnedOf(collection) : summary?.favorites ?? [];
  const info = levelInfo(profile, summary);
  const frame = getFrameById(profile.cosmetics?.equippedFrame ?? null);
  const border = getBorderById(profile.cosmetics?.equippedBorder ?? null);
  const title = getTitleById(profile.cosmetics?.equippedTitle ?? null);
  const shine = useOwnerShine(profile.id);
  const nameColor = getNameColorById(profile.cosmetics?.equippedNameColor ?? null);
  return (
    <section className="pf-card" data-testid="pf-hero" style={{ textAlign: 'center', paddingTop: 20, background: `radial-gradient(120% 70% at 50% 0%, ${info.color}26, transparent 70%), var(--vm-surface-1, rgba(10,6,28,.92))`, borderColor: `${info.color}40` }}>
      <button type="button" onClick={onEdit} aria-label="ფოტოს შეცვლა" className="pf-press" style={{ display: 'block', margin: '0 auto' }}>
        <RingAvatar pid={profile.id} info={info} avatar={profile.avatar} avatarUrl={localAvatar} name={profile.username} size={124} badge={border ? undefined : frame?.badge} frame={border ?? frame}
          corner={<span className="pf-ibtn" aria-hidden style={{ background: 'var(--vm-bg-page, #0a0520)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </span>} />
      </button>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}>
        <span style={{ width: 44, flexShrink: 0 }} aria-hidden />
        <h2 data-testid="pf-name" style={{ margin: 0, minWidth: 0, fontSize: 23, fontWeight: 800, lineHeight: 1.2, overflowWrap: 'anywhere', color: nameColor ?? (profile.isModerator ? 'var(--vm-success, #34e0a1)' : undefined), textShadow: shine ? 'none' : nameColorGlow(nameColor) }}>
          {shine ? <span style={OWNER_SHINE[shine]}>{profile.username}</span> : profile.username}
          {tier && <span style={{ display: 'inline-block', marginLeft: 6, verticalAlign: 'middle' }}><VerifiedBadge size={18} tone={tier === 'owner' ? 'owner' : 'staff'} /></span>}
        </h2>
        <button type="button" className="pf-ibtn" onClick={onEdit} aria-label="სახელის შეცვლა" style={{ background: 'transparent', borderColor: 'transparent' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: .7 }}><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, margin: '2px 0 14px' }}>
        {profile.isModerator && profile.moderatorBadgeVisible && <ModBadge level={profile.moderatorLevel} />}
        {title && <span className="pf-chip" style={{ color: title.color, borderColor: `${title.color}55` }}>{itemName(title)}</span>}
        {clan && <span className="pf-chip">[{clan.tag}] {clan.name}</span>}
        {profile.publicId != null && <span className="pf-chip">ID #{profile.publicId}</span>}
        <span className="pf-chip">შემოგვიერთდა {dateKa(profile.joinedAt)}</span>
      </div>
      {favorites.length > 0 && <div style={{ marginBottom: 14 }}><Favorites gifts={favorites} /></div>}
      <XpLine info={info} reward={!profile.id.startsWith('guest_')} />
    </section>
  );
}
