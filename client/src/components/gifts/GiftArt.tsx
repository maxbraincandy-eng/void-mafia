import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useId } from 'react';
import { themeOf } from './giftTheme';
import './gifts.css';

interface ArtGift { giftIcon: string; giftImageUrl?: string; giftName: string; giftRarity: string }

/** The picture of a gift: its uploaded image, or its emoji, on a rarity-tinted tile. */
export function GiftArt({ gift, size = 56, glow = true }: { gift: ArtGift; size?: number; glow?: boolean }) {
  const th = themeOf(gift.giftRarity);
  return (
    <div className="relative flex-shrink-0 flex items-center justify-center"
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.3),
        background: `radial-gradient(circle at 50% 35%, ${th.glow} 0%, ${th.soft} 62%, transparent 100%), rgba(255,255,255,0.03)`,
        border: `1px solid ${th.border}`,
        boxShadow: glow ? `0 0 ${Math.round(size * 0.35)}px ${th.soft}` : undefined,
      }}>
      {gift.giftImageUrl
        ? <img src={gift.giftImageUrl} alt={gift.giftName} loading="lazy" draggable={false} className="object-cover" style={{ width: '78%', height: '78%', borderRadius: Math.round(size * 0.22) }} />
        : <span aria-hidden className="leading-none select-none" style={{ fontSize: Math.round(size * 0.52) }}>{gift.giftIcon || '🎁'}</span>}
    </div>
  );
}

/** A small round avatar for "from" lines. */
export function MiniAvatar({ avatar, avatarUrl, size = 22, pid }: { pid?: string | null; avatar: string; avatarUrl?: string | null; size?: number }) {
  return (
    <OwnerRinged pid={pid} src={avatarUrl}>
    <span className="inline-flex items-center justify-center overflow-hidden rounded-full flex-shrink-0"
      style={{ width: size, height: size, background: 'linear-gradient(135deg, rgba(155,0,255,0.35), rgba(0,229,255,0.2))', fontSize: Math.round(size * 0.55) }}>
      {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <span aria-hidden>{avatar || '🙂'}</span>}
    </span>
    </OwnerRinged>
  );
}

/**
 * The sealed gift box (SVG): body, ribbon, bow and a separate lid that lifts off when `open`.
 * `idle` makes it float, `shaking` rattles it once.
 */
export function GiftBox({ rarity = 'common', size = 120, open = false, idle = false, shaking = false, halo = false }: {
  rarity?: string; size?: number; open?: boolean; idle?: boolean; shaking?: boolean; halo?: boolean;
}) {
  const th = themeOf(rarity);
  const uid = useId().replace(/:/g, '');
  const ribbon = rarity === 'legendary' ? ['#fff4c2', '#ffb300'] : ['#ffe9a8', '#f2b233'];
  return (
    <div className={`gb-wrap ${open ? 'gb-open' : ''}`} style={{ width: size, height: size }}>
      {halo && <div className="gb-halo" style={{ background: `radial-gradient(circle, ${th.glow} 0%, transparent 68%)` }} />}
      <div className={shaking ? 'gb-shake' : idle ? 'gb-idle' : ''} style={{ width: size, height: size }}>
        <svg className="gb-svg" viewBox="0 0 200 200" width={size} height={size} aria-hidden>
          <defs>
            <linearGradient id={`b${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={th.box[0]} /><stop offset="1" stopColor={th.box[1]} /></linearGradient>
            <linearGradient id={`l${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={th.box[0]} /><stop offset="1" stopColor={th.box[1]} /></linearGradient>
            <linearGradient id={`r${uid}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={ribbon[1]} /><stop offset="0.5" stopColor={ribbon[0]} /><stop offset="1" stopColor={ribbon[1]} /></linearGradient>
          </defs>
          <ellipse cx="100" cy="184" rx="62" ry="7" fill="rgba(0,0,0,0.38)" />
          <rect x="32" y="92" width="136" height="88" rx="11" fill={`url(#b${uid})`} />
          <rect x="32" y="92" width="136" height="14" fill="rgba(0,0,0,0.22)" />
          <rect x="40" y="108" width="8" height="64" rx="4" fill="rgba(255,255,255,0.10)" />
          <rect x="91" y="92" width="18" height="88" fill={`url(#r${uid})`} />
          <g className="gb-lid">
            <rect x="22" y="64" width="156" height="36" rx="10" fill={`url(#l${uid})`} />
            <rect x="22" y="64" width="156" height="9" rx="4.5" fill="rgba(255,255,255,0.20)" />
            <rect x="91" y="64" width="18" height="36" fill={`url(#r${uid})`} />
            <ellipse cx="78" cy="52" rx="24" ry="13" transform="rotate(-24 78 52)" fill={`url(#r${uid})`} />
            <ellipse cx="122" cy="52" rx="24" ry="13" transform="rotate(24 122 52)" fill={`url(#r${uid})`} />
            <ellipse cx="78" cy="52" rx="12" ry="5" transform="rotate(-24 78 52)" fill="rgba(0,0,0,0.16)" />
            <ellipse cx="122" cy="52" rx="12" ry="5" transform="rotate(24 122 52)" fill="rgba(0,0,0,0.16)" />
            <circle cx="100" cy="58" r="9" fill={`url(#r${uid})`} />
          </g>
        </svg>
      </div>
    </div>
  );
}
