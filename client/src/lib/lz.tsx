import { lazy, Suspense, type ComponentType } from 'react';

/** Code-split a component without touching its call sites: props pass through, it brings its own Suspense. */
export const lz = <T extends ComponentType<any>>(load: () => Promise<T>): T => {
  const C = lazy(() => load().then(c => ({ default: c }))) as ComponentType<any>;
  return ((p: object) => <Suspense fallback={null}><C {...p} /></Suspense>) as unknown as T;
};
