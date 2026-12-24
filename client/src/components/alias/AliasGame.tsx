import { useJoinToast } from '@/components/ui/tableUi';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { TableName, AdminsHere, TakeSeatBar } from '@/components/ui/tableUi';
import { seatOffer } from '@/lib/tableSeat';
import { AliasWaitingRoom } from './AliasWaitingRoom';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useAliasStore } from '@/store/aliasStore';
import { useLiveKitGate, useLivekitRoomJoin, useLivekitState } from '@/hooks/useLivekitVoice';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import type { AliasPublicState } from '@/types/alias';
import { Button, Icon, Modal } from '@/components/ui/kit';
import { EyeIcon } from './EyeIcon';
import { CrownIcon } from './icons';
import { DoorButton, DockSlot, WatchReg, ExitMenu } from '@/components/ui/RoomDoor';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerMenu, type MenuTarget } from './PlayerMenu';
import { VOR, VorStar, VorScoreStrip, VorExplainer, VorGuesser, VorReview, VorLobby, vorTeams } from './vorUi';
import { fmtPts, type TeamLook } from './vorFormat';
import { ScoreHeader, TeamRosters } from './TeamBoard';
import { geError } from './aliasRooms';

/**
 * ალიასი — team word game. Describer sees the word + ✓/skip; teammates guess
 * out loud (voice) or in the guess chat. First team to the target wins.
 * Prop-less overlay reading the store (like UnoGame).
 *
 * Built so that a finger can always land on what it is aimed at: nothing here is a component declared
 * inside another (that would be a different component on every draw, torn down and rebuilt under the
 * finger), the clock and the chat redraw only themselves, and the voice state is read where it is shown.
 */
// `gen` is "…'s turn" (ლურჯების რიგია), `erg` is "…won" (ლურჯებმა მოიგო): a name cannot just be given an ending.
const TEAM: TeamLook[] = [
  { name: 'ლურჯები', gen: 'ლურჯების', erg: 'ლურჯებმა', color: '#4d9fff', bg: 'rgba(77,159,255,0.12)', border: 'rgba(77,159,255,0.5)' },
  { name: 'წითლები', gen: 'წითლების', erg: 'წითლებმა', color: '#ff5d6c', bg: 'rgba(255,93,108,0.12)', border: 'rgba(255,93,108,0.5)' },
];

type Player = AliasPublicState['players'][number];

/**
 * Georgian runs wide — up to 0.8em a letter — and the word card has 292px of room on a 360px phone,
 * so the longer the longest unbroken piece of the word, the smaller the type, down from 36px. It is
 * set inline on purpose: the app's "large text" mode (on by default) forces .text-2xl/.text-3xl
 * bigger with !important, which would push a long word past the card. aliasWords.test.ts caps a
 * word at the sixteen letters that still fit. The second bound is the card of a 320px phone.
 */
const wordSize = (word: string | null): string => {
  const longest = Math.max(1, ...(word ?? '').split(/[ -]/).map(part => part.length));
  return `min(${Math.min(36, Math.floor(292 / (longest * 0.8)))}px, calc((100vw - 56px) / ${(longest * 0.8).toFixed(1)}))`;
};

/**
 * The countdown of a turn, as a ring that runs out. It ticks by itself. The ring moves in one step a second: a CSS transition
 * on an SVG stroke is repainted by the main thread on every frame (60–120 a second) for the whole turn, on every phone at the
 * table, while the voice is running.
 */
const TurnClock = memo(function TurnClock({ endsAt, total }: { endsAt: number; total: number }) {
  const secs = useSecondsLeft(endsAt);
  const low = secs <= 10;
  const len = 2 * Math.PI * 27;
  return (
    <div className="relative flex-shrink-0 flex items-center justify-center" data-testid="alias-clock" role="timer" aria-label={`${secs} წამი`} style={{ width: 62, height: 62 }}>
      <svg width="62" height="62" viewBox="0 0 62 62" aria-hidden className="absolute inset-0" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="31" cy="31" r="27" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <circle cx="31" cy="31" r="27" fill="none" stroke={low ? '#ff5d6c' : '#fff'} strokeWidth="5" strokeLinecap="round" strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.max(0, Math.min(1, secs / Math.max(1, total))))} />
      </svg>
      <span className="font-display font-black tabular-nums" style={{ fontSize: 22, lineHeight: 1, color: low ? '#ff5d6c' : '#fff' }}>{secs}</span>
    </div>
  );
});

/**
 * The other team's card, with „აკრძალული!“ on: the word, and the button. The card keeps its height, so the button does
 * not move; it sleeps for a moment after a new word (the server refuses such a press anyway).
 */
