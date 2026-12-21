import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { TableName, AdminsHere } from '@/components/ui/tableUi';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useAliasStore } from '@/store/aliasStore';
import { useLiveKitGate, useLivekitRoomJoin, useLivekitState } from '@/hooks/useLivekitVoice';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import type { AliasPublicState } from '@/types/alias';
import { EyeIcon } from './EyeIcon';
import { CrownIcon, DoorIcon } from './icons';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerMenu, type MenuTarget } from './PlayerMenu';
import { VOR, VorStar, VorScoreStrip, VorExplainer, VorGuesser, VorReview, VorLobby, vorTeams } from './vorUi';
import { fmtPts, type TeamLook } from './vorFormat';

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
 * word at the sixteen letters that still fit.
 */
const wordSize = (word: string | null): number => {
  const longest = Math.max(1, ...(word ?? '').split(/[ -]/).map(part => part.length));
  return Math.min(36, Math.floor(292 / (longest * 0.8)));
};

/** The big countdown of a turn. */
const TurnClock = memo(function TurnClock({ endsAt }: { endsAt: number }) {
  const secs = useSecondsLeft(endsAt);
  return <span className="font-display font-bold text-3xl" style={{ color: secs <= 10 ? '#ff5d6c' : '#fff' }}>⏱ {secs}წმ</span>;
});

/** What the pill at the top of the app says: a toast, the clock, or where the table is. */
function PillStatus({ wake, finished, waiting, endsAt }: { wake: string | null; finished: boolean; waiting: boolean; endsAt: number | null }) {
  const secs = useSecondsLeft(endsAt);
  const text = wake ?? (finished ? 'დასრულდა' : endsAt ? `⏱ ${secs}წმ` : waiting ? 'ლობი' : 'თამაში');
  return <span className="font-mono" style={{ fontSize: 11, lineHeight: 1, color: 'rgba(255,255,255,0.95)' }}>{text}</span>;
}

/** The microphone beside the pill — the one thing in it that follows the voice. */
function PillMic() {
  const lk = useLivekitState();
  return (
    <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი"
      className="rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40"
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
      <LiveKitVoiceBarView voice={voice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" />
    </div>
  );
});

/**
 * Both teams with their scores and faces; a face opens that person's menu. It is its own component (declared
 * here, not inside the table) and redraws only when what it shows changes, so a tap on a face is never aimed
 * at something that is rebuilt a moment later.
 */
const Scoreboard = memo(function Scoreboard({ players, scores, activeTeam, playing, describerId, hostId, onPick, teams }: {
  players: Player[]; scores: AliasPublicState['scores']; activeTeam: number; playing: boolean; describerId: string | undefined; hostId: string; onPick: (p: Player) => void; teams: TeamLook[];
}) {
  const TEAM = teams;
  return (
    <div className="flex gap-2 justify-center">
      {[0, 1].map(t => (
        <div key={t} className="flex-1 rounded-xl px-3 py-2 text-center" style={{ background: TEAM[t]!.bg, border: `1px solid ${activeTeam === t && playing ? TEAM[t]!.color : 'transparent'}` }}>
          <p className="font-mono text-[11px] truncate" style={{ color: TEAM[t]!.color }}>{TEAM[t]!.name}</p>
          <p className="font-display font-bold text-2xl" style={{ color: TEAM[t]!.color }}>{fmtPts(scores[t]!)}</p>
          <div className="flex flex-wrap justify-center gap-1 mt-1.5">
            {players.filter(p => p.team === t).map(p => (
              <button key={p.userId} onClick={() => onPick(p)} aria-label={p.nickname} className="relative active:scale-90 transition-transform"
                style={{ outline: describerId === p.userId ? `2px solid ${TEAM[t]!.color}` : 'none', borderRadius: '50%' }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} dim={!p.connected} />
                {p.userId === hostId && <span className="absolute -top-1 -right-1"><CrownIcon size={11} /></span>}
              </button>
            ))}
          </div>
        </div>
      ))}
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
        <p key={i} className="font-mono text-[13px]"><span style={{ color: teams[g.team]!.color }}><TableName userId={players?.find(q => q.nickname === g.nickname)?.userId} name={g.nickname} />:</span> <span className="text-white/70">{g.text}</span></p>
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
        className="flex-1 px-3 py-2 rounded-xl font-mono text-[14px] text-white bg-white/5 border border-white/10 outline-none focus:border-neon-cyan/40" />
      <button onClick={submit} className="px-4 rounded-xl font-mono text-neon-cyan" style={{ border: '1px solid rgba(0,229,255,0.35)' }}>➤</button>
    </div>
  );
});

