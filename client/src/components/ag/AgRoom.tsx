import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useAgStore, myId, isWatching } from '@/store/agStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomJoin, useLivekitState } from '@/hooks/useLivekitVoice';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, TableName, useTableToasts, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { Toast } from '@/components/ui/kit';
import { GameResults } from '@/components/ui/GameResults';
import { VgSeatBar, VgWaiting } from '@/components/voicegames/vgEntry';
import { toLobbyTable, loadTableChat } from '@/store/tableChat';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import type { AgState, AgChallengeType, AgSettings } from '@/types/ag';
import { S, PHASE, STAGE, HOWTO, TEST_NOTE, seasonName } from './agStrings';
import { nowLine } from './agNow';
import { C, ACCENT, PAGE_BG, KEYFRAMES, Panel, Btn, Mute, TimeBar, fmtSecs, useLeft } from './agUi';
import { AgPlay, Toolbar } from './AgPlay';
import { VoiceStrip } from './AgVoice';
import { playPhrase, soundOn, setSound, loadClips } from './agAudio';

const TONE = toneOf(ACCENT);
const TYPES: AgChallengeType[] = ['shairoba', 'toast', 'excuse', 'animal'];

function Chip({ on, disabled, onClick, testId, children }: { on: boolean; disabled: boolean; onClick: () => void; testId: string; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} data-testid={testId} onClick={onClick} className="font-display font-black"
      style={{ minHeight: 44, minWidth: 46, padding: '0 12px', borderRadius: 12, fontSize: 13.5, color: on ? '#2a1a05' : C.ink, background: on ? 'linear-gradient(180deg,#ffd879,#d99a2b)' : 'rgba(255,255,255,.07)', border: `1.5px solid ${C.line}` }}>{children}</button>
  );
}
const SettingRow = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => (
  <div style={{ marginBottom: 10 }}>
    <p className="font-display font-bold" style={{ fontSize: 12.5, color: C.gold, margin: '0 0 6px' }}>{label}</p>
    <div className="flex flex-wrap" style={{ gap: 6 }}>{children}</div>
    {note && <Mute style={{ fontSize: 12, marginTop: 4 }}>{note}</Mute>}
  </div>
);

/** The first time one is a peasant, a lord or a watcher: four lines, skippable, and back again from ❓. */
function HowTo({ who, onClose }: { who: keyof typeof HOWTO; onClose: () => void }) {
  const h = HOWTO[who];
  return (
    <div role="dialog" aria-label={h.title} data-testid="ag-howto-card" data-role={who} className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 45, padding: 16, background: 'rgba(12,8,4,.88)', overflowY: 'auto' }}>
      <Panel tone="gold" style={{ width: '100%', maxWidth: 420, margin: 'auto' }}>
        <p className="font-display font-black text-center" style={{ margin: '0 0 8px', fontSize: 20, color: C.gold }}>{h.title}</p>
        {h.lines.map(l => <p key={l} style={{ margin: '0 0 8px', fontSize: 14.5, lineHeight: 1.55 }}>{l}</p>)}
        <Btn tone="gold" testId="ag-howto-ok" onClick={onClose} style={{ width: '100%' }}>გასაგებია ✓</Btn>
      </Panel>
    </div>
  );
}
const seenHow = (k: string): boolean => { try { return localStorage.getItem(`ag:howto:${k}`) === '1'; } catch { return false; } };

