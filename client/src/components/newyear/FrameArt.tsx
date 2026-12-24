/**
 * The art of an exclusive frame, drawn over the avatar's ring: a midnight garland — lights on a dark fir band, a gold star
 * on top, a red bow below. One small still SVG, so a table of faces costs nothing extra.
 */
export type FrameArtKind = 'newyear';

const LIGHTS = ['#ffd36b', '#ff5a5f', '#4ee08a', '#7fc8ff'];

export function FrameArt({ size }: { size: number }) {
  const small = size < 36;
  return (
    <svg aria-hidden viewBox="0 0 100 100" data-testid="frame-art" style={{ position: 'absolute', left: '-11%', top: '-11%', width: '122%', height: '122%', pointerEvents: 'none', overflow: 'visible' }}>
      {/* the fir band */}
      <circle cx="50" cy="50" r="43" fill="none" stroke="#14553a" strokeWidth={small ? 6 : 5} />
      {!small && <circle cx="50" cy="50" r="43" fill="none" stroke="#2e8b57" strokeWidth="7" strokeDasharray="1.6 4.2" />}
      {Array.from({ length: 12 }, (_, i) => {
        const a = ((i + 0.5) / 12) * Math.PI * 2;
        return <circle key={i} cx={50 + 43 * Math.sin(a)} cy={50 - 43 * Math.cos(a)} r={small ? 4 : 2.8} fill={LIGHTS[i % LIGHTS.length]} />;
      })}
      {/* the star */}
      <path d="M50 -4 L53.2 4.2 L62 4.8 L55.2 10.4 L57.4 19 L50 14.2 L42.6 19 L44.8 10.4 L38 4.8 L46.8 4.2 Z" fill="#ffd36b" stroke="#8a5a00" strokeWidth="1.2" strokeLinejoin="round" />
      {/* the bow */}
      <g fill="#e5383b" stroke="#7a0e14" strokeWidth="1.1" strokeLinejoin="round">
        <path d="M50 93 L36 86 Q33 93 36 100 Z" />
        <path d="M50 93 L64 86 Q67 93 64 100 Z" />
        <circle cx="50" cy="93" r="4.2" fill="#ffd36b" />
      </g>
    </svg>
  );
}
