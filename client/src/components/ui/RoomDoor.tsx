import { EyeIcon } from '@/components/alias/EyeIcon';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet, Icon } from '@/components/ui/kit';
import { PrivacyChip } from '@/components/ui/TablePrivacy';
import { MenuRow } from '@/components/ui/MenuRow';
import { useRoomChrome } from '@/store/roomChrome';
import { toLobbyTable } from '@/store/tableChat';

/**
 * The way out of a room that is not leaving it: the same "back" door, the same question and the same
 * strip across the top of the app as ალიასი — so that a room with a voice in it behaves the same in every
 * game that has one.
 *
 * Back does not mean leaving. Stay in the room — the voice goes on, the app is free, one button at the
 * top of every page brings the room back — or really go.
 *
 * Everything here is sized in pixels and kept to one line: the app's "large text" mode would otherwise
 * stretch a button across half the screen and wrap it.
 */

/** Two colours and a line: what makes the same menu a Sensei one or a Yavela one. */
export interface RoomTone { a: string; b: string; ring: string; ink: string }

/**
 * A game's own colours for the same door, from its accent: `#a855f7` makes that purple fade into a deeper one.
 * The menu and the strip take their tint from `a`, `b` and `ring` by their exact format (rgba, alpha .96).
 */
export function toneOf(hex: string): RoomTone {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const deep = (c: number) => Math.round(c * 0.62);
  const light = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.45));
  return { a: `rgba(${r},${g},${b},0.96)`, b: `rgba(${deep(r)},${deep(g)},${deep(b)},0.96)`, ring: `rgba(${r},${g},${b},0.55)`, ink: `rgb(${light(r)},${light(g)},${light(b)})` };
}

export const SENSEI_TONE: RoomTone = { a: 'rgba(255,176,46,0.96)', b: 'rgba(232,89,12,0.96)', ring: 'rgba(255,201,74,0.55)', ink: '#ffd98a' };
export const YAVELA_TONE: RoomTone = { a: 'rgba(61,139,255,0.96)', b: 'rgba(106,92,255,0.96)', ring: 'rgba(61,139,255,0.55)', ink: '#9cc4ff' };

/**
 * The ONE control at the top-left of a room: opens the room menu (`ExitMenu`) — main page, who is watching, ending the
 * game, leaving. A round 44 px button (icon only, so a cramped header at 320 px keeps its room); the eye's count rides on
 * its corner so the watchers are always one glance away.
 */
export function DoorButton({ onClick, label = 'მენიუ', style }: { onClick: () => void; label?: string; style?: React.CSSProperties }) {
  const watch = useRoomChrome(s => s.watch);
  return (
    <button type="button" onClick={onClick} aria-label={label || 'მენიუ'} data-testid="room-menu-btn"
      className="vmk vmk-hit relative flex items-center justify-center active:scale-95 transition-transform"
      style={{ flexShrink: 0, borderRadius: 999, color: 'rgba(255,255,255,0.9)', border: '1px solid rgba(255,255,255,0.24)', background: 'rgba(255,255,255,0.08)', cursor: 'pointer', ...style, width: 44, height: 44, padding: 0 }}>
      <Icon name="menu" size={22} />
    </button>
  );
}

/**
 * Where a room's top bar keeps its quick buttons (😊 reactions, 💬 table chat): put one `<DockSlot />` at the right of the
 * header row; the table dock draws them into it, so nothing floats over the game. Without one on screen the dock falls back
 * to the bottom corners.
 */
export function DockSlot({ style }: { style?: React.CSSProperties }) {
  const setSlot = useRoomChrome(s => s.setSlot);
  const mine = useRef<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLSpanElement | null) => {
    if (el) { mine.current = el; setSlot(el); }
    else { const was = mine.current; mine.current = null; if (was && useRoomChrome.getState().slot === was) setSlot(null); }
  }, [setSlot]);
  return <span ref={ref} className="flex items-center flex-shrink-0" style={{ gap: 4, marginLeft: 'auto', ...style }} data-testid="dock-slot" />;
}

