import { useEffect, useState } from 'react';
import { socket, emitWithAck } from '@/lib/socket';

export interface UpdateState { phase: 'idle' | 'countdown' | 'blocking' | 'updating'; endsAt: number | null; startedBy?: string | null; serverNow: number }

/** Server-pushed "update is coming" state, with the clock skew folded in so the countdown matches the server. */
export function useUpdateState(): { state: UpdateState | null; left: number } {
  const [state, setState] = useState<(UpdateState & { skew: number }) | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const set = (d: UpdateState) => setState(d && d.phase !== 'idle' ? { ...d, skew: d.serverNow - Date.now() } : null);
    const load = () => { emitWithAck<any, any>('ops:update_state', undefined as any).then(r => r?.ok && set(r.data)).catch(() => {}); };
    (socket as any).on('ops:update_state', set);
    (socket as any).on('connect', load);
    load();
    return () => { (socket as any).off('ops:update_state', set); (socket as any).off('connect', load); };
  }, []);
  useEffect(() => { if (!state) return; const i = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(i); }, [state]);
  const left = state?.endsAt ? Math.max(0, state.endsAt - (Date.now() + state.skew)) : 0;
  return { state, left };
}
export const fmtLeft = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Thin top strip. Dismissible only before the final minute. Mounted once, inside SystemAnnounce's stack. */
export function UpdateBanner() {
  const { state, left } = useUpdateState();
  const [hidden, setHidden] = useState<number | null>(null);
  if (!state || state.phase === 'idle') return null;
  const updating = state.phase === 'updating' || left <= 0;
  const final = state.phase === 'blocking' || updating;
  if (!final && hidden === state.endsAt) return null;
  const text = updating ? '🔧 ახლა განახლდება…' : `🔧 სერვერი განახლდება ${fmtLeft(left)}-ში…${final ? ' ახალი თამაშები დროებით დაბლოკილია' : ''}`;
  return (
    <div role="status" style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px', fontFamily: 'monospace', fontSize: 11, fontWeight: 700, color: final ? '#ffc2cf' : '#9eeaff', background: final ? 'rgba(60,0,10,0.96)' : 'rgba(0,30,50,0.96)', borderBottom: `1px solid ${final ? 'rgba(255,48,96,0.55)' : 'rgba(0,245,255,0.4)'}` }}>
      <span style={{ flex: 1, textAlign: 'center' }}>{text}</span>
      {!final && <button aria-label="დახურვა" onClick={() => setHidden(state.endsAt)} style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', background: 'transparent', border: 'none' }}>✕</button>}
    </div>
  );
}
