/**
 * ბალისტიქსი — the noises. Nothing is downloaded: every sound is a few oscillators and a puff of filtered noise, made
 * when it is wanted; and a bouncy arcade tune that gets quicker when the match is close to its end.
 *
 * A browser keeps its audio shut until someone touches the page, so `unlock` is called from the first tap; anything asked
 * for before that is simply not heard.
 */

type Wave = OscillatorType;

/** A minor pentatonic, so that whatever is played together is never wrong. */
const SCALE = [0, 3, 5, 7, 10];
const ROOT = 220;                                          // A3
const note = (i: number): number => ROOT * Math.pow(2, (SCALE[((i % 5) + 5) % 5]! + 12 * Math.floor(i / 5)) / 12);

const LEAD = [9, -1, 7, 9, -1, 12, 9, -1, 7, -1, 5, 7, -1, 9, 7, -1, 4, -1, 5, 7, -1, 9, 12, -1, 9, -1, 7, -1, 5, -1, 7, -1];
const BASS = [0, -1, 0, 0, -1, 0, 3, -1, 3, -1, 3, 3, -1, 2, 2, -1];

export class BxAudio {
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

  // ── The noises of a match ──

  /** A bumper meets a ball: the harder, the lower and the louder. `v` is how fast the ball left. */
  hit(v: number, power = false): void {
    if (!this.once(power ? 'power' : 'hit', 45)) return;
    const k = Math.min(1, v / 900);
    if (power) {
      this.tone(220, 0.22, 'sawtooth', 0.14, 70); this.noise(0.25, 1800, 1, 0.16, 'bandpass', 5000); this.tone(660, 0.18, 'square', 0.07, 1500, 0.02);
      return;
    }
    this.tone(260 - k * 60, 0.09, 'triangle', 0.14 + k * 0.1, 120);
    this.noise(0.05, 1800 + k * 900, 1.4, 0.07 + k * 0.08, 'bandpass', 600);
  }
  /** A ball on a wall: a dull knock. */
  wall(v: number): void {
    if (!this.once('wall', 70)) return;
    const k = Math.min(1, v / 700);
    this.tone(170 - k * 40, 0.08, 'sine', 0.07 + k * 0.08, 90);
  }
  /** A ball on a pin: a bright ping. */
  pin(): void { if (this.once('pin', 60)) { this.tone(880, 0.1, 'square', 0.06, 1320); this.tone(1320, 0.14, 'triangle', 0.06, 990, 0.04); } }
  /** Two balls meet: a click. */
  clash(): void { if (this.once('clash', 60)) this.tone(1500, 0.04, 'square', 0.045, 900); }
  /** The shot is wound up. */
  shot(): void { if (this.once('shot', 80)) { this.noise(0.16, 900, 1.2, 0.08, 'bandpass', 2600); this.tone(300, 0.12, 'triangle', 0.05, 700); } }
  /** A trick: each has its own. */
  trick(char: string): void {
    if (char === 'sensei') { this.tone(160, 0.45, 'sawtooth', 0.09, 340); this.tone(240, 0.4, 'square', 0.05, 480, 0.05); }
    else if (char === 'yavela') { [0, 2, 4, 7].forEach((d, i) => this.tone(note(9 + d), 0.4, 'sine', 0.09, note(5 + d), i * 0.06)); this.noise(0.5, 1400, 1.2, 0.05, 'bandpass', 500); }
    else if (char === 'mazana') { this.noise(0.4, 600, 0.8, 0.22, 'lowpass', 90); this.tone(110, 0.3, 'sine', 0.3, 45); this.tone(1700, 0.1, 'square', 0.07, 800, 0.01); }
    else { this.noise(0.8, 500, 0.6, 0.12, 'bandpass', 160); this.tone(180, 0.7, 'sawtooth', 0.05, 90); this.tone(190, 0.7, 'triangle', 0.05, 95, 0.02); }
  }
  /** A ball is served. */
  serve(): void { if (this.once('serve', 150)) { this.tone(500, 0.12, 'triangle', 0.07, 800); this.tone(750, 0.1, 'sine', 0.05, 1100, 0.06); } }
  /** A goal: a crowd and a blast. */
  goal(mine: boolean, pts = 1): void {
    this.noise(0.8, 1100, 0.6, 0.26, 'lowpass', 120); this.tone(110, 0.6, 'sine', 0.3, 40); this.tone(180, 0.4, 'sawtooth', 0.1, 50);
    this.noise(0.5, 4200, 1, 0.1, 'highpass', 1200, 0.03);
    const seq = mine ? [0, 4, 7, 12] : [0, 3, 5];
    seq.forEach((d, i) => this.tone(note(7 + d), 0.22, 'triangle', mine ? 0.12 : 0.07, undefined, 0.12 + i * 0.07));
    if (pts > 1) [7, 9, 12, 16].forEach((d, i) => this.tone(note(8 + d), 0.16, 'square', 0.06, undefined, 0.35 + i * 0.06));
  }
  /** One's own goal: the sad trombone. */
  own(): void { [0, -1, -2, -4].forEach((d, i) => this.tone(note(5 + d) , 0.34, 'sawtooth', 0.09, note(5 + d) * 0.93, 0.05 + i * 0.26)); }
  /** A ball goes nobody's way. */
  lost(): void { this.tone(300, 0.3, 'sine', 0.06, 120); }
  /** Time is nearly up, or the match is tied: a siren. */
  sudden(): void { this.tone(330, 0.5, 'sawtooth', 0.08, 220); this.tone(440, 0.5, 'sawtooth', 0.08, 330, 0.3); this.noise(0.6, 500, 0.7, 0.08, 'lowpass', 120); }
  /** 3, 2, 1 */
  beep(): void { this.tone(523, 0.16, 'square', 0.08); }
  /** Go. */
  go(): void { this.tone(784, 0.4, 'square', 0.09); this.tone(1175, 0.4, 'triangle', 0.1, undefined, 0.02); this.noise(0.3, 1000, 1, 0.08, 'bandpass', 4000); }
  /** A match is won. */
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

  /** Quicker when the match is close to its end. */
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
