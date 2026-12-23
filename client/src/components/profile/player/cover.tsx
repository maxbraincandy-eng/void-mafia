/** The cover behind a player's photo: used by the player sheet and by the card at the top of the side menu. */
import type { CSSProperties } from 'react';
import { getBackgroundById, getWallpaperById } from '@/constants/cosmetics';

const COVER_IMAGE = /^(gradient:|imagepos:)/;
export function coverStyle(coverUrl: string | null | undefined, cosmeticId: string | null, color: string): CSSProperties {
  if (coverUrl) {
    if (coverUrl.startsWith('gradient:')) return { background: coverUrl.slice(9) };
    if (coverUrl.startsWith('imagepos:')) {
      const rest = coverUrl.slice(9), i = rest.indexOf(':');
      return { backgroundImage: `url("${rest.slice(i + 1)}")`, backgroundPosition: `center ${parseInt(rest.slice(0, i), 10) || 50}%` };
    }
    if (!COVER_IMAGE.test(coverUrl)) return { backgroundImage: `url("${coverUrl}")` };
  }
  const own = getWallpaperById(cosmeticId)?.gradient ?? getBackgroundById(cosmeticId)?.css;
  if (own) return { background: own };
  return { background: `radial-gradient(90% 130% at 82% 0%, ${color}66, transparent 62%), radial-gradient(70% 110% at 8% 20%, #6d28d955, transparent 70%), linear-gradient(135deg, #1b1236 0%, #100c1f 70%)` };
}

/** Thin concentric arcs and diamonds in the tier colour. */
export function Ornament({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 400 184" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g fill="none" stroke={color} strokeWidth="1">
        {[34, 58, 86, 118].map((r, i) => <circle key={r} cx="352" cy="22" r={r} opacity={0.42 - i * 0.08} strokeDasharray={i % 2 ? '2 7' : undefined} />)}
        {[26, 46, 70].map((r, i) => <circle key={r} cx="30" cy="150" r={r} opacity={0.3 - i * 0.07} />)}
        <path d="M0 96 Q 100 60 200 92 T 400 84" opacity=".22" />
      </g>
      <g fill={color}>
        {[[62, 40], [118, 72], [300, 108], [252, 34], [372, 134]].map(([x, y], i) => <path key={i} d={`M${x} ${y! - 4}l3 4-3 4-3-4z`} opacity={0.55 - i * 0.06} />)}
      </g>
    </svg>
  );
}
