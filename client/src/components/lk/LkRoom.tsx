import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useLkStore, myId, isWatching, type EmoteEntry } from '@/store/lkStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { haptic } from '@/lib/haptics';
import type { Color, LkSeatView, LkSettings, LkState } from '@/types/lk';
import { ACCENT, GOLD, RED, C, LK_CSS, useLeft } from './lkUi';
import { LkBoard, type Burst } from './LkBoard';
import { LkDice } from './LkDice';
import { PALETTE, COLOR_NAMES, pieceXY } from './lkGeom';
import { sfx, isMuted, setMuted } from './lkSound';

/**
 * ლუდო — the room: the lobby (seats, bots, the host's settings), the table (board, four corners with a face, a name and
 * a timer ring, the die next to whoever is rolling, emotes), and the results with the places. Watchers see the same and
 * cannot act.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '😍', '😎', '😡', '😭', '🤡'] as const;
const MEDAL = ['🥇', '🥈', '🥉', '4'];
const STEP_MS = 130;
const TUMBLE_MS = 780;

type Person = { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null };

// ── Small pieces ────────────────────────────────────────────────────────────────

function useBox<T extends HTMLElement>(): [React.RefObject<T>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox(b => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

function Face({ seat, size }: { seat: LkSeatView; size: number }) {
  if (seat.bot) {
    const p = PALETTE[seat.color]!;
    return <span style={{ width: size, height: size, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.55, background: `linear-gradient(135deg,${p.light},${p.dark})`, border: '2px solid rgba(255,255,255,.5)' }}>🤖</span>;
  }
  return <PlayerAvatar name={seat.nickname} avatar={seat.avatar} avatarUrl={seat.avatarUrl} frame={seat.frame} size={size} dim={!seat.connected && !seat.left} />;
}

/** A face with its ring: coloured always, running down the clock for whoever's turn it is. */
function Ring({ color, size, active, frac, thinking, children }: { color: Color; size: number; active: boolean; frac: number; thinking: boolean; children: React.ReactNode }) {
  const p = PALETTE[color]!;
  const R = size / 2 - 2.5, L = 2 * Math.PI * R;
  const hot = active && !thinking && frac < 0.25;
  return (
    <span style={{ position: 'relative', width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={p.dark} strokeWidth={4.5} opacity={0.9} />
        <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={hot ? '#fff' : active ? p.light : p.main} strokeWidth={4} strokeLinecap="round"
          strokeDasharray={L} strokeDashoffset={active && !thinking ? L * (1 - frac) : 0} style={{ transition: 'stroke-dashoffset .26s linear', animation: active && thinking ? 'lkYourTurn 1s ease-in-out infinite' : undefined }} />
      </svg>
      <span style={{ display: 'inline-flex', borderRadius: '50%', boxShadow: active ? `0 0 14px ${p.main}` : undefined }}>{children}</span>
    </span>
  );
}

function HomeDots({ seat }: { seat: LkSeatView }) {
  const p = PALETTE[seat.color]!;
  return (
    <span className="inline-flex" style={{ gap: 3 }} aria-label={`სახლში: ${seat.home}/4`}>
      {[0, 1, 2, 3].map(i => <i key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: i < seat.home ? p.main : 'rgba(255,255,255,.14)', border: `1px solid ${i < seat.home ? p.light : 'rgba(255,255,255,.25)'}` }} />)}
    </span>
  );
}

