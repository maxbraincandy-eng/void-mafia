/**
 * Somebody's profile — the one view every door leads to (table player cards, search, friends, leaderboards,
 * Voidgram). A full-height sheet over whatever is open: nothing underneath is unmounted, so voice and the game go on.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { BottomSheet, Icon, useOverlay, type IconName } from '@/components/ui/kit';
import { ModBadge } from '@/components/ui/ModBadge';
import { PlayerName } from '@/components/ui/PlayerName';
import { ReportModal } from '@/components/ui/ReportModal';
import { ShareCardModal } from '@/components/ui/ShareCardModal';
import { CoinHistoryModal } from '@/components/ui/CoinHistoryModal';
import { canGiftTo } from '@/components/gifts/ProfileGifts';
import { BadgeRow } from '@/components/community/shared';
import type { ProfileCardData } from '@/components/ui/ProfileCard';
import { getBackgroundById, getBorderById, getFrameById, getTitleById, getWallpaperById } from '@/constants/cosmetics';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useCallStore } from '@/store/callStore';
import { useCommunityStore } from '@/store/communityStore';
import { useGameStore } from '@/store/gameStore';
import { useGiftStore } from '@/store/giftStore';
import { useRoomChrome } from '@/store/roomChrome';
import { useSocialStore } from '@/store/socialStore';
import { getLiveKitState } from '@/services/livekitVoice';
import type { CommunityPostV2, PublicProfileFull, Res } from '@/types/index';
import { CLAN_ROLE_KA, dateKa, fmt, itemName } from '../logic';
import { levelInfo, RingAvatar } from '../LevelRing';
import { PlayedTogether } from '../PlayedTogether';
import { friendState, presence, type FriendState } from '../playerLogic';
import { useProfileSummary } from '../useProfileSummary';
import { hasMafia, MafiaPopup } from './MafiaPopup';
import { ModTools, modRank, useClanPower } from './ModTools';
import { Collection, GamesShowcase, GiftShowcase, IqCard, MedalRow, StatStrip } from './sections';
import { usePlayerData } from './usePlayerData';
import { FollowList, PostViewer, Voidgram, type FollowMode } from './Voidgram';
import '../profile.css';
import './player.css';

/** Windows opened from the sheet sit just above it. */
const LAYER = 870;
/** Above the profile itself; higher when the profile was opened over the moderator panels. */
const layerNow = () => (document.body.dataset.mxOpen ? 8600 : LAYER);

export interface PlayerSheetProps {
  profileId: string;
  onClose: () => void;
  /** Voidgram only: your own page there (banner, bio and saved posts are edited on it). */
  onOpenOwnPage?: () => void;
}

const COVER_IMAGE = /^(gradient:|imagepos:)/;
function coverStyle(coverUrl: string | null | undefined, cosmeticId: string | null, color: string): React.CSSProperties {
  if (coverUrl) {
    if (coverUrl.startsWith('gradient:')) return { background: coverUrl.slice(9) };
    if (coverUrl.startsWith('imagepos:')) {
      const rest = coverUrl.slice(9), i = rest.indexOf(':');
      return { backgroundImage: `url("${rest.slice(i + 1)}")`, backgroundPosition: `center ${parseInt(rest.slice(0, i), 10) || 50}%` };
    }
    if (!COVER_IMAGE.test(coverUrl)) return { backgroundImage: `url("${coverUrl}")` };
  }
  const own = getWallpaperById(cosmeticId)?.gradient ?? getBackgroundById(cosmeticId)?.css;
  if (own) return { background: own };
  return { background: `radial-gradient(90% 130% at 82% 0%, ${color}66, transparent 62%), radial-gradient(70% 110% at 8% 20%, #6d28d955, transparent 70%), linear-gradient(135deg, #1b1236 0%, #100c1f 70%)` };
}

