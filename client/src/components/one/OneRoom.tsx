import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useOneStore, myId, isWatching } from '@/store/oneStore';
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
import { narratePhase, stopNarration, armNarrationUnlock, setNarrationNotice } from '@/lib/oneNarrate';
import type { OneState, OneSettings } from '@/types/one';
import { S, ROLE, NARRATE, type RoleKey } from './oneStrings';
import { C, ACCENT, BONE, GLOW, PAGE_BG, DAY_BG, KEYFRAMES, Mist, Flame, RoleGlyph, fl, useLeft, fmtSecs } from './oneUi';
import { Lobby } from './OneLobby';
import { VoiceStrip } from './OneVoice';
import { oneAudio } from './oneAudio';
import { useOneVoiceGate, voiceIsClosed } from './oneVoiceGate';
import { Deal, Night, Day, Vote, Reveal, Expel, Morning, StatusChip, RoleChip, NotesBody, Descent } from './OnePlay';
import { Results } from './OneResults';

const TONE = toneOf(ACCENT);
const sheetBox = { background: 'rgba(14,6,9,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `1px solid ${ACCENT}66` } as const;

function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center" style={{ marginBottom: 6 }}>
      <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: BONE }}>{title}</p>
      <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', width: 44, height: 44, margin: '-6px -6px -6px 0' }}>✕</button>
    </div>
  );
}

