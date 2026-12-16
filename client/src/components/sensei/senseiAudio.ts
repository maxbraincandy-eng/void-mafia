/**
 * სენსეის კუჭები — the noises. Nothing is downloaded: every sound is a few oscillators and a puff
 * of filtered noise, made when it is wanted, and a little tune per world that can be switched off.
 *
 * A browser keeps its audio shut until someone touches the page, so `unlock` is called from the
 * first tap or key; anything asked for before that is simply not heard.
 */

import type { GameEvent, ThemeId } from './senseiTypes.js';

type Wave = OscillatorType;

/** The tune of each world: a root note (in Hz), a scale, a pace, and which steps of the scale it plays. */
const TUNES: Record<ThemeId | 'boss', { root: number; scale: number[]; bpm: number; lead: number[]; bass: number[]; wave: Wave }> = {
  village: { root: 261.6, scale: [0, 2, 4, 7, 9], bpm: 132, lead: [0, 2, 4, 2, 3, 2, 1, -1, 0, 2, 4, 5, 4, 2, 1, -1], bass: [0, -1, 0, -1, 2, -1, 1, -1], wave: 'square' },
  mountains: { root: 233.1, scale: [0, 3, 5, 7, 10], bpm: 108, lead: [4, -1, 3, -1, 2, -1, 3, 1, 4, -1, 5, 4, 3, -1, 2, -1], bass: [0, -1, -1, -1, 2, -1, -1, -1], wave: 'triangle' },
  temple: { root: 220, scale: [0, 2, 3, 7, 8], bpm: 100, lead: [0, -1, 2, 3, -1, 4, 3, -1, 2, -1, 1, 2, 0, -1, -1, -1], bass: [0, -1, 0, -1, 3, -1, 2, -1], wave: 'triangle' },
  underground: { root: 130.8, scale: [0, 1, 4, 5, 7], bpm: 116, lead: [0, -1, 1, -1, 2, 1, -1, 0, 3, -1, 2, -1, 1, -1, 0, -1], bass: [0, 0, -1, 0, 1, 1, -1, 1], wave: 'sawtooth' },
  castle: { root: 196, scale: [0, 2, 3, 5, 7], bpm: 144, lead: [0, 2, 3, 2, 4, 2, 3, 2, 0, 2, 3, 4, 5, 4, 3, 2], bass: [0, 0, 2, 0, 3, 3, 2, 2], wave: 'square' },
  carnival: { root: 293.7, scale: [0, 2, 4, 7, 9], bpm: 150, lead: [4, 2, 4, 5, 4, 2, 0, -1, 2, 4, 5, 7, 5, 4, 2, -1], bass: [0, -1, 2, -1, 0, -1, 3, -1], wave: 'square' },
  lagoon: { root: 261.6, scale: [0, 2, 4, 7, 9], bpm: 118, lead: [0, -1, 2, 4, -1, 2, 4, -1, 5, -1, 4, 2, 0, -1, 2, -1], bass: [0, -1, -1, 2, 0, -1, -1, 3], wave: 'triangle' },
  moonlit: { root: 207.7, scale: [0, 2, 3, 7, 8], bpm: 112, lead: [0, -1, -1, 3, 2, -1, 0, -1, 4, -1, 3, 2, 1, -1, 0, -1], bass: [0, 0, -1, 0, 3, 3, -1, 2], wave: 'sawtooth' },
  boss: { root: 174.6, scale: [0, 1, 3, 6, 7], bpm: 156, lead: [0, 0, 2, 0, 3, 0, 2, 0, 4, 4, 3, 2, 1, 2, 3, 2], bass: [0, 0, 0, 0, 1, 1, 2, 2], wave: 'sawtooth' },
};

