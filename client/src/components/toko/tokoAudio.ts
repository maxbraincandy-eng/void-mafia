/**
 * თოკო და ქაშაყუნები — the noises. Nothing is downloaded: every sound is a few oscillators and a puff of
 * filtered noise, made when it is wanted, and a light tune for the pond that can be switched off.
 *
 * A browser keeps its audio shut until someone touches the page, so `unlock` is called from the first
 * tap or key; anything asked for before that is simply not heard.
 */

import type { TokoEvent } from './tokoEngine.js';

type Wave = OscillatorType;

/** The tune: a pentatonic scale on C, plucked, over a slow bass. */
const TUNE = {
  root: 261.6, scale: [0, 2, 4, 7, 9], bpm: 96,
  lead: [4, -1, 2, -1, 3, 2, -1, 0, 2, -1, 4, -1, 5, 4, -1, 2, 3, -1, 1, -1, 2, 3, -1, 4, 2, -1, 0, -1, 1, -1, -1, -1],
  bass: [0, -1, -1, -1, 2, -1, -1, -1, 3, -1, -1, -1, 1, -1, -1, -1],
};

export class TokoAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  sfxOn = true;
  musicOn = false;
  private volume = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextAt = 0;
  private step = 0;
  private lastReel = 0;

  /** 0 to 1, from the app's own volume. */
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = 0.9 * this.volume; }

  /** Call from a tap or a key press. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC: typeof AudioContext | undefined = (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.9 * this.volume; this.master.connect(this.ctx.destination);
        this.music = this.ctx.createGain(); this.music.gain.value = 0.14; this.music.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { /* no sound is better than a broken game */ }
  }

  dispose(): void {
    this.stopMusic();
    try { void this.ctx?.close(); } catch { /* already closed */ }
    this.ctx = null; this.master = null; this.music = null;
  }

  // ── The building blocks ──

  private tone(freq: number, dur: number, wave: Wave = 'sine', vol = 0.12, to?: number, delay = 0): void {
    const c = this.ctx;
    if (!c || !this.master || !this.sfxOn) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t0);
    if (to !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, vol = 0.12, freq = 1000, type: BiquadFilterType = 'bandpass', to?: number, delay = 0): void {
    const c = this.ctx;
    if (!c || !this.master || !this.noiseBuf || !this.sfxOn) return;
    const t0 = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = 0.9;
    if (to !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.03);
  }

  private notes(list: number[], gap: number, dur: number, wave: Wave = 'triangle', vol = 0.13, delay = 0): void {
    list.forEach((f, i) => this.tone(f, dur, wave, vol, undefined, delay + i * gap));
  }

  // ── The sounds of the game ──

  play(e: TokoEvent): void {
    if (!this.ctx || !this.sfxOn) return;
    switch (e.type) {
      case 'cast': this.noise(0.28, 0.12, 500, 'bandpass', 3200); this.tone(240, 0.12, 'sine', 0.05, 520); break;
      case 'splash': this.noise(0.22, 0.2, 1800, 'lowpass', 300); this.tone(420, 0.12, 'sine', 0.14, 150); this.tone(260, 0.1, 'sine', 0.08, 110, 0.05); break;
      case 'nibble': this.tone(780, 0.05, 'triangle', 0.07, 600); this.noise(0.04, 0.05, 2400, 'highpass'); break;
      case 'bite': this.tone(880, 0.12, 'square', 0.1); this.tone(1320, 0.18, 'square', 0.1, undefined, 0.09); this.noise(0.1, 0.14, 1500, 'bandpass', 600); break;
      case 'early': this.tone(240, 0.18, 'sawtooth', 0.08, 150); this.noise(0.12, 0.08, 1200, 'bandpass', 3000); break;
      case 'hooked': this.noise(0.2, 0.16, 900, 'bandpass', 2600); this.tone(300, 0.16, 'triangle', 0.1, 620); break;
      case 'catch':
        if (e.fish === 'golden') { this.notes([784, 988, 1175, 1568, 1976], 0.07, 0.2, 'triangle', 0.14); this.noise(0.12, 0.1, 3600, 'highpass', undefined, 0.05); }
        else this.notes([523, 659, 784, 1047], 0.08, 0.16, 'triangle', 0.13);
        if (e.perfect) this.notes([1568, 2093], 0.07, 0.14, 'sine', 0.08, 0.34);
        break;
      case 'junk': this.tone(220, 0.22, 'sine', 0.18, 85); this.noise(0.1, 0.12, 700, 'lowpass'); this.tone(330, 0.12, 'triangle', 0.08, 200, 0.2); break;
      case 'escape': this.tone(520, 0.45, 'sawtooth', 0.09, 160); this.noise(0.25, 0.12, 1400, 'bandpass', 400, 0.05); break;
      case 'friends': this.notes([660, 784, 988], 0.06, 0.1, 'sine', 0.07, 0.5); break;
      case 'comboUp': this.notes([880, 1175], 0.08, 0.14, 'square', 0.07, 0.2); break;
      case 'life': this.notes([988, 1318, 1760], 0.07, 0.18, 'sine', 0.12, 0.3); break;
      case 'over': this.notes([523, 440, 349, 262], 0.22, 0.4, 'triangle', 0.13); break;
      default: break;
    }
  }

  /** The reel clicking while he pulls: faster the harder the fish pulls back. */
  reel(tension: number, now: number): void {
    if (!this.ctx || !this.sfxOn) return;
    const gap = 0.28 - 0.17 * Math.max(0, Math.min(1, tension));
    if (now - this.lastReel < gap) return;
    this.lastReel = now;
    this.tone(1500 + tension * 700, 0.03, 'square', 0.035);
  }

  /** A click for a menu. */
  click(): void { this.tone(660, 0.05, 'triangle', 0.07, 880); }

  // ── The tune ──

  startMusic(): void {
    if (!this.musicOn || !this.ctx || !this.music) return;
    this.stopMusic();
    this.step = 0;
    this.nextAt = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  stopMusic(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (on) this.startMusic(); else this.stopMusic();
  }

  private schedule(): void {
    const c = this.ctx, out = this.music;
    if (!c || !out) return;
    const beat = 60 / TUNE.bpm / 2;
    while (this.nextAt < c.currentTime + 0.18) {
      const i = this.step % TUNE.lead.length;
      const note = (deg: number, oct: number) => TUNE.root * oct * Math.pow(2, (TUNE.scale[((deg % 5) + 5) % 5]! + 12 * Math.floor(deg / 5)) / 12);
      const lead = TUNE.lead[i]!;
      if (lead >= 0) this.musicNote(note(lead, 2), beat * 1.6, 'triangle', 0.55, this.nextAt);
      const bass = TUNE.bass[i % TUNE.bass.length]!;
      if (bass >= 0) this.musicNote(note(bass, 0.5), beat * 3.2, 'sine', 0.8, this.nextAt);
      this.nextAt += beat;
      this.step++;
    }
  }

  private musicNote(freq: number, dur: number, wave: Wave, vol: number, at: number): void {
    const c = this.ctx, out = this.music;
    if (!c || !out) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = wave; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.02);
  }
}
