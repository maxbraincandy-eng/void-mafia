/**
 * A few bursts of fireworks. Transforms and opacity only, no canvas and no loop, so an old phone stays cool; it never takes
 * a touch, and with «reduce motion» it is a few still sparks.
 */
import { useMemo } from 'react';
import './newyear.css';

const COLOURS = ['#ffd36b', '#ff5a5f', '#4ee08a', '#7fc8ff', '#d9a6ff'];
/** where each burst opens (percent of the box) and when (seconds) */
const BURSTS: Array<[number, number, number]> = [[24, 24, 0], [74, 18, .55], [50, 40, 1.15], [18, 56, 1.8], [82, 48, 2.4], [46, 16, 3.1], [30, 34, 3.8], [70, 62, 4.4]];
const SPARKS = 14;

export const prefersStill = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Fireworks() {
  const still = useMemo(prefersStill, []);
  return (
    <div className="nyf" data-still={still || undefined} aria-hidden data-testid="ny-fireworks">
      {BURSTS.slice(0, still ? 3 : BURSTS.length).map(([x, y, at], b) => (
        <i key={b} className="nyf-burst" style={{ left: `${x}%`, top: `${y}%`, color: COLOURS[b % COLOURS.length] }}>
          {Array.from({ length: SPARKS }, (_, i) => {
            const a = (i / SPARKS) * Math.PI * 2;
            const r = 56 + (i % 2) * 28;
            return <b key={i} style={{ '--x': `${Math.round(Math.cos(a) * r)}px`, '--y': `${Math.round(Math.sin(a) * r)}px`, animationDelay: `${at}s` } as React.CSSProperties} />;
          })}
        </i>
      ))}
    </div>
  );
}
