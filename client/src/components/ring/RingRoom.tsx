import { useEffect, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useRingStore, myId } from '@/store/ringStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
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
import type { RingState, RingPlayerView, Vote } from '@/types/ring';
import { ACCENT, RUBY, GREEN, INK, MUTE, LINE, PANEL, CATS, PREFIX_LINE, RING_LINE, RingMark, TimeBar, useLeft } from './ringUi';

const TONE = toneOf(ACCENT);
const panel: CSSProperties = { background: PANEL, border: `1px solid ${LINE}`, borderRadius: 18, padding: 12 };
const btn = (bg: string, ink = '#1c0d05', extra: CSSProperties = {}): CSSProperties => ({ minHeight: 46, borderRadius: 14, background: bg, color: ink, fontSize: 14, padding: '8px 14px', border: '1px solid rgba(255,255,255,.14)', ...extra });
const PRIMARY = `linear-gradient(135deg,#ffd978,${ACCENT})`;
const dockBar: CSSProperties = { position: 'sticky', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 4px)', zIndex: 6, gap: 6, padding: 4, margin: '0 -4px', borderRadius: 18, background: 'rgba(13,7,18,.9)' };
const playerOf = (room: RingState, id: string) => room.players.find(p => p.userId === id);
const nameIn = (room: RingState, id: string) => playerOf(room, id)?.nickname ?? 'მოთამაშე';
const Who = ({ room, id }: { room: RingState; id: string }) => <TableName userId={id} name={nameIn(room, id)} />;

/** Where each seat stands, in percent of the square: the viewer (when seated) at the bottom, the rest round from there. */
export function seatSpots(seats: string[], meId: string): { spots: Map<string, { x: number; y: number }>; size: number } {
  const n = Math.max(1, seats.length);
  const size = n <= 6 ? 56 : n <= 9 ? 48 : n <= 12 ? 42 : 36;
  const first = Math.max(0, seats.indexOf(meId));
  const spots = new Map<string, { x: number; y: number }>();
  seats.forEach((id, i) => {
    const a = Math.PI / 2 + (((i - first + n) % n) / n) * Math.PI * 2;
    spots.set(id, { x: 50 + 40 * Math.cos(a), y: 48.5 + 39 * Math.sin(a) });
  });
  return { spots, size };
}

