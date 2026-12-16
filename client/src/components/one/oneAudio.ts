import { useFxSettings } from '@/store/fxSettings';

/**
 * აზაზელი — the sounds, made on the spot with WebAudio (no files).
 *
 * Two buses under one master (-> a compressor, so a stack of layers never clips):
 *   🔊 sfx    every effect below, scaled by the app's volume; off with the app's sound switch or the game's own 🔊;
 *   🎼 music  the ambient drone (night / day / vote) and the night heartbeat; off with the game's own 🎼.
 * Nothing plays before the first touch (autoplay rules); the context is created and resumed on the first gesture and again on every
 * later one (iOS suspends / "interrupts" it), and a tab in the background is silent. Vibration follows the app's 📳 switch.
 */
let ctx: AudioContext | null = null;
let unlocked = false;
let userOn = true;
let musicOn = true;
let master: GainNode | null = null, sfx: GainNode | null = null, music: GainNode | null = null, revIn: GainNode | null = null;
let ambientMode: AmbientMode | null = null;
let amb: Ambient | null = null;
let beat: number | null = null;
let noise4: AudioBuffer | null = null;

export type AmbientMode = 'night' | 'day' | 'vote';
interface Ambient { g: GainNode; lp: BiquadFilterNode; a: OscillatorNode; b: OscillatorNode; wg: GainNode; stopAll: () => void }

const MUSIC_KEY = 'one-music';
try { musicOn = typeof localStorage === 'undefined' || localStorage.getItem(MUSIC_KEY) !== '0'; } catch { /* a convenience */ }

function K(): typeof AudioContext | null { return typeof window === 'undefined' ? null : (window as any).AudioContext ?? (window as any).webkitAudioContext ?? null; }

/** The loudness of the effects: the app's volume, or 0 when anything says "quiet". */
function level(): number {
  const { sound, volume } = useFxSettings.getState();
  return !userOn || !sound || (typeof document !== 'undefined' && document.hidden) ? 0 : Math.max(0, Math.min(1, volume));
}

function build(): AudioContext | null {
  if (ctx) return ctx;
  const C = K(); if (!C) return null;
  try {
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.28;
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.connect(master);
    music = ctx.createGain(); music.connect(master);
    // a small, dark room for the bells: a decaying noise as the impulse
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.4), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    revIn = ctx.createGain(); const revOut = ctx.createGain(); revOut.gain.value = 0.55;
    revIn.connect(conv); conv.connect(revOut); revOut.connect(sfx);
    return ctx;
  } catch { ctx = null; return null; }
}

/** The context, ready to use, or null (before the first gesture, with the sound off, in a background tab). */
function ac(): AudioContext | null {
  if (!unlocked || level() <= 0) return null;
  const c = build(); if (!c) return null;
  if (c.state !== 'running') void c.resume().catch(() => {});
  if (sfx) sfx.gain.value = level();
  if (music) music.gain.value = musicOn ? Math.min(1, level() * 0.8 + 0.02) : 0;
  return c;
}

/** On the first gesture: make the context and play one silent sample (iOS); on every later gesture: wake it if it went to sleep. */
function onGesture(): void {
  unlocked = true;
  const c = build(); if (!c) return;
  if (c.state !== 'running') void c.resume().catch(() => {});
  if (!gestureDone) {
    gestureDone = true;
    try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch { /* fine */ }
  }
}
let gestureDone = false;
if (typeof window !== 'undefined') {
  ['pointerdown', 'touchend', 'keydown'].forEach(e => window.addEventListener(e, onGesture, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (!master || !ctx) return;
    master.gain.setTargetAtTime(document.hidden ? 0 : 0.85, ctx.currentTime, 0.05);
    if (!document.hidden && ctx.state !== 'running') void ctx.resume().catch(() => {});
  });
}

const noiseBuf = (c: AudioContext): AudioBuffer => {
  if (noise4) return noise4;
  const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  return (noise4 = b);
};
const white = (c: AudioContext, secs: number): AudioBuffer => {
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * secs)), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
};

interface ToneOpts { at?: number; type?: OscillatorType; gain?: number; to?: number; attack?: number; bus?: 'sfx' | 'music'; wet?: number; detune?: number; vib?: number }

