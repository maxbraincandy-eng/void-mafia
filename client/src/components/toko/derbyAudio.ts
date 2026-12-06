/**
 * ბადის დერბი — the noises. Nothing is downloaded: every sound is a few oscillators and a puff of filtered noise,
 * made when it is wanted; and a bright little tune over the lake that gets quicker when the golden hour comes and
 * livelier as the combo grows.
 *
 * A browser keeps its audio shut until someone touches the page, so `unlock` is called from the first tap;
 * anything asked for before that is simply not heard.
 */

type Wave = OscillatorType;

/** A pentatonic scale, so that whatever is played together is never wrong. */
const SCALE = [0, 2, 4, 7, 9];
const ROOT = 261.63;                                      // C4
const note = (i: number): number => ROOT * Math.pow(2, (SCALE[((i % 5) + 5) % 5]! + 12 * Math.floor(i / 5)) / 12);

const LEAD = [4, -1, 5, 7, -1, 5, 4, -1, 2, -1, 4, 5, -1, 4, 2, -1, 0, -1, 2, 4, -1, 2, 0, -1, 1, -1, 2, -1, 4, -1, -1, -1];
const BASS = [0, -1, 0, -1, 2, -1, 2, -1, 3, -1, 3, -1, 1, -1, 1, -1];

export class DerbyAudio {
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
  /** 0 → 1: how lively the tune is (the combo), and whether it is the golden hour (quicker, brighter). */
  private energy = 0;
  private hour = false;
  private lastCatchAt = 0;