function Circle({ room, meId, secs, selected, onSeat }: { room: RingState; meId: string; secs: number; selected: string | null; onSeat: (p: RingPlayerView) => void }) {
  const { spots, size } = seatSpots(room.seats, meId);
  const n = room.seats.length;
  const pass = room.pass;
  const at = pass ? pass.to : room.holderId;
  const spot = at ? spots.get(at) : null;
  const from = pass ? spots.get(pass.from) : null;
  const choosing = room.phase === 'hold' && room.holderId === meId;
  // the ring rides on the shoulder of whoever has it: a little toward the middle
  const rest = (s: { x: number; y: number }) => ({ x: s.x + (50 - s.x) * 0.19, y: s.y + (50 - s.y) * 0.19 });
  const target = spot ? rest(spot) : null;
  const start = from ? rest(from) : null;
  const pct = (v: number) => `${v}%`;
  return (
    <div className="relative mx-auto w-full flex-shrink-0" style={{ maxWidth: 'min(372px, max(280px, 45vh))', aspectRatio: '1 / 1' }} data-testid="ring-circle">
      <div aria-hidden className="absolute rounded-full" style={{ inset: '9.5%', border: `2px dashed ${LINE}`, background: 'radial-gradient(circle, rgba(240,184,73,.1), transparent 68%)' }} />
      <div className="absolute flex flex-col items-center justify-center text-center" style={{ inset: '27%', pointerEvents: 'none' }}>
        {room.phase !== 'intro' && at && <>
          <p className="font-display font-black w-full truncate" style={{ fontSize: 15, margin: 0, color: at === meId ? ACCENT : INK }} data-testid="ring-at">{at === meId ? 'შენ' : <Who room={room} id={at} />}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: MUTE }}>{room.phase === 'hold' ? 'ირჩევს' : room.phase === 'guess' ? 'მიიღო ბეჭედი' : 'იცავს თავს 🎤'}</p>
        </>}
        <p className="font-display font-black" style={{ fontSize: 30, margin: 0, lineHeight: 1.2, color: secs <= 5 ? RUBY : ACCENT }} data-testid="ring-secs">{secs}</p>
      </div>
      {room.seats.map(id => {
        const p = playerOf(room, id);
        const s = spots.get(id)!;
        if (!p) return null;
        const can = choosing && room.me.targets.includes(id);
        const picked = selected === id;
        const lit = at === id;
        const mark = room.phase === 'defend' && pass ? (pass.yes.includes(id) ? '👍' : pass.no.includes(id) ? '✋' : null) : room.phase === 'guess' && pass?.guessed.includes(id) ? '✓' : null;
        return (
          <button key={id} type="button" onClick={() => onSeat(p)} data-testid={can ? 'ring-target' : 'ring-seat'} data-id={id} aria-pressed={picked} aria-label={p.nickname}
            className="absolute flex flex-col items-center active:scale-95" style={{ left: pct(s.x), top: pct(s.y), width: n > 12 ? '17%' : n > 8 ? '20%' : '26%', marginTop: -size / 2, transform: 'translateX(-50%)', minHeight: 44, background: 'none', border: 0, padding: 0,
              opacity: p.left ? 0.25 : choosing && !can && id !== meId ? 0.38 : p.connected ? 1 : 0.55 }}>
            <span className="relative inline-flex rounded-full" style={{ padding: 2, background: picked ? RUBY : lit ? ACCENT : can ? 'rgba(240,184,73,.45)' : 'transparent', boxShadow: picked ? `0 0 16px ${RUBY}` : lit ? `0 0 18px ${ACCENT}` : 'none' }}>
              <PlayerAvatar pid={id} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} />
              {mark && <span className="absolute" style={{ right: -6, bottom: -4, fontSize: 14, color: GREEN, filter: 'drop-shadow(0 1px 2px #000)' }}>{mark}</span>}
            </span>
            <span className="font-mono block w-full truncate text-center" style={{ fontSize: 12, lineHeight: 1.25, color: id === meId ? ACCENT : INK }}>{id === meId ? 'შენ' : p.nickname}</span>
          </button>
        );
      })}
      {target && (
        <motion.div key={`fly-${room.done}`} aria-hidden data-testid="ring-flying" data-at={at} className="absolute" style={{ width: 0, height: 0, zIndex: 5, pointerEvents: 'none' }}
          initial={start ? { left: pct(start.x), top: pct(start.y) } : { left: pct(target.x), top: pct(target.y) }}
          animate={pass && start ? { left: [pct(start.x), pct(50), pct(target.x)], top: [pct(start.y), pct(46), pct(target.y)], scale: [1, 2.1, 1], rotate: [0, 200, 360] } : { left: pct(target.x), top: pct(target.y), scale: 1 }}
          transition={{ duration: 0.95, ease: 'easeInOut' }}>
          <div style={{ marginLeft: -17, marginTop: -17, filter: `drop-shadow(0 0 7px ${ACCENT})` }}><RingMark size={34} /></div>
        </motion.div>
      )}
    </div>
  );
}

