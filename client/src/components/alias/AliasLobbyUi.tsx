/**
 * Alias entry / browser building blocks. Alias-scoped on purpose: the look is the app's existing one (dark panels, the
 * #4d9fff → #7c3aed gradient, mono labels), refined — rounded cards, line icons, a capacity bar — not replaced.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { socket } from '@/lib/socket';
import { capacityPct, roomState, STATE_LABEL, type BrowseRoom, type RoomState } from './aliasRooms';

export const ACC = '#4d9fff';
export const ACC2 = '#7c3aed';
export const GRAD = `linear-gradient(135deg, ${ACC}, ${ACC2})`;
export const CARD: CSSProperties = { background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 18 };
export const STATE_COLOR: Record<RoomState, string> = { waiting: ACC, playing: '#7fe0a0', full: '#ff8ca3' };

const svg = (size: number, children: ReactNode, sw = 2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>{children}</svg>
);
export const IcBack = ({ size = 18 }: { size?: number }) => svg(size, <path d="M15 5l-7 7 7 7" />, 2.4);
export const IcChevron = ({ size = 16 }: { size?: number }) => svg(size, <path d="M9 5l7 7-7 7" />, 2.4);
export const IcPlus = ({ size = 16 }: { size?: number }) => svg(size, <><path d="M12 5v14" /><path d="M5 12h14" /></>, 2.4);
export const IcBolt = ({ size = 16 }: { size?: number }) => svg(size, <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />);
export const IcUsers = ({ size = 14 }: { size?: number }) => svg(size, <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><path d="M16 5.2a3 3 0 0 1 0 5.6" /><path d="M18 14.8c2 .6 3.5 2.3 3.5 5.2" /></>);
export const IcTarget = ({ size = 14 }: { size?: number }) => svg(size, <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" /></>);
export const IcClock = ({ size = 14 }: { size?: number }) => svg(size, <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const IcGamepad = ({ size = 26 }: { size?: number }) => svg(size, <><rect x="2.5" y="7" width="19" height="11" rx="5" /><path d="M7.5 10.5v4M5.5 12.5h4" /><circle cx="15.5" cy="11.5" r=".8" /><circle cx="18" cy="13.5" r=".8" /></>, 1.8);
export const IcEye = ({ size = 26 }: { size?: number }) => svg(size, <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>, 1.8);
export const IcCopy = ({ size = 14 }: { size?: number }) => svg(size, <><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>);
export const IcSwap = ({ size = 15 }: { size?: number }) => svg(size, <><path d="M7 4L3 8l4 4" /><path d="M3 8h14" /><path d="M17 20l4-4-4-4" /><path d="M21 16H7" /></>);

/** Is the socket up? A real signal for the "online" dot — not decoration. */
export function useOnline(): boolean {
  const [on, setOn] = useState(() => !!(socket as { connected?: boolean }).connected);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    socket.on('connect', up); socket.on('disconnect', down);
    setOn(!!(socket as { connected?: boolean }).connected);
    return () => { socket.off('connect', up); socket.off('disconnect', down); };
  }, []);
  return on;
}

export function OnlineDot() {
  const on = useOnline();
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px]" style={{ color: on ? '#7fe0a0' : '#ff8ca3', flexShrink: 0 }} data-testid="alias-online" role="status">
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: on ? '#3fd68a' : '#ff5d6c', boxShadow: on ? '0 0 8px #3fd68a' : 'none' }} />
      {on ? 'ონლაინ' : 'კავშირი არ არის'}
    </span>
  );
}