function RivalCard({ word, cardNo, left }: { word: string; cardNo: number; left: number }) {
  const [fresh, setFresh] = useState(true);
  useEffect(() => { setFresh(true); const t = setTimeout(() => setFresh(false), 2600); return () => clearTimeout(t); }, [cardNo]);
  return (
    <div className="text-center" data-testid="alias-rival">
      <div className="rounded-2xl flex flex-col items-center justify-center" style={{ height: 104, padding: '8px 12px', background: 'var(--vm-surface-1, rgba(255,255,255,0.05))', border: '1px dashed rgba(255,176,32,0.6)' }}>
        <p className="font-mono" style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>მათი სიტყვა — ხმამაღლა არ თქვა</p>
        <p data-testid="alias-rival-word" className="font-display font-black text-white break-words max-w-full" style={{ fontSize: wordSize(word), lineHeight: 1.15 }}>{word}</p>
      </div>
      <button onClick={() => { void useAliasStore.getState().forbidden(); haptic('heavy'); }} disabled={fresh || left <= 0} data-testid="alias-forbidden"
        className="w-full rounded-2xl font-display font-black motion-safe:active:scale-[0.98] motion-safe:transition-transform disabled:opacity-45"
        style={{ minHeight: 68, marginTop: 12, fontSize: 20, color: '#1a1206', background: 'linear-gradient(135deg, #ffcf5c, #ff9f1a)' }}>
        ⛔ აკრძალული!
      </button>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.4, color: 'rgba(255,255,255,0.65)', marginTop: 8 }}>{left > 0 ? `დააჭირე, თუ იმავე ფუძის სიტყვა თქვა · დარჩა ${left}` : 'ამ რაუნდის ლიმიტი ამოიწურა'}</p>
    </div>
  );
}

/** Everyone is told who called „აკრძალული!“, and on which word. */
function ForbiddenToast({ call, turn }: { call: { n: number; byName: string; word: string } | null; turn: number }) {
  const [shown, setShown] = useState<{ byName: string; word: string } | null>(null);
  const seen = useRef<string | null>(null);
  const key = call ? `${turn}:${call.n}` : '';
  useEffect(() => {
    const first = seen.current === null;
    seen.current = key;
    if (first || !call) return;   // what had happened before the screen opened is not news
    setShown(call); SFX.tick(true); haptic('heavy');
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(null), 3200); return () => clearTimeout(t); }, [shown]);
  if (!shown) return null;
  return (
    <div className="absolute left-1/2 -translate-x-1/2 z-40 pointer-events-none rounded-2xl text-center" role="alert" data-testid="alias-forbidden-toast"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', width: 'max-content', maxWidth: '92vw', padding: '8px 16px', background: 'rgba(40,24,4,0.97)', border: '1px solid #ffb020', boxShadow: '0 6px 26px rgba(0,0,0,0.55)' }}>
      <p className="font-display font-black" style={{ fontSize: 14, color: '#ffcf5c' }}>⛔ {shown.byName}: აკრძალული! −1</p>
      <p className="font-mono break-words" style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>„{shown.word}“</p>
    </div>
  );
}

/** What the pill at the top of the app says: a toast, the clock, or where the table is. */
function PillStatus({ wake, finished, waiting, endsAt }: { wake: string | null; finished: boolean; waiting: boolean; endsAt: number | null }) {
  const secs = useSecondsLeft(endsAt);
  const text = wake ?? (finished ? 'დასრულდა' : endsAt ? `⏱ ${secs}წმ` : waiting ? 'ლობი' : 'თამაში');
  return <span className="font-mono" style={{ fontSize: 12, lineHeight: 1, color: 'rgba(255,255,255,0.95)' }}>{text}</span>;
}

/** The microphone beside the pill — the one thing in it that follows the voice. */
function PillMic() {
  const lk = useLivekitState();
  return (
    <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი"
      className="rounded-full vmk-hit flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40"
      style={{ width: 32, height: 32, fontSize: 14, background: lk.micEnabled ? 'rgba(34,211,107,0.92)' : 'rgba(20,18,34,0.96)', border: '1px solid rgba(255,255,255,0.25)' }}>
      {lk.micEnabled ? '🎙' : '🔇'}
    </button>
  );
}

