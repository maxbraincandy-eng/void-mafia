import { useRef } from 'react';
import { PALETTE } from './lkGeom';
import type { Color } from '@/types/lk';

/**
 * The die: a real cube in CSS 3D. It tumbles (several turns, then settles) each time `spin` changes, and comes to rest
 * on `value`. The pips are drawn, not text. `active` pulses a glow in the player's colour; `onClick` makes it a button.
 */

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
/** The turn of the cube that brings face v to the front: [rotateX, rotateY]. */
const REST: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const FACE: Record<number, string> = { 1: '', 2: 'rotateY(90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(-90deg)', 6: 'rotateY(180deg)' };

function Face({ v, size }: { v: number; size: number }) {
  const h = size / 2;
  return (
    <div style={{
      position: 'absolute', inset: 0, borderRadius: size * 0.2, transform: `${FACE[v]} translateZ(${h}px)`,
      background: 'linear-gradient(145deg,#ffffff 0%,#f1efe8 55%,#d9d5c8 100%)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.18), inset 0 -4px 8px rgba(0,0,0,.1)',
      display: 'grid', gridTemplate: 'repeat(3,1fr)/repeat(3,1fr)', padding: size * 0.14, backfaceVisibility: 'hidden',
    }}>
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {PIPS[v]!.includes(k) && <i style={{ width: size * 0.19, height: size * 0.19, borderRadius: '50%', background: v === 1 ? 'radial-gradient(circle at 35% 30%,#ff7b73,#c4150f)' : 'radial-gradient(circle at 35% 30%,#555,#111)', boxShadow: 'inset 0 -1px 2px rgba(255,255,255,.25)' }} />}
        </span>
      ))}
    </div>
  );
}

export function LkDice({ value, spin, size = 54, color, active = false, faded = false, onClick, label }: {
  value: number | null; spin: number; size?: number; color: Color; active?: boolean; faded?: boolean; onClick?: () => void; label?: string;
}) {
  const v = value && value >= 1 && value <= 6 ? value : 1;
  const [rx, ry] = REST[v]!;
  // each roll adds whole turns, so the cube always tumbles forward and ends on the value
  const turns = useRef(0);
  const lastSpin = useRef(spin);
  if (spin !== lastSpin.current) { turns.current += 2; lastSpin.current = spin; }
  const k = turns.current * 360;
  const pal = PALETTE[color]!;
  const body = (
    <div style={{ width: size, height: size, perspective: size * 5, opacity: faded ? 0.5 : 1, transition: 'opacity .25s' }}>
      <div style={{ width: size, height: size, transformStyle: 'preserve-3d', transform: 'rotateX(-20deg) rotateY(-26deg)' }}>
        <div style={{ width: size, height: size, position: 'relative', transformStyle: 'preserve-3d', transform: `rotateX(${rx + k}deg) rotateY(${ry + k}deg)`, transition: 'transform .75s cubic-bezier(.18,.8,.25,1)' }}>
          {[1, 2, 3, 4, 5, 6].map(f => <Face key={f} v={f} size={size} />)}
        </div>
      </div>
    </div>
  );
  const style = {
    width: size + 8, height: size + 8, borderRadius: size * 0.28, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    background: active ? `radial-gradient(circle,${pal.light}55,transparent 70%)` : 'transparent',
    ['--lk-glow' as string]: pal.main, animation: active && onClick ? 'lkGlow 1.2s ease-in-out infinite' : undefined,
  } as React.CSSProperties;
  if (!onClick) return <div style={style} aria-label={label ?? `კამათელი ${v}`} role="img" data-testid="lk-dice">{body}</div>;
  return <button type="button" onClick={onClick} style={style} aria-label={label ?? 'კამათლის გაგორება'} data-testid="lk-dice">{body}</button>;
}
