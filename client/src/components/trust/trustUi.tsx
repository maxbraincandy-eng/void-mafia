export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colours: trust in teal, betrayal in red, on a dark room. */
export const ACCENT = '#34e0cf';
export const RED = '#ff5d6c';
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #0f766e 0, transparent 55%), radial-gradient(700px 420px at 0% 110%, #9f1239 0, transparent 55%), #10131f';

/** The mark of ნდობა თუ ღალატი on the hub's tile: a handshake on one side, a dagger on the other. Nothing else is imported. */
export function TrustIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="6" y="6" width="36" height="36" rx="10" fill="#1c2233" stroke="#0b0e16" strokeWidth="2" />
      <path d="M6 16a10 10 0 0 1 10-10h8v36h-8A10 10 0 0 1 6 32z" fill="#0f766e" />
      <path d="M24 6h8a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10h-8z" fill="#9f1239" />
      <path d="M10 26l5-4 4 2 3-2 2 2-5 5-3-1-2 2z" fill="#ffe0bd" stroke="#0b0e16" strokeWidth="1.300" strokeLinejoin="round" />
      <path d="M36 12l-8 14 2 2 8-14z" fill="#e5e7eb" stroke="#0b0e16" strokeWidth="1.300" strokeLinejoin="round" />
      <path d="M27 27l4 4M26 31l3-3" stroke="#facc15" strokeWidth="2.200" strokeLinecap="round" />
    </svg>
  );
}
