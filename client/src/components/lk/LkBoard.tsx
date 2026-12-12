import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Color, LkSeatView } from '@/types/lk';
import { RING, HOME_LANE, START, STARS, START_DIR, YARD_ORIGIN, YARD_CENTER, PALETTE, pieceXY, WIN } from './lkGeom';

/**
 * ლუდო — the board, drawn in SVG on a 15x15 grid: four yards with their nests, the cross of white cells with the
 * coloured starts (an arrow for the way the colour goes) and the stars (safe cells), the coloured lanes, and the four
 * triangles of home. Pieces are glossy tokens; they hop from cell to cell towards the places the server says, a captured
 * one flies back to its nest after the capturer has landed.
 */

export interface Burst { id: number; x: number; y: number; color: Color }

const SEAT_KEYS = (c: Color, i: number) => `${c}-${i}`;

function snapshot(seats: LkSeatView[]): Record<string, number> {
  const o: Record<string, number> = {};
  for (const s of seats) s.pieces.forEach((p, i) => { o[SEAT_KEYS(s.color, i)] = p; });
  return o;
}

/** The positions drawn: they step towards the server's, one cell at a time. `busy` while any piece is still on its way. */
function useHop(seats: LkSeatView[], stepMs: number, onStep?: () => void): { disp: Record<string, number>; busy: boolean } {
  const target = useMemo(() => snapshot(seats), [seats]);
  const [disp, setDisp] = useState<Record<string, number>>(target);
  const dispRef = useRef(disp);
  const stepCb = useRef(onStep);
  stepCb.current = onStep;
  const differs = (d: Record<string, number>) => Object.keys(target).some(k => (d[k] ?? target[k]) !== target[k]);
  useEffect(() => {
    if (!differs(dispRef.current)) return;
    const iv = setInterval(() => {
      const cur = { ...dispRef.current };
      let forward = false;
      for (const k of Object.keys(target)) {
        const d = cur[k] ?? target[k]!, g = target[k]!;
        if (d === g || g === -1) continue;
        if (g < d) { cur[k] = g; continue; }
        cur[k] = d === -1 ? 0 : d + 1;
        forward = true;
      }
      // a captured piece goes home to its nest only when the capturer has landed
      const stillGoing = Object.keys(target).some(k => target[k] !== -1 && (cur[k] ?? target[k]) !== target[k]);
      if (!stillGoing) for (const k of Object.keys(target)) if (target[k] === -1) cur[k] = -1;
      if (forward) stepCb.current?.();
      dispRef.current = cur;
      setDisp(cur);
      if (!differs(cur)) clearInterval(iv);
    }, stepMs);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, stepMs]);
  return { disp, busy: differs(disp) };
}

const STAR = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.15 : 0.37; const a = -Math.PI / 2 + (i * Math.PI) / 5; pts.push(`${(Math.cos(a) * r).toFixed(3)},${(Math.sin(a) * r).toFixed(3)}`); }
  return pts.join(' ');
})();

