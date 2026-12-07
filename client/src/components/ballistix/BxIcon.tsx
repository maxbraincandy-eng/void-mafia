/** The mark of ბალისტიქსი on the hub's tile and in the game's own pages: a neon arena with a chrome ball and two bumpers. Nothing else is imported, so the hub can carry it. */
export function BxIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <radialGradient id="bxIconBall" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#cfd9f2" /><stop offset="1" stopColor="#5a6a90" /></radialGradient>
        <linearGradient id="bxIconFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5d6f9a" /><stop offset="1" stopColor="#2a3560" /></linearGradient>
      </defs>
      <path d="M9 7h30l5 5v24l-5 5H9l-5-5V12z" fill="#150d44" stroke="#7a5cff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M11 10h26l3 3v22l-3 3H11l-3-3V13z" fill="url(#bxIconFloor)" />
      <path d="M17 10h14" stroke="#ffd24a" strokeWidth="3" strokeLinecap="round" />
      <path d="M17 38h14" stroke="#4aa3ff" strokeWidth="3" strokeLinecap="round" />
      <rect x="18" y="12.500" width="12" height="3.200" rx="1.600" fill="#ff6a5a" stroke="#2a1a14" strokeWidth="1" />
      <rect x="15" y="32.300" width="12" height="3.200" rx="1.600" fill="#4aa3ff" stroke="#2a1a14" strokeWidth="1" />
      <path d="M24 17l-3 7M24 17l3 7" stroke="#fff" strokeOpacity=".35" strokeWidth="1.300" strokeLinecap="round" strokeDasharray="1.500 2" />
      <circle cx="24" cy="24" r="5" fill="url(#bxIconBall)" stroke="#2a1a14" strokeWidth="1.300" />
      <path d="M31 22l4-3M32 26l5 1" stroke="#ffb02e" strokeWidth="1.800" strokeLinecap="round" />
    </svg>
  );
}