/** Thin concentric arcs and diamonds in the tier colour. */
function Ornament({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 400 184" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g fill="none" stroke={color} strokeWidth="1">
        {[34, 58, 86, 118].map((r, i) => <circle key={r} cx="352" cy="22" r={r} opacity={0.42 - i * 0.08} strokeDasharray={i % 2 ? '2 7' : undefined} />)}
        {[26, 46, 70].map((r, i) => <circle key={r} cx="30" cy="150" r={r} opacity={0.3 - i * 0.07} />)}
        <path d="M0 96 Q 100 60 200 92 T 400 84" opacity=".22" />
      </g>
      <g fill={color}>
        {[[62, 40], [118, 72], [300, 108], [252, 34], [372, 134]].map(([x, y], i) => <path key={i} d={`M${x} ${y! - 4}l3 4-3 4-3-4z`} opacity={0.55 - i * 0.06} />)}
      </g>
    </svg>
  );
}

const GiftGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-4-6-4-5.5-1.5C7 7 12 7 12 7zm0 0c1.5-4 6-4 5.5-1.5C17 7 12 7 12 7z" />
  </svg>
);

function Act({ icon, label, v, onClick, disabled, testId }: { icon: IconName | ReactNode; label: string; v?: 'primary' | 'gold' | 'on'; onClick?: () => void; disabled?: boolean; testId: string }) {
  return (
    <button type="button" className="pl-act" data-v={v} data-testid={testId} onClick={onClick} disabled={disabled}>
      {typeof icon === 'string' ? <Icon name={icon as IconName} size={20} /> : icon}
      <span>{label}</span>
    </button>
  );
}

const FRIEND_ACT: Record<FriendState, { icon: IconName; label: string; v?: 'on' }> = {
  none: { icon: 'userPlus', label: 'დამატება' }, sent: { icon: 'clock', label: 'ელოდება' },
  received: { icon: 'check', label: 'მიღება', v: 'on' }, friends: { icon: 'users', label: 'მეგობარია', v: 'on' },
};