const Base = memo(function Base() {
  const cell = (r: number, c: number, fill = '#fffdf6', key?: string) => <rect key={key ?? `${r}-${c}`} x={c} y={r} width={1} height={1} fill={fill} stroke="rgba(70,45,10,.42)" strokeWidth={0.045} />;
  return (
    <g>
      <rect x={0} y={0} width={15} height={15} fill="#fffdf6" />
      {/* yards */}
      {([0, 1, 2, 3] as Color[]).map(c => {
        const [ox, oy] = YARD_ORIGIN[c]!; const p = PALETTE[c]!; const [cx, cy] = YARD_CENTER[c]!;
        return (
          <g key={c}>
            <rect x={ox} y={oy} width={6} height={6} fill={`url(#lkyard${c})`} />
            <rect x={ox + 0.95} y={oy + 0.95} width={4.1} height={4.1} rx={0.7} fill="#fffdf6" stroke="rgba(0,0,0,.22)" strokeWidth={0.06} />
            {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy], i) => (
              <g key={i}>
                <circle cx={cx + dx!} cy={cy + dy!} r={0.72} fill={p.tint} stroke={p.main} strokeWidth={0.1} />
                <circle cx={cx + dx!} cy={cy + dy!} r={0.5} fill="rgba(0,0,0,.09)" />
              </g>
            ))}
          </g>
        );
      })}
      {/* the cross */}
      {RING.map(([r, c], i) => cell(r, c, '#fffdf6', `r${i}`))}
      {([0, 1, 2, 3] as Color[]).flatMap(c => HOME_LANE[c]!.map(([r, col], i) => cell(r, col, PALETTE[c]!.main, `l${c}${i}`)))}
      {/* the starts, with the way they go */}
      {([0, 1, 2, 3] as Color[]).map(c => {
        const [r, col] = RING[START[c]!]!; const [dx, dy] = START_DIR[c]!;
        return (
          <g key={`s${c}`}>
            {cell(r, col, PALETTE[c]!.main, `st${c}`)}
            <polygon points="-.22,-.2 .27,0 -.22,.2" fill="#fff" opacity={0.95} transform={`translate(${col + 0.5} ${r + 0.5}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`} />
          </g>
        );
      })}
      {STARS.map(i => { const [r, c] = RING[i]!; return <polygon key={`star${i}`} points={STAR} fill="#b3ab98" stroke="#8d8672" strokeWidth={0.03} transform={`translate(${c + 0.5} ${r + 0.52})`} />; })}
      {/* home */}
      <rect x={6} y={6} width={3} height={3} fill="#fffdf6" />
      <polygon points="6,9 9,9 7.5,7.5" fill={PALETTE[0]!.main} />
      <polygon points="6,6 6,9 7.5,7.5" fill={PALETTE[1]!.main} />
      <polygon points="6,6 9,6 7.5,7.5" fill={PALETTE[2]!.main} />
      <polygon points="9,6 9,9 7.5,7.5" fill={PALETTE[3]!.main} />
      <path d="M6 6L9 9M9 6L6 9" stroke="rgba(255,255,255,.65)" strokeWidth={0.05} />
      <rect x={6} y={6} width={3} height={3} fill="none" stroke="rgba(70,45,10,.5)" strokeWidth={0.06} />
      <circle cx={7.5} cy={7.5} r={0.22} fill="#fffdf6" stroke="rgba(0,0,0,.3)" strokeWidth={0.04} />
    </g>
  );
});

function Token({ color, shadow = true }: { color: Color; shadow?: boolean }) {
  return (
    <g>
      {shadow && <ellipse cx={0.03} cy={0.27} rx={0.34} ry={0.14} fill="rgba(0,0,0,.38)" />}
      <circle r={0.4} fill={PALETTE[color]!.dark} />
      <circle r={0.35} fill={`url(#lkg${color})`} stroke="rgba(255,255,255,.55)" strokeWidth={0.03} />
      <circle r={0.2} fill="none" stroke="rgba(255,255,255,.8)" strokeWidth={0.05} />
      <circle r={0.1} fill={PALETTE[color]!.dark} opacity={0.55} />
      <ellipse cx={-0.12} cy={-0.17} rx={0.13} ry={0.07} fill="#fff" opacity={0.6} transform="rotate(-30 -.12 -.17)" />
    </g>
  );
}

const OFFSETS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [[-0.19, 0], [0.19, 0]],
  3: [[-0.2, 0.12], [0.2, 0.12], [0, -0.2]],
  4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]],
};

export interface LkBoardProps {
  seats: LkSeatView[];
  turn: Color | null;
  /** Pieces of my colour that can be moved now (empty: none to pick). */
  movable: number[];
  myColor: Color | null;
  onPick: (piece: number) => void;
  /** The board's side in pixels. */
  side: number;
  bursts: Burst[];
  stepMs?: number;
  onStep?: () => void;
  onBusy?: (busy: boolean) => void;
}

