import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useMineStore, myId } from '@/store/mineStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, TableToasts, useTableToasts, TableName, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { VgSeatBar, VgWaiting } from '@/components/voicegames/vgEntry';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { fx, useCountdownFx, useTurnFx } from '@/lib/gameFx';
import { haptic } from '@/lib/haptics';
import type { MineState, MinePlayerView } from '@/types/mine';
import { ACCENT, RED, GREEN, INK, MUTE, LINE, PANEL, CATS, SPECIALS, GLYPH, MINE_LINE, Bomb, Fuse, useLeft } from './mineUi';

const TONE = toneOf(ACCENT);
const panel: CSSProperties = { background: PANEL, border: `1px solid ${LINE}`, borderRadius: 18, padding: 12 };
const btn = (bg: string, ink = '#1c0d05', extra: CSSProperties = {}): CSSProperties => ({ minHeight: 46, borderRadius: 14, background: bg, color: ink, fontSize: 14, padding: '8px 14px', border: '1px solid rgba(255,255,255,.14)', ...extra });
const PRIMARY = `linear-gradient(135deg,#ffc46b,${ACCENT})`;
const QUIET = 'rgba(255,255,255,.07)';
const playerOf = (room: MineState, id: string) => room.players.find(p => p.userId === id);
const nameIn = (room: MineState, id: string) => playerOf(room, id)?.nickname ?? 'მოთამაშე';
const Who = ({ room, id }: { room: MineState; id: string }) => <TableName userId={id} name={nameIn(room, id)} />;
const PHASE_MS = { pick: 10_000, advise: 15_000, judge: 60_000 } as const;

/** What just happened, in one line. */
function News({ room, meId }: { room: MineState; meId: string }) {
  const l = room.last;
  if (!l) return null;
  const who = l.by === meId ? 'შენ' : nameIn(room, l.by);
  let text: string;
  if (l.kind === 'bomb' && !l.shielded) {
    const o = room.outcome;
    if (!o || o.victim !== l.by) return null;
    text = `${who}: ${o.result === 'done' ? '✅ სასჯელი შესრულდა' : o.result === 'failed' ? '❌ ოთახმა თქვა «არა»' : o.result === 'refused' ? '🙅 უარი თქვა' : '🚪 გავიდა'}`;
  } else if (l.shielded) text = `${who}: 🛡️ ფარმა ნაღმი შთანთქა!`;
  else {
    const s = SPECIALS.find(x => x.id === l.kind);
    text = s ? `${who}: ${s.icon} ${s.name} — ${l.kind === 'radar' && l.by !== meId ? 'რაღაც დაინახა…' : s.text}` : `${who}: ✓ სუფთა ყუთი`;
  }
  return <p className="font-mono text-center" style={{ fontSize: 12.5, margin: 0, color: MUTE, lineHeight: 1.45, overflowWrap: 'anywhere' }} data-testid="mine-news">{l.auto ? '⏰ ' : ''}{text}</p>;
}

