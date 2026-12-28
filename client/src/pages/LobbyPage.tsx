import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { useGameStore } from '@/store/gameStore';
import { useSocialStore } from '@/store/socialStore';
import { useAuthStore } from '@/store/authStore';
import { useT } from '@/store/langStore';
import { BottomSheet, Button, Icon, IconButton, Input, Modal, Toggle } from '@/components/ui/kit';
import '@/components/mafia/mafia.css';
import { PrivateWarning } from '@/components/ui/TablePrivacy';
import { PRIVATE_ROOMS_ENABLED } from '@/lib/tablePrivacy';
import { Avatar } from '@/components/ui/Avatar';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { VoiceControls } from '@/components/game/VoiceControls';
import { VoiceParticipants } from '@/components/game/VoiceParticipants';
import { RolePickerPanel } from '@/components/lobby/RolePickerPanel';
import { extractYouTubeId } from '@/lib/videoLink';
import { RoleInfoModal } from '@/components/ui/RoleInfoModal';
import { RolesStrip } from '@/components/game/RolesStrip';
import { RoomMoreMenu } from '@/components/ui/RoomMoreMenu';
import { PlayerActionMenu } from '@/components/ui/PlayerActionMenu';
import { socket } from '@/lib/socket';
import type { PlayerPublic } from '@/types/index';
import { useModQuickStore } from '@/store/modQuickStore';
import { useVoiceChat, registerVoiceGestureRetry } from '@/hooks/useVoiceChat';
import { useLivekitRoomVoice, useLiveKitGate } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { useGameSounds } from '@/hooks/useSoundFX';
import { PlayerName } from '@/components/ui/PlayerName';
import { LobbyItemsBar } from '@/components/game/LobbyItemsBar';
import { IncognitoPanel } from '@/components/game/IncognitoPanel';
import { useIncognitoStore } from '@/store/incognitoStore';
import { RoomFxLayer } from '@/components/game/RoomFxLayer';
import { AdminsHere } from '@/components/ui/tableUi';
import { InvitePeoplePicker, type InviteDelivery } from '@/components/social/InvitePeoplePicker';
import { roomSkinStyle } from '@/constants/perks';

