import { useEffect, useRef, useState } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useOneStore, myId, isWatching } from '@/store/oneStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { toLobbyTable } from '@/store/tableChat';
import { Shell } from '@/components/toko/derbyUi';
import { narrate, stopNarration } from '@/lib/oneNarrate';
import type { OneState, OneSettings } from '@/types/one';
import { S, ROLE, NARRATE, type RoleKey } from './oneStrings';
import { C, ACCENT, BONE, EMBER, GLOW, PAGE_BG, DAY_BG, KEYFRAMES, Mist, Candle, RiteButton, Panel, SmallLabel, useLeft, fmtSecs } from './oneUi';
import { oneAudio } from './oneAudio';
import { Deal, Night, Day, Vote, Reveal, Expel, Morning, StatusChip, NotesBody } from './OnePlay';
import { Results } from './OneResults';

const TONE = toneOf(ACCENT);
const optBtn = (on: boolean, disabled: boolean) => ({ padding: '6px 12px', borderRadius: 12, fontSize: 12.5, color: on ? '#fff3ea' : C.ink, background: on ? 'linear-gradient(135deg,#c1243a,#6e0f1d)' : 'rgba(234,223,206,0.07)', border: `1px solid ${on ? GLOW : C.line}`, opacity: disabled && !on ? 0.55 : 1 });
const sheetBox = { background: 'rgba(14,6,9,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `1px solid ${ACCENT}66` } as const;

function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center" style={{ marginBottom: 6 }}>
      <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: BONE }}>{title}</p>
      <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', padding: 6 }}>✕</button>
    </div>
  );
}

