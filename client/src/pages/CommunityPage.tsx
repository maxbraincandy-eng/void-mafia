import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useModQuickStore } from '@/store/modQuickStore';
import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useT } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import { useEventStore } from '@/store/eventStore';
import { EventBanner } from '@/components/events/EventBanner';
import { CalendarBanner } from '@/components/newyear/Calendar';
import { FeedTabV2 } from '@/components/community/FeedTabV2';
import { lz, lzp } from '@/lib/lz';
import { PaneActive } from '@/components/community/paneActive';
// Only the feed is in the entry bundle; every other tab, panel and modal loads when first opened (the ones a tap away, a moment after the page).
const LoungesTab = lz(() => import('@/components/community/LoungesTab').then(m => m.LoungesTab));
const PeopleTab = lzp(() => import('@/components/community/PeopleTab').then(m => m.PeopleTab));
const DebatesTab = lz(() => import('@/components/community/DebatesTab').then(m => m.DebatesTab));
const ActivityTab = lz(() => import('@/components/community/ActivityTab').then(m => m.ActivityTab));
const EventsTab = lzp(() => import('@/components/community/EventsTab').then(m => m.EventsTab));
const CommunityLeaderboard = lz(() => import('@/components/community/CommunityLeaderboard').then(m => m.CommunityLeaderboard));
const NotificationPanel = lzp(() => import('@/components/community/NotificationPanel').then(m => m.NotificationPanel));
const ModerationPanel = lz(() => import('@/components/community/ModerationPanel').then(m => m.ModerationPanel));
const AdminPanel = lz(() => import('@/components/community/AdminPanel').then(m => m.default));
const CommunityProfilePage = lz(() => import('@/components/community/CommunityProfilePage').then(m => m.CommunityProfilePage));
const ProfileModalV2 = lz(() => import('@/components/community/ProfileModalV2').then(m => m.ProfileModalV2));
const CommunitySearchPanel = lzp(() => import('@/components/community/CommunitySearchPanel').then(m => m.CommunitySearchPanel));
const PostDetailModal = lz(() => import('@/components/community/PostDetailModal').then(m => m.PostDetailModal));
import { isMafiaNewYear } from '@/lib/newYear';
import { NewYearLayer } from '@/components/game/NewYearLayer';
import { useGiftStore } from '@/store/giftStore';
import '@/components/community/voidgram.css';
import { BottomSheet, Icon, type IconName } from '@/components/ui/kit';

type CommunityTab = 'feed' | 'voice' | 'people' | 'games' | 'debates' | 'activity' | 'events' | 'leaderboard';
/** These stay mounted once opened; the rest (some hold a voice connection) are made anew each time. */
const KEPT: CommunityTab[] = ['feed', 'people', 'events'];

const openEvent = (id: string) => window.dispatchEvent(new CustomEvent('vm:open-event', { detail: { id } }));

