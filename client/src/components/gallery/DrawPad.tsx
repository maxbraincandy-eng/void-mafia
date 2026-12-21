import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Stroke, Twist } from '@/types/gal';
import { BOARD_H, BOARD_W, COLOR_NAMES, PALETTE, PAPER, WIDTHS, drawStrokes } from './galArt';

/**
 * The drawing board: a sheet of paper, a pen that follows a finger or a mouse, twelve colours, four widths, undo and
 * clear. The twists change it: one line only (the pen cannot be lifted twice), blind (what is drawn is not shown until
 * the time is up), one colour. What is drawn is kept in `strokesRef`, for whoever sends it.
 */
const MIN_STEP = 5;                               // board units: a point is kept only when the pen has moved this far
const MAX_POINTS = 2400;

export function DrawPad({ strokesRef, twist, locked, onChange }: { strokesRef: MutableRefObject<Stroke[]>; twist: Twist; locked: boolean; onChange?: (n: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(1);
  const [count, setCount] = useState(strokesRef.current.length);
  const cur = useRef<{ id: number; s: Stroke } | null>(null);
  const opts = useRef({ color, width, twist, locked });
  opts.current = { color: twist === 'mono' ? 0 : color, width, twist, locked };
  const pointsLeft = useRef(MAX_POINTS);

  const paint = () => {
    const el = cv.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    c.fillStyle = PAPER; c.fillRect(0, 0, el.width, el.height);
    if (opts.current.twist === 'blind' && !opts.current.locked) {
      c.fillStyle = 'rgba(0,0,0,.06)'; c.fillRect(0, 0, el.width, el.height);
      c.font = `${el.width * 0.16}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = 0.25; c.fillText('🙈', el.width / 2, el.height / 2); c.globalAlpha = 1;
      // only the pen's tip is shown
      const s = cur.current?.s;
      if (s && s.p.length >= 2) { const k = el.width / BOARD_W; c.fillStyle = '#e5384f'; c.beginPath(); c.arc(s.p[s.p.length - 2]! * k, s.p[s.p.length - 1]! * k, 6, 0, Math.PI * 2); c.fill(); }
      return;
    }
    drawStrokes(c, cur.current ? [...strokesRef.current, cur.current.s] : strokesRef.current, el.width);
  };

  useEffect(() => {
    const el = cv.current;
    if (!el) return undefined;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.max(100, Math.round(r.width * dpr)); el.height = Math.round(el.width * BOARD_H / BOARD_W);
      paint();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const at = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [Math.max(0, Math.min(BOARD_W, Math.round((e.clientX - r.left) / r.width * BOARD_W))), Math.max(0, Math.min(BOARD_H, Math.round((e.clientY - r.top) / r.height * BOARD_H)))];
    };
    const down = (e: PointerEvent) => {
      const o = opts.current;
      if (o.locked || cur.current) return;
      if (o.twist === 'oneline' && strokesRef.current.length >= 1) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch { /* not everywhere */ }
      const [x, y] = at(e);
      cur.current = { id: e.pointerId, s: { c: o.color, w: o.width, p: [x, y] } };
      paint();
    };
    const move = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      const [x, y] = at(e);
      const n = c.s.p.length;
      if (Math.hypot(x - c.s.p[n - 2]!, y - c.s.p[n - 1]!) < MIN_STEP || pointsLeft.current <= 0) return;
      c.s.p.push(x, y); pointsLeft.current--;
      paint();
    };
    const end = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      cur.current = null;
      if (c.s.p.length === 2) c.s.p.push(c.s.p[0]!, c.s.p[1]!);          // a tap is a dot
      strokesRef.current = [...strokesRef.current, c.s];
      setCount(strokesRef.current.length); onChange?.(strokesRef.current.length);
      paint();
    };
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return () => { ro.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { paint(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [locked, twist]);

  const undo = () => { strokesRef.current = strokesRef.current.slice(0, -1); setCount(strokesRef.current.length); onChange?.(strokesRef.current.length); paint(); };
  const clear = () => { strokesRef.current = []; pointsLeft.current = MAX_POINTS; setCount(0); onChange?.(0); paint(); };
  const one = twist === 'oneline';
  const btn = (on: boolean) => ({ minWidth: 44, height: 40, borderRadius: 12, padding: '0 10px', fontSize: 13, fontWeight: 800, color: '#fff', background: on ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.25)', opacity: locked ? 0.4 : 1 } as const);

  return (
    <div className="flex flex-col" style={{ gap: 8 }} data-testid="gal-pad">
      <canvas ref={cv} data-testid="gal-canvas" aria-label="ტილო" style={{ width: '100%', aspectRatio: `${BOARD_W} / ${BOARD_H}`, display: 'block', borderRadius: 14, background: PAPER, border: '3px solid rgba(255,255,255,.35)', touchAction: 'none', cursor: locked ? 'not-allowed' : 'crosshair', boxShadow: '0 8px 24px rgba(0,0,0,.35)' }} />
      {twist !== 'mono' && (
        <div className="flex flex-wrap justify-center" style={{ gap: 0 }} role="group" aria-label="ფერები">
          {PALETTE.map((p, i) => (
            <button key={p} onClick={() => setColor(i)} disabled={locked} aria-label={COLOR_NAMES[i]} aria-pressed={color === i} data-testid={`gal-color-${i}`}
              className="flex items-center justify-center" style={{ width: 40, height: 44 }}>
              <span aria-hidden style={{ width: 30, height: 30, borderRadius: 15, background: p, border: color === i ? '3px solid #fff' : '2px solid rgba(255,255,255,.35)', boxShadow: color === i ? '0 0 0 2px #ff8a5c' : undefined, transform: color === i ? 'scale(1.15)' : undefined }} />
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center justify-center" style={{ gap: 8 }}>
        {WIDTHS.map((w, i) => (
          <button key={w} onClick={() => setWidth(i)} disabled={locked} aria-label={`ხაზი ${i + 1}`} aria-pressed={width === i} data-testid={`gal-width-${i}`} style={{ ...btn(width === i), width: 44 }}>
            <span style={{ display: 'inline-block', width: 6 + i * 6, height: 6 + i * 6, borderRadius: '50%', background: '#fff' }} />
          </button>
        ))}
        {!one && <button onClick={undo} disabled={locked || count === 0} aria-label="უკან" data-testid="gal-undo" style={btn(false)}>↩︎</button>}
        {!one && <button onClick={clear} disabled={locked || count === 0} aria-label="გასუფთავება" data-testid="gal-clear" style={btn(false)}>🗑</button>}
      </div>
    </div>
  );
}
