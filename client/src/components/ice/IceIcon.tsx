/** The mark of ყინულის ბიძგი on the hub's tile and in the game's own pages: a floe with a rider. Nothing else is imported, so the hub can carry it. */
export function IceIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <ellipse cx="24" cy="33" rx="21" ry="9" fill="#0a3d6e" opacity=".5" />
      <path d="M3 28c0 6 9 10 21 10s21-4 21-10v3c0 6-9 10-21 10S3 37 3 31z" fill="#8fc7e8" stroke="#2a1a14" strokeWidth="1.8" strokeLinejoin="round" />
      <ellipse cx="24" cy="27" rx="21" ry="10" fill="#eaf8ff" stroke="#2a1a14" strokeWidth="1.8" />
      <circle cx="17" cy="21" r="5" fill="#f2c79c" stroke="#2a1a14" strokeWidth="1.5" />
      <path d="M11.5 19.6c0-4 11-4 11 0z" fill="#17171c" stroke="#2a1a14" strokeWidth="1.2" />
      <rect x="14" y="25" width="26" height="8" rx="3" fill="#cfd8e2" stroke="#2a1a14" strokeWidth="1.5" />
      <circle cx="19" cy="34" r="3" fill="#1d1d22" stroke="#2a1a14" strokeWidth="1" /><circle cx="35" cy="34" r="3" fill="#1d1d22" stroke="#2a1a14" strokeWidth="1" />
      <path d="M33 8l1.4 3.2 3.4.4-2.5 2.3.7 3.4-3-1.7-3 1.7.7-3.4-2.5-2.3 3.4-.4z" fill="#4aa3ff" stroke="#2a1a14" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
