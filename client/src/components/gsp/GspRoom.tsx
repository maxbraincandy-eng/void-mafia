import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useGspStore, myId, isWatching } from '@/store/gspStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomJoin, useLivekitState } from '@/hooks/useLivekitVoice';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { VgSeatBar } from '@/components/voicegames/vgEntry';
import { toLobbyTable, loadTableChat } from '@/store/tableChat';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import type { GspState } from '@/types/gsp';
import { S, ROLE, type RoleKey } from './gspStrings';
import { C, ACCENT, PAGE_BG, NIGHT_BG, KEYFRAMES, fmtSecs, useLeft } from './gspUi';
import { Lobby } from './GspLobby';
import { VoiceStrip } from './GspVoice';
import { gspAudio } from './gspAudio';
import { useGspVoiceGate, voiceIsClosed } from './gspVoiceGate';
import { Deal, Night, Morning, Day, Vote, Reveal, Expel, StatusChips, NotesBody, RoleCard } from './GspPlay';
import { Results } from './GspResults';

const TONE = toneOf(ACCENT);
const sheetBox = { background: C.cream, color: C.ink, borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `3px solid ${ACCENT}` } as const;

function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center" style={{ marginBottom: 6 }}>
      <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: C.ink }}>{title}</p>
      <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: C.ink, width: 44, height: 44, margin: '-6px -6px -6px 0' }}>✕</button>
    </div>
  );
}

