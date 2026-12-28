import { lazy, Suspense, useState, type ComponentType } from 'react';
import { PaneBoundary } from '@/components/PaneBoundary';
import { lazyRetry, loadChunk } from './chunk';

/** Code-split a component without touching its call sites: props pass through, it brings its own Suspense. */
export const lz = <T extends ComponentType<any>>(load: () => Promise<T>): T => {
  const C = lazyRetry(() => load().then(c => ({ default: c }))) as ComponentType<any>;
  return ((p: object) => <PaneBoundary chunkOnly><Suspense fallback={null}><C {...p} /></Suspense></PaneBoundary>) as unknown as T;
};

/**
 * `lz` for what opens on a tap: `preload()` fetches the code ahead, and once it is here the component draws in the same frame
 * (a lazy one shows its empty fallback first, and React holds that for a few hundred milliseconds).
 */
export const lzp = <T extends ComponentType<any>>(load: () => Promise<T>): T & { preload: () => void } => {
  let ready: ComponentType<any> | null = null;
  const get = () => load().then(c => { ready = c; return { default: c as ComponentType<any> }; });
  const Later = lazy(() => loadChunk(get));
  const C = ((p: object) => {
    const [Shown] = useState<ComponentType<any>>(() => ready ?? Later); // fixed for this mount, so nothing inside is reset
    return <PaneBoundary chunkOnly><Suspense fallback={null}><Shown {...p} /></Suspense></PaneBoundary>;
  }) as unknown as T & { preload: () => void };
  C.preload = () => { get().catch(() => { /* asked again on the tap */ }); };
  return C;
};