export class SenseiAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  sfxOn = true;
  musicOn = false;
  private volume = 1;
  private tune: keyof typeof TUNES = 'village';
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextAt = 0;
  private step = 0;

  /** 0 to 1, from the app's own volume. */
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = 0.9 * this.volume; }

  /** Call from a tap or a key press. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC: typeof AudioContext | undefined = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.9 * this.volume; this.master.connect(this.ctx.destination);
        this.music = this.ctx.createGain(); this.music.gain.value = 0.16; this.music.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 1;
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

  private tone(freq: number, dur: number, wave: Wave = 'square', vol = 0.12, to?: number, delay = 0): void {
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

  play(e: GameEvent): void {
    if (!this.ctx || !this.sfxOn) return;
    switch (e.type) {
      case 'jump': this.tone(330, 0.13, 'square', 0.09, 620); break;
      case 'double': this.tone(440, 0.09, 'square', 0.09, 760); this.tone(660, 0.12, 'square', 0.09, 1100, 0.07); break;
      case 'land': this.noise(e.hard ? 0.12 : 0.06, e.hard ? 0.2 : 0.08, 500, 'lowpass'); break;
      case 'eat':
        if (e.gold) { this.notes([660, 880, 1320, 1760], 0.055, 0.13, 'triangle', 0.14); this.noise(0.08, 0.1, 3000, 'highpass', undefined, 0.02); }
        else { this.tone(760, 0.07, 'sine', 0.16, 330); this.noise(0.06, 0.12, 1800, 'bandpass', 700, 0.04); this.tone(520, 0.05, 'triangle', 0.07, 780, 0.09); }
        break;
      case 'stomp': this.tone(200, 0.16, 'sine', 0.2, 520); this.noise(0.08, 0.12, 900); this.tone(520, 0.1, 'sine', 0.12, 200, 0.1); break;
      case 'enemyDie': this.noise(0.18, 0.14, 1500, 'bandpass', 300); this.tone(420, 0.2, 'square', 0.08, 90); break;
      case 'capOff': this.tone(420, 0.28, 'sawtooth', 0.12, 280); this.tone(300, 0.3, 'sawtooth', 0.12, 160, 0.26); this.noise(0.1, 0.12, 1200, 'bandpass', undefined, 0.01); break;
      case 'capBack': this.notes([523, 659, 784, 1047], 0.06, 0.14, 'triangle', 0.15); break;
      case 'dash': this.noise(0.2, 0.16, 700, 'bandpass', 3200); this.tone(180, 0.12, 'sawtooth', 0.06, 420); break;
      case 'spin': for (let i = 0; i < 4; i++) this.tone(420 + i * 60, 0.1, 'sine', 0.1, 840, i * 0.1); this.noise(0.4, 0.07, 1400, 'bandpass', 600); break;
      case 'glide': this.noise(0.12, 0.05, 2400, 'highpass'); break;
      case 'checkpoint': this.notes([784, 988, 1175, 1568], 0.08, 0.2, 'triangle', 0.13); break;
      case 'secret': this.notes([880, 1109, 1319, 1760, 2217], 0.07, 0.22, 'sine', 0.12); break;
      case 'break': this.noise(0.16, 0.2, 1400, 'lowpass', 200); this.tone(140, 0.12, 'square', 0.1, 55); break;
      case 'spring': this.tone(200, 0.28, 'sine', 0.2, 900); this.tone(900, 0.1, 'triangle', 0.06, 1400, 0.2); break;
      case 'steal': this.tone(720, 0.28, 'sawtooth', 0.1, 190); this.tone(640, 0.26, 'sawtooth', 0.08, 170, 0.04); break;
      case 'recover': this.notes([392, 523, 659, 784], 0.06, 0.12, 'triangle', 0.14); break;
      case 'unlock': this.notes([523, 659, 784, 1047, 1319], 0.09, 0.2, 'square', 0.1); this.notes([262, 330, 392], 0.09, 0.3, 'triangle', 0.12, 0.45); break;
      case 'bossIntro': for (let i = 0; i < 3; i++) { this.tone(78, 0.3, 'sine', 0.3, 40, i * 0.26); this.noise(0.12, 0.1, 160, 'lowpass', undefined, i * 0.26); } this.tone(110, 0.9, 'sawtooth', 0.07, 70, 0.1); break;
      case 'bossHit': this.noise(0.22, 0.25, 900, 'bandpass', 180); this.tone(420, 0.24, 'sine', 0.22, 60); break;
      case 'bossPhase': for (let i = 0; i < 3; i++) this.tone(300, 0.16, 'sawtooth', 0.1, 640, i * 0.17); break;
      case 'bossDie': this.noise(1.0, 0.3, 2400, 'lowpass', 90); this.tone(70, 0.9, 'sine', 0.35, 28); this.notes([523, 659, 784, 1047, 1319, 1568], 0.1, 0.25, 'triangle', 0.12, 0.7); break;
      // a howl: a rising wail, a long fall, and breath in it
      case 'bossShout':
        this.tone(240, 0.5, 'sawtooth', 0.11, 760); this.tone(480, 0.5, 'sine', 0.09, 1500, 0.02);
        this.tone(780, 0.9, 'sine', 0.13, 340, 0.45); this.tone(390, 0.9, 'sawtooth', 0.06, 170, 0.45);
        this.noise(1.1, 0.07, 1100, 'bandpass', 500, 0.2); this.tone(70, 0.5, 'sine', 0.24, 40);
        break;
      case 'shot': this.noise(0.08, 0.1, 2200, 'bandpass', 700); break;
      case 'quake': this.noise(0.6, 0.28, 220, 'lowpass', 60); this.tone(48, 0.6, 'sine', 0.3, 30); break;
      case 'die': this.tone(440, 0.55, 'square', 0.1, 95); this.tone(330, 0.55, 'square', 0.08, 70, 0.28); this.noise(0.1, 0.1, 1000); break;
      case 'doorShut': this.tone(110, 0.14, 'square', 0.14, 70); this.noise(0.08, 0.12, 400, 'lowpass'); this.tone(95, 0.16, 'square', 0.12, 60, 0.12); break;
      case 'levelDone': this.notes([523, 659, 784, 1047], 0.12, 0.22, 'square', 0.1); this.notes([784, 988, 1175, 1568], 0.12, 0.3, 'triangle', 0.13, 0.5); break;
      default: break;
    }
  }

  /** A click for a menu. */
  click(): void { this.tone(660, 0.05, 'square', 0.06, 880); }

  // ── The tune ──

  startMusic(theme: ThemeId | 'boss'): void {
    this.tune = theme;
    if (!this.musicOn || !this.ctx || !this.music) return;
    this.stopMusic();
    this.step = 0;
    this.nextAt = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  stopMusic(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }

  setMusic(on: boolean, theme?: ThemeId | 'boss'): void {
    this.musicOn = on;
    if (on) this.startMusic(theme ?? this.tune); else this.stopMusic();
  }

  private schedule(): void {
    const c = this.ctx, out = this.music;
    if (!c || !out) return;
    const T = TUNES[this.tune];
    const beat = 60 / T.bpm / 2;
    while (this.nextAt < c.currentTime + 0.18) {
      const i = this.step % 16;
      const note = (deg: number, oct: number) => T.root * oct * Math.pow(2, (T.scale[((deg % 5) + 5) % 5]! + 12 * Math.floor(deg / 5)) / 12);
      const lead = T.lead[i]!;
      if (lead >= 0) this.musicNote(note(lead, 2), beat * 0.9, T.wave, 0.5, this.nextAt);
      const bass = T.bass[i % 8]!;
      if (bass >= 0 && i % 2 === 0) this.musicNote(note(bass, 0.5), beat * 1.7, 'triangle', 0.9, this.nextAt);
      if (i % 4 === 0) this.musicNoise(0.04, this.nextAt);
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

  private musicNoise(dur: number, at: number): void {
    const c = this.ctx, out = this.music;
    if (!c || !out || !this.noiseBuf) return;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
    const g = c.createGain(); g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(at, Math.random() * 0.4); s.stop(at + dur + 0.02);
  }
}