function View({ id, depth, onBack, onClose, onOpen, onOpenOwnPage, setLayered }: {
  id: string; depth: number; onBack: () => void; onClose: () => void; onOpen: (id: string) => void; onOpenOwnPage?: () => void;
  /** Tells the sheet that a window is open over it, so Escape closes that one only. */
  setLayered: (v: boolean) => void;
}) {
  const data = usePlayerData(id);
  const { full, v2 } = data;
  const { summary } = useProfileSummary(id);
  const me = useAuthStore(s => s.profile);
  const myRank = modRank(me?.moderatorLevel);
  const clanPower = useClanPower();
  const addToast = useGameStore(s => s.addToast);
  const room = useGameStore(s => s.room);
  // At a table (or on a call or voice) there is no calling from here: it would take the voice channel.
  const roomOpen = useRoomChrome(s => !!(s.slot || s.dock));
  const atTable = roomOpen || !!room || getLiveKitState().status !== 'disconnected';

  const [solid, setSolid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [mafia, setMafia] = useState(false);
  const [follows, setFollows] = useState<FollowMode | null>(null);
  const [post, setPost] = useState<CommunityPostV2 | null>(null);
  const [report, setReport] = useState(false);
  const [share, setShare] = useState(false);
  const [coins, setCoins] = useState(false);
  const [sure, setSure] = useState(false);
  const layered = more || mafia || !!follows || !!post || report || share || coins;
  useEffect(() => { setLayered(layered); }, [layered, setLayered]);

  const isSelf = me?.id === id;
  const profile = full ? full.profile : null;
  const friend = friendState(full ? full.friendshipStatus : null);
  const setFriend = (s: PublicProfileFull['friendshipStatus']) => data.setFull(d => ({ ...d, friendshipStatus: s }));

  const friendCall = async (event: 'friend:request' | 'friend:accept' | 'friend:remove', payload: object, next: PublicProfileFull['friendshipStatus']) => {
    setBusy(true);
    try {
      const r = await emitWithAck<object, Res<null>>(event, payload);
      if (r.ok) setFriend(next);
      else addToast(/[\u10A0-\u10FF]/.test(r.error) ? r.error : 'ვერ მოხერხდა — სცადე თავიდან.', 'error');
    } finally { setBusy(false); }
  };
  const onFriend = () => {
    if (friend === 'none') void friendCall('friend:request', { toProfileId: id }, 'pending_sent');
    else if (friend === 'received') void friendCall('friend:accept', { fromProfileId: id }, 'accepted');
    else if (friend === 'friends') setMore(true);
  };
  const toggleFollow = async () => {
    if (!v2 || followBusy) return;
    setFollowBusy(true);
    const was = v2.isFollowedByMe;
    const flip = (on: boolean) => data.setV2(p => (p.isFollowedByMe === on ? p : { ...p, isFollowedByMe: on, followersCount: Math.max(0, p.followersCount + (on ? 1 : -1)) }));
    flip(!was);
    try { await (was ? useCommunityStore.getState().unfollowUser(id) : useCommunityStore.getState().followUser(id)); }
    catch { flip(was); }
    finally { setFollowBusy(false); }
  };
  const message = () => { useSocialStore.getState().openDmWith(id); onClose(); };
  const gift = () => { if (profile) useGiftStore.getState().openMarket({ id, name: profile.username, avatar: profile.avatar, avatarUrl: profile.avatarUrl }); };
  const call = async (video: boolean) => {
    if (!profile) return;
    setMore(false);
    const r = await emitWithAck<{ profileId: string }, Res<{ id: string }>>('dm:start', { profileId: id }).catch(() => null);
    if (!r?.ok) { addToast('ზარი ვერ დაიწყო.', 'error'); return; }
    useCallStore.getState().startOutgoing({ peer: { profileId: id, username: profile.username, avatar: profile.avatar || '👤', avatarUrl: profile.avatarUrl ?? null }, conversationId: r.data.id, video });
    onClose();
  };

  const info = profile ? levelInfo(profile, summary) : null;
  const tier = info?.color ?? '#9b00ff';
  const frame = getFrameById(profile?.cosmetics?.equippedFrame ?? null);
  const border = getBorderById(profile?.cosmetics?.equippedBorder ?? null);
  const title = getTitleById(profile?.cosmetics?.equippedTitle ?? null);
  const clan = full ? full.clan : null;
  const here = full && profile ? presence({ isOnline: full.isOnline, playerStatus: profile.playerStatus, lastSeenAt: profile.lastSeenAt }) : null;
  const likes = data.posts.reduce((n, p) => n + (p.likesCount ?? 0), 0);
  const all = summary?.king.all;
  const canAct = !!me && !isSelf;

  return (
    <div className="pl-view" style={{ '--pl': tier } as React.CSSProperties}>
      <header className="pl-top" data-solid={solid}>
        {depth > 1
          ? <button type="button" className="pl-round" aria-label="უკან" data-testid="pl-back" onClick={onBack}><Icon name="back" size={20} /></button>
          : <span style={{ width: 44, flexShrink: 0 }} aria-hidden />}
        <span className="t">{profile?.username}</span>
        <button type="button" className="pl-round" aria-label="დახურვა" data-testid="pl-close" data-autofocus onClick={onClose}><Icon name="close" size={20} /></button>
      </header>

      <div className="pl-scroll" data-testid="pl-scroll" onScroll={e => setSolid(e.currentTarget.scrollTop > 150)}>
        {full === null && (
          <div aria-busy="true">
            <div className="pl-skel" style={{ height: 184, borderRadius: 0 }} />
            <div className="pl-skel" style={{ width: 120, height: 120, borderRadius: 99, margin: '-60px auto 14px' }} />
            <div className="pl-skel" style={{ width: 180, height: 26, margin: '0 auto 18px' }} />
            <div className="pl-body"><div className="pl-skel" style={{ height: 70 }} /><div className="pl-skel" style={{ height: 120 }} /></div>
          </div>
        )}
        {full === false && (
          <div style={{ textAlign: 'center', padding: '140px 24px' }}>
            <p style={{ fontSize: 44 }}>🕳️</p>
            <p className="pf-t">პროფილი ვერ მოიძებნა</p>
            <button type="button" className="pl-btn" style={{ marginTop: 16 }} onClick={onClose}>დახურვა</button>
          </div>
        )}

        {full && profile && info && (
          <>
            <div className="pl-cover" data-testid="pl-cover">
              <div className="art" style={coverStyle(v2?.coverUrl, profile.cosmetics?.equippedWallpaper ?? null, tier)} />
              <Ornament color={tier} />
              <div className="pl-sheen" />
            </div>

            <div className="pl-who">
              <span className="pl-halo" aria-hidden />
              <div style={{ position: 'relative' }}>
                <RingAvatar info={info} avatar={profile.avatar} avatarUrl={profile.avatarUrl} name={profile.username} size={132} online={!!here?.online} badge={border ? undefined : frame?.badge} frame={border ?? frame} />
              </div>
              <h2 className="pl-name" data-testid="pl-name" style={{ color: profile.isModerator ? 'var(--vm-success, #34e0a1)' : '#fff' }}>
                <PlayerName profileId={id} name={profile.username} badgeSize={20} />
              </h2>
              <div className="pl-chips">
                {profile.isModerator && profile.moderatorBadgeVisible && <ModBadge level={profile.moderatorLevel} />}
                {title && <span className="pf-chip" style={{ color: title.color, borderColor: `${title.color}66`, background: `${title.color}14` }}>{itemName(title)}</span>}
                {clan && <span className="pf-chip" title={CLAN_ROLE_KA[clan.memberRole] ?? clan.memberRole}>🛡 [{clan.tag}] {clan.name} · {CLAN_ROLE_KA[clan.memberRole] ?? clan.memberRole}</span>}
                {profile.publicId != null && <span className="pf-chip">ID #{profile.publicId}</span>}
              </div>
              {!!v2?.badges?.length && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}><BadgeRow badges={v2.badges} max={6} /></div>}
              {here && <p className="pl-pres" data-testid="pl-presence">{here.online && <i aria-hidden />}{here.text}</p>}
              {v2?.bio && <p className="pl-bio">{v2.bio}</p>}
              <p className="pl-meta">
                <span>შემოგვიერთდა {dateKa(profile.joinedAt)}</span>
                {!!v2?.friendsCount && <span>{fmt(v2.friendsCount)} მეგობარი</span>}
                {likes > 0 && <span>♥ {fmt(likes)}</span>}
                {!!v2?.reputation && v2.reputation > 0 && <span>⭐ {fmt(v2.reputation)}</span>}
              </p>
            </div>

            {canAct && (
              <div className="pl-actions" data-testid="pl-actions">
                <Act testId="pl-message" v="primary" icon="chat" label="მიწერა" onClick={message} />
                <Act testId="pl-friend" {...FRIEND_ACT[friend]} disabled={busy || friend === 'sent'} onClick={onFriend} />
                {canGiftTo(id, me?.id) && <Act testId="pl-gift-send" v="gold" icon={<GiftGlyph />} label="საჩუქარი" onClick={gift} />}
                <Act testId="pl-more" icon="more" label="მეტი" onClick={() => { setSure(false); setMore(true); }} />
              </div>
            )}
            {isSelf && (
              <div className="pl-actions" data-testid="pl-actions">
                <Act testId="pl-own-gifts" v="gold" icon={<GiftGlyph />} label="საჩუქრები" onClick={() => useGiftStore.getState().openCenter()} />
                <Act testId="pl-own-coins" icon="clock" label="ქოინები" onClick={() => setCoins(true)} />
                {profile.publicId != null && <Act testId="pl-own-share" icon="share" label="გაზიარება" onClick={() => setShare(true)} />}
                {onOpenOwnPage && <Act testId="pl-own-page" v="primary" icon="user" label="ვოიდგრამი" onClick={onOpenOwnPage} />}
              </div>
            )}

            <div className="pl-body">
              <StatStrip info={info} summary={summary} />
              <GiftShowcase gifts={data.gifts} total={data.giftTotal} />
              <GamesShowcase summary={summary} mine={isSelf} />
              <PlayedTogether together={summary?.together ?? null} />
              <MedalRow input={{
                level: info.level, kingPoints: all?.points ?? 0, kingGames: all?.games ?? 0, kingWins: all?.wins ?? 0,
                gameKinds: Object.values(all?.byGame ?? {}).filter(p => p > 0).length, seasonRank: summary?.king.season?.rank ?? null,
                friends: v2?.friendsCount ?? 0, gifts: data.giftTotal,
              }} />
              <IqCard iq={data.iq} />
              {v2 && <Voidgram v2={v2} posts={data.posts} canFollow={canAct} followBusy={followBusy} onFollow={toggleFollow} onList={setFollows} onPost={setPost} />}
              <Collection cosmetics={profile.cosmetics} />
              {hasMafia(full) && (
                <section className="pl-card" style={{ padding: 0 }}>
                  <button type="button" className="pl-row" data-testid="pl-mafia" onClick={() => setMafia(true)}>
                    <span aria-hidden style={{ fontSize: 22 }}>🎩</span>
                    <span className="pf-grow pf-t">მაფიის სტატისტიკა</span>
                    <span className="pf-chev" aria-hidden>›</span>
                  </button>
                </section>
              )}
            </div>
          </>
        )}
      </div>

      {full && profile && (
        <>
          <BottomSheet open={more} onClose={() => setMore(false)} title={profile.username} testId="pl-more-sheet" layer={layerNow()}>
            <div className="pf pl-font" style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 6 }}>
              {v2 && <button type="button" className="pl-btn" disabled={followBusy} onClick={toggleFollow}>{v2.isFollowedByMe ? 'გამოწერის გაუქმება' : 'გამოწერა'}</button>}
              {!atTable && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="pl-btn" data-testid="pl-call" onClick={() => void call(false)}>📞 ზარი</button>
                  <button type="button" className="pl-btn" onClick={() => void call(true)}>🎥 ვიდეოზარი</button>
                </div>
              )}
              {profile.publicId != null && <button type="button" className="pl-btn" data-testid="pl-share" onClick={() => { setMore(false); setShare(true); }}>პროფილის გაზიარება</button>}
              {friend === 'friends' && (
                <button type="button" className="pl-btn" data-v="danger" disabled={busy} onClick={() => { if (!sure) { setSure(true); return; } setSure(false); void friendCall('friend:remove', { profileId: id }, 'none'); }}>
                  {sure ? 'დარწმუნებული ხარ? წაშლა' : 'მეგობრებიდან წაშლა'}
                </button>
              )}
              <button type="button" className="pl-btn" data-v="danger" data-testid="pl-report" onClick={() => { setMore(false); setReport(true); }}>გასაჩივრება</button>
              {(myRank >= 0 || clanPower) && <ModTools playerId={id} targetLevel={profile.moderatorLevel} onDone={removed => { setMore(false); if (removed) onClose(); }} />}
            </div>
          </BottomSheet>
          <MafiaPopup open={mafia} onClose={() => setMafia(false)} data={full} layer={layerNow()} />
          <FollowList profileId={id} mode={follows} onClose={() => setFollows(null)} onPick={next => { setFollows(null); onOpen(next); }} layer={layerNow()} />
          <PostViewer post={post} onClose={() => setPost(null)} />
          {report && <ReportModal targetProfileId={id} targetName={profile.username} roomId={room?.id ?? null} onClose={() => setReport(false)} onSuccess={msg => addToast(msg, 'success')} />}
          {share && <ShareCardModal open data={{ profile, clan: full.clan, achievements: full.achievements } satisfies ProfileCardData} onClose={() => setShare(false)} />}
          {coins && <CoinHistoryModal open onClose={() => setCoins(false)} />}
        </>
      )}
    </div>
  );
}

