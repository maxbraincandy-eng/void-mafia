import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useFxSettings } from '@/store/fxSettings';
import { useModQuickStore } from '@/store/modQuickStore';
import { useSocialStore } from '@/store/socialStore';
import { useAuthStore } from '@/store/authStore';
import { useT, useLangStore } from '@/store/langStore';
import type { Lang } from '@/i18n/translations';
import { useSettingsStore } from '@/store/settingsStore';
import { useVerifiedTier } from '@/store/verifiedStore';
import { onSettingsChange } from '@/lib/audioEngine';
import { emitWithAck, socket } from '@/lib/socket';
import { SettingsPanel } from '@/pages/SettingsPanel';
import { ProfileEditPanel } from '@/components/ui/ProfileEditPanel';
import { CoinHistoryModal } from '@/components/ui/CoinHistoryModal';
import { HowToPlayModal } from '@/components/ui/HowToPlayModal';
import { AchievementsModal } from '@/components/ui/AchievementsModal';
import { SeasonPassModal } from '@/components/ui/SeasonPassModal';
import { ReferralModal } from '@/components/ui/ReferralModal';
import { VipSheet } from '@/components/ui/VipSheet';
import { AppealPanel } from '@/components/ui/AppealPanel';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { Icon, SegmentedControl, useOverlay, type IconName } from '@/components/ui/kit';
import { levelInfo, RingAvatar } from '@/components/profile/LevelRing';
import { coverStyle, Ornament } from '@/components/profile/player/cover';
import { useProfileSummary } from '@/components/profile/useProfileSummary';
import { LEVEL_TITLES, levelTitleLocal } from '@/lib/level';
import { fmt } from '@/components/profile/logic';
import { getBorderById, getFrameById, getNameColorById, nameColorGlow } from '@/constants/cosmetics';
import { CLIENT_VERSION } from '@/version';
import type { Res } from '@/types/index';
import '@/components/profile/player/player.css'; // the ornamented section heading (.pl-h)
import './morePanel.css';

/** `--c` colours one tile or row icon; morePanel.css derives the gradient, tint and glow from it. */
const tone = (c: string) => ({ '--c': c }) as CSSProperties;
/** Where an entrance starts in the queue (morePanel.css). */
const rise = (n: number) => ({ '--n': n }) as CSSProperties;

function Tile({ icon, label, color, onClick, badge, count }: {
  icon: IconName; label: string; color: string; onClick: () => void; badge?: string; count?: number;
}) {
  return (
    <button type="button" className="vmm-tile" style={tone(color)} onClick={onClick}>
      <span className="vmm-medal"><Icon name={icon} size={24} weight={2} /></span>
      <span className="vmm-tl">{label}</span>
      {!!count && <span className="vmm-count">{count > 99 ? '99+' : count}</span>}
      {badge && !count && <span className="vmm-tag">{badge}</span>}
    </button>
  );
}

function RowText({ label, sub }: { label: string; sub?: string }) {
  return <span className="vmm-rl"><b>{label}</b>{sub && <small>{sub}</small>}</span>;
}

function Row({ icon, label, sub, color, onClick, badge }: { icon: IconName; label: string; sub?: string; color: string; onClick: () => void; badge?: string }) {
  return (
    <button type="button" className="vmm-row" style={tone(color)} onClick={onClick}>
      <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
      <RowText label={label} sub={sub} />
      {badge && <span className="vmm-tag" data-inline>{badge}</span>}
      <Icon name="chevronRight" size={16} weight={2} className="vmm-chev" />
    </button>
  );
}

/** A settings row whose whole width is the switch. */
function SwitchRow({ icon, label, color, on, onChange, testId }: { icon: IconName; label: string; color: string; on: boolean; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="vmm-row" style={tone(color)} onClick={() => onChange(!on)} data-testid={testId}>
      <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
      <RowText label={label} />
      <span className="vmm-sw" aria-hidden />
    </button>
  );
}

/** A section: the player sheet's ornamented heading over one card. */
function Group({ title, n, children, testId, staff }: { title: string; n: number; children: ReactNode; testId?: string; staff?: boolean }) {
  return (
    <section className="vmm-group vmm-rise" style={rise(n)} data-testid={testId} data-staff={staff ? 'true' : undefined}>
      <h3 className="pl-h">{title}</h3>
      {children}
    </section>
  );
}

