import { useEffect, useState } from 'react';
export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colour: gold on a dark green table. */
export const ACCENT = '#ffd24a';
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #b8860b 0, transparent 55%), radial-gradient(700px 420px at 0% 110%, #0f5b3a 0, transparent 55%), #0a1f16';

/** The mark of მაფიის აუქციონი on the hub's tile: a gavel and a coin. Nothing else is imported, so the hub can carry it. */
export function AucIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="6" y="6" width="36" height="36" rx="10" fill="#0f5b3a" stroke="#2a1a14" strokeWidth="2" />
      <path d="M14 20l8-8 8 8-4 4-8-8-4 4z" fill="#8a5a34" stroke="#2a1a14" strokeWidth="1.800" strokeLinejoin="round" />
      <rect x="22" y="26" width="13" height="4" rx="2" fill="#c9a24a" stroke="#2a1a14" strokeWidth="1.500" transform="rotate(-35 28 28)" />
      <circle cx="16" cy="34" r="7" fill="#ffd24a" stroke="#2a1a14" strokeWidth="2" />
      <text x="16" y="38" textAnchor="middle" fontSize="11" fontWeight="900" fill="#8a5a00">₾</text>
    </svg>
  );
}

/** A tiny coin for a balance. */
export function Coins({ n, size = 14 }: { n: number; size?: number }) {
  return <span className="font-display font-black inline-flex items-center" style={{ gap: 4, color: ACCENT, fontSize: size }}><span aria-hidden style={{ width: size, height: size, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #fff3b0, #ffd24a 60%, #b8860b)', display: 'inline-block', border: '1px solid #2a1a14' }} />{n}</span>;
}

/** A player's name in a list: the bots are marked, the captain has a crown. */
export function Who({ name, bot, captain }: { name: string; bot?: boolean; captain?: boolean }) {
  return <span className="font-display font-bold truncate" style={{ fontSize: 14 }}>{captain ? '👑 ' : ''}{name}{bot ? ' 🤖' : ''}</span>;
}

/** A moment's pulse, for the wait before "now!". */
export function Pulse({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setInterval(() => setOn(x => !x), 450); return () => clearInterval(t); }, []);
  return <span style={{ display: 'inline-block', transform: on ? 'scale(1.08)' : 'scale(1)', transition: 'transform .4s' }}>{children}</span>;
}
