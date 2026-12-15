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
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { sfx } from '@/components/auction/aucSound';
import { narrate, stopNarration } from '@/lib/oneNarrate';
import type { OneState, OneRole, OneSettings } from '@/types/one';
import { S, ROLE, ROLE_ORDER, MAX_COPIES, NARRATE, NARRATE_NIGHT, NARRATE_DAY, NARRATE_VOTE } from './oneStrings';
import { C, ACCENT, MOON, PAGE_BG, DAY_BG, KEYFRAMES, Stars, useLeft, fmtSecs } from './oneUi';
import { Deal, Night, Day, Vote, Reveal, Death, NotesList } from './OnePlay';
import { Results } from './OneResults';

const TONE = toneOf(ACCENT);
const optBtn = (on: boolean, disabled: boolean) => ({ padding: '6px 12px', borderRadius: 12, fontSize: 12.5, color: on ? '#1b1545' : C.ink, background: on ? `linear-gradient(135deg,${MOON},#f5b942)` : 'rgba(255,255,255,0.08)', border: `1px solid ${on ? MOON : C.line}`, opacity: disabled && !on ? 0.55 : 1 });

/** "როლები თამაშში": which roles are in the game (never who has what); a tap shows the role's description. */
function RolesSheet({ room, onClose }: { room: OneState; onClose: () => void }) {
  const [open, setOpen] = useState<OneRole | null>(null);
  const roles = ROLE_ORDER.filter(r => (room.roles[r] ?? 0) > 0);
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(5,4,16,.7)' }} onClick={onClose} data-testid="one-roles-sheet">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '82%', background: 'rgba(16,13,40,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `1px solid ${ACCENT}66` }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center" style={{ marginBottom: 4 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: MOON }}>{S.rolesInGame}</p>
          <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', padding: 6 }}>✕</button>
        </div>
        <p className="font-mono" style={{ fontSize: 11, margin: '0 0 10px', color: C.mute }}>{S.rolesHint} {S.inMiddle}.</p>
        <div className="flex flex-col" style={{ gap: 6 }}>
          {roles.map(r => {
            const m = ROLE[r], on = open === r;
            return (
              <button key={r} onClick={() => setOpen(on ? null : r)} data-testid={`one-role-${r}`} className="text-left" style={{ padding: '8px 10px', borderRadius: 14, background: on ? `${m.color}22` : 'rgba(255,255,255,.06)', border: `1px solid ${on ? m.color : 'rgba(255,255,255,.1)'}` }}>
                <span className="flex items-center" style={{ gap: 10 }}>
                  <span style={{ fontSize: 24 }}>{m.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-display font-bold block" style={{ fontSize: 14, color: '#fff' }}>{m.name} <span className="font-mono" style={{ color: m.color, fontSize: 12 }}>{S.countOf(room.roles[r] ?? 0)}</span></span>
                    <span className="font-mono block" style={{ fontSize: 11, color: C.mute }}>{m.short}</span>
                  </span>
                  <span className="font-mono" style={{ fontSize: 10.5, color: m.color }}>{({ town: 'ქალაქი', mafia: 'მაფია', jester: 'ჯამბაზი' } as const)[m.team]}</span>
                </span>
                {on && <span className="font-display block" style={{ fontSize: 12.5, lineHeight: 1.55, color: '#fff', marginTop: 8 }}>{m.long}</span>}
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
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(5,4,16,.7)' }} onClick={onClose} data-testid="one-people">
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '75%', background: 'rgba(16,13,40,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `1px solid ${ACCENT}66` }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center" style={{ marginBottom: 8 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: MOON }}>{S.people}</p>
          <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', padding: 6 }}>✕</button>
        </div>
        <div className="flex flex-col" style={{ gap: 6 }}>
          {room.players.map(p => (
            <button key={p.userId} onClick={() => { onClose(); if (!p.bot) onPick(p); }} data-testid={`one-person-${p.nickname}`} className="flex items-center text-left" style={{ gap: 10, padding: '6px 10px', borderRadius: 14, background: 'rgba(255,255,255,.06)', opacity: p.connected && !p.left ? 1 : 0.5 }}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? S.you : ''}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function NotesSheet({ room, onClose }: { room: OneState; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(5,4,16,.7)' }} onClick={onClose}>
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '75%', background: 'rgba(16,13,40,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 22px', border: `1px solid ${ACCENT}66` }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center" style={{ marginBottom: 8 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: MOON }}>{S.notesTitle}</p>
          <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', padding: 6 }}>✕</button>
        </div>
        <NotesList room={room} />
      </div>
    </div>
  );
}

function Settings({ room, isHost }: { room: OneState; isHost: boolean }) {
  const { setSettings } = useOneStore.getState();
  const s = room.settings;
  const set = (patch: Partial<OneSettings>) => { void setSettings(patch); };
  const roles = s.rolesMode === 'auto' ? room.preset : s.roles;
  const total = ROLE_ORDER.reduce((n, r) => n + (roles[r] ?? 0), 0);
  const need = room.players.length + 3;
  const row = (title: string, opts: Array<{ v: unknown; label: string }>, key: 'day' | 'step', test: string) => (
    <div>
      <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(o => <button key={String(o.v)} disabled={!isHost} aria-pressed={s[key] === o.v} data-testid={`one-set-${test}-${o.v}`} onClick={() => set({ [key]: o.v } as Partial<OneSettings>)} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(s[key] === o.v, !isHost)}>{o.label}</button>)}
      </div>
    </div>
  );
  const toggle = (title: string, key: 'ai' | 'narrate', disabled?: string) => (
    <div>
      <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {[true, false].map(v => <button key={String(v)} disabled={!isHost || !!disabled} aria-pressed={s[key] === v} data-testid={`one-set-${key}-${v}`} onClick={() => set({ [key]: v } as Partial<OneSettings>)} className="font-display font-bold" style={optBtn(s[key] === v, !isHost || !!disabled)}>{key === 'ai' ? (v ? S.setAiOn : S.setAiOff) : (v ? S.setNarrateOn : S.setNarrateOff)}</button>)}
      </div>
      {disabled && <p className="font-mono" style={{ fontSize: 10.5, color: C.mute, margin: '4px 0 0' }}>{disabled}</p>}
    </div>
  );
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="one-settings" className="flex flex-col" style={{ gap: 10 }}>
        <Label>{isHost ? S.settingsHost : S.settingsGuest}</Label>
        <div>
          <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{S.setRoles}</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>
            {(['auto', 'manual'] as const).map(m => <button key={m} disabled={!isHost} aria-pressed={s.rolesMode === m} data-testid={`one-set-mode-${m}`} onClick={() => set({ rolesMode: m })} className="font-display font-bold" style={optBtn(s.rolesMode === m, !isHost)}>{m === 'auto' ? S.setAuto : S.setManual}</button>)}
            <span className="font-mono self-center" style={{ fontSize: 12, color: total === need ? '#5eead4' : '#fb7185' }} data-testid="one-cards-count">{S.cards(total, need)}</span>
          </div>
          {s.rolesMode === 'auto' && <p className="font-mono" style={{ fontSize: 10.5, color: C.mute, margin: '4px 0 0' }}>{S.autoNote}</p>}
          <div className="flex flex-col" style={{ gap: 4, marginTop: 8 }}>
            {ROLE_ORDER.map(r => {
              const n = roles[r] ?? 0;
              if (s.rolesMode === 'auto' && n === 0) return null;
              return (
                <div key={r} className="flex items-center" style={{ gap: 8, opacity: n === 0 ? 0.55 : 1 }}>
                  <span style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{ROLE[r].emoji}</span>
                  <span className="font-display font-bold flex-1" style={{ fontSize: 13, color: '#fff' }}>{ROLE[r].name}</span>
                  {s.rolesMode === 'manual' && isHost ? (
                    <span className="flex items-center" style={{ gap: 6 }}>
                      <button onClick={() => set({ roles: { ...s.roles, [r]: Math.max(0, n - 1) } })} disabled={n <= 0} data-testid={`one-role-minus-${r}`} aria-label="−" style={{ width: 30, height: 30, borderRadius: 10, background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 900 }}>−</button>
                      <span className="font-display font-black" style={{ width: 20, textAlign: 'center', color: MOON }}>{n}</span>
                      <button onClick={() => set({ roles: { ...s.roles, [r]: Math.min(MAX_COPIES[r], n + 1) } })} disabled={n >= MAX_COPIES[r]} data-testid={`one-role-plus-${r}`} aria-label="+" style={{ width: 30, height: 30, borderRadius: 10, background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 900 }}>+</button>
                    </span>
                  ) : <span className="font-display font-black" style={{ color: MOON }}>{S.countOf(n)}</span>}
                </div>
              );
            })}
          </div>
        </div>
        {row(S.setDay, [120, 180, 300, 480].map(v => ({ v, label: S.min(v / 60) })), 'day', 'day')}
        {row(S.setStep, [4, 6, 8, 10].map(v => ({ v, label: S.sec(v) })), 'step', 'step')}
        {toggle(S.setAi, 'ai', room.aiAvailable ? undefined : S.aiMissing)}
        {toggle(S.setNarrate, 'narrate')}
      </div>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick }: { room: OneState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (p: OneState['players'][number]) => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="one-room-code" style={{ fontSize: 34, letterSpacing: 10, color: MOON }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? S.copied : S.tapCopy}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="one" code={room.code} /></div>}
      <p className="font-display text-center" style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: '#fff' }}>{S.tagline}</p>
      <Settings room={room} isHost={isHost && !amSpectator} />
      <div className="flex flex-col" style={{ gap: 6 }}>
        {isHost && !amSpectator && free > 0 && <div className="flex justify-center"><AddBotButton onAdd={() => useOneStore.getState().addBot()} accent={ACCENT} testId="one-add-bot" /></div>}
        {room.players.map(p => (
          <Card key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 8 }}>
            <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`one-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, cursor: p.bot ? 'default' : 'pointer' }}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{S.you}</span> : null}</p>
            </div>
            {isHost && !amSpectator && p.bot && <BotRemove onRemove={() => useOneStore.getState().removeBot(p.userId)} testId="one-remove-bot" />}
            </div>
          </Card>
        ))}
        <BotLine players={room.players} />
        <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{S.playersCount(room.players.length, room.maxPlayers)}</p>
      </div>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.hostWaits}</p>
        : isHost ? <BigButton tone="aqua" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>{S.startBtn}</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.waitHost}</p>}
    </div>
  );
}

const PHASE_LABEL: Record<string, string> = { deal: S.phDeal, night: S.phNight, day: S.phDay, vote: S.phVote, reveal: S.phReveal, death: S.deathTitle };

/** A short banner (2 s) whenever the phase changes: the game never jumps to a new screen without saying so. */
function PhaseBanner({ room }: { room: OneState }) {
  const [msg, setMsg] = useState<string | null>(null);
  const prev = useRef('');
  const phase = room.status === 'play' ? room.phase : '';
  useEffect(() => {
    if (phase === prev.current) return;
    prev.current = phase;
    const t = phase === 'night' ? S.nightStart : phase === 'day' ? S.dayStart : phase === 'vote' ? S.voteStart(Math.round(room.left / 1000)) : phase === 'reveal' ? S.revealStart : phase === 'death' ? S.deathStart : null;
    if (!t) return;
    setMsg(t);
    const id = window.setTimeout(() => setMsg(null), 2000);
    return () => window.clearTimeout(id);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg) return null;
  return (
    <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ bottom: 120, zIndex: 40 }} role="status" data-testid="one-banner">
      <p className="font-display font-black" style={{ margin: 0, padding: '9px 18px', borderRadius: 18, fontSize: 17, color: '#1b1545', background: `linear-gradient(135deg,${MOON},#f5b942)`, boxShadow: '0 8px 24px rgba(0,0,0,.45)', animation: 'onePop .45s both' }}>{msg}</p>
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

  // Sounds, a buzz, and the spoken night (only if the host switched it on and this phone has a Georgian voice).
  const prev = useRef<string>('');
  const narrateOn = !!room?.settings.narrate && voice;
  useEffect(() => {
    if (!room || room.status !== 'play') { prev.current = ''; return; }
    const k = `${room.id}:${room.phase}:${room.step}`;
    if (k === prev.current) return;
    const first = prev.current === '';
    prev.current = k;
    if (room.phase === 'night' && room.stepRole) {
      if (room.step === 0) sfx.gavel();
      if (room.me.act) { try { navigator.vibrate?.([60, 40, 60]); } catch { /* ignore */ } }
      if (narrateOn) narrate(NARRATE[room.stepRole]);
    } else if (room.phase === 'deal') { if (narrateOn && first) narrate(NARRATE_NIGHT); }
    else if (room.phase === 'day') { sfx.bid(); if (narrateOn) narrate(NARRATE_DAY); }
    else if (room.phase === 'vote') { sfx.envelope(); if (narrateOn) narrate(NARRATE_VOTE); }
    else if (room.phase === 'reveal') { sfx.envelope(); }
    else if (room.phase === 'death') { sfx.gavel(); try { navigator.vibrate?.(120); } catch { /* ignore */ } }
  }, [room?.id, room?.phase, room?.step, room?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopNarration(), []);
  const leftMs = useLeft(room?.left ?? 0, stateAt);
  const secs = Math.ceil(leftMs / 1000);
  useEffect(() => { if (room?.phase === 'vote' && secs > 0 && secs <= 5) sfx.tick(); }, [secs, room?.phase]);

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
      <RoomPill icon="🌙" status={text} tone={TONE} label={S.returnPill}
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
    <>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title={S.room} sub={amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} start={() => { void start(); }} error={error} clearError={clearError} onPick={pickPlayer} />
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
  return withExit(
    <div className="relative flex flex-col h-full min-h-0" data-testid="one-play" data-phase={room.phase} style={{ background: night ? PAGE_BG : DAY_BG }}>
      {night && <Stars n={32} />}
      <PhaseBanner room={room} />
      <div className="relative flex items-center flex-shrink-0" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 2px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <span className="flex-1" />
        {room.settings.narrate && <button onClick={() => { setVoice(v => !v); stopNarration(); }} aria-label="თხრობა" style={{ fontSize: 16, width: 32, height: 32, borderRadius: 16, background: 'rgba(255,255,255,.1)' }}>{voice ? '🔊' : '🔇'}</button>}
        <button onClick={() => setPeople(true)} data-testid="one-people-btn" aria-label={S.people} style={{ fontSize: 15, width: 32, height: 32, borderRadius: 16, background: 'rgba(255,255,255,.12)' }}>👥</button>
        <button onClick={() => setRoles(true)} data-testid="one-roles-btn" className="font-display font-bold" style={{ height: 32, padding: '0 10px', borderRadius: 16, fontSize: 12, color: '#fff', background: 'rgba(255,255,255,.12)', border: `1px solid ${C.line}` }}>{S.rolesShort}</button>
        {eye}
      </div>
      <div className="relative text-center flex-shrink-0" style={{ padding: '2px 12px 6px' }}>
        <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: '#fff' }} data-testid="one-phase">{room.phase === 'night' ? '🌙' : room.phase === 'day' ? '☀️' : room.phase === 'vote' || room.phase === 'reveal' ? '🗳' : room.phase === 'death' ? '💀' : '🎴'} {PHASE_LABEL[room.phase]} <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>· {fmtSecs(leftMs)} წმ</span></p>
      </div>
      <div className="relative">{voiceBar}</div>
      {amSpectator && <div className="relative" style={{ padding: '0 12px 6px' }}><SpectatorBanner accent={ACCENT} /></div>}
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {room.phase === 'deal' && <div className="overflow-y-auto"><Deal room={room} stateAt={stateAt} /></div>}
        {room.phase === 'night' && room.stepRole && <Night room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} />}
        {room.phase === 'day' && <Day room={room} stateAt={stateAt} canPlay={canPlay} onNotes={() => setNotes(true)} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'death' && <Death room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'vote' && canPlay && <button onClick={() => setNotes(true)} className="absolute font-display font-bold" style={{ left: 12, bottom: 60, fontSize: 12, padding: '6px 10px', borderRadius: 14, background: 'rgba(255,255,255,.12)', color: '#fff', zIndex: 5 }}>{S.notesBtn}</button>}
      </div>
    </div>,
  );
}
