import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { DoorButton } from '@/components/ui/RoomDoor';
import { S } from './mfnStrings';
export { MfnIcon } from './mfnArt';
import { SCENE_CSS } from './mfnScene';
export { TimeBar, fmtSecs, useLeft } from '../gallery/galUi';

/** მაფიის ღამე — a dark table: near-black ground, parchment cards, gold for the accents, red for the mafia, green for the citizens, cyan for the cult. */
export const C = {
  bg: '#0a0b13', bg2: '#10121e', panel: '#171a2a', panel2: '#1f2335', line: 'rgba(255,255,255,0.09)', line2: 'rgba(255,255,255,0.16)',
  ink: '#f1ead8', mute: '#9a9db3', gold: '#e8b923', gold2: '#ffd447', red: '#e0384f', green: '#3fbf6f', cyan: '#35d0e6', violet: '#c46bff', blue: '#4a8dff', amber: '#f0a236',
};
export const ACCENT = '#e8b923';
export const PAGE_BG = 'radial-gradient(120% 60% at 50% -10%, #1c2040 0%, #0a0b13 62%), #0a0b13';
export const NIGHT_BG = 'radial-gradient(1.4px 1.4px at 18% 10%,#fff9 50%,transparent 51%),radial-gradient(1.4px 1.4px at 74% 6%,#fff8 50%,transparent 51%),radial-gradient(1.1px 1.1px at 46% 20%,#fff7 50%,transparent 51%),radial-gradient(1.3px 1.3px at 90% 24%,#fff8 50%,transparent 51%),radial-gradient(110% 55% at 50% -8%, #262b66 0%, #0b0c1f 60%), #070812';

export const KEYFRAMES = `
@keyframes mfnPop { 0% { transform: scale(.3) translateY(12px); opacity: 0 } 100% { transform: scale(1) translateY(0); opacity: 1 } }
@keyframes mfnRise { from { transform: translateY(14px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
@keyframes mfnFade { from { opacity: 0 } to { opacity: 1 } }
@keyframes mfnPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(232,185,35,.55) } 50% { box-shadow: 0 0 0 7px rgba(232,185,35,0) } }
@keyframes mfnFlip { 0% { transform: rotateY(90deg) scale(.9); opacity: 0 } 100% { transform: rotateY(0) scale(1); opacity: 1 } }
[data-mfn] button { -webkit-tap-highlight-color: transparent; }
${SCENE_CSS}
[data-mfn] ::-webkit-scrollbar { width: 0; height: 0; }
`;

export function Panel({ children, style, tone, onClick, testId }: { children: ReactNode; style?: CSSProperties; tone?: 'me' | 'gold' | 'red' | 'green'; onClick?: () => void; testId?: string }) {
  const border = tone === 'me' ? C.gold : tone === 'gold' ? `${C.gold}88` : tone === 'red' ? `${C.red}99` : tone === 'green' ? `${C.green}88` : C.line;
  return <div onClick={onClick} data-testid={testId} style={{ background: C.panel, color: C.ink, borderRadius: 16, border: `1.5px solid ${border}`, padding: '10px 12px', ...style }}>{children}</div>;
}

export function SmallLabel({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <p className="font-mono" style={{ fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: C.mute, margin: '2px 2px 6px', ...style }}>{children}</p>;
}

type Tone = 'gold' | 'red' | 'ghost' | 'green';
export function Btn({ children, onClick, disabled, tone = 'gold', sub, testId, style, small }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; tone?: Tone; sub?: string; testId?: string; style?: CSSProperties; small?: boolean;
}) {
  const look = {
    gold: { bg: 'linear-gradient(180deg,#ffd447,#e8a318)', ink: '#2a1a00', bd: '#a8760a' },
    red: { bg: 'linear-gradient(180deg,#f0566b,#c4233a)', ink: '#fff', bd: '#8c1626' },
    green: { bg: 'linear-gradient(180deg,#52d488,#2a9b5a)', ink: '#04210f', bd: '#1d7040' },
    ghost: { bg: 'rgba(255,255,255,.06)', ink: C.ink, bd: C.line2 },
  }[tone];
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="w-full font-display font-black active:scale-[0.98] transition-transform disabled:opacity-45"
      style={{ minHeight: small ? 44 : 54, borderRadius: 16, fontSize: small ? 14.5 : 17, padding: sub ? '8px 16px' : '0 16px', background: look.bg, color: look.ink, border: `1.5px solid ${look.bd}`, boxShadow: tone === 'ghost' ? undefined : '0 3px 0 rgba(0,0,0,.45)', ...style }}>
      {children}
      {sub && <span className="font-mono block" style={{ fontSize: 10.5, fontWeight: 500, marginTop: 1, opacity: 0.8, lineHeight: 1.3, whiteSpace: 'normal' }}>{sub}</span>}
    </button>
  );
}