/** Voice — the bar, and the voice changer beside it. A watcher only listens, so no changer. It follows the voice by itself. */
const AliasVoiceBar = memo(function AliasVoiceBar({ spectator }: { spectator: boolean }) {
  const voice = useLivekitState();
  return (
    <div className="px-3 pt-2 flex-shrink-0 flex flex-col gap-2">
      <LiveKitVoiceBarView voice={voice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" compact />
    </div>
  );
});

/** What has been typed at the table. It follows the chat itself, so a new line redraws this list and nothing else. */
const GuessChat = memo(function GuessChat({ teams }: { teams: TeamLook[] }) {
  const guesses = useAliasStore(s => s.guesses);
  const players = useAliasStore(s => s.match?.players);
  return (
    <div className="max-h-40 overflow-y-auto space-y-1 mb-2 px-1">
      {guesses.slice(-20).map((g, i) => (
        <p key={i} className="font-mono text-[13px] break-words"><span style={{ color: teams[g.team]!.color }}><TableName userId={players?.find(q => q.nickname === g.nickname)?.userId} name={g.nickname} />:</span> <span className="text-white/80">{g.text}</span></p>
      ))}
    </div>
  );
});

/** Where a guesser types. The text is its own state: a keystroke redraws the box and nothing else. */
const GuessBox = memo(function GuessBox({ nickname }: { nickname: string }) {
  const [text, setText] = useState('');
  const submit = () => { const t = text.trim(); if (!t) return; useAliasStore.getState().sendGuess(t, nickname); setText(''); };
  return (
    <div className="flex gap-2">
      <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }}
        placeholder="გამოცანა…" maxLength={60}
        className="flex-1 min-w-0 px-3 min-h-[48px] rounded-xl font-mono text-[16px] text-white bg-white/5 border border-white/10 outline-none focus:border-neon-cyan/40" />
      <button onClick={submit} aria-label="გაგზავნა" className="flex items-center justify-center rounded-xl text-neon-cyan flex-shrink-0" style={{ width: 48, height: 48, border: '1px solid rgba(0,229,255,0.35)' }}><Icon name="send" size={20} /></button>
    </div>
  );
});

/** Who is watching this table. Opened from the eye in the top bar; tap a name for the menu. */
function WatchersSheet({ watchers, myId, onPick, onClose }: {
  watchers: AliasPublicState['spectators']; myId: string; onPick: (w: AliasPublicState['spectators'][number]) => void; onClose: () => void;
}) {
  return (
    <Modal open onClose={onClose} accent="#4d9fff" size="sm" testId="watchers-sheet" lead={<EyeIcon size={20} />} title={`უყურებენ · ${watchers.length}`}>
      <div className="space-y-1.5">
        {watchers.map(w => (
          <button key={w.userId} onClick={() => onPick(w)} className="w-full flex items-center gap-2.5 px-3 min-h-[48px] rounded-xl text-left active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <PlayerAvatar pid={w.userId} name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={28} />
            <span className="font-mono text-[14px] text-white/90 truncate flex-1"><TableName userId={w.userId} name={w.nickname} /></span>
            {w.userId === myId && <span className="font-mono text-[12px] text-neon-cyan">შენ</span>}
          </button>
        ))}
      </div>
      <p className="font-mono text-[12px] text-white/60 mt-3 text-center">უყურებენ და უსმენენ — თქვენ მათ ვერ გაიგებთ</p>
    </Modal>
  );
}

