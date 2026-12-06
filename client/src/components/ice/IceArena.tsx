import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { IceEvent } from './iceCore';
import { Stage, type HudInfo, type Source, type StageSeat } from './iceStage';
import type { IceAudio } from './iceAudio';
import { RECOVER_COST } from './iceCore';

/**
 * ყინულის ბიძგი — the ice on a canvas that fills what it is given, and the thumbs on top of it.
 *
 * The stage (iceStage.ts) is drawn on it sixty times a second from whatever it is given to draw (`source`): the server's
 * ice, or a little world playing by itself behind a menu. For somebody who plays, the left of the screen is a stick that
 * appears where a thumb is put down, and on the right are the two buttons — the dodge (which is also what pulls a rider
 * back from the edge) and, when a rocket is held, the shot. On a keyboard: arrows or WASD, space for the dodge, F to fire.
 *
 * Everything it wants to say goes out by the callbacks, which may change on every draw of the screen around it without
 * the ice noticing.
 */
export interface ArenaProps {
  source: Source;
  seats: () => readonly StageSeat[];
  mySeat: () => number;
  audio: IceAudio | null;
  role: 'play' | 'watch' | 'demo';
  subscribe: (fn: (events: IceEvent[]) => void) => () => void;
  duo?: () => boolean;
  onHud?: (h: HudInfo) => void;
  /** Where the stick is (−1…1 each way) — for `play`. */
  onStick?: (x: number, y: number) => void;
  onPress?: (kind: 'dash' | 'fire') => void;
  /** Called every frame, so that a held stick can be repeated. */
  onTick?: () => void;
  children?: ReactNode;
}

const STICK_R = 46;

export function IceArena({ source, seats, mySeat, audio, role, subscribe, duo, onHud, onStick, onPress, onTick, children }: ArenaProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  // What the stage calls is whatever the screen wants now, not what it wanted when the stage was made.
  const cb = useRef({ seats, mySeat, duo, onHud, onStick, onPress, onTick, source, subscribe });
  cb.current = { seats, mySeat, duo, onHud, onStick, onPress, onTick, source, subscribe };
  const [hud, setHud] = useState<HudInfo | null>(null);

  useEffect(() => {
    const cv = canvas.current, box = wrap.current;
    if (!cv || !box) return undefined;
    const ctx = cv.getContext('2d', { alpha: false });
    if (!ctx) return undefined;
    const stage = new Stage({
      source: { view: now => cb.current.source.view(now) },
      seats: () => cb.current.seats(),
      mySeat: () => cb.current.mySeat(),
      audio, role,
      subscribe: fn => cb.current.subscribe(fn),
      duo: () => cb.current.duo?.() ?? false,
      onHud: h => { cb.current.onHud?.(h); if (role === 'play') setHud(h); },
    });
    stageRef.current = stage;

    // The picture is as sharp as the screen, but not sharper than a phone can keep up with: if it cannot hold a steady
    // pace, it is drawn smaller and stretched. (A picture behind a menu is drawn smaller and half as often.)
    let quality = role === 'demo' ? 0.7 : 1;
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
      if (role === 'demo' && now - last < 30) { raf = requestAnimationFrame(loop); return; }
      const ft = now - last; last = now;
      frames++; if (ft > 26) slow++;
      if (frames >= 60 && role !== 'demo') { if (slow > 30 && quality > 0.55) { quality = Math.max(0.55, quality - 0.2); fit(); } frames = 0; slow = 0; }
      cb.current.onTick?.();
      // the stage works in the clock of the pipe: the wall clock
      stage.frame(ctx, Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); stage.destroy(); stageRef.current = null; };
    // The ice is made once; what is around it changes freely.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, audio]);

  const dash = () => { stageRef.current?.localDash(); cb.current.onPress?.('dash'); };
  const fire = () => { cb.current.onPress?.('fire'); };

  return (
    <div ref={wrap} className="relative flex-1 min-h-0 w-full" style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
      <canvas ref={canvas} aria-label="ყინული" role="img" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }} data-testid="ice-canvas" />
      {role === 'play' && <Controls onStick={(x, y) => cb.current.onStick?.(x, y)} onDash={dash} onFire={fire} hud={hud} />}
      {children}
    </div>
  );
}

// ── Thumbs ──────────────────────────────────────────────────────────────────────

