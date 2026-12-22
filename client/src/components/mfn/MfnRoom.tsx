import { useEffect, useRef, useState } from 'react';
import { RoomGuide, GameGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useMfnStore, myId, isWatching } from '@/store/mfnStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { toLobbyTable, loadTableChat } from '@/store/tableChat';
import { S, ROLE, TEAM_COLOR } from './mfnStrings';
import { RoleArt } from './mfnArt';
import { SunIcon, MoonIcon } from './mfnIcons';
import { NightScene, DayScene } from './mfnScene';
import { C, ACCENT, PAGE_BG, KEYFRAMES, Frame, IconBtn, Sheet, Chip, fmtSecs, useLeft } from './mfnUi';
import { Lobby, InviteSheet } from './MfnLobby';
import { RolesSheet } from './MfnRoles';
import { PhaseBody, Grid, InfoPanel, LogSheet, PlayersSheet, RoleOverlay, Clock, phaseLabel, phaseSub, setNominateCue } from './MfnPlay';
import { Results } from './MfnResults';
import { mfnAudio } from './mfnAudio';
import { useMfnVoiceGate } from './mfnVoiceGate';
import { useMfnTurnVoice } from './mfnTurnVoice';
import { prepareToSpeak } from '@/services/livekitVoice';

const TONE = toneOf(ACCENT);

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useMfnStore(s => s.room);
  const stateAt = useMfnStore(s => s.stateAt);
  const nudgedBy = useMfnStore(s => s.nudgedBy);
  const error = useMfnStore(s => s.error);
  const { leaveRoom, start, again, clearError, nudge, kick, transferHost } = useMfnStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const ghost = !!room && room.status === 'play' && room.me.playing && !room.me.alive && !amSpectator && room.turn?.speaker !== meId;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [sheet, setSheet] = useState<null | 'roles' | 'people' | 'log' | 'menu' | 'invite' | 'voice' | 'help'>(null);
  const [panel, setPanel] = useState(false);
  const [card, setCard] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [sound, setSound] = useState(true);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `mfn_${room.id}` : null, identity: profile?.id ?? (meId || null), active: voiceOn && !!room, listenOnly: amSpectator });
  const gate = useMfnVoiceGate(room, meId, lk, amSpectator);
  const { warmTap } = useMfnTurnVoice(room, meId, lk, amSpectator);
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  useEffect(() => { mfnAudio.setOn(sound); }, [sound]);
  useEffect(() => { setNominateCue(() => mfnAudio.nominate()); }, []);
  useEffect(() => { if (room?.id) void loadTableChat('mfn', room.id); }, [room?.id, ghost]); // eslint-disable-line react-hooks/exhaustive-deps

  // Short cues only (no ambient sound anywhere): the night falls, the day breaks, the vote opens, a card, my turn, the end.
  const prev = useRef<string>('');
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; return; }
    const k = `${room.id}:${room.phase}:${room.day}:${room.night}:${room.turn?.speaker ?? ''}:${room.vote?.round ?? ''}`;
    if (k === prev.current) return;
    prev.current = k;
    setPanel(false);
    if (room.phase === 'night') mfnAudio.night();
    else if (room.phase === 'morning') { mfnAudio.day(); if (room.log.some(l => l.sec === 'n' && l.no === room.night && l.k === 'died')) mfnAudio.death(); }
    else if (room.phase === 'vote') mfnAudio.vote();
    else if (room.phase === 'deal') mfnAudio.flip();
    else if (room.phase === 'verdict' && room.verdict?.ids.length) mfnAudio.death();
    if ((room.phase === 'turn' || room.phase === 'last' || room.phase === 'defend') && room.turn?.speaker === meId) mfnAudio.myTurn();
  }, [room?.id, room?.phase, room?.day, room?.night, room?.turn?.speaker, room?.vote?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const fin = room?.final;
  useEffect(() => { if (fin && room?.me.playing) mfnAudio.end(); }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps
  const leftMs = useLeft(room?.left ?? 0, stateAt);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const listenOnly = amSpectator || ghost;
  const mic = voiceOn && !listenOnly && room.me.playing ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted && gate.mayTalk, toggle: lk.toggleMic } : voiceOn && room.status !== 'play' && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead, toggle: lk.toggleMic } : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : room.phase === 'vote' ? S.pillVote : room.phase === 'night' || room.phase === 'deal' ? S.pillNight : `${S.pillDay} ${fmtSecs(leftMs)}`);
    return <RoomPill icon="🌙" status={text} tone={TONE} label={S.returnPill} mic={mic} onReturn={() => useGameDock.getState().setMinimized(false)} />;
  }

  const playing = room.status === 'play';
  const myTurnToTalk = playing && !!room.turn && room.turn.speaker === meId;
  const chatOpen = !playing || ghost || amSpectator || room.phase === 'discuss' || myTurnToTalk;
  const layer = (
    <>
      <style>{KEYFRAMES}</style>
      <RoomGuide game="mfn" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      {room.status !== 'lobby' && (
        <TableDock prefix="mfn" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT}
          noChat={!chatOpen} readOnly={room.me.silenced} noReact={room.me.silenced} chatHint={ghost || amSpectator ? S.ghostWatch : undefined} />
      )}
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {sheet === 'roles' && <RolesSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'people' && <PlayersSheet room={room} meId={meId} onPick={pickPlayer} onClose={() => setSheet(null)} />}
      {sheet === 'log' && <LogSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'invite' && <InviteSheet code={room.code} onClose={() => setSheet(null)} />}
      {sheet === 'help' && <GameGuide game="mfn" accent={ACCENT} onClose={() => setSheet(null)} />}
      {sheet === 'voice' && <Sheet title={S.menuVoice} onClose={() => setSheet(null)} testId="mfn-voice-sheet"><LiveKitVoiceBarView voice={lk} listenOnlyLabel={S.voiceListen} /></Sheet>}
      {sheet === 'menu' && (
        <Sheet title={S.menu} onClose={() => setSheet(null)} testId="mfn-menu">
          <div className="flex flex-col" style={{ gap: 6 }}>
            {[
              ['help', `📖 ${S.howTo}`, () => setSheet('help')], ['invite', `➕ ${S.menuInvite}`, () => setSheet('invite')], ['voice', `🎧 ${S.menuVoice}`, () => setSheet('voice')],
              ['reconnect', `🔄 ${S.menuReconnect}`, () => { lk.retry(); setSheet(null); }], ['watchers', `👁 ${S.spectatorsSheet} (${room.spectators.length})`, () => { setSheet(null); setWatchers(true); }],
            ].map(([id, label, fn]) => (
              <button key={id as string} onClick={fn as () => void} data-testid={`mfn-menu-${id}`} className="text-left font-display font-bold active:scale-[0.99]" style={{ minHeight: 48, padding: '0 14px', borderRadius: 14, fontSize: 14, color: C.ink, background: C.panel, border: `1px solid ${C.line}` }}>{label as string}</button>
            ))}
            <p className="font-mono" data-testid="mfn-menu-status" style={{ fontSize: 12, color: lk.connected ? C.green : C.amber, margin: '6px 4px 0' }}>● {S.menuStatus}: {S.statusLine(lk.connected, lk.participants ?? 0)}</p>
          </div>
        </Sheet>
      )}
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <div data-mfn="1" className="h-full relative" style={{ background: PAGE_BG, color: C.ink }}>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  const voiceNote = voiceOn && !amSpectator && playing && gate.reason ? (
    <p className="font-mono text-center" role="status" data-testid="mfn-voice-note" style={{ margin: '0 12px 6px', padding: '5px 10px', borderRadius: 12, fontSize: 12, color: gate.mayTalk ? C.green : '#ffe9b0', background: gate.mayTalk ? 'rgba(63,191,111,.14)' : 'rgba(240,162,54,.14)', border: `1px solid ${gate.mayTalk ? C.green : 'rgba(240,162,54,.45)'}` }}>{gate.mayTalk ? '🎙 ' : '🔇 '}{gate.reason}</p>
  ) : null;
  const voiceFix = playing && room.voiceTrouble ? <p className="font-mono text-center" role="status" data-testid="mfn-voice-trouble" style={{ margin: '0 12px 6px', padding: '5px 10px', borderRadius: 12, fontSize: 12, color: '#ffe9b0', background: 'rgba(245,179,1,.18)', border: '1px solid rgba(245,179,1,.5)' }}>{S.voiceFixing(room.players.find(p => p.userId === room.voiceTrouble)?.nickname ?? '')}</p> : null;
  const warmBtn = warmTap && !amSpectator && playing ? <button type="button" data-testid="mfn-warm-tap" onClick={() => { void prepareToSpeak({ force: false }); }} className="font-display font-black" style={{ margin: '0 12px 6px', fontSize: 13.5, padding: '12px 14px', minHeight: 48, borderRadius: 14, color: '#fff', background: 'rgba(255,200,0,.22)', border: '2px solid #ffc800' }}>{S.voiceWarmTap}</button> : null;
  const voiceBar = voiceNote || voiceFix || warmBtn ? <>{voiceFix}{warmBtn}{voiceNote}</> : null;

  if (room.status === 'lobby') {
    return withExit(
      <Lobby room={room} meId={meId} isHost={isHost} amSpectator={amSpectator} onPick={pickPlayer} onExit={() => setExit(true)} right={eye} mic={mic} error={error} clearError={clearError} start={() => { void start(); }}
        voiceBar={<>{amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} waiting={!!room.amWaiting} /></div>}</>} />,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Frame title={S.result} sub={room.settings.name} onBack={() => setExit(true)} door right={eye}>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 130px', gap: 12 }}>
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onAgain={() => { void again(); }} onLobby={() => { void toLobbyTable('mfn', room.id); }} onExit={() => setExit(true)} onLog={() => setSheet('log')} />
          </div>
        </div>
      </Frame>,
    );
  }

  const night = room.phase === 'night' || room.phase === 'deal';
  const aliveN = room.players.filter(p => p.alive).length;
  const myRole = room.me.playing ? room.me.role : null;
  const iconStyle = { width: 36, height: 36, fontSize: 15 };
  return withExit(
    <div className="relative flex flex-col h-full min-h-0" data-testid="mfn-play" data-phase={room.phase} data-day={room.day} data-night={room.night} style={{ background: night ? undefined : PAGE_BG }}>
      {night ? <NightScene tone={myRole && ['mafia', 'don', 'spy'].includes(myRole) ? 'mafia' : myRole === 'police' ? 'police' : 'calm'} /> : <DayScene />}
      <div className="relative flex items-center flex-shrink-0" style={{ gap: 5, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 10px 4px', zIndex: 2 }}>
        <DoorButton onClick={() => setExit(true)} label="" style={{ flexShrink: 0, height: 36, padding: '0 10px' }} />
        <span className="flex-1" />
        <IconBtn onClick={() => setSound(v => !v)} label={S.sound} testId="mfn-sound" active={!sound} style={iconStyle}>{sound ? '🔊' : '🔇'}</IconBtn>
        <IconBtn onClick={() => setSheet('people')} label={S.topPlayers} testId="mfn-people-btn" style={iconStyle}>☰</IconBtn>
        <IconBtn onClick={() => setSheet('log')} label={S.topLog} testId="mfn-log-btn" style={iconStyle}>📄</IconBtn>
        <IconBtn onClick={() => setSheet('roles')} label={S.topRoles} testId="mfn-roles-btn" style={iconStyle}>🎯</IconBtn>
        <IconBtn onClick={() => setSheet('help')} label={S.topHelp} testId="mfn-help-btn" style={iconStyle}>💼</IconBtn>
        <IconBtn onClick={() => setSheet('menu')} label={S.menu} testId="mfn-menu-btn" style={iconStyle}>⋯</IconBtn>
      </div>
      {!sound && <button onClick={() => setSound(true)} data-testid="mfn-sound-banner" className="relative font-display font-bold text-center" style={{ margin: '0 10px 6px', padding: '6px 10px', borderRadius: 12, fontSize: 12.5, color: '#fff', background: C.red, zIndex: 2 }}>{S.soundOff}</button>}
      <div className="relative flex items-center flex-shrink-0" style={{ gap: 10, padding: '2px 12px 6px', zIndex: 2 }}>
        <button onClick={() => setPanel(v => !v)} aria-expanded={panel} data-testid="mfn-phase-btn" className="flex-1 min-w-0 text-left" style={{ background: 'none' }}>
          <p className="font-display font-black truncate" style={{ fontSize: 19, margin: 0, color: C.ink, lineHeight: 1.2 }} data-testid="mfn-phase"><span className="inline-flex items-center" style={{ gap: 6, verticalAlign: 'middle' }}>{night ? <MoonIcon size={20} /> : <SunIcon size={20} />}</span> {phaseLabel(room)} <span style={{ fontSize: 13, color: C.mute }}>{panel ? '⌃' : '⌄'}</span></p>
          <p className="font-mono truncate" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>{[phaseSub(room), S.alive(aliveN, room.players.length)].filter(Boolean).join(' · ')}</p>
        </button>
        <Clock room={room} stateAt={stateAt} />
      </div>
      {panel && <div className="relative" style={{ zIndex: 2 }}><InfoPanel room={room} /></div>}
      <div className="relative" style={{ zIndex: 2 }}>{voiceBar}</div>
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: '#fff', margin: '0 12px 4px', padding: '4px 10px', borderRadius: 10, background: C.red, zIndex: 2 }} role="alert" onClick={clearError}>{error}</p>}
      <div className="relative flex-1 min-h-0 overflow-y-auto" style={{ zIndex: 1 }} data-testid="mfn-main">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 12px 96px', gap: 12 }}>
          {(amSpectator || ghost) && <p className="font-mono" data-testid="mfn-ghost-banner" style={{ fontSize: 11.5, margin: 0, padding: '8px 12px', borderRadius: 12, color: C.ink, background: 'rgba(255,255,255,.07)', border: `1px solid ${C.line2}` }}>{ghost ? `👻 ${S.ghost}` : `👁 ${S.ghostWatch}`}</p>}
          {room.me.silenced && room.phase !== 'night' && <p className="font-mono" style={{ fontSize: 11.5, margin: 0, padding: '6px 12px', borderRadius: 12, color: '#3b2a00', background: '#ffe9a8' }} data-testid="mfn-silenced-banner">🤐 {S.silencedBanner}</p>}
          {myRole && room.phase !== 'deal' && (
            <button onClick={() => { setCard(true); mfnAudio.flip(); }} data-testid="mfn-my-role" className="flex items-center text-left active:scale-[0.98] transition-transform" style={{ gap: 10, padding: '6px 12px', borderRadius: 16, background: 'rgba(12,14,34,.7)', border: `1.5px solid ${ROLE[myRole].color}88`, color: C.ink }}>
              <span style={{ background: '#e9d6a2', borderRadius: 10, padding: 2, display: 'flex' }}><RoleArt role={myRole} size={34} /></span>
              <span className="flex-1 min-w-0"><span className="font-mono block truncate" style={{ fontSize: 10.5, color: C.mute }}>{S.myRole}</span><span className="font-display font-black block" style={{ fontSize: 15, color: ROLE[myRole].color }}>{ROLE[myRole].name}{!room.me.alive ? ' 👻' : ''}</span></span>
              <Chip color={TEAM_COLOR[ROLE[myRole].team]}>{room.me.no ? `#${room.me.no}` : ''}</Chip>
            </button>
          )}
          <PhaseBody room={room} meId={meId} mic={mic} />
          {!night && room.phase !== 'vote' && room.phase !== 'split' && <Grid room={room} meId={meId} />}
        </div>
      </div>
      {card && canPlay && <RoleOverlay room={room} onClose={() => setCard(false)} />}
    </div>,
  );
}