function Settings({ room, canEdit }: { room: AgState; canEdit: boolean }) {
  const s = room.settings;
  const set = (patch: Partial<AgSettings>) => { void useAgStore.getState().setSettings(patch); };
  const n = room.players.length;
  const toggle = (t: AgChallengeType) => {
    const next = s.challenges.includes(t) ? s.challenges.filter(x => x !== t) : [...s.challenges, t];
    if (next.length) set({ challenges: next });
  };
  return (
    <Panel testId="ag-settings">
      <SettingRow label="სეზონები">
        {[1, 2, 3].map(v => <Chip key={v} testId={`ag-seasons-${v}`} on={s.seasons === v} disabled={!canEdit} onClick={() => set({ seasons: v })}>{v}</Chip>)}
      </SettingRow>
      <SettingRow label="ქურდობა და ჩხრეკა">
        <Chip testId="ag-theft-on" on={s.theft} disabled={!canEdit} onClick={() => set({ theft: true })}>🎒 ჩართული</Chip>
        <Chip testId="ag-theft-off" on={!s.theft} disabled={!canEdit} onClick={() => set({ theft: false })}>გამორთული</Chip>
      </SettingRow>
      <SettingRow label="სცენის გამოწვევები">
        {TYPES.map(t => <Chip key={t} testId={`ag-ch-${t}`} on={s.challenges.includes(t)} disabled={!canEdit} onClick={() => toggle(t)}>{STAGE[t].icon} {STAGE[t].chip}</Chip>)}
      </SettingRow>
      <SettingRow label="აჯანყება" note={s.rebellion ? 'უკმაყოფილება გროვდება; სავსე ზოლზე გლეხები ფარულად აძლევენ ხმას.' : undefined}>
        <Chip testId="ag-rebel-off" on={!s.rebellion} disabled={!canEdit} onClick={() => set({ rebellion: false })}>გამორთული</Chip>
        <Chip testId="ag-rebel-on" on={s.rebellion} disabled={!canEdit} onClick={() => set({ rebellion: true })}>🔥 ჩართული</Chip>
      </SettingRow>
      <SettingRow label="სოფლის ამბები (მეფე, სეტყვა, მელა, ხანძარი)" note={s.events ? 'სეზონში ერთხელ ყველა ერთად მოქმედებს ~18 წამი: ჯილდო +10 🌾, ჩავარდნა −8 🌾.' : undefined}>
        <Chip testId="ag-events-off" on={!s.events} disabled={!canEdit} onClick={() => set({ events: false })}>გამორთული</Chip>
        <Chip testId="ag-events-on" on={s.events} disabled={!canEdit} onClick={() => set({ events: true })}>⚡ ჩართული</Chip>
      </SettingRow>
      {n >= 9 ? (
        <SettingRow label="მამულები">
          {([2, 3] as const).map(v => <Chip key={v} testId={`ag-estates-${v}`} on={s.estates === v} disabled={!canEdit} onClick={() => set({ estates: v })}>{v}</Chip>)}
        </SettingRow>
      ) : <Mute style={{ fontSize: 12 }}>{n >= 6 ? '2 მამული: გლეხებს აუქციონზე გაანაწილებთ. 9-დან შესაძლებელია 3.' : '4–5 მოთამაშე: ერთი თავადი და მისი გლეხები. 6-დან — ორი მამული და ბაზარი.'}</Mute>}
    </Panel>
  );
}

function Lobby({ room, isHost, amSpectator, onPick }: { room: AgState; isHost: boolean; amSpectator: boolean; onPick: (p: AgState['players'][number]) => void }) {
  const error = useAgStore(s => s.error);
  // 🤖 is the owner's own tool (the server asks the database again).
  const owner = useAuthStore(s => s.profile?.moderatorLevel === 'owner') && isHost && !amSpectator;
  const { act, clearError } = useAgStore.getState();
  const s = room.settings;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 16px 96px', gap: 12 }}>
      {room.test && <p data-testid="ag-test-note" style={{ margin: 0, padding: '8px 12px', borderRadius: 12, textAlign: 'center', fontSize: 13, fontWeight: 800, background: 'rgba(143,194,240,.16)', border: '1px solid #8fc2f0' }}>🤖 {TEST_NOTE}</p>}
      {owner && room.test && (
        <Panel testId="ag-test-role">
          <SettingRow label="შენ ვინ იყო ამ ტესტში?">
            {([['any', 'შემთხვევით'], ['lord', '🎩 თავადი'], ['peasant', '🧑‍🌾 გლეხი']] as const).map(([v, label]) => <Chip key={v} testId={`ag-role-${v}`} on={s.testRole === v} disabled={false} onClick={() => { void act('test_role', { role: v }); }}>{label}</Chip>)}
          </SettingRow>
        </Panel>
      )}
      <VgWaiting prefix="ag" accent={ACCENT} accent2="#8a5a1f" room={room} players={room.players} minPlayers={4} onPick={p => { if (!p.bot) onPick(p); }} onStart={() => { void act('start'); }} error={error} clearError={clearError}
        bots={owner ? { add: () => act('bot_add'), remove: id => act('bot_remove', { botId: id }) } : undefined}
        startLabel={S.startBtn}
        chips={[{ icon: 'clock', label: `სეზონები: ${s.seasons}` }, ...(s.events ? [{ icon: 'clock' as const, label: 'ამბები ✓' }] : []), { icon: 'eye', label: s.theft ? 'ქურდობა ✓' : 'ქურდობის გარეშე' }, ...(s.rebellion ? [{ icon: 'users' as const, label: 'აჯანყება ✓' }] : [])]}
        settings={<Settings room={room} canEdit={isHost && !amSpectator} />} />
    </div>
  );
}

