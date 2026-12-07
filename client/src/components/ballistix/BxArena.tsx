import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { BxEvent } from './bxCore';
import { TRICKS, SHOT_CD, type CharId } from './bxCore';
import { Stage, type HudInfo, type Source, type StageSeat } from './bxStage';
import type { BxAudio } from './bxAudio';

/**
 * ბალისტიქსი — the arena on a canvas that fills what it is given, and the thumbs on top of it.
 *
 * The stage (bxStage.ts) is drawn on it sixty times a second from whatever it is given to draw (`source`): the server's
 * match, a world playing on the phone itself, or a little match playing by itself behind a menu. For somebody who plays,
 * the lower left of the screen is a slider that appears where a thumb is put down (drag left and right: the bumper goes
 * that way), and on the right are the two buttons — the shot (a harder hit, for a moment) and the rider's own trick. On a
 * keyboard: A and D or the arrows, W or space for the shot, S or shift for the trick. With two on one phone the lower
 * half is the first player's and the upper half the second's, and on a keyboard the first has A, D, W, S and the second
 * the arrows.
 *
 * Everything it wants to say goes out by the callbacks, which may change on every draw of the screen around it.
 */
export interface ArenaProps {
  source: Source;
  seats: () => readonly StageSeat[];
  mySeat: () => number;
  audio: BxAudio | null;
  role: 'play' | 'watch' | 'demo';
  subscribe: (fn: (events: BxEvent[]) => void) => () => void;
  duo?: () => boolean;
  /** One thumb, or two players on one phone (the second one sits across the screen). */
  players?: 1 | 2;
  /** Which seat is at the bottom of the picture, if it is not the phone's own. */
  viewSeat?: () => number;
  onHud?: (h: HudInfo) => void;
  /** Where the stick is (−1…1) — for `play`; the second argument is the player (0 or 1). */
  onStick?: (x: number, player: number) => void;
  onPress?: (kind: 'dash' | 'fire', player: number) => void;
  onTick?: () => void;
  /** The characters of the players (for the trick's name and its button). */
  chars?: () => [CharId | undefined, CharId | undefined];
  children?: ReactNode;
}

const SLIDE = 70;                                  // how far a thumb goes for a full stick

export function BxArena({ source, seats, mySeat, audio, role, subscribe, duo, players = 1, viewSeat, onHud, onStick, onPress, onTick, chars, children }: ArenaProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ seats, mySeat, duo, onHud, onStick, onPress, onTick, source, subscribe, viewSeat });
  cb.current = { seats, mySeat, duo, onHud, onStick, onPress, onTick, source, subscribe, viewSeat };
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
      viewSeat: () => (cb.current.viewSeat ? cb.current.viewSeat() : cb.current.mySeat()),
      audio, role,
      subscribe: fn => cb.current.subscribe(fn),
      duo: () => cb.current.duo?.() ?? false,
      onHud: h => { cb.current.onHud?.(h); if (role !== 'demo') setHud(h); },
    });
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
      stage.frame(ctx, Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); stage.destroy(); };
    // The arena is made once; what is around it changes freely.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, audio]);

  const press = (k: 'dash' | 'fire', player: number) => {
    if (k === 'fire') audio?.shot();
    cb.current.onPress?.(k, player);
  };
  const cs = chars?.() ?? [undefined, undefined];

  return (
    <div ref={wrap} className="relative flex-1 min-h-0 w-full" style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
      <canvas ref={canvas} aria-label="არენა" role="img" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }} data-testid="bx-canvas" />
      {role === 'play' && <Controls players={players} onStick={(x, pl) => cb.current.onStick?.(x, pl)} onPress={press} hud={hud} chars={cs} />}
      {children}
    </div>
  );
}

// ── Thumbs ──────────────────────────────────────────────────────────────────────

interface CtlProps { players: 1 | 2; onStick: (x: number, player: number) => void; onPress: (k: 'dash' | 'fire', player: number) => void; hud: HudInfo | null; chars: [CharId | undefined, CharId | undefined] }