function Board({ room, meId, onOpen }: { room: MineState; meId: string; onOpen: (i: number) => void }) {
  const calm = useReducedMotion();
  const side = Math.round(Math.sqrt(room.board.length));
  const mine = room.phase === 'turn' && room.currentId === meId && room.me.playing;
  const radar = room.me.radar;
  return (
    <div className="mx-auto w-full grid flex-shrink-0" data-testid="mine-board"
      style={{ gridTemplateColumns: `repeat(${side}, minmax(0,1fr))`, gap: side > 4 ? 5 : 8, maxWidth: `min(${side === 3 ? 300 : 400}px, max(264px, calc(100dvh - 430px)))` }}>
      {room.board.map((c, i) => {
        const open = c.kind !== null;
        const marked = !!radar && Math.floor(i / side) === radar.row && !open;
        const hasBomb = marked && radar!.bombs.includes(i);
        const fresh = room.last?.box === i;
        const bomb = c.kind === 'bomb';
        const face: CSSProperties = { position: 'absolute', inset: 0, borderRadius: side > 4 ? 10 : 14, display: 'flex', alignItems: 'center', justifyContent: 'center', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' };
        return (
          <button key={`${room.round}-${i}`} type="button" disabled={!mine || open} onClick={() => onOpen(i)} data-testid="mine-box" data-open={open || undefined} data-kind={c.kind ?? undefined}
            aria-label={open ? `ყუთი ${i + 1}: ${c.kind === 'bomb' ? 'ნაღმი' : 'გახსნილი'}` : `ყუთი ${i + 1}${hasBomb ? ', რადარი: ნაღმი' : ''}`}
            className="relative active:scale-95" style={{ aspectRatio: '1 / 1', perspective: 500, background: 'none', border: 0, padding: 0 }}>
            <motion.span className="absolute inset-0 block" style={{ transformStyle: 'preserve-3d' }} initial={false} animate={{ rotateY: open ? 180 : 0 }} transition={{ duration: calm ? 0 : 0.45 }}>
              <span style={{ ...face, background: hasBomb ? 'linear-gradient(160deg,#7a2430,#451019)' : 'linear-gradient(160deg,#6b4030,#3a2220)', border: `2px solid ${hasBomb ? RED : marked ? GREEN : mine ? ACCENT : 'rgba(255,170,110,.3)'}`, boxShadow: 'inset 0 -4px 0 rgba(0,0,0,.35), inset 0 2px 0 rgba(255,255,255,.14)' }}>
                <span className="font-display font-black" style={{ fontSize: side > 4 ? 13 : 18, color: INK, opacity: .85 }}>{hasBomb ? '💣' : i + 1}</span>
              </span>
              <span style={{ ...face, transform: 'rotateY(180deg)', background: bomb ? 'radial-gradient(circle,#ff9a3d,#7a1620 75%)' : c.kind === 'empty' ? 'rgba(255,255,255,.05)' : 'rgba(255,196,107,.18)', border: `2px solid ${fresh ? ACCENT : 'rgba(255,255,255,.1)'}` }}>
                <span style={{ fontSize: side > 4 ? 17 : side === 4 ? 26 : 34, color: c.kind === 'empty' ? GREEN : INK }}>{c.kind ? GLYPH[c.kind] : ''}</span>
              </span>
            </motion.span>
          </button>
        );
      })}
    </div>
  );
}

/** The players, in turn order. */
function Strip({ room, meId, onPick }: { room: MineState; meId: string; onPick: (p: MinePlayerView) => void }) {
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 4 }} data-testid="mine-strip">
      {room.seats.map(id => {
        const p = playerOf(room, id);
        if (!p) return null;
        const lit = room.currentId === id && (room.phase === 'turn' || room.phase === 'pick');
        return (
          <button key={id} type="button" onClick={() => onPick(p)} data-testid="mine-seat" data-id={id} data-out={p.out || undefined} aria-label={p.nickname} className="relative flex flex-col items-center"
            style={{ width: 52, minHeight: 56, background: 'none', border: 0, padding: 0, opacity: p.left || p.out ? 0.35 : p.connected ? 1 : 0.6 }}>
            <span className="inline-flex rounded-full" style={{ padding: 2, background: lit ? ACCENT : 'transparent', boxShadow: lit ? `0 0 14px ${ACCENT}` : 'none' }}>
              <PlayerAvatar pid={id} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
            </span>
            {(p.shield || p.out) && <span className="absolute" style={{ right: 4, top: -2, fontSize: 13 }}>{p.out ? '💀' : '🛡️'}</span>}
            <span className="font-mono block w-full truncate text-center" style={{ fontSize: 11.5, color: id === meId ? ACCENT : INK }}>{id === meId ? 'შენ' : p.nickname}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A row of names to choose one from. */
function Names({ room, ids, meId, chosen, testId, onChoose }: { room: MineState; ids: string[]; meId: string; chosen?: string | null; testId: string; onChoose: (id: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6 }}>
      {ids.map(id => (
        <button key={id} type="button" onClick={() => { haptic('selection'); onChoose(id); }} aria-pressed={chosen === id} data-testid={testId} data-id={id} className="font-display font-bold truncate"
          style={btn(chosen === id ? PRIMARY : QUIET, chosen === id ? '#1c0d05' : INK, { fontSize: 13, minHeight: 44, maxWidth: 150 })}>{id === meId ? 'შენ' : nameIn(room, id)}</button>
      ))}
    </div>
  );
}

function Punishment({ room, meId, secs, left }: { room: MineState; meId: string; secs: number; left: number }) {
  const { act } = useMineStore.getState();
  const b = room.boom!;
  const victim = b.victim === meId;
  const advising = room.phase === 'advise';
  return (
    <div className="flex flex-col flex-shrink-0 text-center" style={{ ...panel, gap: 8, border: `2px solid ${RED}88` }} data-testid="mine-punish">
      <div className="flex items-center justify-center" style={{ gap: 8 }}>
        <Bomb size={30} spark={false} />
        <p className="font-display font-black min-w-0 truncate" style={{ fontSize: 17, margin: 0 }}>{victim ? 'შენ აფეთქდი!' : <><Who room={room} id={b.victim} /> აფეთქდა!</>}</p>
        <span className="font-mono flex-shrink-0" style={{ fontSize: 14, color: secs <= 5 ? RED : ACCENT }} data-testid="mine-secs">{secs}წმ</span>
      </div>
      <Fuse left={left} total={advising ? PHASE_MS.advise : PHASE_MS.judge} hot={secs <= 5} />
      {advising ? <>
        <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: MUTE }}>{victim ? 'სხვები ირჩევენ შენს სასჯელს…' : 'აირჩიეთ სასჯელი'}</p>
        {b.options.map((o, i) => (
          <button key={o} type="button" disabled={!room.me.canVote} aria-pressed={b.myBallot === i} data-testid="mine-option" onClick={() => { haptic('tap'); void act('advise', { turn: room.turn, index: i }); }} className="font-display font-bold text-left"
            style={btn(b.myBallot === i ? PRIMARY : QUIET, b.myBallot === i ? '#1c0d05' : INK, { fontSize: 13.5 })}>{o}{b.ballots[i] ? ` · ${b.ballots[i]}` : ''}</button>
        ))}
      </> : <>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: MUTE }}>სასჯელი</p>
        <p className="font-display font-black" style={{ fontSize: 18, margin: 0, lineHeight: 1.4, color: '#ffd9a8', overflowWrap: 'anywhere' }} data-testid="mine-text">{b.text}</p>
        {victim ? <>
          <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: MUTE }}>🎤 შეასრულე, მერე ოთახი შეაფასებს · 👍 {b.yes.length} · 👎 {b.no.length}</p>
          {room.me.canRefuse && <button type="button" onClick={() => { if (window.confirm('უარს ამბობ? ქულებს დაკარგავ და თამაშში მეორედ ვეღარ იტყვი.')) void act('refuse', { turn: room.turn }); }} data-testid="mine-refuse" className="font-mono" style={btn(QUIET, INK, { fontSize: 13 })}>🙅 უარი (−30 ქულა, ერთხელ)</button>}
        </> : (
          <div className="grid grid-cols-2" style={{ gap: 6 }}>
            {([['yes', '👍 შეასრულა', GREEN, b.yes.length], ['no', '👎 არა', RED, b.no.length]] as const).map(([v, label, color, n]) => (
              <button key={v} type="button" disabled={!room.me.canVote} aria-pressed={b.myVote === v} data-testid={`mine-vote-${v}`} onClick={() => { haptic('tap'); void act('vote', { turn: room.turn, v }); }} className="font-display font-black active:scale-95"
                style={btn(b.myVote === v ? color : QUIET, b.myVote === v ? '#14070c' : color, { border: `1px solid ${color}88`, fontSize: 13, padding: '6px 2px', whiteSpace: 'nowrap' })}>{label}{n ? ` ${n}` : ''}</button>
            ))}
          </div>
        )}
        {room.hostId === meId && <button type="button" onClick={() => { void act('next', { turn: room.turn }); }} data-testid="mine-next" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5, minHeight: 44 })}>შემდეგი →</button>}
      </>}
      {b.correct.length > 0 && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: GREEN }} data-testid="mine-correct">🔮 გამოიცნო: {b.correct.map(id => playerOf(room, id)?.nickname ?? room.spectators.find(w => w.userId === id)?.nickname ?? '?').join(', ')}</p>}
    </div>
  );
}