  /** 0 to 1, from the app's own volume. */
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = 0.9 * this.volume; }

  /** Call from a tap. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC: typeof AudioContext | undefined = (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.9 * this.volume; this.master.connect(this.ctx.destination);
        this.music = this.ctx.createGain(); this.music.gain.value = 0.16 * this.volume; this.music.connect(this.ctx.destination);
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

  private tone(freq: number, dur: number, wave: Wave = 'sine', vol = 0.12, to?: number, delay = 0, bus?: GainNode | null): void {
    const c = this.ctx, out = bus ?? this.master;
    if (!c || !out || (bus ? false : !this.sfxOn)) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t0);
    if (to !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(out);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, freq: number, q = 1, vol = 0.14, type: BiquadFilterType = 'bandpass', to?: number, delay = 0, bus?: GainNode | null): void {
    const c = this.ctx, out = bus ?? this.master;
    if (!c || !out || !this.noiseBuf || (bus ? false : !this.sfxOn)) return;
    const t0 = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (to !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.03);
  }

  // ── The noises of a round ──

  /** The net leaves the hand. */
  throwNet(): void { this.noise(0.17, 500, 1.2, 0.12, 'bandpass', 2200); this.tone(260, 0.1, 'triangle', 0.04, 520); }
  /** The net lands on the water. */
  splash(): void { this.noise(0.28, 1400, 0.7, 0.13, 'lowpass', 300); this.tone(180, 0.12, 'sine', 0.07, 90); }
  /** A fish in the net: the higher the combo, the higher the note — up the scale and round again. */
  catchFish(combo: number, n = 1): void {
    const now = performance.now();
    if (now - this.lastCatchAt < 35) return;
    this.lastCatchAt = now;
    const base = 5 + Math.min(14, combo);
    this.tone(note(base), 0.16, 'triangle', 0.13);
    this.tone(note(base) * 2, 0.1, 'sine', 0.05, undefined, 0.02);
    if (n > 1) { this.tone(note(base + 2), 0.16, 'triangle', 0.1, undefined, 0.07); this.tone(note(base + 4), 0.2, 'triangle', 0.1, undefined, 0.14); }
    this.noise(0.05, 3000, 2, 0.05, 'highpass');
  }
  /** The golden one. */
  golden(): void { [0, 2, 4, 5, 7, 9].forEach((d, i) => { this.tone(note(10 + d), 0.28, 'triangle', 0.11, undefined, i * 0.055); this.tone(note(15 + d), 0.2, 'sine', 0.05, undefined, i * 0.055 + 0.02); }); }
  /** The big one, brought in. */
  catfish(): void { this.tone(98, 0.8, 'sine', 0.3, 55); this.tone(147, 0.5, 'triangle', 0.14, 70); this.noise(0.4, 700, 0.6, 0.12, 'lowpass', 120); [0, 1, 2, 3].forEach(i => this.tone(note(7 + i * 2), 0.22, 'triangle', 0.1, undefined, 0.35 + i * 0.08)); }
  /** The big one, only wounded. */
  wound(): void { this.tone(130, 0.28, 'sawtooth', 0.1, 70); this.noise(0.18, 400, 1, 0.1, 'lowpass'); }
  /** Rubbish in the net. */
  junk(): void { this.tone(210, 0.16, 'square', 0.08, 90); this.tone(150, 0.2, 'sawtooth', 0.05, 70, 0.04); }
  /** The puffer: it swells, and the net shrinks. */
  puffer(): void { this.tone(260, 0.34, 'sine', 0.14, 720); this.tone(720, 0.3, 'sine', 0.12, 160, 0.16); this.noise(0.2, 2400, 3, 0.06, 'highpass', undefined, 0.1); }
  /** A bubble burst. */
  bubble(): void { this.tone(720, 0.07, 'sine', 0.12, 1500); this.tone(1100, 0.12, 'sine', 0.07, 2100, 0.05); }
  /** A power begins. */
  power(): void { [0, 2, 4].forEach((d, i) => this.tone(note(8 + d), 0.22, 'triangle', 0.12, undefined, i * 0.07)); this.noise(0.3, 600, 1, 0.07, 'bandpass', 3000); }
  /** Fireworks. */
  firework(): void { this.noise(0.45, 900, 0.6, 0.17, 'lowpass', 150); [0, 3, 5, 7, 9].forEach((d, i) => this.tone(note(12 + d), 0.3, 'sine', 0.09, undefined, 0.06 + i * 0.05)); }
  /** The multiplier goes up. */
  comboUp(mult: number): void { const b = 8 + mult * 2; this.tone(note(b), 0.14, 'square', 0.06); this.tone(note(b + 2), 0.14, 'square', 0.06, undefined, 0.08); this.tone(note(b + 4), 0.22, 'triangle', 0.1, undefined, 0.16); }
  /** The combo is broken. */
  comboBreak(): void { this.tone(330, 0.22, 'sine', 0.09, 160); }
  /** Ticking, near the end. */
  tick(high = false): void { this.tone(high ? 1320 : 990, 0.05, 'square', 0.05); }
  /** 3, 2, 1 */
  beep(): void { this.tone(523, 0.16, 'square', 0.08); }
  /** Go. */
  go(): void { this.tone(784, 0.4, 'square', 0.09); this.tone(1175, 0.4, 'triangle', 0.1, undefined, 0.02); this.noise(0.3, 1000, 1, 0.08, 'bandpass', 4000); }
  /** The last fifteen seconds. */
  goldenHour(): void { [0, 2, 4, 7, 9, 12].forEach((d, i) => { this.tone(note(5 + d), 0.4, 'triangle', 0.1, undefined, i * 0.07); }); this.noise(0.6, 500, 0.7, 0.1, 'bandpass', 4000); }
  /** Time. */
  end(): void { this.tone(196, 1.1, 'sine', 0.22, 98); this.tone(392, 0.9, 'triangle', 0.1, 196); this.noise(0.5, 1200, 0.8, 0.08, 'lowpass', 200); }
  /** A little pop for a shout across the room. */
  emote(): void { this.tone(880, 0.07, 'sine', 0.09, 1320); }
  /** A medal: one more than the last. */
  podium(place: 1 | 2 | 3): void { const seq = place === 1 ? [0, 2, 4, 7, 9] : place === 2 ? [0, 2, 4, 7] : [0, 2, 4]; seq.forEach((d, i) => this.tone(note(7 + d), 0.3, 'triangle', 0.12, undefined, i * 0.11)); }

  // ── The tune ──

  /** How lively the lake is: the combo (0 to 1), and whether the golden hour has begun. */
  setMood(energy: number, hour: boolean): void { this.energy = Math.max(0, Math.min(1, energy)); this.hour = hour; }

  setMusic(on: boolean): void { this.musicOn = on; if (on) this.startMusic(); else this.stopMusic(); }

  private startMusic(): void {
    if (this.timer || !this.ctx || !this.music) return;
    this.step = 0;
    this.nextAt = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 90);
  }

  private stopMusic(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private schedule(): void {
    const c = this.ctx;
    if (!c || !this.music || !this.musicOn) return;
    const bpm = (this.hour ? 138 : 108) + this.energy * 14;
    const stepLen = 60 / bpm / 2;                                  // eighth notes
    while (this.nextAt < c.currentTime + 0.25) {
      const t = Math.max(0, this.nextAt - c.currentTime);
      const i = this.step % LEAD.length;
      const l = LEAD[i]!;
      if (l >= 0) this.tone(note(l + (this.hour ? 5 : 0)), stepLen * 1.7, 'triangle', 0.5, undefined, t, this.music);
      const b = BASS[this.step % BASS.length]!;
      if (b >= 0) this.tone(note(b - 5) / 2, stepLen * 1.9, 'sine', 0.8, undefined, t, this.music);
      // a soft pulse on the beat, and — when the combo is up — on the off-beat too
      if (this.step % 2 === 0) this.noise(0.04, 7000, 1, 0.5, 'highpass', undefined, t, this.music);
      else if (this.energy > 0.35 || this.hour) this.noise(0.03, 9000, 1, 0.3, 'highpass', undefined, t, this.music);
      if (this.hour && this.step % 4 === 2) this.tone(note(l >= 0 ? l + 7 : 7), stepLen, 'square', 0.12, undefined, t, this.music);
      this.nextAt += stepLen;
      this.step++;
    }
  }
}