function CoinArt() {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden className="vmm-coin">
      <circle cx="16" cy="16" r="14" fill="#c8901c" />
      <circle cx="16" cy="16" r="13.2" fill="none" stroke="#ffe9a8" strokeWidth="1.6" />
      <circle cx="16" cy="16" r="9.500" fill="#ffd45a" />
      <path d="M16 9.500l1.900 4.100 4.500.600-3.300 3.100.800 4.500-3.900-2.200-3.900 2.200.800-4.500-3.300-3.100 4.500-.600z" fill="#a8730f" />
      <path d="M7.500 11a10 10 0 017-5.500" fill="none" stroke="#fff6cf" strokeWidth="1.800" strokeLinecap="round" />
    </svg>
  );
}

/** The membership card: cover, photo in the XP ring, name in its colour, tier and XP (tap: profile), balance and shop. */
function Hero({ onProfile, onHistory, onShop }: { onProfile: () => void; onHistory: () => void; onShop: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const mp = useT().morePanel;
  const tierMark = useVerifiedTier(profile?.id ?? '');
  const { summary } = useProfileSummary(profile?.id);
  const [coins, setCoins] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    emitWithAck<null, Res<{ coins: number }>>('coins:balance').then(r => { if (alive && r.ok) setCoins(r.data.coins); }).catch(() => {});
    const on = ({ coins: c }: { coins: number }) => setCoins(c);
    socket.on('coins:updated' as any, on);
    return () => { alive = false; socket.off('coins:updated' as any, on); };
  }, []);

  const info = levelInfo(profile ?? {}, summary);
  const frame = getFrameById(profile?.cosmetics?.equippedFrame ?? null);
  const border = getBorderById(profile?.cosmetics?.equippedBorder ?? null);
  const nameColor = getNameColorById(profile?.cosmetics?.equippedNameColor ?? null);
  // The aura the profile page names (level 10 and up); before that, the app's first level title.
  const aura = summary?.aura?.tier;
  const rank = aura === 'bronze' ? mp.tierBronze : aura === 'silver' ? mp.tierSilver : aura === 'gold' ? mp.tierGold : aura === 'legendary' ? mp.tierLegendary
    : info.level >= 5 ? levelTitleLocal(LEVEL_TITLES[5]!) : null;

  return (
    <section className="vmm-pass vmm-rise" style={{ '--pl': info.color, '--n': 0 } as CSSProperties}>
      <div className="vmm-cover" aria-hidden>
        <div className="art" style={coverStyle(null, profile?.cosmetics?.equippedWallpaper ?? null, info.color)} />
        <Ornament color={info.color} />
        <i />
      </div>

      <button type="button" className="vmm-id" onClick={onProfile} aria-label={`${mp.openProfile}: ${profile?.username ?? mp.guest}`} data-testid="menu-profile">
        <RingAvatar info={info} avatar={profile?.avatar ?? '👤'} avatarUrl={profile?.avatarUrl} name={profile?.username ?? mp.guest} size={98}
          levelLabel={mp.level} badge={border ? undefined : frame?.badge} frame={border ?? frame} />
        <span className="vmm-who">
          <span className="vmm-name">
            <b style={{ color: nameColor ?? (profile?.isModerator ? 'var(--vm-success, #34e0a1)' : undefined), textShadow: nameColorGlow(nameColor) }}>
              {profile?.username ?? mp.guest}
            </b>
            {tierMark && <VerifiedBadge size={18} tone={tierMark === 'owner' ? 'owner' : 'staff'} />}
          </span>
          {rank && <span className="vmm-rank">{rank}</span>}
          <span className="vmm-xp">
            <b>{fmt(info.xp)} XP</b> · {info.max ? mp.maxLevel : mp.xpLeft.replace('{n}', fmt(info.toNext))}
          </span>
        </span>
        <Icon name="chevronRight" size={18} weight={2} className="vmm-chev" />
      </button>

      <div className="vmm-wallet">
        <button type="button" className="vmm-gold" onClick={onHistory} aria-label={`${mp.coinHistory.label}: ${coins ?? ''}`} data-testid="menu-balance">
          <CoinArt />
          <span><b>{coins == null ? '—' : fmt(coins)}</b><small>{mp.coinsUnit}</small></span>
          <Icon name="chevronRight" size={16} weight={2.2} />
        </button>
        <button type="button" className="vmm-shop" onClick={onShop} aria-label={mp.coinShop.label} data-testid="menu-shop">
          <Icon name="bag" size={20} weight={2.2} />
          <span>{mp.shopShort}</span>
        </button>
      </div>
    </section>
  );
}