/** The blast over the whole table. With reduced motion it only appears and goes. */
function Blast({ name, calm }: { name: string; calm: boolean }) {
  return (
    <motion.div aria-hidden data-testid="mine-blast" className="fixed inset-0 flex flex-col items-center justify-center" style={{ zIndex: 20, pointerEvents: 'none' }}
      initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 1.7, times: [0, 0.7, 1] }}>
      <div className="absolute inset-0" style={{ background: calm ? 'rgba(120,20,20,.55)' : 'radial-gradient(circle, rgba(255,214,120,.95), rgba(255,90,30,.75) 32%, rgba(90,8,12,.72) 70%)' }} />
      {!calm && Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return <motion.span key={i} className="absolute rounded-full" style={{ width: 12, height: 12, background: i % 2 ? '#ffd24a' : '#ff6b2c' }} initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: Math.cos(a) * (150 + (i % 3) * 40), y: Math.sin(a) * (170 + (i % 4) * 34), opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }} />;
      })}
      <motion.div className="relative" style={{ fontSize: 110, lineHeight: 1 }} initial={calm ? false : { scale: 0.2 }} animate={{ scale: calm ? 1 : [0.2, 1.35, 1] }} transition={{ duration: 0.5 }}>💥</motion.div>
      <p className="relative font-display font-black text-center truncate" style={{ fontSize: 26, color: '#fff', textShadow: '0 2px 8px #000', maxWidth: '90%', margin: 0 }}>{name}</p>
    </motion.div>
  );
}

