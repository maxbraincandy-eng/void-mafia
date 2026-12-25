import { CalendarBanner } from '@/components/newyear/Calendar';
import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useGiftStore } from '@/store/giftStore';
import { useSocialStore } from '@/store/socialStore';
import { PoweredBy } from '@/components/ui/PoweredBy';
import { ShareCardModal } from '@/components/ui/ShareCardModal';
import type { ProfileCardData } from '@/components/ui/ProfileCard';
import { Coins } from '@/components/profile/Coins';
import { EditProfileModal } from '@/components/profile/EditProfileModal';
import { FriendsCard } from '@/components/profile/FriendsCard';
import { GiftsCard } from '@/components/profile/GiftsCard';
import { KingCard } from '@/components/profile/KingCard';
import { levelInfo } from '@/components/profile/LevelRing';
import { MafiaSections } from '@/components/profile/MafiaSections';
import { Medals } from '@/components/profile/Medals';
import { ProfileHero } from '@/components/profile/ProfileHero';
import { OwnerNameColor } from '@/components/profile/OwnerNameColor';
import { OwnerLiveTables } from '@/components/owner/LiveTables';
import { OwnerReports } from '@/components/owner/OwnerReports';
import { useProfileSummary } from '@/components/profile/useProfileSummary';
import { Wardrobe } from '@/components/profile/Wardrobe';
import { getBackgroundById } from '@/constants/cosmetics';
import { openedOnly } from '@/lib/giftLogic';
import { emitWithAck } from '@/lib/socket';
import type { AchievementEarned, ClanMembership, GameHistoryEntry, PlayerRoleStats, Res } from '@/types/index';
import '@/components/profile/profile.css';

export function ProfilePage({ onViewReplay, onOpenShop }: { onViewReplay?: (gameId: string) => void; onOpenShop?: () => void } = {}) {
  const profile = useAuthStore(s => s.profile);
  const logout = useAuthStore(s => s.logout);
  const openMoreMenu = useSocialStore(s => s.openMoreMenu);
  const gifts = useGiftStore(s => s.collection);
  const { summary, reload } = useProfileSummary(profile?.id);
  const [achievements, setAchievements] = useState<AchievementEarned[]>([]);
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [roleStats, setRoleStats] = useState<PlayerRoleStats | null>(null);
  const [clan, setClan] = useState<ClanMembership | null | undefined>(undefined);
  const [friendCount, setFriendCount] = useState(0);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const id = profile?.id;

  useEffect(() => {
    if (!id) return;
    Promise.all([
      emitWithAck<{ profileId: string }, Res<AchievementEarned[]>>('player:achievements', { profileId: id }),
      emitWithAck<{ profileId: string }, Res<GameHistoryEntry[]>>('player:history', { profileId: id }),
      emitWithAck<{ profileId: string }, Res<PlayerRoleStats>>('player:role_stats', { profileId: id }),
      emitWithAck<null, Res<ClanMembership | null>>('clan:my_membership', null),
    ]).then(([a, h, r, c]) => {
      if (a.ok) setAchievements(a.data);
      if (h.ok) setHistory(h.data);
      if (r.ok) setRoleStats(r.data);
      setClan(c.ok ? c.data : null);
    }).catch(() => setClan(null));
  }, [id]);

  if (!profile) return null;

  const bg = getBackgroundById(profile.cosmetics?.equippedWallpaper ?? null);
  const info = levelInfo(profile, summary);
  const all = summary?.king.all;

  return (
    <div className="pf min-h-screen relative overflow-x-hidden" data-testid="profile-page" style={bg ? { background: bg.css } : undefined}>
      <div className="relative vm-page px-3 pf-stack" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)', paddingBottom: 84, maxWidth: 520 }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="pf-grow">
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>პროფილი</h1>
            <PoweredBy className="block" />
          </span>
          <button type="button" className="pf-ibtn" aria-label="პროფილის გაზიარება" data-testid="pf-share" onClick={() => setSharing(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4M8 7l4-4 4 4M5 12v8h14v-8" /></svg>
          </button>
          <button type="button" className="pf-ibtn" aria-label="პარამეტრები" onClick={openMoreMenu}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
          </button>
        </header>

        <CalendarBanner />
        <ProfileHero profile={profile} summary={summary} clan={clan} onEdit={() => setEditing(true)} />
        {profile.moderatorLevel === 'owner' && <OwnerNameColor profileId={profile.id} name={profile.username} />}
        <OwnerLiveTables />
        <OwnerReports />
        <GiftsCard />
        <Coins daily={summary?.daily ?? null} onClaimed={reload} onOpenShop={onOpenShop} />
        <FriendsCard onCount={setFriendCount} />
        <KingCard summary={summary} />
        <Medals input={{
          level: info.level, kingPoints: all?.points ?? 0, kingGames: all?.games ?? 0, kingWins: all?.wins ?? 0,
          gameKinds: Object.values(all?.byGame ?? {}).filter(p => p > 0).length,
          seasonRank: summary?.king.season?.rank ?? null, friends: friendCount, gifts: openedOnly(gifts).length,
        }} />

        <Wardrobe profile={profile} />
        <MafiaSections profile={profile} info={info} onViewReplay={onViewReplay} achievements={achievements} history={history} roleStats={roleStats} clan={clan} />

        <button type="button" className="pf-btn" style={{ width: '100%' }} onClick={openMoreMenu}>პარამეტრები და სხვა</button>
        <button type="button" className="pf-btn" data-v="danger" data-testid="pf-logout" style={{ width: '100%' }} onClick={logout}>ანგარიშიდან გასვლა</button>
      </div>

      <EditProfileModal open={editing} onClose={() => setEditing(false)} />
      <ShareCardModal
        open={sharing}
        data={sharing ? { profile, clan: clan ?? null, achievements } satisfies ProfileCardData : null}
        onClose={() => setSharing(false)}
      />
    </div>
  );
}