/** "როლები თამაშში": which roles are in the game (never who has what); a tap shows the role's description. */
function RolesSheet({ room, onClose }: { room: OneState; onClose: () => void }) {
  const [open, setOpen] = useState<RoleKey | null>(null);
  const rows: Array<{ k: RoleKey; label: string; badge: string }> = [
    { k: 'azazel', label: ROLE.azazel.name, badge: S.countOf(room.roles.azazel) },
    { k: 'exorcist', label: ROLE.exorcist.name, badge: room.roles.exorcist > 0 ? S.setExorcistOn : S.setExorcistOff },
    { k: 'citizen', label: ROLE.citizen.name, badge: S.countOf(room.roles.citizen) },
  ];
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(3,1,3,.75)' }} onClick={onClose} data-testid="one-roles-sheet">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '82%', ...sheetBox }} onClick={e => e.stopPropagation()}>
        <SheetHead title={S.rolesInGame} onClose={onClose} />
        <p className="font-mono" style={{ fontSize: 11, margin: '0 0 10px', color: C.mute }}>{S.rolesHint}</p>
        <div className="flex flex-col" style={{ gap: 6 }}>
          {rows.map(({ k, label, badge }) => {
            const m = ROLE[k], on = open === k, absent = k === 'exorcist' && room.roles.exorcist === 0;
            return (
              <button key={k} onClick={() => setOpen(on ? null : k)} data-testid={`one-role-${k}`} className="text-left" style={{ padding: '8px 10px', borderRadius: 14, opacity: absent ? 0.6 : 1, background: on ? `${m.color}22` : 'rgba(234,223,206,.05)', border: `1px solid ${on ? m.color : 'rgba(234,223,206,.1)'}` }}>
                <span className="flex items-center" style={{ gap: 10 }}>
                  <span style={{ fontSize: 24 }}>{m.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-display font-bold block" style={{ fontSize: 14, color: '#fff' }}>{label} <span className="font-mono" style={{ color: m.color, fontSize: 12 }}>{badge}</span></span>
                    <span className="font-mono block" style={{ fontSize: 11, color: C.mute }}>{m.short}</span>
                  </span>
                </span>
                {on && <span className="font-display block" style={{ fontSize: 12.5, lineHeight: 1.55, color: BONE, marginTop: 8 }}>{m.long}</span>}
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
              <span style={{ filter: p.alive ? undefined : 'grayscale(1)', display: 'flex' }}><PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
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

function Settings({ room, isHost }: { room: OneState; isHost: boolean }) {
  const { setSettings } = useOneStore.getState();
  const s = room.settings;
  const set = (patch: Partial<OneSettings>) => { void setSettings(patch); };
  const pick = (title: string, test: string, opts: Array<{ v: string | number | boolean; label: string; off?: boolean }>, cur: unknown, onPick: (v: any) => void, note?: string) => (
    <div>
      <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(o => <button key={String(o.v)} disabled={!isHost || !!o.off} aria-pressed={cur === o.v} data-testid={`one-set-${test}-${o.v}`} onClick={() => onPick(o.v)} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(cur === o.v, !isHost || !!o.off)}>{o.label}</button>)}
      </div>
      {note && <p className="font-mono" style={{ fontSize: 10.5, color: C.mute, margin: '4px 0 0' }}>{note}</p>}
    </div>
  );
  const twoOk = room.players.length >= 7;
  return (
    <Panel style={{ padding: '10px 12px' }}>
      <div data-testid="one-settings" className="flex flex-col" style={{ gap: 10 }}>
        <SmallLabel>{isHost ? S.settingsHost : S.settingsGuest}</SmallLabel>
        {pick(S.setAzazels, 'azazels', [{ v: 1, label: '1' }, { v: 2, label: '2', off: !twoOk }], s.azazels, v => set({ azazels: v }), !twoOk || s.azazels === 2 ? S.setTwoNote : undefined)}
        {room.settingsIssue && <p className="font-mono" style={{ fontSize: 11.5, color: C.red, margin: 0 }} data-testid="one-settings-issue">{room.settingsIssue}</p>}
        {pick(S.setExorcist, 'exorcist', [{ v: true, label: S.setExorcistOn }, { v: false, label: S.setExorcistOff }], s.exorcist, v => set({ exorcist: v }))}
        {pick(S.setDay, 'day', [120, 180, 300, 480].map(v => ({ v, label: S.min(v / 60) })), s.day, v => set({ day: v }))}
        {pick(S.setNight, 'night', [6, 8, 10].map(v => ({ v, label: S.sec(v) })), s.night, v => set({ night: v }))}
        {pick(S.setAi, 'ai', [{ v: true, label: S.setAiOn }, { v: false, label: S.setAiOff }], s.ai, v => set({ ai: v }), room.aiAvailable ? undefined : S.aiMissing)}
        {pick(S.setNarrate, 'narrate', [{ v: true, label: S.setNarrateOn }, { v: false, label: S.setNarrateOff }], s.narrate, v => set({ narrate: v }))}
      </div>
    </Panel>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick, onRoles }: { room: OneState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (p: OneState['players'][number]) => void; onRoles: () => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="one-room-code" style={{ fontSize: 34, letterSpacing: 10, color: BONE, textShadow: `0 0 18px ${GLOW}66` }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? S.copied : S.tapCopy}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="one" code={room.code} /></div>}
      <p className="font-display text-center" style={{ fontSize: 13, lineHeight: 1.55, margin: 0, color: BONE }}>{S.tagline}</p>
      <button onClick={onRoles} data-testid="one-lobby-roles" className="font-mono text-center" style={{ fontSize: 12, color: EMBER, padding: '8px 10px', borderRadius: 14, border: `1px solid ${EMBER}55`, background: 'rgba(245,199,107,.07)' }}>
        😈 {ROLE.azazel.name} {S.countOf(room.roles.azazel)} · 🕯 {room.roles.exorcist > 0 ? S.exorcistIn : S.exorcistOut} · 🏠 {ROLE.citizen.name} {S.countOf(room.roles.citizen)}
      </button>
      <Settings room={room} isHost={isHost && !amSpectator} />
      <div className="flex flex-col" style={{ gap: 6 }}>
        {isHost && !amSpectator && free > 0 && <div className="flex justify-center"><AddBotButton onAdd={() => useOneStore.getState().addBot()} accent={ACCENT} testId="one-add-bot" /></div>}
        {room.players.map(p => (
          <Panel key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`one-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, cursor: p.bot ? 'default' : 'pointer' }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{S.you}</span> : null}</p>
              </div>
              {isHost && !amSpectator && p.bot && <BotRemove onRemove={() => useOneStore.getState().removeBot(p.userId)} testId="one-remove-bot" />}
            </div>
          </Panel>
        ))}
        <BotLine players={room.players} />
        <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{S.playersCount(room.players.length, room.maxPlayers)}</p>
      </div>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.hostWaits}</p>
        : isHost ? <RiteButton onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined} testId="one-start" style={{ minHeight: 54, fontSize: 17 }}>{S.startBtn}</RiteButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.waitHost}</p>}
    </div>
  );
}

const phaseLabel = (room: OneState): string => (
  room.phase === 'deal' ? S.phDeal : room.phase === 'night' ? S.nightN(room.n) : room.phase === 'day' ? S.dayN(room.n)
    : room.phase === 'vote' ? (room.candidates.length ? S.phRunoff : S.phVote) : room.phase === 'reveal' ? S.phReveal : S.phExpel);
const phaseIcon = (p: string): string => (p === 'night' ? '🕯' : p === 'day' ? '☀️' : p === 'vote' || p === 'reveal' ? '🗳' : p === 'expel' ? '⛧' : '😈');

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
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [roles, setRoles] = useState(false);
  const [notes, setNotes] = useState(false);
  const [people, setPeople] = useState(false);
  const [card, setCard] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [voice, setVoice] = useState(true);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `one_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  useEffect(() => { oneAudio.setOn(voice); }, [voice]);

  // Sounds (a drone and a heartbeat under the night), buzzes, and the spoken night (only if the host switched it on and this phone has a Georgian voice).
  const prev = useRef<string>('');
  const narrateOn = !!room?.settings.narrate && voice;
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; oneAudio.droneStop(1); return; }
    const k = `${room.id}:${room.phase}:${room.n}:${room.candidates.length}`;
    if (k === prev.current) return;
    prev.current = k;
    if (room.phase === 'night') { oneAudio.droneStart(); if (narrateOn) narrate(NARRATE.night); } else oneAudio.droneStop(room.phase === 'expel' ? 0.4 : 1.6);
    if (room.phase === 'deal') { if (narrateOn) narrate(NARRATE.deal); }
    else if (room.phase === 'day') { setCard(true); if (narrateOn) narrate(NARRATE.day); }
    else if (room.phase === 'vote') { if (narrateOn) narrate(NARRATE.vote); }
    else if (room.phase === 'expel' && room.expel && narrateOn) narrate(room.expel.over ? (room.expel.winner === 'citizens' ? NARRATE.citizens : NARRATE.azazel) : room.expel.id ? (room.expel.possessed ? NARRATE.expelPossessed : NARRATE.expelClean) : NARRATE.expelNone);
  }, [room?.id, room?.phase, room?.n, room?.status, room?.candidates.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { stopNarration(); oneAudio.droneStop(0.3); }, []);
  const leftMs = useLeft(room?.left ?? 0, stateAt);
  const secs = Math.ceil(leftMs / 1000);
  useEffect(() => { if (room?.phase === 'vote' && secs > 0 && secs <= 5) oneAudio.tick(); }, [secs, room?.phase]);
  const fin = room?.final;
  const iWon = !!fin && fin.winners.includes(meId);
  useEffect(() => { if (fin && room?.me.playing) { if (iWon) oneAudio.win(); else oneAudio.lose(); } }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel={S.voiceListen} /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : room.phase === 'day' ? `${S.pillDay} ${fmtSecs(leftMs)}` : room.phase === 'vote' ? S.pillVote : S.pillNight);
    return (
      <RoomPill icon="😈" status={text} tone={TONE} label={S.returnPill}
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const playing = room.status === 'play';
  const layer = (
    <>
      <style>{KEYFRAMES}</style>
      <RoomGuide game="one" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="one" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noChat={room.phase === 'deal' || room.phase === 'night'} />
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
    <div data-az="1" className="h-full" style={{ background: PAGE_BG }}>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title={S.room} sub={amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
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
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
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
      <div className="relative flex items-center flex-shrink-0" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 2px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <span className="flex-1" />
        <button onClick={() => { setVoice(v => !v); stopNarration(); }} data-testid="one-sound" aria-label="ხმა" style={{ fontSize: 16, width: 32, height: 32, borderRadius: 16, background: 'rgba(234,223,206,.1)' }}>{voice ? '🔊' : '🔇'}</button>
        <button onClick={() => setPeople(true)} data-testid="one-people-btn" aria-label={S.people} style={{ fontSize: 15, width: 32, height: 32, borderRadius: 16, background: 'rgba(234,223,206,.12)' }}>👥</button>
        <button onClick={() => setRoles(true)} data-testid="one-roles-btn" className="font-display font-bold" style={{ height: 32, padding: '0 10px', borderRadius: 16, fontSize: 12, color: BONE, background: 'rgba(234,223,206,.12)', border: `1px solid ${C.line}` }}>{S.rolesShort}</button>
        {eye}
      </div>
      <div className="relative text-center flex-shrink-0" style={{ padding: '2px 12px 4px' }}>
        <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: BONE }} data-testid="one-phase">{phaseIcon(room.phase)} {phaseLabel(room)} <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>· {fmtSecs(leftMs)} წმ · {S.alive(aliveN, room.players.length)}</span></p>
      </div>
      {canPlay && room.phase !== 'deal' && <div className="relative flex justify-center flex-shrink-0" style={{ paddingBottom: 6 }}><StatusChip room={room} onClick={() => setCard(true)} /></div>}
      <div className="relative">{voiceBar}</div>
      {amSpectator && <div className="relative" style={{ padding: '0 12px 6px' }}><SpectatorBanner accent={ACCENT} /></div>}
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {room.phase === 'deal' && <div className="overflow-y-auto"><Deal room={room} stateAt={stateAt} /></div>}
        {room.phase === 'night' && <Night room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'day' && <Day room={room} stateAt={stateAt} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'expel' && <Expel room={room} stateAt={stateAt} canPlay={canPlay} />}
        {card && canPlay && room.me.alive && room.phase !== 'deal' && room.phase !== 'night' && <Morning room={room} onClose={() => setCard(false)} />}
      </div>
    </div>,
  );
}