function Play({ room, stateAt, meId, onPick }: { room: RingState; stateAt: number; meId: string; onPick: (p: RingPlayerView) => void }) {
  const { act } = useRingStore.getState();
  const [selected, setSelected] = useState<string | null>(null);
  const left = useLeft(room.left, stateAt);
  const secs = Math.ceil(left / 1000);
  const pass = room.pass;
  const mine = room.me.playing && room.holderId === meId && room.phase === 'hold';
  const secret = room.settings.mode === 'secret';
  const total = room.phase === 'hold' ? room.settings.turnSecs * 1000 : room.phase === 'guess' ? 18000 : room.phase === 'defend' ? 15000 : 3500;
  useEffect(() => { setSelected(null); }, [room.turn, room.phase]);
  // the ring in the air, for everybody; the one it lands on also feels it arrive
  const flight = pass?.n ?? 0;
  // the three questions come up once the ring has landed, so they never hide its way there
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!flight) return;
    setLanded(false);
    const l = window.setTimeout(() => setLanded(true), 1100);
    return () => window.clearTimeout(l);
  }, [flight]);
  useEffect(() => {
    if (!flight) return;
    fx.ringFly();
    if (useRingStore.getState().room?.pass?.to !== meId) return;
    const t = window.setTimeout(() => fx.yourTurn(), 950);
    return () => window.clearTimeout(t);
  }, [flight, meId]);
  useTurnFx(mine);
  useCountdownFx(secs, mine);

  const onSeat = (p: RingPlayerView) => {
    if (!mine) return onPick(p);
    if (room.me.targets.includes(p.userId)) { haptic('selection'); setSelected(p.userId); }
    else if (p.userId === room.giverId) useRingStore.setState({ error: 'ბეჭედს იქვე ვერ დააბრუნებ — აირჩიე სხვა.' });
    else if (p.userId !== meId) onPick(p);
  };
  const give = () => { if (selected) void act('give', { turn: room.turn, to: selected }); };
  const vote = (v: Vote) => { haptic('tap'); void act('vote', { turn: room.turn, v }); };

  const question = room.phase === 'hold' ? room.question : pass?.q ?? null;
  const guessing = room.phase === 'guess' && !!pass;
  const canGuess = guessing && room.me.playing && pass!.from !== meId;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 12px 24px', gap: 8 }} data-testid="ring-play">
      <div className="flex items-center justify-between font-mono" style={{ fontSize: 12, color: MUTE }}>
        <span>💍 გადაცემა <b style={{ color: INK, fontSize: 14 }} data-testid="ring-count">{Math.min(room.settings.passes, room.phase === 'hold' || room.phase === 'intro' ? room.done + 1 : room.done)}/{room.settings.passes}</b></span>
        <span>{secret ? '🤫 საიდუმლო' : '👁 ღია'}</span>
      </div>
      <TimeBar left={left} total={total} hot={left < 6000} />

      <div className="flex flex-col items-center justify-center text-center" style={{ ...panel, padding: '8px 12px', minHeight: 92, border: `1px solid ${mine ? ACCENT : LINE}` }} data-testid="ring-card">
        {room.phase === 'intro' ? <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, lineHeight: 1.5 }}>წრე შეიკრა. ბეჭედი იწყებს მოგზაურობას…</p>
          : guessing ? <>
            <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: ACCENT }}>{canGuess ? 'რომელი კითხვა იყო?' : 'სხვები გამოიცნობენ…'}</p>
            {pass!.from === meId && <p className="font-mono" style={{ fontSize: 12.5, margin: '4px 0 0', color: MUTE, overflowWrap: 'anywhere' }}>შენი იყო: «…ვინც {pass!.q}»</p>}
          </> : question ? <>
            <p className="font-mono" style={{ fontSize: 12, margin: 0, color: MUTE }}>{PREFIX_LINE}</p>
            <p className="font-display font-black" style={{ fontSize: 17, margin: '4px 0 0', lineHeight: 1.35, overflowWrap: 'anywhere' }} data-testid="ring-question">…{question}</p>
          </> : <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, lineHeight: 1.5 }} data-testid="ring-hidden">🤫 კითხვას მხოლოდ {room.holderId ? <Who room={room} id={room.holderId} /> : 'ბეჭდის მფლობელი'} ხედავს</p>}
        {pass?.auto && <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: RUBY }}>⏰ დრო გავიდა — ბეჭედი შემთხვევით გადავიდა</p>}
      </div>

      <Circle room={room} meId={meId} secs={secs} selected={selected} onSeat={onSeat} />

      {guessing && landed && (
        <div className="flex flex-col" style={{ ...dockBar, gap: 6 }} data-testid="ring-options">
          {pass!.options.map((q, i) => (
            <button key={q} type="button" disabled={!canGuess || pass!.myGuess !== null} onClick={() => { haptic('tap'); void act('guess', { turn: room.turn, index: i }); }} data-testid="ring-option" className="font-display font-bold text-left"
              style={btn(pass!.myGuess === i ? PRIMARY : '#1c0f1e', pass!.myGuess === i ? '#1c0d05' : INK, { fontSize: 13.5 })}>…{q}</button>
          ))}
        </div>
      )}

      {mine && (
        <div className="flex" style={dockBar}>
          <button type="button" disabled={!selected} onClick={give} data-testid="ring-give" className="flex-1 min-w-0 truncate font-display font-black disabled:opacity-50" style={btn(PRIMARY, '#1c0d05', { minHeight: 52, fontSize: 15 })}>
            {selected ? <>💍 გადაეცი: {nameIn(room, selected)}</> : 'აირჩიე წრეში, ვის გადასცემ'}
          </button>
          {room.me.canSwap && <button type="button" onClick={() => { void act('swap', { turn: room.turn }); }} data-testid="ring-swap" aria-label="კითხვის შეცვლა (ერთხელ)" className="font-mono flex-shrink-0" style={btn('#1c0f1e', INK, { fontSize: 12, padding: '4px 10px' })}>🔄 სხვა<br />კითხვა</button>}
        </div>
      )}

      {room.phase === 'defend' && pass && (
        <div className="flex flex-col" style={{ ...dockBar, gap: 6 }} data-testid="ring-defend">
          {secret && !pass.auto && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: GREEN }} data-testid="ring-right">{pass.right.length ? `🔮 გამოიცნო: ${pass.right.map(id => nameIn(room, id)).join(', ')}` : '🔮 ვერავინ გამოიცნო'}</p>}
          <div className="grid grid-cols-2" style={{ gap: 6 }}>
            {([['yes', 'დამსახურებულია', GREEN, pass.yes.length], ['no', 'არა!', RUBY, pass.no.length]] as const).map(([v, label, color, count]) => (
              <button key={v} type="button" disabled={!room.me.playing || pass.to === meId} onClick={() => vote(v)} aria-pressed={pass.myVote === v} data-testid={`ring-vote-${v}`} className="font-display font-black active:scale-95"
                style={btn(pass.myVote === v ? color : '#1c0f1e', pass.myVote === v ? '#14070c' : color, { border: `1px solid ${color}88`, fontSize: 12.5, padding: '6px 2px', whiteSpace: 'nowrap' })}>{label}{count ? ` ${count}` : ''}</button>
            ))}
          </div>
          {(pass.to === meId || room.hostId === meId) && <button type="button" onClick={() => { void act('defended', { turn: room.turn }); }} data-testid="ring-defended" className="font-display font-black" style={btn(pass.to === meId ? PRIMARY : '#1c0f1e', pass.to === meId ? '#1c0d05' : INK)}>{pass.to === meId ? 'ვთქვი — გავაგრძელოთ →' : 'შემდეგი →'}</button>}
        </div>
      )}

      {room.history.length > 0 && (
        <div className="flex flex-col" style={{ gap: 4 }} data-testid="ring-history">
          {[...room.history].reverse().slice(0, 4).map(h => (
            <p key={h.n} className="font-mono" style={{ ...panel, padding: '6px 10px', borderRadius: 12, margin: 0, fontSize: 12, color: MUTE, overflowWrap: 'anywhere' }}>
              <Who room={room} id={h.from} /> → <b style={{ color: INK }}><Who room={room} id={h.to} /></b>{h.auto ? ' (შემთხვევით)' : ` · …${h.q}`}
            </p>
          ))}
        </div>
      )}
      {room.hostId === meId && (
        <button type="button" onClick={() => { if (window.confirm('დავასრულოთ და ვნახოთ შედეგები?')) void act('end'); }} data-testid="ring-end" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5 })}>🏁 დასრულება და შედეგები</button>
      )}
    </div>
  );
}

