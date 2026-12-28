import { useGiftStore } from '@/store/giftStore';
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { RoomListItem, Season, ClanPublic, PlayerProfilePublic } from '@/types/index';
import { useGameStore } from '@/store/gameStore';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import { useT } from '@/store/langStore';
import { useAmbientDrone } from '@/hooks/useAudio';
import { BottomSheet, Button, CodeInput, EmptyState, Field, Icon, IconButton, Input, Modal, NumberStepper, SkeletonRow, Toggle } from '@/components/ui/kit';
import '@/components/mafia/mafia.css';
import { PrivateWarning } from '@/components/ui/TablePrivacy';
import { PRIVATE_ROOMS_ENABLED } from '@/lib/tablePrivacy';
import { DailyChallengeCard } from '@/components/ui/DailyChallengeCard';
import { isMafiaHalloween } from '@/lib/halloween';
import { isMafiaNewYear } from '@/lib/newYear';
import { NewYearLayer } from '@/components/game/NewYearLayer';
import { CalendarBanner } from '@/components/newyear/Calendar';
import { NewsCard } from '@/components/ui/NewsCard';
import { LobbyChatPanel } from '@/components/social/LobbyChatPanel';
import { VoidClansIcon } from '@/components/ui/VoidClansIcon';
import { VoidStatsIcon } from '@/components/ui/VoidStatsIcon';
import { haptic } from '@/lib/haptics';
import { useSxvaMafiaStore } from '@/store/sxvaMafiaStore';
import { emitWithAck } from '@/lib/socket';
import { useIncognitoStore } from '@/store/incognitoStore';
import { useIamVip } from '@/store/vipStore';
import { VipSheet } from '@/components/ui/VipSheet';
import type { Res } from '@/types/index';

function SeasonBanner() {
  const [season, setSeason] = useState<Season | null>(null);
  const t = useT();

  useEffect(() => {
    emitWithAck<null, Res<Season | null>>('season:current' as any).then(res => {
      if (res.ok && res.data) setSeason(res.data);
    }).catch(() => {});
  }, []);

  if (!season) return null;

  const now = Date.now();
  const total = season.endAt - season.startAt;
  const elapsed = Math.max(0, Math.min(total, now - season.startAt));
  const pct = total > 0 ? Math.round((elapsed / total) * 100) : 0;
  const daysLeft = Math.max(0, Math.ceil((season.endAt - now) / (1000 * 60 * 60 * 24)));

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-3 rounded-2xl overflow-hidden"
      style={{
        border: '1px solid var(--vm-season-border)',
        background: 'var(--vm-season-bg)',
      }}
    >
      <div className="px-3.5 py-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <p className="font-display font-bold text-[13px] text-white/85 truncate pr-2">
            {season.name}
          </p>
          <span className="flex-shrink-0 font-mono text-[12px] text-neon-cyan/70 bg-neon-cyan/8 border border-neon-cyan/15 rounded-lg px-2 py-0.5 whitespace-nowrap">
            {t.mafia.daysLeft.replace('{n}', String(daysLeft))}
          </span>
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--vm-progress-track)' }}>
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${pct}%`,
              background: 'var(--vm-progress-fill)',
              boxShadow: `0 0 6px var(--vm-progress-glow)`,
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}

// ── Quick access: Clans & Top ───────────────────────────────────────────────
// Both used to be tabs in the bottom bar. They belong to the Mafia side of the
// app, so they live here now — one tap from the first thing you see, and each
// card carries a live line so it reads as part of the page rather than a link
// bolted on top of it.
function QuickCard({ accent, icon, title, sub, onClick }: { accent: string; icon: React.ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={() => { haptic('selection'); onClick(); }} style={{ '--c': accent } as React.CSSProperties}>
      <span className="ic">{icon}</span>
      <span className="t"><b>{title}</b><small>{sub}</small></span>
    </button>
  );
}

function QuickAccessRow({ onOpenClans, onOpenLeaderboard }: { onOpenClans: () => void; onOpenLeaderboard: () => void }) {
  const t = useT();
  const myId = useAuthStore(s => s.profile?.id ?? null);
  const [clanLine, setClanLine] = useState('');
  const [topLine, setTopLine] = useState('');

  useEffect(() => {
    let alive = true;
    emitWithAck<null, Res<ClanPublic | null>>('clan:mine' as any)
      .then(res => {
        // The name alone; the card is half a phone wide and the tag pushed it
        // past the ellipsis.
        if (!alive || !res.ok || !res.data) return;   // no clan → the invite line stays
        setClanLine(res.data.name);
      })
      .catch(() => {});

    emitWithAck<null, Res<PlayerProfilePublic[]>>('leaderboard:get' as any)
      .then(res => {
        if (!alive || !res.ok || !Array.isArray(res.data) || res.data.length === 0) return;
        const rank = myId ? res.data.findIndex(p => p.id === myId) : -1;
        setTopLine(rank >= 0
          ? `${t.rooms.quickYourRank} #${rank + 1}`
          : `#1 ${res.data[0].username}`);
      })
      .catch(() => {});

    return () => { alive = false; };
  }, [myId]);

  return (
    <div className="vmf-quick">
      <QuickCard accent="#ef4444" icon={<VoidClansIcon size={18} color="#ef4444" />} title={t.nav.clans} sub={clanLine || t.rooms.quickClansHint} onClick={onOpenClans} />
      <QuickCard accent="#facc15" icon={<VoidStatsIcon size={18} color="#facc15" />} title={t.nav.leaderboard} sub={topLine || t.rooms.quickTopHint} onClick={onOpenLeaderboard} />
    </div>
  );
}