export function AliasGame() {
  const profile = useAuthStore(s => s.profile);
  const nickname = profile?.username ?? 'Player';
  // Only what this screen draws is followed. (The whole store would redraw the table on every chat line.)
  const match = useAliasStore(s => s.match);
  const minimized = useAliasStore(s => s.minimized);
  const nudgedBy = useAliasStore(s => s.nudgedBy);
  const error = useAliasStore(s => s.error);
  // The actions never change.
  const { setMinimized, leaveMatch, switchTeam, startMatch, startTurn, mark, rematch, clearError } = useAliasStore.getState();

  const [showExit, setShowExit] = useState(false);
  const [seatBusy, setSeatBusy] = useState(false);
  const [seatError, setSeatError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [wakeToast, setWakeToast] = useState<string | null>(null);
  const [showWatchers, setShowWatchers] = useState(false);
  const [watchToast, setWatchToast] = useState<string | null>(null);
  const seenWatchers = useRef<Set<string> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStatus = useRef<string>('');
  const hostIdRef = useRef<string | null>(null);
  hostIdRef.current = match?.hostId ?? null;

  /*
   * Voice, because ალიასი without it is not the game.
   *
   * The describer talks and the team shouts back; typing the guesses into a box
   * is a slower, quieter substitute that exists for people who cannot speak
   * right now. One LiveKit room per match, live from the lobby so the team can
   * sort out who is on which side before the clock starts.
   *
   * This screen only joins the room; the bar and the pill's microphone follow the voice themselves, so
   * somebody starting to talk does not redraw the table.
   *
   * Declared above the `!match` return: hooks cannot be conditional.
   */
  const { enabled: livekitEnabled } = useLiveKitGate();
  useLivekitRoomJoin({
    roomId: match?.id ? `alias_${match.id}` : null,
    identity: profile?.id ?? null,
    active: livekitEnabled && !!match?.id && match?.status !== 'finished',
    // A watcher hears the table and is never heard: the microphone stays locked, and the server
    // issues them a token that cannot publish at all (see aliasVoiceRights).
    listenOnly: !!match?.amSpectator,
  });

  // The players are told when somebody sits down to watch. What was already there when this screen
  // opened is not news.
  useEffect(() => {
    if (!match) { seenWatchers.current = null; return; }
    const now = match.spectators;
    if (seenWatchers.current === null) { seenWatchers.current = new Set(now.map(w => w.userId)); return; }
    const fresh = now.filter(w => !seenWatchers.current!.has(w.userId) && w.userId !== match.myUserId);
    seenWatchers.current = new Set(now.map(w => w.userId));
    if (fresh.length === 0) return;
    setWatchToast(fresh.length === 1 ? `${fresh[0]!.nickname} უყურებს` : `${fresh.length} ახალი მაყურებელი`);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setWatchToast(null), 3200);
  }, [match?.spectators, match?.myUserId]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  const joinToast = useJoinToast(match?.players, match?.myUserId, !!match);

  // "Wake up": the sound has already played (the store does that); this says who it was from.
  useEffect(() => {
    if (!nudgedBy) return;
    setWakeToast(`${nudgedBy.from} გაფხიზლებს ⏰`);
    const t = setTimeout(() => setWakeToast(null), 3200);
    return () => clearTimeout(t);
  }, [nudgedBy]);

  // SFX on turn/status transitions
  useEffect(() => {
    if (!match) return;
    if (match.status === 'play' && prevStatus.current === 'waiting') SFX.gameStart();
    if (match.status === 'finished' && prevStatus.current && prevStatus.current !== 'finished') SFX.gameOver();
    prevStatus.current = match.status;
  }, [match?.status]);

  /** Tapping a face or a name at the table opens this person's menu. Stable, so the scoreboard need not be redrawn for it. */
  const pickPlayer = useCallback((p: Player) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === hostIdRef.current }), []);

  if (!match) return null;
  const myId = match.myUserId;
  const amSpectator = match.amSpectator;
  const isHost = match.hostId === myId;
  const vor = match.pack === 'vor' && !!match.vor;
  // A name the host has given cannot be given a Georgian ending, so it is said the way ვოროვსკოი says its names.
  const teams: TeamLook[] = vor ? vorTeams(match.vor!.teamNames)
    : TEAM.map((t, i) => { const name = match.settings.teamNames[i]!; return name === t.name ? t : { ...t, name, gen: name, erg: name }; });
  const custom = (t: number) => teams[t]!.gen === teams[t]!.name;
  /** The other team, with „აკრძალული!“ on: it reads the card and does not write while the turn runs. */
  const rival = !vor && match.settings.forbidden && !!match.turn && !amSpectator && match.myTeam !== null && match.myTeam !== match.turn.team;
  const accent = vor ? VOR.red : '#4d9fff';
  /** The refined table chrome (top-bar actions, seat button, waiting room) is Alias's; ვოროვსკოი keeps its own for now. */
  const kit = !vor;
  const offer = seatOffer({ amSpectator, amWaiting: match.amWaiting, status: match.status, dissolved: match.dissolved, seatsFree: match.seatsFree });
  /** A watcher asks for a seat: the table's own join (the lobby seats them, a running game puts them on the waiting list). */
  const takeSeat = async () => {
    if (seatBusy) return;
    setSeatBusy(true); setSeatError(null);
    useAliasStore.getState().clearError();
    await useAliasStore.getState().joinMatch(match.code, nickname);
    setSeatBusy(false);
    const e = useAliasStore.getState().error;
    if (e) { setSeatError(geError(e)); useAliasStore.getState().clearError(); }
  };
  const describer = match.turn ? match.players.find(p => p.userId === match.turn!.describerId) : undefined;
  const next = match.players.find(p => p.userId === match.nextDescriberId);
  const turnOf = (t: number) => custom(t) ? `რიგია: ${teams[t]!.name}` : `${teams[t]!.gen} რიგია`;

  const pickWatcher = (w: AliasPublicState['spectators'][number]) => {
    setShowWatchers(false);
    setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false });
  };

  /*
   * Minimized: still at the table, still on its voice, but the app is free. All that is left of the
   * game is this pill, at the top of every page (the app makes room for it — see MainApp); it holds
   * the clock, the microphone, and the way back. Sized in pixels and kept to one line, because the
   * app's "large text" mode would otherwise stretch it across half the screen and wrap it.
   */
  if (minimized) {
    return createPortal(
      <div className="fixed left-1/2 -translate-x-1/2 z-[330] flex items-center gap-1.5" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 4px)', width: 'max-content', maxWidth: '96vw' }}>
        <button onClick={() => setMinimized(false)} aria-label={vor ? 'ვოროვსკოი ალიასში დაბრუნება' : 'ალიასში დაბრუნება'}
          className="flex items-center rounded-full vmk-hit active:scale-95 transition-transform"
          style={{ height: 40, gap: 6, padding: '0 14px 0 12px', whiteSpace: 'nowrap', background: vor ? 'linear-gradient(135deg, rgba(143,29,36,0.97), rgba(40,10,14,0.97))' : 'linear-gradient(135deg, rgba(77,159,255,0.96), rgba(124,58,237,0.96))', boxShadow: vor ? '0 4px 16px rgba(192,39,45,0.45)' : '0 4px 16px rgba(77,159,255,0.4)', border: '1px solid rgba(255,255,255,0.25)' }}>
          {vor ? <VorStar size={18} /> : <span style={{ fontSize: 14, lineHeight: 1 }}>🗣</span>}
          <PillStatus wake={wakeToast} finished={match.status === 'finished'} waiting={match.status === 'waiting'} endsAt={match.turn?.endsAt ?? null} />
          <span className="font-display font-bold" style={{ fontSize: 12, lineHeight: 1, color: '#fff' }}>· დაბრუნება ›</span>
        </button>
        {livekitEnabled && !amSpectator && <PillMic />}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[500] flex flex-col select-none" style={{ background: vor ? VOR.ink : '#0a0a18' }} data-pack={match.pack}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top,0px)+10px)] pb-2 flex-shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-2.5">
          <DoorButton onClick={() => setShowExit(true)} />
          <span className={`items-center gap-1.5 text-[14px] font-display font-bold tracking-wide text-white ${kit ? 'hidden min-[400px]:flex' : 'flex'}`}>{vor ? <><VorStar size={22} /> <span className="whitespace-nowrap hidden min-[400px]:inline">ვოროვსკოი</span></> : '🗣 ალიასი'}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <AdminsHere ids={[...match.players.map(p => p.userId), ...match.spectators.map(w => w.userId)]} />
          <WatchReg count={match.spectators.length} onOpen={() => setShowWatchers(true)} />
          <DockSlot />
          {match.status === 'play' && vor && <span className="hidden min-[400px]:inline font-mono text-[12px] text-white/65">{match.settings.targetScore}-მდე</span>}
        </div>
      </div>

      {kit && <TakeSeatBar offer={offer} accent={accent} busy={seatBusy} error={seatError} onSeat={() => void takeSeat()} compact />}
      {!kit && amSpectator && match.status !== 'finished' && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-xl flex items-center gap-2 flex-shrink-0" style={{ background: 'rgba(77,159,255,0.08)', border: '1px solid rgba(77,159,255,0.3)' }}>
          <EyeIcon size={16} />
          <p className="font-mono text-[12px] text-white/70">უყურებ და უსმენ — შენი ხმა არავის ესმის</p>
        </div>
      )}

      {livekitEnabled && match.status !== 'finished' && <AliasVoiceBar spectator={amSpectator} />}

      <div className="flex-1 overflow-y-auto overflow-x-hidden" style={{ padding: vor ? '16px 16px 96px' : '12px 12px calc(env(safe-area-inset-bottom, 0px) + 20px)' }}>
        <div className="max-w-md mx-auto">

          {/* ══ LOBBY ══ */}
          {match.status === 'waiting' && vor && <VorLobby match={match} teams={teams} pickPlayer={pickPlayer} spectator={amSpectator} />}
          {match.status === 'waiting' && kit && (
            <AliasWaitingRoom match={match} teams={teams} amSpectator={amSpectator} isHost={isHost} error={error} onClearError={clearError} onPick={pickPlayer} onSwitchTeam={() => void switchTeam()} onStart={() => void startMatch()} />
          )}

          {/* ══ PLAY ══ */}
          {match.status === 'play' && (
            <div className="flex flex-col" style={{ gap: 12 }}>
              {vor && match.turn
                ? <VorScoreStrip teams={teams} scores={match.scores} activeTeam={match.activeTeam} endsAt={match.turn.endsAt} />
                : <ScoreHeader teams={teams} scores={match.scores} target={match.settings.targetScore} activeTeam={match.activeTeam} />}

              {/* Between turns — waiting for the next describer to start */}
              {!match.turn && vor && match.vor!.review && <VorReview match={match} teams={teams} />}
              {!match.turn && !(vor && match.vor!.review) && (
                <>
                  <div className="text-center rounded-2xl" data-testid="alias-next" style={{ padding: '14px 12px', background: teams[match.activeTeam]!.bg, border: `1px solid ${teams[match.activeTeam]!.border}` }}>
                    <p className="font-display font-black" style={{ fontSize: 20, lineHeight: 1.25, color: teams[match.activeTeam]!.color }}>{turnOf(match.activeTeam)}</p>
                    {match.nextDescriberId === myId ? (
                      <>
                        <p className="font-mono" style={{ fontSize: 13, lineHeight: 1.45, color: 'rgba(255,255,255,0.75)', margin: '6px 0 12px' }}>{vor ? 'შენ ხსნი მნიშვნელობას — შენი გუნდი გამოიცნობს' : 'შენ აღწერ სიტყვებს — შენი გუნდი გამოიცნობს'}</p>
                        <button onClick={() => { startTurn(); haptic('success'); }} data-testid="alias-start-turn" className="w-full rounded-2xl font-display font-black text-white motion-safe:active:scale-[0.98] motion-safe:transition-transform" style={{ minHeight: 60, fontSize: 19, background: `linear-gradient(135deg, ${teams[match.activeTeam]!.color}, ${vor ? '#7d1419' : '#7c3aed'})`, boxShadow: `0 6px 20px ${teams[match.activeTeam]!.color}40` }}>
                          დაწყება ▶
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center justify-center" style={{ gap: 8, marginTop: 8, minHeight: 34 }}>
                        {next && <PlayerAvatar pid={next.userId} name={next.nickname} avatar={next.avatar} avatarUrl={next.avatarUrl} frame={next.frame} size={32} />}
                        <p className="font-mono min-w-0 truncate" style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)' }}>{vor ? 'ხსნის' : 'აღწერს'}: <b className="font-display" style={{ fontSize: 16, color: '#fff' }}>{next ? <TableName userId={next.userId} name={next.nickname} /> : '…'}</b></p>
                      </div>
                    )}
                  </div>
                  {match.lastTurnLog && match.lastTurnLog.length > 0 && (
                    <div className="rounded-2xl text-center" style={{ padding: 12, background: 'var(--vm-surface-1, rgba(255,255,255,0.04))', border: '1px solid var(--vm-hairline, rgba(255,255,255,0.1))' }}>
                      <p className="font-mono" style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', marginBottom: 8 }}>
                        გასული რაუნდი · <span style={{ color: '#7fe0a0' }}>✓ {match.lastTurnLog.filter(l => l.got).length}</span> · <span style={{ color: '#ff8ca3' }}>✗ {match.lastTurnLog.filter(l => !l.got && !l.by).length}</span>
                        {match.lastTurnLog.some(l => l.by) && <> · <span style={{ color: '#ffb020' }}>⛔ {match.lastTurnLog.filter(l => l.by).length}</span></>}
                      </p>
                      <div className="flex flex-wrap gap-1.5 justify-center">
                        {match.lastTurnLog.map((l, i) => (
                          <span key={i} className="font-mono rounded-lg break-words max-w-full" style={{ fontSize: 12, padding: '3px 9px', color: l.got ? '#7fe0a0' : l.by ? '#ffb020' : '#ff8ca3', background: l.got ? 'rgba(63,174,90,0.14)' : l.by ? 'rgba(255,176,32,0.14)' : 'rgba(255,45,85,0.14)' }}>
                            {l.got ? '✓' : l.by ? '⛔' : '✗'} {l.word}{l.by ? ` · ${l.by}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Active turn */}
              {match.turn && (
                <>
                  {/* Who describes, the clock and the round so far. ვოროვსკოი has its own clock in the score strip. */}
                  {!vor && (
                    <div className="flex items-center rounded-2xl" style={{ gap: 10, padding: 8, background: teams[match.turn.team]!.bg, border: `1px solid ${teams[match.turn.team]!.border}` }}>
                      <TurnClock endsAt={match.turn.endsAt} total={match.settings.roundSeconds} />
                      <button type="button" data-testid="alias-describer" onClick={() => { if (describer) pickPlayer(describer); }} className="flex-1 min-w-0 flex items-center text-left" style={{ gap: 8, minHeight: 48 }}>
                        {describer && <PlayerAvatar pid={describer.userId} name={describer.nickname} avatar={describer.avatar} avatarUrl={describer.avatarUrl} frame={describer.frame} size={36} dim={!describer.connected} />}
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono" style={{ fontSize: 12, lineHeight: 1.3, color: teams[match.turn.team]!.color }}>{match.amDescriber ? 'შენ აღწერ' : 'აღწერს:'}</span>
                          <span className="block font-display font-bold truncate" style={{ fontSize: 16, lineHeight: 1.3, color: '#fff' }}><TableName userId={match.turn.describerId} name={match.turn.describerName} /></span>
                        </span>
                      </button>
                      <div className="flex-shrink-0 text-right font-display font-bold tabular-nums" style={{ fontSize: 15, lineHeight: 1.45, paddingRight: 4 }}>
                        <p aria-label={`სწორი: ${match.turn.correct}`} style={{ color: '#7fe0a0' }}>✓ {match.turn.correct}</p>
                        <p aria-label={`გამოტოვება: ${match.turn.skipped}`} style={{ color: '#ff8ca3' }}>→ {match.turn.skipped}</p>
                        {match.settings.forbidden && <p aria-label={`აკრძალული: ${match.turn.forbidden}`} style={{ color: '#ffb020' }}>⛔ {match.turn.forbidden}</p>}
                      </div>
                    </div>
                  )}

                  {vor ? (match.amDescriber
                    ? <VorExplainer vor={match.vor!} color={teams[match.turn.team]!.color} />
                    : <VorGuesser vor={match.vor!} teamColor={teams[match.turn.team]!.color} describerName={match.turn.describerName} myTeamPlays={match.myTeam === match.turn.team} spectator={amSpectator} />
                  ) : match.amDescriber ? (
                    <div className="text-center">
                      {/* A fixed height: the buttons stay where they are however long the next word is. */}
                      <div className="rounded-3xl flex flex-col items-center justify-center" style={{ height: 164, padding: '10px 12px', background: 'linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03))', border: `2px solid ${teams[match.turn.team]!.color}`, boxShadow: `0 8px 30px rgba(0,0,0,0.35), inset 0 0 36px ${teams[match.turn.team]!.color}1f` }}>
                        <p data-testid="alias-word" className="font-display font-black text-white break-words max-w-full" style={{ fontSize: wordSize(match.myWord), lineHeight: 1.15 }}>{match.myWord}</p>
                        {match.turn.lastForbidden
                          ? <p className="font-mono max-w-full truncate" data-testid="alias-called" style={{ fontSize: 13, lineHeight: 1.35, color: '#ffb020', marginTop: 10 }}>⛔ აკრძალული! {match.turn.lastForbidden.byName} · −1</p>
                          : <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.35, color: 'rgba(255,255,255,0.6)', marginTop: 10 }}>{match.settings.forbidden ? 'სიტყვა და მისი ფუძე არ თქვა!' : 'აღწერე — თავად სიტყვა არ თქვა!'}</p>}
                      </div>
                      <div className="grid grid-cols-2 gap-3" style={{ marginTop: 12 }}>
                        <button onClick={() => { mark(false); haptic('tap'); }} data-testid="alias-skip" className="min-w-0 flex flex-col items-center justify-center rounded-2xl font-display font-bold motion-safe:active:scale-[0.97] motion-safe:transition-transform" style={{ height: 84, gap: 4, background: 'rgba(255,45,85,0.14)', border: '1.5px solid rgba(255,45,85,0.55)', color: '#ff8ca3' }}>
                          <span aria-hidden style={{ fontSize: 26, lineHeight: 1 }}>→</span> <span style={{ fontSize: 15, lineHeight: 1.2 }}>{match.settings.skipPenalty ? 'გამოტოვება −1' : 'გამოტოვება'}</span>
                        </button>
                        <button onClick={() => { mark(true); SFX.voteConfirm(); haptic('success'); }} data-testid="alias-correct" className="min-w-0 flex flex-col items-center justify-center rounded-2xl font-display font-black motion-safe:active:scale-[0.97] motion-safe:transition-transform" style={{ height: 84, gap: 4, background: 'linear-gradient(135deg, #8be8ab, #4fc77d)', color: '#0b1a10', boxShadow: '0 6px 20px rgba(79,199,125,0.25)' }}>
                          <span aria-hidden style={{ fontSize: 28, lineHeight: 1 }}>✓</span> <span style={{ fontSize: 16, lineHeight: 1.2 }}>სწორი</span>
                        </button>
                      </div>
                    </div>
                  ) : rival && match.rivalWord ? (
                    <RivalCard word={match.rivalWord} cardNo={match.turn.cardNo} left={match.turn.forbiddenLeft} />
                  ) : (
                    <div className="text-center rounded-2xl" data-testid="alias-prompt" style={{ padding: '18px 12px', background: 'var(--vm-surface-1, rgba(255,255,255,0.04))', border: `1px ${match.myTeam === match.turn.team && !amSpectator ? `solid ${teams[match.turn.team]!.color}` : 'solid var(--vm-hairline, rgba(255,255,255,0.1))'}` }}>
                      {amSpectator
                        ? <p className="font-display font-bold" style={{ fontSize: 17, lineHeight: 1.35, color: 'rgba(255,255,255,0.85)' }}>🎧 უსმენ — გამოიცანი გონებაში</p>
                        : match.myTeam === match.turn.team
                          ? <p className="font-display font-black text-white" style={{ fontSize: 20, lineHeight: 1.35 }}>🎯 გამოიცანი! ხმამაღლა ან ჩატში</p>
                          : <p className="font-mono" style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>დაელოდე შენს რიგს…</p>}
                    </div>
                  )}

                  {/* Guess chat */}
                  <div>
                    <GuessChat teams={teams} />
                    {!match.amDescriber && !amSpectator && !rival && <GuessBox nickname={nickname} />}
                  </div>
                </>
              )}

              <TeamRosters teams={teams} players={match.players} hostId={match.hostId} myId={myId} onPick={pickPlayer}
                turnId={match.turn?.describerId ?? (vor && match.vor!.review ? null : match.nextDescriberId)} turnNow={!!match.turn}
                turnLabel={match.turn ? (vor ? 'ხსნის' : 'აღწერს') : 'რიგია'} />
            </div>
          )}

          {/* ══ FINISHED ══ */}
          {match.status === 'finished' && !match.dissolved && (
            <GameResults title={vor ? 'ვოროვსკოი ალიასი' : 'ალიასი'} accent={accent} mine={myId} isHost={isHost} spectator={amSpectator} onRematch={() => rematch()} onLobby={() => { void toLobbyTable('alias', match.id); }} onExit={() => leaveMatch()} shareTitle={vor ? 'ვოროვსკოი ალიასი · voidmafia.one' : 'ალიასი · voidmafia.one'} testId="alias-results"
              highlights={[{ icon: '🏆', label: custom(match.winner ?? 0) ? `${teams[match.winner ?? 0]!.name} — გამარჯვებული` : `${teams[match.winner ?? 0]!.erg} მოიგო`, who: `${fmtPts(match.scores[0])} : ${fmtPts(match.scores[1])}` }]}
              rows={match.players.map(p => ({ userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: match.winner === null || match.winner === p.team ? 1 : 2, extra: teams[p.team]!.name }))} />
          )}
          {match.status === 'finished' && match.dissolved && (
            <div className="text-center pt-10">
              <p className="text-5xl mb-3">{match.dissolved ? '🚪' : '🏆'}</p>
              {match.dissolved
                ? <p className="font-display font-bold text-xl mb-2 text-white">თამაში დასრულდა — მოთამაშემ დატოვა</p>
                : <p className="font-display font-bold text-2xl mb-2" style={{ color: teams[match.winner ?? 0]!.color }}>{teams[match.winner ?? 0]!.erg} მოიგო!</p>}
              <p className="font-mono text-[14px] text-white/70 mb-8">{fmtPts(match.scores[0])} : {fmtPts(match.scores[1])}</p>
              <div className="flex flex-col gap-2.5 items-stretch max-w-[280px] mx-auto">
                {isHost && <Button accent={accent} icon="refresh" onClick={() => rematch()}>თავიდან</Button>}
                <Button variant="secondary" icon="logout" onClick={() => leaveMatch()}>გასვლა</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <RoomGuide game={vor ? 'vor' : 'alias'} accent={accent} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="alias" accent={accent} matchId={match.id} meId={myId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} myTurn={match.turn?.describerId === myId} />
      {showWatchers && <WatchersSheet watchers={match.spectators} myId={myId} onPick={pickWatcher} onClose={() => setShowWatchers(false)} />}

      {(joinToast ?? watchToast) && (
        <div className="absolute left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-full flex items-center gap-2 pointer-events-none whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: 'rgba(14,12,26,0.96)', border: '1px solid rgba(77,159,255,0.5)', boxShadow: '0 6px 24px rgba(0,0,0,0.5)' }}>
          {!joinToast && <EyeIcon size={14} />}
          <span className="font-mono text-[12px] text-white">{joinToast ?? watchToast}</span>
        </div>
      )}

      {showExit && (
        <ExitMenu watching={amSpectator} onClose={() => setShowExit(false)}
          onStay={() => { setShowExit(false); setMinimized(true); }}
          onLeave={() => { setShowExit(false); leaveMatch(); }} />
      )}

      {menuFor && (
        <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)}
          viewer={{ id: myId, isHost, canModerate: match.canModerate, isPlayer: !amSpectator }} />
      )}

      <ForbiddenToast call={match.turn?.lastForbidden ?? null} turn={match.turn?.endsAt ?? 0} />

      {wakeToast && (
        <div className="absolute left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full flex items-center gap-2 pointer-events-none whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: 'rgba(14,12,26,0.97)', border: '1px solid rgba(245,197,66,0.6)', boxShadow: '0 6px 26px rgba(0,0,0,0.55)' }}>
          <span className="font-display font-bold text-[13px]" style={{ color: '#f5c542' }}>{wakeToast}</span>
        </div>
      )}

      {/* The profile opens above the table: the app's own profile card sits beneath this overlay otherwise. */}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </div>,
    document.body,
  );
}