/** One note: a quick attack, an exponential fall. `wet` sends a part of it to the room's reverb; `vib` is a slow pitch wobble in Hz. */
function tone(freq: number, dur: number, o: ToneOpts = {}): void {
  const c = ac(); if (!c || !sfx || !music) return;
  const t0 = c.currentTime + (o.at ?? 0), peak = Math.max(0.0002, o.gain ?? 0.2), att = Math.min(o.attack ?? 0.015, dur * 0.6);
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  if (o.detune) osc.detune.value = o.detune;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = freq * 0.012; l.connect(lg).connect(osc.frequency); l.start(t0); l.stop(t0 + dur + 0.05); }
  osc.connect(g).connect(o.bus === 'music' ? music : sfx);
  if (o.wet && revIn) { const s = c.createGain(); s.gain.value = o.wet; g.connect(s).connect(revIn); }
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

interface NoiseOpts { at?: number; type?: BiquadFilterType; f0: number; f1?: number; q?: number; gain?: number; attack?: number; wet?: number; dark?: boolean }
/** A burst of noise through a filter that sweeps from f0 to f1: wind, whoosh, creak, shriek, click. */
function noise(dur: number, o: NoiseOpts): void {
  const c = ac(); if (!c || !sfx) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource(); src.buffer = o.dark ? noiseBuf(c) : white(c, dur + 0.1);
  const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.f0, t0);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
  const g = c.createGain(), att = Math.min(o.attack ?? 0.02, dur * 0.8);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain ?? 0.2), t0 + att); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(sfx);
  if (o.wet && revIn) { const s = c.createGain(); s.gain.value = o.wet; g.connect(s).connect(revIn); }
  src.start(t0); src.stop(t0 + dur + 0.1);
}

/** A struck bell: inharmonic partials that die at different speeds, in the room's reverb. */
function bell(freq: number, o: { at?: number; gain?: number; dur?: number } = {}): void {
  const dur = o.dur ?? 3, gain = o.gain ?? 0.2;
  [[1, 1], [2.0, 0.55], [2.76, 0.4], [5.4, 0.22], [8.93, 0.12]].forEach(([r, a], i) => tone(freq * r!, dur / (1 + i * 0.7), { at: o.at, gain: gain * a!, attack: 0.004, wet: 0.7 }));
}
/** A glass ping: high, thin, ringing. */
function glass(freq: number, o: { at?: number; gain?: number; dur?: number } = {}): void {
  const dur = o.dur ?? 1.2, gain = o.gain ?? 0.1;
  tone(freq, dur, { at: o.at, gain, attack: 0.003, wet: 0.8 }); tone(freq * 2.01, dur * 0.7, { at: o.at, gain: gain * 0.45, attack: 0.003, wet: 0.8 }); tone(freq * 3.97, dur * 0.4, { at: o.at, gain: gain * 0.2, attack: 0.003, wet: 0.8 });
}
/** A low thump (a heart, a stone, a landing). */
const thump = (at: number, f = 60, gain = 0.5, dur = 0.3): void => tone(f, dur, { at, gain, to: f * 0.55, attack: 0.006 });
/** A soft pad: a few detuned notes, a slow swell. */
function pad(freqs: number[], dur: number, o: { at?: number; gain?: number; type?: OscillatorType; wet?: number } = {}): void {
  freqs.forEach(f => { [-6, 6].forEach(d => tone(f, dur, { at: o.at, gain: (o.gain ?? 0.07) / 2, type: o.type ?? 'triangle', attack: dur * 0.4, detune: d, wet: o.wet ?? 0.5 })); });
}

function buzz(p: number | number[]): void {
  if (!useFxSettings.getState().vibration) return;
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(p); } catch { /* not everywhere */ }
}

// ── The ambient drone ─────────────────────────────────────────────────────────

const MODES: Record<AmbientMode, { a: number; b: number; lp: number; g: number; wind: number }> = {
  night: { a: 55, b: 58.3, lp: 220, g: 0.11, wind: 0.35 },
  day:   { a: 65.4, b: 98, lp: 380, g: 0.045, wind: 0.1 },
  vote:  { a: 49, b: 52.2, lp: 300, g: 0.09, wind: 0.22 },
};

