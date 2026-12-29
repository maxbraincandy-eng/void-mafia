import { useEffect, useRef } from 'react';
import { haptic } from '@/lib/haptics';
import { useFxSettings } from '@/store/fxSettings';

/**
 * The table games' sounds and buzzes, one pack: small tones made on the spot (no files). Nothing plays before
 * the first touch (autoplay rules), nothing when the player turned it off, and a tab in the background is silent.
 */
let ctx: AudioContext | null = null;
let unlocked = false;

function ac(): AudioContext | null {
  if (!unlocked) return null;
  try {
    if (!ctx) { const C = (window as any).AudioContext ?? (window as any).webkitAudioContext; if (!C) return null; ctx = new C() as AudioContext; }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

if (typeof window !== 'undefined') {
  const un = () => { unlocked = true; ac(); ['pointerdown', 'touchstart', 'keydown'].forEach(e => window.removeEventListener(e, un)); };
  ['pointerdown', 'touchstart', 'keydown'].forEach(e => window.addEventListener(e, un, { passive: true }));
}

function tone(freq: number, dur: number, at = 0, o: { type?: OscillatorType; gain?: number; to?: number } = {}): void {
  const { sound, volume } = useFxSettings.getState();
  if (!sound || volume <= 0 || (typeof document !== 'undefined' && document.hidden)) return;
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + at;
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  const peak = (o.gain ?? 0.25) * volume;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.03);
}

const buzz = (p: number | number[]) => {
  if (!useFxSettings.getState().vibration) return;
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(p); } catch { /* not everywhere */ }
};
/** The vibration patterns of the pack (also gated by the 📳 switch). */
export const fxHaptic = {
  turn: () => buzz([30, 50, 30]), win: () => buzz([20, 40, 60, 40, 100]), lose: () => buzz([120, 60, 60]),
  error: () => buzz([80, 40, 80]), chat: () => buzz(12), tick: () => buzz(8), join: () => buzz(18),
};
void haptic;

export const fx = {
  yourTurn() { tone(660, 0.14, 0, { type: 'triangle' }); tone(880, 0.2, 0.13, { type: 'triangle' }); fxHaptic.turn(); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, i * 0.11, { type: 'triangle', gain: 0.3 })); fxHaptic.win(); },
  lose() { tone(392, 0.25, 0, { type: 'sawtooth', gain: 0.14 }); tone(294, 0.35, 0.22, { type: 'sawtooth', gain: 0.14, to: 240 }); fxHaptic.lose(); },
  error() { tone(180, 0.18, 0, { type: 'square', gain: 0.12 }); fxHaptic.error(); },
  chat() { tone(1040, 0.07, 0, { gain: 0.14 }); fxHaptic.chat(); },
  tick() { tone(1200, 0.05, 0, { type: 'square', gain: 0.08 }); fxHaptic.tick(); },
  /** A ring in the air: a rising sweep, and a small bright ping as it lands. */
  ringFly() { tone(420, 0.5, 0, { gain: 0.16, to: 1500 }); [1568, 2093].forEach((f, i) => tone(f, 0.3, 0.78 + i * 0.08, { type: 'triangle', gain: 0.18 })); buzz([12, 700, 35]); },
  /** A box is turned over. */
  boxFlip() { tone(240, 0.09, 0, { type: 'square', gain: 0.07, to: 520 }); buzz(10); },
  /** The fuse is burning: two low thumps. `strong` for the one whose turn it is. */
  heartbeat(strong: boolean) { const g = strong ? 0.3 : 0.12; tone(72, 0.13, 0, { gain: g, to: 48 }); tone(64, 0.12, 0.19, { gain: g * 0.7, to: 42 }); if (strong) buzz([14, 120, 10]); },
  /** A bomb: a crack, a long low roll and a heavy buzz. */
  boom() { tone(900, 0.09, 0, { type: 'square', gain: 0.18, to: 90 }); tone(150, 0.7, 0.02, { type: 'sawtooth', gain: 0.38, to: 30 }); tone(90, 0.9, 0.05, { gain: 0.45, to: 28 }); buzz([180, 50, 120, 40, 220]); },
  join() { tone(500, 0.08, 0, { gain: 0.16 }); tone(750, 0.1, 0.08, { gain: 0.16 }); fxHaptic.join(); },
  /** A gift arrives (a soft two-note chime). */
  giftArrive() { tone(784, 0.16, 0, { type: 'triangle', gain: 0.2 }); tone(1175, 0.28, 0.12, { type: 'triangle', gain: 0.2 }); buzz([18, 40, 30]); },
  /** The sealed box is shaken: a few quick low knocks. */
  giftShake() { [0, 0.09, 0.18, 0.27].forEach((d, i) => tone(150 + i * 12, 0.07, d, { type: 'square', gain: 0.07 })); buzz([14, 30, 14, 30, 14]); },
  /** The lid pops: a rising sweep and a sparkle run. */
  giftPop() { tone(300, 0.32, 0, { type: 'sine', gain: 0.22, to: 1200 }); [1319, 1568, 1976, 2349].forEach((f, i) => tone(f, 0.14, 0.12 + i * 0.07, { type: 'triangle', gain: 0.12 })); buzz([40, 30, 90]); },
  /** The gift is shown: a soft major chord. */
  giftReveal() { [523, 659, 784].forEach((f, i) => tone(f, 0.55, i * 0.05, { type: 'sine', gain: 0.17 })); },
};

/** Ticks once a second while `secsLeft` is 5…1 (and `active`). Put it where a game shows its seconds. */
export function useCountdownFx(secsLeft: number, active = true): void {
  const last = useRef(-1);
  useEffect(() => {
    if (active && secsLeft >= 1 && secsLeft <= 5 && secsLeft !== last.current) fx.tick();
    last.current = secsLeft;
  }, [secsLeft, active]);
}

/** Plays "your turn" when `mine` turns true (not on the first render: coming into a game is not a turn). */
export function useTurnFx(mine: boolean): void {
  const prev = useRef<boolean | null>(null);
  useEffect(() => { if (prev.current === false && mine) fx.yourTurn(); prev.current = mine; }, [mine]);
}
