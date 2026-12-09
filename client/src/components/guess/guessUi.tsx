export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colours: the two teams, on a dark detective's desk. */
export const ACCENT = '#a58bff';
export const RED = '#ff5d6c';
export const BLUE = '#4da3ff';
export const TEAM = { red: { color: RED, dot: '🔴', name: 'წითლები' }, blue: { color: BLUE, dot: '🔵', name: 'ლურჯები' } } as const;
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #4c1d95 0, transparent 55%), radial-gradient(700px 420px at 0% 110%, #1e3a8a 0, transparent 55%), #0f1020';

/** The game's letters-and-digits comparison (as the server's): an emoji, a dash or a capital do not matter. */
export const letters = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The mark of გამოიცანი მოთამაშე on the hub's tile: a magnifying glass over a face with a question mark. */
export function GuessIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="6" y="6" width="36" height="36" rx="10" fill="#1f1b3a" stroke="#0b0a16" strokeWidth="2" />
      <circle cx="21" cy="21" r="10" fill="#ffe0bd" stroke="#0b0a16" strokeWidth="2" />
      <path d="M17 18c0-3 8-3 8 0 0 2-4 2-4 5" fill="none" stroke="#4c1d95" strokeWidth="2.400" strokeLinecap="round" />
      <circle cx="21" cy="26.500" r="1.400" fill="#4c1d95" />
      <circle cx="21" cy="21" r="12.500" fill="none" stroke="#a58bff" strokeWidth="3" />
      <path d="M30 30l8 8" stroke="#a58bff" strokeWidth="4.500" strokeLinecap="round" />
      <circle cx="12" cy="38" r="3" fill="#ff5d6c" /><circle cx="19" cy="38" r="3" fill="#4da3ff" />
    </svg>
  );
}
