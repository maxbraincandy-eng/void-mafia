/**
 * მაფიის აუქციონი — the room's sounds, made on the spot (no files): a coin for a bid, a tick for the last seconds, the
 * gavel for a sale, paper for the envelopes, a buzz for a veto, a slide for a theft, a drum roll and a fanfare at the end.
 * One switch turns them all off, and it is remembered on this phone.
 */

const KEY = 'auc-sound-off';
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

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; at?: number; to?: number } = {}): void {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.15, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur: number, opts: { at?: number; gain?: number; freq?: number; q?: number; to?: number } = {}): void {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.at ?? 0);
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.setValueAtTime(opts.freq ?? 1200, t0); f.Q.value = opts.q ?? 1;
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  const g = c.createGain(); g.gain.value = opts.gain ?? 0.25;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  /** 🪙 a bid: two bright coins */
  bid: () => { tone(1568, 0.09, { type: 'triangle', gain: 0.12 }); tone(2093, 0.14, { type: 'triangle', gain: 0.1, at: 0.06 }); },
  /** ⏱ the last seconds */
  tick: () => tone(880, 0.05, { type: 'square', gain: 0.05 }),
  /** 🔨 sold: the gavel on wood, twice-heard */
  gavel: () => { noise(0.08, { freq: 900, q: 2, gain: 0.5 }); tone(140, 0.18, { type: 'sine', gain: 0.35, to: 70 }); tone(2400, 0.04, { type: 'square', gain: 0.03 }); },
  /** 🙅 nobody bought it */
  unsold: () => { tone(330, 0.16, { type: 'triangle', gain: 0.08 }); tone(247, 0.22, { type: 'triangle', gain: 0.08, at: 0.14 }); },
  /** ✉️ an envelope going in, or the envelopes being opened */
  envelope: () => noise(0.22, { freq: 3000, to: 1200, q: 0.7, gain: 0.18 }),
  /** 🔥 a record price */
  record: () => [0, 0.08, 0.16].forEach((at, i) => tone([784, 988, 1319][i]!, 0.16, { type: 'triangle', gain: 0.1, at })),
  /** 🚫 a veto */
  veto: () => tone(110, 0.35, { type: 'sawtooth', gain: 0.08 }),
  /** 🦹 a theft */
  steal: () => tone(1200, 0.35, { type: 'triangle', gain: 0.1, to: 300 }),
  /** 🥁 the drum roll */
  drum: () => { for (let i = 0; i < 14; i++) noise(0.05, { at: i * 0.07, freq: 220, q: 0.8, gain: 0.12 + i * 0.012 }); },
  /** 🎺 the winner */
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.55 : 0.16, { type: 'sawtooth', gain: 0.06, at: i * 0.13 })),
};
