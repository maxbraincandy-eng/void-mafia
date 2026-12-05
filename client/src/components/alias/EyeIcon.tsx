/** The spectators' mark: an eye, drawn rather than the emoji so it looks the same everywhere. */
export function EyeIcon({ size = 16, color = '#4d9fff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3.2" fill={color} stroke="none" />
    </svg>
  );
}