function makeAmbient(c: AudioContext): Ambient | null {
  if (!music) return null;
  const g = c.createGain(); g.gain.value = 0.0001;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 2;
  const a = c.createOscillator(), b = c.createOscillator();
  a.type = 'sawtooth'; b.type = 'sine'; a.frequency.value = 55; b.frequency.value = 58.3;
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 60; lfo.connect(lg).connect(lp.frequency);
  const wind = c.createBufferSource(); wind.buffer = noiseBuf(c); wind.loop = true;
  const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
  const wg = c.createGain(); wg.gain.value = 0.35;
  a.connect(lp); b.connect(lp); lp.connect(g); wind.connect(wf).connect(wg).connect(g); g.connect(music);
  a.start(); b.start(); lfo.start(); wind.start();
  return { g, lp, a, b, wg, stopAll: () => { try { a.stop(); b.stop(); lfo.stop(); wind.stop(); } catch { /* stopped */ } } };
}

function applyMode(mode: AmbientMode): void {
  const c = ctx; if (!c || !amb) return;
  const m = MODES[mode], t = c.currentTime;
  amb.g.gain.setTargetAtTime(m.g, t, 1.2); amb.lp.frequency.setTargetAtTime(m.lp, t, 1.2);
  amb.a.frequency.setTargetAtTime(m.a, t, 1.5); amb.b.frequency.setTargetAtTime(m.b, t, 1.5); amb.wg.gain.setTargetAtTime(m.wind, t, 1.2);
}

function stopBeat(): void { if (beat !== null) { window.clearInterval(beat); beat = null; } }