export function LkBoard({ seats, turn, movable, myColor, onPick, side, bursts, stepMs = 130, onStep, onBusy }: LkBoardProps) {
  const { disp, busy } = useHop(seats, stepMs, onStep);
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  const unit = (side - 14) / 15;
  const hitR = Math.max(0.62, 19 / unit);
  const active = new Set(seats.map(s => s.color));

  // what stands where, to put pieces that share a cell side by side
  const items = useMemo(() => {
    const out: Array<{ color: Color; i: number; pos: number; x: number; y: number; k: number; n: number }> = [];
    const cells = new Map<string, Array<{ color: Color; i: number; pos: number }>>();
    for (const s of seats) s.pieces.forEach((_, i) => {
      const pos = disp[SEAT_KEYS(s.color, i)] ?? s.pieces[i]!;
      const [x, y] = pieceXY(s.color, pos, i);
      const key = pos === -1 || pos === WIN ? `own${s.color}-${i}` : `${x.toFixed(2)},${y.toFixed(2)}`;
      (cells.get(key) ?? cells.set(key, []).get(key)!).push({ color: s.color, i, pos });
    });
    for (const g of cells.values()) g.forEach((p, k) => { const [x, y] = pieceXY(p.color, p.pos, p.i); out.push({ ...p, x, y, k, n: Math.min(4, g.length) }); });
    return out.sort((a, b) => a.y - b.y);
  }, [seats, disp]);

  return (
    <div style={{
      width: side, height: side, padding: 7, borderRadius: 16, boxSizing: 'border-box', position: 'relative',
      background: 'linear-gradient(135deg,#b9803f 0%,#8a5a2b 40%,#a56f36 70%,#744a22 100%)',
      boxShadow: '0 10px 26px rgba(0,0,0,.55), inset 0 0 0 2px rgba(255,220,160,.35), inset 0 -3px 6px rgba(0,0,0,.3)',
    }} data-testid="lk-board">
      <div style={{ position: 'absolute', inset: 0, borderRadius: 16, opacity: 0.22, pointerEvents: 'none', backgroundImage: 'repeating-linear-gradient(95deg,rgba(60,30,5,.5) 0 1px,transparent 1px 7px)' }} />
      <svg viewBox="0 0 15 15" width={side - 14} height={side - 14} style={{ display: 'block', borderRadius: 8, overflow: 'visible', boxShadow: '0 0 0 2px rgba(60,35,10,.65)', position: 'relative' }} role="img" aria-label="ლუდოს დაფა">
        <defs>
          {([0, 1, 2, 3] as Color[]).map(c => (
            <g key={c}>
              <radialGradient id={`lkg${c}`} cx="0.35" cy="0.3" r="0.8"><stop offset="0" stopColor={PALETTE[c]!.light} /><stop offset="0.55" stopColor={PALETTE[c]!.main} /><stop offset="1" stopColor={PALETTE[c]!.dark} /></radialGradient>
              <linearGradient id={`lkyard${c}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={PALETTE[c]!.light} /><stop offset="0.5" stopColor={PALETTE[c]!.main} /><stop offset="1" stopColor={PALETTE[c]!.dark} /></linearGradient>
            </g>
          ))}
        </defs>
        <Base />
        {/* the yard of the player whose turn it is glows; yards nobody plays from are dimmed */}
        {([0, 1, 2, 3] as Color[]).map(c => {
          const [ox, oy] = YARD_ORIGIN[c]!;
          if (!active.has(c)) return <rect key={`dim${c}`} x={ox} y={oy} width={6} height={6} fill="rgba(255,255,255,.55)" />;
          return turn === c ? <rect key={`on${c}`} x={ox + 0.05} y={oy + 0.05} width={5.9} height={5.9} fill="none" stroke="#fff" strokeWidth={0.18} className="lk-blink" /> : null;
        })}
        {items.map(it => {
          const [ox, oy] = it.n > 1 && it.pos !== -1 && it.pos !== WIN ? (OFFSETS[it.n]![it.k % it.n] ?? [0, 0]) : [0, 0];
          const s = it.pos === WIN ? 0.52 : it.n > 1 && it.pos !== -1 ? 0.8 : 1;
          const goingHome = it.pos === -1;
          const canPick = myColor === it.color && movable.includes(it.i);
          return (
            <g key={SEAT_KEYS(it.color, it.i)} style={{ transform: `translate(${it.x + ox}px,${it.y + oy}px)`, transition: goingHome ? 'transform .6s cubic-bezier(.3,1.3,.5,1)' : `transform ${Math.max(60, stepMs - 10)}ms linear` }} data-testid={`lk-piece-${it.color}-${it.i}`}>
              <g transform={`scale(${s})`}>
                <g key={it.pos} className={it.pos >= 0 && it.pos < WIN ? 'lk-hop' : undefined}>
                  <Token color={it.color} />
                </g>
              </g>
              {canPick && (
                <>
                  <circle r={0.5} fill="none" stroke="#fff" strokeWidth={0.09} className="lk-pulse" />
                  <circle r={hitR} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => onPick(it.i)} data-testid={`lk-pick-${it.i}`} />
                </>
              )}
            </g>
          );
        })}
        {bursts.map(b => (
          <g key={b.id} transform={`translate(${b.x} ${b.y})`}>
            <circle r={1.1} fill="none" stroke={PALETTE[b.color]!.light} strokeWidth={0.22} style={{ animation: 'lkBurst .7s ease-out forwards', transformBox: 'fill-box', transformOrigin: 'center' }} />
            <circle r={0.7} fill="#fff" opacity={0.7} style={{ animation: 'lkBurst .45s ease-out forwards', transformBox: 'fill-box', transformOrigin: 'center' }} />
          </g>
        ))}
      </svg>
    </div>
  );
}