export function ScreenHeader({ title, subtitle, onBack, right }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 mb-3">
      {onBack && (
        <button onClick={onBack} aria-label="უკან" data-testid="alias-back" className="w-9 h-9 rounded-full flex items-center justify-center text-white/80 active:scale-90 transition-transform flex-shrink-0"
          style={{ border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.05)' }}><IcBack /></button>
      )}
      <div className="flex-1 min-w-0">
        <p className="font-display font-bold text-white text-[17px] leading-tight">{title}</p>
        {subtitle && <p className="font-mono text-[11.5px] text-white/45 mt-0.5 leading-snug">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function StatusBadge({ state }: { state: RoomState }) {
  const c = STATE_COLOR[state];
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold px-2 py-[3px] rounded-full whitespace-nowrap" data-state={state}
      style={{ color: c, background: `${c}1f`, border: `1px solid ${c}55` }}>
      {state === 'playing' && <span style={{ width: 6, height: 6, borderRadius: '50%', background: c }} className="animate-pulse" />}
      {STATE_LABEL[state]}
    </span>
  );
}

export function CapacityBar({ now, max, color = ACC }: { now: number; max: number; color?: string }) {
  const pct = capacityPct({ playerCount: now, maxPlayers: max });
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={now} aria-label={`მოთამაშეები ${now}/${max}`} style={{ height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.09)', overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: pct >= 100 ? '#ff8ca3' : `linear-gradient(90deg, ${color}, ${ACC2})`, transition: 'width 300ms ease' }} />
    </div>
  );
}

export function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-white/55 whitespace-nowrap">{icon}{children}</span>;
}

/** A room, as a card. The whole card opens the preview; the button is the one obvious action. */
export function RoomCard({ room, actionLabel, onOpen, onAction, disabledAction, secondary }: {
  room: BrowseRoom; actionLabel: string; onOpen?: () => void; onAction: () => void; disabledAction?: boolean; secondary?: ReactNode;
}) {
  const st = roomState(room);
  return (
    <div className="p-3.5 transition-colors" style={CARD} data-testid="alias-room-card" data-code={room.code} data-state={st}>
      <div className="flex items-start gap-2 cursor-pointer" onClick={onOpen} role={onOpen ? 'button' : undefined}>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-white text-[15px] truncate">{room.hostName}</p>
          <p className="font-mono text-[11px] text-white/35 tracking-[0.18em] mt-0.5">{room.code}</p>
        </div>
        <StatusBadge state={st} />
      </div>
      <div className="mt-3 flex items-center gap-2.5">
        <div className="flex-1 min-w-0"><CapacityBar now={room.playerCount} max={room.maxPlayers} color={STATE_COLOR[st]} /></div>
        <span className="font-mono text-[12px] text-white/80 font-bold whitespace-nowrap">{room.playerCount}/{room.maxPlayers}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {room.targetScore != null && <Meta icon={<IcTarget />}>{room.targetScore} ქულა</Meta>}
        {room.roundSeconds != null && <Meta icon={<IcClock />}>{room.roundSeconds}წმ</Meta>}
        {room.spectatorCount > 0 && <Meta icon={<IcEye size={14} />}>{room.spectatorCount}</Meta>}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button onClick={onAction} disabled={disabledAction} data-testid="alias-room-action"
          className="flex-1 h-10 rounded-xl font-display font-bold text-[13.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-45"
          style={{ background: disabledAction ? 'rgba(255,255,255,0.08)' : GRAD }}>{actionLabel}</button>
        {secondary}
      </div>
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="იტვირთება" data-testid="alias-skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="p-3.5 animate-pulse" style={CARD}>
          <div className="flex justify-between"><div style={{ width: '45%', height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.1)' }} /><div style={{ width: 64, height: 18, borderRadius: 9, background: 'rgba(255,255,255,0.08)' }} /></div>
          <div style={{ width: '100%', height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.08)', marginTop: 16 }} />
          <div style={{ width: '100%', height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.06)', marginTop: 16 }} />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, text, action, onAction, icon }: { title: string; text: string; action?: string; onAction?: () => void; icon?: ReactNode }) {
  return (
    <div className="text-center px-4 py-8" style={{ ...CARD, borderStyle: 'dashed' }} data-testid="alias-empty">
      <div className="mx-auto mb-3 w-12 h-12 rounded-2xl flex items-center justify-center" style={{ background: `${ACC}1a`, color: ACC }}>{icon ?? <IcGamepad size={24} />}</div>
      <p className="font-display font-bold text-white text-[15px]">{title}</p>
      <p className="font-mono text-[12px] text-white/45 mt-1 leading-relaxed">{text}</p>
      {action && onAction && (
        <button onClick={onAction} className="mt-4 px-5 h-10 rounded-xl font-display font-bold text-[13.5px] text-white active:scale-95 transition-transform" style={{ background: GRAD }}>{action}</button>
      )}
    </div>
  );
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="px-3.5 py-3 rounded-2xl flex items-center gap-3" role="alert" data-testid="alias-error" style={{ background: 'rgba(255,93,108,0.1)', border: '1px solid rgba(255,93,108,0.4)' }}>
      <p className="flex-1 font-mono text-[12px] leading-snug" style={{ color: '#ffb3bf' }}>{text}</p>
      {onRetry && <button onClick={onRetry} className="px-3 h-8 rounded-full font-mono text-[12px] text-white" style={{ border: '1px solid rgba(255,255,255,0.3)' }}>ხელახლა</button>}
    </div>
  );
}
