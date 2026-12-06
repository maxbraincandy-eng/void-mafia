import { useEffect, useRef, type ReactNode } from 'react';
import type { Cast, Tally } from './derbyCore';
import { Stage, type Ghost, type HudInfo } from './derbyStage';
import type { DerbyAudio } from './derbyAudio';

/**
 * The lake, on a canvas that fills what it is given: the stage (derbyStage.ts) is drawn on it sixty times a second,
 * and a finger put down on it is a net thrown.
 *
 * It is given the clock, not the other way round: `clock()` is how many milliseconds into the round it is now (negative
 * while the count-down runs), so the same lake can be played alone, in a room by a clock the server agreed with, or
 * watched as a demonstration. Everything it wants to say goes out by the callbacks, which may change on every draw of
 * the screen around it without the lake noticing.
 */
export interface ArenaProps {
  seed: number;
  clock: () => number;
  audio: DerbyAudio | null;
  role?: 'play' | 'demo';
  initialCasts?: readonly Cast[];
  autoCasts?: readonly Cast[];
  ghosts?: Ghost[];
  onCast?: (c: Cast) => void;
  onEnd?: (r: { casts: Cast[]; tally: Tally }) => void;
  onHud?: (h: HudInfo) => void;
  children?: ReactNode;
}

export function DerbyArena({ seed, clock, audio, role = 'play', initialCasts, autoCasts, ghosts, onCast, onEnd, onHud, children }: ArenaProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // What the stage calls is whatever the screen wants now, not what it wanted when the stage was made.
  const cb = useRef({ onCast, onEnd, onHud, clock });
  cb.current = { onCast, onEnd, onHud, clock };
  const stageRef = useRef<Stage | null>(null);

  useEffect(() => {
    const cv = canvas.current, box = wrap.current;
    if (!cv || !box) return undefined;
    const ctx = cv.getContext('2d', { alpha: false });
    if (!ctx) return undefined;
    const stage = new Stage({
      seed, role, audio, initialCasts, autoCasts, ghosts,
      clock: () => cb.current.clock(),
      onCast: c => cb.current.onCast?.(c),
      onEnd: r => cb.current.onEnd?.(r),
      onHud: h => cb.current.onHud?.(h),
    });
    stageRef.current = stage;

    // The picture is as sharp as the screen, but not sharper than a phone can keep up with: if it cannot hold a steady
    // pace, it is drawn smaller and stretched.
    let quality = 1;
    const fit = () => {
      const r = box.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
      stage.resize(r.width, r.height, dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);

    let raf = 0, last = performance.now(), slow = 0, frames = 0;
    const loop = () => {
      const now = performance.now();
      const ft = now - last; last = now;
      // thirty slow frames in sixty: draw smaller
      frames++; if (ft > 26) slow++;
      if (frames >= 60) { if (slow > 30 && quality > 0.55) { quality = Math.max(0.55, quality - 0.2); fit(); } frames = 0; slow = 0; }
      if (stage.frame(ctx, cb.current.clock())) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      stage.pointerDown(e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener('pointerdown', down, { passive: false });
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); cv.removeEventListener('pointerdown', down);
      stage.destroy(); stageRef.current = null;
    };
    // The lake is made once for a seed; what is around it changes freely.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, role, audio]);

  return (
    <div ref={wrap} className="relative flex-1 min-h-0 w-full" style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
      <canvas ref={canvas} aria-label="ტბა" role="img" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }} data-testid="derby-canvas" />
      {children}
    </div>
  );
}
