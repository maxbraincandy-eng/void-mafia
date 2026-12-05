import { useMemo } from 'react';
import { picture } from './tokoPictures';

/** Toko's head, with the pimple, and a herring that has come to look, for the tile in the games hub. */
export function TokoIcon({ size = 34 }: { size?: number }) {
  const src = useMemo(() => picture('face', size), [size]);
  return <img src={src} width={size} height={size} role="img" aria-label="თოკო და ქაშაყუნები" draggable={false} style={{ display: 'block', flexShrink: 0 }} />;
}
