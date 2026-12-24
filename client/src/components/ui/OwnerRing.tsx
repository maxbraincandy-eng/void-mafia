import { OWNER_SHINE_COLOUR } from '@/constants/cosmetics';
import { useOwnerShine } from '@/store/nameColorStore';
import { useSettingsStore } from '@/store/settingsStore';
import './ownerRing.css';

/** A table's photo address carries whose it is (server lib/avatarUrl.ts). */
const idFromSrc = (src?: string | null): string | null => {
  const m = src ? /\/api\/avatar\/([^/?]+)/.exec(src) : null;
  return m ? decodeURIComponent(m[1]!) : null;
};

/**
 * The colour of the ring round this person's picture: only an owner who picked a name colour has one. `pid` is
 * their account; where a screen has only the picture, a stored photo's address says it.
 */
export function useOwnerRing(pid?: string | null, src?: string | null): string | null {
  const id = pid || idFromSrc(src);
  const shine = useOwnerShine(id && !id.startsWith('bot:') ? id : null);
  return shine ? OWNER_SHINE_COLOUR[shine] : null;
}

/**
 * The ring itself. It lies just outside its parent (which must be positioned and must not clip), takes no room in
 * the layout, and only its transform moves. A hidden tab pauses it (globals.css) and reduced motion holds it still.
 */
export function Ring({ colour }: { colour: string }) {
  const still = useSettingsStore(s => s.reduceAnimations);
  return (
    <s className="own-ring" data-testid="owner-ring" data-still={still || undefined} aria-hidden style={{ ['--own-c' as string]: colour }}>
      <i />
    </s>
  );
}

/** A picture that clips itself: the ring goes on a wrapper of exactly its size, added only when there is one. */
export function OwnerRinged({ pid, src, children }: { pid?: string | null; src?: string | null; children: React.ReactElement }) {
  const colour = useOwnerRing(pid, src);
  if (!colour) return children;
  return <span className="own-wrap">{children}<Ring colour={colour} /></span>;
}

/** For a picture whose width is a share of its tile (the mafia grid): the ring lies over it, centred. */
export function CentredRing({ pid, src, width }: { pid?: string | null; src?: string | null; width: string | number }) {
  const colour = useOwnerRing(pid, src);
  if (!colour) return null;
  return (
    <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width, aspectRatio: '1', borderRadius: '50%', zIndex: 11, pointerEvents: 'none' }}>
      <Ring colour={colour} />
    </span>
  );
}