/** "როლები თამაშში": which roles are in the game (never who has what), whether the exorcist is in it, and which one is MINE; a tap shows the description. */
function RolesSheet({ room, onClose }: { room: OneState; onClose: () => void }) {
  const [open, setOpen] = useState<RoleKey | null>(null);
  const mine = room.me.playing ? room.me.role : null;
  const rows: Array<{ k: RoleKey; label: string; badge: string }> = [
    { k: 'azazel', label: ROLE.azazel.name, badge: S.countOf(room.roles.azazel) },
    { k: 'exorcist', label: ROLE.exorcist.name, badge: room.roles.exorcist > 0 ? S.rolesBadgeIn : S.rolesBadgeOut },
    { k: 'citizen', label: ROLE.citizen.name, badge: S.countOf(room.roles.citizen) },
  ];
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(3,1,3,.75)' }} onClick={onClose} data-testid="one-roles-sheet">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '82%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.rolesInGame} onClose={onClose} />
        <p className="font-mono" style={{ fontSize: 12, margin: '0 0 10px', color: C.mute, lineHeight: 1.5 }}>{S.rolesHint}</p>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {rows.map(({ k, label, badge }) => {
            const m = ROLE[k], on = open === k, absent = k === 'exorcist' && room.roles.exorcist === 0, me = mine === k;
            return (
              <button key={k} onClick={() => setOpen(on ? null : k)} data-testid={`one-role-${k}`} data-absent={absent ? '1' : '0'} aria-expanded={on} className="text-left" style={{ minHeight: 56, padding: '9px 12px', borderRadius: 14, opacity: absent ? 0.65 : 1, background: on ? `${m.color}22` : 'rgba(234,223,206,.05)', border: `1px ${absent ? 'dashed' : 'solid'} ${on || me ? m.color : 'rgba(234,223,206,.14)'}` }}>
                <span className="flex items-center" style={{ gap: 12 }}>
                  <span style={{ width: 28, display: 'flex', justifyContent: 'center' }}><RoleGlyph emoji={m.emoji} size={24} /></span>
                  <span className="flex-1 min-w-0">
                    <span className="font-display font-bold block" style={{ fontSize: 14.5, color: '#fff' }}>{label} <span className="font-mono" style={{ color: absent ? C.mute : m.color, fontSize: 12.5 }}>{badge}</span>{me && <span className="font-mono" style={{ marginLeft: 6, fontSize: 12, color: '#241204', background: m.color, borderRadius: 8, padding: '1px 7px' }} data-testid="one-role-mine">{S.yourRole}</span>}</span>
                    <span className="font-mono block" style={{ fontSize: 12, color: C.mute, marginTop: 1 }}>{m.short}</span>
                  </span>
                  <span aria-hidden className="font-mono" style={{ color: C.mute, fontSize: 14 }}>{on ? '▴' : '▾'}</span>
                </span>
                {on && <span className="font-display block" style={{ fontSize: 13, lineHeight: 1.6, color: BONE, marginTop: 8 }}>{m.long}</span>}
                {on && k === 'exorcist' && absent && <span className="font-mono block" style={{ fontSize: 12, lineHeight: 1.5, color: absent ? C.red : m.color, marginTop: 6 }}>{S.exorcistOut}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Everybody at the table, as a list: a tap is the player menu (wake up, hand over, kick, report, profile). */
function PeopleSheet({ room, onPick, onClose }: { room: OneState; onPick: (p: OneState['players'][number]) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(3,1,3,.75)' }} onClick={onClose} data-testid="one-people">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '75%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.people} onClose={onClose} />
        <div className="flex flex-col" style={{ gap: 6 }}>
          {room.players.map(p => (
            <button key={p.userId} onClick={() => { onClose(); if (!p.bot) onPick(p); }} data-testid={`one-person-${p.nickname}`} className="flex items-center text-left" style={{ gap: 10, padding: '6px 10px', borderRadius: 14, background: 'rgba(234,223,206,.05)', opacity: p.connected && !p.left ? 1 : 0.5 }}>
              <span style={{ filter: p.alive ? undefined : 'grayscale(1)', display: 'flex' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
              <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14, color: p.alive ? '#fff' : C.mute }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? S.you : ''}{p.alive ? '' : p.out?.possessed ? ' 😈' : ' 👻'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function NotesSheet({ room, onClose }: { room: OneState; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(3,1,3,.75)' }} onClick={onClose}>
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '80%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.notesTitle} onClose={onClose} />
        <NotesBody room={room} />
      </div>
    </div>
  );
}

const phaseLabel = (room: OneState): string => (
  room.phase === 'deal' ? S.phDeal : room.phase === 'night' ? S.nightN(room.n) : room.phase === 'day' ? S.dayN(room.n)
    : room.phase === 'vote' ? (room.candidates.length ? S.phRunoff : S.phVote) : room.phase === 'reveal' ? S.phReveal : S.phExpel);
const phaseIcon = (p: string): ReactNode => (p === 'night' ? <Flame size={15} /> : p === 'day' ? '☀️' : p === 'vote' || p === 'reveal' ? '🗳' : p === 'expel' ? '⛧' : '😈');

/** What a watcher or an expelled player is told, once and short: where he writes and who hears him. */
function GhostBanner({ ghost }: { ghost: boolean }) {
  return (
    <div className="flex items-start" style={{ gap: 8, padding: '8px 12px', borderRadius: 12, background: 'rgba(167,139,250,.1)', border: '1px solid rgba(167,139,250,.35)' }} data-testid="one-ghost-banner" data-ghost={ghost ? '1' : '0'}>
      <span aria-hidden style={{ fontSize: 15, lineHeight: 1.3 }}>{ghost ? '👻' : '👁'}</span>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0, color: 'rgba(255,255,255,.78)' }}>{ghost ? S.ghostBannerGhost : S.ghostBannerWatch}</p>
    </div>
  );
}

/** A short banner (2 s) whenever the phase changes: the game never jumps to a new screen without saying so. */
function PhaseBanner({ room }: { room: OneState }) {
  const [msg, setMsg] = useState<string | null>(null);
  const prev = useRef('');
  const key = room.status === 'play' ? `${room.phase}:${room.candidates.length > 0 ? 'r' : ''}${room.reveal?.round ?? ''}` : '';
  useEffect(() => {
    if (key === prev.current) return;
    prev.current = key;
    const t = room.phase === 'night' ? S.nightStart : room.phase === 'day' ? S.dayStart : room.phase === 'vote' ? (room.candidates.length ? S.runoffStart : S.voteStart(Math.round(room.left / 1000))) : room.phase === 'reveal' ? S.revealStart : room.phase === 'expel' ? S.expelStart : null;
    if (!t) return;
    setMsg(t);
    const id = window.setTimeout(() => setMsg(null), 2000);
    return () => window.clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg) return null;
  return (
    <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={room.phase === 'night' ? { top: 112, zIndex: 50 } : { bottom: 68, zIndex: 50 }} role="status" data-testid="one-banner">
      <p className="font-display font-black" style={{ margin: 0, padding: '9px 18px', borderRadius: 18, fontSize: 17, color: '#fff3ea', background: 'linear-gradient(135deg,#a51b30,#4a0a14)', border: `1px solid ${GLOW}88`, boxShadow: '0 8px 24px rgba(0,0,0,.6), 0 0 22px rgba(255,42,61,.35)', animation: 'azPop .45s both' }}>{msg}</p>
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useOneStore(s => s.room);
  const stateAt = useOneStore(s => s.stateAt);
  const nudgedBy = useOneStore(s => s.nudgedBy);
  const error = useOneStore(s => s.error);
  const { leaveRoom, start, again, clearError, nudge, kick, transferHost } = useOneStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  /** Expelled while the game goes on: a ghost listens and writes in the ghosts' chat only. */
  const ghost = !!room && room.status === 'play' && room.me.playing && !room.me.alive && !amSpectator;
  const listenOnly = amSpectator || ghost;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [roles, setRoles] = useState(false);
  const [notes, setNotes] = useState(false);
  const [people, setPeople] = useState(false);
  const [card, setCard] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [voice, setVoice] = useState(true);
  const [music, setMusic] = useState(() => oneAudio.isMusic());
  const [notice, setNotice] = useState<string | null>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  // The mic is switched off at once when somebody becomes a ghost (and back on after the results); the room is also re-joined
  // for a moment so the server issues a new token with the new rights (listen-only), which no client can undo.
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
  // Nobody is heard outside the day (the server's rights say so too): mic force-muted, everything received muted, the line re-made when the day opens.
  const closed = voiceIsClosed(room);
  const gate = useOneVoiceGate(closed, lk);
  useLivekitRoomJoin({ roomId: room ? `one_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room && !rejoin && !gate.rejoin, listenOnly });
  // The ghosts' chat is a channel of its own: whoever becomes a ghost (or stops being one) is given the lines of his channel.
  const chatKey = `${ghost ? 'g' : 'l'}:${room?.status ?? ''}`;
  useEffect(() => { if (room?.id) void loadTableChat('one', room.id); }, [chatKey, room?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  useEffect(() => { oneAudio.setOn(voice); }, [voice]);

  // Sounds (ambient drone, heartbeat, tolls, stings), buzzes, and the spoken game (only if the host switched it on and this phone has an allowed voice).
  useEffect(() => { armNarrationUnlock(); setNarrationNotice(t => { setNotice(t); }); return () => setNarrationNotice(null); }, []);
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(null), 6000); return () => window.clearTimeout(t); }, [notice]);
  const prev = useRef<string>('');
  const narrateOn = !!room?.settings.narrate && voice;
  const spokenEnd = useRef(false);
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; oneAudio.ambient(null, room?.status === 'results' ? 2.5 : 1); if (room?.status !== 'results') stopNarration(); return; }
    const k = `${room.id}:${room.phase}:${room.n}:${room.candidates.length}`;
    if (k === prev.current) return;
    prev.current = k;
    const say = (...lines: string[]) => { if (narrateOn) narratePhase(lines); else stopNarration(); };
    if (room.phase === 'deal') { spokenEnd.current = false; oneAudio.ambient(null); say(NARRATE.deal); }
    else if (room.phase === 'night') { oneAudio.nightFall(); oneAudio.ambient('night'); say(NARRATE.night, ...(room.settings.exorcist ? [NARRATE.exorcist] : [])); }
    else if (room.phase === 'day') { setCard(true); oneAudio.ambient(null, 0.6); } // the day is for talking: no drone, no cues, no narration
    else if (room.phase === 'vote') { oneAudio.voteStart(); oneAudio.ambient(null, 0.6); say(NARRATE.vote); }
    else if (room.phase === 'reveal') { oneAudio.ambient(null, 0.6); stopNarration(); }
    else if (room.phase === 'expel') {
      oneAudio.ambient(null, 0.4);
      const e = room.expel;
      if (e?.over) spokenEnd.current = true;
      if (e) say(e.id ? (e.possessed ? NARRATE.expelPossessed : NARRATE.expelClean) : NARRATE.expelNone, ...(e.over ? [e.winner === 'citizens' ? NARRATE.citizens : NARRATE.azazel] : []));
    }
  }, [room?.id, room?.phase, room?.n, room?.status, room?.candidates.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { stopNarration(); oneAudio.ambient(null, 0.3); }, []);
  const leftMs = useLeft(room?.left ?? 0, stateAt);
  const secs = Math.ceil(leftMs / 1000);
  // the last ten seconds of the day and of the vote: a heart that speeds up (not while the "everybody is ready" notice is counting)
  useEffect(() => {
    if (!room || room.status !== 'play' || secs < 1 || secs > 10) return;
    // no heartbeat: only short cues in the vote
  }, [secs, room?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const fin = room?.final;
  useEffect(() => {
    if (!fin || !room?.me.playing) return;
    oneAudio.end(fin.winner);
    if (narrateOn && !spokenEnd.current) narratePhase([fin.winner === 'citizens' ? NARRATE.citizens : NARRATE.azazel]);
  }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps
  const tapSound = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button') && !t.closest('[data-testid^="one-vote-"]')) oneAudio.tap();
  };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <VoiceStrip voice={lk} closed={closed ? (room.phase === 'deal' || room.phase === 'night' ? S.voiceClosedNight : S.voiceClosed) : null} /> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : room.phase === 'day' ? `${S.pillDay} ${fmtSecs(leftMs)}` : room.phase === 'vote' ? S.pillVote : S.pillNight);
    return (
      <RoomPill icon="😈" status={text} tone={TONE} label={S.returnPill}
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
      <RoomGuide game="one" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="one" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noChat={nightClosed} chatHint={ghost || amSpectator ? (room.status === 'play' ? S.ghostChatHint : undefined) : undefined} />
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
    <div data-az="1" className="h-full" style={{ background: PAGE_BG }} onPointerDownCapture={tapSound}>
      {screen}
      {layer}
      {notice && <p className="fixed left-0 right-0 text-center font-mono pointer-events-none" role="status" data-testid="one-narrate-notice" style={{ bottom: 150, zIndex: 800, margin: '0 auto', padding: '8px 14px', maxWidth: 340, fontSize: 12.5, color: BONE, background: 'rgba(14,6,9,.95)', border: `1px solid ${C.line}`, borderRadius: 14 }}>{notice}</p>}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title={S.room} sub={amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <VgSeatBar store={useOneStore} accent={ACCENT} room={room} />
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
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void again(); }} onLobby={() => { void toLobbyTable('one', room.id); }} onExit={() => setExit(true)} />
          </div>
        </div>
      </Shell>,
    );
  }

  const night = room.phase === 'night' || room.phase === 'deal';
  const aliveN = room.players.filter(p => p.alive).length;
  return withExit(
    <div className="relative flex flex-col h-full min-h-0" data-testid="one-play" data-phase={room.phase} data-n={room.n} style={{ background: night ? PAGE_BG : DAY_BG }}>
      <Mist strong={night} />
      <PhaseBanner room={room} />
      <Descent room={room} stateAt={stateAt} />
      <div className="relative flex items-center flex-shrink-0 flex-wrap" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 2px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        <span className="flex-1" />
        <button onClick={() => { const v = !music; setMusic(v); oneAudio.setMusic(v); }} data-testid="one-music" aria-label={S.musicBtn} aria-pressed={music} style={{ flexShrink: 0, fontSize: 17, width: 44, height: 44, borderRadius: 20, background: 'rgba(234,223,206,.1)', opacity: music && voice ? 1 : 0.4 }}>🎼</button>
        <button onClick={() => { setVoice(v => !v); stopNarration(); }} data-testid="one-sound" aria-label={S.soundBtn} aria-pressed={voice} style={{ flexShrink: 0, fontSize: 17, width: 44, height: 44, borderRadius: 20, background: 'rgba(234,223,206,.1)' }}>{voice ? '🔊' : '🔇'}</button>
        <button onClick={() => setPeople(true)} data-testid="one-people-btn" aria-label={S.people} style={{ flexShrink: 0, fontSize: 16, width: 44, height: 44, borderRadius: 20, background: 'rgba(234,223,206,.12)' }}>👥</button>
        <button onClick={() => setRoles(true)} data-testid="one-roles-btn" className="font-display font-bold" style={{ flexShrink: 0, height: 44, padding: '0 12px', borderRadius: 20, fontSize: 12.5, color: BONE, background: 'rgba(234,223,206,.12)', border: `1px solid ${C.line}`, whiteSpace: 'nowrap' }}>{S.rolesShort}</button>
        {eye}
      </div>
      <div className="relative text-center flex-shrink-0" style={{ padding: '2px 12px 6px' }}>
        <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: BONE, lineHeight: 1.35 }} data-testid="one-phase">{phaseIcon(room.phase)} {phaseLabel(room)} <span className="font-mono" style={{ fontSize: 12, color: C.mute, fontWeight: 500, whiteSpace: 'nowrap' }}>· {fmtSecs(leftMs)} წმ · {S.alive(aliveN, room.players.length)}</span></p>
      </div>
      {canPlay && room.phase !== 'deal' && <div className="relative flex justify-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: '0 12px 6px' }}><RoleChip room={room} /><StatusChip room={room} onClick={() => setCard(true)} /></div>}
      <div className="relative">{voiceBar}</div>
      <div className="relative"><VgSeatBar store={useOneStore} accent={ACCENT} room={room} /></div>
      {(amSpectator || ghost) && <div className="relative" style={{ padding: '0 12px 6px' }}><GhostBanner ghost={ghost} /></div>}
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {room.phase === 'deal' && <div className="overflow-y-auto"><Deal room={room} stateAt={stateAt} /></div>}
        {room.phase === 'night' && <Night room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'day' && <Day room={room} stateAt={stateAt} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'expel' && <Expel room={room} stateAt={stateAt} canPlay={canPlay} />}
        {card && canPlay && room.me.alive && room.phase === 'day' && <Morning room={room} onClose={() => setCard(false)} />}
      </div>
    </div>,
  );
}
