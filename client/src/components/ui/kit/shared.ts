import type { CSSProperties } from 'react';
import '@/styles/kit.css';

/** Per-game colour: sets `--ui-accent` (and the gradient) on an element; kit CSS derives every tint from it. */
export function accentVars(accent?: string, extra?: CSSProperties): CSSProperties | undefined {
  if (!accent) return extra;
  return { '--ui-accent': accent, '--ui-grad': `linear-gradient(135deg, ${accent}, #5e5ce6)`, ...extra } as CSSProperties;
}
export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');
