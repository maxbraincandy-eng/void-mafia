/** Small pieces the meetup screens share. */
import { OwnerRinged } from '@/components/ui/OwnerRing';
import type { ReactNode } from 'react';
import './events.css';

export const FIELD_ICON: Record<string, string> = { medicine: '🩺', law: '⚖️', tech: '💻', psychology: '🧠', business: '📈', art: '🎨', science: '🔬', philosophy: '🏛', cinema: '🎬', other: '🎙' };
export const FIELDS = Object.keys(FIELD_ICON);
export const ARTS = ['aurora', 'ember', 'ocean', 'forest', 'nebula', 'sunset', 'gold', 'ink'];
const ART_OF_FIELD: Record<string, string> = { medicine: 'ocean', law: 'gold', tech: 'aurora', psychology: 'nebula', business: 'forest', art: 'sunset', science: 'aurora', philosophy: 'ink', cinema: 'ember', other: 'nebula' };

export function Cover({ cover, field, className, children }: { cover: string; field: string; className?: string; children?: ReactNode }) {
  const art = cover.startsWith('p:') ? cover.slice(2) : ART_OF_FIELD[field] ?? 'nebula';
  const picture = cover && !cover.startsWith('p:');
  return (
    <div className={`ev-cover${className ? ` ${className}` : ''}`} data-art={art}>
      {picture ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <i aria-hidden>{FIELD_ICON[field] ?? '🎙'}</i>}
      {children}
    </div>
  );
}

export function Face({ name, avatar, avatarUrl, size, pid }: { pid?: string | null; name: string; avatar: string; avatarUrl: string | null; size: number }) {
  return (
    <OwnerRinged pid={pid} src={avatarUrl}>
    <span className="ev-ava" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {avatarUrl ? <img src={avatarUrl} alt="" loading="lazy" decoding="async" /> : (avatar || name.slice(0, 1))}
    </span>
    </OwnerRinged>
  );
}

export const shareLink = (id: string): string => `${location.origin}/?event=${encodeURIComponent(id)}`;
