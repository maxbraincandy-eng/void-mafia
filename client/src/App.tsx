import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { lazyRetry } from '@/lib/chunk';
import { lz } from '@/lib/lz';
import { Pane } from '@/components/PaneBoundary';
import { createPortal } from 'react-dom';
import { useGameStore, hasPendingSession } from '@/store/gameStore';
import clsx from 'clsx';
import { useAuthStore } from '@/store/authStore';
import { useNameColorStore } from '@/store/nameColorStore';
import { useSocialStore } from '@/store/socialStore';
import { useModQuickStore } from '@/store/modQuickStore';
import { useHermesStore } from '@/store/hermesStore';
import { DmPopup } from '@/components/social/DmPopup';
import { LoginPage } from '@/pages/LoginPage';
import { CommunityPage } from '@/pages/CommunityPage';
import { BottomNav, NavTab } from '@/components/layout/BottomNav';
import { SideNav } from '@/components/layout/SideNav';
import { useCheckersStore } from '@/store/checkersStore';
import { useLudoStore } from '@/store/ludoStore';
import { useJokerStore } from '@/store/jokerStore';
import { useWWWStore } from '@/store/wwwStore';
import { useUnoStore } from '@/store/unoStore';
import { FriendRequestOverlay } from '@/components/social/FriendRequestOverlay';
import { GameInviteOverlay } from '@/components/social/GameInviteOverlay';
import { SystemAnnounce } from '@/components/ui/SystemAnnounce';
import { GlobalMicTapPrompt } from '@/components/game/MicTapButton';
import { FriendActiveToast } from '@/components/social/FriendActiveToast';
import { ConnectionBar } from '@/components/ui/ConnectionBar';
import { LiveOverlay } from '@/components/live/LiveOverlay';
import { EventHost } from '@/components/events/EventHost';
import { CalendarSheet } from '@/components/newyear/Calendar';
import { NewYearMidnight } from '@/components/newyear/NewYearMidnight';
import { isMafiaNewYear } from '@/lib/newYear';
import { GiftHost } from '@/components/gifts/GiftHost';
import { ModAlertPanel } from '@/components/ui/ModAlertPanel';
import { RoomNotices } from '@/components/RoomNotices';
import { useBlackoutStore } from '@/store/blackoutStore';
import { AliasNotice } from '@/components/alias/AliasNotice';
import { TableClosedNotice } from '@/components/owner/TableClosedNotice';
import { TableNotices } from '@/components/ui/TableNotices';
import { useStealthRestore } from '@/hooks/useStealthRestore';
import { WatchChoice } from '@/components/ui/WatchChoice';
import { useAliasStore } from '@/store/aliasStore';
import { useGameDock, useDockPill } from '@/store/gameDockStore';
import { setScreenAwake } from '@/lib/screenAwake';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useTokoStore } from '@/store/tokoStore';
import { useIceStore } from '@/store/iceStore';
import { useBxStore } from '@/store/bxStore';
import { useGalStore } from '@/store/galStore';
import { useTelStore } from '@/store/telStore';
import { useAucStore } from '@/store/aucStore';
import { useTrustStore } from '@/store/trustStore';
import { useIdentityStore, joinFromLink } from '@/store/identityStore';
import { useDecodeStore, joinFromLink as joinDecodeLink } from '@/store/decodeStore';
import { useRingStore, joinFromLink as joinRingLink } from '@/store/ringStore';
import { useMineStore, joinFromLink as joinMineLink } from '@/store/mineStore';
import { useOneStore } from '@/store/oneStore';
import { useGspStore } from '@/store/gspStore';
import { useCourtStore } from '@/store/courtStore';
import { useAgStore } from '@/store/agStore';
import { useMfnStore } from '@/store/mfnStore';
import { useBnkStore } from '@/store/bnkStore';
import { useLkStore } from '@/store/lkStore';
import { useGuessStore } from '@/store/guessStore';
import { useSpyfallStore } from '@/store/spyfallStore';
import { usePokerStore } from '@/store/pokerStore';
import { useLiesStore } from '@/store/liesStore';
import { SxvaMafiaKickedNotice } from '@/components/sxvamafia/SxvaMafiaKickedNotice';
import { useSxvaMafiaStore } from '@/store/sxvaMafiaStore';
import { useWatchPartyStore } from '@/store/watchPartyStore';
import { useDrawStore } from '@/store/drawStore';
import { useCodenamesStore } from '@/store/codenamesStore';
// The two games that have rooms — with voices — are drawn from here and not from the Games page, so that a
// room outlives the page: see store/gameDockStore.ts. They load when first opened, like any other game.
const SenseiGame = lazyRetry(() => import('@/components/sensei/SenseiGame').then(m => ({ default: m.SenseiGame })));
const YavelaGame = lazyRetry(() => import('@/components/yavela/YavelaGame').then(m => ({ default: m.YavelaGame })));
const TokoGame = lazyRetry(() => import('@/components/toko/TokoGame').then(m => ({ default: m.TokoGame })));
const IceGame = lazyRetry(() => import('@/components/ice/IceGame').then(m => ({ default: m.IceGame })));
const AucGame = lazyRetry(() => import('@/components/auction/AucGame').then(m => ({ default: m.AucGame })));
const DecodeGame = lazyRetry(() => import('@/components/decode/DecodeGame').then(m => ({ default: m.DecodeGame })));
const RingGame = lazyRetry(() => import('@/components/ring/RingGame').then(m => ({ default: m.RingGame })));
const MineGame = lazyRetry(() => import('@/components/mine/MineGame').then(m => ({ default: m.MineGame })));
const IdentityGame = lazyRetry(() => import('@/components/identity/IdentityGame').then(m => ({ default: m.IdentityGame })));
const TrustGame = lazyRetry(() => import('@/components/trust/TrustGame').then(m => ({ default: m.TrustGame })));
const BnkGame = lazyRetry(() => import('@/components/bunker/BnkGame').then(m => ({ default: m.BnkGame })));
const OneGame = lazyRetry(() => import('@/components/one/OneGame').then(m => ({ default: m.OneGame })));
const CourtGame = lazyRetry(() => import('@/components/court/CourtGame').then(m => ({ default: m.CourtGame })));
const AgGame = lazyRetry(() => import('@/components/ag/AgGame').then(m => ({ default: m.AgGame })));
const GspGame = lazyRetry(() => import('@/components/gsp/GspGame').then(m => ({ default: m.GspGame })));
const MfnGame = lazyRetry(() => import('@/components/mfn/MfnGame').then(m => ({ default: m.MfnGame })));
const LkGame = lazyRetry(() => import('@/components/lk/LkGame').then(m => ({ default: m.LkGame })));
const GuessGame = lazyRetry(() => import('@/components/guess/GuessGame').then(m => ({ default: m.GuessGame })));
const TelGame = lazyRetry(() => import('@/components/telephone/TelGame').then(m => ({ default: m.TelGame })));
const GalGame = lazyRetry(() => import('@/components/gallery/GalGame').then(m => ({ default: m.GalGame })));
const BxGame = lazyRetry(() => import('@/components/ballistix/BxGame').then(m => ({ default: m.BxGame })));
// Backrooms (3D horror mode) is lazy-loaded so Three.js stays out of the main bundle.
const Backrooms = lazyRetry(() => import('@/components/backrooms/Backrooms'));
const GanabSimulator = lazyRetry(() => import('@/components/ganab/GanabSimulator').then(m => ({ default: m.GanabSimulator })));
const VoidIQHubGlobal = lazyRetry(() => import('@/components/iq/VoidIQHub').then(m => ({ default: m.VoidIQHub })));
// Premium Worlds (flagship 3D social spaces) — also lazy-loaded.
const PremiumWorlds = lazyRetry(() => import('@/components/worlds/PremiumWorlds'));
// Character Creator (3D avatar) — lazy-loaded.
// Premium world display names (kept here so the invite prompt doesn't pull the
// lazy worlds chunk into the main bundle).
const PREMIUM_WORLD_NAMES: Record<string, string> = { beach_camp: 'Beach Camp 3D' };
import { attachGlobalClickSounds, onSettingsChange } from '@/lib/audioEngine';
import { useSettingsStore } from '@/store/settingsStore';
import { socket, emitWithAck } from '@/lib/socket';
import { setLiveKitVoiceMask } from '@/services/livekitVoice';
import { CLIENT_VERSION } from './version';
import { LevelRewardPopup } from '@/components/ui/LevelRewardPopup';
import { overlayOpen } from '@/lib/overlayGuard';
import { haptic } from '@/lib/haptics';
import { YourTurnToast } from '@/components/ui/YourTurnToast';
import { NotificationPrompt } from '@/components/ui/NotificationPrompt';
import { CallOverlay } from '@/components/social/CallOverlay';
import { MediaPermissionPrimer } from '@/components/ui/MediaPermissionPrimer';
import { useVoiceChat } from '@/hooks/useVoiceChat';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { ThemeProvider } from '@/components/ui/ThemeProvider';
import { PWAInstallBanner } from '@/components/ui/PWAInstallBanner';
import { tNow } from '@/store/langStore';