// ── The two mafias ──────────────────────────────────────────────────────────
// The hosted table used to be a card in the games hub, next to Merge Evolution
// and the philosophy quizzes, which is not where anyone looks for a game of
// mafia. Both live under the Mafia tab now and this is what chooses between
// them: the page below the picker changes, the page around it does not.
type Family = 'classic' | 'host';

const HOST_ACCENT = '#ff3b47';
const CLASSIC_ACCENT = '#8b5cf6';

const PHASE_TINT: Record<string, string> = { lobby: '#34d399', night: '#818cf8', voting: '#f43f5e', game_over: '#94a3b8' };

function FamilyPicker({ value, onChange, classic, classicSub, host, hostSub }: {
  value: Family;
  onChange: (f: Family) => void;
  classic: string; classicSub: string; host: string; hostSub: string;
}) {
  const OPTS: { id: Family; label: string; sub: string; accent: string }[] = [
    { id: 'classic', label: classic, sub: classicSub, accent: CLASSIC_ACCENT },
    { id: 'host', label: host, sub: hostSub, accent: HOST_ACCENT },
  ];
  return (
    <div className="vmf-family" role="radiogroup">
      {OPTS.map(o => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} data-testid={`family-${o.id}`} style={{ '--c': o.accent } as React.CSSProperties}
          onClick={() => { if (value !== o.id) { haptic('selection'); onChange(o.id); } }}>
          <b>{o.label}</b>
          <small>{o.sub}</small>
        </button>
      ))}
    </div>
  );
}


/**
 * "Enter with my name hidden" — verified only.
 *
 * A preference rather than a per-form field: the same wish is sent by every
 * route into a room, so ticking it here also covers joining from a friend's
 * card or a code someone pasted. Shown to free accounts too, greyed, because a
 * perk nobody knows exists sells nothing.
 */
function IncognitoJoinToggle() {
  const vip = useIamVip();
  const wantHidden = useIncognitoStore(s => s.wantHidden);
  const setWantHidden = useIncognitoStore(s => s.setWantHidden);
  const [pitch, setPitch] = useState(false);
  const t = useT();
  const on = vip && wantHidden;

  return (
    <>
      <Toggle
        checked={on}
        onChange={() => (vip ? setWantHidden(!wantHidden) : setPitch(true))}
        icon={vip ? 'eye' : 'lock'}
        label={vip ? t.mafia.hideName : t.mafia.hideNameLocked}
        accent="#a78bfa"
        testId="incognito-join"
      />
      <VipSheet open={pitch} onClose={() => setPitch(false)} />
    </>
  );
}

