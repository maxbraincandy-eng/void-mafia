export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colour, for the door, the strip, the eye and the menus. */
export const ACCENT = '#4cc4ff';
/** The page behind the game: a night with a telephone's glow. */
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #1f5fd1 0, transparent 60%), radial-gradient(700px 420px at 0% 110%, #c026a3 0, transparent 55%), #0e1233';

/** The mark of გატეხილი ტელეფონი on the hub's tile: a telephone handset with a wobbly line. Nothing else is imported, so the hub can carry it. */
export function TelIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="6" y="6" width="36" height="36" rx="10" fill="#1f5fd1" stroke="#2a1a14" strokeWidth="2" />
      <path d="M14 18c2-4 6-5 9-3l2 2c1 1 1 2 0 3l-2 2c2 4 5 7 9 9l2-2c1-1 2-1 3 0l2 2c2 3 1 7-3 9-9 2-23-12-22-22z" fill="#ffd21f" stroke="#2a1a14" strokeWidth="1.800" strokeLinejoin="round" />
      <path d="M30 10c3 0 6 3 6 6M30 5c6 0 11 5 11 11" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" />
    </svg>
  );
}