/** Who is watching this table. Opened from the eye in the top bar; tap a name for the menu. */
function WatchersSheet({ watchers, myId, onPick, onClose }: {
  watchers: AliasPublicState['spectators']; myId: string; onPick: (w: AliasPublicState['spectators'][number]) => void; onClose: () => void;
}) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.8)' }} onClick={onClose}>
      <div className="w-full max-w-xs rounded-2xl p-5" style={{ background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(77,159,255,0.35)' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <EyeIcon size={20} />
          <p className="font-display font-bold text-white text-base flex-1">უყურებენ · {watchers.length}</p>
          <button onClick={onClose} aria-label="დახურვა" className="w-7 h-7 rounded-full flex items-center justify-center text-white/50 text-sm" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>✕</button>
        </div>
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {watchers.map(w => (
            <button key={w.userId} onClick={() => onPick(w)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,255,255,0.04)' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={28} />
              <span className="font-mono text-[13px] text-white/85 truncate flex-1"><TableName userId={w.userId} name={w.nickname} /></span>
              {w.userId === myId && <span className="font-mono text-[11px] text-neon-cyan">შენ</span>}
            </button>
          ))}
        </div>
        <p className="font-mono text-[11px] text-white/35 mt-3 text-center">უყურებენ და უსმენენ — თქვენ მათ ვერ გაიგებთ</p>
      </div>
    </div>
  );
}

/**
 * Back, from the top-left corner: it does not mean leaving. Stay in the room — the voice goes on and
 * the table is one tap away from anywhere in the app — or really go.
 */
