/**
 * Toko's head, with the red pimple, and a herring that has come to look, for the tile in the games hub.
 *
 * It is a few lines of SVG on purpose and imports nothing from the game: the tile is part of the hub,
 * the hub is loaded by everybody, and the game itself (the drawing, the rules, the words) is loaded
 * only by whoever opens it.
 */
export function TokoIcon({ size = 34 }: { size?: number }) {
  return (
    <svg role="img" aria-label="თოკო და ქაშაყუნები" width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', flexShrink: 0 }}>
      <g strokeLinejoin="round" strokeLinecap="round" stroke="#1f2a3a" strokeWidth="3">
        <ellipse cx="19" cy="52" rx="5" ry="7" fill="#f0c4a0" />
        <ellipse cx="46" cy="50" rx="27" ry="31" fill="#f0c4a0" />
        <path d="M19 44 Q16 18 46 17 Q75 18 73 44 Q70 32 62 31 L58 38 L52 29 L46 38 L40 29 L34 38 L28 30 Q22 34 19 44 Z" fill="#2a1c14" />
        <path d="M33 21 L30 8 L40 18 L47 5 L52 18 L62 8 L61 22 Z" fill="#2a1c14" strokeWidth="2.4" />
        <path d="M70 48 Q86 54 72 61" fill="#f0c4a0" />
      </g>
      <circle cx="53" cy="33" r="8.5" fill="none" stroke="rgba(224,57,46,.35)" strokeWidth="2" />
      <circle cx="53" cy="33" r="5.6" fill="#e0392e" stroke="#8c1a12" strokeWidth="1.4" />
      <circle cx="51.4" cy="31.4" r="1.7" fill="#fff" opacity=".85" />
      <g stroke="#1f2a3a" strokeWidth="2.4" strokeLinecap="round">
        <ellipse cx="38" cy="50" rx="5.2" ry="5.8" fill="#fff" strokeWidth="1.8" />
        <ellipse cx="57" cy="50" rx="5.2" ry="5.8" fill="#fff" strokeWidth="1.8" />
        <circle cx="39.8" cy="50.6" r="2.4" fill="#1f2a3a" stroke="none" />
        <circle cx="58.8" cy="50.6" r="2.4" fill="#1f2a3a" stroke="none" />
        <path d="M31 41 L44 40 M51 40 L64 41" fill="none" />
        <ellipse cx="53" cy="72" rx="7" ry="5" fill="#7a2a22" strokeWidth="2" />
      </g>
      <g stroke="#1f2a3a" strokeWidth="2.2" strokeLinejoin="round">
        <path d="M60 86 L50 79 L50 93 Z" fill="#6aa6c8" />
        <ellipse cx="74" cy="86" rx="17" ry="9" fill="#4f8fb5" />
        <path d="M60 86 Q74 91 90 86 Q74 95 60 86 Z" fill="#e8f0f6" stroke="none" />
        <circle cx="82" cy="83" r="2.6" fill="#fff" strokeWidth="1.4" />
        <circle cx="82.6" cy="83.2" r="1.2" fill="#1f2a3a" stroke="none" />
      </g>
    </svg>
  );
}
