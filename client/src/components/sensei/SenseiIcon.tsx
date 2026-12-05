import { useMemo } from 'react';
import { picture } from './senseiPictures';

/** Sensei in the cap, with a khinkali, for the tile in the games hub. */
export function SenseiIcon({ size = 34 }: { size?: number }) {
  const src = useMemo(() => picture('duo', size), [size]);
  return <img src={src} width={size} height={size} role="img" aria-label="სენსეის კუჭები" draggable={false} style={{ display: 'block', flexShrink: 0 }} />;
}
