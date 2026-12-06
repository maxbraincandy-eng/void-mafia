import { useEffect, useState } from 'react';

/**
 * Whole seconds until `endsAt` (0 when there is none). It is the component that asks that is redrawn, and only
 * when the number changes — a screen that shows a countdown in one corner is not redrawn by the clock at all.
 * (A clock kept as state in the screen itself redraws the whole screen every tick, and whatever is inside it
 * that is not memoized is rebuilt under the finger each time.)
 */
export function useSecondsLeft(endsAt: number | null | undefined, tickMs = 250): number {
  const calc = () => (endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0);
  const [secs, setSecs] = useState(calc);
  useEffect(() => {
    setSecs(calc());
    if (!endsAt) return;
    const iv = setInterval(() => setSecs(calc()), tickMs);   // the same number again changes nothing and redraws nothing
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt, tickMs]);
  return secs;
}