function ExitMenu({ watching, onStay, onLeave, onClose }: { watching: boolean; onStay: () => void; onLeave: () => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.82)' }} onClick={onClose}>
      <div className="w-full max-w-xs rounded-2xl p-5" style={{ background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(77,159,255,0.35)' }} onClick={e => e.stopPropagation()}>
        <p className="font-display font-bold text-white text-base mb-3 text-center">სად მიდიხარ?</p>
        <button onClick={onStay} className="w-full text-left rounded-xl p-3.5 mb-2.5 active:scale-[0.98] transition-transform" style={{ background: 'linear-gradient(135deg, rgba(77,159,255,0.22), rgba(124,58,237,0.2))', border: '1px solid rgba(77,159,255,0.5)' }}>
          <p className="font-display font-bold text-white text-[15px]">🏠 მთავარი გვერდი</p>
          <p className="font-mono text-[11.5px] text-white/60 mt-1 leading-snug">
            {watching ? 'ოთახში რჩები — ხმა გრძელდება, აპს ათვალიერებ. ზედა ღილაკით დაბრუნდები.' : 'ოთახში რჩები — გესმით ერთმანეთის და ისაუბრებ, აპს კი ათვალიერებ. ზედა ღილაკით დაბრუნდები.'}
          </p>
        </button>
        <button onClick={onLeave} className="w-full text-left rounded-xl p-3.5 active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,45,85,0.1)', border: '1px solid rgba(255,93,108,0.45)' }}>
          <p className="font-display font-bold text-[15px]" style={{ color: '#ff8ca3' }}>🚪 გასვლა</p>
          <p className="font-mono text-[11.5px] text-white/55 mt-1 leading-snug">გახვალ ოთახიდან — არც შენ გესმის, არც შენ გისმენენ. თამაში სხვებისთვის გრძელდება.</p>
        </button>
        <button onClick={onClose} className="w-full mt-3 py-2 font-mono text-[12px] text-white/40">გაუქმება</button>
      </div>
    </div>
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
  const teams: TeamLook[] = vor ? vorTeams(match.vor!.teamNames) : TEAM;
  const accent = vor ? VOR.red : '#4d9fff';
  const turnOf = (t: number) => vor ? `რიგია: ${teams[t]!.name}` : `${teams[t]!.gen} რიგია`;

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
          className="flex items-center rounded-full active:scale-95 transition-transform"
          style={{ height: 32, gap: 6, padding: '0 12px 0 10px', whiteSpace: 'nowrap', background: vor ? 'linear-gradient(135deg, rgba(143,29,36,0.97), rgba(40,10,14,0.97))' : 'linear-gradient(135deg, rgba(77,159,255,0.96), rgba(124,58,237,0.96))', boxShadow: vor ? '0 4px 16px rgba(192,39,45,0.45)' : '0 4px 16px rgba(77,159,255,0.4)', border: '1px solid rgba(255,255,255,0.25)' }}>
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
          <button onClick={() => setShowExit(true)} aria-label="უკან"
            className="flex items-center gap-1.5 pl-2 pr-3 h-8 rounded-full text-white/80 active:scale-95 transition-transform"
            style={{ border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.05)' }}>
            <DoorIcon size={17} />
            <span className="font-mono text-[12px]">უკან</span>
          </button>
          <span className="flex items-center gap-1.5 text-[14px] font-display font-bold tracking-wide text-white">{vor ? <><VorStar size={22} /> <span className="whitespace-nowrap">ვოროვსკოი</span></> : '🗣 ალიასი'}</span>
        </div>
        <div className="flex items-center gap-2">
          <AdminsHere ids={[...match.players.map(p => p.userId), ...match.spectators.map(w => w.userId)]} />
          {match.spectators.length > 0 && (
            <button onClick={() => setShowWatchers(true)} aria-label={`მაყურებლები: ${match.spectators.length}`}
              className="flex items-center gap-1.5 px-2.5 h-8 rounded-full active:scale-95 transition-transform"
              style={{ background: 'rgba(77,159,255,0.12)', border: '1px solid rgba(77,159,255,0.4)' }}>
              <EyeIcon size={15} />
              <span className="font-mono text-[12px] text-white">{match.spectators.length}</span>
            </button>
          )}
          {match.status === 'play' && <span className="font-mono text-[12px] text-white/40">{match.settings.targetScore}-მდე</span>}
        </div>
      </div>

      {amSpectator && match.status !== 'finished' && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-xl flex items-center gap-2 flex-shrink-0" style={{ background: 'rgba(77,159,255,0.08)', border: '1px solid rgba(77,159,255,0.3)' }}>
          <EyeIcon size={16} />
          <p className="font-mono text-[12px] text-white/70">უყურებ და უსმენ — შენი ხმა არავის ესმის</p>
        </div>
      )}

      {livekitEnabled && match.status !== 'finished' && <AliasVoiceBar spectator={amSpectator} />}

      <div className="flex-1 overflow-y-auto p-4" style={vor ? { paddingBottom: 96 } : undefined}>
        <div className="max-w-md mx-auto">

          {/* ══ LOBBY ══ */}
          {match.status === 'waiting' && vor && <VorLobby match={match} teams={teams} pickPlayer={pickPlayer} spectator={amSpectator} />}
          {match.status === 'waiting' && !vor && (
            <div className="pt-2">
              <p className="text-center text-4xl mb-2">🗣</p>
              <p className="text-center font-mono text-[12px] text-white/40 mb-1">გაუზიარე კოდი მეგობრებს</p>
              <button onClick={() => { try { navigator.clipboard?.writeText(match.code); } catch { /* ignore */ } }}
                className="font-mono font-bold text-3xl tracking-[0.3em] text-neon-cyan mb-4 mx-auto block">{match.code}</button>
              {/* A code only reaches whoever is already listening. */}
              {!amSpectator && <div className="flex justify-center mb-4"><GameInviteButton game="alias" code={match.code} /></div>}

              <div className="flex gap-2 mb-4">
                {[0, 1].map(t => (
                  <div key={t} className="flex-1 rounded-xl p-3" style={{ background: teams[t]!.bg, border: `1px solid ${teams[t]!.border}` }}>
                    <p className="font-display font-bold text-sm mb-2 text-center" style={{ color: teams[t]!.color }}>{teams[t]!.name}</p>
                    <div className="space-y-1">
                      {match.players.filter(p => p.team === t).map(p => (
                        <button key={p.userId} onClick={() => pickPlayer(p)} className="w-full flex items-center justify-center gap-2 py-1 rounded-lg active:scale-[0.98] transition-transform">
                          <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} dim={!p.connected} />
                          <span className="font-mono text-[13px] text-white/85 truncate"><TableName userId={p.userId} name={p.nickname} /></span>
                          {p.userId === match.hostId && <CrownIcon size={14} />}
                          {p.userId === myId && <span aria-label="შენ" style={{ width: 6, height: 6, borderRadius: '50%', background: '#00e5ff', flexShrink: 0 }} />}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {!amSpectator && (
                <button onClick={() => switchTeam()} className="w-full py-2.5 rounded-xl font-mono text-[13px] text-white/60 mb-2" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>
                  🔄 გუნდის შეცვლა
                </button>
              )}
              <p className="text-center font-mono text-[12px] text-white/35 mb-4">{match.players.length}/{match.maxPlayers} · {match.settings.roundSeconds}წმ რაუნდი</p>

              {isHost ? (
                <button onClick={() => startMatch()}
                  disabled={match.players.filter(p => p.team === 0).length < 1 || match.players.filter(p => p.team === 1).length < 1}
                  className="w-full py-3 rounded-xl font-display font-bold text-sm text-white disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg,#4d9fff,#7c3aed)' }}>
                  თამაშის დაწყება
                </button>
              ) : (
                <p className="text-center font-mono text-[13px] text-white/40">{amSpectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ჰოსტს ელოდები…'}</p>
              )}
              {error && <p className="mt-3 text-center font-mono text-[12px] text-neon-red" onClick={clearError}>{error}</p>}
            </div>
          )}

          {/* ══ PLAY ══ */}
          {match.status === 'play' && (
            <div className="pt-1">
              <div className="mb-4">
                {vor && match.turn ? <VorScoreStrip teams={teams} scores={match.scores} activeTeam={match.activeTeam} endsAt={match.turn.endsAt} /> : <Scoreboard players={match.players} scores={match.scores} activeTeam={match.activeTeam} playing describerId={match.turn?.describerId} hostId={match.hostId} onPick={pickPlayer} teams={teams} />}
              </div>

              {/* Between turns — waiting for the next describer to start */}
              {!match.turn && vor && match.vor!.review && <VorReview match={match} teams={teams} />}
              {!match.turn && !(vor && match.vor!.review) && (
                <div className="text-center pt-6">
                  {match.lastTurnLog && match.lastTurnLog.length > 0 && (
                    <div className="mb-6 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                      <p className="font-mono text-[11px] text-white/30 mb-1.5">გასული რაუნდი</p>
                      <div className="flex flex-wrap gap-1.5 justify-center">
                        {match.lastTurnLog.map((l, i) => (
                          <span key={i} className="font-mono text-[12px] px-2 py-0.5 rounded" style={{ color: l.got ? '#7fe0a0' : '#ff8ca3', background: l.got ? 'rgba(63,174,90,0.12)' : 'rgba(255,45,85,0.12)' }}>
                            {l.got ? '✓' : '✗'} {l.word}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="font-display font-bold text-lg mb-1" style={{ color: teams[match.activeTeam]!.color }}>{turnOf(match.activeTeam)}</p>
                  {match.nextDescriberId === myId ? (
                    <>
                      <p className="font-mono text-[13px] text-white/50 mb-6">{vor ? 'შენ ხსნი მნიშვნელობას — შენი გუნდი გამოიცნობს' : 'შენ აღწერ სიტყვებს — შენი გუნდი გამოიცნობს'}</p>
                      <button onClick={() => { startTurn(); haptic('success'); }} data-testid="alias-start-turn" className="px-10 py-4 rounded-2xl font-display font-bold text-lg text-white" style={{ background: `linear-gradient(135deg, ${teams[match.activeTeam]!.color}, ${vor ? '#7d1419' : '#7c3aed'})` }}>
                        დაწყება ▶
                      </button>
                    </>
                  ) : (
                    <p className="font-mono text-[14px] text-white/50 mt-4">{vor ? 'ხსნის' : 'აღწერს'}: <b style={{ color: teams[match.activeTeam]!.color }}>{(() => { const d = match.players.find(p => p.userId === match.nextDescriberId); return d ? <TableName userId={d.userId} name={d.nickname} /> : '…'; })()}</b></p>
                  )}
                </div>
              )}

              {/* Active turn */}
              {match.turn && (
                <>
                  {/* Timer */}
                  {!vor && <div className="text-center mb-4"><TurnClock endsAt={match.turn.endsAt} /></div>}

                  {vor ? (match.amDescriber
                    ? <VorExplainer vor={match.vor!} color={teams[match.turn.team]!.color} />
                    : <VorGuesser vor={match.vor!} teamColor={teams[match.turn.team]!.color} describerName={match.turn.describerName} myTeamPlays={match.myTeam === match.turn.team} spectator={amSpectator} />
                  ) : match.amDescriber ? (
                    <div className="text-center">
                      <p className="font-mono text-[12px] text-white/40 mb-3">აღწერე ეს სიტყვა (თავად სიტყვა არ თქვა!):</p>
                      <div className="rounded-2xl py-10 px-4 mb-6" style={{ background: 'rgba(255,255,255,0.05)', border: `2px solid ${teams[match.turn.team]!.color}66` }}>
                        <p className="font-display font-bold text-white break-words" style={{ fontSize: wordSize(match.myWord), lineHeight: 1.15 }}>{match.myWord}</p>
                      </div>
                      <div className="flex gap-3">
                        <button onClick={() => { mark(false); haptic('tap'); }} className="flex-1 py-5 rounded-2xl font-display font-bold text-lg" style={{ background: 'rgba(255,45,85,0.14)', border: '1px solid rgba(255,45,85,0.5)', color: '#ff8ca3' }}>
                          → გამოტოვება
                        </button>
                        <button onClick={() => { mark(true); SFX.voteConfirm(); haptic('success'); }} className="flex-1 py-5 rounded-2xl font-display font-bold text-lg" style={{ background: 'rgba(63,174,90,0.18)', border: '1px solid rgba(63,174,90,0.6)', color: '#7fe0a0' }}>
                          ✓ სწორი
                        </button>
                      </div>
                      <p className="font-mono text-[12px] text-white/30 mt-4">სწორი: {match.turn.correct} · გამოტოვება: {match.turn.skipped}</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="font-mono text-[13px] text-white/50 mb-1">აღწერს: <b style={{ color: teams[match.turn.team]!.color }}>{match.turn.describerName}</b></p>
                      {amSpectator
                        ? <p className="font-display font-bold text-lg text-white/80 mb-4">🎧 უსმენ — გამოიცანი გონებაში</p>
                        : match.myTeam === match.turn.team
                          ? <p className="font-display font-bold text-xl text-white mb-4">🎯 გამოიცანი! ხმამაღლა ან ჩატში</p>
                          : <p className="font-mono text-[13px] text-white/40 mb-4">დაელოდე შენს რიგს…</p>}
                      <p className="font-mono text-[12px] text-white/30">სწორი: {match.turn.correct}</p>
                    </div>
                  )}

                  {/* Guess chat */}
                  <div className="mt-6">
                    <GuessChat teams={teams} />
                    {!match.amDescriber && !amSpectator && <GuessBox nickname={nickname} />}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ══ FINISHED ══ */}
          {match.status === 'finished' && !match.dissolved && (
            <GameResults title={vor ? 'ვოროვსკოი ალიასი' : 'ალიასი'} accent={accent} mine={myId} isHost={isHost} spectator={amSpectator} onRematch={() => rematch()} onLobby={() => { void toLobbyTable('alias', match.id); }} onExit={() => leaveMatch()} shareTitle={vor ? 'ვოროვსკოი ალიასი · voidmafia.one' : 'ალიასი · voidmafia.one'} testId="alias-results"
              highlights={[{ icon: '🏆', label: vor ? `${teams[match.winner ?? 0]!.name} — გამარჯვებული` : `${teams[match.winner ?? 0]!.erg} მოიგო`, who: `${fmtPts(match.scores[0])} : ${fmtPts(match.scores[1])}` }]}
              rows={match.players.map(p => ({ userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: match.winner === null || match.winner === p.team ? 1 : 2, extra: teams[p.team]!.erg }))} />
          )}
          {match.status === 'finished' && match.dissolved && (
            <div className="text-center pt-10">
              <p className="text-5xl mb-3">{match.dissolved ? '🚪' : '🏆'}</p>
              {match.dissolved
                ? <p className="font-display font-bold text-xl mb-2 text-white">თამაში დასრულდა — მოთამაშემ დატოვა</p>
                : <p className="font-display font-bold text-2xl mb-2" style={{ color: teams[match.winner ?? 0]!.color }}>{teams[match.winner ?? 0]!.erg} მოიგო!</p>}
              <p className="font-mono text-[14px] text-white/50 mb-8">{fmtPts(match.scores[0])} : {fmtPts(match.scores[1])}</p>
              <div className="flex flex-col gap-2.5 items-stretch max-w-[280px] mx-auto">
                {isHost && <button onClick={() => rematch()} className="py-3 rounded-xl font-display font-bold text-sm text-white" style={{ background: 'linear-gradient(135deg,#4d9fff,#7c3aed)' }}>თავიდან</button>}
                <button onClick={() => leaveMatch()} className="py-3 rounded-xl font-mono text-sm text-white/50" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>გასვლა</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <RoomGuide game={vor ? 'vor' : 'alias'} accent={accent} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="alias" accent={accent} matchId={match.id} meId={myId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} myTurn={match.turn?.describerId === myId} />
      {showWatchers && <WatchersSheet watchers={match.spectators} myId={myId} onPick={pickWatcher} onClose={() => setShowWatchers(false)} />}

      {watchToast && (
        <div className="absolute left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-full flex items-center gap-2 pointer-events-none whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: 'rgba(14,12,26,0.96)', border: '1px solid rgba(77,159,255,0.5)', boxShadow: '0 6px 24px rgba(0,0,0,0.5)' }}>
          <EyeIcon size={14} />
          <span className="font-mono text-[12px] text-white">{watchToast}</span>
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
