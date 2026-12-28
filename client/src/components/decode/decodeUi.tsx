export { TimeBar, useLeft } from '../gallery/galUi';

/** «გაშიფრე»'s colours: deep plum, amber, a little teal. */
export const ACCENT = '#ffb347';
export const TEAL = '#4fe0c4';
export const RED = '#ff6b81';
export const INK = '#fff4e2';
export const MUTE = 'rgba(255,236,208,.68)';
export const LINE = 'rgba(255,179,71,.24)';
export const PANEL = 'rgba(32,18,44,.86)';
export const PAGE_BG = 'radial-gradient(800px 480px at 90% -10%, rgba(255,150,40,.22), transparent 60%), radial-gradient(760px 560px at -10% 40%, rgba(120,50,170,.34), transparent 62%), #0c0713';
export const RULE_LINE = 'ოთხი სურათი, ერთი პასუხი. რაც უფრო ადრე მიხვდები, მით მეტი ქულა: 100 · 75 · 50 · 25.';
export const TEAMS = [
  { name: 'ქარვა', color: '#ffb347', bg: 'rgba(255,179,71,.09)', border: 'rgba(255,179,71,.34)' },
  { name: 'ფირუზი', color: '#4fe0c4', bg: 'rgba(79,224,196,.09)', border: 'rgba(79,224,196,.32)' },
];

/** The mark: four cards, three face down, and a key turning in the open one. */
export function DecodeIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="1.5" y="1.5" width="45" height="45" rx="12" fill="#1a0f26" stroke="#8a5a1e" strokeWidth="1.5" />
      <rect x="6" y="6" width="17" height="17" rx="4" fill="#ffb347" />
      <circle cx="12.5" cy="14.5" r="3.6" fill="none" stroke="#3a2108" strokeWidth="2.2" />
      <path d="M16 14.5h5M19 14.5v3.4" stroke="#3a2108" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      {[[25, 6, '75'], [6, 25, '50'], [25, 25, '25']].map(([x, y, t]) => (
        <g key={String(t)}>
          <rect x={x as number} y={y as number} width="17" height="17" rx="4" fill="#32204a" stroke="#6a4a8a" strokeWidth="1" />
          <text x={(x as number) + 8.5} y={(y as number) + 12} fontSize="8.5" fontWeight="bold" textAnchor="middle" fill="#c9a8ee" fontFamily="system-ui,sans-serif">{t}</text>
        </g>
      ))}
    </svg>
  );
}