function Play({ room, stateAt, meId, onPick }: { room: MineState; stateAt: number; meId: string; onPick: (p: MinePlayerView) => void }) {
  const { act } = useMineStore.getState();
  const calm = !!useReducedMotion();
  const left = useLeft(room.left, stateAt);
  const secs = Math.ceil(left / 1000);
  const current = room.currentId;
  const myMove = room.me.playing && current === meId && (room.phase === 'turn' || room.phase === 'pick');
  const closed = room.board.filter(c => c.kind === null).length;
  // how likely the next box is to blow: the fuse and the heart follow it
  const danger = closed ? Math.min(1, room.bombsLeft / closed) : 0;
  useTurnFx(myMove);
  useCountdownFx(secs, myMove);
  const ticking = room.phase === 'turn' && danger > 0;
  useEffect(() => {
    if (!ticking) return;
    const t = window.setInterval(() => fx.heartbeat(myMove), Math.round(1500 - 1000 * Math.min(1, danger * 2)));
    return () => window.clearInterval(t);
  }, [ticking, myMove, danger]);
  // one box, one sound; only what happens while the screen is up
  const seen = useRef(room.last?.n ?? 0);
  const [blast, setBlast] = useState<string | null>(null);
  const l = room.last;
  useEffect(() => {
    if (!l || l.n === seen.current) return;
    seen.current = l.n;
    if (l.kind !== 'bomb') { fx.boxFlip(); return; }
    if (l.shielded) { fx.giftShake(); return; }
    // the box turns first, then it goes off
    const a = window.setTimeout(() => { fx.boom(); haptic('heavy'); setBlast(l.by === meId ? 'შენ აფეთქდი!' : nameIn(useMineStore.getState().room ?? room, l.by)); }, calm ? 0 : 420);
    const b = window.setTimeout(() => setBlast(null), 2200);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [l?.n]);

  const punishing = (room.phase === 'advise' || room.phase === 'judge') && !!room.boom;
  // a small phone: bring the board (on my turn) or the «სასჯელი» up by itself
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { if (myMove || punishing) stage.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }, [myMove, punishing, room.phase, calm]);
  const alive = room.seats.filter(id => { const p = playerOf(room, id); return p && !p.left && !p.out; });
  const format = room.settings.format;
  return (
    <motion.div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 12px 90px', gap: 8 }} data-testid="mine-play"
      animate={blast && !calm ? { x: [0, -14, 13, -11, 9, -6, 3, 0], y: [0, 6, -7, 5, -3, 2, 0, 0] } : { x: 0, y: 0 }} transition={{ duration: 0.65 }}>
      <div className="flex items-center justify-between font-mono" style={{ fontSize: 12, color: MUTE, gap: 6 }}>
        <span>💣 დარჩა <b style={{ color: INK, fontSize: 14 }} data-testid="mine-left">{room.bombsLeft}/{room.bombsTotal}</b></span>
        <span data-testid="mine-round">{format === 'series' ? `რაუნდი ${room.round}/${room.settings.rounds}` : format === 'last' ? `დარჩა ${alive.length} · რაუნდი ${room.round}` : 'ერთი რაუნდი'}</span>
        <span aria-label="რიგის მიმართულება">{room.dir === 1 ? 'რიგი →' : '← რიგი'}</span>
      </div>

      {!punishing && (
        <div className="flex flex-col items-center text-center flex-shrink-0" style={{ ...panel, padding: '8px 12px', gap: 4, border: `1px solid ${myMove ? ACCENT : LINE}`, boxShadow: room.phase === 'turn' ? `0 0 ${Math.round(34 * danger)}px rgba(255,60,50,${Math.min(.8, danger * 1.6)})` : 'none' }} data-testid="mine-card">
          <p className="font-display font-black w-full truncate" style={{ fontSize: 16, margin: 0, color: myMove ? ACCENT : INK }} data-testid="mine-status">
            {room.phase === 'intro' ? 'ნაღმები ჩაიმალა…' : room.phase === 'round' ? 'ყველა ნაღმი ნაპოვნია! ახალი დაფა…' : room.phase === 'boom' ? '💥 ბუუუმ!'
              : room.phase === 'pick' ? (myMove ? '👉 აირჩიე, ვინ გახსნის' : <><Who room={room} id={current!} /> ირჩევს, ვინ გახსნის</>)
                : myMove ? (room.owe > 1 ? `შენი სვლაა — გახსენი ${room.owe} ყუთი!` : 'შენი სვლაა — გახსენი ყუთი') : <><Who room={room} id={current!} /> ხსნის{room.owe > 1 ? ` ×${room.owe}` : ''}</>}
          </p>
          {(room.phase === 'turn' || room.phase === 'pick') && <div className="w-full flex items-center" style={{ gap: 6 }}>
            <div className="flex-1"><Fuse left={left} total={room.phase === 'turn' ? room.settings.turnSecs * 1000 : PHASE_MS.pick} hot={secs <= 5} /></div>
            <span className="font-mono flex-shrink-0" style={{ fontSize: 13, color: secs <= 5 ? RED : MUTE, minWidth: 30 }} data-testid="mine-secs">{secs}წმ</span>
          </div>}
          <News room={room} meId={meId} />
        </div>
      )}

      <div ref={stage} className="flex flex-col flex-shrink-0" style={{ scrollMarginBottom: 8 }}>
      {punishing ? <Punishment room={room} meId={meId} secs={secs} left={left} />
        : room.phase === 'pick' && myMove ? <div style={panel} data-testid="mine-pick"><Names room={room} ids={alive.filter(id => id !== meId)} meId={meId} testId="mine-pick-name" onChoose={to => { void act('choose', { turn: room.turn, to }); }} /></div>
          : <Board room={room} meId={meId} onOpen={box => { haptic('tap'); void act('open', { turn: room.turn, box }); }} />}
      </div>

      {room.me.radar && !punishing && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: GREEN }} data-testid="mine-radar">📡 რიგი {room.me.radar.row + 1}: {room.me.radar.bombs.length ? `${room.me.radar.bombs.length} ნაღმი (მონიშნულია)` : 'სუფთაა'} — მხოლოდ შენ ხედავ</p>}
      {room.me.shield && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: ACCENT }}>🛡️ ფარი გაქვს: შემდეგ ნაღმს შთანთქავს</p>}

      <Strip room={room} meId={meId} onPick={onPick} />

      {room.me.canGuess && (
        <div className="flex flex-col" style={{ ...panel, gap: 6, padding: 10 }} data-testid="mine-guess">
          <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: MUTE }}>🔮 ვინ აფეთქდება შემდეგი? (მხოლოდ საამაყოდ)</p>
          <Names room={room} ids={alive} meId={meId} chosen={room.me.guess} testId="mine-guess-name" onChoose={target => { void act('guess', { target }); }} />
        </div>
      )}
      {room.hostId === meId && (
        <button type="button" onClick={() => { if (window.confirm('დავასრულოთ და ვნახოთ შედეგები?')) void act('end'); }} data-testid="mine-end" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5 })}>🏁 დასრულება და შედეგები</button>
      )}
      {blast && <Blast name={blast} calm={calm} />}
    </motion.div>
  );
}