// Everything below loads on first use, not with the app: `lz` keeps the call sites unchanged (props pass through,
// each component brings its own Suspense). Pages and games are chunks; only the Community landing page, the nav and
// the always-on overlays stay in the entry bundle.
const LobbyPage = lz(() => import('@/pages/LobbyPage').then(m => m.LobbyPage));
const GamePage = lz(() => import('@/pages/GamePage').then(m => m.GamePage));
const RoomsPage = lz(() => import('@/pages/RoomsPage').then(m => m.RoomsPage));
const ProfilePage = lz(() => import('@/pages/ProfilePage').then(m => m.ProfilePage));
const ClansPage = lz(() => import('@/pages/ClansPage').then(m => m.ClansPage));
const LeaderboardPage = lz(() => import('@/pages/LeaderboardPage').then(m => m.LeaderboardPage));
const EconomyAdminPage = lz(() => import('@/pages/EconomyAdminPage').then(m => m.EconomyAdminPage));
const ReplaysPage = lz(() => import('@/pages/ReplaysPage').then(m => m.ReplaysPage));
const PublicProfilePage = lz(() => import('@/pages/PublicProfilePage').then(m => m.PublicProfilePage));
const MorePanel = lz(() => import('@/components/ui/MorePanel').then(m => m.MorePanel));
const PlayerProfileModal = lz(() => import('@/components/ui/PlayerProfileModal').then(m => m.PlayerProfileModal));
const DmPanel = lz(() => import('@/components/social/DmPanel').then(m => m.DmPanel));
const GamesPage = lz(() => import('@/pages/GamesPage').then(m => m.GamesPage));
const CoinShopModal = lz(() => import('@/components/ui/CoinShopModal').then(m => m.CoinShopModal));
const ShopSuccessModal = lz(() => import('@/components/ui/ShopSuccessModal').then(m => m.ShopSuccessModal));
const ModQuickPanel = lz(() => import('@/components/modquick/ModQuickPanel').then(m => m.ModQuickPanel));
const HermesToggle = lz(() => import('@/components/hermes/HermesToggle').then(m => m.HermesToggle));
const HermesPanel = lz(() => import('@/components/hermes/HermesPanel').then(m => m.HermesPanel));
const CheckersGame = lz(() => import('@/components/checkers/CheckersGame').then(m => m.CheckersGame));
const JokerGame = lz(() => import('@/components/joker/JokerGame').then(m => m.JokerGame));
const LudoGame = lz(() => import('@/components/ludo/LudoGame').then(m => m.LudoGame));
const WWWGame = lz(() => import('@/components/www/WWWGame').then(m => m.WWWGame));
const UnoGame = lz(() => import('@/components/uno/UnoGame').then(m => m.UnoGame));
const BlackoutGame = lz(() => import('@/components/blackout/BlackoutGame').then(m => m.BlackoutGame));
const AliasGame = lz(() => import('@/components/alias/AliasGame').then(m => m.AliasGame));
const SpyfallGame = lz(() => import('@/components/spyfall/SpyfallGame').then(m => m.SpyfallGame));
const PokerGame = lz(() => import('@/components/poker/PokerGame').then(m => m.PokerGame));
const LiesGame = lz(() => import('@/components/lies/LiesGame').then(m => m.LiesGame));
const SxvaMafiaGame = lz(() => import('@/components/sxvamafia/SxvaMafiaGame').then(m => m.SxvaMafiaGame));
const WatchPartyRoom = lz(() => import('@/components/watchparty/WatchPartyRoom').then(m => m.WatchPartyRoom));
const DrawGame = lz(() => import('@/components/draw/DrawGame').then(m => m.DrawGame));
const CodenamesGame = lz(() => import('@/components/codenames/CodenamesGame').then(m => m.CodenamesGame));
const VirtualSpace = lz(() => import('@/components/space/VirtualSpace').then(m => m.VirtualSpace));
// Panels that only matter once opened mount on first open (and stay mounted, so they can animate out).
function Once({ when, children }: { when: boolean; children: React.ReactNode }) {
  const seen = useRef(false);
  if (when) seen.current = true;
  return seen.current ? <>{children}</> : null;
}
function MoreGate(p: React.ComponentProps<typeof MorePanel>) { const o = useSocialStore(s => s.morePanelOpen); return <Once when={o}><MorePanel {...p} /></Once>; }
function HermesGate() { const o = useHermesStore(s => s.isOpen); return <Once when={o}><HermesPanel /></Once>; }
// Once the browser is idle, fetch the Games hub (the most-visited tab after the feed) so opening it is instant.
{ const idle = (window as any).requestIdleCallback as ((f: () => void, o?: { timeout: number }) => void) | undefined;
  const prefetch = () => { void import('@/pages/GamesPage').catch(() => {}); };
  if (idle) idle(prefetch, { timeout: 6000 }); else setTimeout(prefetch, 4000); }

// Version check: reload if server has newer build. Uses localStorage with 10-min TTL
// so iOS PWA app-restore-from-memory still re-checks (sessionStorage would persist there).
const _verCheckedAt = parseInt(localStorage.getItem('_vm_v_checked_at') ?? '0', 10);
if (Date.now() - _verCheckedAt > 10 * 60 * 1000) {
  fetch('/api/version')
    .then(r => r.json())
    .then((d: { build?: string }) => {
      localStorage.setItem('_vm_v_checked_at', String(Date.now()));
      if (d.build && d.build !== CLIENT_VERSION) {
        window.location.replace(window.location.href.split('?')[0] + '?v=' + d.build);
      }
    })
    .catch(() => { localStorage.setItem('_vm_v_checked_at', String(Date.now())); });
}

// Detect /u/:publicId deep link on initial load
const _initialPathMatch = window.location.pathname.match(/^\/u\/(\d+)$/);
const INITIAL_PUBLIC_ID: number | null = _initialPathMatch ? parseInt(_initialPathMatch[1]!, 10) : null;

// Detect referral code from URL
const _refMatch = new URLSearchParams(window.location.search).get('ref');
if (_refMatch && !localStorage.getItem('vm_pending_ref')) {
  localStorage.setItem('vm_pending_ref', _refMatch);
}