function Results({ room, meId, isHost, spectator, onExit }: { room: AgState; meId: string; isHost: boolean; spectator: boolean; onExit: () => void }) {
  const fin = room.final;
  if (!fin) return null;
  const nm = (id: string) => fin.people.find(p => p.id === id)?.name ?? '?';
  const total = (p: { produced: number; earned: number }) => p.produced + p.earned;
  // An estate's people share its place; with one estate, each stands by his own harvest.
  const place = (p: (typeof fin.people)[number]) => room.estates.length > 1
    ? 1 + room.estates.filter(e => e.score > (room.estates.find(x => x.id === p.estate)?.score ?? 0)).length
    : 1 + fin.people.filter(q => total(q) > total(p)).length;
  const rows = fin.people.map(p => {
    const seat = room.players.find(x => x.userId === p.id);
    // A lord does not work the field: his number is his estate's.
    return { userId: p.id, name: seat?.nickname ?? p.name, avatar: seat?.avatar ?? '', avatarUrl: seat?.avatarUrl ?? null, frame: seat?.frame ?? null, place: place(p), score: p.lord ? room.estates.find(e => e.id === p.estate)?.score ?? 0 : total(p), extra: p.lord ? 'თავადი · მამული' : p.trait ?? '' };
  });
  const seals = Object.entries(room.seals ?? {}).filter(([, peasant]) => peasant);
  const one = room.estates.length === 1;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 96px', gap: 12 }}>
      <Panel testId="ag-outcome" tone="gold" style={{ textAlign: 'center' }}>
        <p className="font-display font-black" style={{ margin: 0, fontSize: 18, lineHeight: 1.4, color: C.gold }}>
          {fin.aborted ? 'თამაში შეწყდა' : one ? (fin.winners.length ? '🌾 ნორმა შესრულდა — მამულმა გაიმარჯვა!' : '🥀 ნორმა ვერ შესრულდა…') : fin.winners.length > 1 ? '🤝 ფრე მამულებს შორის' : fin.winners.length ? <>🏆 გაიმარჯვა თავად <TableName userId={room.estates[fin.winners[0]!]!.lord} name={nm(room.estates[fin.winners[0]!]!.lord)} />-ს მამულმა</> : 'ბეღლები ცარიელია'}
        </p>
        {room.estates.map(e => <p key={e.id} style={{ margin: '4px 0 0', fontSize: 13.5 }}>თავადი {nm(e.lord)}: <b>{one ? `${e.score} / ${room.quota}` : e.score} 🌾</b></p>)}
      </Panel>
      <GameResults title={S.title} accent={ACCENT} rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={() => { void useAgStore.getState().act('again'); }} onLobby={() => { void toLobbyTable('ag', room.id); }} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle} returnSecs={180} more={null}>
        <Panel testId="ag-awards">
          {fin.cunning && <p style={{ margin: '0 0 6px', fontSize: 14 }}>🦊 <b>ყველაზე ცბიერი:</b> <TableName userId={fin.cunning} name={nm(fin.cunning)} /> — ტომარაში {fin.people.find(p => p.id === fin.cunning)?.sack}</p>}
          {seals.map(([lord, peasant]) => <p key={lord} style={{ margin: '0 0 6px', fontSize: 14 }}>🔏 თავად {nm(lord)}-ს ბეჭედი: <TableName userId={peasant} name={nm(peasant)} />{room.test || room.noCoin ? '' : ' (+1 🪙)'}</p>)}
          {fin.sealNote && <Mute>{fin.sealNote}</Mute>}
          {fin.people.some(p => p.trait) && <Mute style={{ fontSize: 12.5 }}>ფარული ხასიათები: {fin.people.filter(p => p.trait).map(p => `${p.name} — ${p.trait}`).join(', ')}</Mute>}
        </Panel>
      </GameResults>
    </div>
  );
}

