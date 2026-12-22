/** Short synthesized cues: the gavel's knock and the protest's two-note alarm. Silent when switched off or without WebAudio. */
let ctx: AudioContext | null = null;
let on = true;
function tone(freq: number, at: number, len: number, type: OscillatorType, vol: number, to?: number): void {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
  } catch { /* no sound is fine */ }
}
export const courtAudio = {
  setOn(v: boolean): void { on = v; },
  knock(times = 1): void { for (let i = 0; i < times; i++) tone(190, i * 0.22, 0.14, 'triangle', 0.5, 60); },
  objection(): void { tone(440, 0, 0.16, 'square', 0.12); tone(660, 0.17, 0.3, 'square', 0.14); },
};