/** One section of the page. Hidden rather than removed, and silent while hidden. */
function Pane({ shown, children }: { shown: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (!shown) ref.current?.querySelectorAll<HTMLMediaElement>('audio,video').forEach(m => m.pause()); }, [shown]);
  return <PaneActive.Provider value={shown}><div ref={ref} className="vg-pane" hidden={!shown}>{children}</div></PaneActive.Provider>;
}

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
  const unreadGifts = useGiftStore(s => s.unread);
  const openGiftCenter = useGiftStore(s => s.openCenter);

  useEffect(() => {
    if (profile) fetchUnreadCount();
  }, [profile, fetchUnreadCount]);

  // Meetups: the tab's red badge and the banner; a notification, a shared link or the banner opens one.
  const eventCount = useEventStore(s => (s.summary ? s.summary.live.length + s.summary.soon : 0));
  useEffect(() => {
    const open = (id: string) => { leftAt.current = 0; setShowNotifications(false); setFullProfileId(null); setTab('events'); useEventStore.getState().focus(id); };
    const onOpen = (e: Event) => open((e as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener('vm:open-event', onOpen);
    const link = new URLSearchParams(window.location.search).get('event');
    if (link) {
      window.history.replaceState(null, '', window.location.pathname);
      open(link);
    }
    void useEventStore.getState().refreshSummary();
    // a countdown that nobody announces («within a day») is looked at again now and then
    const id = setInterval(() => { if (!document.hidden) void useEventStore.getState().refreshSummary(); }, 5 * 60_000);
    return () => { window.removeEventListener('vm:open-event', onOpen); clearInterval(id); };
  }, []);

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

  // The tabs that have been opened stay (hidden), so returning to one is immediate.
  const opened = useRef(new Set<CommunityTab>());
  if (!fullProfileId) opened.current.add(tab);

  useEffect(() => {
    const id = setTimeout(() => { PeopleTab.preload(); EventsTab.preload(); NotificationPanel.preload(); CommunitySearchPanel.preload(); }, 1500);
    return () => clearTimeout(id);
  }, []);

  // A profile opens at its top; «back» returns to the place it was opened from. The place is read at the tap: once the page
  // under the profile is hidden it is already lost.
  const leftAt = useRef(0);
  const openFullProfile = (id: string) => { if (!fullProfileId) leftAt.current = document.getElementById('root')?.scrollTop ?? 0; setFullProfileId(id); };
  const wasProfile = useRef(false);
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    if (root && (fullProfileId || wasProfile.current)) root.scrollTop = fullProfileId ? 0 : leftAt.current;
    wasProfile.current = Boolean(fullProfileId);
  }, [fullProfileId]);

  const scrollTop = (behavior: ScrollBehavior = 'smooth') => {
    const root = document.getElementById('root');
    (root ?? window).scrollTo({ top: 0, behavior });
  };
  // Another section starts at its top at once (a glide over new content reads as lag); a tap on the open one glides up.
  const selectTab = (id: CommunityTab) => { setTab(id); leftAt.current = 0; scrollTop(id === tab ? 'smooth' : 'instant'); };

  // Three tabs are always in sight; the rest of the sections, and everything about me and staff, is behind «მეტი».
  const TABS: { id: CommunityTab; label: string }[] = [
    { id: 'feed',   label: t.community.tabs.feed },
    { id: 'people', label: t.community.tabs.people },
    { id: 'events', label: t.commB.events },
  ];
  const MORE_TABS: { id: CommunityTab; label: string; icon: IconName }[] = [
    { id: 'leaderboard', label: t.commB.leader,                 icon: 'trophy' },
    { id: 'voice',       label: t.community.tabs.voice,         icon: 'mic' },
    { id: 'debates',     label: t.community.tabs.debates,       icon: 'chat' },
    { id: 'activity',    label: t.community.tabs.activity,      icon: 'clock' },
  ];
  const elsewhere = MORE_TABS.find(tb => tb.id === tab);

  const moreItems: { icon: IconName; label: string; badge?: string; run: () => void }[] = [
    ...(profile ? [{ icon: 'user' as const, label: t.commB.myProfile, run: () => openFullProfile(profile.id) }] : []),
    ...(isAdminOrAbove ? [{ icon: 'settings' as const, label: 'პარამეტრები', run: () => setShowAdminPanel(true) }] : []),
    ...(isMod ? [
      { icon: 'shield' as const, label: 'მოდ. პანელი', badge: openReports > 0 ? (openReports > 99 ? '99+' : String(openReports)) : undefined, run: () => useModQuickStore.getState().openPanel() },
      { icon: 'flag' as const, label: 'მოდერაცია', run: () => setShowModeration(true) },
    ] : []),
  ];

  const renderTabs = (compact: boolean) => (
    <nav className="vg-tabs vg-noselect" data-compact={compact || undefined} data-testid={compact ? 'vg-tabs-compact' : 'vg-tabs'}>
      {TABS.map(tb => (
        <button key={tb.id} type="button" onClick={() => { setFullProfileId(null); selectTab(tb.id); }} className="vg-tab"
          aria-current={tab === tb.id && !fullProfileId ? 'page' : undefined}>
          {tb.label}
          {tb.id === 'events' && eventCount > 0 && <span className="ev-tabbadge" data-testid="ev-tabbadge">{eventCount > 9 ? '9+' : eventCount}</span>}
        </button>
      ))}
      {/* Inside one of the other sections this tab carries its name. */}
      <button type="button" className="vg-tab" onClick={() => setShowMore(true)} aria-haspopup="dialog" aria-expanded={showMore}
        aria-current={elsewhere && !fullProfileId ? 'page' : undefined} data-testid={compact ? 'vg-more-compact' : 'vg-more'}>
        {elsewhere && !fullProfileId ? elsewhere.label : 'მეტი'}
        <Icon name="chevronDown" size={13} weight={2.2} />
        {isMod && openReports > 0 && <span className="vg-tab-badge" />}
      </button>
    </nav>
  );

  return (
    <div className="min-h-screen pb-20 relative overflow-hidden" style={{ background: 'var(--bg-main)' }}>
      {/* New Year: lights, snow, a tree and a gift behind the page, in season only. */}
      {isMafiaNewYear() && <NewYearLayer phase="day" overNav />}
      <div className="absolute top-0 right-0 w-80 h-80 rounded-full blur-[120px] pointer-events-none" style={{ background: 'var(--vm-orb-1)' }} />
      <div className="absolute bottom-0 left-0 w-64 h-64 rounded-full blur-[100px] pointer-events-none" style={{ background: 'var(--vm-orb-2)' }} />

      {/* In season the lights hang along the top edge: the header starts below them. */}
      <div className="relative z-10 vm-page px-4" style={{ paddingTop: isMafiaNewYear() ? 'max(env(safe-area-inset-top, 0px), 18px)' : 'env(safe-area-inset-top, 0px)' }}>
        {/* Header: one slim row. Name left; search, gifts and notifications right (messages are on the bottom bar). */}
        <div className="vg-noselect flex items-center justify-between gap-1 -mx-2" style={{ height: 46 }}>
          <h1 className="min-w-0 pl-2 flex items-center gap-1.5 font-display font-bold tracking-wide leading-none whitespace-nowrap" style={{ fontSize: 'clamp(16px, 5.4vw, 24px)' }}>
            <span style={{ background: 'var(--vm-community-gradient)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
              {t.community.header}
            </span>
            {isMafiaNewYear() && <span aria-hidden className="hidden min-[360px]:inline flex-shrink-0" data-testid="ny-title" style={{ fontSize: 16, filter: 'drop-shadow(0 0 6px rgba(52,224,207,0.7))' }}>🎄</span>}
          </h1>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <button onClick={() => setShowSearch(true)} aria-label="ძიება" className={ICON_BTN} style={ICON_STYLE}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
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
          </div>
        </div>

        {/* Tab bar */}
        <div className="mb-2 -mx-1">
          {renderTabs(false)}
        </div>

        {/* Sentinel: when it scrolls out of view, the floating nav appears. */}
        <div ref={sentinelRef} style={{ height: 1 }} />

        {/* The feed is prose, so it keeps a reading measure while the rest of the page uses the full desktop width. A 960px-wide
            post is harder to read than a 512px one, not easier. */}
        {KEPT.filter(id => opened.current.has(id)).map(id => (
          <Pane key={id} shown={tab === id && !fullProfileId}>
            {id === 'feed'   && <div className="vm-read"><EventBanner onOpen={openEvent} /><CalendarBanner /><FeedTabV2 onOpenProfile={setViewProfileId} /></div>}
            {id === 'people' && <PeopleTab onOpenProfile={setViewProfileId} />}
            {id === 'events' && <EventsTab />}
          </Pane>
        ))}
        {!fullProfileId && !KEPT.includes(tab) && (
          <div className="vg-pane" key={tab}>
            {tab === 'voice'    && <LoungesTab onOpenProfile={setViewProfileId} />}
            {tab === 'debates'  && <DebatesTab />}
            {tab === 'activity' && <ActivityTab onOpenProfile={setViewProfileId} />}
            {tab === 'leaderboard' && <CommunityLeaderboard />}
          </div>
        )}
        {fullProfileId && (
          <div className="vg-pane" data-from="side" key={`profile-${fullProfileId}`}>
            <CommunityProfilePage profileId={fullProfileId} onBack={() => setFullProfileId(null)} onNavigate={openFullProfile} />
          </div>
        )}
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
              <div className="vg-noselect vm-page px-2 flex items-center gap-1.5" style={{ height: 52 }}>
                <button
                  onClick={() => profile && openFullProfile(profile.id)}
                  className="flex-shrink-0 active:scale-90 transition-transform"
                  title={t.community.tabs.feed}
                >
                  <OwnerRinged pid={profile?.id} src={profile?.avatarUrl}>
                    <span style={{ display: 'inline-flex' }}>{profile?.avatarUrl
                      ? <img src={profile.avatarUrl} alt="" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.15)' }} />
                      : <div style={{ width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, background: 'linear-gradient(135deg,rgba(255,0,128,.5),rgba(138,43,226,.5))' }}>{profile?.avatar ?? '👤'}</div>}</span>
                  </OwnerRinged>
                </button>
                {renderTabs(true)}
                <button
                  onClick={() => scrollTop()}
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

      <BottomSheet open={showMore} onClose={() => setShowMore(false)} title="მეტი" testId="vg-more-sheet">
        <div role="menu" className="vg-noselect">
          <div className="vg-sheet-grid">
            {MORE_TABS.map(tb => (
              <button key={tb.id} type="button" role="menuitem" className="vg-sheet-tile" aria-current={tab === tb.id ? 'page' : undefined}
                onClick={() => { setShowMore(false); setFullProfileId(null); selectTab(tb.id); }}>
                <Icon name={tb.icon} size={24} />{tb.label}
              </button>
            ))}
          </div>
          {moreItems.length > 0 && (
            <div className="vg-sheet-list">
              {moreItems.map(it => (
                <button key={it.label} type="button" role="menuitem" className="vg-sheet-row" onClick={() => { setShowMore(false); it.run(); }}>
                  <Icon name={it.icon} size={20} /><span>{it.label}</span>
                  {it.badge && <b>{it.badge}</b>}
                  <Icon name="chevronRight" size={16} />
                </button>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>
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
              openFullProfile(id);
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
