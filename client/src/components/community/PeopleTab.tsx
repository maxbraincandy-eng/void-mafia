import { useState, useEffect, memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useRefreshOnReturn } from '@/components/community/paneActive';
import { useT } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import type { CommunityProfileV2 } from '@/types/index';
import { Avatar, BadgeRow, MrMaxGlow, Spinner, EmptyState } from '@/components/community/shared';
import { emitWithAck } from '@/lib/socket';
import type { Res } from '@/types/index';
import { PlayerName } from '@/components/ui/PlayerName';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { useVerifiedTier } from '@/store/verifiedStore';
import './voidgram.css';

const PersonCard = memo(function PersonCard({ person, onOpenProfile }: { person: CommunityProfileV2; onOpenProfile: (id: string) => void }) {
  const t = useT();
  const currentUser = useAuthStore(s => s.profile);
  const followUser = useCommunityStore(s => s.followUser);
  const unfollowUser = useCommunityStore(s => s.unfollowUser);
  const [followBusy, setFollowBusy] = useState(false);
  const [following, setFollowing] = useState(person.isFollowedByMe);
  useEffect(() => setFollowing(person.isFollowedByMe), [person.isFollowedByMe]);
  const isSelf = currentUser?.id === person.id;
  const isMrMax = person.badges?.includes('owner');
  const personTier = useVerifiedTier(person.id);

  async function handleFollow() {
    if (followBusy) return;
    setFollowBusy(true);
    const was = following;
    setFollowing(!was); // shown at once; put back if the server says no
    try { await (was ? unfollowUser(person.id) : followUser(person.id)); }
    catch { setFollowing(was); }
    finally { setFollowBusy(false); }
  }

  return (
    <div className="vg-prow" data-gold={isMrMax || undefined}>
      <button onClick={() => onOpenProfile(person.id)} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-70">
        <Avatar pid={person.id} avatar={person.avatar} avatarUrl={person.avatarUrl} size={44} />
        <span className="vg-who">
          <span className="vg-nameline">
            <span className="vg-name">
              {/* One badge across both branches: PlayerName's own is suppressed so a
                  verified non-Mr-Max person doesn't get two. */}
              {isMrMax ? (
                <MrMaxGlow><span className="text-yellow-300 truncate block">{person.username}</span></MrMaxGlow>
              ) : (
                <PlayerName profileId={person.id} name={person.username} verified={false} />
              )}
            </span>
            {personTier && <VerifiedBadge size={14} tone={personTier === 'owner' ? 'owner' : 'staff'} />}
            {person.badges?.length > 0 && <BadgeRow badges={person.badges} max={3} />}
          </span>
          <span className="block truncate whitespace-nowrap text-[11.5px] text-white/45">
            {person.followersCount} {t.community.profile.followers}
            {person.reputation > 0 && ` · ⭐ ${person.reputation}`}
          </span>
        </span>
      </button>
      {!isSelf && (
        <button
          onClick={handleFollow}
          disabled={followBusy}
          className="vg-follow"
          data-on={following || undefined}
          aria-label={following ? t.community.profile.unfollow : t.community.profile.follow}
        >
          {following ? t.community.profile.unfollowShort : t.community.profile.follow}
        </button>
      )}
    </div>
  );
});

export const PeopleTab = memo(function PeopleTab({ onOpenProfile }: { onOpenProfile: (playerId: string) => void }) {
  const t = useT();
  const { peopleList, onlineMembers, onlineMemberCount, fetchPeopleList, fetchOnlineMembers } = useCommunityStore(useShallow(s => ({
    peopleList: s.peopleList, onlineMembers: s.onlineMembers, onlineMemberCount: s.onlineMemberCount,
    fetchPeopleList: s.fetchPeopleList, fetchOnlineMembers: s.fetchOnlineMembers,
  })));
  useRefreshOnReturn(() => { void Promise.allSettled([fetchPeopleList(), fetchOnlineMembers()]); });
  const [loading, setLoading] = useState(peopleList.length === 0);

  useEffect(() => {
    (async () => {
      if (peopleList.length === 0) setLoading(true);
      try {
        await Promise.allSettled([fetchPeopleList(), fetchOnlineMembers()]);
      } catch {}
      setLoading(false);
    })();
  }, [fetchPeopleList, fetchOnlineMembers]);

  return (
    <div className="space-y-4">
      {/* Online now */}
      {(onlineMembers?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] text-white/45 font-bold">{t.community.people.online}</span>
            <span
              className="font-mono text-[12px] px-1.5 py-0.5 rounded-full"
              style={{ background: 'rgba(0,255,136,0.15)', color: '#00ff88', border: '1px solid rgba(0,255,136,0.3)' }}
            >
              {onlineMemberCount} {t.community.people.onlineCount}
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {(onlineMembers ?? []).slice(0, 12).map(m => (
              <button
                key={m.playerId}
                onClick={() => onOpenProfile(m.playerId)}
                className="flex flex-col items-center gap-1 flex-shrink-0 active:scale-90 transition-transform"
              >
                <div className="relative">
                  <Avatar pid={m.playerId} avatar={m.avatar} avatarUrl={m.avatarUrl} size={40} />
                  <div
                    className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-black"
                    style={{ background: '#00ff88' }}
                  />
                </div>
                <span className="font-mono text-[12px] text-white/50 max-w-[48px] truncate">{m.username}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* All members */}
      <div className="space-y-2">
        <h3 className="font-mono text-[12px] text-white/45 font-bold">{t.community.people.title}</h3>
        {loading ? (
          <Spinner color="#9b00ff" />
        ) : peopleList.length === 0 ? (
          <EmptyState text={t.community.people.empty} />
        ) : (
          <div className="vg-people vg-noselect">
            {(peopleList ?? []).map(person => (
              <PersonCard key={person.id} person={person} onOpenProfile={onOpenProfile} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
