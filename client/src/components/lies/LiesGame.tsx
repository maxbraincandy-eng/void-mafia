import { useEffect, useRef, useState } from 'react';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useLiesStore } from '@/store/liesStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { VoiceDisguiseButton } from '@/components/game/VoiceDisguiseButton';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { Countdown, WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName, TableNameList, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { LiesPublicState } from '@/types/lies';

/**
 * ტყუილების ოსტატი (Master of Lies) — social bluffing overlay. The game shows a
 * trivia prompt with a blank; everyone writes a fake answer, then hunts for the
 * real one among the lies. Score for finding the truth and for fooling others.
 * Prop-less full-screen overlay reading the store (like SpyfallGame/UnoGame).
 */

const ACCENT = '#a855f7';
const TONE = toneOf(ACCENT);

type Player = LiesPublicState['players'][number];

function fmtTime(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function LiesGame() {
  const profile = useAuthStore(s => s.profile);
  // Only what this screen draws is followed (the whole store would redraw it on every unrelated change); the actions never change.
  const match = useLiesStore(s => s.match);
  const minimized = useLiesStore(s => s.minimized);
  const nudgedBy = useLiesStore(s => s.nudgedBy);
  const error = useLiesStore(s => s.error);
  const { setMinimized, nudge, kick, transferHost, leaveMatch, startMatch, submitBluff, clearRejected, guess, nextRound, rematch, clearError } = useLiesStore.getState();

  const [showExit, setShowExit] = useState(false);
  const [showWatchers, setShowWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const prevStatus = useRef<string>('');
  const prevRound = useRef<number>(0);


  /*
   * Voice, on the same footing as mafia and spyfall.
   *
   * A bluffing game is played by talking: the whole skill is selling a lie out
   * loud and hearing the hesitation in somebody else's answer, and reading that
   * off typed text is a different, much duller game. One LiveKit room per
   * match, joined for as long as the match is live.
   */
  const { enabled: livekitEnabled } = useLiveKitGate();
  const lkVoice = useLivekitRoomVoice({
    roomId: match?.id ? `lies_${match.id}` : null,
    identity: profile?.id ?? null,
    active: livekitEnabled && !!match?.id && match?.status !== 'finished',
    // A watcher hears the table and is never heard: the microphone stays locked, and the server issues them a
    // token that cannot publish at all (see liesVoiceRights).
    listenOnly: !!match?.amSpectator,
  });

  // "Somebody woke you up" and "somebody sat down to watch" — said over the table.
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: match?.spectators, myUserId: match?.myUserId, active: !!match });

  // SFX + per-phase resets on transitions
  useEffect(() => {
    if (!match) return;
    if (match.status === 'writing' && prevStatus.current !== 'writing') { SFX.gameStart?.(); haptic('success'); setDraft(''); }
    if (match.status === 'guessing' && prevStatus.current === 'writing') { SFX.voteStart?.(); haptic('heavy'); }
    if (match.status === 'reveal' && prevStatus.current === 'guessing') { SFX.gameOver?.(); haptic('success'); }
    if (match.status === 'finished' && prevStatus.current && prevStatus.current !== 'finished') SFX.gameOver?.();
    prevStatus.current = match.status;
    prevRound.current = match.round;
  }, [match?.status, match?.round]);

  if (!match) return null;

  const me = match.players.find(p => p.userId === match.myUserId) ?? null;
  const amSpectator = match.amSpectator;
  const isHost = match.hostId === match.myUserId;
  const sorted = [...match.players].sort((a, b) => b.score - a.score);
  const departed = [...(match.departed ?? [])].sort((a, b) => b.score - a.score);
  const live = match.status === 'writing' || match.status === 'guessing' || match.status === 'reveal';
  // The host moves the table on from the reveal — or, while the host's phone is away, anybody who is there.
  const hostAway = !match.players.find(p => p.userId === match.hostId)?.connected;
  const canAdvance = !!me && (isHost || (hostAway && me.connected));

  /*
   * Put aside: still at the table and on its voice, the app free. All that is left of the game is the strip at
   * the top of every page (the hooks above stay alive, so the voice does too).
   */
  if (minimized) {
    const phase = (secLeft: number) => match.status === 'waiting' ? `ლობი · ${match.players.length}/${match.maxPlayers}`
      : match.status === 'writing' ? `✍️ ${fmtTime(secLeft)}`
      : match.status === 'guessing' ? `🕵️ ${fmtTime(secLeft)}`
      : match.status === 'reveal' ? 'პასუხი' : 'დასრულდა';
    return (
      <RoomPill icon="🎭" status={<Countdown endsAt={match.endsAt}>{secLeft => wakeToast ?? phase(secLeft)}</Countdown>} tone={TONE} label="ტყუილების ოსტატში დაბრუნება"
        mic={livekitEnabled && !amSpectator ? { on: lkVoice.micEnabled, enabled: lkVoice.connected && !lkVoice.dead && !lkVoice.forceMuted, toggle: lkVoice.toggleMic } : null}
        onReturn={() => setMinimized(false)} />
    );
  }

  /** Tapping a face or a name at the table opens this person's menu. */
  const pickPlayer = (p: Player) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === match.hostId });
  const pickWatcher = (w: Watcher) => {
    setShowWatchers(false);
    setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false });
  };
  /** Somebody who has left is no longer at the table: there is nothing to do with them but look. */
  const pickDeparted = (userId: string) => setProfileId(userId);

  // Leaving a game that would then be one player short: say so before they go.
  const leaveHint = !amSpectator && live && match.players.filter(p => p.connected).length <= 2
    ? 'გახვალ ოთახიდან — ორზე ნაკლები მოთამაშე დარჩება და თამაში ყველასთვის დასრულდება.'
    : undefined;

  /** Who is in this round, and who is done — the same strip for players and watchers. */
  const doneStrip = (
    <div className="flex flex-wrap justify-center mb-4" style={{ gap: 8 }}>
      {match.players.map(p => (
        <button key={p.userId} onClick={() => pickPlayer(p)} aria-label={p.nickname} className="relative active:scale-90 transition-transform">
          <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={30} dim={!p.connected} />
          {p.userId === match.hostId && <span className="absolute" style={{ top: -4, right: -4 }}><CrownIcon size={11} /></span>}
          {p.done && <span className="absolute flex items-center justify-center rounded-full" style={{ bottom: -3, right: -3, width: 14, height: 14, fontSize: 9, background: '#22c55e', color: '#fff' }}>✓</span>}
        </button>
      ))}
    </div>
  );

  /** A scoreboard line: a player, tappable; or somebody who left, dimmed. */
  const scoreRow = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; score: number }, rank: string, opts: { gone?: boolean; win?: boolean; big?: boolean }) => (
    <button key={p.userId} onClick={() => (opts.gone ? pickDeparted(p.userId) : pickPlayer(p as Player))}
      className={`w-full flex items-center gap-3 px-3 ${opts.big ? 'py-2.5 rounded-xl' : 'py-1.5 rounded-lg'} text-left active:scale-[0.98] transition-transform`}
      style={{
        background: opts.win ? `${ACCENT}18` : 'rgba(255,255,255,0.03)',
        border: opts.big ? (opts.win ? `1px solid ${ACCENT}66` : '1px solid rgba(255,255,255,0.06)') : 'none',
        opacity: opts.gone ? 0.45 : 1,
      }}>
      <span className="font-mono text-[12px] w-6" style={{ color: rank === '1' || rank === '🥇' ? ACCENT : 'rgba(255,255,255,0.3)' }}>{rank}</span>
      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={opts.big ? 26 : 22} dim={opts.gone} />
      <span className={`flex-1 font-mono ${opts.big ? 'text-[13px]' : 'text-[12px]'} text-white truncate`}><TableName userId={p.userId} name={p.nickname} /></span>
      {!opts.gone && p.userId === match.hostId && <CrownIcon size={13} />}
      {opts.gone && <span className="font-mono text-[10px] text-white/50">გავიდა</span>}
      <span className={`font-mono ${opts.big ? 'text-[15px]' : 'text-[13px]'} font-bold`} style={{ color: ACCENT }}>{p.score}</span>
    </button>
  );

  const sendBluff = async () => {
    const text = draft.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    const res = await submitBluff(text);
    setSubmitting(false);
    if (res === 'rejected_truth') { haptic('error'); }
    else if (res === 'ok') { SFX.click?.(); haptic('selection'); setDraft(''); }
  };

  const retryBluff = () => { clearRejected(); setDraft(''); };

  return createPortal(
    <motion.div className="fixed inset-0 z-[540] flex flex-col select-none"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ background: 'radial-gradient(ellipse 90% 55% at 50% -5%, #241145 0%, #0a0714 62%)', fontFamily: '"Space Grotesk", system-ui, sans-serif' }}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>

      {/* Top bar */}
      <div className="flex-shrink-0 px-4 pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-2.5" style={{ borderBottom: `1px solid ${ACCENT}22` }}>
        <div className="flex items-center justify-between gap-2">
          <DoorButton onClick={() => setShowExit(true)} />
          <div className="min-w-0 flex-1">
            <p className="font-display font-black text-white leading-none truncate" style={{ fontSize: 15 }}>ტყუილების ოსტატი 🎭</p>
            <p className="font-mono text-[10px] mt-1 truncate" style={{ color: 'rgba(255,255,255,0.4)' }}>
              კოდი <span style={{ color: ACCENT, letterSpacing: 2 }}>{match.code}</span>
              {match.status !== 'waiting' && match.status !== 'finished' && <> · რაუნდი {match.round}/{match.settings.rounds}</>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <WatchBadge count={match.spectators.length} ids={[...match.players.map(p => p.userId), ...match.spectators.map(w => w.userId)]} onClick={() => setShowWatchers(true)} accent={ACCENT} />
            {(match.status === 'writing' || match.status === 'guessing') && (
              <Countdown endsAt={match.endsAt}>{secLeft => (
                <span className="font-mono text-[13px] px-2.5 py-1 rounded-lg whitespace-nowrap" style={{ color: secLeft <= 10 ? '#ff6b6b' : '#fff', background: 'rgba(255,255,255,0.06)', fontVariantNumeric: 'tabular-nums' }}>
                  ⏱ {fmtTime(secLeft)}
                </span>
              )}</Countdown>
            )}
          </div>
        </div>
      </div>

      {amSpectator && match.status !== 'finished' && <SpectatorBanner accent={ACCENT} />}

      {/* Voice — the bar, and the verified voice changer beside it. A watcher only listens, so no changer. */}
      {livekitEnabled && match.status !== 'finished' && (
        <div className="px-3 pt-2 flex-shrink-0 flex flex-col gap-2">
          <LiveKitVoiceBarView voice={lkVoice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" />
          {!amSpectator && <div className="flex flex-col items-start"><VoiceDisguiseButton /></div>}
        </div>
      )}

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        <div className="max-w-xl mx-auto">
          <AnimatePresence mode="wait">

            {/* ── WAITING / LOBBY ──────────────────────────────────────── */}
            {match.status === 'waiting' && (
              <motion.div key="wait" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="rounded-2xl p-4 mb-4" style={{ background: `${ACCENT}0d`, border: `1px solid ${ACCENT}33` }}>
                  <p className="text-[13px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.78)' }}>
                    სისტემა გაჩვენებთ კითხვას გამოტოვებული პასუხით. თითოეული თქვენგანი წერს <b style={{ color: ACCENT }}>ყალბ პასუხს</b> — ტყუილს, რომ სხვები მოატყუოს.
                    შემდეგ ყველა ეძებს <b style={{ color: '#7fe0a0' }}>ნამდვილ პასუხს</b> ტყუილებს შორის.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]" style={{ color: 'rgba(255,255,255,0.5)' }}>
                    <span>🎯 ნამდვილის პოვნა: <b style={{ color: '#7fe0a0' }}>+1000</b></span>
                    <span>😈 ვინც შენს ტყუილს აირჩევს: <b style={{ color: ACCENT }}>+500</b></span>
                  </div>
                </div>

                {/* Three players minimum, and a code alone only reaches people
                    already in the room with you. */}
                {!amSpectator && (
                  <div className="flex justify-center mb-4">
                    <GameInviteButton game="lies" code={match.code} />
                  </div>
                )}

                <p className="font-mono text-[11px] uppercase tracking-widest text-white/35 mb-2">მოთამაშეები {match.players.length}/{match.maxPlayers}</p>
                {isHost && !amSpectator && match.players.length < match.maxPlayers && <div className="flex justify-center mb-2"><AddBotButton onAdd={() => useLiesStore.getState().addBot()} accent={ACCENT} testId="lies-add-bot" /></div>}
                <BotLine players={match.players} />
                <div className="space-y-1.5">
                  {sorted.map(p => (<div key={p.userId} className="flex items-center gap-2">
                    <button onClick={() => pickPlayer(p)} className="flex-1 min-w-0 flex items-center gap-3 px-3 py-2 rounded-xl text-left active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={28} dim={!p.connected} />
                      <span className="flex-1 font-mono text-[13px] text-white truncate"><TableName userId={p.userId} name={p.nickname} />{p.userId === match.myUserId && ' (შენ)'}</span>
                      {p.userId === match.hostId && <CrownIcon size={15} />}
                      {!p.connected && <span className="font-mono text-[10px] text-white/25">გასული</span>}
                    </button>
                    {isHost && p.bot && !amSpectator && <BotRemove onRemove={() => useLiesStore.getState().removeBot(p.userId)} testId="lies-remove-bot" />}
                  </div>))}
                </div>

                {isHost ? (
                  <button onClick={() => { SFX.click?.(); startMatch(); }} disabled={match.players.length < 3}
                    className="mt-5 w-full py-3.5 rounded-2xl font-display font-bold text-white text-[15px] disabled:opacity-40"
                    style={{ background: `linear-gradient(135deg, ${ACCENT}, #6d28d9)` }}>
                    {match.players.length < 3 ? `საჭიროა კიდევ ${3 - match.players.length} მოთამაშე` : '🚀 დაწყება'}
                  </button>
                ) : (
                  <p className="mt-5 text-center font-mono text-[12px] text-white/40 animate-pulse">{amSpectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ველოდებით, სანამ ჰოსტი დაიწყებს…'}</p>
                )}
              </motion.div>
            )}

            {/* ── WRITING ──────────────────────────────────────────────── */}
            {match.status === 'writing' && (
              <motion.div key="write" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-center mb-3" style={{ color: `${ACCENT}cc` }}>{match.category}</p>
                <div className="rounded-2xl p-5 mb-4 text-center" style={{ background: `${ACCENT}0f`, border: `1px solid ${ACCENT}40`, boxShadow: `0 6px 30px ${ACCENT}14` }}>
                  <p className="font-display font-bold text-white" style={{ fontSize: 19, lineHeight: 1.35 }}>{match.prompt}</p>
                </div>

                {doneStrip}

                {amSpectator ? (
                  <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <p className="font-display font-bold text-white text-[15px]">✍️ მოთამაშეები ტყუილებს წერენ</p>
                    <p className="font-mono text-[11px] text-white/40 mt-2 animate-pulse">დაწერა: {match.players.filter(p => p.done).length}/{match.players.filter(p => p.connected).length}</p>
                  </div>
                ) : me?.done ? (
                  <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(127,224,160,0.08)', border: '1px solid rgba(127,224,160,0.3)' }}>
                    <p className="text-3xl mb-2">✅</p>
                    <p className="font-display font-bold text-white text-[15px]">შენი ტყუილი გაიგზავნა!</p>
                    <p className="font-mono text-[12px] text-white/50 mt-1 truncate">„{match.myBluff}"</p>
                    <p className="font-mono text-[11px] text-white/40 mt-3 animate-pulse">ველოდებით სხვებს… ({match.players.filter(p => p.done).length}/{match.players.filter(p => p.connected).length})</p>
                  </div>
                ) : match.bluffRejected ? (
                  <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(255,107,107,0.08)', border: '1px solid rgba(255,107,107,0.35)' }}>
                    <p className="text-3xl mb-2">🤨</p>
                    <p className="font-display font-bold text-white text-[15px]">ეს ხომ ნამდვილი პასუხია!</p>
                    <p className="font-mono text-[12px] text-white/55 mt-1">კარგი მცდელობაა, მაგრამ სხვა ტყუილი მოიფიქრე.</p>
                    <button onClick={retryBluff} className="mt-3 px-6 py-2 rounded-xl font-display font-bold text-white text-[13px]" style={{ background: `linear-gradient(135deg, ${ACCENT}, #6d28d9)` }}>ხელახლა</button>
                  </div>
                ) : (
                  <div>
                    <p className="font-mono text-[11px] text-white/45 mb-2">✍️ დაწერე დამაჯერებელი ტყუილი, რომ სხვები მოატყუო:</p>
                    <textarea value={draft} onChange={e => setDraft(e.target.value.slice(0, 60))} maxLength={60}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBluff(); } }}
                      placeholder="შენი ყალბი პასუხი…" rows={2} autoFocus
                      className="w-full bg-transparent font-display text-white text-[16px] placeholder-white/25 outline-none px-4 py-3 rounded-2xl resize-none"
                      style={{ border: `1px solid ${ACCENT}44`, background: 'rgba(255,255,255,0.03)' }} />
                    <div className="flex items-center justify-between mt-1">
                      <span className="font-mono text-[10px] text-white/25">{draft.length}/60</span>
                    </div>
                    <button onClick={sendBluff} disabled={!draft.trim() || submitting}
                      className="mt-2 w-full py-3.5 rounded-2xl font-display font-bold text-white text-[15px] disabled:opacity-40"
                      style={{ background: `linear-gradient(135deg, ${ACCENT}, #6d28d9)` }}>
                      {submitting ? '…' : '😈 ტყუილის გაგზავნა'}
                    </button>
                  </div>
                )}
              </motion.div>
            )}

            {/* ── GUESSING ─────────────────────────────────────────────── */}
            {match.status === 'guessing' && match.options && (
              <motion.div key="guess" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-center mb-3" style={{ color: `${ACCENT}cc` }}>{match.category}</p>
                <div className="rounded-2xl p-4 mb-4 text-center" style={{ background: `${ACCENT}0f`, border: `1px solid ${ACCENT}40` }}>
                  <p className="font-display font-bold text-white" style={{ fontSize: 17, lineHeight: 1.35 }}>{match.prompt}</p>
                </div>

                {doneStrip}

                {amSpectator ? (
                  <p className="font-mono text-[12px] text-center text-white/55 mb-3">🕵️ რომელია ნამდვილი? აირჩია: {match.players.filter(p => p.done).length}/{match.players.filter(p => p.connected).length}</p>
                ) : me?.done ? (
                  <div className="rounded-2xl p-4 text-center mb-3" style={{ background: 'rgba(127,224,160,0.06)', border: '1px solid rgba(127,224,160,0.25)' }}>
                    <p className="font-display font-bold text-white text-[14px]">✅ არჩევანი გააკეთე</p>
                    <p className="font-mono text-[11px] text-white/40 mt-1 animate-pulse">ველოდებით სხვებს… ({match.players.filter(p => p.done).length}/{match.players.filter(p => p.connected).length})</p>
                  </div>
                ) : (
                  <p className="font-mono text-[12px] text-center text-white/55 mb-3">🕵️ რომელია ნამდვილი პასუხი?</p>
                )}

                <div className="space-y-2">
                  {match.options.map(o => {
                    const picked = match.myGuess === o.id;
                    return (
                      <button key={o.id} disabled={amSpectator || o.mine || me?.done} onClick={() => { SFX.click?.(); haptic('selection'); guess(o.id); }}
                        className="w-full text-left px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98] disabled:cursor-not-allowed"
                        style={{
                          background: picked ? `${ACCENT}22` : o.mine ? 'rgba(255,255,255,0.015)' : 'rgba(255,255,255,0.04)',
                          border: picked ? `1.5px solid ${ACCENT}` : `1px solid ${o.mine ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)'}`,
                          opacity: o.mine ? 0.5 : 1,
                        }}>
                        <span className="font-display text-white text-[15px]">{o.text}</span>
                        {o.mine && <span className="ml-2 font-mono text-[10px]" style={{ color: ACCENT }}>(შენი ტყუილი)</span>}
                        {picked && <span className="ml-2">✅</span>}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* ── REVEAL ───────────────────────────────────────────────── */}
            {match.status === 'reveal' && match.reveal && (
              <motion.div key="reveal" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="rounded-2xl p-4 mb-4 text-center" style={{ background: 'rgba(127,224,160,0.08)', border: '1px solid rgba(127,224,160,0.35)' }}>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1">ნამდვილი პასუხი</p>
                  <p className="font-display font-black" style={{ fontSize: 20, color: '#7fe0a0' }}>{match.reveal.truth}</p>
                </div>

                <div className="space-y-2">
                  {match.reveal.entries.map(e => (
                    <div key={e.optionId} className="rounded-2xl px-4 py-3" style={{
                      background: e.isTruth ? 'rgba(127,224,160,0.08)' : 'rgba(255,255,255,0.03)',
                      border: e.isTruth ? '1px solid rgba(127,224,160,0.4)' : '1px solid rgba(255,255,255,0.08)',
                    }}>
                      <div className="flex items-center gap-2">
                        <span>{e.isTruth ? '🎯' : '😈'}</span>
                        <span className="font-display font-bold text-white text-[15px] flex-1">{e.text}</span>
                      </div>
                      <p className="font-mono text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.45)' }}>
                        {e.isTruth ? 'ნამდვილი პასუხი' : e.authorNames.length ? `ტყუილი: ${e.authorNames.join(', ')}` : 'ტყუილი'}
                      </p>
                      {e.pickedBy.length > 0 && (
                        <p className="font-mono text-[11px] mt-1" style={{ color: e.isTruth ? '#7fe0a0' : '#f0a5a5' }}>
                          აირჩია: <TableNameList people={e.pickedBy} />
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Round score deltas */}
                {match.reveal.deltas.length > 0 && (
                  <div className="mt-4">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-white/35 mb-2">ამ რაუნდის ქულები</p>
                    <div className="space-y-1">
                      {match.reveal.deltas.map(d => (
                        <div key={d.userId} className="flex items-center justify-between px-3 py-1.5 rounded-lg" style={{ background: 'rgba(255,255,255,0.03)' }}>
                          <span className="font-mono text-[12px] text-white"><TableName userId={d.userId} name={d.nickname} /></span>
                          <span className="font-mono text-[13px] font-bold" style={{ color: '#7fe0a0' }}>+{d.delta}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Standings */}
                <div className="mt-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-white/35 mb-2">ჯამური ცხრილი</p>
                  <div className="space-y-1">
                    {sorted.map((p, i) => scoreRow(p, String(i + 1), {}))}
                    {departed.map(d => scoreRow(d, '–', { gone: true }))}
                  </div>
                </div>

                {canAdvance ? (
                  <button onClick={() => { SFX.click?.(); nextRound(); }} className="mt-5 w-full py-3.5 rounded-2xl font-display font-bold text-white text-[15px]" style={{ background: `linear-gradient(135deg, ${ACCENT}, #6d28d9)` }}>
                    {match.round >= match.settings.rounds ? '🏁 საბოლოო შედეგები' : '➡️ შემდეგი რაუნდი'}
                  </button>
                ) : (
                  <p className="mt-5 text-center font-mono text-[12px] text-white/40 animate-pulse">ველოდებით ჰოსტს…</p>
                )}
              </motion.div>
            )}

            {/* ── FINISHED ─────────────────────────────────────────────── */}
            {match.status === 'finished' && (
              <motion.div key="fin" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="text-center">
                {match.dissolved ? (
                  <div className="py-10">
                    <p className="text-4xl mb-3">👋</p>
                    <p className="font-display font-bold text-white text-lg">თამაში დასრულდა</p>
                    <p className="font-mono text-[12px] text-white/45 mt-1">მოთამაშეები წავიდნენ — სათამაშოდ საკმარისი აღარ დარჩა.</p>
                  </div>
                ) : (
                  <GameResults title="ტყუილების ოსტატი" accent={ACCENT} mine={match.myUserId} isHost={isHost} spectator={amSpectator} onRematch={() => { SFX.click?.(); rematch(); }} onLobby={() => { void toLobbyTable('lies', match.id); }} onExit={() => setShowExit(true)} shareTitle="ტყუილების ოსტატი · voidmafia.one" testId="lies-results"
                    onPick={id => { const p = sorted.find(x => x.userId === id); if (p) pickPlayer(p as Player); }}
                    rows={((l: typeof sorted) => l.map((p, i) => ({ userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: i > 0 && p.score === l[i - 1]!.score ? l.findIndex(x => x.score === p.score) + 1 : i + 1, score: p.score })))(sorted)}>
                    {departed.length > 0 && <div className="space-y-1.5 text-left">{departed.map(d => scoreRow(d, '–', { big: true, gone: true }))}</div>}
                  </GameResults>
                )}
                {match.dissolved && <div className="mt-6 flex gap-2">
                  {isHost && !match.dissolved && (
                    <button onClick={() => { SFX.click?.(); rematch(); }} className="flex-1 py-3 rounded-2xl font-display font-bold text-white text-[14px]" style={{ background: `linear-gradient(135deg, ${ACCENT}, #6d28d9)` }}>🔄 ხელახლა</button>
                  )}
                  {/* The same question as the door: stay at the table (and on its voice), or really go. */}
                  <button onClick={() => setShowExit(true)} className="flex-1 py-3 rounded-2xl font-mono text-[13px]" style={{ color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.15)' }}>გასვლა</button>
                </div>}
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>

      {/* Error toast */}
      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            onClick={clearError}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl font-mono text-[12px] z-[560]"
            style={{ background: 'rgba(255,60,80,0.95)', color: '#fff' }}>
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />

      <RoomGuide game="lies" accent={ACCENT} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="lies" matchId={match.id} meId={match.myUserId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} />
      {showWatchers && (
        <WatchersSheet watchers={match.spectators} myId={match.myUserId} onPick={pickWatcher} onClose={() => setShowWatchers(false)} accent={ACCENT} />
      )}

      {menuFor && (
        <PlayerMenu target={menuFor} tone={`${ACCENT}59`} actions={{ nudge, kick, transferHost }}
          onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)}
          viewer={{ id: match.myUserId, isHost, canModerate: match.canModerate, isPlayer: !amSpectator }} />
      )}

      {showExit && (
        <ExitMenu tone={TONE} watching={amSpectator} leaveHint={leaveHint} onClose={() => setShowExit(false)}
          onStay={() => { setShowExit(false); setMinimized(true); }}
          onLeave={() => { setShowExit(false); SFX.click?.(); void leaveMatch(); }} />
      )}

      {/* The profile opens above the table: the app's own profile card sits beneath this overlay otherwise. */}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </motion.div>,
    document.body,
  );
}
