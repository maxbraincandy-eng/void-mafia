import { getFrameById } from '@/constants/cosmetics';

/**
 * A player's picture at the table: the photo they set, else the emoji they chose, else their
 * initials — inside the cosmetic frame they have equipped, if any. Sized in pixels, not in the
 * app's text classes, so "large text" mode cannot stretch it.
 */
export function PlayerAvatar({ name, avatar, avatarUrl, frame, size = 28, dim = false }: {
  name: string; avatar?: string; avatarUrl?: string | null; frame?: string | null; size?: number; dim?: boolean;
}) {
  const f = getFrameById(frame ?? null);
  const initials = name.trim().split(/\s+/).map(w => w[0]?.toUpperCase() ?? '').slice(0, 2).join('') || '?';
  return (
    <span style={{
      display: 'inline-flex', width: size, height: size, borderRadius: '50%', flexShrink: 0, padding: f ? 2 : 0,
      background: f ? `linear-gradient(135deg, ${f.colors[0]}, ${f.colors[1]})` : undefined,
      boxShadow: f ? `0 0 8px ${f.glow}` : undefined, opacity: dim ? 0.45 : 1,
    }}>
      <span style={{
        width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, rgba(155,92,255,0.3), rgba(0,229,255,0.2))', border: f ? 'none' : '1px solid rgba(0,229,255,0.3)',
        color: '#7fe9ff', fontWeight: 700, fontSize: Math.round(size * 0.42),
      }}>
        {avatarUrl
          ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : avatar
            ? <span style={{ fontSize: Math.round(size * 0.55), lineHeight: 1 }}>{avatar}</span>
            : initials}
      </span>
    </span>
  );
}
