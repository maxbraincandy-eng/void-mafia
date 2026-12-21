import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/kit';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useBnkStore, myId, isWatching } from '@/store/bnkStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { useBnkVoiceGate } from './bnkVoiceGate';
import { useBnkTurnVoice } from './bnkTurnVoice';
import { prepareToSpeak } from '@/services/livekitVoice';
import { voiceMode } from './bnkVoiceMode';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { toLobbyTable } from '@/store/tableChat';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { sfx } from '@/components/auction/aucSound';
import { narrate, stopNarration } from '@/lib/oneNarrate';
import type { BnkState, BnkPlayer, BnkSettings } from '@/types/bnk';
import { S, PHASE_LABEL, PHASE_EMOJI, NARRATE, SPECIAL } from './bnkStrings';
import { C, ACCENT, GREEN, RED, PAGE_BG, DARK_BG, KEYFRAMES, Dust, HazardBar, useLeft, fmtSecs } from './bnkUi';
import { Setup, Intro, RevealPanel, TurnPanel, DiscussionPanel, VotePanel, OutcomePanel, Ending, PlayersGrid, MyCards, InfoSheet, LogSheet, PlayerSheet, SpecialSheet, Btn } from './BnkPlay';
import { Results } from './BnkResults';

const TONE = toneOf(ACCENT);
const optBtn = (on: boolean, disabled: boolean) => ({ minHeight: 44, padding: '6px 14px', borderRadius: 12, fontSize: 12.5, color: on ? '#1a1400' : C.ink, background: on ? `linear-gradient(135deg,#ffd24a,${ACCENT})` : 'rgba(255,255,255,0.08)', border: `1px solid ${on ? ACCENT : C.line}`, opacity: disabled && !on ? 0.55 : 1 });