interface MorePanelProps {
  isOwner?: boolean;
  /** Admins and the owner: the economy page (admins see only the gift catalogue there). */
  isAdmin?: boolean;
  isMod?: boolean;
  onEconomyClick?: () => void;
  onShopClick?: () => void;
  onReplaysClick?: () => void;
  onClansClick?: () => void;
  onLeaderboardClick?: () => void;
  onMessagesClick?: () => void;
  onProfileClick?: () => void;
  onModClick?: () => void;
}

const LANGS: { value: Lang; label: string }[] = [
  { value: 'ka', label: 'ქართული' },
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'Русский' },
];
type Theme = 'void-neon' | 'minimal-glass' | 'graphite';
/** Each theme in three colours, for its preview (the real ones live in ThemeProvider). */
const THEMES: { value: Theme; name: string; bg: string; a: string; b: string }[] = [
  { value: 'void-neon', name: 'Void Neon', bg: 'linear-gradient(160deg, #1d0850, #03000d 75%)', a: '#9b00ff', b: '#00e5ff' },
  { value: 'minimal-glass', name: 'Glass', bg: 'linear-gradient(160deg, #3a4270, #0f1629 80%)', a: '#a78bfa', b: '#22d3ee' },
  { value: 'graphite', name: 'Graphite', bg: 'linear-gradient(160deg, #2b303c, #0b0d12 80%)', a: '#6b8afd', b: '#94a3b8' },
];