/** The menu, the clock and the eye in one line; the phase and the season under it, where a narrow phone does not cut them. */
function Header({ room, onMenu, eye }: { room: AgState; onMenu: () => void; eye: ReactNode }) {
  const stateAt = useAgStore(s => s.stateAt);
  const left = useLeft(room.left, stateAt);
  return (
    <div className="flex-shrink-0" style={{ padding: 'calc(env(safe-area-inset-top, 0px) + 6px) 12px 4px' }}>
      <div className="flex items-center" style={{ gap: 6 }}>
        <DoorButton onClick={onMenu} style={{ flexShrink: 0, height: 44 }} />
        <p className="flex-1 text-center font-display font-black" data-testid="ag-clock" style={{ minWidth: 0, margin: 0, fontSize: 20, color: C.ink, whiteSpace: 'nowrap' }}>⏱ {fmtSecs(left)}</p>
        <div className="flex items-center flex-shrink-0" style={{ gap: 4 }}>{eye}</div>
      </div>
      <p className="font-display font-black text-center" data-testid="ag-phase" style={{ fontSize: 13.5, margin: '3px 0', color: C.gold, lineHeight: 1.3 }}>
        {PHASE[room.phase]}{room.season ? <span style={{ color: C.mute, fontWeight: 600 }}> · {seasonName(room.season)} {room.season}/{room.seasons}</span> : null}
      </p>
      <TimeBar left={left} total={room.total} />
    </div>
  );
}