interface Toast {
  id: string;
  text: string;
  type: 'info' | 'success' | 'error';
}

function ToastLayer() {
  const toasts = useGameStore(s => s.toasts);
  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-[980] flex flex-col gap-2 items-center pointer-events-none" style={{ bottom: 'calc(108px + env(safe-area-inset-bottom, 0px))' }}>
      <AnimatePresence>
        {toasts.map((t: Toast) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            className={`
              glass-panel border px-5 py-3 rounded-xl text-sm font-display font-semibold tracking-wide
              max-w-sm text-center pointer-events-auto
              ${t.type === 'error' ? 'border-neon-red/40 text-neon-red shadow-neon-red'
                : t.type === 'success' ? 'border-neon-green/40 text-neon-green shadow-neon-green'
                : 'border-neon-cyan/30 text-white shadow-neon-cyan'}
            `}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const TOAST_MS = 5000;

function RoomInviteToast() {
  const { inviteToast, clearInviteToast } = useSocialStore();
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (!inviteToast) { setProgress(100); return; }
    setProgress(100);
    const start = Date.now();
    const tick = setInterval(() => {
      const pct = Math.max(0, 100 - ((Date.now() - start) / TOAST_MS) * 100);
      setProgress(pct);
    }, 50);
    const id = setTimeout(() => { clearInviteToast(); clearInterval(tick); }, TOAST_MS);
    return () => { clearTimeout(id); clearInterval(tick); };
  }, [inviteToast, clearInviteToast]);

  const handleJoin = () => {
    if (!inviteToast) return;
    const code = inviteToast.roomCode;
    const name = useAuthStore.getState().profile?.username ?? 'Player';
    clearInviteToast();
    // Use the store's joinRoom so the room state is actually set (entering the room).
    useGameStore.getState().joinRoom(code, name).catch(() => {});
  };

  return (
    <AnimatePresence>
      {inviteToast && (
        <motion.div
          key="invite-toast"
          initial={{ opacity: 0, y: -20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="fixed top-4 left-3 right-3 z-[201]"
          style={{ maxWidth: '360px', margin: '0 auto' }}
        >
          <div
            className="rounded-2xl overflow-hidden backdrop-blur-2xl"
            style={{
              background: 'rgba(8,4,22,0.97)',
              border: '1px solid rgba(250,204,21,0.35)',
              boxShadow: '0 0 32px rgba(250,204,21,0.12), 0 8px 32px rgba(0,0,0,0.6)',
            }}
          >
            <div className="flex items-center gap-3 px-3 py-3">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-xl flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #f59e0b, #78350f)' }}
              >
                {inviteToast.inviterAvatar.length > 2 ? '♛' : inviteToast.inviterAvatar}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 mb-0.5">
                  <span className="text-[11px] font-mono uppercase tracking-widest" style={{ color: 'rgba(250,204,21,0.5)' }}>
                    Room Invite
                  </span>
                </div>
                <p className="font-display text-sm font-bold text-white/90 truncate leading-tight">
                  {inviteToast.inviterName}
                </p>
                <p className="font-mono text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.40)' }}>
                  {inviteToast.playerCount}/{inviteToast.maxPlayers} players · {inviteToast.roomCode}
                </p>
              </div>
              <button
                onClick={handleJoin}
                className="px-3 py-1.5 rounded-lg text-[12px] font-mono font-bold shrink-0 transition-all active:scale-95"
                style={{ background: 'rgba(250,204,21,0.15)', border: '1px solid rgba(250,204,21,0.35)', color: 'rgba(250,204,21,0.9)' }}
              >
                Join
              </button>
              <button
                onClick={e => { e.stopPropagation(); clearInviteToast(); }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/20 hover:text-white/60 hover:bg-white/8 transition-all flex-shrink-0"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div className="h-0.5 w-full" style={{ background: 'rgba(255,255,255,0.04)' }}>
              <motion.div
                className="h-full"
                style={{
                  width: `${progress}%`,
                  background: 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                  transition: 'width 50ms linear',
                }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Swipe order mirrors the bottom bar left-to-right. Clans and Top are no longer
// in the bar — they are reached from the Mafia page — so they are not stops on
// the swipe path either; landing on one and swiping sideways would otherwise
// jump somewhere the gesture never promised.
const NAV_ORDER: NavTab[] = ['community', 'games', 'rooms', 'profile'];
// Tabs where a horizontal drag means something else, so it must NOT change tab.
// These are the screens built from rows that scroll sideways — the games hub has
// its category chips and the "recently played" strip, community its feed rails —
// and on a phone a drag on or near one of those reads as "scroll this row", not
// "leave this screen". Being thrown to another tab mid-scroll is the bug.
// Nothing is lost by opting out: the bottom nav already reaches every tab.
const NO_SWIPE_NAV: NavTab[] = ['community', 'games', 'economy', 'clans', 'leaderboard'];

function MainApp({ onOpenShop }: { onOpenShop: () => void }) {
  const [page, setPage] = useState<NavTab>('community');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [initialReplayId, setInitialReplayId] = useState<string | undefined>(undefined);
  const profile = useAuthStore(s => s.profile);
  const isMod   = profile?.isModerator ?? false;
  const isOwner = profile?.moderatorLevel === 'owner';
  const isAdminUp = isOwner || profile?.moderatorLevel === 'admin';
  // The owner's stealth is kept in the server's memory; put it back after a restart (see the hook).
  useStealthRestore(isOwner);
  const { openDmList, openMoreMenu } = useSocialStore();
  // Only whether a game is open matters here — following the match itself would redraw the whole app on every move of every game.
  const checkersMatch = useCheckersStore(s => !!s.match);
  const ludoMatch     = useLudoStore(s => !!s.match);
  const jokerMatch    = useJokerStore(s => !!s.match);
  const wwwMatch      = useWWWStore(s => !!s.match);
  const unoMatch      = useUnoStore(s => !!s.match);
  const blackoutMatch = useBlackoutStore(s => !!s.match);
  const aliasMatch    = useAliasStore(s => !!s.match);
  // Minimized, the table is still there (and still on its voice) but the app is free to be used.
  const aliasMinimized = useAliasStore(s => s.minimized);
  const wwwMinimized = useWWWStore(s => s.minimized);
  const spyfallMinimized = useSpyfallStore(s => s.minimized);
  const cnMinimized = useCodenamesStore(s => s.minimized);
  const drawMinimized = useDrawStore(s => s.minimized);
  const liesMinimized = useLiesStore(s => s.minimized);
  const spyfallMatch  = useSpyfallStore(s => !!s.match);
  const pokerTable    = usePokerStore(s => !!s.table);
  const liesMatch     = useLiesStore(s => !!s.match);
  const xmMatch       = useSxvaMafiaStore(s => !!s.match);
  const wpMatch       = useWatchPartyStore(s => !!s.match);
  const drawMatch     = useDrawStore(s => !!s.match);
  const cnMatch       = useCodenamesStore(s => !!s.match);
  // Sensei's and Yavela's rooms: which is open, and whether it is put aside while the room is held.
  const dockOpen = useGameDock(s => s.open);
  const dockAside = useGameDock(s => s.minimized);
  useEffect(() => { setScreenAwake('game', !!dockOpen && !dockAside); return () => setScreenAwake('game', false); }, [dockOpen, dockAside]);
  const dockPill = useDockPill();
  const senseiRoomId = useSenseiCoopStore(s => s.room?.id ?? null);
  const yavelaRoomId = useYavelaStore(s => s.room?.id ?? null);
  const tokoRoomId = useTokoStore(s => s.room?.id ?? null);
  const iceRoomId = useIceStore(s => s.room?.id ?? null);
  const bxRoomId = useBxStore(s => s.room?.id ?? null);
  const galRoomId = useGalStore(s => s.room?.id ?? null);
  const telRoomId = useTelStore(s => s.room?.id ?? null);
  const aucRoomId = useAucStore(s => s.room?.id ?? null);
  const trustRoomId = useTrustStore(s => s.room?.id ?? null);
  const identityRoomId = useIdentityStore(s => s.room?.id ?? null);
  const signedIn = useAuthStore(s => s.profile?.username ?? null);
  // an invite link to a «ვინ ვარ მე?» room
  useEffect(() => { if (signedIn) void joinFromLink(signedIn).then(ok => { if (ok) useGameDock.getState().show('identity'); }); }, [signedIn]);
  const ringRoomId = useRingStore(s => s.room?.id ?? null);
  useEffect(() => { if (signedIn) void joinRingLink(signedIn).then(ok => { if (ok) useGameDock.getState().show('ring'); }); }, [signedIn]);
  const mineRoomId = useMineStore(s => s.room?.id ?? null);
  useEffect(() => { if (signedIn) void joinMineLink(signedIn).then(ok => { if (ok) useGameDock.getState().show('mine'); }); }, [signedIn]);
  const decodeRoomId = useDecodeStore(s => s.room?.id ?? null);
  // an invite link to a «გაშიფრე» room
  useEffect(() => { if (signedIn) void joinDecodeLink(signedIn).then(ok => { if (ok) useGameDock.getState().show('decode'); }); }, [signedIn]);
  const oneRoomId = useOneStore(s => s.room?.id ?? null);
  const gspRoomId = useGspStore(s => s.room?.id ?? null);
  const courtRoomId = useCourtStore(s => s.room?.id ?? null);
  const agRoomId = useAgStore(s => s.room?.id ?? null);
  const mfnRoomId = useMfnStore(s => s.room?.id ?? null);
  const bnkRoomId = useBnkStore(s => s.room?.id ?? null);
  const guessRoomId = useGuessStore(s => s.room?.id ?? null);
  const lkRoomId = useLkStore(s => s.room?.id ?? null);
  // A room the server hands back after a reload or a dropped connection is walked back into, as ალიასი
  // is: its overlay is drawn from the store, so that is all it takes. Only a room that has just appeared
  // counts — one that is being left is still in the store for a moment after its overlay is gone.
  const prevRooms = useRef<{ mine: string | null; ring: string | null; sensei: string | null; yavela: string | null; toko: string | null; ice: string | null; bx: string | null; gal: string | null; tel: string | null; auc: string | null; trust: string | null; decode: string | null; identity: string | null; one: string | null; gsp: string | null; mfn: string | null; bnk: string | null; guess: string | null; lk: string | null; court: string | null; ag: string | null }>({ mine: null, ring: null, sensei: null, yavela: null, toko: null, ice: null, bx: null, gal: null, tel: null, auc: null, trust: null, decode: null, identity: null, one: null, gsp: null, mfn: null, bnk: null, guess: null, lk: null, court: null, ag: null });
  useEffect(() => {
    const prev = prevRooms.current;
    prevRooms.current = { mine: mineRoomId, ring: ringRoomId, sensei: senseiRoomId, yavela: yavelaRoomId, toko: tokoRoomId, ice: iceRoomId, bx: bxRoomId, gal: galRoomId, tel: telRoomId, auc: aucRoomId, trust: trustRoomId, decode: decodeRoomId, identity: identityRoomId, one: oneRoomId, gsp: gspRoomId, mfn: mfnRoomId, bnk: bnkRoomId, guess: guessRoomId, lk: lkRoomId, court: courtRoomId, ag: agRoomId };
    if (useGameDock.getState().open) return;
    if (senseiRoomId && !prev.sensei) useGameDock.getState().show('sensei');
    else if (yavelaRoomId && !prev.yavela) useGameDock.getState().show('yavela');
    else if (tokoRoomId && !prev.toko) useGameDock.getState().show('toko');
    else if (iceRoomId && !prev.ice) useGameDock.getState().show('ice');
    else if (bxRoomId && !prev.bx) useGameDock.getState().show('bx');
    else if (galRoomId && !prev.gal) useGameDock.getState().show('gal');
    else if (telRoomId && !prev.tel) useGameDock.getState().show('tel');
    else if (aucRoomId && !prev.auc) useGameDock.getState().show('auc');
    else if (trustRoomId && !prev.trust) useGameDock.getState().show('trust');
    else if (identityRoomId && !prev.identity) useGameDock.getState().show('identity');
    else if (mineRoomId && !prev.mine) useGameDock.getState().show('mine');
    else if (ringRoomId && !prev.ring) useGameDock.getState().show('ring');
    else if (decodeRoomId && !prev.decode) useGameDock.getState().show('decode');
    else if (oneRoomId && !prev.one) useGameDock.getState().show('one');
    else if (gspRoomId && !prev.gsp) useGameDock.getState().show('gsp');
    else if (courtRoomId && !prev.court) useGameDock.getState().show('court');
    else if (agRoomId && !prev.ag) useGameDock.getState().show('ag');
    else if (mfnRoomId && !prev.mfn) useGameDock.getState().show('mfn');
    else if (bnkRoomId && !prev.bnk) useGameDock.getState().show('bnk');
    else if (guessRoomId && !prev.guess) useGameDock.getState().show('guess');
    else if (lkRoomId && !prev.lk) useGameDock.getState().show('lk');
  }, [mineRoomId, ringRoomId, senseiRoomId, yavelaRoomId, tokoRoomId, iceRoomId, bxRoomId, galRoomId, telRoomId, aucRoomId, trustRoomId, identityRoomId, decodeRoomId, oneRoomId, gspRoomId, mfnRoomId, bnkRoomId, guessRoomId, lkRoomId, courtRoomId, agRoomId]);
  const inGame = !!(checkersMatch || ludoMatch || jokerMatch || (wwwMatch && !wwwMinimized) || unoMatch || blackoutMatch || (aliasMatch && !aliasMinimized) || (spyfallMatch && !spyfallMinimized) || (liesMatch && !liesMinimized) || xmMatch || (drawMatch && !drawMinimized) || (cnMatch && !cnMinimized) || pokerTable);
  // A full-screen game hides the pages: their moving decoration (snow, lights) stops while it does, so it does not take
  // processor time from the game and its voice (NewYearLayer reads the mark).
  const covered = inGame || (!!dockOpen && !dockAside);
  useEffect(() => { document.documentElement.toggleAttribute('data-covered', covered); }, [covered]);
  // A table that is held while the app is used leaves a strip at the top: content starts below it rather than under it.
  const tablePill = !!((aliasMatch && aliasMinimized) || (liesMatch && liesMinimized) || (drawMatch && drawMinimized) || (cnMatch && cnMinimized) || (spyfallMatch && spyfallMinimized) || (wwwMatch && wwwMinimized));
  // a table or room is held: the app does not reload itself meanwhile (lib/chunk.ts)
  const atTable = inGame || !!dockOpen || tablePill;
  useEffect(() => { document.documentElement.toggleAttribute('data-busy', atTable); }, [atTable]);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [spaceCode, setSpaceCode] = useState<string | null>(null);
  const [backroomsOpen, setBackroomsOpen] = useState(false);
  const [ganabGlobalOpen, setGanabGlobalOpen] = useState(false);
  const [voidIqGlobalOpen, setVoidIqGlobalOpen] = useState(false);
  const [premiumOpen, setPremiumOpen] = useState(false);
  // Full screens that are not `covered`: the level popup waits for these too (LevelRewardPopup).
  const immersive = spaceOpen || backroomsOpen || premiumOpen || wpMatch;
  useEffect(() => { document.documentElement.toggleAttribute('data-immersive', immersive); return () => { document.documentElement.removeAttribute('data-immersive'); }; }, [immersive]);
  const [premiumWorldId, setPremiumWorldId] = useState<string | null>(null);
  const [worldInvite, setWorldInvite] = useState<{ worldId: string; fromName: string } | null>(null);
  const [spaceInvite, setSpaceInvite] = useState<{ spaceId: string; code: string; name: string; icon: string; fromName: string } | null>(null);

  // Push notifications are ON by default — mounting the hook app-wide runs its
  // auto-subscribe (silent when already granted, one-shot gesture prompt otherwise).
  usePushNotifications();

  // Deep link: voidmafia.one/lounge/CODE → open that space directly.
  useEffect(() => {
    const m = window.location.pathname.match(/^\/lounge\/([A-Za-z0-9-]+)/);
    if (m) {
      setSpaceCode(m[1].toUpperCase());
      setSpaceOpen(true);
      window.history.replaceState({}, '', '/');
    }
  }, []);

  // Seed my own equipped name color into the app-wide resolver so it shows
  // everywhere immediately (no fetch flash) and updates when I re-equip.
  useEffect(() => {
    if (profile?.id) useNameColorStore.getState().setLocal(profile.id, profile.cosmetics?.equippedNameColor ?? null);
  }, [profile?.id, profile?.cosmetics?.equippedNameColor]);


  // Incoming space invite → strict centered overlay (Accept / Reject).
  useEffect(() => {
    const onInvited = (data: { spaceId: string; code: string; name: string; icon: string; fromName: string }) => {
      setSpaceInvite(data);
    };
    (socket as any).on('space:invited', onInvited);
    const onWorldInvited = (data: { worldId: string; fromName: string }) => setWorldInvite(data);
    (socket as any).on('world:invited', onWorldInvited);
    return () => { (socket as any).off('space:invited', onInvited); (socket as any).off('world:invited', onWorldInvited); };
  }, []);

  // Presence "Join" → open the requested lounge by code from anywhere.
  const loungeJoinCode = useSocialStore(s => s.loungeJoinCode);
  const clearLoungeJoin = useSocialStore(s => s.clearLoungeJoin);
  useEffect(() => {
    if (!loungeJoinCode) return;
    setSpaceCode(loungeJoinCode.toUpperCase());
    setSpaceOpen(true);
    clearLoungeJoin();
  }, [loungeJoinCode, clearLoungeJoin]);

  // @virtual-space mention → open VS lobby from anywhere.
  const openSpaceRequested = useSocialStore(s => s.openSpaceRequested);
  const clearOpenSpace = useSocialStore(s => s.clearOpenSpace);
  useEffect(() => {
    if (!openSpaceRequested) return;
    setSpaceOpen(true);
    clearOpenSpace();
  }, [openSpaceRequested, clearOpenSpace]);

  // @ganabsimulator mention → open the Ganab Simulator from anywhere.
  const openGanabRequested = useSocialStore(s => s.openGanabRequested);
  const clearOpenGanab = useSocialStore(s => s.clearOpenGanab);
  useEffect(() => {
    if (!openGanabRequested) return;
    setGanabGlobalOpen(true);
    clearOpenGanab();
  }, [openGanabRequested, clearOpenGanab]);

  // Void-IQ / IQ-test link in community text → open VOID IQ from anywhere.
  const openVoidIQRequested = useSocialStore(s => s.openVoidIQRequested);
  const clearOpenVoidIQ = useSocialStore(s => s.clearOpenVoidIQ);
  useEffect(() => {
    if (!openVoidIQRequested) return;
    setVoidIqGlobalOpen(true);
    clearOpenVoidIQ();
  }, [openVoidIQRequested, clearOpenVoidIQ]);

  // Auto-dismiss the invite after 15 seconds if unanswered.
  useEffect(() => {
    if (!spaceInvite) return;
    const t = setTimeout(() => setSpaceInvite(null), 15000);
    return () => clearTimeout(t);
  }, [spaceInvite]);

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const swipeLocked = useRef(false);

  const navigate = useCallback((tab: NavTab) => {
    // ჩათი is an overlay, not a page: it opens on top of wherever you
    // were, and closing it puts you back there rather than on a blank tab.
    if (tab === 'chat') { openDmList(); return; }
    const from = NAV_ORDER.indexOf(page);
    const to   = NAV_ORDER.indexOf(tab);
    setDirection(to >= from ? 1 : -1);
    if (tab !== 'replays') setInitialReplayId(undefined);
    setPage(tab);
  }, [page, openDmList]);

  function navigateToReplay(gameId: string) {
    setInitialReplayId(gameId);
    setDirection(1);
    setPage('replays');
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipeLocked.current = false;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    // A full-screen panel (Logic Academy, Merge Evolution, Deathrun, …) is
    // portalled to <body>, but React still bubbles its touches up to here — so
    // without this check a swipe inside a panel navigated the tab underneath and
    // the panel appeared to close itself.
    if (overlayOpen()) return;
    if (swipeLocked.current || inGame || NO_SWIPE_NAV.includes(page)) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    const idx = NAV_ORDER.indexOf(page);
    if (dx < 0 && idx < NAV_ORDER.length - 1) {
      haptic('selection');
      navigate(NAV_ORDER[idx + 1]!);
    } else if (dx > 0 && idx > 0) {
      haptic('selection');
      navigate(NAV_ORDER[idx - 1]!);
    }
  }

  return (
    <div
      className="min-h-screen vm-main-pb vm-app-frame"
      // The "go back" pill of a room that is held (Alias, Sensei, Yavela) sits in the top strip: content starts below it rather than under it.
      style={tablePill || dockPill ? { paddingTop: 40 } : undefined}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Install banner — rooms tab only, outside AnimatePresence so it vanishes instantly on tab change */}
      {page === 'rooms' && <PWAInstallBanner />}
        {page === 'rooms'       && <Pane key="rooms" where="rooms" direction={direction}><RoomsPage onOpenClans={() => navigate('clans')} onOpenLeaderboard={() => navigate('leaderboard')} /></Pane>}
        {page === 'games'       && <Pane key="games" where="games" direction={direction}><GamesPage onOpenSpace={() => setSpaceOpen(true)} onOpenBackrooms={() => setBackroomsOpen(true)} onOpenWorlds={() => setPremiumOpen(true)} /></Pane>}
        {page === 'community'   && <Pane key="community" where="community" direction={direction}><CommunityPage /></Pane>}
        {page === 'clans'       && <Pane key="clans" where="clans" direction={direction}><ClansPage onBack={() => navigate('rooms')} /></Pane>}
        {page === 'replays'     && <Pane key={`replays-${initialReplayId ?? ''}`} where="replays" direction={direction}><ReplaysPage initialReplayId={initialReplayId} /></Pane>}
        {page === 'leaderboard' && <Pane key="leaderboard" where="leaderboard" direction={direction}><LeaderboardPage onBack={() => navigate('rooms')} /></Pane>}
        {page === 'profile'     && <Pane key="profile" where="profile" direction={direction}><ProfilePage onViewReplay={navigateToReplay} onOpenShop={onOpenShop} /></Pane>}
{page === 'economy' && isAdminUp && <Pane key="economy" where="economy" direction={direction}><EconomyAdminPage /></Pane>}
      {!inGame && <SideNav active={page} isMod={isMod} onChange={tab => navigate(tab)} onMoreClick={openMoreMenu} />}
      {!inGame && <div className="lg:hidden">{<BottomNav active={page} isMod={isMod} onChange={tab => navigate(tab)} onMoreClick={openMoreMenu} />}</div>}

      {/* Game overlays — rendered outside PageTransition so fixed inset-0 works correctly */}
      <AnimatePresence>{checkersMatch && <CheckersGame />}</AnimatePresence>
      <AnimatePresence>{jokerMatch    && <JokerGame />}</AnimatePresence>
      <AnimatePresence>{ludoMatch     && <LudoGame />}</AnimatePresence>
      <AnimatePresence>{wwwMatch      && <WWWGame />}</AnimatePresence>
      <AnimatePresence>{unoMatch      && <UnoGame />}</AnimatePresence>
      <AnimatePresence>{blackoutMatch && <BlackoutGame />}</AnimatePresence>
      <AnimatePresence>{aliasMatch    && <AliasGame />}</AnimatePresence>
      <AliasNotice />
      <TableClosedNotice />
      <TableNotices />
      <WatchChoice />
      {dockOpen && (
        <Suspense fallback={null}>
          {dockOpen === 'sensei' && <SenseiGame onClose={() => useGameDock.getState().close('sensei')} />}
          {dockOpen === 'yavela' && <YavelaGame onClose={() => useGameDock.getState().close('yavela')} />}
          {dockOpen === 'toko' && <TokoGame onClose={() => useGameDock.getState().close('toko')} />}
          {dockOpen === 'ice' && <IceGame onClose={() => useGameDock.getState().close('ice')} />}
          {dockOpen === 'bx' && <BxGame onClose={() => useGameDock.getState().close('bx')} />}
          {dockOpen === 'gal' && <GalGame onClose={() => useGameDock.getState().close('gal')} />}
          {dockOpen === 'tel' && <TelGame onClose={() => useGameDock.getState().close('tel')} />}
          {dockOpen === 'auc' && <AucGame onClose={() => useGameDock.getState().close('auc')} />}
          {dockOpen === 'mine' && <MineGame onClose={() => useGameDock.getState().close('mine')} />}
          {dockOpen === 'ring' && <RingGame onClose={() => useGameDock.getState().close('ring')} />}
          {dockOpen === 'decode' && <DecodeGame onClose={() => useGameDock.getState().close('decode')} />}
          {dockOpen === 'identity' && <IdentityGame onClose={() => useGameDock.getState().close('identity')} />}
          {dockOpen === 'trust' && <TrustGame onClose={() => useGameDock.getState().close('trust')} />}
          {dockOpen === 'one' && <OneGame onClose={() => useGameDock.getState().close('one')} />}
          {dockOpen === 'gsp' && <GspGame onClose={() => useGameDock.getState().close('gsp')} />}
          {dockOpen === 'court' && <CourtGame onClose={() => useGameDock.getState().close('court')} />}
          {dockOpen === 'ag' && <AgGame onClose={() => useGameDock.getState().close('ag')} />}
          {dockOpen === 'mfn' && <MfnGame onClose={() => useGameDock.getState().close('mfn')} />}
          {dockOpen === 'bnk' && <BnkGame onClose={() => useGameDock.getState().close('bnk')} />}
          {dockOpen === 'guess' && <GuessGame onClose={() => useGameDock.getState().close('guess')} />}
          {dockOpen === 'lk' && <LkGame onClose={() => useGameDock.getState().close('lk')} />}
        </Suspense>
      )}
      <AnimatePresence>{spyfallMatch  && <SpyfallGame />}</AnimatePresence>
      <AnimatePresence>{pokerTable    && <PokerGame />}</AnimatePresence>
      <SxvaMafiaKickedNotice />
      <AnimatePresence>{liesMatch     && <LiesGame />}</AnimatePresence>
      <AnimatePresence>{xmMatch       && <SxvaMafiaGame />}</AnimatePresence>
      <AnimatePresence>{wpMatch       && <WatchPartyRoom onClose={() => {}} />}</AnimatePresence>
      <AnimatePresence>{drawMatch     && <DrawGame />}</AnimatePresence>
      <AnimatePresence>{cnMatch       && <CodenamesGame />}</AnimatePresence>
      <AnimatePresence>{spaceOpen    && <VirtualSpace initialSpaceCode={spaceCode} onClose={() => { setSpaceOpen(false); setSpaceCode(null); }} />}</AnimatePresence>
      {backroomsOpen && (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,245,210,0.6)', fontFamily: 'monospace', letterSpacing: 3, fontSize: 13 }}>{tNow().misc.loading}</div>}>
          <Backrooms onClose={() => setBackroomsOpen(false)} />
        </Suspense>
      )}
      {ganabGlobalOpen && (
        <Suspense fallback={null}>
          <GanabSimulator onClose={() => setGanabGlobalOpen(false)} />
        </Suspense>
      )}
      {voidIqGlobalOpen && (
        <Suspense fallback={null}>
          <VoidIQHubGlobal onClose={() => setVoidIqGlobalOpen(false)} />
        </Suspense>
      )}
      {premiumOpen && (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#05060d', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(233,213,255,0.6)', fontFamily: 'monospace', letterSpacing: 3, fontSize: 13 }}>{tNow().misc.loading}</div>}>
          <PremiumWorlds initialWorldId={premiumWorldId} onClose={() => { setPremiumOpen(false); setPremiumWorldId(null); }} />
        </Suspense>
      )}
      {worldInvite && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 2900, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ width: 'min(320px,86vw)', borderRadius: 20, padding: '24px 20px', background: 'rgba(14,10,26,0.98)', border: '1px solid rgba(192,132,252,0.35)', textAlign: 'center', boxShadow: '0 16px 60px rgba(0,0,0,0.6)' }}>
            <div style={{ fontSize: 40, marginBottom: 6 }}>✨</div>
            <p style={{ fontFamily: '"Space Grotesk",sans-serif', fontWeight: 700, fontSize: 15, color: '#fff', marginBottom: 4 }}><b style={{ color: '#c084fc' }}>{worldInvite.fromName}</b> {tNow().misc.invitesYou}</p>
            <p style={{ fontFamily: 'monospace', fontSize: 13, color: '#c084fc', marginBottom: 20 }}>{PREMIUM_WORLD_NAMES[worldInvite.worldId] ?? 'Premium World'}</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { const inv = worldInvite; setWorldInvite(null); setPremiumWorldId(inv.worldId); setPremiumOpen(true); }}
                style={{ flex: 1, padding: '11px 0', borderRadius: 12, border: 'none', fontFamily: 'monospace', fontWeight: 700, fontSize: 13, color: '#fff', background: 'linear-gradient(135deg,#7c3aed,#c026d3)' }}>{tNow().misc.enter}</button>
              <button onClick={() => setWorldInvite(null)}
                style={{ flex: 1, padding: '11px 0', borderRadius: 12, fontFamily: 'monospace', fontWeight: 700, fontSize: 13, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.7)' }}>{tNow().misc.noBtn}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Space invite — strict centered overlay (auto-dismiss after 15s) */}
      {spaceInvite && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 2900, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            style={{ width: 'min(340px, 100%)', background: 'rgba(10,4,26,0.99)', border: '1px solid rgba(155,0,255,0.4)', borderRadius: 22, padding: '24px 20px', textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.7), 0 0 40px rgba(155,0,255,0.15)', overflow: 'hidden', position: 'relative' }}
          >
            {/* 15s countdown bar */}
            <motion.div initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: 15, ease: 'linear' }}
              style={{ position: 'absolute', top: 0, left: 0, height: 3, background: 'linear-gradient(90deg,#9b00ff,#00e5ff)' }} />
            <div style={{ fontSize: 40, marginBottom: 6 }}>{spaceInvite.icon}</div>
            <p style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>✦ Space Invite</p>
            <p style={{ fontFamily: '"Space Grotesk",sans-serif', fontWeight: 700, fontSize: 16, color: 'white', lineHeight: 1.3 }}>
              <b>{spaceInvite.fromName}</b> {tNow().misc.invitesYou}
            </p>
            <p style={{ fontFamily: 'monospace', fontSize: 13, color: '#c084fc', marginBottom: 20 }}>{spaceInvite.name}</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setSpaceInvite(null)}
                style={{ flex: 1, padding: '13px', borderRadius: 14, fontFamily: 'monospace', fontSize: 14, background: 'rgba(255,45,85,0.12)', border: '1px solid rgba(255,45,85,0.4)', color: '#ff2d55', cursor: 'pointer' }}>✕ Reject</button>
              <button onClick={() => { const inv = spaceInvite; setSpaceInvite(null); setSpaceCode(inv.code); setSpaceOpen(true); }}
                style={{ flex: 1, padding: '13px', borderRadius: 14, fontFamily: 'monospace', fontSize: 14, fontWeight: 700, background: 'rgba(0,255,136,0.16)', border: '1px solid rgba(0,255,136,0.45)', color: '#00ff88', cursor: 'pointer' }}>✓ Accept</button>
            </div>
          </motion.div>
        </div>,
        document.body
      )}
      <MoreGate
        isOwner={isOwner}
        isAdmin={isAdminUp}
        isMod={isMod}
        onEconomyClick={() => { setDirection(1); setPage('economy'); }}
        onShopClick={onOpenShop}
        onProfileClick={() => navigate('profile')}
        onModClick={() => useModQuickStore.getState().setFull(true)}
      />
      <YourTurnToast />
    </div>
  );
}

function ReconnectingOverlay() {
  const isReconnecting = useGameStore(s => s.isReconnecting);
  const isConnected = useGameStore(s => s.isConnected);
  const room = useGameStore(s => s.room);

  if (!room || !isReconnecting || isConnected) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[400] flex items-center justify-center pointer-events-none"
      style={{ background: 'rgba(3,0,13,0.72)', backdropFilter: 'blur(4px)' }}
    >
      <div className="flex flex-col items-center gap-3 px-6 py-6 rounded-2xl border border-neon-cyan/15 bg-void/80">
        <div className="w-8 h-8 border-2 border-neon-cyan/40 border-t-neon-cyan rounded-full animate-spin" />
        <p className="font-mono text-sm text-neon-cyan/80 tracking-widest uppercase">Reconnecting…</p>
        <p className="font-mono text-[12px] text-white/25">Your session is being restored</p>
      </div>
    </motion.div>
  );
}

function ResumingSplash({ subtitle }: { subtitle?: string }) {
  return (
    <div
      className="fixed inset-0 z-[500] flex flex-col items-center justify-center gap-5"
      style={{ background: '#03000d' }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse 70% 45% at 50% 50%, rgba(0,229,255,0.07) 0%, transparent 65%)' }}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative flex flex-col items-center gap-4"
      >
        {/* Logo art. Bigger than the emoji tile it replaced, because a
            photograph at 80px is just a smudge — this is the first thing anyone
            sees of the app and it should look like something. */}
        <motion.div
          animate={{ boxShadow: ['0 0 30px rgba(0,229,255,0.10)', '0 0 60px rgba(0,229,255,0.20)', '0 0 30px rgba(0,229,255,0.10)'] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="rounded-3xl overflow-hidden"
          style={{
            width: 132, height: 132,
            border: '1px solid rgba(0,229,255,0.22)',
            background: 'linear-gradient(135deg, rgba(0,229,255,0.10), rgba(155,0,255,0.08))',
          }}
        >
          <img
            src="/splash-art.jpg"
            alt=""
            width={132}
            height={132}
            className="w-full h-full object-cover"
            /* If the file is ever missing, fall back to the mark rather than
               leaving a broken-image box on the first screen of the app. */
            onError={e => {
              const el = e.currentTarget;
              el.style.display = 'none';
              const box = el.parentElement;
              if (box && !box.dataset.fallback) {
                box.dataset.fallback = '1';
                box.style.display = 'flex';
                box.style.alignItems = 'center';
                box.style.justifyContent = 'center';
                box.style.fontSize = '44px';
                box.textContent = '🎭';
              }
            }}
          />
        </motion.div>

        {/* Title */}
        <p
          className="font-display text-2xl font-black tracking-[0.25em] uppercase"
          style={{ color: 'rgba(255,255,255,0.92)', textShadow: '0 0 24px rgba(0,229,255,0.35)' }}
        >
          VOID MAFIA
        </p>

        {/* Subtitle / spinner */}
        <div className="flex items-center gap-2.5 mt-1">
          <motion.div
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
            className="w-1 h-1 rounded-full bg-neon-cyan/70"
          />
          <motion.div
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
            className="w-1 h-1 rounded-full bg-neon-cyan/70"
          />
          <motion.div
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
            className="w-1 h-1 rounded-full bg-neon-cyan/70"
          />
          {subtitle && (
            <p className="font-mono text-[11px] tracking-[0.2em] uppercase text-white/30 ml-1">
              {subtitle}
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function Screen({ publicProfileId, onClearPublicProfile, onOpenShop }: { publicProfileId: number | null; onClearPublicProfile: () => void; onOpenShop: () => void }) {
  const isAuthed = useAuthStore(s => s.isAuthed);
  const uid      = useAuthStore(s => s.uid);
  const authRetrying = useAuthStore(s => s.authRetrying);
  const isReconnecting = useGameStore(s => s.isReconnecting);
  const room = useGameStore(s => s.room);

  // If uid is saved but auth hasn't completed yet (socket still connecting),
  // show the logo splash instead of rendering LoginPage — this prevents
  // the iOS/Android autofill sheet from appearing on every app open.
  const [authTimedOut, setAuthTimedOut] = useState(false);
  useEffect(() => {
    if (isAuthed || !uid || authTimedOut) return;
    const t = setTimeout(() => setAuthTimedOut(true), 9000);
    return () => clearTimeout(t);
  }, [isAuthed, uid, authTimedOut]);

  if (publicProfileId) {
    return <PublicProfilePage publicId={publicProfileId} onEnterApp={onClearPublicProfile} />;
  }

  // Returning to an in-progress game
  if (!room && isReconnecting && hasPendingSession()) {
    return <ResumingSplash subtitle={tNow().misc.resumingGame} />;
  }

  // Saved session exists — wait for socket auth before showing login
  if (!isAuthed && uid && (!authTimedOut || authRetrying)) {
    return <ResumingSplash />;
  }

  if (!isAuthed) return <LoginPage />;
  if (room) {
    if (room.phase === 'lobby') return <LobbyPage />;
    return <GamePage />;
  }
  return <MainApp onOpenShop={onOpenShop} />;
}

function ModNoticeOverlay() {
  const { modNotice, dismissModNotice } = useGameStore(s => ({
    modNotice: s.modNotice,
    dismissModNotice: s.dismissModNotice,
  }));

  if (!modNotice) return null;

  const config = {
    ban:  { title: 'YOU HAVE BEEN BANNED',  color: 'text-neon-red',   border: 'border-neon-red/30',   bg: 'bg-neon-red/10',   icon: '🔨' },
    mute: { title: 'YOU HAVE BEEN MUTED',   color: 'text-neon-pink',  border: 'border-neon-pink/30',  bg: 'bg-neon-pink/10',  icon: '🔇' },
    warn: { title: 'WARNING',               color: 'text-yellow-400', border: 'border-yellow-400/30', bg: 'bg-yellow-400/10', icon: '⚠️' },
  } as const;
  const cfg = config[modNotice.type];

  const formatExpiry = (expiresAt?: number) => {
    if (!expiresAt) return null;
    const d = new Date(expiresAt);
    return d.toLocaleString();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
    >
      <motion.div
        initial={{ scale: 0.85, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className={clsx(
          'glass-panel rounded-2xl p-6 w-full max-w-sm border-2',
          cfg.border,
          cfg.bg,
        )}
      >
        <div className="text-center mb-4">
          <div className="text-4xl mb-2">{cfg.icon}</div>
          <h2 className={clsx('font-display font-bold tracking-widest text-lg', cfg.color)}>
            {cfg.title}
          </h2>
        </div>

        <div className="space-y-2 mb-5">
          {modNotice.type === 'warn' && modNotice.category && modNotice.category !== 'other' && (
            <div className={clsx('rounded-xl p-3 border', cfg.border)}>
              <p className="text-white/40 text-[12px] font-mono uppercase tracking-widest mb-0.5">Category</p>
              <p className="text-white text-sm font-mono capitalize">{modNotice.category.replace(/_/g, ' ')}</p>
            </div>
          )}
          <div className={clsx('rounded-xl p-3 border', cfg.border)}>
            <p className="text-white/40 text-[12px] font-mono uppercase tracking-widest mb-0.5">Reason</p>
            <p className="text-white text-sm font-mono">{modNotice.reason || '—'}</p>
          </div>

          {modNotice.expiresAt && (
            <div className={clsx('rounded-xl p-3 border', cfg.border)}>
              <p className="text-white/40 text-[12px] font-mono uppercase tracking-widest mb-0.5">Expires</p>
              <p className="text-white text-sm font-mono">{formatExpiry(modNotice.expiresAt)}</p>
            </div>
          )}

          {modNotice.moderatorName && (
            <div className={clsx('rounded-xl p-3 border', cfg.border)}>
              <p className="text-white/40 text-[12px] font-mono uppercase tracking-widest mb-0.5">Moderator</p>
              <p className="text-white text-sm font-mono">{modNotice.moderatorName}</p>
            </div>
          )}
        </div>

        {modNotice.type !== 'ban' && (
          <button
            onClick={dismissModNotice}
            className={clsx(
              'w-full py-2.5 rounded-xl font-display font-bold text-sm tracking-widest uppercase border transition-all',
              cfg.border,
              cfg.color,
              'hover:opacity-80',
            )}
          >
            Got it
          </button>
        )}

        {modNotice.type === 'ban' && (
          <p className="text-white/30 text-xs font-mono text-center">
            This action cannot be dismissed. You have been removed from the platform.
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}

export default function App() {
  const connect = useGameStore(s => s.connect);
  const { profilePopupId, closeProfile } = useSocialStore();
  const profile = useAuthStore(s => s.profile);
  const { awaitingMediaPrimer } = useVoiceChat();
  const [shopOpen, setShopOpen] = useState(false);
  const [publicProfileId, setPublicProfileId] = useState<number | null>(INITIAL_PUBLIC_ID);
  const [shopSuccess, setShopSuccess] = useState(() => window.location.pathname === '/shop/success');

  useEffect(() => {
    connect();
    attachGlobalClickSounds();
    const unsub = useSettingsStore.subscribe(onSettingsChange);
    if (window.location.pathname === '/shop/success') {
      window.history.replaceState({}, '', '/');
    }

    const unsubText = useSettingsStore.subscribe((s) => {
      document.documentElement.classList.toggle('large-text', s.largeText);
    });
    document.documentElement.classList.toggle('large-text', useSettingsStore.getState().largeText);

    return () => {
      unsub();
      unsubText();
    };
  }, [connect]);

  useEffect(() => {
    const handler = (data: { type: string; coins: number }) => {
      if (data.type === 'profile_complete') {
        useGameStore.getState().addToast(`🎉 +${data.coins} ${tNow().misc.profileBonus}`, 'success');
      }
    };
    socket.on('coin:bonus' as any, handler);
    return () => { socket.off('coin:bonus' as any, handler); };
  }, []);

  // Voice Mask perk. The mask is applied in this browser's audio graph, so the
  // client has to be told which preset it owns — once at start-up, and again
  // whenever it is changed from anywhere (this tab's lobby strip, or the shop).
  // livekitVoice remembers the wish and re-applies it every time the mic
  // republishes, so setting it before any room exists is fine.
  useEffect(() => {
    let alive = true;
    const pull = () => {
      emitWithAck<undefined, any>('perks:voicemask_get')
        .then(r => { if (alive && r?.ok) void setLiveKitVoiceMask(r.data?.preset ?? null); })
        .catch(() => { /* unmasked is the correct fallback */ });
    };
    pull();
    // The verified disguise needs no push here: livekitVoice restores it at
    // start-up together with the room it belongs to, and applies it when (and
    // only when) that room is joined again.
    const onPush = (d: any) => { void setLiveKitVoiceMask(d?.preset ?? null); };
    socket.on('perks:voicemask' as any, onPush);
    socket.on('connect', pull);
    return () => {
      alive = false;
      socket.off('perks:voicemask' as any, onPush);
      socket.off('connect', pull);
    };
  }, []);

  return (
    <>
      <ThemeProvider />
      <AnimatePresence mode="wait">
        <Screen publicProfileId={publicProfileId} onClearPublicProfile={() => setPublicProfileId(null)} onOpenShop={() => setShopOpen(true)} />
      </AnimatePresence>
      <ToastLayer />
      <AnimatePresence>
        <ReconnectingOverlay />
      </AnimatePresence>
      <AnimatePresence>
        <ModNoticeOverlay />
      </AnimatePresence>
      {/* Global social overlays — rendered outside Screen so they work from any page/game view */}
      <Once when={!!profilePopupId}><PlayerProfileModal playerId={profilePopupId} onClose={closeProfile} /></Once>
      <DmPanel />
      <FriendRequestOverlay />
      <GameInviteOverlay />
      <SystemAnnounce />
      <LevelRewardPopup />
      <ConnectionBar />
      <FriendActiveToast />
      <DmPopup />
      <RoomInviteToast />
      {/* The LIVE ring is on avatars everywhere; the screen that answers a tap
          on one was mounted inside the feed, so anywhere else it did nothing. */}
      <LiveOverlay />
      {/* The meetup the phone is in: its sound stays while the person looks elsewhere. */}
      <EventHost />
      {/* New Year: the calendar's sheet, and 00:00 for whoever is online. */}
      {isMafiaNewYear() && <><CalendarSheet /><NewYearMidnight /></>}
      <ModAlertPanel />
      <RoomNotices />
      {profile?.isModerator && <ModQuickPanel />}
      <GiftHost />
      <Once when={shopOpen}><CoinShopModal open={shopOpen} onClose={() => setShopOpen(false)} profileId={profile?.id ?? ''} /></Once>
      <Once when={shopSuccess}><ShopSuccessModal open={shopSuccess} onClose={() => setShopSuccess(false)} /></Once>
      {/* Hermes AI assistant — live (Groq provider) */}
      <HermesToggle />
      <HermesGate />
      <NotificationPrompt />
      <CallOverlay />
      {/* "tap to switch the microphone on": for the games whose own mic strip would otherwise leave a speaker silent without a word (see components/game/MicTapButton.tsx) */}
      <GlobalMicTapPrompt />
      <AnimatePresence>
        {awaitingMediaPrimer && <MediaPermissionPrimer />}
      </AnimatePresence>
    </>
  );
}
