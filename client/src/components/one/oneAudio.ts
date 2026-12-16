import { useFxSettings } from '@/store/fxSettings';

/**
 * აზაზელი — the sounds, made on the spot with WebAudio (no files): a low drone with a heartbeat under the night, a
 * whisper-like swell when the demon moves, a sting when somebody is told "the evil is in you", a bell at the end.
 * Nothing plays before the first touch (autoplay rules), nothing when the app's sound is off or the game's own 🔊 is,
 * and nothing in a background tab.
 */
let ctx: AudioContext | null = null;
let unlocked = false;
let userOn = true;
let master: GainNode | null = null;
let drone: { stop: (fade: number) => void } | null = null;
let beat: number | null = null;

if (typeof window !== 'undefined') {
  const un = () => { unlocked = true; ['pointerdown', 'touchstart', 'keydown'].forEach(e => window.removeEventListener(e, un)); };
  ['pointerdown', 'touchstart', 'keydown'].forEach(e => window.addEventListener(e, un, { passive: true }));
}

function level(): number {
  const { sound, volume } = useFxSettings.getState();
  return !userOn || !sound || (typeof document !== 'undefined' && document.hidden) ? 0 : Math.max(0, Math.min(1, volume));
}
function ac(): AudioContext | null {
  if (!unlocked || level() <= 0) return null;
  try {
    if (!ctx) {
      const K = (window as any).AudioContext ?? (window as any).webkitAudioContext;
      if (!K) return null;
      ctx = new K() as AudioContext;
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function noiseBuf(c: AudioContext, secs: number): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * secs), c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  return b;
}

function tone(freq: number, dur: number, o: { at?: number; type?: OscillatorType; gain?: number; to?: number } = {}): void {
  const c = ac(); if (!c || !master) return;
  const t0 = c.currentTime + (o.at ?? 0), v = level();
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (o.gain ?? 0.2) * v), t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master); osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function buzz(p: number | number[]): void {
  if (!useFxSettings.getState().vibration) return;
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(p); } catch { /* not everywhere */ }
}

export const oneAudio = {
  setOn(on: boolean): void { userOn = on; if (!on) oneAudio.droneStop(0.2); },
  /** The night: a low drone (two slightly detuned notes, wind) and a slow heartbeat. */
  droneStart(): void {
    const c = ac(); if (!c || !master || drone) return;
    const v = level();
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.11 * v), c.currentTime + 2.2);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 2;
    const a = c.createOscillator(), b = c.createOscillator();
    a.type = 'sawtooth'; b.type = 'sine'; a.frequency.value = 55; b.frequency.value = 58.3;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 60; lfo.connect(lg).connect(lp.frequency);
    const wind = c.createBufferSource(); wind.buffer = noiseBuf(c, 4); wind.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    const wg = c.createGain(); wg.gain.value = 0.35;
    a.connect(lp); b.connect(lp); lp.connect(g); wind.connect(wf).connect(wg).connect(g); g.connect(master);
    a.start(); b.start(); lfo.start(); wind.start();
    drone = {
      stop: fade => {
        const t = c.currentTime;
        try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(g.gain.value, 0.0002), t); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, fade)); } catch { /* closed */ }
        window.setTimeout(() => { try { a.stop(); b.stop(); lfo.stop(); wind.stop(); } catch { /* stopped */ } }, Math.max(60, fade * 1000 + 100));
      },
    };
    if (beat === null) {
      const thump = () => { tone(52, 0.22, { type: 'sine', gain: 0.5, to: 38 }); tone(48, 0.2, { at: 0.2, type: 'sine', gain: 0.35, to: 36 }); buzz([18, 90, 14]); };
      thump(); beat = window.setInterval(thump, 1700);
    }
  },
  droneStop(fade = 1.6): void {
    if (beat !== null) { window.clearInterval(beat); beat = null; }
    if (drone) { drone.stop(fade); drone = null; }
  },
  /** The demon moves: a breathy whisper that swells and fades. */
  whisper(): void {
    const c = ac(); if (!c || !master) return;
    const t0 = c.currentTime, v = level();
    const src = c.createBufferSource(); src.buffer = noiseBuf(c, 3);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t0); f.frequency.exponentialRampToValueAtTime(3200, t0 + 1.8); f.Q.value = 3;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.5 * v), t0 + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.2);
    src.connect(f).connect(g).connect(master); src.start(t0); src.stop(t0 + 2.3);
    buzz([40, 60, 40, 60, 90]);
  },
  /** "The evil is in you": a low dissonant sting and a long buzz. */
  possessed(): void { tone(98, 1.2, { type: 'sawtooth', gain: 0.22, to: 65 }); tone(104, 1.2, { type: 'sawtooth', gain: 0.18, to: 70 }); tone(311, 0.9, { at: 0.05, type: 'triangle', gain: 0.08, to: 233 }); buzz([160, 70, 160, 70, 320]); },
  /** "No evil in you": one soft bell. */
  clear(): void { tone(660, 1.4, { type: 'sine', gain: 0.14 }); tone(990, 1.2, { at: 0.04, type: 'sine', gain: 0.06 }); buzz(30); },
  flip(): void { tone(180, 0.18, { type: 'triangle', gain: 0.18, to: 90 }); buzz(20); },
  tick(): void { tone(900, 0.05, { type: 'square', gain: 0.05 }); },
  /** The votes open: a slow red pulse. */
  pulse(): void { tone(70, 0.5, { type: 'sine', gain: 0.4, to: 45 }); buzz([30, 60, 30]); },
  /** Expelled and the evil was in him: a shriek going down; innocent: a heavy knock. */
  destroyed(): void { tone(900, 1.1, { type: 'sawtooth', gain: 0.1, to: 80 }); tone(60, 0.9, { type: 'sine', gain: 0.4, to: 35 }); buzz([60, 40, 120, 40, 240]); },
  innocent(): void { tone(80, 0.4, { type: 'sine', gain: 0.5, to: 50 }); tone(60, 0.5, { at: 0.35, type: 'sine', gain: 0.4, to: 40 }); buzz([120, 80, 60]); },
  win(): void { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.5, { at: i * 0.16, type: 'triangle', gain: 0.16 })); buzz([20, 40, 60, 40, 100]); },
  lose(): void { tone(165, 1.4, { type: 'sawtooth', gain: 0.14, to: 82 }); buzz([120, 60, 60]); },
};