/** A lord shouted at me: it fills the screen (the sound is the whole table's, played by the feed below). */
function ShoutOverlay({ room }: { room: AgState }) {
  const shout = room.me.shout;
  const [closed, setClosed] = useState(0);
  useEffect(() => {
    if (!shout) return;
    try { navigator.vibrate?.([120, 60, 120]); } catch { /* an iPhone */ }
    const t = window.setTimeout(() => setClosed(shout.n), Math.max(1500, 7000 - shout.ago));
    return () => window.clearTimeout(t);
  }, [shout?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shout || shout.replied || closed >= shout.n || shout.ago > 8000) return null;
  return (
    <div role="alertdialog" aria-label="ძახილი" data-testid="ag-shout-overlay" className="absolute inset-0 flex flex-col items-center justify-center" style={{ zIndex: 40, padding: 16, gap: 12, background: 'rgba(12,8,4,.9)', overflowY: 'auto' }}>
      <p className="ag-pop" style={{ margin: 0, fontSize: 68, lineHeight: 1 }}>📣</p>
      <p className="font-display font-black ag-pop" data-testid="ag-shout-text" style={{ margin: 0, padding: '18px 16px', borderRadius: 24, width: '100%', maxWidth: 420, textAlign: 'center', fontSize: 25, lineHeight: 1.4, background: C.parch, color: C.parchInk, animation: 'agShake .5s 2' }}>{shout.text}</p>
      <Mute>— {room.estates.some(e => e.lord === shout.from) && !room.estates.some(e => e.swapped && e.lord === room.myUserId) ? 'თავადი' : 'ხიხო'} {room.players.find(p => p.userId === shout.from)?.nickname}</Mute>
      <div className="flex flex-col w-full" style={{ maxWidth: 420, gap: 8 }}>
        {shout.replies.map((r, i) => <Btn key={r.id} testId="ag-reply" tone={i === 0 ? 'gold' : 'wood'} onClick={() => { setClosed(shout.n); void useAgStore.getState().act('reply', { phrase: r.id }); }} style={{ fontSize: 14 }}>{r.text}</Btn>)}
        <button type="button" data-testid="ag-shout-close" onClick={() => setClosed(shout.n)} style={{ minHeight: 44, color: C.mute, fontSize: 13 }}>დახურვა</button>
      </div>
    </div>
  );
}

/** Shouts, replies and the animals are heard by the whole table at the moment they happen. */
function useTableSounds(room: AgState | null): void {
  const seen = useRef<{ id: string; n: number } | null>(null);
  const last = room?.feed[room.feed.length - 1]?.n ?? 0;
  useEffect(() => {
    if (!room) { seen.current = null; return; }
    // What was said before this screen opened is not played again.
    if (seen.current?.id !== room.id || last < seen.current.n) { seen.current = { id: room.id, n: last }; return; }
    for (const f of room.feed) if (f.n > seen.current.n && f.clip) playPhrase(f.clip);
    seen.current.n = last;
  }, [room?.id, last]); // eslint-disable-line react-hooks/exhaustive-deps
  const mooAt = room?.phase === 'work' && room.work === 'milk' ? room.step : 0;
  useEffect(() => { if (mooAt) playPhrase('sfx_cow'); }, [mooAt]);
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useAgStore(s => s.room);
  const nudgedBy = useAgStore(s => s.nudgedBy);
  const error = useAgStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useAgStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [sound, setSoundState] = useState(soundOn);
  // Which how-to this person needs now; it opens by itself the first time, and again from ❓.
  const who: keyof typeof HOWTO | null = !room || room.status !== 'play' ? null : amSpectator ? 'watcher' : room.me.role;
  const [how, setHow] = useState(false);
  useEffect(() => { if (who && !seenHow(who)) setHow(true); }, [who]);
  const closeHow = () => { if (who) { try { localStorage.setItem(`ag:howto:${who}`, '1'); } catch { /* shown again next time */ } } setHow(false); };

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitState();
  useLivekitRoomJoin({ roomId: room ? `ag_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  useEffect(() => { if (room?.id) void loadTableChat('ag', room.id); }, [room?.id]);
  useEffect(() => { void loadClips(true); }, [room?.id]);
  useTableSounds(room);
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const leave = async () => { await leaveRoom(); onLeft(); };
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <VoiceStrip voice={lk} sound={sound} onSound={() => { setSound(!sound); setSoundState(!sound); }} /> : null;
  const toasts = wakeToast || watchToast ? (
    <div className="flex justify-center flex-shrink-0" style={{ padding: '0 12px 6px' }} role="status">
      <Toast inline icon={wakeToast ? 'bell' : 'users'} accent={ACCENT}>{wakeToast ?? watchToast}</Toast>
    </div>
  ) : null;
  const pickPlayer = (p: AgState['players'][number]) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.me.shout && !room.me.shout.replied ? '📣 ბატონი გიძახის!' : room.status === 'lobby' ? S.pillLobby(room.players.length, room.maxPlayers) : room.status === 'results' ? S.pillResult : amSpectator ? S.pillWatch : PHASE[room.phase]);
    return <RoomPill icon="🌾" status={text} tone={TONE} label={S.returnPill}
      mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
      onReturn={() => useGameDock.getState().setMinimized(false)} />;
  }

  const playing = room.status === 'play';
  const withExit = (screen: JSX.Element) => (
    <div data-ag="1" className="h-full relative" style={{ background: PAGE_BG }}>
      {screen}
      <style>{KEYFRAMES}</style>
      <RoomGuide game="ag" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="ag" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} noFeed={playing} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </div>
  );

  if (room.status !== 'play') {
    const results = room.status === 'results';
    return withExit(
      <Shell title={results ? PHASE.results : S.room} sub={results ? S.shareTitle : amSpectator ? S.spectating : S.roomSub} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        {toasts}
        <VgSeatBar store={useAgStore} accent={ACCENT} room={room} />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {results ? <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onExit={() => setExit(true)} />
            : <Lobby room={room} isHost={isHost} amSpectator={amSpectator} onPick={pickPlayer} />}
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="ag-play" data-phase={room.phase} data-season={room.season}>
      <Header room={room} onMenu={() => setExit(true)} eye={eye} />
      {voiceBar}
      <div className="flex items-center flex-shrink-0 mx-auto w-full" style={{ maxWidth: 460, gap: 6, padding: '0 12px 6px' }}>
        <p data-testid="ag-now" role="status" className="font-display font-black" style={{ flex: 1, minWidth: 0, margin: 0, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '5px 10px', borderRadius: 14, fontSize: 15, lineHeight: 1.35, color: '#2a1a05', background: 'linear-gradient(180deg,#ffd879,#e0a83a)' }}>{nowLine(room)}</p>
        <button type="button" data-testid="ag-how" aria-label="როგორ ვთამაშობ" onClick={() => setHow(true)} style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 14, border: `1px solid ${C.line}`, background: 'rgba(0,0,0,.35)', color: C.gold, fontWeight: 900, fontSize: 18 }}>?</button>
      </div>
      {room.test && <p data-testid="ag-test-badge" className="flex-shrink-0 text-center" style={{ margin: '0 12px 4px', fontSize: 11.5, fontWeight: 800, color: '#8fc2f0' }}>🤖 სატესტო — არაფერი ირიცხება</p>}
      {toasts}
      <VgSeatBar store={useAgStore} accent={ACCENT} room={room} />
      {error && <p role="alert" onClick={clearError} className="text-center flex-shrink-0" style={{ fontSize: 12, color: '#fff', margin: '0 12px 4px', padding: '4px 10px', borderRadius: 10, background: C.red }}>{error}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="ag-scroll">
        <AgPlay room={room} />
      </div>
      <Toolbar room={room} isHost={isHost && !amSpectator} />
      <ShoutOverlay room={room} />
      {how && who && <HowTo who={who} onClose={closeHow} />}
    </div>,
  );
}
