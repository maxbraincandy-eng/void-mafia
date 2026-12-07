import { useEffect, useRef } from 'react';
import type { Stroke } from '@/types/gal';
import { BOARD_H, BOARD_W, PAPER, drawStrokes } from './galArt';

/** A drawing as a picture: on paper, 4 across to 3 down, as sharp as the screen. */
export function StrokeView({ strokes, width = '100%', radius = 12, label }: { strokes: readonly Stroke[]; width?: number | string; radius?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(40, Math.round((r.width || 200) * dpr));
      cv.width = w; cv.height = Math.round(w * BOARD_H / BOARD_W);
      const c = cv.getContext('2d');
      if (!c) return;
      c.fillStyle = PAPER; c.fillRect(0, 0, cv.width, cv.height);
      drawStrokes(c, strokes, cv.width);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [strokes]);
  return <canvas ref={ref} role="img" aria-label={label ?? 'ნახატი'} style={{ width, aspectRatio: `${BOARD_W} / ${BOARD_H}`, display: 'block', borderRadius: radius, background: PAPER, border: '2px solid rgba(0,0,0,.25)' }} />;
}