function Controls({ players, onStick, onPress, hud, chars }: CtlProps) {
  const fns = useRef({ onStick, onPress });
  fns.current = { onStick, onPress };
  const keys = useRef(new Set<string>());

  // the keyboard
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const axis = (left: string[], right: string[]) => (right.some(k => keys.current.has(k)) ? 1 : 0) - (left.some(k => keys.current.has(k)) ? 1 : 0);
    const stick = () => {
      if (players === 2) {
        fns.current.onStick(axis(['KeyA'], ['KeyD']), 0);
        // the second player sits across: their right is the screen's left, and they press the arrows as they see them
        fns.current.onStick(axis(['ArrowRight'], ['ArrowLeft']), 1);
      } else fns.current.onStick(axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), 0);
    };
    const MOVE = ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'];
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (MOVE.includes(e.code)) { e.preventDefault(); keys.current.add(e.code); stick(); return; }
      if (e.repeat) return;
      if (players === 2) {
        if (e.code === 'KeyW') { e.preventDefault(); fns.current.onPress('fire', 0); }
        else if (e.code === 'KeyS') { e.preventDefault(); fns.current.onPress('dash', 0); }
        else if (e.code === 'ArrowUp') { e.preventDefault(); fns.current.onPress('fire', 1); }
        else if (e.code === 'ArrowDown') { e.preventDefault(); fns.current.onPress('dash', 1); }
      } else if (['Space', 'KeyW', 'ArrowUp', 'KeyF'].includes(e.code)) { e.preventDefault(); fns.current.onPress('fire', 0); }
      else if (['ShiftLeft', 'ShiftRight', 'KeyS', 'ArrowDown', 'KeyE'].includes(e.code)) { e.preventDefault(); fns.current.onPress('dash', 0); }
    };
    const up = (e: KeyboardEvent) => { if (keys.current.delete(e.code)) stick(); };
    const blur = () => { if (keys.current.size) { keys.current.clear(); stick(); } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); fns.current.onStick(0, 0); if (players === 2) fns.current.onStick(0, 1); };
  }, [players]);

  return (
    <>
      <Slider player={0} players={players} onStick={x => fns.current.onStick(x, 0)} testid="bx-stick" />
      <Buttons player={0} players={players} onPress={k => fns.current.onPress(k, 0)} hud={players === 1 ? hud : null} char={chars[0]} />
      {players === 2 && (<>
        <Slider player={1} players={players} onStick={x => fns.current.onStick(x, 1)} testid="bx-stick-2" />
        <Buttons player={1} players={players} onPress={k => fns.current.onPress(k, 1)} hud={null} char={chars[1]} />
      </>)}
      <style>{'@keyframes bxReady{from{transform:scale(1)}to{transform:scale(1.08)}}'}</style>
    </>
  );
}

