import { useFxSettings } from '@/store/fxSettings';

/**
 * ჭორიანი სოფელი — the sounds, made on the spot with WebAudio (no files). Playful and SHORT: a gong for the morning, a pop for the
 * bubble, a kazoo-ish wobble for a rumor, a "shh" for the silenced, a drum for the vote. There is NO ambient drone or hum anywhere
 * (not at night, not in the day, not in the vote): every sound ends by itself within about two seconds.
 * Nothing plays before the first touch (autoplay rules); the context is made on the first gesture and woken on every later one; a tab in
 * the background is silent; the app's sound switch and the game's own 🔊 both silence everything.
 */
let ctx: AudioContext | null = null;
let unlocked = false;
let userOn = true;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function K(): typeof AudioContext | null { return typeof window === 'undefined' ? null : (window as any).AudioContext ?? (window as any).webkitAudioContext ?? null; }

function level(): number {
  const { sound, volume } = useFxSettings.getState();
  return !userOn || !sound || (typeof document !== 'undefined' && document.hidden) ? 0 : Math.max(0, Math.min(1, volume));
}

function build(): AudioContext | null {
  if (ctx) return ctx;
  const C = K(); if (!C) return null;
  try {
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  } catch { ctx = null; return null; }
}

function ac(): AudioContext | null {
  if (!unlocked || level() <= 0) return null;
  const c = build(); if (!c) return null;
  if (c.state !== 'running') void c.resume().catch(() => {});
  if (master) master.gain.value = 0.8 * level();
  return c;
}

function onGesture(): void {
  unlocked = true;
  const c = build(); if (!c) return;
  if (c.state !== 'running') void c.resume().catch(() => {});
}
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, onGesture, { passive: true });

interface ToneOpts { at?: number; type?: OscillatorType; gain?: number; to?: number; attack?: number; vib?: number; vibDepth?: number }
function tone(freq: number, dur: number, o: ToneOpts = {}): void {
  const c = ac(); if (!c || !master) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator(); osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
  const g = c.createGain(); const a = o.attack ?? 0.01; const peak = o.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  if (o.vib) {
    const lfo = c.createOscillator(); lfo.frequency.value = o.vib; const lg = c.createGain(); lg.gain.value = o.vibDepth ?? freq * 0.03;
    lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
  }
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise(dur: number, o: { at?: number; f0: number; f1?: number; q?: number; gain?: number; type?: BiquadFilterType } ): void {
  const c = ac(); if (!c || !master || !noiseBuf) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.f0, t0); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(o.gain ?? 0.15, t0 + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

function buzz(p: number | number[]): void {
  try { if (level() > 0 && useFxSettings.getState().vibration !== false) navigator.vibrate?.(p); } catch { /* a convenience */ }
}

export const gspAudio = {
  setOn(v: boolean): void { userOn = v; },
  /** A tap on a button: a barely-there tick. */
  tap(): void { tone(1400, 0.035, { gain: 0.04, attack: 0.002 }); },
  /** The deal: a card flips. */
  flip(): void { noise(0.12, { f0: 1800, f1: 600, q: 0.8, gain: 0.1 }); },
  /** Night falls: a soft, low "ding-dong" (not a drone: it is over in a second and a half). */
  night(): void { tone(392, 1.2, { gain: 0.1, type: 'triangle' }); tone(294, 1.4, { at: 0.35, gain: 0.1, type: 'triangle' }); },
  /** A window lights up. */
  window(): void { tone(1318, 0.18, { gain: 0.05, type: 'triangle' }); },
  /** The morning: a village gong with a cheerful rooster-ish chirp after it. */
  gong(): void {
    tone(196, 2, { gain: 0.22, type: 'sine', attack: 0.005 }); tone(392, 1.6, { gain: 0.1, type: 'sine', attack: 0.005 }); tone(588, 1.2, { gain: 0.05, attack: 0.005 });
    tone(880, 0.16, { at: 0.5, gain: 0.07, to: 1250, type: 'square' }); tone(1250, 0.2, { at: 0.7, gain: 0.07, to: 990, type: 'square' });
    buzz([30, 40, 30]);
  },
  /** The bubble pops open. */
  pop(): void { tone(520, 0.12, { gain: 0.2, to: 1100, type: 'sine', attack: 0.004 }); noise(0.07, { f0: 3500, q: 1.5, gain: 0.07, type: 'highpass' }); },
  /** A rumor: a kazoo-ish wobble, up and down. */
  kazoo(): void {
    tone(330, 0.5, { gain: 0.09, type: 'sawtooth', to: 440, vib: 9, vibDepth: 14, attack: 0.03 });
    tone(392, 0.5, { at: 0.18, gain: 0.07, type: 'sawtooth', to: 294, vib: 8, vibDepth: 12, attack: 0.03 });
    tone(523, 0.35, { at: 0.5, gain: 0.07, type: 'sawtooth', to: 466, vib: 10, vibDepth: 10, attack: 0.03 });
  },
  /** A letter of the typewriter. */
  type(): void { tone(1900 + Math.random() * 300, 0.025, { gain: 0.018, type: 'square', attack: 0.001 }); },
  /** Heard the rumor: "shhh". */
  shh(): void { noise(0.9, { f0: 5200, f1: 3000, q: 0.7, gain: 0.16, type: 'bandpass' }); buzz([40, 60, 40]); },
  /** The vote opens: a drum roll of two. */
  drum(): void {
    tone(140, 0.28, { gain: 0.3, to: 70, attack: 0.003 }); tone(120, 0.3, { at: 0.2, gain: 0.3, to: 60, attack: 0.003 }); noise(0.06, { f0: 900, q: 0.6, gain: 0.08 });
    buzz(30);
  },
  /** A vote cast or changed. */
  voteClick(): void { tone(200, 0.08, { gain: 0.12, to: 120, attack: 0.002 }); },
  /** The votes are counted. */
  reveal(span: number): void { for (let i = 0; i < 3; i++) tone(180 + i * 40, 0.2, { at: Math.max(0, span - 0.9) + i * 0.22, gain: 0.14, to: 90, attack: 0.003 }); },
  /** Somebody was found out / was innocent. */
  found(): void { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { at: i * 0.1, gain: 0.1, type: 'triangle' })); buzz([30, 30, 60]); },
  innocent(): void { tone(330, 0.3, { gain: 0.1, type: 'triangle', to: 262 }); tone(262, 0.5, { at: 0.2, gain: 0.1, type: 'triangle', to: 196 }); },
  /** The game is over: a short fanfare for the village, a mischievous wobble for the gossipers. */
  end(w: 'villagers' | 'gossipers'): void {
    if (w === 'villagers') { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.24, { at: i * 0.12, gain: 0.12, type: 'triangle' })); buzz([40, 30, 40, 30, 80]); }
    else { [392, 370, 349, 330].forEach((f, i) => tone(f, 0.3, { at: i * 0.16, gain: 0.09, type: 'sawtooth', vib: 8, vibDepth: 10 })); tone(196, 0.8, { at: 0.7, gain: 0.12, type: 'triangle' }); buzz([60, 40, 60]); }
  },
};