function CustomList({ saved, isHost, onSave }: { saved: string[]; isHost: boolean; onSave: (lines: string[]) => void }) {
  const [text, setText] = useState(saved.join('\n'));
  const joined = saved.join('\n');
  useEffect(() => { setText(joined); }, [joined]);
  if (!isHost) return saved.length ? <ol className="font-mono" style={{ fontSize: 12.5, margin: 0, paddingLeft: 20, lineHeight: 1.5, overflowWrap: 'anywhere' }} data-testid="mine-custom-list">{saved.map(x => <li key={x}>{x}</li>)}</ol> : <p className="font-mono" style={{ fontSize: 12.5, color: MUTE, margin: 0 }}>ჰოსტი ჯერ წერს…</p>;
  const lines = text.split('\n').map(x => x.trim()).filter(Boolean);
  const dirty = lines.join('\n') !== joined;
  return (
    <div className="flex flex-col" style={{ gap: 6 }}>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={2400} placeholder={'თითო სასჯელი ახალ ხაზზე\nმაგ.: იმღერე ერთი კუპლეტი'} aria-label="შენი სასჯელები" data-testid="mine-custom"
        className="w-full outline-none" style={{ fontSize: 16, borderRadius: 12, padding: 10, background: 'rgba(0,0,0,.35)', color: INK, border: `1px solid ${LINE}`, resize: 'vertical' }} />
      <button type="button" disabled={!dirty} onClick={() => onSave(lines)} data-testid="mine-custom-save" className="font-display font-bold" style={btn(dirty ? PRIMARY : QUIET, dirty ? '#1c0d05' : MUTE, { fontSize: 13, minHeight: 44 })}>{dirty ? 'შენახვა' : `✓ შენახულია · ${saved.length}`}</button>
    </div>
  );
}