/** A thumb put down anywhere in its zone is the middle of the slider; moving it left or right steers. */
function Slider({ player, players, onStick, testid }: { player: number; players: number; onStick: (x: number) => void; testid: string }) {
  const zone = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const cur = useRef<{ id: number; x0: number; y0: number } | null>(null);
  const fn = useRef(onStick);
  fn.current = onStick;
  // the second player sits across: a drag to the screen's left is their right
  const sign = player === 1 ? -1 : 1;

  useEffect(() => {
    const el = zone.current;
    if (!el) return undefined;
    const show = (on: boolean, x = 0, y = 0, dx = 0) => {
      const b = base.current, k = knob.current;
      if (!b || !k) return;
      b.style.opacity = on ? '1' : '0';
      if (on) { b.style.transform = `translate(${x - SLIDE - 8}px, ${y - 28}px)`; k.style.transform = `translate(${dx}px, 0px)`; }
    };
    const move = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      let dx = e.clientX - c.x0;
      dx = Math.max(-SLIDE, Math.min(SLIDE, dx));
      const m = Math.abs(dx) / SLIDE;
      const dead = 0.1;
      fn.current(m < dead ? 0 : Math.sign(dx) * sign * Math.min(1, (m - dead) / (1 - dead) * 1.15));
      const r = el.getBoundingClientRect();
      show(true, c.x0 - r.left, c.y0 - r.top, dx);
    };
    const end = (e: PointerEvent) => {
      const c = cur.current;
      if (!c || e.pointerId !== c.id) return;
      cur.current = null; fn.current(0); show(false);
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
  }, [sign]);

  const top = player === 1;
  const style: React.CSSProperties = players === 2
    ? (top ? { top: 0, bottom: '58%', left: '30%', right: 0 } : { top: '58%', bottom: 0, left: 0, right: '30%' })
    : { top: '40%', bottom: 0, left: 0, right: '34%' };
  return (
    <div ref={zone} data-testid={testid} style={{ position: 'absolute', touchAction: 'none', ...style }}>
      <div ref={base} style={{ position: 'absolute', left: 0, top: 0, width: SLIDE * 2 + 16, height: 56, opacity: 0, transition: 'opacity .12s', pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 4, height: 48, borderRadius: 24, background: 'rgba(255,255,255,0.14)', border: '2px solid rgba(255,255,255,0.45)' }} />
        <div ref={knob} style={{ position: 'absolute', left: SLIDE + 8 - 22, top: 6, width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.85)', boxShadow: '0 3px 10px rgba(0,0,0,.35)' }} />
      </div>
    </div>
  );
}

function Buttons({ player, players, onPress, hud, char }: { player: number; players: number; onPress: (k: 'dash' | 'fire') => void; hud: HudInfo | null; char: CharId | undefined }) {
  const trick = char ? TRICKS[char] : null;
  const shotReady = !hud || hud.shotCd <= 0;
  const trickReady = !hud || hud.abilCd <= 0;
  const shotFrac = hud ? Math.max(0, Math.min(1, 1 - hud.shotCd / SHOT_CD)) : 1;
  const trickFrac = hud && trick ? Math.max(0, Math.min(1, 1 - hud.abilCd / trick.cd)) : 1;
  const two = players === 2;
  const flip = player === 1;
  const base: React.CSSProperties = two
    ? (flip ? { top: 'calc(env(safe-area-inset-top, 0px) + 8px)', left: 10 } : { bottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)', right: 10 })
    : { bottom: 'calc(env(safe-area-inset-bottom, 0px) + 26px)', right: 14 };
  const size = two ? 58 : 80;
  const ring = (frac: number, ready: boolean, active: boolean) =>
    `conic-gradient(${active ? '#ffd24a' : ready ? '#5be8d8' : '#8a7cff'} ${Math.round(frac * 360)}deg, rgba(255,255,255,0.12) 0)`;
  const btn = (sz: number): React.CSSProperties => ({ width: sz, height: sz, borderRadius: sz / 2, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', position: 'relative' });
  return (
    <div className="absolute flex items-center" style={{ ...base, gap: 10, flexDirection: flip ? 'row-reverse' : 'row', pointerEvents: 'none', zIndex: 5 }}>
      {/* the shot */}
      <button data-testid={player === 0 ? 'bx-fire' : 'bx-fire-2'} aria-label="ძლიერი დარტყმა" onPointerDown={e => { e.preventDefault(); onPress('fire'); }}
        className="flex flex-col items-center justify-center font-display font-black"
        style={{ ...btn(size * 0.86), pointerEvents: 'auto', color: '#fff', background: ring(shotFrac, shotReady, !!hud && hud.swing > 0), padding: 4 }}>
        <span style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: shotReady ? 'radial-gradient(circle at 35% 30%, #ffb27a, #e0501e)' : 'radial-gradient(circle at 35% 30%, #7f7ca8, #3d3a69)', boxShadow: '0 6px 16px rgba(0,0,0,.45)', border: '2px solid rgba(255,255,255,0.6)' }}>
          <span style={{ fontSize: two ? 20 : 26, lineHeight: 1 }}>💥</span>
          {!two && <span style={{ fontSize: 10.5, lineHeight: 1.1 }}>დარტყმა</span>}
        </span>
      </button>
      {/* the trick: the rider's own */}
      <button data-testid={player === 0 ? 'bx-trick' : 'bx-trick-2'} aria-label={trick?.name ?? 'უნარი'} onPointerDown={e => { e.preventDefault(); onPress('dash'); }}
        className="flex flex-col items-center justify-center font-display font-black"
        style={{ ...btn(size), pointerEvents: 'auto', color: '#fff', background: ring(trickFrac, trickReady, !!hud && hud.abilT > 0), padding: 4, animation: trickReady && hud ? 'bxReady .5s ease-in-out infinite alternate' : undefined }}>
        <span style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: trickReady ? 'radial-gradient(circle at 35% 30%, #5be8d8, #1f8fc4)' : 'radial-gradient(circle at 35% 30%, #7f93a8, #3d5069)', boxShadow: '0 8px 22px rgba(0,0,0,.45)', border: '2px solid rgba(255,255,255,0.7)' }}>
          <span style={{ fontSize: two ? 22 : 30, lineHeight: 1 }}>⚡</span>
          {!two && <span style={{ fontSize: 10, lineHeight: 1.05, textAlign: 'center', padding: '0 4px' }}>{trick?.name ?? 'უნარი'}</span>}
        </span>
      </button>
    </div>
  );
}
