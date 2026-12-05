import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import {
  ARENA_W, ARENA_H, PLAYER_W, PLAYER_H, PLAYER_TOP, LIVES, POINTS, isBad,
  mulberry32, type Rain, type Counts, type Good,
} from './yavelaSchedule';
import { createSim, stepSim, seekSim, reviveSim, itemY, drainEvents, scoreOf, type SimEvent } from './yavelaSim';
import { loadSprites, type Sprites } from './yavelaSprites';

/**
 * ყაველას თავგადასავალი — the rain, drawn, and the thumb that moves him.
 *
 * One canvas, a fixed 360 × 640 world scaled to fit (so a tall phone, a short phone and a desktop
 * all play the same game), and one loop. The rules are in yavelaSim.ts; this file only reads the
 * finger, asks the simulation how far the round has got, and paints it.
 *
 * Moving him: on a touch screen the finger is a handle — slide anywhere and he moves by as much as
 * the finger does, so the thumb never covers him. A mouse over the arena places him where it points;
 * the arrow keys and A/D move him too.
 *
 * Watching: the same rain, the same him — moved not by a finger but by where the player's thumb was
 * last said to be, and showing the server's numbers rather than his own (see `follow` and `hud`).
 */

export interface ArenaResult { counts: Counts; hits: number; ms: number; score: number }

interface Props {
  /** The rain: made as far ahead as it is needed, for as long as he lasts. */
  rain: Rain;
  /** Milliseconds into the run — negative while the countdown runs. */
  clock: () => number;
  /** Called about four times a second while it is going. */
  onProgress: (c: { counts: Counts; hits: number; ms: number }) => void;
  /** Called once, when it ends: out of lives. There is no clock. */
  onOver: (r: ArenaResult) => void;
  /** Catches and hits, for what he has to say about them. */
  onEvent?: (e: SimEvent) => void;
  /**
   * Somebody watching: no finger moves him — `x` says where he is, in arena units, at this moment — and
   * nothing he does is reported. The run is not theirs to end: the server says when it is over.
   */
  follow?: { x: (nowMs: number) => number };
  /** What to show for the score and the lives instead of his own: the server's, for somebody watching. */
  hud?: { score: number; lives: number } | null;
  /** Where his thumb is, about thirty times a second: for whoever is watching the player. */
  onPos?: (x: number) => void;
  /** Whatever the room wants above the arena — the standings, usually. */
  top?: ReactNode;
  /** Laid over the arena. */
  children?: ReactNode;
}

const GLINT: Record<Good, string> = { bronze: '#e0a060', silver: '#dfe6f0', gold: '#ffd24a', cup: '#fff3b0' };
const SPEED_KEYS = 560;   // units per second with the arrow keys

interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; color: string; text?: string; size: number }

