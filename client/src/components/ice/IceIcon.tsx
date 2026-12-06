/** The mark of ყინულის ბიძგი on the hub's tile and in the game's own pages: a floe with a rider on a khinkali. Nothing else is imported, so the hub can carry it. */
export function IceIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <ellipse cx="24" cy="33" rx="21" ry="9" fill="#0a3d6e" opacity=".5" />
      <path d="M3 28c0 6 9 10 21 10s21-4 21-10v3c0 6-9 10-21 10S3 37 3 31z" fill="#8fc7e8" stroke="#2a1a14" strokeWidth="1.8" strokeLinejoin="round" />
      <ellipse cx="24" cy="27" rx="21" ry="10" fill="#eaf8ff" stroke="#2a1a14" strokeWidth="1.8" />
      {/* the khinkali: a plump bag, its pleats running up to the knob */}
      <path d="M13 30.5c-3-6 3-9.5 7-10.2h6c4 .7 10 4.200 7 10.200-1.800 3.200-18.200 3.200-20 0z" fill="#fff4de" stroke="#2a1a14" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M23 21.500l-.4 9.500M20 22.200l-3.500 8M26 22.200l3.500 8" fill="none" stroke="#b9935c" strokeWidth="1" strokeLinecap="round" />
      <ellipse cx="23" cy="19.800" rx="3.200" ry="2.600" fill="#fff7e6" stroke="#2a1a14" strokeWidth="1.4" />
      {/* Sensei on it, in the black cap */}
      <rect x="25" y="15.500" width="8" height="8" rx="2.500" fill="#2f7aa8" stroke="#2a1a14" strokeWidth="1.3" />
      <circle cx="29.500" cy="11.500" r="4.600" fill="#f2c79c" stroke="#2a1a14" strokeWidth="1.4" />
      <path d="M24.400 10.500c0-4.600 10.400-4.600 10.400 0z" fill="#17171c" stroke="#2a1a14" strokeWidth="1.2" />
      <path d="M31 9.800h5" stroke="#17171c" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M38 6l1.400 3.200 3.400.4-2.500 2.300.7 3.400-3-1.700-3 1.700.7-3.400-2.500-2.300 3.400-.4z" fill="#4aa3ff" stroke="#2a1a14" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
