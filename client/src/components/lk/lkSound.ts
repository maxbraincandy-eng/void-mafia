/**
 * ლუდო — the noises, made on the spot (no files): the dice rattling and landing, a step for each cell, a thud for a
 * capture, a little tune for a piece home and for a 6, a ping for your turn, a fanfare at the end. One switch turns them
 * all off, and it is remembered on this phone.
 */

const KEY = 'lk-sound-off';
let ctx: AudioContext | null = null;
let muted = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
const listeners = new Set<(m: boolean) => void>();

export const isMuted = (): boolean => muted;
export function setMuted(m: boolean): void {
  muted = m;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* a convenience */ }
  listeners.forEach(f => f(m));
}
export function onMuted(f: (m: boolean) => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      const C = (window as any).AudioContext ?? (window as any).webkitAudioContext;
      if (!C) return null;
      ctx = new C() as AudioContext;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq: number, dur: number, o: { type?: OscillatorType; gain?: number; at?: number; to?: number } = {}): void {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(o.gain ?? 0.12, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, o: { at?: number; gain?: number; freq?: number } = {}): void {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = o.freq ?? 1800; f.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = o.gain ?? 0.12;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  /** The dice in the hand and on the table. */
  roll(): void { for (let i = 0; i < 6; i++) noise(0.05, { at: i * 0.1, gain: 0.1 + (i % 2) * 0.04, freq: 1400 + i * 260 }); tone(170, 0.12, { at: 0.62, type: 'triangle', gain: 0.16, to: 90 }); },
  step(): void { tone(720, 0.05, { type: 'triangle', gain: 0.07 }); },
  out(): void { tone(520, 0.09, { type: 'triangle', gain: 0.1, to: 880 }); },
  capture(): void { tone(300, 0.2, { type: 'sawtooth', gain: 0.1, to: 70 }); noise(0.12, { gain: 0.14, freq: 700 }); },
  home(): void { [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.16, { at: i * 0.08, gain: 0.1 })); },
  six(): void { tone(523, 0.12, { at: 0, gain: 0.09 }); tone(784, 0.18, { at: 0.1, gain: 0.1 }); },
  turn(): void { tone(880, 0.1, { gain: 0.09 }); tone(1175, 0.16, { at: 0.1, gain: 0.09 }); },
  tick(): void { tone(980, 0.04, { type: 'square', gain: 0.04 }); },
  pop(): void { tone(760, 0.07, { gain: 0.08, to: 1200 }); },
  fanfare(): void { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.28, { at: i * 0.13, gain: 0.11, type: 'triangle' })); },
};