export function PlayerSheet({ profileId, onClose, onOpenOwnPage }: PlayerSheetProps) {
  // Followers and the like open inside the same sheet, with a way back.
  const [stack, setStack] = useState([profileId]);
  useEffect(() => { setStack([profileId]); }, [profileId]);
  const layered = useRef(false);
  const setLayered = useRef((v: boolean) => { layered.current = v; }).current;
  const ref = useOverlay(true, () => { if (!layered.current) onClose(); });
  const still = useReducedMotion();
  const id = stack[stack.length - 1]!;
  return createPortal(
    <motion.div className="pl-root" data-testid="player-modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
      onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      // React bubbles through portals: the table's own tap and swipe handlers must not hear the sheet.
      onMouseDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      <motion.div ref={ref} className="pl-panel pf" role="dialog" aria-modal="true" aria-label="მოთამაშის პროფილი" tabIndex={-1}
        initial={still ? false : { y: 48 }} animate={{ y: 0 }} exit={still ? undefined : { y: 48 }} transition={{ type: 'spring', stiffness: 340, damping: 34 }}>
        <View key={id} id={id} depth={stack.length} onBack={() => setStack(s => s.slice(0, -1))} onClose={onClose}
          onOpen={next => setStack(s => (s[s.length - 1] === next ? s : [...s, next]))} onOpenOwnPage={onOpenOwnPage} setLayered={setLayered} />
      </motion.div>
    </motion.div>,
    document.body,
  );
}
