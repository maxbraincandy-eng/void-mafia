import { useEffect, useRef, useState } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useCourtStore, myId, isWatching } from '@/store/courtStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomJoin, useLivekitState } from '@/hooks/useLivekitVoice';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, useTableToasts, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { Toast } from '@/components/ui/kit';
import { GameResults } from '@/components/ui/GameResults';
import { VgSeatBar, VgWaiting } from '@/components/voicegames/vgEntry';
import { toLobbyTable, loadTableChat } from '@/store/tableChat';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import type { CourtState } from '@/types/court';
import { S, PHASE } from './courtStrings';
import { C, ACCENT, PAGE_BG, KEYFRAMES, Panel, Label, TimeBar, fmtSecs, useLeft } from './courtUi';
import { CourtPlay } from './CourtPlay';
import { useCourtVoiceGate, VoiceStrip } from './courtVoice';
import { courtAudio } from './courtAudio';

const TONE = toneOf(ACCENT);
const ROUNDS = [2, 3, 4, 5, 6];

function Lobby({ room, isHost, amSpectator, onPick }: { room: CourtState; isHost: boolean; amSpectator: boolean; onPick: (p: CourtState['players'][number]) => void }) {
  const error = useCourtStore(s => s.error);
  const { start, clearError, setRounds } = useCourtStore.getState();
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 16px 96px', gap: 12 }}>
      <VgWaiting prefix="court" accent={ACCENT} accent2="#8a5a1f" room={room} players={room.players} minPlayers={4} onPick={p => { if (!p.bot) onPick(p); }} onStart={() => { void start(); }} error={error} clearError={clearError}
        startLabel={S.startBtn} bots={{ add: () => useCourtStore.getState().addBot(), remove: id => useCourtStore.getState().removeBot(id) }}
        chips={[{ icon: 'clock', label: `${S.rounds}: ${room.settings.rounds}` }]}
        settings={
          <Panel testId="court-settings">
            <Label>{S.rounds}</Label>
            <div className="flex flex-wrap" style={{ gap: 6 }}>
              {ROUNDS.map(n => (
                <button key={n} disabled={!isHost || amSpectator} aria-pressed={room.settings.rounds === n} data-testid={`court-rounds-${n}`} onClick={() => { void setRounds(n); }} className="font-display font-black"
                  style={{ width: 46, minHeight: 44, borderRadius: 12, fontSize: 15, color: room.settings.rounds === n ? '#3b2104' : C.ink, background: room.settings.rounds === n ? 'linear-gradient(180deg,#f7dc95,#d9a441)' : 'rgba(255,255,255,.07)', border: `1.5px solid ${C.line}` }}>{n}</button>
              ))}
            </div>
            <p style={{ fontSize: 12, color: C.mute, margin: '8px 0 0', lineHeight: 1.5 }}>{S.roundsNote} {S.judgeNote}</p>
          </Panel>
        } />
    </div>
  );
}

function Results({ room, meId, isHost, spectator, onExit }: { room: CourtState; meId: string; isHost: boolean; spectator: boolean; onExit: () => void }) {
  const fin = room.final;
  const rows = (fin?.standings ?? []).map(s => {
    const p = room.players.find(x => x.userId === s.id);
    return { userId: s.id, name: p?.nickname ?? s.name, avatar: p?.avatar ?? '', avatarUrl: p?.avatarUrl ?? null, frame: p?.frame ?? null, place: s.place, score: s.score };
  });
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 96px', gap: 12 }}>
      <GameResults title={S.title} accent={ACCENT} rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={() => { void useCourtStore.getState().again(); }} onLobby={() => { void toLobbyTable('court', room.id); }} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle} returnSecs={180} more={null}>
        <Panel testId="court-history">
          <Label>{S.history}</Label>
          {fin?.history.map(h => <p key={h.n} style={{ fontSize: 12.5, lineHeight: 1.55, margin: '0 0 8px' }}><b style={{ color: h.guilty ? '#f08a83' : '#8fd6a6' }}>{h.guilty ? S.guilty : S.innocent}</b> — {h.defendant} {h.case}</p>)}
        </Panel>
        <p style={{ fontSize: 12, margin: 0, color: C.mute, textAlign: 'center' }}>{S.resultsFoot}</p>
      </GameResults>
    </div>
  );
}

