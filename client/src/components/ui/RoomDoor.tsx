import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DoorIcon } from '@/components/alias/icons';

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

/** The "უკან" door at the top-left of a room. */
export function DoorButton({ onClick, label = 'უკან', style }: { onClick: () => void; label?: string; style?: React.CSSProperties }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="flex items-center active:scale-95 transition-transform"
      style={{ gap: 6, height: 32, padding: '0 12px 0 8px', borderRadius: 999, color: 'rgba(255,255,255,0.85)', border: '1px solid rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.07)', whiteSpace: 'nowrap', cursor: 'pointer', ...style }}>
      <DoorIcon size={17} />
      <span className="font-mono" style={{ fontSize: 12, lineHeight: 1 }}>{label}</span>
    </button>
  );
}

/** "Where are you going?" — the app's front page with the room kept, or out of the room. */
export function ExitMenu({ tone, watching, leaveHint, onStay, onLeave, onClose }: {
  tone: RoomTone; watching: boolean; leaveHint?: string; onStay: () => void; onLeave: () => void; onClose: () => void;
}) {
  return (
    <div role="dialog" aria-label="სად მიდიხარ?" onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'rgba(5,4,10,0.84)' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 320, borderRadius: 18, padding: 18, background: 'rgba(14,12,26,0.98)', border: `1px solid ${tone.ring}`, color: '#fff' }}>
        <p className="font-display font-bold" style={{ fontSize: 16, margin: '0 0 12px', textAlign: 'center' }}>სად მიდიხარ?</p>
        <button type="button" onClick={onStay} className="w-full text-left active:scale-[0.98] transition-transform"
          style={{ display: 'block', borderRadius: 14, padding: 14, marginBottom: 10, background: `linear-gradient(135deg, ${tone.a.replace('0.96', '0.24')}, ${tone.b.replace('0.96', '0.2')})`, border: `1px solid ${tone.ring}`, cursor: 'pointer', color: '#fff' }}>
          <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }}>🏠 მთავარი გვერდი</p>
          <p className="font-mono" style={{ fontSize: 11.5, lineHeight: 1.4, margin: '4px 0 0', color: 'rgba(255,255,255,0.62)' }}>
            {watching ? 'ოთახში რჩები — ხმა გრძელდება, აპს ათვალიერებ. ზედა ღილაკით დაბრუნდები.' : 'ოთახში რჩები — გესმით ერთმანეთის და ისაუბრებ, აპს კი ათვალიერებ. ზედა ღილაკით დაბრუნდები.'}
          </p>
        </button>
        <button type="button" onClick={onLeave} className="w-full text-left active:scale-[0.98] transition-transform"
          style={{ display: 'block', borderRadius: 14, padding: 14, background: 'rgba(255,45,85,0.1)', border: '1px solid rgba(255,93,108,0.45)', cursor: 'pointer' }}>
          <p className="font-display font-bold" style={{ fontSize: 15, margin: 0, color: '#ff8ca3' }}>🚪 გასვლა</p>
          <p className="font-mono" style={{ fontSize: 11.5, lineHeight: 1.4, margin: '4px 0 0', color: 'rgba(255,255,255,0.55)' }}>
            {leaveHint ?? (watching ? 'გახვალ ოთახიდან — აღარ უყურებ და აღარ გესმის.' : 'გახვალ ოთახიდან — არც შენ გესმის, არც შენ გისმენენ. თამაში დანარჩენებისთვის გრძელდება.')}
          </p>
        </button>
        <button type="button" onClick={onClose} className="w-full font-mono" style={{ marginTop: 12, padding: '8px 0', fontSize: 12, color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>გაუქმება</button>
      </div>
    </div>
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
