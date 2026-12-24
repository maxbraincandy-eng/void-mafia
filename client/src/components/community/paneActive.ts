/**
 * Voidgram keeps the main tabs mounted and only hides them, so going back to one is instant. These tell what is inside a
 * tab whether it is in sight: to stop polling and playing while it is not, and to refresh (still showing what it has) when
 * it comes back.
 */
import { createContext, useContext, useEffect, useRef } from 'react';

export const PaneActive = createContext(true);
export const usePaneActive = () => useContext(PaneActive);

export function useRefreshOnReturn(refresh: () => void) {
  const active = usePaneActive();
  const was = useRef(active);
  const fn = useRef(refresh);
  fn.current = refresh;
  useEffect(() => {
    if (active === was.current) return;
    was.current = active;
    if (active) fn.current();
  }, [active]);
}