export function YavelaArena({ rain, clock, onProgress, onOver, onEvent, follow, hud: hudOverride, onPos, top, children }: Props) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ onProgress, onOver, onEvent, clock, follow, hudOverride, onPos });
  live.current = { onProgress, onOver, onEvent, clock, follow, hudOverride, onPos };
  const watching = !!follow;
  const [hud, setHud] = useState({ score: 0, lives: LIVES, countdown: 0 });

  useEffect(() => {
    const wrapEl = wrap.current, canvasEl = canvas.current;
    if (!wrapEl || !canvasEl) return;
    const g = canvasEl.getContext('2d');
    if (!g) return;

    const sim = createSim(rain);
    // A handle for tests in the browser, in development only: a production build does not contain it.
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__yavelaSim = sim;
    const stars = (() => { const r = mulberry32(7); return Array.from({ length: 36 }, () => ({ x: r() * ARENA_W, y: r() * ARENA_H, s: 0.6 + r() * 1.4, k: 6 + r() * 22 })); })();
    const particles: Particle[] = [];
    let sprites: Sprites | null = null;
    let raf = 0, last = 0, lastProgress = 0, lastHud = 0, lastPos = 0, over = false, disposed = false;
    let px = ARENA_W / 2;
    let dragging = false, lastPointerX = 0, keyDir = 0;
    let flashUntil = 0, shakeUntil = 0, happyUntil = 0, hurtUntil = 0, pulseUntil = 0;
    let scale = 1, ox = 0, oy = 0, dpr = 1;
    let bg: CanvasGradient | null = null;
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    // Gradients are in arena units, so they are made once and used whatever the scale.
    const inner = g.createLinearGradient(0, 0, 0, ARENA_H);
    inner.addColorStop(0, '#0d1230'); inner.addColorStop(1, '#241a58');
    const floor = g.createLinearGradient(0, ARENA_H - 16, 0, ARENA_H);
    floor.addColorStop(0, '#2b2166'); floor.addColorStop(1, '#120d33');

    // Sitting down in the middle of a round: start from where the rain is, not from its beginning.
    if (watching) { const t0 = live.current.clock(); if (t0 > 1500) seekSim(sim, t0); }

    loadSprites().then(s => { if (!disposed) sprites = s; }).catch(() => { /* nothing to draw with; the round still runs */ });

    // ── size ────────────────────────────────────────────────────────────────────
    const resize = () => {
      const r = wrapEl.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvasEl.width = Math.max(1, Math.round(r.width * dpr));
      canvasEl.height = Math.max(1, Math.round(r.height * dpr));
      scale = Math.min(r.width / ARENA_W, r.height / ARENA_H);
      ox = (r.width - ARENA_W * scale) / 2;
      oy = (r.height - ARENA_H * scale) / 2;
      bg = null;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrapEl);
    resize();

    // ── input ───────────────────────────────────────────────────────────────────
    const toArena = (clientX: number) => (clientX - wrapEl.getBoundingClientRect().left - ox) / scale;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      lastPointerX = e.clientX;
      try { wrapEl.setPointerCapture(e.pointerId); } catch { /* not every browser lets it */ }
      if (e.pointerType === 'mouse') px = toArena(e.clientX);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') { px = toArena(e.clientX); return; }
      if (!dragging) return;
      px += (e.clientX - lastPointerX) / scale;
      lastPointerX = e.clientX;
    };
    const up = () => { dragging = false; };
    const keyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keyDir = -1;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') keyDir = 1;
    };
    const keyUp = (e: KeyboardEvent) => {
      if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && keyDir < 0) keyDir = 0;
      if ((e.code === 'ArrowRight' || e.code === 'KeyD') && keyDir > 0) keyDir = 0;
    };
    // Somebody who is only watching has no finger on the arena: nothing here is theirs to move.
    if (!watching) {
      wrapEl.addEventListener('pointerdown', down);
      wrapEl.addEventListener('pointermove', move);
      wrapEl.addEventListener('pointerup', up);
      wrapEl.addEventListener('pointercancel', up);
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);
    }

    // ── what happened ───────────────────────────────────────────────────────────
    const handle = (ev: SimEvent, now: number) => {
      live.current.onEvent?.(ev);
      if (ev.type === 'catch') {
        happyUntil = now + 380; pulseUntil = now + 220;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.2832, v = 90 + (i % 3) * 50;
          particles.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, born: now, life: 520, color: GLINT[ev.kind], size: 2 + (i % 2) });
        }
        particles.push({ x: ev.x, y: ev.y - 14, vx: 0, vy: -70, born: now, life: 760, color: '#ffffff', text: `+${POINTS[ev.kind]}`, size: 16 });
        if (ev.kind === 'cup') { SFX.voteConfirm(); haptic('success'); }
        else if (ev.kind === 'gold') { SFX.join(); haptic('tap'); }
        else { SFX.click(); haptic('tap'); }
      } else if (ev.type === 'hit') {
        hurtUntil = now + 650; flashUntil = now + 320; shakeUntil = now + 280;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * 6.2832;
          particles.push({ x: px, y: PLAYER_TOP + 30, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, born: now, life: 480, color: '#ff4d5e', size: 3 });
        }
        SFX.splat(); haptic('heavy');
      }
    };

    // ── drawing ─────────────────────────────────────────────────────────────────
    const paint = (t: number, now: number) => {
      const W = canvasEl.width / dpr, H = canvasEl.height / dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!bg) { bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0a0e1f'); bg.addColorStop(1, '#1d1646'); }
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      g.save();
      g.translate(ox, oy);
      g.scale(scale, scale);
      if (now < shakeUntil) { const k = (shakeUntil - now) / 280; g.translate((Math.random() - 0.5) * 7 * k, (Math.random() - 0.5) * 7 * k); }
      g.beginPath(); g.rect(0, 0, ARENA_W, ARENA_H); g.clip();

      // the arena itself, a little lighter than what is around it
      g.fillStyle = inner; g.fillRect(0, 0, ARENA_W, ARENA_H);
      const tt = Math.max(0, t) / 1000;
      g.fillStyle = 'rgba(190,205,255,0.55)';
      for (const s of stars) g.fillRect(s.x, (s.y + tt * s.k) % ARENA_H, s.s, s.s);
      // the floor
      g.fillStyle = floor; g.fillRect(0, ARENA_H - 16, ARENA_W, 16);
      g.fillStyle = 'rgba(160,140,255,0.5)'; g.fillRect(0, ARENA_H - 16, ARENA_W, 1.5);

      if (sprites) {
        for (const it of sim.active) {
          const y = itemY(it, sim.t);
          if (isBad(it.kind)) {
            g.save(); g.translate(it.x, y); g.rotate(Math.sin(now / 260 + it.id) * 0.06);
            g.drawImage(sprites.bad[it.kind], -it.w / 2, -it.h / 2, it.w, it.h);
            g.restore();
          } else {
            if (it.kind === 'cup') { g.save(); g.shadowColor = 'rgba(255,210,74,0.85)'; g.shadowBlur = 14; g.drawImage(sprites.good.cup, it.x - it.w / 2, y - it.h / 2, it.w, it.h); g.restore(); }
            else g.drawImage(sprites.good[it.kind], it.x - it.w / 2, y - it.h / 2, it.w, it.h);
          }
        }
        // him
        const img = now < hurtUntil ? sprites.hurt : now < happyUntil ? sprites.happy : sprites.figure;
        const stretch = now < pulseUntil ? 1 + 0.09 * ((pulseUntil - now) / 220) : 1;
        g.save();
        g.globalAlpha = sim.t < sim.invulnUntil && Math.floor(now / 90) % 2 ? 0.4 : 1;
        g.translate(sim.x, ARENA_H - 14);
        g.scale(2 - stretch, stretch);
        g.drawImage(img, -PLAYER_W / 2, -PLAYER_H, PLAYER_W, PLAYER_H);
        g.restore();
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!, age = now - p.born;
        if (age > p.life) { particles.splice(i, 1); continue; }
        const k = age / p.life, s = age / 1000;
        g.globalAlpha = 1 - k;
        if (p.text) {
          g.fillStyle = p.color; g.font = `800 ${p.size}px ${font}`; g.textAlign = 'center';
          g.fillText(p.text, p.x + p.vx * s, p.y + p.vy * s);
        } else {
          g.fillStyle = p.color; g.beginPath(); g.arc(p.x + p.vx * s, p.y + p.vy * s + 120 * s * s, p.size * (1 - k * 0.5), 0, 6.2832); g.fill();
        }
      }
      g.globalAlpha = 1;
      if (now < flashUntil) { g.fillStyle = `rgba(255,60,80,${0.28 * (flashUntil - now) / 320})`; g.fillRect(0, 0, ARENA_W, ARENA_H); }
      g.restore();
    };

    // ── the loop ────────────────────────────────────────────────────────────────
    const frame = (now: number) => {
      if (disposed) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const fw = live.current.follow;
      if (fw) {
        // eased towards where the thumb was last said to be: a few messages a second, drawn as a hand that moves
        const target = fw.x(now);
        px += (target - px) * (1 - Math.exp(-26 * dt));
      } else if (keyDir) px += keyDir * SPEED_KEYS * dt;
      px = Math.min(ARENA_W, Math.max(0, px));
      const t = live.current.clock();
      if (!over) {
        stepSim(sim, Math.max(0, t), px);
        for (const ev of drainEvents(sim)) {
          if (ev.type === 'over') continue;
          handle(ev, now);
        }
        if (fw) {
          // Not theirs to end: the server says when the run is over.
          if (sim.over) reviveSim(sim);
        } else if (sim.over) {
          over = true;
          const r: ArenaResult = { counts: { ...sim.counts }, hits: sim.hits, ms: sim.endedAt ?? sim.t, score: scoreOf(sim) };
          live.current.onProgress({ counts: r.counts, hits: r.hits, ms: r.ms });
          live.current.onOver(r);
        } else if (t > 0 && now - lastProgress > 250) {
          lastProgress = now;
          live.current.onProgress({ counts: { ...sim.counts }, hits: sim.hits, ms: sim.t });
        }
        // Where the thumb is, for whoever is watching: not before the rain has begun, not once he is out.
        if (!fw && !sim.over && t > 0 && live.current.onPos && now - lastPos > 33) { lastPos = now; live.current.onPos(Math.round(sim.x)); }
      }
      if (now - lastHud > 100) {
        lastHud = now;
        const ho = live.current.hudOverride;
        const next = { score: ho ? ho.score : scoreOf(sim), lives: ho ? ho.lives : sim.lives, countdown: t < 0 ? Math.ceil(-t / 1000) : 0 };
        setHud(h => (h.score === next.score && h.lives === next.lives && h.countdown === next.countdown ? h : next));
      }
      paint(t, now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      wrapEl.removeEventListener('pointerdown', down);
      wrapEl.removeEventListener('pointermove', move);
      wrapEl.removeEventListener('pointerup', up);
      wrapEl.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
    };
  }, [rain]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-3 px-4 flex-shrink-0" style={{ height: 40 }}>
        <span className="font-display font-black" style={{ fontSize: 26, color: '#ffd24a', minWidth: 46 }}>{hud.score}</span>
        <span aria-label={`სიცოცხლე: ${hud.lives}`} style={{ fontSize: 22, letterSpacing: 3, color: '#ff4d5e' }}>
          {'♥'.repeat(Math.max(0, hud.lives))}{'♡'.repeat(LIVES - Math.max(0, hud.lives))}
        </span>
      </div>
      {top}
      <div ref={wrap} className="relative flex-1 min-h-0" style={{ touchAction: 'none', cursor: watching ? 'default' : 'none', overscrollBehavior: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', marginBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <canvas ref={canvas} className="absolute inset-0 w-full h-full" />
        {hud.countdown > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="font-display font-black" style={{ fontSize: 96, color: '#fff', textShadow: '0 4px 30px rgba(61,139,255,0.8)' }}>{hud.countdown}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