export function Chip({ children, color = C.mute, style, testId }: { children: ReactNode; color?: string; style?: CSSProperties; testId?: string }) {
  return <span data-testid={testId} className="font-mono inline-flex items-center" style={{ gap: 4, height: 24, padding: '0 9px', borderRadius: 12, fontSize: 11.5, color, background: `${color}1f`, border: `1px solid ${color}55`, whiteSpace: 'nowrap', ...style }}>{children}</span>;
}

/** The little round buttons of the top bars. */
export function IconBtn({ children, onClick, label, testId, active, style }: { children: ReactNode; onClick: () => void; label: string; testId?: string; active?: boolean; style?: CSSProperties }) {
  return (
    <button onClick={onClick} aria-label={label} data-testid={testId} className="flex items-center justify-center active:scale-95 transition-transform"
      style={{ width: 40, height: 40, borderRadius: 20, fontSize: 17, color: C.ink, background: active ? `${C.gold}33` : 'rgba(255,255,255,.07)', border: `1px solid ${active ? C.gold : C.line}`, flexShrink: 0, ...style }}>{children}</button>
  );
}

/** The frame of a screen: a back (or the door), the title, something at the right, and the rest of the height. */
export function Frame({ title, sub, onBack, door, right, children, footer, bg }: { title: string; sub?: string; onBack: () => void; door?: boolean; right?: ReactNode; children: ReactNode; footer?: ReactNode; bg?: string }) {
  return (
    <div className="flex flex-col h-full min-h-0" style={{ background: bg }}>
      <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 6px' }}>
        {door
          ? <DoorButton onClick={onBack} style={{ flexShrink: 0 }} />
          : <button onClick={onBack} aria-label={S.back} data-testid="mfn-back" className="flex items-center justify-center rounded-full active:scale-95 transition-transform" style={{ width: 38, height: 38, fontSize: 18, color: C.ink, background: 'rgba(255,255,255,.08)', border: `1px solid ${C.line2}`, flexShrink: 0 }}>‹</button>}
        <div className="flex-1 min-w-0">
          <p className="font-display font-black truncate" style={{ fontSize: 17, lineHeight: 1.2, color: C.ink, margin: 0 }}>{title}</p>
          {sub && <p className="font-mono truncate" style={{ fontSize: 10.5, color: C.mute, margin: 0 }}>{sub}</p>}
        </div>
        {right}
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      {footer}
    </div>
  );
}

/** A bottom sheet over the screen; a tap outside, or ✕, closes it. */
export function Sheet({ title, onClose, children, testId, tall, z = 790 }: { title: string; onClose: () => void; children: ReactNode; testId?: string; tall?: boolean; z?: number }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 flex items-end justify-center" style={{ background: 'rgba(3,4,10,.72)', zIndex: z, animation: 'mfnFade .18s both' }} onClick={onClose} data-testid={testId}>
      <div className="w-full flex flex-col" style={{ maxWidth: 460, maxHeight: tall ? '92%' : '80%', background: C.bg2, color: C.ink, borderRadius: '22px 22px 0 0', border: `1.5px solid ${C.line2}`, borderBottom: 'none', animation: 'mfnRise .22s both' }} onClick={e => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex items-center flex-shrink-0" style={{ padding: '12px 14px 4px' }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0 }}>{title}</p>
          <button onClick={onClose} aria-label={S.close} data-testid="mfn-sheet-close" style={{ fontSize: 18, color: C.mute, width: 40, height: 40, margin: '-6px -6px -6px 0' }}>✕</button>
        </div>
        <div className="overflow-y-auto" style={{ padding: '4px 14px calc(env(safe-area-inset-bottom, 0px) + 18px)' }}>{children}</div>
      </div>
    </div>
  );
}