function Settings({ room, isHost }: { room: BnkState; isHost: boolean }) {
  const { setSettings } = useBnkStore.getState();
  const [open, setOpen] = useState(false);
  const s = room.settings, r = room.resolved;
  const set = (patch: Partial<BnkSettings>) => { void setSettings(patch); };
  const row = (title: string, opts: Array<{ v: number | null; label: string }>, key: 'rounds' | 'speech' | 'discussion', hint?: string) => (
    <div>
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(o => <button key={String(o.v)} disabled={!isHost} aria-pressed={s[key] === o.v} data-testid={`bnk-set-${key}-${o.v ?? 'auto'}`} onClick={() => set({ [key]: o.v } as Partial<BnkSettings>)} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(s[key] === o.v, !isHost)}>{o.label}</button>)}
      </div>
      {hint && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{hint}</p>}
    </div>
  );
  const rounds = Array.from({ length: r.roundsMax - r.roundsMin + 1 }, (_, i) => r.roundsMin + i);
  const toggle = (title: string, key: 'special' | 'narrate' | 'hideOwn', note?: string) => (
    <div>
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {[true, false].map(v => <button key={String(v)} disabled={!isHost} aria-pressed={s[key] === v} data-testid={`bnk-set-${key}-${v}`} onClick={() => set({ [key]: v } as Partial<BnkSettings>)} className="font-display font-bold" style={optBtn(s[key] === v, !isHost)}>{v ? S.setOn : S.setOff}</button>)}
      </div>
      {note && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{note}</p>}
    </div>
  );
  return (
    <Card style={{ padding: '10px 12px' }}>
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="bnk-settings-toggle" className="flex items-center w-full text-left" style={{ gap: 10, minHeight: 44 }}>
        <div className="flex-1 min-w-0">
          <Label>{isHost ? S.settingsHost : S.settingsGuest}</Label>
          <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 0', color: C.mute, lineHeight: 1.4 }} data-testid="bnk-settings-summary">{S.setSummary(r.rounds, r.speech1, r.speech, r.discussion, s.special, s.hideOwn)}</p>
        </div>
        <span className="font-display font-bold" style={{ fontSize: 12.5, color: ACCENT, flexShrink: 0 }}>{open ? S.setClose : S.setChange} {open ? '▴' : '▾'}</span>
      </button>
      {open && <div data-testid="bnk-settings" className="flex flex-col" style={{ gap: 10, marginTop: 10 }}>
        {row(S.setRounds, [{ v: null, label: S.setAuto }, ...rounds.map(n => ({ v: n, label: String(n) }))], 'rounds', S.roundsNow(r.rounds, r.schedule))}
        {row(S.setSpeech, [{ v: null, label: S.setAuto }, ...[20, 30, 45, 60, 90].map(v => ({ v, label: S.sec(v) }))], 'speech', S.speechNow(r.speech1, r.speech))}
        {row(S.setDisc, [{ v: null, label: S.setAuto }, ...[60, 90, 120, 180, 300].map(v => ({ v, label: S.sec(v) }))], 'discussion')}
        {toggle(S.setHide, 'hideOwn', S.setHideNote)}
        {toggle(S.setSpecial, 'special')}
        {toggle(S.setNarrate, 'narrate', S.setNarrateNote)}
      </div>}
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick }: { room: BnkState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (p: BnkPlayer) => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="bnk-room-code" style={{ fontSize: 34, letterSpacing: 10, color: ACCENT }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '-6px 0 0' }}>{copied ? S.copied : S.tapCopy}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="bnk" code={room.code} /></div>}
      <p className="font-display text-center" style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: '#fff' }}>{S.tagline}</p>
      <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: GREEN }} data-testid="bnk-cap-line">{S.capLine(Math.max(4, room.players.length), room.resolved.cap)}</p>
      <div className="flex flex-col" style={{ gap: 6 }}>
        {isHost && !amSpectator && free > 0 && <div className="flex justify-center"><AddBotButton onAdd={() => useBnkStore.getState().addBot()} accent={ACCENT} testId="bnk-add-bot" /></div>}
        {room.players.map(p => (
          <Card key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`bnk-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, minHeight: 44, cursor: p.bot ? 'default' : 'pointer' }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{S.you}</span> : null}</p>
              </div>
              {isHost && !amSpectator && p.bot && <BotRemove onRemove={() => useBnkStore.getState().removeBot(p.userId)} testId="bnk-remove-bot" />}
            </div>
          </Card>
        ))}
        <BotLine players={room.players} />
        <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{S.playersCount(room.players.length, room.maxPlayers)}</p>
      </div>
      <Settings room={room} isHost={isHost && !amSpectator} />
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: RED, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.hostWaits}</p>
        : isHost ? <BigButton tone="sun" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>{S.startBtn}</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.waitHost}</p>}
    </div>
  );
}

/** A short banner at every change of phase, so nothing jumps: it fades by itself and never takes a tap. */
function PhaseBanner({ room }: { room: BnkState }) {
  const key = room.status === 'play' ? `${room.phase}:${room.round}:${room.tie?.tied.length ?? 0}` : '';
  const seen = useRef<string>('');
  const [shown, setShown] = useState<{ k: string; emoji: string; title: string; sub: string } | null>(null);
  useEffect(() => {
    const first = seen.current === '';
    const prevPhase = seen.current.split(':')[0];
    seen.current = key;
    if (first || !key) return;
    const p = room.phase;
    if (p === prevPhase && p !== 'reveal') return;
    const map: Partial<Record<BnkState['phase'], { title: string; sub: string }>> = {
      reveal: { title: S.bnRound(room.round, room.rounds, room.extra), sub: S.bnReveal },
      speech: { title: S.phSpeech, sub: S.bnSpeech }, discussion: { title: S.phDiscussion, sub: S.bnDisc },
      vote: { title: S.phVote, sub: S.bnVote }, revote: { title: S.phRevote, sub: S.bnRevote }, defense: { title: S.phDefense, sub: S.bnDefense },
      outcome: { title: S.phOutcome, sub: S.bnOutcome }, last: { title: S.phLast, sub: S.bnLast }, ending: { title: S.phEnding, sub: S.bunkerFull },
    };
    const m = map[p];
    if (!m) return;
    setShown({ k: key, emoji: PHASE_EMOJI[p], ...m });
    const t = setTimeout(() => setShown(cur => (cur?.k === key ? null : cur)), 2000);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;
  return (
    <div key={shown.k} className="fixed left-0 right-0 flex justify-center pointer-events-none" style={{ top: '30%', zIndex: 780 }} data-testid="bnk-banner" aria-live="polite">
      <div className="text-center" style={{ padding: '12px 22px', borderRadius: 20, background: 'rgba(12,15,11,.92)', border: `1.5px solid ${ACCENT}`, boxShadow: `0 0 30px ${ACCENT}55`, animation: 'bnkBanner 2s both', maxWidth: '86%' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, color: ACCENT }}>{shown.emoji} {shown.title}</p>
        <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 0', color: '#fff' }}>{shown.sub}</p>
      </div>
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useBnkStore(s => s.room);
  const stateAt = useBnkStore(s => s.stateAt);
  const nudgedBy = useBnkStore(s => s.nudgedBy);
  const error = useBnkStore(s => s.error);
  const { leaveRoom, start, again, clearError, nudge, kick, transferHost } = useBnkStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [info, setInfo] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [special, setSpecial] = useState(false);
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [voice, setVoice] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `bnk_${room.id}` : null, identity: profile?.id ?? (meId || null), active: voiceOn && !!room, listenOnly: amSpectator });
  const gate = useBnkVoiceGate(room, meId, lk, amSpectator);
  const { warmTap } = useBnkTurnVoice(room, meId, lk, amSpectator);
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  // Sounds, a buzz, and the spoken catastrophe and epilogue (only if the host switched it on and this phone has a Georgian voice).
  const prev = useRef<string>('');
  const narrateOn = !!room?.settings.narrate && voice;
  useEffect(() => {
    if (!room || (room.status !== 'play' && room.status !== 'results')) { prev.current = ''; return; }
    const k = `${room.id}:${room.status}:${room.phase}:${room.round}`;
    if (k === prev.current) return;
    prev.current = k;
    if (room.status === 'results') { if (narrateOn && room.final) narrate(NARRATE.epilogue(room.final.epilogue.verdictWord, room.final.epilogue.text)); return; }
    if (room.phase === 'intro') { sfx.gavel(); if (narrateOn && room.scenario) narrate(NARRATE.intro(room.scenario.title, room.scenario.description, room.scenario.outside, room.scenario.years)); }
    else if (room.phase === 'reveal') { sfx.bid(); if (room.me.mustPick) { try { navigator.vibrate?.([60, 40, 60]); } catch { /* ignore */ } } }
    else if (room.phase === 'vote' || room.phase === 'revote') sfx.envelope();
    else if (room.phase === 'outcome') { sfx.gavel(); try { navigator.vibrate?.(120); } catch { /* ignore */ } }
    else if (room.phase === 'defense') sfx.bid();
  }, [room?.id, room?.phase, room?.round, room?.status, !!room?.final]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopNarration(), []);
  // A new phase starts at the top, and nothing from the last one stays open over it.
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); setSheetFor(null); }, [room?.phase, room?.round, room?.status]);
  const speaker = room?.speaker?.id;
  useEffect(() => { if (speaker === meId && room?.phase !== 'discussion') { try { navigator.vibrate?.([80, 50, 80]); } catch { /* ignore */ } sfx.bid(); } }, [speaker]); // eslint-disable-line react-hooks/exhaustive-deps
  const leftMs = useLeft(room?.left ?? 0, stateAt);
  const secs = Math.ceil(leftMs / 1000);
  useEffect(() => { if ((room?.phase === 'vote' || room?.phase === 'revote') && secs > 0 && secs <= 5) sfx.tick(); }, [secs, room?.phase]);
  // Out of the game: the microphone is closed by the voice gate (useBnkVoiceGate) — except for the last word.
  const iAmOut = !!room && room.status === 'play' && room.me.playing && !room.me.alive;

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const vMode = voiceMode(room);
  const spName = vMode.kind === 'one' ? room.players.find(p => p.userId === vMode.id)?.nickname ?? '' : '';
  const turnNote = room.status !== 'play' || amSpectator || !room.me.playing ? null
    : vMode.kind === 'one' ? (gate.mayTalk ? S.voiceMeTurn : S.voiceOther(spName))
    : vMode.kind === 'none' ? S.voiceClosed : null;
  const voiceBar = voiceOn ? (
    <div style={{ padding: '0 12px 8px' }}>
      <LiveKitVoiceBarView voice={lk} listenOnlyLabel={S.voiceListen} />
      {turnNote && <p className="font-display font-bold text-center" data-testid="bnk-voice-note" style={{ fontSize: 12, lineHeight: 1.35, margin: '5px 0 0', padding: '4px 10px', borderRadius: 12, color: gate.mayTalk ? '#0e2a12' : '#ffd9a0', background: gate.mayTalk ? 'rgba(126,224,129,.9)' : 'rgba(255,255,255,.08)', border: `1px solid ${gate.mayTalk ? 'rgba(126,224,129,.9)' : 'rgba(255,255,255,.18)'}` }}>{turnNote}</p>}
      {room.status === 'play' && room.voiceTrouble && <p className="font-display font-bold text-center" data-testid="bnk-voice-trouble" role="status" style={{ fontSize: 12, margin: '4px 0 0', padding: '4px 10px', borderRadius: 12, color: '#ffe9b0', background: 'rgba(245,179,1,.18)', border: '1px solid rgba(245,179,1,.5)' }}>{S.voiceFixing(room.players.find(p => p.userId === room.voiceTrouble)?.nickname ?? '')}</p>}
      {warmTap && !amSpectator && room.status === 'play' && <button type="button" data-testid="bnk-warm-tap" onClick={() => { void prepareToSpeak({ force: false }); }} className="font-display font-black w-full" style={{ fontSize: 13.5, margin: '6px 0 0', padding: '12px 14px', minHeight: 48, borderRadius: 14, color: '#fff', background: 'rgba(255,200,0,.22)', border: '2px solid #ffc800', animation: 'bnkGlow 1.6s infinite' }}>{S.voiceWarmTap}</button>}
      {vMode.kind === 'one' && !gate.mayTalk && room.status === 'play' && <p className="font-mono text-center" style={{ fontSize: 12, margin: '3px 0 0', color: 'rgba(255,255,255,.6)' }}>{S.voiceNowSpeaking(spName)}</p>}
    </div>
  ) : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : S.pillRound(room.round, `${PHASE_EMOJI[room.phase]} ${fmtSecs(leftMs)}`));
    return (
      <RoomPill icon="☢️" status={text} tone={TONE} label={S.returnPill}
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const playing = room.status === 'play';
  const sheetP = sheetFor ? room.players.find(p => p.userId === sheetFor) : null;
  const layer = (
    <>
      <style>{KEYFRAMES}</style>
      <RoomGuide game="bnk" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="bnk" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noChat={room.phase === 'setup' && playing} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {info && room.scenario && <InfoSheet room={room} onClose={() => setInfo(false)} />}
      {logOpen && <LogSheet room={room} onClose={() => setLogOpen(false)} />}
      {special && <SpecialSheet room={room} meId={meId} onClose={() => setSpecial(false)} />}
      {sheetP && <PlayerSheet room={room} p={sheetP} onMenu={() => { setSheetFor(null); pickPlayer(sheetP); }} onClose={() => setSheetFor(null)} />}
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
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} waiting={!!room?.amWaiting} /></div>}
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
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void again(); }} onLobby={() => { void toLobbyTable('bnk', room.id); }} onExit={() => setExit(true)} />
          </div>
        </div>
      </Shell>,
    );
  }

  const phase = room.phase;
  const voting = phase === 'vote' || phase === 'revote';
  const allowed = voting ? (phase === 'revote' ? (room.tie?.tied ?? []) : room.players.filter(p => p.alive).map(p => p.userId)).filter(id => id !== meId) : undefined;
  const canVote = voting && canPlay && room.me.alive;
  const dark = phase === 'outcome' || phase === 'last' || phase === 'ending' || phase === 'defense';
  const sp = room.me.special;
  const spMeta = sp ? SPECIAL[sp.kind] : null;
  const canUseSp = !!sp && !sp.used && room.settings.special && canPlay && room.me.alive;
  const showMine = canPlay && phase !== 'setup' && phase !== 'intro' && phase !== 'ending';
  const counts = phase === 'outcome' || phase === 'last' ? (room.tally?.second?.counts ?? room.tally?.first?.counts) : undefined;
  return withExit(
    <div className="relative flex flex-col h-full min-h-0" data-testid="bnk-play" data-phase={phase} style={{ background: dark ? DARK_BG : PAGE_BG }}>
      <Dust n={14} />
      <PhaseBanner room={room} />
      <div className="relative flex items-center flex-shrink-0" style={{ gap: 6, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 2px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        <span className="flex-1" />
        {room.settings.narrate && <button onClick={() => { setVoice(v => !v); stopNarration(); }} aria-label="ნარაცია" style={{ fontSize: 16, width: 44, height: 44, borderRadius: 20, background: 'rgba(255,255,255,.1)' }}>{voice ? S.narrateOn : S.narrateOff}</button>}
        {room.scenario && <button onClick={() => setInfo(true)} data-testid="bnk-info-btn" aria-label={S.infoBtn} style={{ fontSize: 15, width: 44, height: 44, borderRadius: 20, background: 'rgba(255,255,255,.12)' }}><Icon name="info" size={20} /></button>}
        <button onClick={() => setLogOpen(true)} data-testid="bnk-log-btn" aria-label={S.logBtn} style={{ fontSize: 14, width: 44, height: 44, borderRadius: 20, background: 'rgba(255,255,255,.12)' }}><Icon name="clock" size={20} /></button>
        {eye}
      </div>
      <div className="relative text-center flex-shrink-0" style={{ padding: '2px 12px 2px' }}>
        <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff' }} data-testid="bnk-phase">{PHASE_EMOJI[phase]} {PHASE_LABEL[phase]}{phase === 'setup' || phase === 'ending' ? '' : <span className="font-mono" style={{ fontSize: 13, color: leftMs < 6000 ? RED : C.mute, fontWeight: leftMs < 6000 ? 800 : 400 }}> · {fmtSecs(leftMs)} წმ</span>}</p>
      </div>
      {room.round > 0 && phase !== 'ending' && (
        <div className="relative flex items-center justify-center flex-shrink-0 flex-wrap" style={{ gap: 6, padding: '2px 12px 6px' }}>
          <span className="font-display font-black" style={{ fontSize: 12, padding: '3px 9px', borderRadius: 12, background: 'rgba(255,255,255,.1)', border: `1px solid ${C.line}`, color: '#fff' }} data-testid="bnk-round">{S.round(room.round, room.rounds, room.extra)}</span>
          <span className="font-display font-black" style={{ fontSize: 12, padding: '3px 9px', borderRadius: 12, background: 'rgba(126,224,129,.16)', border: `1px solid ${GREEN}77`, color: GREEN }} data-testid="bnk-seats">{S.seats(room.cap, room.aliveCount)}</span>
          <span className="font-display font-bold" style={{ fontSize: 12, padding: '3px 9px', borderRadius: 12, background: 'rgba(245,179,1,.14)', border: `1px solid ${ACCENT}66`, color: ACCENT }} data-testid="bnk-leaving">{S.leaving(room.quota)}</span>
        </div>
      )}
      <div className="relative">{voiceBar}</div>
      {amSpectator && <div className="relative" style={{ padding: '0 12px 6px' }}><SpectatorBanner accent={ACCENT} waiting={!!room?.amWaiting} /></div>}
      {iAmOut && <div className="relative" style={{ padding: '0 12px 6px' }}><div className="text-center" style={{ padding: '7px 10px', borderRadius: 14, background: 'rgba(193,139,255,.14)', border: '1px solid rgba(193,139,255,.5)' }} data-testid="bnk-ghost"><p className="font-display font-black" style={{ fontSize: 13, margin: 0, color: '#d9b8ff' }}>{S.ghostTitle}</p><p className="font-mono" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute }}>{S.ghostSub}</p></div></div>}
      {error && <p className="relative font-mono text-center" style={{ fontSize: 12, color: RED, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div ref={scrollRef} className="relative flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto flex flex-col" style={{ maxWidth: 460, padding: '2px 12px 150px', gap: 12 }}>
          {phase === 'setup' && <Setup />}
          {phase === 'intro' && <Intro room={room} stateAt={stateAt} canPlay={canPlay} />}
          {phase === 'reveal' && <RevealPanel room={room} stateAt={stateAt} canPlay={canPlay} />}
          {(phase === 'speech' || phase === 'defense' || phase === 'last') && <TurnPanel room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} />}
          {phase === 'discussion' && <DiscussionPanel room={room} stateAt={stateAt} canPlay={canPlay} />}
          {voting && <VotePanel room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} />}
          {phase === 'outcome' && <OutcomePanel room={room} stateAt={stateAt} canPlay={canPlay} />}
          {phase === 'ending' && <Ending room={room} />}
          {showMine && canUseSp && phase !== 'outcome' && phase !== 'last' && (
            <button onClick={() => setSpecial(true)} data-testid="bnk-special-btn" className="font-display font-black flex items-center justify-center active:scale-95 transition-transform" style={{ gap: 8, minHeight: 44, borderRadius: 14, fontSize: 13.5, color: '#1a1400', background: 'linear-gradient(135deg,#9af0a2,#3fbf5a)', border: '1.5px solid rgba(255,255,255,.4)' }}>⚡ {spMeta!.emoji} {spMeta!.name}</button>
          )}
          {room.me.flags.immune && <p className="font-display font-bold text-center" style={{ fontSize: 12, margin: 0, color: GREEN }}>{S.spImmune}</p>}
          {room.me.flags.double && <p className="font-display font-bold text-center" style={{ fontSize: 12, margin: 0, color: GREEN }}>{S.spDouble}</p>}
          {showMine && phase === 'reveal' && <MyCards room={room} canOpen={room.me.alive} />}
          {phase !== 'setup' && phase !== 'intro' && (
            <div>
              {!voting && phase !== 'outcome' && phase !== 'ending' && <p className="font-mono" style={{ fontSize: 12, margin: '0 2px 6px', color: C.mute }}>{S.tapPlayer}</p>}
              <PlayersGrid room={room} meId={meId} mode={canVote ? 'pick' : 'view'} allowed={allowed} picked={room.me.vote} counts={counts}
                onTap={p => { if (canVote && allowed?.includes(p.userId)) void useBnkStore.getState().vote(p.userId); else setSheetFor(p.userId); }} />
            </div>
          )}
          {showMine && phase !== 'reveal' && <MyCards room={room} canOpen={false} />}
          {room.me.special && room.settings.special && !canUseSp && showMine && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{room.me.special.used ? S.spUsed : ''}</p>}
          {canPlay && room.me.intel.length > 0 && <button onClick={() => setSpecial(true)} className="font-mono" style={{ fontSize: 12, color: '#8fd8ff' }}>🔍 {S.spIntel}: {room.me.intel.length}</button>}
        </div>
      </div>
      <HazardBar h={4} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, opacity: 0.5 }} />
    </div>,
  );
}
