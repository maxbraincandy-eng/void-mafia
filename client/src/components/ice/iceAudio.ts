/**
 * ყინულის ბიძგი — the noises. Nothing is downloaded: every sound is a few oscillators and a puff of filtered noise, made
 * when it is wanted; and a light little tune over the ice, in a minor key, that gets quicker when the ice starts to melt.
 *
 * A browser keeps its audio shut until someone touches the page, so `unlock` is called from the first tap; anything asked
 * for before that is simply not heard.
 */

type Wave = OscillatorType;

/** A minor pentatonic, so that whatever is played together is never wrong. */
const SCALE = [0, 3, 5, 7, 10];
const ROOT = 220;                                          // A3
const note = (i: number): number => ROOT * Math.pow(2, (SCALE[((i % 5) + 5) % 5]! + 12 * Math.floor(i / 5)) / 12);

const LEAD = [7, -1, 9, 7, -1, 5, 7, -1, 4, -1, 5, 7, -1, 5, 4, -1, 2, -1, 4, 5, -1, 4, 2, -1, 0, -1, 2, -1, 4, -1, -1, -1];
const BASS = [0, -1, 0, -1, 0, -1, 2, -1, 3, -1, 3, -1, 2, -1, 1, -1];

export class IceAudio {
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
  private hurry = false;
  private lastAt = new Map<string, number>();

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
        this.music = this.ctx.createGain(); this.music.gain.value = 0.15 * this.volume; this.music.connect(this.ctx.destination);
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

  /** The same sound is not made again within `gap` ms: a crowd of bumps is one crunch, not a rattle. */
  private once(key: string, gap: number): boolean {
    const now = performance.now();
    if (now - (this.lastAt.get(key) ?? 0) < gap) return false;
    this.lastAt.set(key, now);
    return true;
  }

  // ── The noises of a round ──