export function RoomsPage({ onOpenClans, onOpenLeaderboard }: { onOpenClans?: () => void; onOpenLeaderboard?: () => void } = {}) {
  type GameStyle = 'classic' | 'don';

  // Base timers (the former "classic" pace). Don mode's engine drives its own
  // phase timings (60s speeches, 30s checks) on top of these.
  const BASE_TIMERS = { nightDuration: 45, dayDuration: 90, voteDuration: 45, speechDuration: 40 };

  const [mode, setMode] = useState<'browse' | 'create' | 'join'>('browse');
  const closeSheet = () => setMode('browse');
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [style, setStyle] = useState<GameStyle>('classic');
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [code, setCode] = useState('');
  const [joinAsSpectator, setJoinAsSpectator] = useState(false);
  const [joinPassword, setJoinPassword] = useState('');
  const [joinChoice, setJoinChoice] = useState<{ code: string; isLobby: boolean; password?: string } | null>(null);

  // ── Hosted mafia ──────────────────────────────────────────────────────
  const [family, setFamily] = useState<Family>('classic');
  const [hostSeats, setHostSeats] = useState(10);
  const [hostCode, setHostCode] = useState('');
  const hostList    = useSxvaMafiaStore(s => s.matchList);
  const hostLoading = useSxvaMafiaStore(s => s.isLoading);
  const hostError   = useSxvaMafiaStore(s => s.error);
  const hostFetch   = useSxvaMafiaStore(s => s.fetchList);
  const hostCreate  = useSxvaMafiaStore(s => s.createMatch);
  const hostJoin    = useSxvaMafiaStore(s => s.joinMatch);
  const hostClear   = useSxvaMafiaStore(s => s.clearError);

  const { createRoom, joinRoom, isLoading, joinError, clearJoinError } = useGameStore(s => ({
    createRoom: s.createRoom,
    joinRoom: s.joinRoom,
    isLoading: s.isLoading,
    joinError: s.error,
    clearJoinError: s.clearError,
  }));
  const username = useAuthStore(s => s.username) ?? '';
  const unreadGifts = useGiftStore(s => s.unread);
  const { onlineCount, openMoreMenu, openLobbyChat, lobbyChatUnread, openDmList, unreadDmCount } = useSocialStore(s => ({
    onlineCount: s.onlineCount,
    openMoreMenu: s.openMoreMenu,
    openLobbyChat: s.openLobbyChat,
    lobbyChatUnread: s.lobbyChatUnread,
    openDmList: s.openDmList,
    unreadDmCount: s.unreadDmCount,
  }));
  const t = useT();
  // Music now handled at MainApp level

  const STYLE_META: Record<GameStyle, { icon: string; label: string; desc: string }> = {
    classic: { icon: '🎩', label: t.misc.styleClassic, desc: t.misc.styleClassicDesc },
    don:     { icon: '🏆', label: t.misc.styleDon,     desc: t.misc.styleDonDesc },
  };

  const fetchRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      const data = await res.json();
      if (data.ok) setRooms(data.data);
    } catch {}
    setLoadingRooms(false);
  };

  useEffect(() => {
    fetchRooms();
    const id = setInterval(fetchRooms, 5000);
    const onFocus = () => fetchRooms();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRoom(username, {
      ...BASE_TIMERS,
      isPrivate,
      donMode: style === 'don',
      ...(style === 'don' ? { minPlayers: 10 } : {}),
    }, false, roomName);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length < 6) return;
    await joinRoom(code.toUpperCase(), username, joinAsSpectator, joinPassword);
  };

  // The hosted list is pushed over the socket on every change, but a poll keeps
  // it honest for anyone who opened the tab while disconnected.
  useEffect(() => {
    if (family !== 'host') return;
    hostFetch();
    const id = setInterval(hostFetch, 6000);
    return () => clearInterval(id);
  }, [family, hostFetch]);

  const handleHostCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await hostCreate(username || 'Host', { maxSeats: hostSeats });
    if (!useSxvaMafiaStore.getState().error) closeSheet();
  };

  const handleHostJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hostCode.length < 6) return;
    await hostJoin(hostCode.toUpperCase(), username || 'Player');
    if (!useSxvaMafiaStore.getState().error) closeSheet();
  };

  // Server rejects a non-spectator join to a room whose game already started, asking
  // the client to let the player pick a mode — surface that as the same choice modal.
  useEffect(() => {
    if (joinError === 'GAME_ALREADY_STARTED_CHOOSE_MODE') {
      setMode('browse');
      setJoinChoice({ code: code.toUpperCase(), isLobby: false, password: joinPassword });
      clearJoinError();
    }
  }, [joinError]);

  const handleJoinWithMode = async (choice: { code: string; password?: string }, joinMode: 'player' | 'spectator' | 'next_round') => {
    setJoinChoice(null);
    await joinRoom(choice.code, username, joinMode === 'spectator', choice.password ?? '', joinMode);
  };

  const phaseLabel: Record<string, string> = t.rooms.phase;

  const timeSince = (ts: number): string => {
    const mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return t.mafia.justNow;
    if (mins < 60) return t.mafia.minutes.replace('{n}', String(mins));
    return t.mafia.hours.replace('{n}', String(Math.floor(mins / 60)));
  };

  const accent = family === 'host' ? HOST_ACCENT : CLASSIC_ACCENT;
  const count = family === 'host' ? hostList.length : rooms.length;

  return (
    <div
      className="min-h-screen relative overflow-hidden pb-24"
      style={{ background: 'var(--vm-page-gradient)' }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'var(--vm-page-radial)' }}
      />

      {/* New Year: lights, snow, a tree and a gift behind the page, in season only. */}
      {isMafiaNewYear() && <NewYearLayer phase="day" overNav />}

      <LobbyChatPanel />

      <div className={`relative z-10 vm-page px-4 vmk vmf-home ${isMafiaNewYear() ? 'pt-8' : 'pt-5'}`} style={{ '--c': accent } as React.CSSProperties}>

        {/* ── Header ──────────────────────────────────────────── */}
        <header className="vmf-head">
          <button type="button" className="vmf-sq" onClick={openMoreMenu} aria-label={t.mafia.menu} data-testid="home-menu">
            <Icon name="menu" size={22} />
          </button>
          <div className="vmf-title">
            <h1>
              <b>{t.mafia.title}</b>
              {isMafiaHalloween() && <span aria-hidden style={{ fontSize: 20 }}>🎃</span>}
              {isMafiaNewYear() && <span aria-hidden data-testid="ny-title" style={{ fontSize: 18 }}>🎄🎅</span>}
            </h1>
            <p>
              {onlineCount > 0 ? <><i aria-hidden />{t.mafia.online.replace('{n}', String(onlineCount))}</> : t.mafia.tagline}
            </p>
          </div>
        </header>

        {/* Three different things, so each says what it is. */}
        <nav className="vmf-util">
          {([
            { id: 'home-dms', icon: 'send', label: t.mafia.dms, c: '#60a5fa', badge: unreadDmCount, run: openDmList },
            { id: 'topbar-gifts-home', icon: 'gift', label: t.mafia.gifts, c: '#ffc53a', badge: unreadGifts, run: () => useGiftStore.getState().openCenter() },
            { id: 'home-lobby-chat', icon: 'chat', label: t.mafia.publicChat, c: '#34d399', badge: lobbyChatUnread, run: openLobbyChat },
          ] as const).map(b => (
            <button key={b.id} type="button" data-testid={b.id} onClick={b.run} aria-label={b.label} style={{ '--c': b.c } as React.CSSProperties}>
              <Icon name={b.icon} size={20} />
              <span>{b.label}</span>
              {b.badge > 0 && <em>{b.badge > 99 ? '99+' : b.badge}</em>}
            </button>
          ))}
        </nav>

        {/* only while today's New Year box is waiting: then it is gone and the rooms are first again */}
        <CalendarBanner onlyWaiting />

        {/* ── Which mafia ─────────────────────────────────────── */}
        <FamilyPicker
          value={family}
          onChange={setFamily}
          classic={t.rooms.familyClassic}
          classicSub={t.rooms.familyClassicSub}
          host={t.rooms.familyHost}
          hostSub={t.rooms.familyHostSub}
        />

        <div className="vmf-cta">
          <Button icon="plus" accent={accent} data-testid="mafia-create-open" onClick={() => setMode('create')}>
            {family === 'host' ? t.rooms.hostCreateRoom : t.rooms.createRoom}
          </Button>
          <Button variant="secondary" icon="ticket" data-testid="mafia-join-open" onClick={() => setMode('join')}>
            {t.mafia.byCode}
          </Button>
        </div>

        {/* ── Rooms ───────────────────────────────────────────── */}
        <div className="vmf-sec">
          <h2>{family === 'host' ? t.mafia.tables : t.mafia.rooms}<em>{count}</em></h2>
          <IconButton icon="refresh" label={t.mafia.refresh} variant="soft" data-testid="rooms-refresh"
            onClick={() => (family === 'host' ? hostFetch() : fetchRooms())} />
        </div>

        {family === 'classic' && (
          <>
            {loadingRooms && rooms.length === 0 && <div className="vmf-rooms"><SkeletonRow count={3} /></div>}
            {!loadingRooms && rooms.length === 0 && (
              <EmptyState icon="users" title={t.rooms.noRooms} text={t.rooms.noRoomsHint} accent={accent} />
            )}
            <div className="vmf-rooms">
              {rooms.map(room => {
                const isLobby = room.phase === 'lobby';
                const tint = PHASE_TINT[room.phase] ?? '#fbbf24';
                const title = room.name || room.hostName;
                return (
                  <div key={room.id} className="vmf-room" data-testid="mafia-room" data-spot={room.spotlight ? 'true' : undefined} style={{ '--c': tint } as React.CSSProperties}>
                    <span className="vmf-room-ic" aria-hidden>
                      {(title || '?').trim().charAt(0).toUpperCase()}
                      {room.isPrivate && <Icon name="lock" size={17} />}
                    </span>
                    <div className="vmf-room-t">
                      <b>{room.spotlight ? '📡 ' : ''}{title}</b>
                      <div className="vmf-meta">
                        <span className="vmf-phase">{phaseLabel[room.phase] ?? room.phase}</span>
                        <span aria-label={`${room.playerCount} ${t.rooms.players}`}><Icon name="users" size={14} />{room.playerCount}</span>
                        <span><code>{room.code}</code></span>
                        <span><Icon name="clock" size={13} />{timeSince(room.createdAt)}</span>
                        {room.name && <span className="host"><Icon name="crown" size={13} /><i>{room.hostName}</i></span>}
                      </div>
                    </div>
                    <Button variant={isLobby ? 'primary' : 'secondary'} accent={CLASSIC_ACCENT} loading={isLoading}
                      onClick={() => setJoinChoice({ code: room.code, isLobby })}>
                      {isLobby ? t.rooms.joinCode : t.rooms.watch}
                    </Button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {family === 'host' && (
          <>
            {hostList.length === 0 && <EmptyState icon="users" title={t.rooms.hostNoRooms} text={t.rooms.hostNoRoomsHint} accent={HOST_ACCENT} />}
            <div className="vmf-rooms">
              {hostList.map(m => {
                const isLobby = m.phase === 'lobby';
                return (
                  <div key={m.id} className="vmf-room" data-testid="host-room" style={{ '--c': isLobby ? HOST_ACCENT : '#fbbf24' } as React.CSSProperties}>
                    <span className="vmf-room-ic" aria-hidden>{(m.hostName || '?').trim().charAt(0).toUpperCase()}</span>
                    <div className="vmf-room-t">
                      <b>{m.hostName}</b>
                      <div className="vmf-meta">
                        <span className="vmf-phase">{isLobby ? t.rooms.hostBadge : t.rooms.hostRunning}</span>
                        <span><Icon name="users" size={14} />{m.seatCount}/{m.maxSeats}</span>
                        <span><code>{m.code}</code></span>
                      </div>
                    </div>
                    <Button variant={isLobby ? 'primary' : 'secondary'} accent={HOST_ACCENT} loading={hostLoading}
                      onClick={() => hostJoin(m.code, username || 'Player')}>
                      {isLobby ? t.rooms.joinCode : t.rooms.hostSpectate}
                    </Button>
                  </div>
                );
              })}
            </div>
            {hostError && <p className="vmf-err" onClick={hostClear}>{hostError}</p>}
          </>
        )}

        {/* Clans & Top, then the news: below the rooms, which are the reason anyone came. */}
        {(onOpenClans || onOpenLeaderboard) && (
          <QuickAccessRow
            onOpenClans={onOpenClans ?? (() => {})}
            onOpenLeaderboard={onOpenLeaderboard ?? (() => {})}
          />
        )}
        {family === 'classic' && <NewsCard />}

        {/* ── Create ──────────────────────────────────────────── */}
        <BottomSheet open={mode === 'create'} onClose={closeSheet} accent={accent} testId="mafia-create-sheet"
          title={family === 'host' ? t.rooms.hostCreateRoom : t.rooms.createRoom}>
          {family === 'classic' ? (
            <form onSubmit={handleCreate} className="vmf-form">
              <Field label={t.rooms.roomNameLabel}>
                <Input value={roomName} onChange={e => setRoomName(e.target.value.slice(0, 30))} placeholder={t.rooms.roomNamePlaceholder} maxLength={30} />
              </Field>
              {PRIVATE_ROOMS_ENABLED && (
                <div>
                  <span className="lab">{t.mafia.visibility}</span>
                  <div className="vmf-opts" role="radiogroup">
                    {[
                      { val: false, label: t.rooms.publicRoom, desc: t.mafia.publicDesc },
                      { val: true, label: t.rooms.privateRoom, desc: t.mafia.privateDesc },
                    ].map(opt => (
                      <button key={String(opt.val)} type="button" role="radio" aria-checked={isPrivate === opt.val} onClick={() => setIsPrivate(opt.val)}>
                        <b>{opt.label}</b><small>{opt.desc}</small>
                      </button>
                    ))}
                  </div>
                  {isPrivate && <PrivateWarning />}
                  {isPrivate && <p className="note" style={{ marginTop: 6 }}>{t.mafia.adminNote}</p>}
                </div>
              )}
              {/* Don mode is temporarily locked. */}
              <div>
                <span className="lab">{t.misc.styleLabel}</span>
                <div className="vmf-opts" role="radiogroup">
                  {(['classic', 'don'] as GameStyle[]).map(id => {
                    const m = STYLE_META[id];
                    const locked = id === 'don';
                    return (
                      <button key={id} type="button" role="radio" aria-checked={style === id && !locked} disabled={locked} onClick={() => setStyle(id)}>
                        <b>{m.icon} {m.label}{locked && ' 🔒'}</b>
                        <small>{locked ? t.misc.tempUnavailable : m.desc}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
              <IncognitoJoinToggle />
              <Button type="submit" size="lg" block accent={CLASSIC_ACCENT} loading={isLoading} data-testid="mafia-create-submit">{t.rooms.createRoom}</Button>
            </form>
          ) : (
            <form onSubmit={handleHostCreate} className="vmf-form">
              <p className="note">{t.rooms.hostAbout}</p>
              <div>
                <span className="lab">{t.rooms.hostSeats}</span>
                <NumberStepper value={hostSeats} onChange={setHostSeats} min={4} max={14} label={t.rooms.hostSeats} accent={HOST_ACCENT} />
                <p className="note" style={{ textAlign: 'center', marginTop: 6 }}>{t.rooms.hostSeatsHint}</p>
              </div>
              <Button type="submit" size="lg" block accent={HOST_ACCENT} loading={hostLoading} data-testid="mafia-create-submit">{t.rooms.hostCreateRoom}</Button>
              {hostError && <p className="vmf-err" onClick={hostClear}>{hostError}</p>}
            </form>
          )}
        </BottomSheet>

        {/* ── Join by code ─────────────────────────────────────── */}
        <BottomSheet open={mode === 'join'} onClose={closeSheet} accent={accent} testId="mafia-join-sheet"
          title={family === 'host' ? t.rooms.hostJoinRoom : t.rooms.joinRoom}>
          {family === 'classic' ? (
            <form onSubmit={handleJoin} className="vmf-form">
              <Field label={t.rooms.roomCodeLabel}>
                <CodeInput value={code} onChange={v => setCode(v.replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder={t.rooms.roomCodePlaceholder} data-testid="mafia-code" />
              </Field>
              <Field label={t.mafia.password}>
                <Input type="password" value={joinPassword} onChange={e => setJoinPassword(e.target.value)} placeholder={t.mafia.passwordPlaceholder} maxLength={64} />
              </Field>
              <Toggle checked={joinAsSpectator} onChange={setJoinAsSpectator} icon="eye" label={t.rooms.watchAsSpectator} testId="mafia-join-spectator" />
              <IncognitoJoinToggle />
              <Button type="submit" size="lg" block accent={CLASSIC_ACCENT} loading={isLoading} disabled={code.length < 6} data-testid="mafia-join-submit">{t.rooms.joinRoom}</Button>
            </form>
          ) : (
            <form onSubmit={handleHostJoin} className="vmf-form">
              <Field label={t.rooms.roomCodeLabel}>
                <CodeInput value={hostCode} onChange={v => setHostCode(v.replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder={t.rooms.roomCodePlaceholder} accent={HOST_ACCENT} data-testid="mafia-code" />
              </Field>
              <Button type="submit" size="lg" block accent={HOST_ACCENT} loading={hostLoading} disabled={hostCode.length < 6} data-testid="mafia-join-submit">{t.rooms.hostJoinRoom}</Button>
              {hostError && <p className="vmf-err" onClick={hostClear}>{hostError}</p>}
            </form>
          )}
        </BottomSheet>

        {/* The season bar and the daily quests used to sit between the header
            and the room list, and between them they pushed the first room
            past the fold — someone could open a room and the person waiting
            for it would never see it appear. They are status, not the reason
            anyone came to this page, so they read at the foot of it. */}
        {family === 'classic' && (
          <div className="mt-7 pt-5" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            {isMafiaHalloween() && <HalloweenNote />}
            {isMafiaNewYear() && <NewYearNote />}
            <SeasonBanner />
            <DailyChallengeCard />
          </div>
        )}
      </div>

      {/* Join mode choice modal. The hidden-name choice belongs HERE, at the door: this is how people enter a room. */}
      <Modal open={!!joinChoice} onClose={() => setJoinChoice(null)} accent={CLASSIC_ACCENT} testId="mafia-join-choice"
        title={joinChoice ? (joinChoice.isLobby ? t.rooms.join : t.rooms.gameInProgress) : ''} subtitle={joinChoice?.code}>
        {joinChoice && (
          <div className="vmf-form">
            <IncognitoJoinToggle />
            <Button block accent={CLASSIC_ACCENT} loading={isLoading} data-testid="join-as-player"
              onClick={() => handleJoinWithMode(joinChoice, joinChoice.isLobby ? 'player' : 'next_round')}>
              {joinChoice.isLobby ? t.rooms.joinAsPlayer : t.rooms.joinNextRound}
            </Button>
            {!joinChoice.isLobby && <p className="note" style={{ marginTop: -8 }}>{t.rooms.joinNextRoundHint}</p>}
            <Button block variant="secondary" loading={isLoading} data-testid="join-as-spectator" onClick={() => handleJoinWithMode(joinChoice, 'spectator')}>
              {t.rooms.watchAsSpectator}
            </Button>
            {!joinChoice.isLobby && <p className="note" style={{ marginTop: -8 }}>{t.rooms.watchSpectatorHint}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** What Halloween changes at the table, at the foot of the room list. */
function NewYearNote() {
  return (
    <div className="rounded-xl px-3.5 py-3 mb-3 flex items-start gap-3" data-testid="ny-note"
      style={{ background: 'linear-gradient(135deg, rgba(255,59,59,0.10), rgba(46,204,113,0.07))', border: '1px solid rgba(255,59,59,0.3)' }}>
      <span className="text-[22px] leading-none pt-0.5" aria-hidden>🎅</span>
      <div className="min-w-0">
        <p className="font-display font-bold text-[13.5px]" style={{ color: '#ff8a8a' }}>საახალწლო დღეები · 14 იანვრამდე</p>
        <p className="font-mono text-[11px] text-white/60 leading-snug pt-0.5">
          6+ მოთამაშიან ოთახებში შეიძლება შეგხვდეს 🎅 სანტა კლაუსი — ღამით ერთს საჩუქარს უტოვებს: ის ვერავინ მოკლავს და მეორე დღეს მისი ხმა ორმაგად ითვლება.
        </p>
        <p className="font-mono text-[11px] leading-snug pt-1" style={{ color: '#7cf29acc' }}>
          ერთი თამაში ბოლომდე — და საახალწლო ჩარჩო შენია. 🎄
        </p>
      </div>
    </div>
  );
}

function HalloweenNote() {
  return (
    <div className="rounded-xl px-3.5 py-3 mb-3 flex items-start gap-3"
      style={{ background: 'linear-gradient(135deg, rgba(255,138,31,0.10), rgba(255,45,85,0.06))', border: '1px solid rgba(255,138,31,0.28)' }}>
      <span className="text-[22px] leading-none pt-0.5" aria-hidden>🎃</span>
      <div className="min-w-0">
        <p className="font-display font-bold text-[13.5px]" style={{ color: '#ffb066' }}>ჰელოუინის ღამეები · 1 ნოემბრამდე</p>
        <p className="font-mono text-[11px] text-white/60 leading-snug pt-0.5">
          7+ მოთამაშიან ოთახებში შეიძლება შეგხვდეს 🧛 ვამპირი — ღამით უკვდავი — ან 🐺 მაქცია, რომელიც სავსე მთვარეზე გლეჯს.
        </p>
        <p className="font-mono text-[11px] leading-snug pt-1" style={{ color: '#ffb066cc' }}>
          ერთი თამაში ბოლომდე — და ჰელოუინის ჩარჩო შენია.
        </p>
      </div>
    </div>
  );
}