/** A centred window (the role's ⓘ). */
export function Modal({ onClose, children, testId, z = 800 }: { onClose: () => void; children: ReactNode; testId?: string; z?: number }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 flex items-center justify-center" style={{ background: 'rgba(3,4,10,.78)', zIndex: z, padding: 14, animation: 'mfnFade .18s both' }} onClick={onClose} data-testid={testId}>
      <div className="w-full overflow-y-auto" style={{ maxWidth: 420, maxHeight: '90%', background: C.bg2, color: C.ink, borderRadius: 22, border: `1.5px solid ${C.line2}`, padding: 14, animation: 'mfnPop .25s both' }} onClick={e => e.stopPropagation()} role="dialog">{children}</div>
    </div>
  );
}

export function Toggle({ on, onChange, disabled, testId, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; testId?: string; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} data-testid={testId} onClick={() => onChange(!on)} className="flex-shrink-0 disabled:opacity-50"
      style={{ width: 48, height: 28, borderRadius: 14, background: on ? C.gold : 'rgba(255,255,255,.18)', position: 'relative', transition: 'background .2s' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 22, height: 22, borderRadius: 11, background: on ? '#2a1a00' : '#fff', transition: 'left .2s' }} />
    </button>
  );
}

export function Stepper({ value, onChange, min, max, disabled, testId, format }: { value: number; onChange: (v: number) => void; min: number; max: number; disabled?: boolean; testId?: string; format?: (v: number) => string }) {
  const b = (txt: string, d: number, ok: boolean, id: string) => (
    <button onClick={() => onChange(Math.max(min, Math.min(max, value + d)))} disabled={disabled || !ok} data-testid={`${testId}-${id}`} aria-label={id}
      className="font-display font-black active:scale-95 disabled:opacity-35" style={{ width: 38, height: 38, borderRadius: 12, fontSize: 20, color: C.ink, background: 'rgba(255,255,255,.08)', border: `1px solid ${C.line2}` }}>{txt}</button>
  );
  return (
    <div className="flex items-center" style={{ gap: 8 }} data-testid={testId}>
      {b('−', -1, value > min, 'dec')}
      <span className="font-mono text-center" style={{ minWidth: 48, fontSize: 15, color: C.ink }} data-testid={`${testId}-val`}>{format ? format(value) : value}</span>
      {b('+', 1, value < max, 'inc')}
    </div>
  );
}

/** The "pick one of several" row: small segmented buttons. */
export function Seg<V extends string | number | boolean>({ opts, cur, onPick, disabled, testId }: { opts: Array<{ v: V; label: string }>; cur: V; onPick: (v: V) => void; disabled?: boolean; testId?: string }) {
  return (
    <div className="flex flex-wrap" style={{ gap: 6 }}>
      {opts.map(o => {
        const on = cur === o.v;
        return <button key={String(o.v)} disabled={disabled} aria-pressed={on} data-testid={`${testId}-${String(o.v)}`} onClick={() => onPick(o.v)} className="font-display font-bold active:scale-95 transition-transform disabled:opacity-60"
          style={{ minHeight: 38, padding: '0 12px', borderRadius: 12, fontSize: 13, color: on ? '#2a1a00' : C.ink, background: on ? 'linear-gradient(180deg,#ffd447,#e8a318)' : 'rgba(255,255,255,.06)', border: `1.5px solid ${on ? '#a8760a' : C.line2}` }}>{o.label}</button>;
      })}
    </div>
  );
}
