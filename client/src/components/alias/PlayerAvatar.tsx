import { Ring, useOwnerRing } from '@/components/ui/OwnerRing';
import { memo, useState } from 'react';
import { getFrameById } from '@/constants/cosmetics';
import { FrameArt } from '@/components/newyear/FrameArt';

/**
 * A player's picture at the table: the photo they set, else the emoji they chose, else their
 * initials — inside the cosmetic frame they have equipped, if any. Sized in pixels, not in the
 * app's text classes, so "large text" mode cannot stretch it.
 *
 * Memoized: a table redraws itself on every move, and a face whose name, picture and frame have not
 * changed must stay the very same element — otherwise its photo is decoded again each time. A photo
 * that cannot be loaded gives way to the emoji or the initials instead of a broken-image mark.
 */
export const PlayerAvatar = memo(function PlayerAvatar({ name, avatar, avatarUrl, frame, size = 28, dim = false, pid }: {
  /** Whose face: for an owner's ring (a stored photo says it by itself). */
  pid?: string | null; name: string; avatar?: string; avatarUrl?: string | null; frame?: string | null; size?: number; dim?: boolean;
}) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const f = getFrameById(frame ?? null);
  const initials = name.trim().split(/\s+/).map(w => w[0]?.toUpperCase() ?? '').slice(0, 2).join('') || '?';
  const photo = avatarUrl && avatarUrl !== brokenUrl ? avatarUrl : null;
  const ring = useOwnerRing(pid, avatarUrl);
  return (
    <span style={{
      position: 'relative', display: 'inline-flex', width: size, height: size, borderRadius: '50%', flexShrink: 0, padding: f ? 2 : 0,
      background: f ? `linear-gradient(135deg, ${f.colors[0]}, ${f.colors[1]})` : undefined,
      boxShadow: f ? `0 0 8px ${f.glow}` : undefined, opacity: dim ? 0.45 : 1,
    }}>
      <span style={{
        width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, rgba(155,92,255,0.3), rgba(0,229,255,0.2))', border: f ? 'none' : '1px solid rgba(0,229,255,0.3)',
        color: '#7fe9ff', fontWeight: 700, fontSize: Math.round(size * 0.42),
      }}>
        {photo
          ? <img src={photo} alt="" decoding="async" draggable={false} onError={() => setBrokenUrl(photo)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : avatar
            ? <span style={{ fontSize: Math.round(size * 0.55), lineHeight: 1 }}>{avatar}</span>
            : initials}
      </span>
      {f?.art && <FrameArt size={size} />}
      {ring && <Ring colour={ring} />}
    </span>
  );
});