function Controls({ onStick, onDash, onFire, hud }: { onStick: (x: number, y: number) => void; onDash: () => void; onFire: () => void; hud: HudInfo | null }) {
  const zone = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const cur = useRef<{ id: number; x0: number; y0: number } | null>(null);
  const keys = useRef(new Set<string>());
  const fns = useRef({ onStick, onDash, onFire });
  fns.current = { onStick, onDash, onFire };

  const show = (on: boolean, x = 0, y = 0, dx = 0, dy = 0) => {
    const b = base.current, k = knob.current;
    if (!b || !k) return;
    b.style.opacity = on ? '1' : '0';
    if (on) { b.style.transform = `translate(${x - STICK_R - 8}px, ${y - STICK_R - 8}px)`; k.style.transform = `translate(${dx}px, ${dy}px)`; }
  };

  useEffect(() => {
    const el = zone.current;
    if (!el) return undefined;
    const move = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      let dx = e.clientX - c.x0, dy = e.clientY - c.y0;
      const l = Math.hypot(dx, dy);
      if (l > STICK_R) { dx = dx / l * STICK_R; dy = dy / l * STICK_R; }
      const m = Math.hypot(dx, dy) / STICK_R;
      const dead = 0.14;
      if (m < dead) fns.current.onStick(0, 0);
      else { const k = (m - dead) / (1 - dead) / m; fns.current.onStick(dx / STICK_R * k, dy / STICK_R * k); }
      const r = el.getBoundingClientRect();
      show(true, c.x0 - r.left, c.y0 - r.top, dx, dy);
    };
    const end = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      cur.current = null; fns.current.onStick(0, 0); show(false);
    };
    const down = (e: PointerEvent) => {
      if (cur.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      cur.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch { /* not everywhere */ }
      move(e);
    };
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); };
  }, []);

  // the keyboard
  useEffect(() => {
    const stick = () => {
      const k = keys.current;
      let x = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
      let y = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      fns.current.onStick(x, y);
    };
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) { e.preventDefault(); keys.current.add(e.code); stick(); }
      else if (['Space', 'ShiftLeft', 'ShiftRight', 'KeyJ'].includes(e.code)) { e.preventDefault(); if (!e.repeat) fns.current.onDash(); }
      else if (['KeyF', 'KeyK', 'Enter'].includes(e.code)) { e.preventDefault(); if (!e.repeat) fns.current.onFire(); }
    };
    const up = (e: KeyboardEvent) => { if (keys.current.delete(e.code)) stick(); };
    const blur = () => { if (keys.current.size) { keys.current.clear(); stick(); } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); fns.current.onStick(0, 0); };
  }, []);

  const stamina = hud?.stamina ?? 1;
  const ready = stamina >= 0.5;
  const rockets = hud?.rockets ?? 0;
  const hanging = hud?.state === 'hang';
  const saveReady = stamina >= RECOVER_COST;
  const btn = (size: number): React.CSSProperties => ({ width: size, height: size, borderRadius: size / 2, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' });

  return (
    <>
      <div ref={zone} data-testid="ice-stick" style={{ position: 'absolute', left: 0, right: '36%', top: '34%', bottom: 0, touchAction: 'none' }}>
        <div ref={base} style={{ position: 'absolute', left: 0, top: 0, width: STICK_R * 2 + 16, height: STICK_R * 2 + 16, opacity: 0, transition: 'opacity .12s', pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(255,255,255,0.14)', border: '2px solid rgba(255,255,255,0.45)' }} />
          <div ref={knob} style={{ position: 'absolute', left: STICK_R + 8 - 24, top: STICK_R + 8 - 24, width: 48, height: 48, borderRadius: '50%', background: 'rgba(255,255,255,0.8)', boxShadow: '0 3px 10px rgba(0,0,0,.35)' }} />
        </div>
      </div>
      {/* the dodge: also what pulls a rider back from the edge */}
      <button data-testid="ice-dash" aria-label="დოჯი" onPointerDown={e => { e.preventDefault(); onDash(); }} className="absolute flex flex-col items-center justify-center font-display font-black"
        style={{
          ...btn(96), right: 16, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 26px)', color: '#fff', fontSize: 14, lineHeight: 1.05,
          background: hanging && saveReady ? 'radial-gradient(circle at 35% 30%, #fff58a, #ff9f1c)' : ready ? 'radial-gradient(circle at 35% 30%, #5be8d8, #1f8fc4)' : 'radial-gradient(circle at 35% 30%, #7f93a8, #3d5069)',
          border: `3px solid ${saveReady ? '#ffffff' : 'rgba(255,255,255,0.55)'}`, boxShadow: hanging && saveReady ? '0 0 0 6px rgba(255,243,106,.5), 0 8px 22px rgba(0,0,0,.4)' : '0 8px 22px rgba(0,0,0,.4)',
          animation: hanging && saveReady ? 'iceHot .35s ease-in-out infinite alternate' : undefined,
        }}>
        <span style={{ fontSize: 30 }}>⚡</span>
        <span>{hanging ? 'გადარჩი!' : 'დოჯი'}</span>
        <span aria-hidden style={{ position: 'absolute', left: 8, right: 8, bottom: 7, height: 5, borderRadius: 3, background: 'rgba(0,0,0,.35)', overflow: 'hidden' }}>
          <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.max(0, Math.min(1, stamina)) * 100)}%`, background: saveReady ? '#fff' : ready ? '#ffd24a' : '#ff8a5c' }} />
        </span>
      </button>
      {/* a rocket, when there is one to fire */}
      <button data-testid="ice-fire" aria-label="რაკეტა" onPointerDown={e => { e.preventDefault(); if (rockets > 0) onFire(); }} disabled={rockets <= 0} className="absolute flex items-center justify-center font-display font-black"
        style={{
          ...btn(66), right: 122, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 40px)', fontSize: 26, color: '#fff', opacity: rockets > 0 ? 1 : 0.28,
          background: 'radial-gradient(circle at 35% 30%, #ffb27a, #e0501e)', border: '3px solid rgba(255,255,255,0.6)', boxShadow: '0 6px 16px rgba(0,0,0,.4)',
        }}>
        🚀
        {rockets > 0 && <span className="absolute font-display font-black" style={{ right: -2, top: -4, minWidth: 22, height: 22, borderRadius: 11, background: '#fff', color: '#c43c10', fontSize: 13, lineHeight: '22px', textAlign: 'center' }}>{rockets}</span>}
      </button>
      <style>{'@keyframes iceHot{from{transform:scale(1)}to{transform:scale(1.1)}}'}</style>
    </>
  );
}