/** One corner: the face, the name, the pieces home, and the die when it is this player's turn. */
function Corner({ seat, room, side, meId, emote, left, onPick, die }: {
  seat: LkSeatView | null; room: LkState; side: 'l' | 'r'; meId: string; emote: EmoteEntry | undefined; left: { frac: number }; onPick: (p: LkSeatView) => void; die: React.ReactNode;
}) {
  if (!seat) return <div style={{ flex: 1 }} />;
  const g = room.game!;
  const active = g.turn === seat.color && room.status === 'play';
  const p = PALETTE[seat.color]!;
  const mine = seat.userId === meId;
  const label = seat.nickname.replace(/^ბოტი · /, '')
  const state = seat.place ? MEDAL[seat.place - 1] : seat.left ? '🚪' : seat.auto ? 'ავტო' : !seat.connected && !seat.bot ? '📴' : null;
  const face = (
    <button type="button" onClick={() => onPick(seat)} className="flex items-center" disabled={seat.bot} style={{ gap: 6, minWidth: 0, flexDirection: side === 'l' ? 'row' : 'row-reverse', textAlign: side === 'l' ? 'left' : 'right', opacity: seat.left ? 0.6 : 1, cursor: seat.bot ? 'default' : 'pointer' }} aria-label={seat.nickname}>
      <span style={{ position: 'relative' }}>
        <Ring color={seat.color} size={48} active={active} frac={left.frac} thinking={g.server}><Face seat={seat} size={38} /></Ring>
        {seat.userId === room.hostId && <span style={{ position: 'absolute', top: -7, [side === 'l' ? 'left' : 'right']: -3, transform: `rotate(${side === 'l' ? -18 : 18}deg)` }}><CrownIcon size={16} /></span>}
        {emote && <span key={emote.id} className="absolute pointer-events-none" style={{ left: '50%', top: -6, fontSize: 28, animation: 'lkShout 2.6s ease-out forwards', zIndex: 5 }}>{emote.e}</span>}
      </span>
      <span className="flex flex-col min-w-0" style={{ gap: 3, alignItems: side === 'l' ? 'flex-start' : 'flex-end' }}>
        <span className="font-display font-bold truncate" style={{ fontSize: 11.5, lineHeight: 1.1, maxWidth: 74, color: mine ? p.light : '#fff' }}>{seat.bot ? label : <TableName userId={seat.userId} name={label} />}</span>
        <span className="flex items-center" style={{ gap: 5 }}>
          <HomeDots seat={seat} />
          {state && <span className="font-mono" style={{ fontSize: state.length > 2 ? 9 : 13, lineHeight: 1, color: state === 'ავტო' ? GOLD : '#fff', background: state === 'ავტო' ? 'rgba(255,210,74,.16)' : undefined, borderRadius: 6, padding: state === 'ავტო' ? '1px 4px' : 0 }}>{state}</span>}
        </span>
      </span>
    </button>
  );
  return (
    <div className="flex items-center" style={{ flex: 1, minWidth: 0, gap: 6, flexDirection: side === 'l' ? 'row' : 'row-reverse', justifyContent: 'flex-start' }}>
      {face}
      <span style={{ marginLeft: side === 'l' ? 'auto' : 0, marginRight: side === 'r' ? 'auto' : 0 }}>{die}</span>
    </div>
  );
}

function EmoteTray({ onShout, onClose }: { onShout: (e: string) => void; onClose: () => void }) {
  return (
    <div className="flex items-center justify-center flex-wrap" style={{ gap: 4, padding: 6, borderRadius: 18, background: 'rgba(14,18,30,.97)', border: `1px solid ${C.line}`, boxShadow: '0 8px 24px rgba(0,0,0,.5)', maxWidth: 330 }}>
      {EMOTES.map(e => <button key={e} onClick={() => { onShout(e); onClose(); }} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 38, height: 38, borderRadius: 19, fontSize: 22, lineHeight: 1 }}>{e}</button>)}
    </div>
  );
}

function Confetti({ at }: { at: number }) {
  const bits = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2, d = 70 + ((i * 37) % 70);
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 20, rot: (i * 97) % 540 - 270, col: ['#e8362f', '#20ad54', '#f7c21b', '#2c76dc', '#fff', '#ff8cd8'][i % 6]!, w: 5 + (i % 3) * 2 };
  });
  return (
    <div key={at} className="absolute pointer-events-none" style={{ left: '50%', top: '50%', zIndex: 8 }} aria-hidden>
      {bits.map((b, i) => <i key={i} style={{ position: 'absolute', width: b.w, height: b.w * 1.6, background: b.col, borderRadius: 2, ['--dx' as string]: `${b.dx}px`, ['--dy' as string]: `${b.dy}px`, ['--rot' as string]: `${b.rot}deg`, animation: `lkConfetti ${0.9 + (i % 5) * 0.12}s ease-out forwards` }} />)}
    </div>
  );
}