export function LobbyPage() {
  const {
    room, myPlayer, amHost, toggleReady, kickPlayer, startGame,
    updateSettings, leaveRoom, transferHost, isLoading, autoStartCountdown,
    claimDonModerator, toSpectator, toPlayer,
  } = useGameStore(s => ({
    room: s.room,
    myPlayer: s.myPlayer(),
    amHost: s.amHost(),
    toggleReady: s.toggleReady,
    kickPlayer: s.kickPlayer,
    startGame: s.startGame,
    updateSettings: s.updateSettings,
    leaveRoom: s.leaveRoom,
    transferHost: s.transferHost,
    isLoading: s.isLoading,
    autoStartCountdown: s.autoStartCountdown,
    claimDonModerator: s.claimDonModerator,
    toSpectator: s.toSpectator,
    toPlayer: s.toPlayer,
  }));

  const { openProfile, openDmList, unreadDmCount } = useSocialStore();
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const isOwner = useAuthStore(s => s.profile?.moderatorLevel === 'owner');
  const myLevel = useAuthStore(s => s.profile?.level ?? 1);
  const { fillBots, clearBots } = useGameStore(s => ({ fillBots: s.fillBots, clearBots: s.clearBots }));

  // ── Night music (settings card) ─────────────────────────────────────
  const [nmInput, setNmInput] = useState('');
  const [nmError, setNmError] = useState(false);
  const [nmPreview, setNmPreview] = useState<{ title: string; thumb: string } | null>(null);
  const nmVideoId = room?.settings.nightMusicVideoId ?? null;
  useEffect(() => {
    setNmPreview(null);
    if (!nmVideoId) return;
    let cancelled = false;
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://youtu.be/' + nmVideoId)}&format=json`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!cancelled && d) setNmPreview({ title: d.title ?? '', thumb: d.thumbnail_url ?? '' }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [nmVideoId]);
  const handleNmInput = (raw: string) => {
    setNmInput(raw);
    if (!raw.trim()) { setNmError(false); return; }
    const id = extractYouTubeId(raw.trim());
    if (id) {
      setNmError(false);
      if (id !== nmVideoId) updateSettings({ nightMusicVideoId: id, nightMusicEnabled: true });
      setNmInput('');
    } else {
      setNmError(true);
    }
  };

  const handleLeave = () => { voice.leaveVoice(); leaveRoom(); };
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showRoleGuide, setShowRoleGuide] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [confirmTransferId, setConfirmTransferId] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showSpectators, setShowSpectators] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [playerRoles, setPlayerRoles] = useState<Record<string, { role: string; team: string; won: boolean }>>({});
  const [showInvite, setShowInvite] = useState(false);
  const [lobbyActionTarget, setLobbyActionTarget] = useState<PlayerPublic | null>(null);
  const t = useT();
  const voice = useVoiceChat();
  useGameSounds();
  const autoJoined = useRef(false);

  const amSpectator = myPlayer?.isSpectator ?? false;

  // The server is the authority on whether we are masked — it refuses the flag
  // from a free account, and it re-derives the alias on every reconnect. Mirror
  // it rather than trusting whatever the toggle last did.
  const syncIncognito = useIncognitoStore(s => s.syncFromRoom);
  useEffect(() => { syncIncognito(myPlayer); }, [myPlayer?.incognito, myPlayer?.myAlias, syncIncognito]);

  // LiveKit voice in the lobby: the room maps to a LiveKit room of the same id.
  // When enabled it REPLACES the legacy mesh here (mesh auto-join and controls
  // are guarded on livekitEnabled) so the mic is never double-captured.
  const { enabled: livekitEnabled, resolved: livekitResolved } = useLiveKitGate();
  const lobbyVoice = useLivekitRoomVoice({
    roomId: room?.id ?? null,
    identity: myPlayer?.id ?? null,
    active: livekitEnabled && !!room,
    listenOnly: amSpectator,
  });

  // Track unread lobby chat messages (mobile floating bubble badge)
  const chatLen = room?.chat.length ?? 0;
  const prevChatLen = useRef(chatLen);
  useEffect(() => {
    if (!showChat && chatLen > prevChatLen.current) {
      setUnreadChat(u => u + chatLen - prevChatLen.current);
    }
    prevChatLen.current = chatLen;
  }, [chatLen, showChat]);

  useEffect(() => {
    if (showChat) setUnreadChat(0);
  }, [showChat]);

  useEffect(() => {
    if (!room?.id || autoJoined.current || voice.channel) return;
    if (!livekitResolved) return;          // wait until we know which voice to use
    if (livekitEnabled) { autoJoined.current = true; return; } // LiveKit owns voice — skip mesh
    autoJoined.current = true;
    if (amSpectator) {
      voice.joinVoiceListenOnly('room');
    } else {
      // Try immediately (works on Android / pre-granted). If it fails silently
      // (iOS Safari, no pre-granted permission), wait for the first tap.
      voice.joinVoice('room', false, true).catch(() => {});
      registerVoiceGestureRetry(() => voice.joinVoice('room', false, false));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id, amSpectator, livekitResolved, livekitEnabled]);

  const profileIds = room?.players
    ? [...room.players.values()].filter(p => !p.isSpectator && p.profileId).map(p => p.profileId!)
    : [];
  const profileIdsKey = profileIds.sort().join(',');

  useEffect(() => {
    if (!profileIds.length || !room?.code) return;
    socket.emit('lobby:player_roles' as any, { profileIds, roomCode: room.code }, (res: any) => {
      if (res?.data) setPlayerRoles(res.data);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileIdsKey, room?.code]);

  if (!room) return null;
  // Host always first (#1), then everyone else in join order
  const activePlayers = [
    ...room.players.filter(p => !p.isSpectator && p.isHost),
    ...room.players.filter(p => !p.isSpectator && !p.isHost),
  ];
  const spectators = room.players.filter(p => p.isSpectator);
  // What every OTHER client's list contains: the server already strips invisible
  // spectators from their copies, and the only one it can ever leave in ours is
  // ourselves. So dropping our own hidden row reconstructs their view exactly.
  const visibleSpectatorCount = spectators.filter(s => !(s.id === myPlayer?.id && s.invisibleSpectator)).length;
  const playerCount = activePlayers.length;
  const minPlayers = room.settings.minPlayers;
  const canStart = amHost && playerCount >= minPlayers;
  const readyCount = activePlayers.filter(p => !p.isHost && p.isReady).length;
  const nonHostCount = activePlayers.filter(p => !p.isHost).length;
  const allReady = nonHostCount > 0 && readyCount === nonHostCount;
  const readyPct = nonHostCount > 0 ? (readyCount / nonHostCount) * 100 : 0;

  function roleColor(team: string) {
    return team === 'mafia' ? 'rgba(239,68,68,0.65)'
      : team === 'yakuza' ? 'rgba(251,146,60,0.65)'
      : team === 'cult' ? 'rgba(168,85,247,0.65)'
      : team === 'neutral' ? 'rgba(250,204,21,0.65)'
      : 'rgba(34,211,238,0.55)';
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(`https://voidmafia.one/join/${room.code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    const url = `https://voidmafia.one/join/${room.code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Void Mafia', text: `Join my game — code: ${room.code}`, url });
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      } catch {}
    } else {
      navigator.clipboard.writeText(url);
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    }
  };

  // Room Skin perk: the host's palette dresses the room for everyone in it.
  // Only the page ground and the ambient glow change — card surfaces, text and
  // every state colour (ready / host / danger) stay exactly as they were, so no
  // skin can make the lobby unreadable.
  const skin = roomSkinStyle(room.skin);

  const lastMsg = [...room.chat].reverse().find(m => !m.isSystem) ?? null;
  const needMore = t.mafia.needMore.replace('{n}', String(minPlayers - playerCount));
  const roleNames = t.game.roles as Record<string, string>;

  return (
    <div
      className="min-h-screen relative overflow-hidden"
      style={{ background: skin.page, transition: 'background 0.4s ease' }}
    >
      {/* Ambient — single top glow only */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: skin.glow }}
      />

      {/* Entrance banners and thrown stickers (server-broadcast, everyone sees
          the same thing at the same moment). */}
      <RoomFxLayer />

      <div className="relative z-10 max-w-5xl mx-auto px-3 pt-3 vmk vmf-lobby vmf-pad">

        {/* ── Header ──────────────────────────────────────────── */}
        <div className="vmf-bar">
          <button type="button" className="vmf-sq is-danger" onClick={() => setShowLeaveConfirm(true)} disabled={isLoading}
            aria-label={playerCount > 1 ? t.mafia.leaveRoom : t.mafia.closeRoom} title={playerCount > 1 ? t.mafia.leaveRoom : t.mafia.closeRoom} data-testid="lobby-leave">
            <Icon name="logout" size={20} />
          </button>
          <div className="grow" />
          {isMod && (
            <button type="button" className="vmf-sq" style={{ color: '#22d3ee' }} onClick={() => useModQuickStore.getState().setFull(true)} aria-label={t.mafia.modPanel} title={t.mafia.modPanel}>
              <Icon name="shield" size={20} />
            </button>
          )}
          <button type="button" className="vmf-sq" onClick={openDmList} aria-label={t.mafia.dms} title={t.mafia.dms} data-testid="lobby-dms">
            <Icon name="send" size={20} />
            {unreadDmCount > 0 && <em>{unreadDmCount > 9 ? '9+' : unreadDmCount}</em>}
          </button>
          <button type="button" className="vmf-sq" onClick={() => setShowMoreMenu(true)} aria-label={t.mafia.more} title={t.mafia.more} data-testid="lobby-more">
            <Icon name="menu" size={20} />
          </button>
        </div>

        {/* ── Room code: how people get in ────────────────────── */}
        <div className="vmf-card vmf-code">
          <div className="t">
            <small>{room.name || t.mafia.roomCode}</small>
            <strong data-testid="lobby-code">{room.code}</strong>
            {(room.settings.isPrivate || room.settings.password || room.settings.ranked) && (
              <div className="vmf-tags">
                {room.settings.isPrivate && <span className="vmf-tag" style={{ '--c': '#fbbf24' } as React.CSSProperties}>🔒 {t.rooms.privateRoom}</span>}
                {room.settings.ranked && !room.settings.isPrivate && !room.settings.password && <span className="vmf-tag" style={{ '--c': '#a855f7' } as React.CSSProperties}>⚔️ {t.mafia.ranked}</span>}
              </div>
            )}
          </div>
          <div className="acts">
            <Button variant="secondary" icon={copied ? 'check' : 'copy'} onClick={handleCopy} data-testid="lobby-copy">{copied ? t.mafia.copied : t.mafia.copy}</Button>
            <Button variant="secondary" icon={shared ? 'check' : 'share'} onClick={handleShare} data-testid="lobby-share">{t.mafia.share}</Button>
          </div>
        </div>

        {/* ── Items (perks) ────────────────────────────────────── */}
        {/* Top of the lobby on purpose: this is where invisibility and the
            anonymous mask actually take effect. */}
        <div className="mt-2.5"><LobbyItemsBar isSpectator={amSpectator} liveInvisible={!!myPlayer?.invisibleSpectator} isHost={amHost} /></div>

        {/* ── Incognito (verified) ─────────────────────────────── */}
        <div className="flex flex-col items-start"><IncognitoPanel /></div>

        {/* ── Main grid ────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-2.5">

          {/* Left column — players + actions */}
          <div className="lg:col-span-2 space-y-3 min-w-0">

            {/* ── Player list ─────────────────────────────────── */}
            <div className="vmf-card">
              <div className="vmf-phead">
                <h2>{t.lobby.players}<em data-testid="lobby-count">{playerCount}</em></h2>
                <AdminsHere ids={room.players.filter(p => !(p.id === myPlayer?.id && p.invisibleSpectator)).map(p => p.profileId)} />
                {spectators.length > 0 && (
                  <Button variant="ghost" icon="eye" onClick={() => setShowSpectators(v => !v)} aria-expanded={showSpectators} aria-label={t.mafia.watching} data-testid="lobby-spectators">
                    {/* Your own invisible row inflates this number by one, and
                        only in your copy. Show what everyone else sees. */}
                    {myPlayer?.invisibleSpectator ? `${visibleSpectatorCount} +${t.mafia.you}` : spectators.length}
                  </Button>
                )}
                {/* Any player, not only the host: whoever knows someone with
                    a free evening is the one who can fill the room. */}
                {!myPlayer?.isSpectator && (
                  <Button variant="tonal" icon="userPlus" accent="#f59e0b" onClick={() => setShowInvite(true)} data-testid="lobby-invite">{t.mafia.invite}</Button>
                )}
              </div>

              {nonHostCount > 0 && (
                <div className="vmf-ready">
                  <span>{t.mafia.readyCount.replace('{a}', String(readyCount)).replace('{b}', String(nonHostCount))}</span>
                  <i><b style={{ width: `${readyPct}%` }} /></i>
                </div>
              )}

              {/* Rows */}
              <ul className="vmf-list">
                {activePlayers.map((player, i) => {
                  const isMe = player.id === myPlayer?.id;
                  const past = player.profileId ? playerRoles[player.profileId] : undefined;
                  return (
                    <li
                      key={player.id}
                      className="vmf-p"
                      data-me={isMe ? 'true' : undefined}
                      data-testid="lobby-player"
                      onClick={() => {
                        if (!player.profileId) return;
                        if (isMe) { openProfile(player.profileId); }
                        else { setLobbyActionTarget(player as PlayerPublic); }
                      }}
                    >
                      <span className="n">{i + 1}</span>
                      <Avatar pid={player.profileId} name={player.name} isHost={player.isHost} size="md" src={player.avatarUrl ?? undefined} />

                      <div className="who">
                        <div className="name" style={{ color: player.isModerator ? '#6ee7a8' : undefined }}>
                          <span>
                            {/* Your own row shows the ALIAS while you are masked: what you need to see is what the table sees. */}
                            {player.incognito && player.myAlias
                              ? <span style={{ color: '#c4b5fd' }}>🕶 {player.myAlias}</span>
                              : <PlayerName profileId={player.profileId} name={player.name} />}
                          </span>
                          {isMe && <span className="vmf-tag" style={{ '--c': '#8b5cf6' } as React.CSSProperties}>{t.mafia.you}</span>}
                          {player.incognito && <span className="vmf-tag" style={{ '--c': '#a78bfa' } as React.CSSProperties}>{player.name}</span>}
                          {/* You are a moderator, so you are seeing a name the rest of the table cannot. */}
                          {player.maskedToOthers && (
                            <span className="vmf-tag" style={{ '--c': '#a78bfa' } as React.CSSProperties} title="მოდერატორის ხედი — სხვები ხედავენ ფსევდონიმს">🕶 {player.aliasShown}</span>
                          )}
                          {player.isModerator && <span className="vmf-tag" style={{ '--c': '#34d399' } as React.CSSProperties}>{t.mafia.mod}</span>}
                        </div>
                        <div className="sub">
                          {player.isHost ? <span className="st" data-host="true"><Icon name="crown" size={13} />{t.rooms.host}</span>
                            : <span className="st" data-on={player.isReady ? 'true' : undefined}><Icon name={player.isReady ? 'check' : 'clock'} size={13} />{player.isReady ? t.mafia.isReady : t.mafia.waiting}</span>}
                          {!player.isConnected && <span style={{ color: '#fbbf24' }}>{t.mafia.reconnecting}</span>}
                          {past && <span style={{ color: roleColor(past.team) }}>{t.mafia.lastRole.replace('{r}', roleNames[past.role] ?? past.role)}</span>}
                        </div>
                      </div>

                      {/* Host controls */}
                      {amHost && !isMe && (
                        <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                          {confirmTransferId === player.id ? (
                            <>
                              <span className="text-[12px] font-bold text-yellow-300">{t.mafia.makeHost}</span>
                              <button type="button" className="hbtn" style={{ '--c': '#fbbf24' } as React.CSSProperties} aria-label={t.mafia.makeHost}
                                onClick={() => { transferHost(player.id); setConfirmTransferId(null); }} disabled={isLoading}><Icon name="check" size={18} /></button>
                              <button type="button" className="hbtn" aria-label={t.lobbyPage.cancel} onClick={() => setConfirmTransferId(null)}><Icon name="close" size={18} /></button>
                            </>
                          ) : (
                            <>
                              <button type="button" className="hbtn" style={{ '--c': '#fbbf24' } as React.CSSProperties} aria-label={t.mafia.transferHost} title={t.mafia.transferHost}
                                data-testid="lobby-transfer" onClick={() => setConfirmTransferId(player.id)}><Icon name="crown" size={18} /></button>
                              <button type="button" className="hbtn" style={{ '--c': '#ff8093' } as React.CSSProperties} aria-label={t.mafia.kick} title={t.mafia.kick}
                                data-testid="lobby-kick" onClick={() => kickPlayer(player.id)}><Icon name="close" size={18} /></button>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
                {playerCount < minPlayers && Array.from({ length: Math.min(3, minPlayers - playerCount) }, (_, i) => (
                  <li key={`slot-${i}`} className="vmf-slot" aria-hidden={i > 0}><i />{i === 0 ? needMore : ''}</li>
                ))}
              </ul>

              {/* Spectator list (collapsible) */}
              {showSpectators && spectators.length > 0 && (
                <div className="px-4 pb-3 border-t border-white/[0.08]">
                  <p className="text-[13px] font-bold text-white/60 pt-2 mb-1.5">{t.mafia.watching}</p>
                  <div className="space-y-0.5">
                    {spectators.map(s => {
                      // The server sends an invisible spectator's row to that spectator ONLY.
                      const hiddenSelf = s.id === myPlayer?.id && !!s.invisibleSpectator;
                      return (
                        <div key={s.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg"
                          style={hiddenSelf ? { border: '1px dashed rgba(155,0,255,0.45)', background: 'rgba(155,0,255,0.08)' } : undefined}>
                          <span className="text-[13px]">{hiddenSelf ? '🕵️' : '👁'}</span>
                          <span className="text-[13px]" style={{ color: hiddenSelf ? '#d9b8ff' : 'rgba(255,255,255,0.7)' }}>{s.name}</span>
                          {hiddenSelf && <span className="text-[11px] ml-auto" style={{ color: 'rgba(217,184,255,0.8)' }}>უჩინარი · მხოლოდ შენ ხედავ</span>}
                        </div>
                      );
                    })}
                  </div>
                  {myPlayer?.invisibleSpectator && (
                    <p className="text-[11px] text-white/45 leading-snug pt-1.5">
                      სხვა მოთამაშეების სიაში ეს ჩანაწერი საერთოდ არ არსებობს — არც სახელი, არც დამკვირვებლების რიცხვში.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* ── Don Mode lobby section ─────────────────────── */}
            {room.settings.donMode && (() => {
              const modPlayer = room.donModeratorId
                ? room.players.find(p => p.id === room.donModeratorId) ?? null
                : null;
              const iAmModerator = myPlayer?.id === room.donModeratorId;
              return (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl border p-4 space-y-3"
                  style={{ borderColor: 'rgba(155,0,255,0.35)', background: 'linear-gradient(160deg, rgba(30,6,55,0.75), rgba(10,4,24,0.9))', boxShadow: '0 0 24px rgba(155,0,255,0.1)' }}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl" style={{ filter: 'drop-shadow(0 0 8px rgba(192,132,252,0.8))' }}>♛</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-sm tracking-[0.18em] uppercase" style={{ color: '#c084fc' }}>{t.lobbyPage.donModeTitle}</p>
                      <p className="font-mono text-[11px] text-white/35">
                        {t.lobbyPage.donModeExact10}{room.settings.donModerator ? t.lobbyPage.donModePlusModerator : ''}{t.lobbyPage.donModeDeck}
                      </p>
                    </div>
                  </div>

                  {/* წამყვანის slot — appears when the host enables moderator play */}
                  {room.settings.donModerator && (
                    modPlayer ? (
                      <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                        style={{ background: 'rgba(155,0,255,0.12)', border: '1px solid rgba(192,132,252,0.4)' }}>
                        <Avatar name={modPlayer.name} size="sm" src={modPlayer.avatarUrl ?? undefined} />
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[12px] font-bold text-white/85 truncate">♛ {modPlayer.name}</p>
                          <p className="font-mono text-[10px]" style={{ color: 'rgba(192,132,252,0.7)' }}>{t.lobbyPage.gameModerator}</p>
                        </div>
                        {(iAmModerator || amHost) && (
                          <button
                            onClick={() => claimDonModerator(false)}
                            disabled={isLoading}
                            className="px-2.5 py-1.5 rounded-lg font-mono text-[11px] text-white/40 border border-white/10 hover:text-red-400/70 hover:border-red-400/30 transition-all disabled:opacity-40"
                          >
                            {t.lobbyPage.removeModerator}
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        onClick={() => claimDonModerator(true)}
                        disabled={isLoading || amSpectator}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-mono text-[12.5px] font-bold transition-all active:scale-[0.98] disabled:opacity-40"
                        style={{ background: 'rgba(155,0,255,0.15)', border: '1.5px dashed rgba(192,132,252,0.5)', color: '#c084fc' }}
                      >
                        {t.lobbyPage.becomeModerator}
                      </button>
                    )
                  )}
                </motion.div>
              );
            })()}

            {/* ── Action dock: ready / start, settings, leave, chat ── */}
            <div className="vmf-dock vmf-actions">
              <AnimatePresence>
                {autoStartCountdown !== null && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="vmf-count" role="status">
                    <Icon name="clock" size={18} />{t.mafia.startsIn.replace('{n}', String(autoStartCountdown))}
                  </motion.div>
                )}
              </AnimatePresence>

              {amHost && isOwner && (
                <div className="row">
                  {[10, 12].map(target => {
                    const need = target - playerCount;
                    if (need <= 0) return null;
                    return (
                      <Button key={target} className="main" variant="ghost" icon="bot" onClick={() => fillBots(need)} disabled={isLoading}>
                        +{need} → {target}
                      </Button>
                    );
                  })}
                  {[...room.players.values()].some(p => p.isBot) && (
                    <Button variant="danger" icon="close" onClick={() => clearBots()} disabled={isLoading}>{t.mafia.bots}</Button>
                  )}
                </div>
              )}

              <div className="row">
                {!amHost && !amSpectator && (
                  <Button
                    className="main" size="lg" icon={myPlayer?.isReady ? 'check' : undefined}
                    accent={myPlayer?.isReady ? '#16a34a' : '#8b5cf6'}
                    loading={isLoading}
                    data-testid="lobby-ready"
                    aria-pressed={!!myPlayer?.isReady}
                    onClick={() => {
                      toggleReady();
                      if (!livekitEnabled && !voice.channel) voice.joinVoice('room').catch(() => {});
                    }}
                  >
                    {myPlayer?.isReady ? t.mafia.readyDone : t.mafia.iAmReady}
                  </Button>
                )}
                {amSpectator && (
                  <Button className="main" size="lg" accent="#8b5cf6" loading={isLoading} onClick={() => toPlayer().catch(() => {})} data-testid="lobby-take-seat">
                    {t.lobbyPage.joinGameCta}
                  </Button>
                )}
                {amHost && !amSpectator && (
                  <Button className="main" size="lg" accent="#8b5cf6" loading={isLoading} disabled={!canStart} onClick={() => startGame()} data-testid="lobby-start">
                    {canStart ? t.lobby.startGame : needMore}
                  </Button>
                )}
                <button type="button" className="vmf-sq" onClick={() => setShowSettings(v => !v)} aria-label={t.mafia.settings} title={t.mafia.settings} data-testid="lobby-settings">
                  <Icon name="settings" size={22} />
                </button>
              </div>
              {amSpectator && <p className="text-center text-[12px] font-bold text-white/60">👁 {t.lobby.watchingSpectator}</p>}

              <button type="button" className="vmf-chatline" data-unread={unreadChat > 0 ? 'true' : undefined} data-testid="lobby-chat-open"
                onClick={() => { setShowChat(true); setUnreadChat(0); }}>
                <Icon name="chat" size={18} />
                <span>{lastMsg ? `${lastMsg.senderName}: ${lastMsg.text}` : t.lobbyPage.lobbyChat}</span>
                {unreadChat > 0 && <b>{unreadChat > 9 ? '9+' : unreadChat}</b>}
              </button>
            </div>

            {/* ── Settings sheet (everyone can view, host edits) ── */}
            <BottomSheet open={showSettings} onClose={() => setShowSettings(false)} title={t.lobbyPage.settingsTitle} subtitle={amHost ? t.lobbyPage.settingsAutoSave : t.lobbyPage.settingsViewMode} testId="lobby-settings-sheet">
              <div className="vmf-set">
                {!amHost && <p style={{ color: '#c4a5ff' }}>🔒 {t.lobbyPage.onlyHostCanEdit}</p>}
                {PRIVATE_ROOMS_ENABLED && (
                  <section className="vmf-card">
                    <h3>{t.lobby.passwordSection}</h3>
                    {amHost ? (
                      <Input type="text" maxLength={64} placeholder={t.lobby.passwordOpen} aria-label={t.lobby.passwordSection}
                        value={room.settings.password ?? ''} onChange={e => updateSettings({ password: e.target.value })} />
                    ) : (
                      <p>{room.settings.password ? t.lobbyPage.protectedRoom : t.lobby.passwordOpen}</p>
                    )}
                    {room.settings.password && amHost && <p>{t.lobby.passwordHint}</p>}
                    {room.settings.password && <PrivateWarning />}
                  </section>
                )}

                <section className="vmf-card">
                  <h3>{t.mafia.hostPrivileges}</h3>
                  <Toggle
                    checked={!!room.settings.hostSkipPrivilege}
                    disabled={!amHost || myLevel < 13}
                    onChange={v => updateSettings({ hostSkipPrivilege: v })}
                    label={`⏭ ${t.mafia.skipSpeech}`}
                    hint={amHost && myLevel < 13 ? t.lobbyPage.requiresLvl13.replace('{n}', String(13 - myLevel)) : room.settings.hostSkipPrivilege ? t.mafia.skipOn : t.mafia.skipOff}
                  />
                </section>

                <section className="vmf-card">
                  <h3>{t.mafia.rankedMode}</h3>
                  <Toggle
                    checked={!!room.settings.ranked}
                    disabled={!amHost}
                    onChange={v => updateSettings({ ranked: v })}
                    accent="#a855f7"
                    label={`⚔️ ${t.mafia.rankedMatch}`}
                    hint={room.settings.ranked ? t.mafia.rankedOn : t.mafia.rankedOff}
                  />
                </section>

                <section className="vmf-card">
                  <Toggle
                    checked={!!(room.settings.nightMusicEnabled && nmVideoId)}
                    disabled={!amHost || !nmVideoId || isLoading}
                    onChange={() => updateSettings({ nightMusicEnabled: !room.settings.nightMusicEnabled })}
                    label={t.lobbyPage.nightMusicTitle}
                    hint={t.lobbyPage.nightMusicHint}
                  />
                      {amHost && (
                        <input
                          type="text"
                          value={nmInput}
                          onChange={e => handleNmInput(e.target.value)}
                          placeholder={t.lobbyPage.youtubeLinkPlaceholder}
                          className="w-full bg-white/[0.03] border rounded-lg px-3 py-2 text-sm font-mono text-white/65 placeholder-white/15 focus:outline-none transition-colors"
                          style={{ borderColor: nmError ? 'rgba(255,45,85,0.5)' : 'rgba(255,255,255,0.07)' }}
                        />
                      )}
                      {nmError && (
                        <p className="text-[11px] font-mono mt-1.5" style={{ color: '#ff2d55' }}>{t.lobbyPage.invalidYoutubeLink}</p>
                      )}

                      {/* Current track preview */}
                      {nmVideoId && (
                        <div className="flex items-center gap-2.5 mt-2.5 px-2.5 py-2 rounded-lg"
                          style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.15)' }}>
                          {nmPreview?.thumb
                            ? <img src={nmPreview.thumb} alt="" className="w-10 h-7 rounded object-cover flex-shrink-0" />
                            : <span className="text-base flex-shrink-0">🎵</span>}
                          <p className="flex-1 min-w-0 font-mono text-[11px] text-white/55 truncate">
                            {nmPreview?.title || `ID: ${nmVideoId} ✓`}
                          </p>
                          {amHost && (
                            <button
                              onClick={() => updateSettings({ nightMusicVideoId: null, nightMusicEnabled: false })}
                              disabled={isLoading}
                              className="flex-shrink-0 font-mono text-[12px] text-white/30 hover:text-red-400/70 transition-colors"
                              title={t.lobbyPage.deleteAction}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      )}
                </section>

                    {room.settings.donMode ? (
                      /* ── Don Mode settings — fixed deck, only the წამყვანი choice ── */
                      <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'rgba(155,0,255,0.3)', background: 'rgba(20,0,40,0.5)' }}>
                        <div>
                          <h4 className="text-xs font-display font-bold uppercase tracking-widest" style={{ color: 'rgba(200,130,255,0.85)' }}>
                            {t.lobbyPage.donModeTitleSettings}
                          </h4>
                          <p className="text-[12px] font-mono text-white/30 mt-0.5">
                            {t.lobbyPage.donModeRolesFixed}
                          </p>
                        </div>

                        {/* წამყვანით / წამყვანის გარეშე */}
                        <button
                          onClick={() => amHost && updateSettings({ donModerator: !room.settings.donModerator })}
                          disabled={!amHost || isLoading}
                          className="w-full flex items-center justify-between gap-3 py-1 disabled:cursor-default"
                        >
                          <div className="text-left">
                            <p className={clsx('text-[13px] font-mono', amHost ? 'text-white/70' : 'text-white/45')}>{t.lobbyPage.donModeratorPlayLabel}</p>
                            <p className="text-[12px] font-mono text-white/30 mt-0.5">
                              {room.settings.donModerator
                                ? t.lobbyPage.donModeratorOnDesc
                                : t.lobbyPage.donModeratorOffDesc}
                            </p>
                          </div>
                          <div className={clsx(
                            'relative rounded-full flex-shrink-0 transition-colors duration-200',
                            room.settings.donModerator ? 'bg-neon-purple/70' : 'bg-white/10',
                          )} style={{ height: '22px', minWidth: '40px' }}>
                            <span className="absolute top-0.5 rounded-full bg-white transition-all duration-200"
                              style={{ width: '18px', height: '18px', left: room.settings.donModerator ? '20px' : '2px' }} />
                          </div>
                        </button>

                        <div className="space-y-1 text-[11px] font-mono text-white/30 pl-1 pt-1 border-t border-white/[0.06]">
                          <p>{t.lobbyPage.donFlowPlanningNight}</p>
                          <p>{t.lobbyPage.donFlowIndividualSpeeches}</p>
                          <p>{t.lobbyPage.donFlowChecks}</p>
                          <p>{t.lobbyPage.donFlowTie}</p>
                          <p>{t.lobbyPage.donFlowModerator}</p>
                        </div>
                      </div>
                    ) : (
                      <RolePickerPanel
                        settings={room.settings}
                        playerCount={playerCount}
                        onUpdate={updateSettings}
                        isLoading={isLoading}
                        readOnly={!amHost}
                      />
                    )}
              </div>
            </BottomSheet>

            <RolesStrip counts={room.activeRoleCounts} />

            {/* ── Voice ───────────────────────────────────────── */}
            {livekitEnabled ? (
              <LiveKitVoiceBarView voice={lobbyVoice} />
            ) : (
            <VoiceControls
              channel={voice.channel}
              status={voice.status}
              isMuted={voice.isMuted}
              forceMuted={voice.forceMuted}
              cameraOn={voice.cameraOn}
              isLocalSpeaking={voice.isLocalSpeaking}
              peerCount={voice.peers.length}
              error={voice.error}
              listenOnly={voice.listenOnly || amSpectator}
              defaultChannel="room"
              hideCamera
              hideLeave
              isRefreshing={voice.isRefreshing}
              onJoin={amSpectator
                ? () => voice.joinVoiceListenOnly('room')
                : (ch, wc) => voice.joinVoice(ch, wc)}
              onLeave={voice.leaveVoice}
              onToggleMute={voice.toggleMute}
              onToggleCamera={voice.toggleCamera}
              onReset={voice.resetConnection}
            />
            )}
            {voice.channel && voice.peers.length > 0 && (
              <div className="px-1">
                <VoiceParticipants
                  localName={myPlayer?.name ?? 'You'}
                  isLocalSpeaking={voice.isLocalSpeaking}
                  isMuted={voice.isMuted}
                  peers={voice.peers}
                  spectatorSocketIds={new Set(room.players.filter(p => p.isSpectator).map(p => p.socketId))}
                />
              </div>
            )}
          </div>

          {/* ── Chat column (desktop) ───────────────────────────── */}
          <div className="hidden lg:flex lg:col-span-1 vmf-card min-h-[360px] flex-col overflow-hidden">
            <p className="px-4 py-3 text-[14px] font-bold border-b border-white/[0.08]">{t.mafia.chat}</p>
            <div className="flex-1 min-h-0 p-3"><ChatPanel /></div>
          </div>
        </div>
      </div>

      {/* Mobile chat overlay panel */}
      <AnimatePresence>
        {showChat && (
          <motion.div key="lobby-chat-overlay" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.25 }}
            className="lg:hidden vmk vmf-chatfull" data-testid="lobby-chat">
            <header>
              <h3>{t.mafia.chat}</h3>
              <IconButton icon="close" label={t.mafia.close} variant="soft" onClick={() => setShowChat(false)} />
            </header>
            <div className="flex-1 min-h-0 p-3">
              <ChatPanel />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <RoleInfoModal open={showRoleGuide} onClose={() => setShowRoleGuide(false)} />

      <RoomMoreMenu
        open={showMoreMenu}
        onClose={() => setShowMoreMenu(false)}
        phase="lobby"
        roomCode={room.code}
        players={room.players}
        amHost={amHost}
        isMod={isMod}
        isSpectator={amSpectator}
        activeRoleCounts={room.activeRoleCounts}
        clanId={room.clanId}
        clanRoom={room.clanRoom}
        viewerClanId={useAuthStore.getState().myClanId}
        viewerClanRole={useAuthStore.getState().myClanRole}
        voice={{
          channel: voice.channel,
          status: voice.status,
          isMuted: voice.isMuted,
          cameraOn: voice.cameraOn,
          listenOnly: amSpectator,
          peerCount: voice.peers.length,
          forceMuted: voice.forceMuted,
          error: voice.error,
          defaultChannel: 'room',
          onJoin: (ch, withCamera) => {
            if (amSpectator) { voice.joinVoiceListenOnly(ch ?? 'room'); return; }
            voice.joinVoice(ch ?? 'room', withCamera);
          },
          onLeave: () => voice.leaveVoice(),
          onToggleMute: voice.toggleMute,
          onToggleCamera: voice.toggleCamera,
          onReset: voice.channel ? () => {
            const hadCamera = voice.cameraOn;
            voice.leaveVoice();
            setTimeout(() => voice.joinVoice('room', hadCamera), 800);
          } : undefined,
        }}
        onLeaveRoom={handleLeave}
        onShowRoleGuide={() => setShowRoleGuide(true)}
        onKickPlayer={amHost ? kickPlayer : undefined}
      />

      {/* Mod panel overlay */}

      {/* Leave / switch confirm */}
      <Modal open={showLeaveConfirm} onClose={() => setShowLeaveConfirm(false)} testId="lobby-leave-confirm"
        title={playerCount > 1 ? t.lobbyPage.leaveDialogTitle : t.mafia.closeRoomQ}>
        <div className="flex flex-col gap-2.5">
          <Button block variant="danger" icon="logout" disabled={isLoading} data-testid="lobby-leave-yes" onClick={() => { setShowLeaveConfirm(false); handleLeave(); }}>
            {t.lobbyPage.leaveRoomCta}
          </Button>
          {!amSpectator && (
            <Button block variant="secondary" icon="eye" disabled={isLoading} onClick={() => { setShowLeaveConfirm(false); toSpectator().catch(() => {}); }}>
              {t.lobbyPage.switchToSpectatorsCta}
            </Button>
          )}
          <Button block variant="ghost" onClick={() => setShowLeaveConfirm(false)}>{t.lobbyPage.cancel}</Button>
        </div>
      </Modal>

      {/* Invite — anyone, not only friends. The same picker the party games use. */}
      <BottomSheet open={showInvite} onClose={() => setShowInvite(false)} title={t.mafia.invite} accent="#f59e0b" testId="lobby-invite-sheet">
        <div className="max-h-[60vh] flex flex-col">
          <InvitePeoplePicker
            invite={p => new Promise<InviteDelivery>((resolve, reject) => {
              socket.emit('room:invite' as any, { friendProfileId: p.profileId }, (res: any) => {
                if (res?.ok) resolve(res.data?.delivered === 'push' ? 'push' : 'live');
                else reject(new Error(res?.error ?? 'ვერ გაიგზავნა'));
              });
            })}
          />
        </div>
      </BottomSheet>

      {/* Player action menu (lobby) */}
      <AnimatePresence>
        {lobbyActionTarget && (
          <PlayerActionMenu
            player={lobbyActionTarget}
            isHostOrMod={amHost || isMod}
            onClose={() => setLobbyActionTarget(null)}
            onOpenProfile={profileId => { openProfile(profileId); setLobbyActionTarget(null); }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}