function Lobby({ room, meId, onPick }: { room: MineState; meId: string; onPick: (p: MinePlayerView) => void }) {
  const { act, setSettings, clearError } = useMineStore.getState();
  const error = useMineStore(s => s.error);
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === meId;
  const s = room.settings;
  const me = playerOf(room, meId);
  const link = `${window.location.origin}/?mine=${room.code}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'ნაღმი', url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    } catch { /* closed the sheet */ }
  };
  const chip = (on: boolean, label: string, testId: string, tap: () => void, off = false) => (
    <button key={testId} type="button" disabled={!isHost || off} aria-pressed={on} data-testid={testId} onClick={tap} className="font-display font-bold"
      style={btn(on ? PRIMARY : QUIET, on ? '#1c0d05' : INK, { fontSize: 13, minHeight: 44, minWidth: 44, padding: '6px 4px', opacity: off ? .25 : !isHost && !on ? .45 : 1 })}>{label}</button>
  );
  const row = (title: string, cols: number, chips: JSX.Element[]) => (
    <div><p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '0 0 4px' }}>{title}</p><div className="grid" style={{ gap: 6, gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>{chips}</div></div>
  );
  const head = (text: string) => <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: ACCENT }}>{text}</p>;
  const cap = Math.min(5, Math.floor(s.boxes / 2));
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <VgWaiting prefix="mine" accent={ACCENT} accent2="#8a1f1f" room={room} players={room.players} minPlayers={2} onPick={onPick}
        onStart={() => { void act('start'); }} error={error} clearError={clearError} startLabel="💣 თამაშის დაწყება"
        chips={[{ label: `${s.boxes} ყუთი` }, { label: `${s.bombs} ნაღმი` }, { label: s.format === 'one' ? 'ერთი რაუნდი' : s.format === 'series' ? `${s.rounds} რაუნდი` : 'ბოლო გადარჩენილი' }, { label: `სვლა ${s.turnSecs} წმ` }]}
        intro={<div style={{ ...panel, textAlign: 'center' }}><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>{MINE_LINE}</p></div>}
        rowExtra={p => p.userId !== room.hostId ? <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: p.ready ? ACCENT : MUTE, paddingRight: 8 }}>{p.ready ? '✓ მზადაა' : '…'}</span> : null}
        settings={<>
          {!room.amSpectator && !isHost && me && (
            <button type="button" onClick={() => { void act('ready', { ready: !me.ready }); }} data-testid="mine-ready" aria-pressed={me.ready} className="w-full font-display font-black"
              style={btn(me.ready ? PRIMARY : 'rgba(255,138,61,.14)', me.ready ? '#1c0d05' : ACCENT, { minHeight: 52, fontSize: 16, border: `1px solid ${ACCENT}` })}>{me.ready ? '✓ მზად ვარ' : 'მზად ვარ'}</button>
          )}
          <button type="button" onClick={() => { void share(); }} data-testid="mine-link" className="w-full font-mono" style={btn('rgba(255,138,61,.14)', INK)}>{copied ? 'ბმული დაკოპირდა' : '🔗 მოსაწვევი ბმული'}</button>
          <div className="flex flex-col" style={{ ...panel, gap: 10 }} data-testid="mine-settings">
            {head('🧨 დაფა')}
            {row('ყუთები', 4, ([9, 16, 25, 36] as const).map(v => chip(s.boxes === v, String(v), `mine-set-boxes-${v}`, () => setSettings({ boxes: v }))))}
            {row('ნაღმები', 5, [1, 2, 3, 4, 5].map(v => chip(s.bombs === v, String(v), `mine-set-bombs-${v}`, () => setSettings({ bombs: v }), v > cap)))}
            {row('ფორმატი', 3, ([['one', '1 რაუნდი'], ['series', 'სერია'], ['last', 'გადარჩენა']] as const).map(([v, label]) => chip(s.format === v, label, `mine-set-format-${v}`, () => setSettings({ format: v }))))}
            {s.format === 'series' && row('რაუნდები', 3, ([3, 5, 7] as const).map(v => chip(s.rounds === v, String(v), `mine-set-rounds-${v}`, () => setSettings({ rounds: v }))))}
            {s.format === 'last' && <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>აფეთქებული თამაშიდან გადის — ბოლომდე ერთი რჩება.</p>}
            {row('სვლის დრო', 3, ([10, 15, 30] as const).map(v => chip(s.turnSecs === v, `${v} წმ`, `mine-set-turnSecs-${v}`, () => setSettings({ turnSecs: v }))))}
          </div>
          <div className="flex flex-col" style={{ ...panel, gap: 10 }} data-testid="mine-punish-settings">
            {head('🎭 სასჯელი')}
            {row('საიდან', 3, ([['preset', 'მზა სია'], ['custom', 'ჩემი'], ['vote', 'ურჩევენ']] as const).map(([v, label]) => chip(s.source === v, label, `mine-set-source-${v}`, () => setSettings({ source: v }))))}
            {s.source === 'vote' && <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>«ბომბის მსხვერპლს სხვები ურჩევენ»: სამი ვარიანტიდან ხმის მიცემით.</p>}
            {s.source === 'custom' ? <CustomList saved={s.custom} isHost={isHost} onSave={custom => setSettings({ custom })} />
              : row('კატეგორიები', 2, CATS.map(c => { const on = s.cats.includes(c.id); return chip(on, c.label, `mine-set-cat-${c.id}`, () => setSettings({ cats: on ? s.cats.filter(x => x !== c.id) : [...s.cats, c.id] })); }))}
          </div>
          <div className="flex flex-col" style={{ ...panel, gap: 6 }} data-testid="mine-special-settings">
            {head('🎁 სპეციალური ყუთები')}
            {SPECIALS.map(x => { const on = s.specials.includes(x.id); return (
              <button key={x.id} type="button" disabled={!isHost} aria-pressed={on} data-testid={`mine-set-special-${x.id}`} onClick={() => setSettings({ specials: on ? s.specials.filter(v => v !== x.id) : [...s.specials, x.id] })} className="flex items-center text-left"
                style={btn(on ? 'rgba(255,138,61,.18)' : QUIET, INK, { gap: 10, padding: '6px 10px', border: `1px solid ${on ? ACCENT : 'rgba(255,255,255,.1)'}` })}>
                <span aria-hidden style={{ fontSize: 20, opacity: on ? 1 : .45 }}>{x.icon}</span>
                <span className="min-w-0 flex-1"><b className="font-display block" style={{ fontSize: 13.5 }}>{x.name}</b><span className="font-mono block" style={{ fontSize: 11.5, color: MUTE, lineHeight: 1.35 }}>{x.text}</span></span>
                <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: on ? ACCENT : MUTE }}>{on ? 'ჩართ.' : 'გამორთ.'}</span>
              </button>
            ); })}
          </div>
          {room.startBlock && <p className="font-mono text-center" style={{ fontSize: 12, color: '#ffcf5c', margin: 0 }} data-testid="mine-start-block">{room.startBlock}</p>}
        </>} />
    </div>
  );
}

function Results({ room, meId, isHost, onExit }: { room: MineState; meId: string; isHost: boolean; onExit: () => void }) {
  const fin = room.final;
  if (!fin) return null;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="mine-results">
      {fin.awards.length > 0 && <div className="flex flex-col" style={{ ...panel, gap: 8, border: `1px solid ${ACCENT}88` }} data-testid="mine-awards">
        {fin.awards.map(a => (
          <div key={a.label} className="flex items-center" style={{ gap: 10 }}>
            <span aria-hidden style={{ fontSize: 24 }}>{a.icon}</span>
            <span className="min-w-0 flex-1"><span className="font-mono block" style={{ fontSize: 12, color: MUTE }}>{a.label}</span><span className="font-display font-black block" style={{ fontSize: 15, color: ACCENT, overflowWrap: 'anywhere' }}>{a.names}</span></span>
            <span className="font-display font-black flex-shrink-0" style={{ fontSize: 15 }}>{a.n}</span>
          </div>
        ))}
      </div>}
      <GameResults title="ნაღმი" accent={ACCENT} mine={meId} isHost={isHost} spectator={room.amSpectator} shareTitle="ნაღმი · voidmafia.one" returnSecs={90} rematchLabel="თავიდან თამაში"
        onRematch={() => { void useMineStore.getState().act('rematch'); }} onLobby={() => { void toLobbyTable('mine', room.id); }} onExit={onExit}
        rows={fin.ranking.map(r => { const p = playerOf(room, r.id); return { userId: r.id, name: p?.nickname ?? '?', avatar: p?.avatar, avatarUrl: p?.avatarUrl, frame: p?.frame, place: r.place, score: r.points, extra: `✓${r.safe} 💥${r.hits} 🎭${r.done}` }; })}
        more={<p className="font-mono text-center" style={{ fontSize: 12, color: MUTE, margin: 0 }}>✓ უსაფრთხოდ გახსნილი ყუთი · 💥 აფეთქება · 🎭 შესრულებული სასჯელი</p>} />
    </div>
  );
}

export function RoomScreen({ onLeft, hidden, nickname }: { onLeft: () => void; hidden: boolean; nickname: string }) {
  const room = useMineStore(s => s.room);
  const stateAt = useMineStore(s => s.stateAt);
  const nudgedBy = useMineStore(s => s.nudgedBy);
  const error = useMineStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useMineStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `mine_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  const myTurn = !!room && room.currentId === meId && (room.phase === 'turn' || room.phase === 'pick');
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status === 'lobby') return; const t = setTimeout(clearError, 3000); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const playing = room.status === 'play';
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: MinePlayerView) => setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : myTurn ? '💣 შენი სვლაა' : `💣 ${room.bombsLeft} ნაღმი`);
    return (
      <RoomPill icon="💣" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const title = room.status === 'lobby' ? 'ოთახი' : room.status === 'results' ? 'შედეგი' : 'ნაღმი';
  return (
    <>
      <Shell title={title} sub={amSpectator ? 'უყურებ და უსმენ' : room.status === 'lobby' ? nickname : `${room.settings.boxes} ყუთი`} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        <VgSeatBar store={useMineStore} accent={ACCENT} room={room} />
        {error && room.status !== 'lobby' && <p className="font-mono text-center" role="alert" onClick={clearError} data-testid="mine-error" style={{ fontSize: 12.5, color: RED, margin: '0 12px 4px' }}>{error}</p>}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ overflowX: 'hidden' }}>
          {room.status === 'lobby' && <Lobby room={room} meId={meId} onPick={pickPlayer} />}
          {playing && <Play room={room} stateAt={stateAt} meId={meId} onPick={pickPlayer} />}
          {room.status === 'results' && <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '4px 16px 90px' }}><Results room={room} meId={meId} isHost={isHost && !amSpectator} onExit={() => setExit(true)} /></div>}
        </div>
      </Shell>
      <RoomGuide game="mine" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="mine" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} myTurn={playing && myTurn} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );
}