/** "როლები თამაშში": the two roles with how many of each (never who); a tap shows the description. */
function RolesSheet({ room, onClose }: { room: GspState; onClose: () => void }) {
  const [open, setOpen] = useState<RoleKey | null>(null);
  const mine = room.me.playing ? room.me.role : null;
  const rows: Array<{ k: RoleKey; n: number }> = [{ k: 'gossiper', n: room.roles.gossiper }, { k: 'villager', n: room.roles.villager }];
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(10,20,50,.6)' }} onClick={onClose} data-testid="gsp-roles-sheet">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '82%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.rolesInGame} onClose={onClose} />
        <p className="font-mono" style={{ fontSize: 12, margin: '0 0 10px', color: C.mute, lineHeight: 1.5 }}>{S.rolesHint}</p>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {rows.map(({ k, n }) => {
            const m = ROLE[k], on = open === k, me = mine === k;
            return (
              <button key={k} onClick={() => setOpen(on ? null : k)} data-testid={`gsp-role-${k}`} aria-expanded={on} className="text-left" style={{ minHeight: 56, padding: '9px 12px', borderRadius: 14, background: on ? `${m.color}18` : '#fffdf3', border: `2px solid ${on || me ? m.color : C.line}` }}>
                <span className="flex items-center" style={{ gap: 12 }}>
                  <span style={{ width: 28, display: 'flex', justifyContent: 'center', fontSize: 24 }}>{m.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-display font-bold block" style={{ fontSize: 14.5 }}>{m.name} <span className="font-mono" style={{ color: m.color, fontSize: 12.5 }}>{S.countOf(n)}</span>{me && <span className="font-mono" style={{ marginLeft: 6, fontSize: 12, color: '#fff', background: m.color, borderRadius: 8, padding: '1px 7px' }} data-testid="gsp-role-mine">{S.yourRole}</span>}</span>
                    <span className="font-mono block" style={{ fontSize: 12, color: C.mute, marginTop: 1 }}>{m.short}</span>
                  </span>
                  <span aria-hidden className="font-mono" style={{ color: C.mute, fontSize: 14 }}>{on ? '▴' : '▾'}</span>
                </span>
                {on && <span className="font-display block" style={{ fontSize: 13, lineHeight: 1.6, marginTop: 8 }}>{m.long}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Everybody at the table, as a list: a tap is the player menu (wake up, hand over, kick, report, profile). */
function PeopleSheet({ room, onPick, onClose }: { room: GspState; onPick: (p: GspState['players'][number]) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(10,20,50,.6)' }} onClick={onClose} data-testid="gsp-people">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '75%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.people} onClose={onClose} />
        <div className="flex flex-col" style={{ gap: 6 }}>
          {room.players.map(p => (
            <button key={p.userId} onClick={() => { onClose(); if (!p.bot) onPick(p); }} data-testid={`gsp-person-${p.nickname}`} className="flex items-center text-left" style={{ gap: 10, padding: '6px 10px', borderRadius: 14, background: '#fffdf3', opacity: p.connected && !p.left ? 1 : 0.5 }}>
              <span style={{ filter: p.alive ? undefined : 'grayscale(1)', display: 'flex' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
              <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14, color: p.alive ? C.ink : C.mute }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? S.you : ''}{p.alive ? (p.silenced ? ' 🤐' : '') : p.out?.gossiper ? ' 🗣' : ' 👻'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function NotesSheet({ room, onClose }: { room: GspState; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(10,20,50,.6)' }} onClick={onClose}>
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '80%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.notesTitle} onClose={onClose} />
        <NotesBody room={room} />
      </div>
    </div>
  );
}

const phaseLabel = (room: GspState): string => (
  room.phase === 'deal' ? S.phDeal : room.phase === 'night' ? S.nightN(room.n) : room.phase === 'morning' ? S.morningN(room.n) : room.phase === 'day' ? S.dayN(room.n)
    : room.phase === 'vote' ? (room.candidates.length ? S.phRunoff : S.phVote) : room.phase === 'reveal' ? S.phReveal : S.phExpel);
const phaseIcon = (p: string): ReactNode => (p === 'night' ? '🌙' : p === 'morning' ? '🔔' : p === 'day' ? '☀️' : p === 'vote' || p === 'reveal' ? '🗳' : p === 'expel' ? '🚪' : '🗣');

function GhostBanner({ ghost }: { ghost: boolean }) {
  return (
    <div className="flex items-start" style={{ gap: 8, padding: '8px 12px', borderRadius: 12, background: 'rgba(255,255,255,.88)', border: '2px solid #b9a6ff', color: C.ink }} data-testid="gsp-ghost-banner" data-ghost={ghost ? '1' : '0'}>
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1.3 }}>{ghost ? '👻' : '👁'}</span>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0 }}>{ghost ? S.ghostBannerGhost : S.ghostBannerWatch}</p>
    </div>
  );
}

/** A short banner (2 s) whenever the phase changes: the game never jumps to a new screen without saying so. */
function PhaseBanner({ room }: { room: GspState }) {
  const [msg, setMsg] = useState<string | null>(null);
  const prev = useRef('');
  const key = room.status === 'play' ? `${room.phase}:${room.candidates.length > 0 ? 'r' : ''}${room.reveal?.round ?? ''}` : '';
  useEffect(() => {
    if (key === prev.current) return;
    prev.current = key;
    const t = room.phase === 'night' ? S.nightStart : room.phase === 'morning' ? S.morningStart : room.phase === 'day' ? S.dayStart : room.phase === 'vote' ? (room.candidates.length ? S.runoffStart : S.voteStart(Math.round(room.left / 1000))) : room.phase === 'reveal' ? S.revealStart : room.phase === 'expel' ? S.expelStart : null;
    if (!t) return;
    setMsg(t);
    const id = window.setTimeout(() => setMsg(null), 2000);
    return () => window.clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg) return null;
  return (
    <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={room.phase === 'night' || room.phase === 'morning' ? { top: 112, zIndex: 50 } : { bottom: 68, zIndex: 50 }} role="status" data-testid="gsp-banner">
      <p className="font-display font-black" style={{ margin: 0, padding: '9px 18px', borderRadius: 18, fontSize: 17, color: '#3a2000', background: 'linear-gradient(180deg,#ffe066,#ffb703)', border: '3px solid #fff', boxShadow: '0 6px 0 rgba(0,0,0,.2)', animation: 'gspPop .45s both' }}>{msg}</p>
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useGspStore(s => s.room);
  const stateAt = useGspStore(s => s.stateAt);
  const nudgedBy = useGspStore(s => s.nudgedBy);
  const error = useGspStore(s => s.error);
  const { leaveRoom, start, again, clearError, nudge, kick, transferHost } = useGspStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  /** Expelled while the game goes on: a ghost listens and writes in the ghosts' chat only. */
  const ghost = !!room && room.status === 'play' && room.me.playing && !room.me.alive && !amSpectator;
  const silenced = !!room && room.status === 'play' && room.me.silenced && !amSpectator;
  const listenOnly = amSpectator || ghost || silenced;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [roles, setRoles] = useState(false);
  const [notes, setNotes] = useState(false);
  const [people, setPeople] = useState(false);
  const [card, setCard] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [sound, setSound] = useState(true);

  const { enabled: voiceOn } = useLiveKitGate();
  // The mic is switched off at once when somebody becomes a ghost / is silenced (and back on after); the room is also re-joined for a moment so
  // the server issues a new token with the new rights (listen-only), which no client can undo.
  const [rejoin, setRejoin] = useState(false);
  const wasListen = useRef(listenOnly);
  useEffect(() => {
    if (wasListen.current === listenOnly) return;
    wasListen.current = listenOnly;
    setRejoin(true);
    const t = window.setTimeout(() => setRejoin(false), 600);
    return () => window.clearTimeout(t);
  }, [listenOnly]);
  const lk = useLivekitState();
  const closed = voiceIsClosed(room);
  const gate = useGspVoiceGate(closed, silenced, lk);
  useLivekitRoomJoin({ roomId: room ? `gsp_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room && !rejoin && !gate.rejoin, listenOnly });
  const chatKey = `${ghost ? 'g' : 'l'}:${room?.status ?? ''}`;
  useEffect(() => { if (room?.id) void loadTableChat('gsp', room.id); }, [chatKey, room?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  useEffect(() => { gspAudio.setOn(sound); }, [sound]);

  // Short cues only (no ambient sound anywhere): the vote drum, the end. The morning, the night and the expulsion play their own inside their screens.
  const prev = useRef<string>('');
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; return; }
    const k = `${room.id}:${room.phase}:${room.n}:${room.candidates.length}`;
    if (k === prev.current) return;
    prev.current = k;
    if (room.phase === 'day') setCard(false);
    else if (room.phase === 'vote') gspAudio.drum();
  }, [room?.id, room?.phase, room?.n, room?.status, room?.candidates.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const leftMs = useLeft(room?.left ?? 0, stateAt);
  const fin = room?.final;
  useEffect(() => { if (fin && room?.me.playing) gspAudio.end(fin.winner); }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps
  const tapSound = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button') && !t.closest('[data-testid^="gsp-vote-"]')) gspAudio.tap();
  };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <VoiceStrip voice={lk} closed={closed ? (room.phase === 'deal' || room.phase === 'night' || room.phase === 'morning' ? S.voiceClosedNight : S.voiceClosed) : silenced ? S.voiceSilenced : null} /> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : room.phase === 'day' ? `${S.pillDay} ${fmtSecs(leftMs)}` : room.phase === 'vote' ? S.pillVote : S.pillNight);
    return (
      <RoomPill icon="🗣" status={text} tone={TONE} label={S.returnPill}
        mic={voiceOn && !listenOnly ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const playing = room.status === 'play';
  /** The living are silent in the deal and the night (the server refuses their lines too); ghosts and watchers write in their own channel. */
  const nightClosed = playing && (room.phase === 'deal' || room.phase === 'night') && !amSpectator && !ghost;
  const layer = (
    <>
      <style>{KEYFRAMES}</style>
      <RoomGuide game="gsp" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="gsp" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noChat={nightClosed} readOnly={silenced} noReact={silenced}
        chatHint={ghost || amSpectator ? (room.status === 'play' ? S.ghostChatHint : undefined) : undefined} />
      {silenced && room.phase !== 'deal' && room.phase !== 'night' && room.phase !== 'day' && <p className="fixed left-0 right-0 text-center font-mono pointer-events-none" data-testid="gsp-silenced-dock" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 58px)', zIndex: 744, margin: '0 auto', padding: '4px 12px', maxWidth: 300, fontSize: 12, color: '#3b2a00', background: '#ffe9a8', border: '2px solid #f0b53a', borderRadius: 14 }}>🤐 {S.silencedChat}</p>}
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {roles && <RolesSheet room={room} onClose={() => setRoles(false)} />}
      {notes && <NotesSheet room={room} onClose={() => setNotes(false)} />}
      {people && <PeopleSheet room={room} onPick={pickPlayer} onClose={() => setPeople(false)} />}
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <div data-gsp="1" className="h-full" style={{ background: PAGE_BG }} onPointerDownCapture={tapSound}>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title={S.room} sub={amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <VgSeatBar store={useGspStore} accent={ACCENT} room={room} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} start={() => { void start(); }} error={error} clearError={clearError} onPick={pickPlayer} onRoles={() => setRoles(true)} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title={S.result} sub={S.title} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 96px', gap: 12 }}>
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void again(); }} onLobby={() => { void toLobbyTable('gsp', room.id); }} onExit={() => setExit(true)} />
          </div>
        </div>
      </Shell>,
    );
  }

  const night = room.phase === 'night' || room.phase === 'deal';
  const aliveN = room.players.filter(p => p.alive).length;
  return withExit(
    <div className="relative flex flex-col h-full min-h-0" data-testid="gsp-play" data-phase={room.phase} data-n={room.n} style={{ background: night ? NIGHT_BG : PAGE_BG }}>
      <PhaseBanner room={room} />
      <div className="relative flex items-center flex-shrink-0 flex-wrap" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 2px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        <span className="flex-1" />
        <button onClick={() => setSound(v => !v)} data-testid="gsp-sound" aria-label={S.soundBtn} aria-pressed={sound} style={{ flexShrink: 0, fontSize: 17, width: 44, height: 44, borderRadius: 20, background: 'rgba(255,255,255,.7)' }}>{sound ? '🔊' : '🔇'}</button>
        <button onClick={() => setPeople(true)} data-testid="gsp-people-btn" aria-label={S.people} style={{ flexShrink: 0, fontSize: 16, width: 44, height: 44, borderRadius: 20, background: 'rgba(255,255,255,.7)' }}>👥</button>
        <button onClick={() => setRoles(true)} data-testid="gsp-roles-btn" className="font-display font-bold" style={{ flexShrink: 0, height: 44, padding: '0 12px', borderRadius: 20, fontSize: 12.5, color: C.ink, background: 'rgba(255,255,255,.8)', border: `1.5px solid ${C.line}`, whiteSpace: 'nowrap' }}>{S.rolesShort}</button>
        {eye}
      </div>
      <div className="relative text-center flex-shrink-0" style={{ padding: '2px 12px 6px' }}>
        <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.45)', lineHeight: 1.35 }} data-testid="gsp-phase">{phaseIcon(room.phase)} {phaseLabel(room)} <span className="font-mono" style={{ fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }}>· {fmtSecs(leftMs)} წმ · {S.alive(aliveN, room.players.length)}</span></p>
      </div>
      {canPlay && room.phase !== 'deal' && <div className="relative flex justify-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: '0 12px 6px' }}><StatusChips room={room} onClick={() => setCard(true)} /></div>}
      <div className="relative">{voiceBar}</div>
      <div className="relative"><VgSeatBar store={useGspStore} accent={ACCENT} room={room} /></div>
      {(amSpectator || ghost) && <div className="relative" style={{ padding: '0 12px 6px' }}><GhostBanner ghost={ghost} /></div>}
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: '#fff', margin: '0 12px 4px', padding: '4px 10px', borderRadius: 10, background: C.red }} role="alert" onClick={clearError}>{error}</p>}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {room.phase === 'deal' && <div className="overflow-y-auto"><Deal room={room} stateAt={stateAt} /></div>}
        {room.phase === 'night' && <Night room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'morning' && <Morning room={room} stateAt={stateAt} />}
        {room.phase === 'day' && <Day room={room} stateAt={stateAt} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'expel' && <Expel room={room} stateAt={stateAt} canPlay={canPlay} />}
        {card && canPlay && room.me.alive && room.phase !== 'deal' && (
          <div className="absolute inset-0 flex items-center justify-center overflow-y-auto" style={{ zIndex: 30, background: 'rgba(20,40,90,.8)' }} onClick={() => setCard(false)} data-testid="gsp-card-overlay"><RoleCard role={room.me.role} /></div>
        )}
      </div>
    </div>,
  );
}