export const oneAudio = {
  /** The game's own 🔊 (every sound, the music too). */
  setOn(on: boolean): void { userOn = on; if (!on) oneAudio.ambient(null, 0.2); else if (ambientMode) oneAudio.ambient(ambientMode); },
  /** The game's own 🎼: the drone and the night heartbeat only. */
  setMusic(on: boolean): void {
    musicOn = on;
    try { localStorage.setItem(MUSIC_KEY, on ? '1' : '0'); } catch { /* a convenience */ }
    if (music && ctx) music.gain.setTargetAtTime(on ? Math.min(1, level() * 0.8 + 0.02) : 0, ctx.currentTime, 0.15);
    if (!on) stopBeat(); else if (ambientMode) oneAudio.ambient(ambientMode);
  },
  isMusic: (): boolean => musicOn,

  /** The ambient drone follows the phase: 'night' (low, wind, a slow heartbeat), 'day' (thin, far), 'vote' (tense); null fades it out. */
  ambient(mode: AmbientMode | null, fade = 1.6): void {
    ambientMode = mode;
    if (mode === null || !userOn || !musicOn) {
      stopBeat();
      if (amb && ctx) { const a = amb; amb = null; const t = ctx.currentTime; try { a.g.gain.cancelScheduledValues(t); a.g.gain.setTargetAtTime(0.0001, t, Math.max(0.05, fade / 3)); } catch { /* closed */ } window.setTimeout(a.stopAll, Math.max(100, fade * 1000 + 200)); }
      return;
    }
    const c = ac(); if (!c) return;
    if (!amb) amb = makeAmbient(c);
    if (!amb) return;
    applyMode(mode);
    if (mode === 'night') {
      if (beat === null) {
        const lub = () => { thumpMusic(); buzz([18, 90, 14]); };
        lub(); beat = window.setInterval(lub, 1700);
      }
    } else stopBeat();
  },

  /** Night falls: a low swell, a distant wind, a far knock. (The ambient drone takes over under it.) */
  nightFall(): void {
    tone(41, 2.6, { type: 'sawtooth', gain: 0.16, to: 62, attack: 1.6, wet: 0.3 });
    tone(82, 2.6, { type: 'sine', gain: 0.12, to: 110, attack: 1.8 });
    noise(3.2, { type: 'bandpass', f0: 260, f1: 800, q: 0.7, gain: 0.2, attack: 1.8, dark: true, wet: 0.2 });
    thump(1.9, 48, 0.4, 0.5);
    buzz([30, 70, 30]);
  },
  /** The exorcist's step on the night screen (the same for everybody): a candle lit, a warm pad that breathes. */
  exorcistStep(): void {
    pad([196, 246.9, 293.7], 2.4, { gain: 0.1, wet: 0.7 });
    glass(1174.7, { at: 0.3, gain: 0.05, dur: 1.4 });
  },
  /** The orb hops to the next silhouette (n = its number in the night): a whoosh, a glass ping that climbs and falls with n, a thump on landing. */
  hop(n: number): void {
    const scale = [329.6, 392, 440, 493.9, 587.3, 659.3, 784, 880];
    noise(0.3, { type: 'bandpass', f0: 500, f1: 2600, q: 2.2, gain: 0.16, attack: 0.12 });
    glass(scale[(n * 3) % scale.length]! * (n % 5 === 4 ? 2 : 1), { at: 0.22, gain: 0.11, dur: 1.1 });
    thump(0.24, 52, 0.38, 0.26);
    buzz(14);
  },
  /** "The demon moves": a breathy whisper that swells and fades. */
  whisper(): void {
    noise(2.2, { type: 'bandpass', f0: 900, f1: 3200, q: 3, gain: 0.34, attack: 0.9, dark: true, wet: 0.25 });
    buzz([40, 60, 40, 60, 90]);
  },
  /** The exorcist picked someone (only HE hears it): a shield chime — a warm bell and a bright rising two-note ring. */
  protect(): void {
    bell(392, { gain: 0.1, dur: 2.2 });
    glass(1318.5, { at: 0.1, gain: 0.1, dur: 1.2 }); glass(1976, { at: 0.26, gain: 0.08, dur: 1.4 });
    pad([196, 293.7, 392], 1.6, { gain: 0.06, wet: 0.7 });
    buzz([25, 40, 25]);
  },
  /** The card turns over in the morning: a creak. */
  flip(): void {
    noise(0.7, { type: 'bandpass', f0: 180, f1: 520, q: 9, gain: 0.07, attack: 0.25 });
    tone(130, 0.65, { type: 'sawtooth', gain: 0.045, to: 95, attack: 0.2, vib: 14 });
    tone(150, 0.2, { at: 0.7, type: 'triangle', gain: 0.1, to: 80 });
    buzz(20);
  },
  /** "The evil is in you": a dissonant cluster, a reversed swell sucked into it, three heartbeats. */
  possessed(): void {
    noise(0.9, { type: 'bandpass', f0: 300, f1: 4200, q: 1.6, gain: 0.3, attack: 0.88 });     // the reverse swell: it grows and is cut off
    [98, 103.8, 138.6, 146.8].forEach((f, i) => tone(f, 2.4, { at: 0.9, type: 'sawtooth', gain: 0.1 - i * 0.012, to: f * 0.8, attack: 0.04, wet: 0.35 }));
    tone(932, 1.4, { at: 0.9, type: 'triangle', gain: 0.04, to: 880 });
    [1.0, 1.5, 2.1].forEach((t, i) => thump(0.9 + t, 55, 0.42 - i * 0.04, 0.3));
    buzz([160, 70, 160, 70, 320]);
  },
  /** "No evil in you": a soft relief — a warm major chord and one clear bell. */
  clear(): void {
    pad([261.6, 329.6, 392], 2.2, { gain: 0.12, wet: 0.6 });
    bell(659.3, { gain: 0.07, dur: 2.4 });
    buzz(30);
  },
  /** The day begins: a low bell toll and a thin dawn pad (no rooster). */
  dayStart(): void {
    bell(196, { gain: 0.13, dur: 3.6 });
    pad([392, 587.3], 3, { gain: 0.05, wet: 0.8 });
    glass(1568, { at: 0.5, gain: 0.04, dur: 2 });
    buzz([25, 60, 25]);
  },
  /** The vote opens: a heavy, slow toll. */
  voteStart(): void {
    bell(98, { gain: 0.2, dur: 4 }); thump(0.02, 46, 0.55, 0.7);
    buzz([30, 60, 30]);
  },
  /** Everybody is ready (or the day ran out): the dark comes down. A deep toll, a sub-bass drop, a rumble and a reversed swell. */
  descent(): void {
    noise(1.1, { type: 'lowpass', f0: 400, f1: 3000, q: 0.8, gain: 0.2, attack: 1.0, dark: true });
    bell(82.4, { at: 0.8, gain: 0.26, dur: 4.5 });
    tone(95, 1.8, { at: 0.8, type: 'sine', gain: 0.6, to: 26, attack: 0.02 });
    noise(1.8, { type: 'lowpass', f0: 160, f1: 50, q: 0.7, gain: 0.3, attack: 0.1, dark: true, at: 0.8 });
    buzz([60, 40, 120, 40, 260]);
  },
  /** A vote was cast (a tap on a name): a soft stone click. */
  voteClick(): void {
    noise(0.05, { type: 'bandpass', f0: 1900, q: 3, gain: 0.16, attack: 0.002 });
    tone(190, 0.09, { type: 'sine', gain: 0.2, to: 110, attack: 0.002 });
    buzz(12);
  },
  /** The votes are shown: a drum roll that speeds up for `secs`, then one hit. */
  reveal(secs: number): void {
    const n = Math.max(6, Math.round(secs * 9));
    for (let i = 0; i < n; i++) { const p = i / n, t = secs * (1 - Math.pow(1 - p, 1.7)); thump(t, 78, 0.1 + p * 0.22, 0.12); }
    thump(secs + 0.05, 62, 0.7, 0.9); noise(0.8, { type: 'lowpass', f0: 2400, f1: 200, q: 0.8, gain: 0.22, at: secs + 0.05, attack: 0.01 });
    buzz([20, 30, 20, 30, 40, 30, 120]);
  },
  /** Expelled and the evil was in him: a boom and a shriek that rises and breaks. */
  destroyed(): void {
    thump(0, 70, 0.8, 1.1);
    noise(1.5, { type: 'bandpass', f0: 600, f1: 5200, q: 7, gain: 0.3, attack: 0.15, at: 0.05, wet: 0.3 });
    tone(880, 1.4, { at: 0.05, type: 'sawtooth', gain: 0.08, to: 2100, attack: 0.1, vib: 9, wet: 0.3 });
    tone(2100, 0.6, { at: 1.45, type: 'sawtooth', gain: 0.05, to: 120, attack: 0.02 });
    buzz([60, 40, 120, 40, 240]);
  },
  /** Expelled and innocent: a heavy knock and a mournful falling minor third. */
  innocent(): void {
    thump(0, 64, 0.6, 0.6);
    tone(392, 2.6, { at: 0.35, type: 'triangle', gain: 0.1, to: 370, attack: 0.5, vib: 4.5, wet: 0.6 });
    tone(311.1, 2.8, { at: 0.8, type: 'triangle', gain: 0.09, to: 293.7, attack: 0.5, vib: 4.2, wet: 0.6 });
    bell(98, { at: 0.2, gain: 0.08, dur: 3 });
    buzz([120, 80, 60]);
  },
  /** The game is over. Citizens: a rising, hopeful chord. Azazel: a dissonant growl. */
  end(winner: 'citizens' | 'azazel'): void {
    if (winner === 'citizens') {
      [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => tone(f, 2.6 - i * 0.2, { at: i * 0.22, type: 'triangle', gain: 0.12, attack: 0.04, wet: 0.6 }));
      pad([261.6, 392, 523.3], 3.2, { at: 0.9, gain: 0.1, wet: 0.7 });
      [1568, 2093, 2637].forEach((f, i) => glass(f, { at: 1.2 + i * 0.18, gain: 0.05, dur: 1.4 }));
      buzz([20, 40, 60, 40, 100]);
    } else {
      [55, 58, 82.4, 87.3].forEach((f, i) => tone(f, 2.6, { type: 'sawtooth', gain: 0.14 - i * 0.015, to: f * 0.7, attack: 0.05, vib: 7 + i }));
      noise(2.4, { type: 'lowpass', f0: 500, f1: 90, q: 3, gain: 0.3, attack: 0.1 });
      tone(311.1, 2, { at: 0.15, type: 'sawtooth', gain: 0.05, to: 293.7, wet: 0.5 }); tone(329.6, 2, { at: 0.15, type: 'sawtooth', gain: 0.045, to: 311, wet: 0.5 });
      buzz([120, 60, 60, 60, 200]);
    }
  },
  /** The last ten seconds: one "lub-dub" per second, and from 5 on a second one between — a heart that speeds up. */
  timerBeat(secs: number): void {
    const hard = secs <= 5;
    thump(0, 56, hard ? 0.55 : 0.4, 0.22); thump(0.17, 48, hard ? 0.4 : 0.28, 0.2);
    if (hard) { thump(0.5, 58, 0.45, 0.22); thump(0.67, 50, 0.3, 0.2); }
    buzz(hard ? [30, 60, 20] : 14);
  },
  /** A tap on a button: a barely-there tick. */
  tap(): void { tone(1500, 0.035, { type: 'sine', gain: 0.045, attack: 0.002 }); },
};

/** The night heartbeat belongs to the music bus (so 🎼 silences it). */
function thumpMusic(): void {
  tone(52, 0.22, { type: 'sine', gain: 0.5, to: 38, bus: 'music', attack: 0.006 });
  tone(48, 0.2, { at: 0.2, type: 'sine', gain: 0.35, to: 36, bus: 'music', attack: 0.006 });
}