/** The phase, the round and the clock, in the header between the menu and the eye. */
function Clock({ room }: { room: CourtState }) {
  const stateAt = useCourtStore(s => s.stateAt);
  const left = useLeft(room.left, stateAt);
  return (
    <div className="flex-1 text-center" style={{ minWidth: 0 }}>
      <p className="font-display font-black truncate" data-testid="court-phase" style={{ fontSize: 13.5, margin: 0, color: C.goldHi, lineHeight: 1.25 }}>{PHASE[room.phase]}</p>
      <p className="font-mono truncate" style={{ fontSize: 12, margin: '0 0 3px', color: C.mute }}>{S.round(room.round, room.rounds)} · {fmtSecs(left)} წმ</p>
      <TimeBar left={left} total={room.total} />
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useCourtStore(s => s.room);
  const nudgedBy = useCourtStore(s => s.nudgedBy);
  const error = useCourtStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useCourtStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [sound, setSound] = useState(true);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitState();
  const gate = useCourtVoiceGate(room, meId, lk, amSpectator);
  useLivekitRoomJoin({ roomId: room ? `court_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  useEffect(() => { if (room?.id) void loadTableChat('court', room.id); }, [room?.id]);
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  useEffect(() => { courtAudio.setOn(sound); }, [sound]);
  // One knock as a phase of weight begins; the protest has its own two notes.
  const prev = useRef('');
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; return; }
    const k = `${room.id}:${room.step}:${room.objection?.by ?? ''}`;
    if (k === prev.current) return;
    prev.current = k;
    if (room.objection) courtAudio.objection();
    else if (room.phase === 'case' || room.phase === 'vote') courtAudio.knock();
    else if (room.phase === 'verdict') courtAudio.knock(3);
  }, [room?.id, room?.step, room?.objection?.by, room?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!room) return null;
  const isHost = room.hostId === meId;
  const leave = async () => { await leaveRoom(); onLeft(); };
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <VoiceStrip voice={lk} closed={!gate.mayTalk} turn={room.speakers.includes(meId)} sound={sound} onSound={() => setSound(v => !v)} /> : null;
  // In the flow, under the voice line: a toast never covers a control.
  const toasts = wakeToast || watchToast ? (
    <div className="flex justify-center flex-shrink-0" style={{ padding: '0 12px 6px' }} role="status">
      <Toast inline icon={wakeToast ? 'bell' : 'users'} accent={ACCENT}>{wakeToast ?? watchToast}</Toast>
    </div>
  ) : null;
  const pickPlayer = (p: CourtState['players'][number]) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : PHASE[room.phase]);
    return <RoomPill icon="⚖️" status={text} tone={TONE} label={S.returnPill}
      mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
      onReturn={() => useGameDock.getState().setMinimized(false)} />;
  }

  const playing = room.status === 'play';
  const withExit = (screen: JSX.Element) => (
    <div data-court="1" className="h-full" style={{ background: PAGE_BG }}>
      {screen}
      <style>{KEYFRAMES}</style>
      <RoomGuide game="court" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="court" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noFeed={playing} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  if (room.status !== 'play') {
    const results = room.status === 'results';
    return withExit(
      <Shell title={results ? PHASE.results : S.room} sub={results ? S.title : amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        {toasts}
        <VgSeatBar store={useCourtStore} accent={ACCENT} room={room} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {results ? <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onExit={() => setExit(true)} />
            : <Lobby room={room} isHost={isHost} amSpectator={amSpectator} onPick={pickPlayer} />}
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="court-play" data-phase={room.phase} data-round={room.round}>
      <div className="flex items-center flex-shrink-0" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 6px) 12px 6px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        <Clock room={room} />
        <div className="flex items-center flex-shrink-0" style={{ gap: 4 }}>{eye}</div>
      </div>
      {voiceBar}
      {toasts}
      <VgSeatBar store={useCourtStore} accent={ACCENT} room={room} />
      {error && <p role="alert" onClick={clearError} className="text-center" style={{ fontSize: 12, color: '#fff', margin: '0 12px 4px', padding: '4px 10px', borderRadius: 10, background: C.red }}>{error}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="court-scroll">
        <CourtPlay key={room.round} room={room} spectator={amSpectator} />
      </div>
    </div>,
  );
}
