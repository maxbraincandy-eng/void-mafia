import { useCallback, useEffect, useRef, useState } from 'react';
import type { SimEvent } from './yavelaSim';
import { LINES, pick } from './yavelaLines';
import { Bubble } from './yavelaUi';

/** His lines over the arena: one at a time, and not too often. */
export function useSpeech() {
  const [line, setLine] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAt = useRef(0);
  const say = useCallback((text: string, opts: { ms?: number; force?: boolean } = {}) => {
    const now = Date.now();
    if (!opts.force && now - lastAt.current < 2600) return;
    lastAt.current = now;
    setLine(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setLine(null), opts.ms ?? 2300);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { line, say };
}

/** What he says about something that just happened — or nothing. */
export function lineFor(ev: SimEvent): { text: string; force: boolean } | null {
  if (ev.type === 'catch') {
    if (ev.kind === 'cup') return { text: pick(LINES.cup), force: true };
    return Math.random() < 0.22 ? { text: pick(LINES.catch), force: false } : null;
  }
  if (ev.type === 'hit') return { text: pick(ev.kind === 'danger' ? LINES.danger : LINES.surrender), force: true };
  return null;
}

/** The bubble laid over the arena. It never takes a touch. */
export function SpeechOverlay({ line }: { line: string | null }) {
  if (!line) return null;
  return (
    <div className="absolute pointer-events-none" style={{ top: 8, left: 10, maxWidth: '68%' }}>
      <Bubble style={{ fontSize: 13, padding: '8px 12px', textAlign: 'left' }}>{line}</Bubble>
    </div>
  );
}
