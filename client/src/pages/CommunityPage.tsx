import { useModQuickStore } from '@/store/modQuickStore';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useT } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import { FeedTabV2 } from '@/components/community/FeedTabV2';
import { lz } from '@/lib/lz';
// Only the feed is in the entry bundle; every other tab, panel and modal loads when first opened.
const LoungesTab = lz(() => import('@/components/community/LoungesTab').then(m => m.LoungesTab));
const PeopleTab = lz(() => import('@/components/community/PeopleTab').then(m => m.PeopleTab));
const DebatesTab = lz(() => import('@/components/community/DebatesTab').then(m => m.DebatesTab));
const ActivityTab = lz(() => import('@/components/community/ActivityTab').then(m => m.ActivityTab));
const EventsTab = lz(() => import('@/components/community/EventsTab').then(m => m.EventsTab));
const CommunityLeaderboard = lz(() => import('@/components/community/CommunityLeaderboard').then(m => m.CommunityLeaderboard));
const NotificationPanel = lz(() => import('@/components/community/NotificationPanel').then(m => m.NotificationPanel));
const ModerationPanel = lz(() => import('@/components/community/ModerationPanel').then(m => m.ModerationPanel));
const AdminPanel = lz(() => import('@/components/community/AdminPanel').then(m => m.default));
const CommunityProfilePage = lz(() => import('@/components/community/CommunityProfilePage').then(m => m.CommunityProfilePage));
const ProfileModalV2 = lz(() => import('@/components/community/ProfileModalV2').then(m => m.ProfileModalV2));
const CommunitySearchPanel = lz(() => import('@/components/community/CommunitySearchPanel').then(m => m.CommunitySearchPanel));
const PostDetailModal = lz(() => import('@/components/community/PostDetailModal').then(m => m.PostDetailModal));
import { useSocialStore } from '@/store/socialStore';
import { isMafiaNewYear } from '@/lib/newYear';
import { NewYearLayer } from '@/components/game/NewYearLayer';
import { useGiftStore } from '@/store/giftStore';

type CommunityTab = 'feed' | 'voice' | 'people' | 'games' | 'debates' | 'activity' | 'events' | 'leaderboard';

const ICON_BTN = 'w-9 min-[360px]:w-10 min-[420px]:w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-90';
const ICON_STYLE: React.CSSProperties = { color: 'rgba(225,205,255,0.85)' };
function Badge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] rounded-full bg-neon-pink text-[11px] font-bold text-white flex items-center justify-center px-1 leading-none"
      style={{ boxShadow: '0 0 8px rgba(255,0,204,0.6)', border: '1.5px solid rgba(8,4,22,0.9)' }}>{n > 9 ? '9+' : n}</span>
  );
}

