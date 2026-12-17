import { useEffect, useState } from 'react';

/** The game's colours: a warm studio at night. */
export const C = {
  bg: '#1d0f2e', deep: '#12081d', panel: 'rgba(255,255,255,0.10)', panel2: 'rgba(255,255,255,0.16)', line: 'rgba(255,255,255,0.24)',
  ink: '#ffffff', mute: '#d6c6ec', aqua: '#34e0cf', gold: '#ffd24a', sun: '#ff9f1c', red: '#ff5d6c', green: '#3ddc84',
};
export const ACCENT = '#ff8a5c';
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #7a2fb8 0, transparent 60%), radial-gradient(700px 420px at 0% 110%, #c2410c 0, transparent 55%), #1d0f2e';

/** The mark of გალერეა on the hub's tile: an easel with a smiling frame. Nothing else is imported, so the hub can carry it. */
export function GalIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path d="M12 44l8-34M36 44l-8-34M24 8v36" stroke="#8a5a34" strokeWidth="2.600" strokeLinecap="round" />
      <rect x="8" y="9" width="32" height="24" rx="3" fill="#fffdf6" stroke="#2a1a14" strokeWidth="2" />
      <path d="M13 26c3-9 7-9 10-3s6 4 12-5" fill="none" stroke="#e5384f" strokeWidth="2.600" strokeLinecap="round" />
      <circle cx="17" cy="17" r="2.600" fill="#2f7dff" /><circle cx="31" cy="15" r="2" fill="#35c759" />
      <path d="M38 5l5 4-9 12-3-3z" fill="#ffd21f" stroke="#2a1a14" strokeWidth="1.600" strokeLinejoin="round" />
    </svg>
  );
}

/** Redraws its parent now and then. */
export function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setN(x => x + 1); }, ms); return () => clearInterval(t); }, [ms]);
  return n;
}

/** Seconds left in the phase: the server's figure of when the state arrived, counted down on this phone's clock. */
export function useLeft(left: number, stateAt: number): number {
  const rest = Math.max(0, left - (Date.now() - stateAt));
  useTick(rest > 10_000 ? 500 : 250);   // whole screens re-render on this: slow while there is plenty of time
  return rest;
}

export function fmtSecs(ms: number): string {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return t >= 60 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : String(t);
}

/** A bar that runs out. */
export function TimeBar({ left, total, hot }: { left: number; total: number; hot?: boolean }) {
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div aria-hidden style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.15)', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${f * 100}%`, background: hot || f < 0.2 ? '#ff5d6c' : 'linear-gradient(90deg,#ffd24a,#ff8a5c)', transition: 'width .25s linear' }} />
    </div>
  );
}