  /** A knock: the harder, the lower and the louder. `v` is how fast they met. */
  bump(v: number): void {
    if (!this.once('bump', 60)) return;
    const k = Math.min(1, v / 420);
    this.tone(150 - k * 50, 0.14, 'sine', 0.12 + k * 0.16, 62);
    this.noise(0.09, 900 + k * 500, 1.2, 0.06 + k * 0.12, 'bandpass', 300);
  }
  /** A dodge: a rush of snow. */
  dash(): void { this.noise(0.22, 600, 1.1, 0.12, 'bandpass', 3000); this.tone(220, 0.14, 'triangle', 0.05, 520); }
  /** A block breaks: glass. */
  crack(): void {
    this.noise(0.3, 3200, 0.8, 0.16, 'highpass', 1200);
    this.noise(0.18, 1400, 2, 0.12, 'bandpass', 500);
    [0, 1, 2, 3].forEach(i => this.tone(1500 + Math.random() * 1700, 0.09, 'triangle', 0.045, undefined, 0.02 + i * 0.045));
  }
  /** Over the edge, holding on: a wobble and a gasp. */
  hang(): void { this.tone(440, 0.34, 'sine', 0.09, 300); this.tone(330, 0.3, 'triangle', 0.06, 220, 0.08); this.noise(0.14, 1800, 1, 0.05, 'bandpass'); }
  /** Pulled back from the edge. */
  save(): void { this.tone(300, 0.18, 'square', 0.07, 640); [0, 2, 4].forEach((d, i) => this.tone(note(7 + d), 0.2, 'triangle', 0.11, undefined, 0.08 + i * 0.07)); }
  /** Into the sea. */
  fall(): void { this.tone(520, 0.55, 'sawtooth', 0.08, 90); this.noise(0.5, 1500, 0.7, 0.15, 'lowpass', 180, 0.28); this.tone(110, 0.22, 'sine', 0.14, 50, 0.3); }
  /** A crate whistles down. */
  drop(): void { this.tone(1500, 0.6, 'sine', 0.05, 380); }
  /** A crate is taken. */
  pick(good = true): void {
    if (good) [0, 2, 4, 5].forEach((d, i) => this.tone(note(10 + d), 0.2, 'triangle', 0.11, undefined, i * 0.055));
    else { this.tone(260, 0.2, 'square', 0.08, 130); this.tone(180, 0.24, 'sawtooth', 0.05, 90, 0.05); }
  }
  /** The bomb counts down: a tick, higher as it runs out. */
  tick(left: number): void { this.tone(left < 2 ? 1500 : 1100, 0.045, 'square', 0.06); }
  /** The bomb changes hands. */
  pass(): void { this.tone(700, 0.12, 'triangle', 0.1, 1200); this.tone(500, 0.14, 'square', 0.06, 900, 0.06); }
  /** The bomb goes off. */
  boom(): void { this.noise(0.7, 900, 0.6, 0.3, 'lowpass', 70); this.tone(90, 0.7, 'sine', 0.36, 38); this.tone(160, 0.3, 'sawtooth', 0.12, 50); this.noise(0.3, 4000, 1, 0.08, 'highpass', 800, 0.02); }
  /** A rocket leaves. */
  fire(): void { this.noise(0.45, 700, 0.8, 0.14, 'bandpass', 3400); this.tone(180, 0.4, 'sawtooth', 0.06, 620); }
  /** A rocket hits. */
  rocketHit(): void { this.noise(0.25, 1300, 1, 0.16, 'lowpass', 200); this.tone(120, 0.2, 'sine', 0.2, 60); }
  /** Blocks put back. */
  repair(): void { [0, 1, 2].forEach(i => this.tone(note(5 + i * 2) * 2, 0.1, 'triangle', 0.08, undefined, i * 0.07)); this.noise(0.2, 2500, 1.5, 0.07, 'bandpass', undefined, 0.02); }
  /** The ice begins to melt. */
  sudden(): void { this.tone(220, 0.9, 'sawtooth', 0.09, 110); this.tone(233, 0.9, 'sawtooth', 0.09, 117); this.noise(0.8, 500, 0.7, 0.1, 'lowpass', 120); }
  /** 3, 2, 1 */
  beep(): void { this.tone(523, 0.16, 'square', 0.08); }
  /** Go. */
  go(): void { this.tone(784, 0.4, 'square', 0.09); this.tone(1175, 0.4, 'triangle', 0.1, undefined, 0.02); this.noise(0.3, 1000, 1, 0.08, 'bandpass', 4000); }
  /** A round is won. */
  win(mine: boolean): void {
    const seq = mine ? [0, 2, 4, 7, 9, 12] : [0, 3, 5];
    seq.forEach((d, i) => this.tone(note(7 + d), 0.32, 'triangle', 0.12, undefined, i * 0.1));
  }
  /** The match is won: the long one. */
  champion(): void { [0, 2, 4, 5, 7, 9, 12, 14].forEach((d, i) => { this.tone(note(5 + d), 0.4, 'triangle', 0.12, undefined, i * 0.11); this.tone(note(10 + d), 0.3, 'sine', 0.05, undefined, i * 0.11 + 0.02); }); }
  /** A little pop for a shout across the room. */
  emote(): void { this.tone(880, 0.07, 'sine', 0.09, 1320); }
  /** A nudge on a button. */
  click(): void { this.tone(660, 0.05, 'triangle', 0.06); }

  // ── The tune ──

  /** Quicker when the ice melts. */
  setHurry(on: boolean): void { this.hurry = on; }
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
    const bpm = this.hurry ? 150 : 112;
    const stepLen = 60 / bpm / 2;                                  // eighth notes
    while (this.nextAt < c.currentTime + 0.25) {
      const t = Math.max(0, this.nextAt - c.currentTime);
      const l = LEAD[this.step % LEAD.length]!;
      if (l >= 0) {
        this.tone(note(l), stepLen * 1.8, 'triangle', 0.45, undefined, t, this.music);
        this.tone(note(l) * 2, stepLen * 1.1, 'sine', 0.12, undefined, t, this.music);
      }
      const b = BASS[this.step % BASS.length]!;
      if (b >= 0) this.tone(note(b - 5) / 2, stepLen * 1.9, 'sine', 0.8, undefined, t, this.music);
      if (this.step % 2 === 0) this.noise(0.04, 7500, 1, 0.4, 'highpass', undefined, t, this.music);
      else if (this.hurry) this.noise(0.03, 9500, 1, 0.3, 'highpass', undefined, t, this.music);
      this.nextAt += stepLen;
      this.step++;
    }
  }
}
