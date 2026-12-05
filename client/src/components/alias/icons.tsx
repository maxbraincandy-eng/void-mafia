/** A crown, drawn: next to a name it means "this is the host". */
export function CrownIcon({ size = 14, color = '#f5c542' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-label="ჰოსტი" role="img" style={{ flexShrink: 0 }}>
      <path d="M2.5 7.5l4.8 4.2L12 4.5l4.7 7.2 4.8-4.2-1.9 11.2H4.4L2.5 7.5z" />
      <rect x="4.6" y="20" width="14.8" height="2" rx="1" />
    </svg>
  );
}

/** A door with an arrow coming out of it, pointing back: the Back button. */
export function DoorIcon({ size = 18, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 21h4a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-4" />
      <path d="M8 17l-5-5 5-5" />
      <path d="M3 12h12" />
    </svg>
  );
}