export function CommunityPage() {
  const t = useT();
  const profile = useAuthStore(s => s.profile);
  const isMod = profile?.isModerator ?? false;
  const myModLevel = (profile as any)?.moderatorLevel ?? '';
  const isAdminOrAbove = ['moderator', 'senior_moderator', 'admin', 'owner'].includes(myModLevel);
  const [tab, setTab] = useState<CommunityTab>('feed');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showModeration, setShowModeration] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const openReports = useModQuickStore(s => s.counts?.openReports ?? 0);
  const [viewProfileId, setViewProfileId] = useState<string | null>(null);  // quick popup
  const [fullProfileId, setFullProfileId] = useState<string | null>(null); // full-page profile
  const [viewPostId, setViewPostId] = useState<string | null>(null); // post detail modal
  const unreadCount = useCommunityStore(s => s.unreadCount);
  const fetchUnreadCount = useCommunityStore(s => s.fetchUnreadCount);
  const { openDmList, unreadDmCount } = useSocialStore(s => ({ openDmList: s.openDmList, unreadDmCount: s.unreadDmCount }));
  const unreadGifts = useGiftStore(s => s.unread);
  const openGiftCenter = useGiftStore(s => s.openCenter);

  useEffect(() => {
    if (profile) fetchUnreadCount();
  }, [profile, fetchUnreadCount]);

  // Reveal a compact floating nav once the header/tabs scroll out of view, so
  // profile + tabs stay reachable without scrolling all the way back up.
  // The scroll container is #root (html/body are locked for iOS bounce), so an
  // IntersectionObserver on a sentinel is used instead of window scroll.
  const [scrolled, setScrolled] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const scrollTop = () => {
    const root = document.getElementById('root');
    (root ?? window).scrollTo({ top: 0, behavior: 'smooth' });
  };
  const selectTab = (id: CommunityTab) => { setTab(id); scrollTop(); };

  const TABS: { id: CommunityTab; label: string; icon: string }[] = [
    { id: 'feed',        label: t.community.tabs.feed,     icon: '🌌' },
    { id: 'people',      label: t.community.tabs.people,   icon: '👥' },
    { id: 'events',      label: t.commB.events,               icon: '📅' },
    { id: 'leaderboard', label: t.commB.leader,                 icon: '🏆' },
    { id: 'voice',       label: t.community.tabs.voice,    icon: '🎤' },
    { id: 'debates',     label: t.community.tabs.debates,  icon: '⚔️' },
    { id: 'activity',    label: t.community.tabs.activity, icon: '🔥' },
  ];

  const moreItems: { icon: string; label: string; badge?: string; run: () => void }[] = [
    ...(profile ? [{ icon: '👤', label: t.commB.myProfile, run: () => setFullProfileId(profile.id) }] : []),
    ...(isAdminOrAbove ? [{ icon: '⚙️', label: 'პარამეტრები', run: () => setShowAdminPanel(true) }] : []),
    ...(isMod ? [
      { icon: '🛡', label: 'მოდ. პანელი', badge: openReports > 0 ? (openReports > 99 ? '99+' : String(openReports)) : undefined, run: () => useModQuickStore.getState().openPanel() },
      { icon: '⚖️', label: 'მოდერაცია', run: () => setShowModeration(true) },
    ] : []),
  ];

  const renderTabs = (compact: boolean) => (
    <div className="flex gap-1.5 overflow-x-auto scrollbar-none" style={{ overflowX: 'auto' }}>
      {TABS.map(tb => {
        const active = tab === tb.id;
        return (
          <button
            key={tb.id}
            onClick={() => selectTab(tb.id)}
            className={`flex items-center gap-1.5 rounded-full font-mono uppercase tracking-wider whitespace-nowrap transition-all flex-shrink-0 active:scale-95 ${compact ? 'px-3 h-8 text-[11px]' : 'px-3.5 h-10 text-[12px]'}`}
            style={{
              background: active ? 'var(--vm-tab-active-bg)' : 'var(--vm-tab-inactive-bg)',
              border: `1px solid ${active ? 'var(--vm-tab-active-border)' : 'var(--vm-tab-inactive-border)'}`,
              color: active ? 'var(--vm-tab-active-color)' : 'var(--vm-tab-inactive-color)',
            }}
          >
            <span>{tb.icon}</span>{tb.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen pb-20 relative overflow-hidden" style={{ background: 'var(--bg-main)' }}>
      {/* New Year: lights, snow, a tree and a gift behind the page, in season only. */}
      {isMafiaNewYear() && <NewYearLayer phase="day" overNav />}
      <div className="absolute top-0 right-0 w-80 h-80 rounded-full blur-[120px] pointer-events-none" style={{ background: 'var(--vm-orb-1)' }} />
      <div className="absolute bottom-0 left-0 w-64 h-64 rounded-full blur-[100px] pointer-events-none" style={{ background: 'var(--vm-orb-2)' }} />

      <div className="relative z-10 vm-page px-4" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        {/* Header: one slim row. Name left; search, messages, notifications and a "more" menu right. */}
        <div className="flex items-center justify-between gap-1 -mx-2" style={{ height: 52 }}>
          <h1 className="min-w-0 pl-2 flex items-center gap-1.5 font-display font-bold tracking-wide leading-none whitespace-nowrap" style={{ fontSize: 'clamp(16px, 5.4vw, 24px)' }}>
            <span className="truncate" style={{ background: 'var(--vm-community-gradient)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
              {t.community.header}
            </span>
            {isMafiaNewYear() && <span aria-hidden className="hidden min-[360px]:inline flex-shrink-0" data-testid="ny-title" style={{ fontSize: 16, filter: 'drop-shadow(0 0 6px rgba(52,224,207,0.7))' }}>🎄</span>}
          </h1>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <button onClick={() => setShowSearch(true)} aria-label="ძიება" className={ICON_BTN} style={ICON_STYLE}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </button>
            <button onClick={openDmList} aria-label="მესიჯები" title="Direct Messages" className={`relative ${ICON_BTN}`} style={{ ...ICON_STYLE, color: unreadDmCount > 0 ? '#e6c8ff' : ICON_STYLE.color }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              <Badge n={unreadDmCount} />
            </button>
            <button onClick={() => openGiftCenter()} aria-label="საჩუქრები" title="საჩუქრები" data-testid="topbar-gifts" className={`relative ${ICON_BTN}`} style={{ ...ICON_STYLE, color: unreadGifts > 0 ? '#ffd873' : ICON_STYLE.color }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
              </svg>
              <Badge n={unreadGifts} />
            </button>
            <button onClick={() => setShowNotifications(true)} aria-label="შეტყობინებები" className={`relative ${ICON_BTN}`} style={ICON_STYLE}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
              <Badge n={unreadCount} />
            </button>
            <div className="relative">
              <button onClick={() => setShowMore(v => !v)} aria-label="მეტი" aria-expanded={showMore} data-testid="vg-more" className={`relative ${ICON_BTN}`} style={ICON_STYLE}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                {isMod && openReports > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full" style={{ background: '#ff4d6d', border: '1.5px solid #0a0716' }} />}
              </button>
              {showMore && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMore(false)} />
                  <div role="menu" className="absolute right-0 top-full mt-1 z-50 w-56 rounded-2xl p-1.5" style={{ background: 'rgba(14,8,30,0.98)', border: '1px solid rgba(155,0,255,0.28)', boxShadow: '0 14px 40px rgba(0,0,0,0.65)' }}>
                    {moreItems.map(it => (
                      <button key={it.label} role="menuitem" onClick={() => { setShowMore(false); it.run(); }}
                        className="w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-left text-[13px] text-white/85 active:bg-white/10 hover:bg-white/5">
                        <span className="w-5 text-center text-base">{it.icon}</span>
                        <span className="flex-1">{it.label}</span>
                        {it.badge ? <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ background: '#ff4d6d' }}>{it.badge}</span> : null}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div className="mb-2 -mx-1 px-1">
          {renderTabs(false)}
        </div>

        {/* Sentinel: when it scrolls out of view, the floating nav appears. */}
        <div ref={sentinelRef} style={{ height: 1 }} />

        <AnimatePresence mode="wait">
          {fullProfileId ? (
            <motion.div
              key={`profile-${fullProfileId}`}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.18 }}
            >
              <CommunityProfilePage
                profileId={fullProfileId}
                onBack={() => setFullProfileId(null)}
                onNavigate={id => setFullProfileId(id)}
              />
            </motion.div>
          ) : (
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {/* The feed is prose, so it keeps a reading measure while the rest
                  of the page uses the full desktop width. A 960px-wide post is
                  harder to read than a 512px one, not easier. */}
              {tab === 'feed'     && <div className="vm-read"><FeedTabV2 onOpenProfile={setViewProfileId} onOpenMyProfile={() => profile && setFullProfileId(profile.id)} /></div>}
              {tab === 'voice'    && <LoungesTab onOpenProfile={setViewProfileId} />}
              {tab === 'people'   && <PeopleTab onOpenProfile={setViewProfileId} />}
              {tab === 'debates'  && <DebatesTab />}
              {tab === 'activity' && <ActivityTab onOpenProfile={setViewProfileId} />}
              {tab === 'events' && <EventsTab />}
              {tab === 'leaderboard' && <CommunityLeaderboard />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Floating compact nav — slides in when the header scrolls away so the
          profile + tabs stay reachable. Portaled to <body> so it stays fixed to
          the viewport regardless of the page-transition transform. */}
      {createPortal(
        <AnimatePresence>
          {scrolled && !fullProfileId && (
            <motion.div
              initial={{ y: -64, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -64, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="fixed top-0 left-0 right-0 z-40"
              style={{ background: 'rgba(8,4,22,0.82)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', borderBottom: '1px solid rgba(155,0,255,0.18)', paddingTop: 'env(safe-area-inset-top)' }}
            >
              <div className="vm-page px-3 flex items-center gap-2" style={{ height: 52 }}>
                <button
                  onClick={() => profile && setFullProfileId(profile.id)}
                  className="flex-shrink-0 active:scale-90 transition-transform"
                  title={t.community.tabs.feed}
                >
                  {profile?.avatarUrl
                    ? <img src={profile.avatarUrl} alt="" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.15)' }} />
                    : <div style={{ width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, background: 'linear-gradient(135deg,rgba(255,0,128,.5),rgba(138,43,226,.5))' }}>{profile?.avatar ?? '👤'}</div>}
                </button>
                <div className="flex-1 min-w-0">{renderTabs(true)}</div>
                <button
                  onClick={scrollTop}
                  className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center active:scale-90 transition-all"
                  style={{ background: 'var(--vm-btn-icon-bg)', border: '1px solid var(--vm-btn-icon-border)', color: 'rgba(255,255,255,0.6)' }}
                  title="Up"
                >
                  ↑
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      <AnimatePresence>
        {showNotifications && (
          <NotificationPanel
            onClose={() => setShowNotifications(false)}
            onOpenPost={id => { setShowNotifications(false); setViewPostId(id); }}
            onOpenProfile={id => { setShowNotifications(false); setViewProfileId(id); }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showModeration && <ModerationPanel onClose={() => setShowModeration(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {showAdminPanel && (
          <AdminPanel
            onClose={() => setShowAdminPanel(false)}
            myModLevel={myModLevel}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showSearch && (
          <CommunitySearchPanel
            onClose={() => setShowSearch(false)}
            onOpenProfile={id => { setViewProfileId(id); setShowSearch(false); }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {viewProfileId && !fullProfileId && (
          <ProfileModalV2
            profileId={viewProfileId}
            onClose={() => setViewProfileId(null)}
            onOpenFullProfile={() => {
              const id = viewProfileId;
              setViewProfileId(null);
              setFullProfileId(id);
            }}
          />
        )}
      </AnimatePresence>
      {viewPostId && (
        <PostDetailModal
          postId={viewPostId}
          onClose={() => setViewPostId(null)}
          onOpenProfile={id => { setViewPostId(null); setViewProfileId(id); }}
        />
      )}
    </div>
  );
}
