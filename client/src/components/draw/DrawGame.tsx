import { useEffect, useRef, useState } from 'react';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useDrawStore, drawIncoming } from '@/store/drawStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { Countdown, WatchBadge, WatchersSheet, SpectatorBanner, useTableToasts, TableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { Button, Icon } from '@/components/ui/kit';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { DrawSeg, DrawPublicPlayer, DrawLeaver } from '@/types/draw';

/**
 * დახაზე & გამოიცანი — one player draws a secret word (strokes synced live);
 * the rest guess in chat. Faster correct guesses score more. Prop-less overlay.
 *
 * Like ალიასი: the "უკან" door asks where to (the app's front page with the table
 * kept — voice and all — or out); tapping anybody opens their menu; watchers get
 * the canvas, the mask, the scores and the chat, listen only, and never the word.
 */
const COLORS = ['#141414', '#e23b3b', '#4d9fff', '#3fae5a', '#ffcf3d', '#ff8c26', '#c084fc', '#7a4a1e'];
const SIZES = [0.006, 0.015, 0.03];
const CANVAS_BG = '#f7f3e8';
const ACCENT = '#ff8c26';
const TONE = toneOf(ACCENT);

export function DrawGame() {
  const profile = useAuthStore(s => s.profile);
  // Only what this screen draws is followed (the whole store would redraw it on every unrelated change); the actions never change.
  const match = useDrawStore(s => s.match);
  const chat = useDrawStore(s => s.chat);
  const minimized = useDrawStore(s => s.minimized);
  const nudgedBy = useDrawStore(s => s.nudgedBy);
  const error = useDrawStore(s => s.error);
  const {
    setMinimized, nudge, kick, transferHost,
    leaveMatch, startMatch, chooseWord, sendGuess, sendSeg, clearCanvas, rematch, clearError,
  } = useDrawStore.getState();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [guessText, setGuessText] = useState('');
  const [color, setColor] = useState('#141414');
  const [sizeI, setSizeI] = useState(1);
  const [eraser, setEraser] = useState(false);
  const [showExit, setShowExit] = useState(false);
  const [showWatchers, setShowWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const prevStatus = useRef('');
  const turnKey = useRef('');
  const drawing = useRef<{ x: number; y: number } | null>(null);
  // Full stroke history for THIS turn so a canvas resize (layout shift, keyboard,
  // tools wrapping) can repaint instead of losing the drawing.
  const segHistory = useRef<DrawSeg[]>([]);
  const canvasDims = useRef({ w: 0, h: 0 });
  // The <canvas> element last painted: coming back from the pill mounts a new one, which must be repainted.
  const lastCanvas = useRef<HTMLCanvasElement | null>(null);


  // ── Canvas render loop: clear on new turn, drain incoming remote segments ──
  // Re-attaches whenever we enter a canvas phase (the <canvas> only mounts for
  // choosing/drawing/turnend, so a []-deps effect would bail during the lobby).
  const canvasPhase = match && match.status !== 'waiting' && match.status !== 'finished';
  useEffect(() => {
    if (!canvasPhase) return;
    let raf = 0, disposed = false;
    const loop = () => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      if (!canvas) return; // canvas not mounted this frame (or the table is behind the pill)
      const ctx = canvas.getContext('2d')!;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      // On a real size change (or a new element): re-size + repaint the whole turn
      // from history (never lose strokes to a resize).
      if (w && h && (lastCanvas.current !== canvas || canvasDims.current.w !== w || canvasDims.current.h !== h)) {
        lastCanvas.current = canvas;
        canvas.width = w; canvas.height = h; canvasDims.current = { w, h };
        paintBg(ctx, canvas);
        for (const s of segHistory.current) drawSeg(ctx, canvas, s);
      }
      if (drawIncoming.clear) { drawIncoming.clear = false; segHistory.current = []; paintBg(ctx, canvas); }
      if (drawIncoming.segs.length) {
        const batch = drawIncoming.segs.splice(0, drawIncoming.segs.length);
        for (const s of batch) { drawSeg(ctx, canvas, s); if (segHistory.current.length < 12000) segHistory.current.push(s); }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { disposed = true; cancelAnimationFrame(raf); };
  }, [canvasPhase]);

  // Clear canvas whenever the turn changes (new drawer / round / phase).
  useEffect(() => {
    if (!match) { turnKey.current = ''; prevStatus.current = ''; return; }
    const key = `${match.id}-${match.drawerId}-${match.round}-${match.status === 'drawing' ? 'd' : 'x'}`;
    if (key !== turnKey.current) {
      // Arriving at a table (sitting down to watch mid-turn, a reload) the drawing so far is already
      // queued — it came just before the state. Only a turn changing at the same table wipes the queue.
      const sameTable = turnKey.current.startsWith(`${match.id}-`);
      turnKey.current = key;
      if (sameTable) drawIncoming.segs.length = 0;
      segHistory.current = [];
      const c = canvasRef.current;
      if (c) { const ctx = c.getContext('2d')!; paintBg(ctx, c); }
    }
    // SFX
    if (match.status === 'drawing' && prevStatus.current === 'choosing') SFX.dayStart();
    if (match.status === 'turnend' && prevStatus.current === 'drawing') SFX.phaseTransition();
    if (match.status === 'finished' && prevStatus.current && prevStatus.current !== 'finished') SFX.gameOver();
    prevStatus.current = match.status;
  }, [match?.id, match?.status, match?.drawerId, match?.round]);

  // It is my turn to draw while the table is behind the pill: bring it back, or the turn passes me by.
  useEffect(() => {
    if (minimized && match?.amDrawer && match.status === 'choosing') { setMinimized(false); SFX.join(); haptic('heavy'); }
  }, [minimized, match?.amDrawer, match?.status, setMinimized]);

  /*
   * Voice. Half of this game is the shouting: guesses land faster out loud than
   * typed, and the drawer's silence while everyone yells wrong answers is the
   * fun. The chat stays for anyone who cannot talk right now.
   *
   * Declared above the `!match` return: hooks cannot be conditional. A watcher
   * hears the table and is never heard (the server's token cannot publish either —
   * see drawVoiceRights).
   */
  const { enabled: livekitEnabled } = useLiveKitGate();
  const lkVoice = useLivekitRoomVoice({
    roomId: match?.id ? `draw_${match.id}` : null,
    identity: profile?.id ?? null,
    active: livekitEnabled && !!match?.id && match?.status !== 'finished',
    listenOnly: !!match?.amSpectator,
  });

  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: match?.spectators, myUserId: match?.myUserId, active: !!match });

  if (!match) return null;
  const myId = match.myUserId;
  const amSpectator = match.amSpectator;
  const isHost = match.hostId === myId;
  const canDraw = match.status === 'drawing' && match.amDrawer && !amSpectator;

  /*
   * Minimized: still at the table, still on its voice, but the app is free. All that is left of the
   * game is the pill at the top of every page — where it stands, the microphone, and the way back.
   */
  if (minimized) {
    const status = (secondsLeft: number) => wakeToast ?? (
      match.status === 'waiting' ? 'ლობი'
        : match.status === 'finished' ? 'დასრულდა'
        : match.status === 'choosing' ? 'სიტყვას ირჩევს…'
        : match.status === 'drawing' ? `⏱ ${secondsLeft}წმ`
        : 'შედეგი');
    return (
      <RoomPill icon="🎨" status={<Countdown endsAt={match.endsAt}>{status}</Countdown>} tone={TONE} label="ხატვის თამაშში დაბრუნება"
        mic={livekitEnabled && !amSpectator ? { on: lkVoice.micEnabled, enabled: lkVoice.connected && !lkVoice.dead && !lkVoice.forceMuted, toggle: lkVoice.toggleMic } : null}
        onReturn={() => setMinimized(false)} />
    );
  }

  // ── Drawer pointer handling ──
  const toNorm = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!canDraw) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drawing.current = toNorm(e);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!canDraw || !drawing.current) return;
    const p = toNorm(e);
    const last = drawing.current;
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.002) return;
    const seg: DrawSeg = { x0: last.x, y0: last.y, x1: p.x, y1: p.y, c: eraser ? CANVAS_BG : color, w: eraser ? 0.045 : SIZES[sizeI]! };
    const c = canvasRef.current!; drawSeg(c.getContext('2d')!, c, seg);
    if (segHistory.current.length < 12000) segHistory.current.push(seg); // so my own strokes survive a resize
    sendSeg(seg);
    drawing.current = p;
  };
  const onUp = () => { drawing.current = null; };

  const submitGuess = () => { const t = guessText.trim(); if (!t) return; sendGuess(t); setGuessText(''); };

  /** Tapping a face or a name at the table opens this person's menu. */
  const pickPlayer = (p: DrawPublicPlayer) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === match.hostId });
  const pickWatcher = (w: Watcher) => {
    setShowWatchers(false);
    setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false });
  };
  /** Somebody who has left is no longer at the table: only their profile. */
  const pickLeaver = (l: DrawLeaver) => setProfileId(l.userId);

  const ranked = [...match.players].sort((a, b) => b.score - a.score);
  // The final board: those who walked out keep their line, dimmed, below whoever stayed with the same points.
  const board: Array<{ p: DrawPublicPlayer | DrawLeaver; gone: boolean }> = [
    ...match.players.map(p => ({ p, gone: false })),
    ...match.left.map(p => ({ p, gone: true })),
  ].sort((a, b) => b.p.score - a.p.score || Number(a.gone) - Number(b.gone));

  return createPortal(
    <div className="fixed inset-0 z-[500] flex flex-col select-none" style={{ background: '#0d0b16' }}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+10px)] pb-2 flex-shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <DoorButton onClick={() => setShowExit(true)} style={{ height: 44 }} />
          <span className="text-[14px] font-display font-bold tracking-wide text-white truncate">🎨 დახაზე & გამოიცანი</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <WatchBadge count={match.spectators.length} ids={[...match.players.map(p => p.userId), ...match.spectators.map(w => w.userId)]} onClick={() => setShowWatchers(true)} accent={ACCENT} />
          {match.status !== 'waiting' && match.status !== 'finished' && <span className="font-mono text-[13px] text-white/65">{Math.min(match.round, match.totalRounds)}/{match.totalRounds}</span>}
        </div>
      </div>

      {amSpectator && match.status !== 'finished' && <SpectatorBanner accent={ACCENT} />}

      {/* Voice — one row, because the canvas needs every pixel of height it can
          get on a phone. The changer's panel is full-width, so it wraps onto a
          line of its own when opened instead of squeezing the bar. A watcher only
          listens, so no changer. */}
      {livekitEnabled && match.status !== 'finished' && (
        <div className="px-3 pt-2 flex-shrink-0 flex flex-wrap items-center gap-2">
          <div className="flex-1" style={{ minWidth: 150 }}><LiveKitVoiceBarView voice={lkVoice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div>
        </div>
      )}

      {/* ══ LOBBY ══ */}
      {match.status === 'waiting' && (
        <div className="flex-1 overflow-y-auto p-4 pb-28">
          <div className="max-w-md mx-auto pt-2 text-center">
            <p className="text-4xl mb-2">🎨</p>
            <p className="font-mono text-[13px] text-white/65 mb-1">გაუზიარე კოდი მეგობრებს</p>
            <button onClick={() => { try { navigator.clipboard?.writeText(match.code); } catch { /* ignore */ } }}
              className="font-mono font-bold text-3xl tracking-[0.3em] text-neon-cyan mb-4 mx-auto block min-h-[48px] px-3" aria-label={`კოდის კოპირება ${match.code}`}>{match.code}</button>
              {/* A code only reaches whoever is already listening. A watcher does not invite people to a table they are not at. */}
              {!amSpectator && <div className="flex justify-center mb-4"><GameInviteButton game="draw" code={match.code} /></div>}
            <div className="space-y-1.5 mb-5 max-h-64 overflow-y-auto">
              {match.players.map(p => (
                <button key={p.userId} onClick={() => pickPlayer(p)} className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[48px] rounded-xl text-left active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,255,255,0.04)' }}>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={28} dim={!p.connected} />
                  <span className="font-mono text-sm text-white/85 truncate"><TableName userId={p.userId} name={p.nickname} /></span>
                  {p.userId === match.hostId && <CrownIcon size={14} />}
                  {p.userId === myId && <span aria-label="შენ" style={{ width: 6, height: 6, borderRadius: '50%', background: '#00e5ff', flexShrink: 0 }} />}
                </button>
              ))}
            </div>
            <p className="font-mono text-[13px] text-white/60 mb-4">{match.players.length}/{match.maxPlayers} · {match.settings.rounds} რაუნდი · {match.settings.drawSeconds}წმ</p>
            {isHost ? (
              <Button accent={ACCENT} size="lg" block icon="play" onClick={() => startMatch()} disabled={match.players.length < 2}>
                თამაშის დაწყება
              </Button>
            ) : <p className="font-mono text-[14px] text-white/60">{amSpectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ჰოსტს ელოდები…'}</p>}
            {error && <p className="mt-3 font-mono text-[13px] text-neon-red" onClick={clearError}>{error}</p>}
          </div>
        </div>
      )}

      {/* ══ GAME ══ */}
      {(match.status === 'choosing' || match.status === 'drawing' || match.status === 'turnend') && (
        <div className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col p-3 pb-[76px]">
          {/* Header row: word/mask + timer */}
          <div className="flex items-center justify-between mb-2 flex-shrink-0 px-1">
            <div className="min-w-0">
              {match.status === 'drawing' && (match.myWord
                ? <span className="font-display font-bold text-lg text-white">{match.myWord}</span>
                : <span className="font-mono text-lg tracking-widest text-white/80">{match.wordMask}</span>)}
              {match.status === 'choosing' && <span className="font-mono text-sm text-white/75">{match.amDrawer ? 'აირჩიე სიტყვა' : `${match.drawerName ?? '…'} ირჩევს…`}</span>}
              {match.status === 'turnend' && <span className="font-display font-bold text-base text-white">სიტყვა: <span style={{ color: '#ffd34d' }}>{match.revealedWord}</span></span>}
            </div>
            <Countdown endsAt={match.endsAt}>{secondsLeft => (
              <span className="font-display font-bold text-xl flex-shrink-0" style={{ color: secondsLeft <= 10 && match.status === 'drawing' ? '#ff5d6c' : '#fff' }}>⏱{secondsLeft}</span>
            )}</Countdown>
          </div>

          {/* Scoreboard strip — tap anybody for their menu */}
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none mb-2 flex-shrink-0">
            {ranked.map(p => (
              <button key={p.userId} onClick={() => pickPlayer(p)} className="flex-shrink-0 flex items-center gap-1.5 px-2 py-1 min-h-[44px] rounded-lg active:scale-95 transition-transform" style={{ background: p.userId === match.drawerId ? 'rgba(255,140,38,0.18)' : p.guessedThisTurn ? 'rgba(63,174,90,0.16)' : 'rgba(255,255,255,0.05)', border: p.userId === myId ? '1px solid rgba(0,229,255,0.4)' : '1px solid transparent' }}>
                <span className="relative">
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={22} dim={!p.connected} />
                  {p.userId === match.hostId && <span className="absolute -top-1 -right-1"><CrownIcon size={10} /></span>}
                </span>
                <span className="text-left">
                  <span className="block font-mono text-[12px] text-white/85 whitespace-nowrap">{p.userId === match.drawerId ? '✏️' : p.guessedThisTurn ? '✓' : ''} <TableName userId={p.userId} name={p.nickname} /></span>
                  <span className="block font-mono text-[12px] font-bold text-white">{p.score}</span>
                </span>
              </button>
            ))}
          </div>

          {/* Canvas */}
          <div className="relative flex-shrink-0 rounded-xl overflow-hidden mx-auto w-full" style={{ maxWidth: 520 }}>
            <canvas ref={canvasRef} className="block w-full" style={{ aspectRatio: '4 / 3', background: CANVAS_BG, touchAction: 'none', cursor: canDraw ? 'crosshair' : 'default' }}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onPointerCancel={onUp} />

            {/* Choosing overlay */}
            {match.status === 'choosing' && match.amDrawer && match.myChoices && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3" style={{ background: 'rgba(13,11,22,0.92)' }}>
                <p className="font-mono text-[14px] text-white/75 mb-1">აირჩიე რას დახატავ:</p>
                {match.myChoices.map(w => (
                  <button key={w} onClick={() => { chooseWord(w); haptic('selection'); }} className="px-6 py-3 min-h-[48px] rounded-xl font-display font-bold text-lg text-white" style={{ background: 'rgba(255,140,38,0.16)', border: '1px solid rgba(255,140,38,0.5)' }}>{w}</button>
                ))}
              </div>
            )}
            {match.status === 'turnend' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ background: 'rgba(13,11,22,0.55)' }}>
                <p className="text-3xl mb-1">🖼</p>
                <p className="font-display font-bold text-lg text-white">სიტყვა იყო: <span style={{ color: '#ffd34d' }}>{match.revealedWord}</span></p>
                <p className="font-mono text-[13px] text-white/70 mt-1">შემდეგი რაუნდი…</p>
              </div>
            )}
          </div>

          {/* Tools (drawer only): every control is a 44px finger target; the swatch inside stays small. */}
          {canDraw && (
            <div className="mt-1 flex-shrink-0" data-testid="draw-tools">
              <div className="flex items-center justify-between">
                {COLORS.map(c => (
                  <button key={c} onClick={() => { setColor(c); setEraser(false); }} aria-label={`ფერი ${c}`} aria-pressed={color === c && !eraser} className="flex items-center justify-center" style={{ width: 44, height: 44 }}>
                    <span className="block rounded-full" style={{ width: 28, height: 28, background: c, border: color === c && !eraser ? '2px solid #fff' : '2px solid rgba(255,255,255,0.25)', boxShadow: color === c && !eraser ? `0 0 0 2px ${ACCENT}` : 'none' }} />
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-center gap-1">
                <button onClick={() => setEraser(e => !e)} aria-label="საშლელი" aria-pressed={eraser} className="flex items-center justify-center rounded-xl" style={{ width: 44, height: 44, background: eraser ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 20H9l-5-5a2 2 0 0 1 0-2.8l9-9a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L12 20"/><path d="M8 11l7 7"/></svg>
                </button>
                {SIZES.map((_, i) => (
                  <button key={i} onClick={() => setSizeI(i)} aria-label={`ხაზის სისქე ${i + 1}`} aria-pressed={sizeI === i} className="flex items-center justify-center rounded-xl" style={{ width: 44, height: 44, background: sizeI === i ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)' }}>
                    <span className="rounded-full bg-white block" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
                  </button>
                ))}
                <button onClick={() => clearCanvas()} aria-label="გასუფთავება" className="flex items-center justify-center rounded-xl" style={{ width: 44, height: 44, border: '1px solid rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.8)' }}>
                  <Icon name="trash" size={20} />
                </button>
              </div>
            </div>
          )}

          {/* Chat / guessing */}
          <div className="flex-1 min-h-[120px] flex flex-col mt-2">
            <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 px-1">
              {chat.slice(-30).map((c, i) => (
                <p key={i} className="font-mono text-[14px] leading-snug">
                  {c.system
                    ? <span className="text-neon-green/80">✓ <TableName userId={match?.players.find(q => q.nickname === c.nickname)?.userId} name={c.nickname} /> გამოიცნო!</span>
                    : <><span className="text-neon-cyan/70"><TableName userId={match?.players.find(q => q.nickname === c.nickname)?.userId} name={c.nickname} />:</span> <span className="text-white/80">{c.text}</span></>}
                </p>
              ))}
            </div>
            {amSpectator
              ? match.status === 'drawing' && <p className="text-center font-mono text-[13px] text-white/65 mt-1.5">👀 უყურებ — გამოიცანი გონებაში</p>
              : <>
                {!match.amDrawer && match.status === 'drawing' && !match.iGuessed && (
                  <div className="flex gap-2 mt-1.5 pr-14">
                    <input value={guessText} onChange={e => setGuessText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitGuess(); }}
                      placeholder="შენი გამოცანა…" maxLength={60}
                      className="flex-1 px-3 min-h-[48px] rounded-xl font-mono text-[16px] text-white bg-white/5 border border-white/10 outline-none focus:border-neon-cyan/40" />
                    <button onClick={submitGuess} aria-label="გაგზავნა" className="flex items-center justify-center rounded-xl text-neon-cyan" style={{ width: 48, height: 48, border: '1px solid rgba(0,229,255,0.35)' }}><Icon name="send" size={20} /></button>
                  </div>
                )}
                {match.iGuessed && match.status === 'drawing' && <p className="text-center font-mono text-[13px] text-neon-green/80 mt-1.5">გამოიცანი! ✓ დაელოდე დანარჩენებს</p>}
              </>}
          </div>
        </div>
      )}

      {/* ══ FINISHED ══ */}
      {match.status === 'finished' && !match.dissolved && (
        <div className="flex-1 overflow-y-auto p-4"><div className="max-w-md mx-auto">
          <GameResults title="დახაზე & გამოიცანი" accent={ACCENT} mine={myId} isHost={isHost} spectator={amSpectator} onRematch={() => rematch()} onLobby={() => { void toLobbyTable('draw', match.id); }} onExit={() => setShowExit(true)} shareTitle="დახაზე და გამოიცანი · voidmafia.one" testId="draw-results"
            onPick={id => { const b = board.find(x => x.p.userId === id); if (b && !b.gone) pickPlayer(b.p as DrawPublicPlayer); }}
            rows={board.filter(b => !b.gone).map(({ p }, i, l) => ({ userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: i > 0 && p.score === l[i - 1]!.p.score ? l.findIndex(x => x.p.score === p.score) + 1 : i + 1, score: p.score }))} />
        </div></div>
      )}
      {match.status === 'finished' && match.dissolved && (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-md mx-auto text-center pt-6">
            <p className="text-5xl mb-3">{match.dissolved ? '🚪' : '🏆'}</p>
            <p className="font-display font-bold text-2xl text-white mb-5">{match.dissolved ? 'თამაში დასრულდა — სათამაშოდ საკმარისი ხალხი აღარ დარჩა' : `${match.players.find(p => p.userId === match.winnerId)?.nickname ?? '—'} გაიმარჯვა!`}</p>
            <div className="space-y-1.5 mb-8">
              {board.map(({ p, gone }, i) => (
                <button key={p.userId} onClick={() => (gone ? pickLeaver(p as DrawLeaver) : pickPlayer(p as DrawPublicPlayer))}
                  className="w-full flex items-center gap-3 px-3 py-2 min-h-[48px] rounded-xl active:scale-[0.98] transition-transform"
                  style={{ background: i === 0 && !gone ? 'rgba(255,211,77,0.12)' : 'rgba(255,255,255,0.04)', opacity: gone ? 0.45 : 1 }}>
                  <span className="font-mono text-white/60 w-5 text-left">{i + 1}</span>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} dim={gone} />
                  <span className="font-mono text-sm text-white/85 flex-1 text-left truncate"><TableName userId={p.userId} name={p.nickname} />{gone ? ' · წავიდა' : ''}</span>
                  {!gone && p.userId === match.hostId && <CrownIcon size={14} />}
                  <span className="font-display font-bold text-white">{p.score}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5 items-stretch max-w-[280px] mx-auto">
              {isHost && !amSpectator && <Button accent={ACCENT} block icon="refresh" onClick={() => rematch()}>თავიდან</Button>}
              {/* Even here, "out" asks where to: the front page with the table kept, or really out. */}
              <Button variant="secondary" block icon="logout" onClick={() => setShowExit(true)}>გასვლა</Button>
            </div>
          </div>
        </div>
      )}

      <RoomGuide game="draw" accent={ACCENT} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="draw" matchId={match.id} meId={myId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} noChat />
      {showWatchers && <WatchersSheet watchers={match.spectators} myId={myId} onPick={pickWatcher} onClose={() => setShowWatchers(false)} accent={ACCENT} />}

      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />

      {showExit && (
        <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setShowExit(false)}
          onStay={() => { setShowExit(false); setMinimized(true); }}
          onLeave={() => { setShowExit(false); leaveMatch(); }} />
      )}

      {menuFor && (
        <PlayerMenu target={menuFor} tone={TONE.ring} actions={{ nudge, kick, transferHost }}
          onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)}
          viewer={{ id: myId, isHost, canModerate: match.canModerate, isPlayer: !amSpectator }} />
      )}

      {/* The profile opens above the table: the app's own profile card sits beneath this overlay otherwise. */}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </div>,
    document.body,
  );
}

function paintBg(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  ctx.fillStyle = CANVAS_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}
function drawSeg(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: DrawSeg) {
  ctx.strokeStyle = s.c;
  ctx.lineWidth = Math.max(1, s.w * canvas.width);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(s.x0 * canvas.width, s.y0 * canvas.height);
  ctx.lineTo(s.x1 * canvas.width, s.y1 * canvas.height);
  ctx.stroke();
}