function Lobby({ room, meId, onPick }: { room: RingState; meId: string; onPick: (p: RingPlayerView) => void }) {
  const { act, setSettings, clearError } = useRingStore.getState();
  const error = useRingStore(s => s.error);
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === meId;
  const s = room.settings;
  const me = playerOf(room, meId);
  const link = `${window.location.origin}/?ring=${room.code}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'ბეჭედი', url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    } catch { /* closed the sheet */ }
  };
  const chip = (on: boolean, label: string, testId: string, tap: () => void) => (
    <button key={testId} type="button" disabled={!isHost} aria-pressed={on} data-testid={testId} onClick={tap} className="font-display font-bold"
      style={btn(on ? PRIMARY : 'rgba(255,255,255,.06)', on ? '#1c0d05' : INK, { fontSize: 13, minHeight: 44, opacity: !isHost && !on ? .45 : 1 })}>{label}</button>
  );
  const row = (title: string, chips: JSX.Element[]) => (
    <div><p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '0 0 4px' }}>{title}</p><div className="flex flex-wrap" style={{ gap: 6 }}>{chips}</div></div>
  );
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <VgWaiting prefix="ring" accent={ACCENT} accent2="#8a2a55" room={room} players={room.players} minPlayers={3} onPick={onPick}
        onStart={() => { void act('start'); }} error={error} clearError={clearError} startLabel="💍 თამაშის დაწყება"
        chips={[{ label: s.mode === 'secret' ? 'საიდუმლო' : 'ღია' }, { label: `${s.passes} გადაცემა` }, { label: `სვლა ${s.turnSecs} წმ` }]}
        intro={<div style={{ ...panel, textAlign: 'center' }}><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>{RING_LINE}</p></div>}
        rowExtra={p => p.userId !== room.hostId ? <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: p.ready ? ACCENT : MUTE, paddingRight: 8 }}>{p.ready ? '✓ მზადაა' : '…'}</span> : null}
        settings={<>
          {!room.amSpectator && !isHost && me && (
            <button type="button" onClick={() => { void act('ready', { ready: !me.ready }); }} data-testid="ring-ready" aria-pressed={me.ready} className="w-full font-display font-black"
              style={btn(me.ready ? PRIMARY : 'rgba(240,184,73,.12)', me.ready ? '#1c0d05' : ACCENT, { minHeight: 52, fontSize: 16, border: `1px solid ${ACCENT}` })}>{me.ready ? '✓ მზად ვარ' : 'მზად ვარ'}</button>
          )}
          <button type="button" onClick={() => { void share(); }} data-testid="ring-link" className="w-full font-mono" style={btn('rgba(240,184,73,.14)', INK)}>{copied ? 'ბმული დაკოპირდა' : '🔗 მოსაწვევი ბმული'}</button>
          <div className="flex flex-col" style={{ ...panel, gap: 10 }} data-testid="ring-settings">
            {row('რეჟიმი', [chip(s.mode === 'open', '👁 ღია', 'ring-set-mode-open', () => setSettings({ mode: 'open' })), chip(s.mode === 'secret', '🤫 საიდუმლო', 'ring-set-mode-secret', () => setSettings({ mode: 'secret' }))])}
            {row('გადაცემების რაოდენობა', ([15, 25, 40] as const).map(v => chip(s.passes === v, String(v), `ring-set-passes-${v}`, () => setSettings({ passes: v }))))}
            {row('სვლის დრო', ([20, 30, 45, 60] as const).map(v => chip(s.turnSecs === v, `${v} წმ`, `ring-set-turnSecs-${v}`, () => setSettings({ turnSecs: v }))))}
            {row('კითხვების კატეგორიები', CATS.map(c => { const on = s.cats.includes(c.id); return chip(on, c.label, `ring-set-cat-${c.id}`, () => setSettings({ cats: on ? s.cats.filter(x => x !== c.id) : [...s.cats, c.id] })); }))}
          </div>
          {room.startBlock && <p className="font-mono text-center" style={{ fontSize: 12, color: '#ffcf5c', margin: 0 }} data-testid="ring-start-block">{room.startBlock}</p>}
        </>} />
    </div>
  );
}

function Results({ room, meId, isHost, onExit }: { room: RingState; meId: string; isHost: boolean; onExit: () => void }) {
  const fin = room.final;
  if (!fin) return null;
  const names = (ids: string[]) => ids.map(id => nameIn(room, id)).join(', ');
  const secret = room.settings.mode === 'secret';
  const got = (id: string) => fin.received.find(r => r.id === id)?.n ?? 0;
  const score = (id: string) => (secret ? playerOf(room, id)?.points ?? 0 : got(id));
  const ids = fin.titles.map(t => t.id);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="ring-results">
      <div className="flex flex-col" style={{ ...panel, gap: 8, textAlign: 'center', border: `1px solid ${ACCENT}88` }} data-testid="ring-awards">
        <div><p className="font-mono" style={{ fontSize: 12, margin: 0, color: MUTE }}>💍 ყველაზე ხშირად ერგო ბეჭედი</p>
          <p className="font-display font-black" style={{ fontSize: 18, margin: 0, color: ACCENT, overflowWrap: 'anywhere' }}>{fin.mostRing ? `${names(fin.mostRing.ids)} · ${fin.mostRing.n}-ჯერ` : '—'}</p></div>
        {secret && <div><p className="font-mono" style={{ fontSize: 12, margin: 0, color: MUTE }}>🔮 საუკეთესო გამომცნობი</p>
          <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: GREEN, overflowWrap: 'anywhere' }}>{fin.bestGuesser ? `${names(fin.bestGuesser.ids)} · ${fin.bestGuesser.n} სწორი` : 'ვერავინ გამოიცნო'}</p></div>}
      </div>
      <div className="flex flex-col" style={{ gap: 6 }} data-testid="ring-titles">
        {fin.titles.map(t => { const p = playerOf(room, t.id); return p ? (
          <details key={t.id} open={t.id === meId} style={{ ...panel, padding: '6px 10px' }}>
            <summary className="flex items-center" style={{ gap: 10, minHeight: 44, cursor: 'pointer', listStyle: 'none' }}>
              <PlayerAvatar pid={t.id} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
              <span className="min-w-0 flex-1">
                <span className="font-mono block truncate" style={{ fontSize: 12, color: MUTE }}><TableName userId={t.id} name={p.nickname} /></span>
                <span className="font-display font-black block truncate" style={{ fontSize: 14.5, color: ACCENT }} data-testid="ring-title">«{t.title}»</span>
              </span>
              <span className="font-display font-black flex-shrink-0" style={{ fontSize: 14 }}>💍 {got(t.id)}{t.questions.length ? ' ▾' : ''}</span>
            </summary>
            {t.questions.map(q => <p key={q} className="font-mono" style={{ fontSize: 12.5, margin: '2px 0 4px 44px', lineHeight: 1.45, overflowWrap: 'anywhere' }}>…ვინც {q}</p>)}
          </details>
        ) : null; })}
      </div>
      <GameResults title={secret ? 'გამომცნობები' : 'ბეჭედი'} accent={ACCENT} mine={meId} isHost={isHost} spectator={room.amSpectator} shareTitle="ბეჭედი · voidmafia.one" returnSecs={90} rematchLabel="თავიდან თამაში" noPodium={!secret}
        highlights={fin.mostRing ? [{ icon: '💍', label: 'ყველაზე მეტი ბეჭედი', who: names(fin.mostRing.ids) }] : []}
        onRematch={() => { void useRingStore.getState().act('rematch'); }} onLobby={() => { void toLobbyTable('ring', room.id); }} onExit={onExit}
        rows={ids.map(id => { const p = playerOf(room, id); return { userId: id, name: p?.nickname ?? '?', avatar: p?.avatar, avatarUrl: p?.avatarUrl, frame: p?.frame, place: 1 + ids.filter(o => score(o) > score(id)).length, score: score(id), extra: fin.titles.find(t => t.id === id)?.title ?? '' }; })} />
    </div>
  );
}

export function RoomScreen({ onLeft, hidden, nickname }: { onLeft: () => void; hidden: boolean; nickname: string }) {
  const room = useRingStore(s => s.room);
  const stateAt = useRingStore(s => s.stateAt);
  const nudgedBy = useRingStore(s => s.nudgedBy);
  const error = useRingStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useRingStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `ring_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  const myTurn = !!room && room.holderId === meId && room.phase === 'hold';
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status === 'lobby') return; const t = setTimeout(clearError, 3000); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const playing = room.status === 'play';
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: RingPlayerView) => setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : myTurn ? '💍 ბეჭედი შენთანაა' : `💍 ${room.done}/${room.settings.passes}`);
    return (
      <RoomPill icon="💍" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const title = room.status === 'lobby' ? 'ოთახი' : room.status === 'results' ? 'შედეგი' : 'ბეჭედი';
  return (
    <>
      <Shell title={title} sub={amSpectator ? 'უყურებ და უსმენ' : room.status === 'lobby' ? nickname : room.settings.mode === 'secret' ? 'საიდუმლო' : 'ღია'} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        <VgSeatBar store={useRingStore} accent={ACCENT} room={room} />
        {error && room.status !== 'lobby' && <p className="font-mono text-center" role="alert" onClick={clearError} data-testid="ring-error" style={{ fontSize: 12.5, color: RUBY, margin: '0 12px 4px' }}>{error}</p>}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ overflowX: 'hidden' }}>
          {room.status === 'lobby' && <Lobby room={room} meId={meId} onPick={pickPlayer} />}
          {playing && <Play room={room} stateAt={stateAt} meId={meId} onPick={pickPlayer} />}
          {room.status === 'results' && <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '4px 16px 90px' }}><Results room={room} meId={meId} isHost={isHost && !amSpectator} onExit={() => setExit(true)} /></div>}
        </div>
      </Shell>
      <RoomGuide game="ring" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      {}
      <TableDock prefix="ring" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} myTurn={playing && myTurn} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );
}