export function MorePanel({ isOwner = false, isAdmin = false, isMod = false, onEconomyClick, onShopClick, onReplaysClick, onClansClick, onLeaderboardClick, onMessagesClick, onProfileClick, onModClick }: MorePanelProps) {
  const { morePanelOpen, closeMoreMenu } = useSocialStore();
  const unreadDm = useSocialStore(s => s.unreadDmCount);
  const openReports = useModQuickStore(st => st.counts?.openReports ?? 0);
  const shieldHidden = useModQuickStore(st => st.hidden);
  const setShieldHidden = useModQuickStore(st => st.setHidden);
  const profileId = useAuthStore(s => s.profile?.id ?? null);
  const logout = useAuthStore(s => s.logout);
  const mp = useT().morePanel;
  const sfxEnabled = useSettingsStore(s => s.sfxEnabled);
  const musicEnabled = useSettingsStore(s => s.musicEnabled);
  const themeMode = (useSettingsStore(s => s.themeMode) ?? 'void-neon') as Theme;
  const updateSettings = useSettingsStore(s => s.update);
  const lessMotion = useSettingsStore(s => s.reduceAnimations);
  const vibration = useFxSettings(s => s.vibration);
  const setFx = useFxSettings(s => s.set);
  const lang = useLangStore(s => s.lang);
  const setLang = useLangStore(s => s.setLang);
  const still = useReducedMotion() || lessMotion;
  // Scroll lock, Escape, focus kept inside and put back.
  const panelRef = useOverlay(morePanelOpen, closeMoreMenu);

  const [showSettings, setShowSettings] = useState(false);
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [showCoinHistory, setShowCoinHistory] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showSeasonPass, setShowSeasonPass] = useState(false);
  const [showReferral, setShowReferral] = useState(false);
  const [showVip, setShowVip] = useState(false);

  // On a phone the menu covers the screen (no backdrop to tap), so a swipe to the left closes it too. Either way the
  // touches stop here: the app swipes between tabs on a horizontal drag, and the page behind must not move.
  const from = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => { e.stopPropagation(); from.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }; };
  const onTouchEnd = (e: TouchEvent) => {
    e.stopPropagation();
    const a = from.current; from.current = null;
    if (!a || !morePanelOpen) return;
    const dx = e.changedTouches[0]!.clientX - a.x, dy = e.changedTouches[0]!.clientY - a.y;
    if (dx < -80 && Math.abs(dy) < -dx * 0.5) closeMoreMenu();
  };

  /** Every destination closes the menu first, then opens. */
  const open = (fn?: () => void) => () => { closeMoreMenu(); setTimeout(() => fn?.(), 220); };

  const economy = (isOwner || isAdmin) && !!onEconomyClick;
  const themeHint = themeMode === 'void-neon' ? mp.themeNeon : themeMode === 'graphite' ? mp.themeGraphite : mp.themeGlass;

  return (
    <>
      {/* In <body>, so that nothing of the page under it (the New Year lights) can be drawn over the menu. */}
      {createPortal(
        <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <AnimatePresence>
            {morePanelOpen && (
              <motion.div
                key="more-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: still ? 0 : 0.18 }}
                className="vmm-backdrop"
                data-testid="menu-backdrop"
                onClick={closeMoreMenu}
              />
            )}
            {morePanelOpen && (
              <motion.div
                key="more-panel"
                ref={panelRef}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={still ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 34 }}
                className="vm-more-panel vmk vmm"
                role="dialog"
                aria-modal="true"
                aria-labelledby="vmm-title"
                tabIndex={-1}
                data-testid="menu-panel"
                data-still={still ? 'true' : undefined}
              >
                <div className="vmm-edge" aria-hidden />
                <header className="vmm-top safe-top-plus-3">
                  <h2 id="vmm-title">{mp.menuTitle}</h2>
                  <button type="button" className="vmm-x" onClick={closeMoreMenu} aria-label={mp.close} data-testid="menu-close">
                    <Icon name="close" size={20} />
                  </button>
                </header>

                <div className="vmm-body">
                  {/* A restricted player can still open this menu, so it is the one place an appeal is
                      reachable from. Renders nothing at all for everyone else. */}
                  <AppealPanel />

                  <Hero onProfile={open(onProfileClick)} onHistory={open(() => setShowCoinHistory(true))} onShop={open(onShopClick)} />

                  <nav className="vmm-grid vmm-rise" style={rise(1)} aria-label={mp.navTitle}>
                    <Tile icon="chat" color="#06b6d4" label={mp.messagesShort} count={unreadDm} onClick={open(onMessagesClick)} />
                    <Tile icon="users" color="#f0524f" label={mp.clans.label} onClick={open(onClansClick)} />
                    <Tile icon="trophy" color="#e3a008" label={mp.top.label} onClick={open(onLeaderboardClick)} />
                    <Tile icon="star" color="#f97316" label={mp.achievements.label} onClick={open(() => setShowAchievements(true))} />
                    <Tile icon="play" color="#6366f1" label={mp.historyShort} badge="NEW" onClick={open(onReplaysClick)} />
                    <Tile icon="userPlus" color="#ec4899" label={mp.inviteShort} badge="HOT" onClick={open(() => setShowReferral(true))} />
                  </nav>

                  {/* One block for staff: both panels, the floating shield and (admins) the economy page. */}
                  {(isMod || economy) && (
                    <Group title={mp.moderation.label} n={2} testId="menu-staff" staff>
                      <div className="vmm-card">
                        {isMod && (
                          <div className="vmm-panels">
                            <button type="button" onClick={open(() => useModQuickStore.getState().openPanel())} data-testid="menu-quick-panel">
                              <Icon name="shield" size={22} weight={2} />
                              <span>{mp.quickPanel}</span>
                              {openReports > 0 && <span className="vmm-count">{openReports}</span>}
                            </button>
                            {onModClick && (
                              <button type="button" onClick={open(onModClick)} data-testid="menu-full-panel">
                                <Icon name="settings" size={22} weight={2} />
                                <span>{mp.fullPanel}</span>
                              </button>
                            )}
                          </div>
                        )}
                        {economy && <Row icon="crown" color="#fbbf24" label={mp.economyAdmin.label} onClick={open(onEconomyClick)} />}
                        {isMod && <SwitchRow icon="shieldCheck" color="#ff6f8a" label={mp.shield} on={!shieldHidden} onChange={v => setShieldHidden(!v)} testId="menu-shield" />}
                      </div>
                    </Group>
                  )}

                  <Group title={mp.gameTitle} n={3}>
                    <div className="vmm-card">
                      <Row icon="info" color="#22d3ee" label={mp.howToPlay.label} sub={mp.howSub} onClick={open(() => setShowHowToPlay(true))} />
                      <Row icon="ticket" color="#e879f9" label={mp.seasonLeaderboard.label} sub={mp.seasonSub} onClick={open(() => setShowSeasonPass(true))} />
                    </div>
                  </Group>

                  <Group title={mp.accountTitle} n={4}>
                    <div className="vmm-card">
                      <Row icon="edit" color="#c084fc" label={mp.profileEdit.label} sub={mp.editSub} onClick={open(() => setShowProfileEdit(true))} />
                      <Row icon="shieldCheck" color="#60a5fa" label={mp.verification} sub={mp.verifySub} badge="VIP" onClick={open(() => setShowVip(true))} />
                      <Row icon="coin" color="#fbbf24" label={mp.coinHistory.label} sub={mp.historySub} onClick={open(() => setShowCoinHistory(true))} />
                    </div>
                  </Group>

                  <Group title={mp.settingsTitle} n={5}>
                    <div className="vmm-card">
                      <SwitchRow icon="volume" color="#34d399" label={mp.sfx} on={sfxEnabled} onChange={v => { updateSettings({ sfxEnabled: v }); onSettingsChange(); }} />
                      <SwitchRow icon="vibrate" color="#38bdf8" label={mp.vibeLabel} on={vibration} onChange={v => setFx({ vibration: v })} />
                      <SwitchRow icon="music" color="#f472b6" label={mp.music} on={musicEnabled} onChange={v => { updateSettings({ musicEnabled: v }); onSettingsChange(); }} />
                      <Row icon="settings" color="#94a3b8" label={mp.allSettings} onClick={open(() => setShowSettings(true))} />
                    </div>
                    <div className="vmm-card vmm-prefs">
                      <p><span>{mp.design}</span><small>{themeHint}</small></p>
                      <div className="vmm-themes">
                        <SegmentedControl<Theme>
                          label={mp.design}
                          value={themeMode}
                          onChange={v => updateSettings({ themeMode: v })}
                          options={THEMES.map(th => ({
                            value: th.value,
                            label: (
                              <span className="vmm-theme">
                                <span aria-hidden style={{ background: th.bg, '--a': th.a, '--b': th.b } as CSSProperties}><i /><i /><i /></span>
                                {th.name}
                              </span>
                            ),
                          }))}
                        />
                      </div>
                      <p><span>{mp.language}</span></p>
                      <SegmentedControl<Lang> label={mp.language} value={lang} onChange={setLang} options={LANGS} />
                    </div>
                  </Group>

                  <footer className="vmm-foot vmm-rise" style={rise(6)}>
                    <button type="button" className="vmm-logout" onClick={() => { logout(); closeMoreMenu(); }} data-testid="menu-logout">
                      <Icon name="logout" size={17} weight={2} />
                      {mp.logout}
                    </button>
                    <p className="vmm-brand">Void Mafia</p>
                    <p className="vmm-ver">{CLIENT_VERSION}</p>
                  </footer>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body,
      )}

      <SettingsPanel open={showSettings} onClose={() => setShowSettings(false)} />
      {showProfileEdit && <ProfileEditPanel onClose={() => setShowProfileEdit(false)} />}
      <CoinHistoryModal open={showCoinHistory} onClose={() => setShowCoinHistory(false)} />
      <HowToPlayModal open={showHowToPlay} onClose={() => setShowHowToPlay(false)} />
      <AchievementsModal open={showAchievements} onClose={() => setShowAchievements(false)} profileId={profileId} />
      <SeasonPassModal open={showSeasonPass} onClose={() => setShowSeasonPass(false)} />
      <ReferralModal open={showReferral} onClose={() => setShowReferral(false)} />
      <VipSheet open={showVip} onClose={() => setShowVip(false)} />
    </>
  );
}