/**
 * The microphone switch of a room, drawn into the top bar's `DockSlot` (a button floating over the table's bottom corner
 * would cover its buttons). Draws nothing when no slot is on screen.
 */
export function SlotMic({ on, enabled, toggle }: { on: boolean; enabled: boolean; toggle: () => void }) {
  const slot = useRoomChrome(s => s.slot);
  if (!slot) return null;
  return createPortal(
    <button type="button" onClick={toggle} disabled={!enabled} aria-label="მიკროფონი" data-testid="slot-mic" className="vmk vmk-hit flex items-center justify-center active:scale-90 transition-transform disabled:opacity-40"
      style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, fontSize: 17, color: '#fff', background: on ? 'rgba(34,211,107,0.92)' : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? 'rgba(34,211,107,1)' : 'rgba(255,255,255,0.2)'}` }}>
      {on ? '🎙' : '🔇'}
    </button>, slot);
}

/** The room's eye button; it also tells the room menu how many are watching and how to open the list. */
export function WatchReg({ count, onOpen }: { count: number; onOpen: () => void }) {
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    const me = { count, open: () => open.current() };
    useRoomChrome.getState().setWatch(me);
    return () => { if (useRoomChrome.getState().watch === me) useRoomChrome.getState().setWatch(null); };
  }, [count]);
  // The eye in the top bar, beside the mic / chat buttons: how many are watching, and a tap opens who.
  return (
    <button type="button" onClick={() => open.current()} aria-label={`მაყურებლები: ${count}`} data-testid="watch-eye"
      className="vmk vmk-hit flex items-center justify-center gap-1 h-10 min-w-10 px-2 rounded-full flex-shrink-0 active:scale-95 transition-transform"
      style={{ background: 'rgba(77,159,255,0.12)', border: '1px solid rgba(77,159,255,0.4)' }}>
      <EyeIcon size={17} color="#4d9fff" />
      <span className="font-mono text-[12px] leading-none" style={{ color: count > 0 ? '#fff' : 'rgba(255,255,255,0.5)' }}>{count}</span>
    </button>
  );
}

/**
 * The room menu — "where are you going?": the app's front page with the room kept, who is watching, the host's end of the
 * game, the way out. Everything a room has at its edge, opened from the one top-left button.
 */
export function ExitMenu({ tone = toneOf('#4d9fff'), watching, leaveHint, onStay, onLeave, onClose, onEnd }: {
  tone?: RoomTone; watching: boolean; leaveHint?: string; onStay: () => void; onLeave: () => void; onClose: () => void;
  /** A game without a table dock (its own end-game confirm): the host's "end the game" row. */
  onEnd?: () => void;
}) {
  const dock = useRoomChrome(s => s.dock);
  const watch = useRoomChrome(s => s.watch);
  const endRow = dock?.canEnd ? () => { onClose(); dock.askEnd(); } : onEnd ? () => { onClose(); onEnd(); } : null;
  const accent = tone.ink.startsWith('#') ? tone.ink : '#9cc4ff';
  const [lobbyBusy, setLobbyBusy] = useState(false);
  return (
    <BottomSheet open onClose={onClose} accent={accent} title="მენიუ" testId="room-menu" hideClose={false}>
      <div className="flex flex-col" style={{ gap: 8 }} role="menu" aria-label="სად მიდიხარ?">
        <MenuRow testId="room-menu-main" icon="home" title="მთავარი გვერდი" onClick={onStay}
          hint={watching ? 'ოთახში რჩები — ხმა გრძელდება, აპს ათვალიერებ. ზედა ღილაკით დაბრუნდები.' : 'ოთახში რჩები — გესმით ერთმანეთის და ისაუბრებ, აპს კი ათვალიერებ. ზედა ღილაკით დაბრუნდები.'}
          bg={`linear-gradient(135deg, ${tone.a.replace('0.96', '0.24')}, ${tone.b.replace('0.96', '0.2')})`} line={tone.ring} />
        {watch && (
          <MenuRow testId="room-menu-watchers" icon="eye" title={`ყურებელთა სია · ${watch.count}`} disabled={watch.count === 0}
            hint={watch.count === 0 ? 'ჯერ არავინ უყურებს' : 'ვინ უყურებს ამ თამაშს'} onClick={() => { onClose(); watch.open(); }} />
        )}
        {dock && <PrivacyChip row prefix={dock.prefix} matchId={dock.matchId} meId={dock.meId} hostId={dock.hostId} accent={dock.accent} />}
        {dock?.over && (
          <MenuRow testId="room-menu-lobby" icon="refresh" title="ლობიში დაბრუნება" hint="ოთახი და ადგილები რჩება" disabled={lobbyBusy}
            onClick={() => { setLobbyBusy(true); void toLobbyTable(dock.prefix, dock.matchId).finally(() => { setLobbyBusy(false); onClose(); }); }} />
        )}
        {endRow && (
          <MenuRow testId="room-menu-end" icon="stop" title="თამაშის დასრულება" hint="ყველა ლობიში დაბრუნდება" danger onClick={endRow} />
        )}
        <MenuRow testId="room-menu-leave" icon="logout" danger title="გასვლა"
          hint={leaveHint ?? (watching ? 'გახვალ ოთახიდან — აღარ უყურებ და აღარ გესმის.' : 'გახვალ ოთახიდან — არც შენ გესმის, არც შენ გისმენენ. თამაში დანარჩენებისთვის გრძელდება.')}
          onClick={onLeave} />
      </div>
    </BottomSheet>
  );
}

/**
 * Put aside: all that is left of the room is this, at the top of every page — where it stands, the way
 * back, and the microphone. The app makes room for it (see MainApp).
 */
export function RoomPill({ icon, status, tone, label, mic, onReturn }: {
  /** What the strip says — text, or a small component that follows a clock by itself (see `Countdown`). */
  icon: ReactNode; status: ReactNode; tone: RoomTone; label: string;
  /** Null for somebody who cannot speak (a watcher): there is nothing to switch. */
  mic: { on: boolean; enabled: boolean; toggle: () => void } | null;
  onReturn: () => void;
}) {
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 z-[330] flex items-center gap-1.5" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 4px)', width: 'max-content', maxWidth: '96vw' }}>
      <button type="button" onClick={onReturn} aria-label={label}
        className="flex items-center rounded-full active:scale-95 transition-transform"
        style={{ height: 32, gap: 6, padding: '0 12px 0 10px', whiteSpace: 'nowrap', background: `linear-gradient(135deg, ${tone.a}, ${tone.b})`, boxShadow: `0 4px 16px ${tone.a.replace('0.96', '0.4')}`, border: '1px solid rgba(255,255,255,0.25)', cursor: 'pointer' }}>
        <span style={{ fontSize: 14, lineHeight: 1 }}>{icon}</span>
        <span className="font-mono" style={{ fontSize: 11, lineHeight: 1, color: 'rgba(255,255,255,0.95)' }}>{status}</span>
        <span className="font-display font-bold" style={{ fontSize: 12, lineHeight: 1, color: '#fff' }}>· დაბრუნება ›</span>
      </button>
      {mic && (
        <button type="button" onClick={mic.toggle} disabled={!mic.enabled} aria-label="მიკროფონი"
          className="rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40"
          style={{ width: 32, height: 32, fontSize: 14, background: mic.on ? 'rgba(34,211,107,0.92)' : 'rgba(20,18,34,0.96)', border: '1px solid rgba(255,255,255,0.25)', cursor: 'pointer' }}>
          {mic.on ? '🎙' : '🔇'}
        </button>
      )}
    </div>,
    document.body,
  );
}