// ── Lobby ───────────────────────────────────────────────────────────────────────

const ROWS: Array<{ key: keyof LkSettings; title: string; opts: Array<{ v: any; label: string }> }> = [
  { key: 'turnTime', title: 'სვლის დრო', opts: [{ v: 15, label: '15 წმ' }, { v: 25, label: '25 წმ' }, { v: 40, label: '40 წმ' }] },
  { key: 'needSix', title: 'გასასვლელად 6 უნდა', opts: [{ v: true, label: '🎲 6 უნდა' }, { v: false, label: 'ნებისმიერი' }] },
  { key: 'extraTurns', title: 'დამატებითი სვლა დაჭერაზე და სახლში შესვლაზე', opts: [{ v: true, label: '✅ ჩართულია' }, { v: false, label: 'გამორთული' }] },
  { key: 'botLevel', title: 'ბოტების სირთულე', opts: [{ v: 'easy', label: '🙂 მარტივი' }, { v: 'normal', label: '😎 ნორმალური' }] },
];

function Settings({ room, isHost }: { room: LkState; isHost: boolean }) {
  const { setSettings } = useLkStore.getState();
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="lk-settings">
        <Label>{isHost ? '⚙️ პარამეტრები (შენ ირჩევ)' : '⚙️ ჰოსტის პარამეტრები'}</Label>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {ROWS.map(r => (
            <div key={r.key}>
              <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{r.title}</p>
              <div className="flex flex-wrap" style={{ gap: 6 }}>
                {r.opts.map(o => {
                  const on = room.settings[r.key] === o.v;
                  return (
                    <button key={String(o.v)} disabled={!isHost} aria-pressed={on} data-testid={`lk-set-${r.key}-${o.v}`} onClick={() => { void setSettings({ [r.key]: o.v } as Partial<LkSettings>); }}
                      className="font-display font-bold active:scale-95 transition-transform" style={{ padding: '7px 12px', minHeight: 36, borderRadius: 12, fontSize: 12.5, color: on ? '#04201d' : C.ink, background: on ? `linear-gradient(135deg,${ACCENT},#22c55e)` : 'rgba(255,255,255,0.06)', border: `1px solid ${on ? 'transparent' : C.line}`, opacity: !isHost && !on ? 0.5 : 1 }}>{o.label}</button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Rules() {
  return (
    <Card style={{ padding: '10px 12px' }}>
      <Label>როგორ ვთამაშობთ</Label>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.6, margin: 0, color: C.ink }}>
        ფიგურის გასაყვანად 6 უნდა მოგივიდეს. 6-ზე, მოწინააღმდეგის ფიგურის დაჭერაზე და ფიგურის სახლში შეყვანაზე კიდევ ერთხელ აგორებ. სამი 6 ზედიზედ — სვლა იკარგება.<br />
        ⭐ და ფერადი უჯრები დაცულია. ორი ერთნაირი ფერის ფიგურა ერთ უჯრაზე ბლოკია. სახლში ზუსტი რიცხვით შედიხარ. ვინც პირველი შეიყვანს ოთხივეს — 🥇.
      </p>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, error, clearError, meId, onPick }: { room: LkState; isHost: boolean; amSpectator: boolean; error: string | null; clearError: () => void; meId: string; onPick: (s: LkSeatView) => void }) {
  const [copied, setCopied] = useState(false);
  const { start, addBot, removeBot } = useLkStore.getState();
  const free = room.maxPlayers - room.seats.length;
  const slots: Array<LkSeatView | null> = ([0, 2, 1, 3] as Color[]).map(c => room.seats.find(s => s.color === c) ?? null);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="lk-room-code" style={{ fontSize: 34, letterSpacing: 10, color: ACCENT }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="lk" code={room.code} /></div>}
      <div className="flex flex-col" style={{ gap: 6 }} data-testid="lk-seats">
        {slots.map((s, k) => {
          const color = ([0, 2, 1, 3] as Color[])[k]!;
          const p = PALETTE[color]!;
          if (!s) {
            const nextFree = room.seats.length < room.maxPlayers && slots.findIndex(x => !x) === k;
            return (
              <div key={`e${k}`} className="flex items-center" style={{ gap: 10, padding: '6px 10px', minHeight: 52, borderRadius: 16, border: `1px dashed ${p.main}88`, background: 'rgba(255,255,255,.03)' }}>
                <i style={{ width: 22, height: 22, borderRadius: '50%', background: `radial-gradient(circle at 35% 30%,${p.light},${p.main} 55%,${p.dark})`, opacity: 0.45 }} />
                <span className="font-mono flex-1" style={{ fontSize: 12.5, color: C.mute }}>{COLOR_NAMES[color]} · თავისუფალია</span>
                {isHost && !amSpectator && nextFree && <button onClick={() => { void addBot(); }} data-testid="lk-add-bot" className="font-display font-bold active:scale-95 transition-transform" style={{ minHeight: 36, padding: '0 12px', borderRadius: 12, fontSize: 12.5, color: GOLD, background: 'rgba(255,210,74,.12)', border: '1px solid rgba(255,210,74,.5)' }}>🤖 ბოტი</button>}
              </div>
            );
          }
          return (
            <Card key={s.userId} tone={s.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px' }}>
              <div className="flex items-center" style={{ gap: 10 }}>
                <i style={{ width: 22, height: 22, borderRadius: '50%', flexShrink: 0, background: `radial-gradient(circle at 35% 30%,${p.light},${p.main} 55%,${p.dark})`, boxShadow: '0 2px 5px rgba(0,0,0,.4)' }} />
                <button onClick={() => onPick(s)} disabled={s.bot} className="flex items-center flex-1 min-w-0 text-left" style={{ gap: 8 }}>
                  <Face seat={s} size={32} />
                  <span className="font-display font-bold truncate" style={{ fontSize: 14.5 }}><TableName userId={s.userId} name={s.nickname} />{s.userId === room.hostId ? ' 👑' : ''}{s.userId === meId ? <span className="font-mono" style={{ fontSize: 10, color: ACCENT }}> · შენ</span> : null}{s.bot ? <span className="font-mono" style={{ fontSize: 10, color: C.mute }}> · {s.level === 'easy' ? 'მარტივი' : 'ნორმალური'}</span> : null}</span>
                </button>
                {isHost && s.bot && !amSpectator && <button onClick={() => { void removeBot(s.userId); }} aria-label="ბოტის მოშორება" data-testid="lk-remove-bot" style={{ width: 36, height: 36, borderRadius: 18, fontSize: 14, color: RED, background: 'rgba(255,93,108,.1)', border: '1px solid rgba(255,93,108,.4)' }}>✕</button>}
              </div>
            </Card>
          );
        })}
        <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.seats.length}/{room.maxPlayers} · მინიმუმ 2 (ბოტებიც ითვლება)</p>
      </div>
      <Settings room={room} isHost={isHost && !amSpectator} />
      <Rules />
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="green" onClick={() => { void start(); }} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>🎲 თამაშის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
    </div>
  );
}

// ── The table ───────────────────────────────────────────────────────────────────

/** Sounds, shakes and bursts for what just happened (read from the changes between two states). */
function useTableFx(room: LkState | null, meId: string, setBursts: (f: (b: Burst[]) => Burst[]) => void, setConfetti: (n: number) => void, setSix: (n: number) => void, setTumble: (b: boolean) => void): void {
  const prev = useRef<{ id: string; seq: number; rollSeq: number; turn: Color; phase: string; status: string } | null>(null);
  const bid = useRef(1);
  useEffect(() => {
    const g = room?.game;
    if (!room || !g || room.status === 'lobby') { prev.current = null; return; }
    const p = prev.current;
    const now = { id: room.id, seq: g.last?.seq ?? 0, rollSeq: g.rollSeq, turn: g.turn, phase: g.phase, status: room.status };
    prev.current = now;
    if (!p || p.id !== room.id) return;
    if (g.rollSeq !== p.rollSeq) {
      sfx.roll(); setTumble(true);
      window.setTimeout(() => { setTumble(false); if (g.dice === 6) { sfx.six(); setSix(g.rollSeq); } }, TUMBLE_MS);
    }
    const ev = g.last;
    if (ev && ev.seq !== p.seq && ev.kind === 'move') {
      const steps = ev.from === -1 ? 1 : Math.min(ev.to! - ev.from!, 56);
      if (ev.from === -1) sfx.out();
      window.setTimeout(() => {
        if (ev.captured.length) {
          sfx.capture(); haptic('heavy');
          setBursts(b => [...b, ...ev.captured.map(c => { const [x, y] = pieceXY(c.color, c.from, c.piece); return { id: bid.current++, x, y, color: ev.color }; })]);
          window.setTimeout(() => setBursts(b => b.filter(x => x.id < bid.current - 6)), 900);
        }
        if (ev.home) { sfx.home(); setConfetti(Date.now()); }
      }, steps * STEP_MS + 80);
    }
    if (room.status === 'results' && p.status !== 'results') window.setTimeout(() => sfx.fanfare(), 900);
    if (room.myColor !== null && g.turn === room.myColor && g.phase === 'roll' && room.status === 'play' && (p.turn !== g.turn || p.phase !== 'roll') && !g.server) {
      window.setTimeout(() => { sfx.turn(); haptic('heavy'); try { navigator.vibrate?.([70, 40, 70]); } catch { /* not everywhere */ } }, 500);
    }
  }, [room, meId, setBursts, setConfetti, setSix, setTumble]);
}

function Play({ room, stateAt, meId, emotes, canAct, onPick, onTerminate }: {
  room: LkState; stateAt: number; meId: string; emotes: EmoteEntry[]; canAct: boolean; onPick: (s: LkSeatView) => void; onTerminate: () => void;
}) {
  const g = room.game!;
  const { roll, move, emote, setAuto } = useLkStore.getState();
  const [area, box] = useBox<HTMLDivElement>();
  const [busy, setBusy] = useState(false);
  const [tumble, setTumble] = useState(false);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [confetti, setConfetti] = useState(0);
  const [six, setSix] = useState(0);
  const [tray, setTray] = useState(false);
  const [muted, setM] = useState(isMuted());
  const [asked, setAsked] = useState(false);
  useTableFx(room, meId, setBursts, n => setConfetti(n), setSix, setTumble);
  const timeLeft = useLeft(g.left, stateAt);
  const frac = g.total > 0 ? Math.max(0, Math.min(1, timeLeft / g.total)) : 0;
  useEffect(() => { setAsked(false); }, [g.rollSeq, g.turn, g.phase]);
  const now = Date.now();

  const me = room.seats.find(s => s.userId === meId) ?? null;
  const myTurn = canAct && !!me && me.color === g.turn;
  const iRoll = myTurn && g.phase === 'roll' && !tumble && !busy && !asked;
  const picking = myTurn && g.phase === 'move' && !tumble && !busy;
  const legal = picking && !g.dead ? g.legal : [];
  const turnSeat = room.seats.find(s => s.color === g.turn)!;
  const short = box.h > 0 && box.h < 520;
  const rows = short ? 58 : 76;
  const pad = 8;
  const side = Math.max(160, Math.min(box.w - pad * 2, box.h - rows * 2 - 8, 640));
  const diceSize = short || side < 350 ? 44 : 52;

  const doRoll = useCallback(() => { if (!iRoll) return; setAsked(true); haptic('tap'); void roll(); }, [iRoll, roll]);
  const bySeat = (c: Color) => room.seats.find(s => s.color === c) ?? null;
  const emoteOf = (s: LkSeatView | null) => (s ? emotes.filter(e => e.u === s.userId && now - e.at < 2800).slice(-1)[0] : undefined);
  const dieFor = (s: LkSeatView | null) => {
    if (!s || s.color !== g.turn || room.status !== 'play') return <span style={{ width: diceSize + 8 }} />;
    const clickable = iRoll && s.userId === meId;
    return <LkDice value={g.dice} spin={g.rollSeq} size={diceSize} color={s.color} active={g.phase === 'roll' || clickable} faded={g.phase === 'roll' && !clickable && g.rollSeq > 0 && !tumble} onClick={clickable ? doRoll : undefined} />;
  };
  const corner = (c: Color, side2: 'l' | 'r') => {
    const s = bySeat(c);
    return <Corner key={c} seat={s} room={room} side={side2} meId={meId} emote={emoteOf(s)} left={{ frac }} onPick={onPick} die={dieFor(s)} />;
  };

  let hint: ReactNode;
  const tn = <TableName userId={turnSeat.userId} name={turnSeat.nickname} />;
  if (room.amSpectator || !me) hint = <>👁 უყურებ · {tn}-ის სვლაა</>;
  else if (me.place) hint = `${MEDAL[me.place - 1]} შენ უკვე დაამთავრე — უყურე დანარჩენებს`;
  else if (me.auto) hint = '🤖 ავტოპილოტი თამაშობს შენ მაგივრად';
  else if (myTurn && g.phase === 'roll') hint = g.sixes > 0 ? '🎲 6! გააგორე კიდევ ერთხელ' : '🎲 შენი რიგია — გააგორე!';
  else if (myTurn && g.dead) hint = g.sixes === 0 && g.dice === 6 ? '❌ სამი 6 ზედიზედ — სვლა იკარგება' : 'სვლა არ გაქვს — რიგი გადადის';
  else if (myTurn && legal.length > 1) hint = '👆 აირჩიე ფიგურა';
  else if (myTurn) hint = `სვლა: ${g.dice}`;
  else hint = <>{tn}{turnSeat.bot ? '' : '-ის'} {turnSeat.bot ? 'თამაშობს…' : 'რიგია'}</>;

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid="lk-play">
      <div ref={area} className="flex-1 min-h-0 flex flex-col items-center justify-center" style={{ padding: `0 ${pad}px` }}>
        <div style={{ width: side }}>
          <div className="flex items-center" style={{ height: rows, gap: 6 }}>{corner(1, 'l')}{corner(2, 'r')}</div>
          <div style={{ position: 'relative', width: side, height: side }}>
            <LkBoard seats={room.seats} turn={room.status === 'play' ? g.turn : null} movable={legal} myColor={room.myColor} onPick={p => { haptic('tap'); void move(p); }} side={side}
              bursts={bursts} stepMs={STEP_MS} onStep={() => sfx.step()} onBusy={setBusy} />
            {six > 0 && g.dice === 6 && <span key={six} className="absolute pointer-events-none font-display font-black" style={{ left: '50%', top: '50%', fontSize: 64, color: GOLD, textShadow: '0 4px 0 #8a4b00, 0 0 24px rgba(255,210,74,.8)', animation: 'lkSix 1.2s ease-out forwards', zIndex: 7 }}>6!</span>}
            {g.last?.kind === 'forfeit' && g.dead && <span key={`f${g.last.seq}`} className="absolute pointer-events-none font-display font-black text-center" style={{ left: '50%', top: '50%', fontSize: 20, color: '#fff', background: 'rgba(200,30,40,.92)', padding: '6px 12px', borderRadius: 12, animation: 'lkSix 1.8s ease-out forwards', zIndex: 7, whiteSpace: 'nowrap' }}>სამი 6 · რიგი იკარგება</span>}
            {confetti > 0 && <Confetti at={confetti} />}
          </div>
          <div className="flex items-center" style={{ height: rows, gap: 6 }}>{corner(0, 'l')}{corner(3, 'r')}</div>
        </div>
      </div>
      <div className="flex-shrink-0 flex flex-col items-center" style={{ gap: 6, padding: '0 12px calc(env(safe-area-inset-bottom, 0px) + 10px)' }}>
        <p className="font-display font-bold text-center" data-testid="lk-hint" style={{ margin: 0, fontSize: 14, minHeight: 20, color: myTurn ? PALETTE[g.turn]!.light : C.mute, animation: myTurn && (g.phase === 'roll' || legal.length > 1) ? 'lkYourTurn 1s ease-in-out infinite' : undefined }}>{hint}</p>
        <div className="flex items-center justify-center" style={{ gap: 8, position: 'relative' }}>
          {tray && <div style={{ position: 'absolute', bottom: 46, left: '50%', transform: 'translateX(-50%)', zIndex: 20 }}><EmoteTray onShout={emote} onClose={() => setTray(false)} /></div>}
          {!room.amSpectator && me && <button onClick={() => setTray(t => !t)} aria-label="რეაქციები" data-testid="lk-emote-btn" className="active:scale-90 transition-transform" style={{ width: 40, height: 40, borderRadius: 20, fontSize: 19, background: 'rgba(255,255,255,.1)', border: `1px solid ${C.line}` }}>💬</button>}
          <button onClick={() => { setMuted(!muted); setM(!muted); }} aria-label={muted ? 'ხმის ჩართვა' : 'ხმის გამორთვა'} aria-pressed={!muted} style={{ width: 40, height: 40, borderRadius: 20, fontSize: 17, background: 'rgba(255,255,255,.1)', border: `1px solid ${C.line}` }}>{muted ? '🔇' : '🔊'}</button>
          {me && !me.place && !room.amSpectator && (
            <button onClick={() => { void setAuto(!me.auto); }} data-testid="lk-auto" className="font-display font-bold active:scale-95 transition-transform"
              style={{ height: 40, padding: '0 12px', borderRadius: 20, fontSize: 12.5, color: me.auto ? '#1a1200' : GOLD, background: me.auto ? `linear-gradient(135deg,${GOLD},#ff9f1c)` : 'rgba(255,210,74,.1)', border: '1px solid rgba(255,210,74,.5)', whiteSpace: 'nowrap' }}>
              {me.auto ? '▶ დავბრუნდი' : '🤖 ავტო'}
            </button>
          )}
          {room.hostId === meId && !room.amSpectator && <button onClick={onTerminate} data-testid="lk-terminate" className="font-display font-bold active:scale-95 transition-transform" style={{ height: 40, padding: '0 12px', borderRadius: 20, fontSize: 12.5, color: '#ff8ca3', background: 'rgba(255,93,108,.1)', border: '1px solid rgba(255,93,108,.45)', whiteSpace: 'nowrap' }}>⛔ დასრულება</button>}
        </div>
      </div>
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────────────

function Results({ room, meId }: { room: LkState; meId: string }) {
  const rows = room.results ?? [];
  const winner = rows[0];
  const iWon = winner?.userId === meId;
  const seat = (id: string) => room.seats.find(s => s.userId === id);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="lk-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px', position: 'relative' }}>
        <div style={{ fontSize: 46, animation: 'lkBob 1.6s ease-in-out infinite' }}>🏆</div>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: GOLD }} data-testid="lk-winner">{iWon ? 'შენ მოიგე! 🎉' : winner ? <><TableName userId={winner.userId} name={winner.nickname} /> იგებს!</> : ''}</p>
        {iWon && <Confetti at={1} />}
      </Card>
      <p className="font-mono text-center" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>🏠 სახლში · ⚔️ დაიჭირა · 💔 დაუჭირეს · 6️⃣ ექვსიანები</p>
      {rows.map(r => {
        const s = seat(r.userId); const p = PALETTE[r.color]!;
        return (
          <Card key={r.userId} tone={r.userId === meId ? 'me' : r.place === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-black" style={{ fontSize: r.place <= 3 ? 24 : 16, width: 32, textAlign: 'center', color: C.mute }}>{MEDAL[r.place - 1] ?? r.place}</span>
              <i style={{ width: 14, height: 14, borderRadius: '50%', background: `radial-gradient(circle at 35% 30%,${p.light},${p.main} 55%,${p.dark})`, flexShrink: 0 }} />
              {s && <Face seat={s} size={30} />}
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={r.userId} name={r.nickname} />{r.userId === meId ? ' · შენ' : ''}</p>
                <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>🏠 {r.home}/4 · ⚔️ {r.captures} · 💔 {r.lost} · 6️⃣ {r.sixes}</p>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

function ConfirmEnd({ onNo, onYes }: { onNo: () => void; onYes: () => void }) {
  return (
    <div role="dialog" aria-label="თამაშის დასრულება" className="absolute inset-0 z-50 flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,.84)' }} onClick={onNo}>
      <div className="w-full" style={{ maxWidth: 320, borderRadius: 18, padding: 18, background: 'rgba(14,18,30,.98)', border: '1px solid rgba(255,93,108,.5)', color: '#fff' }} onClick={e => e.stopPropagation()}>
        <p className="font-display font-bold text-center" style={{ fontSize: 16, margin: '0 0 6px' }}>თამაშის დასრულება?</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: '0 0 14px', color: C.mute, lineHeight: 1.45 }}>თამაში შეწყდება და ყველა ოთახში დაბრუნდება. ადგილები დარჩება.</p>
        <div className="flex" style={{ gap: 10 }}>
          <button onClick={onNo} data-testid="lk-end-no" className="flex-1 font-display font-bold" style={{ height: 46, borderRadius: 14, background: 'rgba(255,255,255,.1)', border: `1px solid ${C.line}`, fontSize: 15 }}>არა</button>
          <button onClick={onYes} data-testid="lk-end-yes" className="flex-1 font-display font-bold" style={{ height: 46, borderRadius: 14, background: 'linear-gradient(135deg,#ff7a8a,#ff3d5e)', fontSize: 15 }}>კი</button>
        </div>
      </div>
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useLkStore(s => s.room);
  const stateAt = useLkStore(s => s.stateAt);
  const emotes = useLkStore(s => s.emotes);
  const nudgedBy = useLkStore(s => s.nudgedBy);
  const error = useLkStore(s => s.error);
  const toast = useLkStore(s => s.toast);
  const { leaveRoom, rematch, toLobby, terminate, clearError, nudge, kick, transferHost } = useLkStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `lk_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  useEffect(() => { if (!toast) return; setSay(toast.text); const t = setTimeout(() => setSay(null), 3600); return () => clearTimeout(t); }, [toast]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canAct = !amSpectator && room.myColor !== null;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.seats.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 6px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPerson = (p: Person & { bot?: boolean }, isPlayer: boolean) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer, isHost: p.userId === room.hostId });
  const pickSeat = (s: LkSeatView) => { if (!s.bot) pickPerson(s, true); };
  const pickWatcher = (w: Watcher) => { setWatchers(false); pickPerson(w, false); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.seats.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : room.myColor === room.game?.turn ? '🎲 შენი რიგია!' : '● თამაში მიდის');
    return (
      <RoomPill icon="🎲" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <style>{LK_CSS}</style>
      <TableDock prefix="lk" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {say && <div className="absolute left-1/2 -translate-x-1/2 z-40 pointer-events-none font-mono" role="status" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 100px)', padding: '8px 14px', borderRadius: 14, fontSize: 12.5, background: 'rgba(14,18,30,.97)', border: `1px solid ${C.line}`, color: '#fff', maxWidth: '90%', textAlign: 'center' }}>{say}</div>}
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {confirmEnd && <ConfirmEnd onNo={() => setConfirmEnd(false)} onYes={() => { setConfirmEnd(false); void terminate(); }} />}
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} leaveHint={!amSpectator && room.status === 'play' ? 'გახვალ ოთახიდან — შენს ადგილს ავტოპილოტი ითამაშებს. თამაში დანარჩენებისთვის გრძელდება.' : undefined} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title="ლუდო" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} error={error} clearError={clearError} meId={meId} onPick={pickSeat} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub="ლუდო" onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} />
            {amSpectator || !isHost
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ თამაშს…</p>
              : <>
                <BigButton tone="green" onClick={() => { void rematch(); }}>🎲 კიდევ ერთხელ</BigButton>
                <BigButton tone="ghost" onClick={() => { void toLobby(); }} small>ოთახში დარჩენა</BigButton>
              </>}
            <BigButton tone="ghost" onClick={() => setExit(true)} small>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="lk-room">
      <div className="flex items-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <div className="flex-1 min-w-[6rem] text-center"><p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff', letterSpacing: 1 }}>🎲 ლუდო</p></div>
        {eye}
      </div>
      {voiceBar}
      {amSpectator && <SpectatorBanner accent={ACCENT} />}
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <Play room={room} stateAt={stateAt} meId={meId} emotes={emotes} canAct={canAct} onPick={pickSeat} onTerminate={() => setConfirmEnd(true)} />
    </div>,
  );
}
