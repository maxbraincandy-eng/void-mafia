/**
 * ბადის დერბი — the lake as it is played on one phone: the rules (derbyCore) driven by the clock and by fingers,
 * and drawn (derbyArt) with the noises (derbyAudio) that go with it.
 *
 * The stage owns the count of the round. A tap becomes a throw at the moment the clock says it was made; the rules
 * say what the throw comes to at once, and the stage shows it when the net closes — FLIGHT_MS later — so that the
 * score moves when the fish are in the net and not before. Nothing here is told by a server what the points are.
 *
 * It draws itself on a canvas it is handed, and reports to its owner in a few small ways (a throw, the end, a number
 * for the screen around it a few times a second).
 */

import {
  W, H, ROUND_MS, LAST_MS, FLIGHT_MS, WOUND_MS, KINDS, BIG_THROWS, Run, buildSchedule, posOf, bubbleAt, multOf, goldenHour,
  type Cast, type Tally, type Throw, type DerbyEvent, type BubbleKind, type FishKind, type Swimmer,
} from './derbyCore';
import { drawLake, drawFish, drawJunk, drawBubble, drawBubbleIcon, drawNet, drawRing, headingOf, Fx, INK } from './derbyArt';
import type { DerbyAudio } from './derbyAudio';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (k: number): number => k * k * (3 - 2 * k);

/** The font for numbers on the canvas: the app's display face, then anything that has Georgian letters. */
const FONT = 'Rajdhani, "Noto Sans Georgian", system-ui, sans-serif';

/** Somebody to race: their throws, played again on the same lake, give a score at every moment. */
export interface Ghost { id: string; name: string; color: string; log: Array<{ at: number; score: number }> }

export function ghostFrom(seed: number, id: string, name: string, color: string, casts: readonly Cast[]): Ghost {
  const run = new Run(seed);
  for (const c of casts) run.throwNet(c.t, c.x, c.y);
  return { id, name, color, log: run.log.map(th => ({ at: th.closeAt, score: th.score })) };
}
const ghostScoreAt = (g: Ghost, t: number): number => {
  let lo = 0, hi = g.log.length - 1, best = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (g.log[mid]!.at <= t) { best = g.log[mid]!.score; lo = mid + 1; } else hi = mid - 1; }
  return best;
};

export interface HudInfo { score: number; combo: number; mult: number; bestCombo: number; throws: number; hits: number; left: number; hour: boolean; ready: boolean; t: number }

export interface StageOpts {
  seed: number;
  /** Milliseconds since the lake's t = 0 (negative before it begins): the one clock everything goes by. */
  clock: () => number;
  audio: DerbyAudio | null;
  /**
   * `demo`: nobody is playing — the stage throws what it is given (autoCasts) and takes no taps, shows no numbers, keeps quiet.
   * `watch`: somebody else is playing — the same, but with the numbers, and the noises if it is given any; throws can be fed to it as they come.
   */
  role: 'play' | 'demo' | 'watch';
  /** A phone that came back in the middle of a round: what it had thrown, to be played on at once. */
  initialCasts?: readonly Cast[];
  autoCasts?: readonly Cast[];
  ghosts?: Ghost[];
  onCast?: (c: Cast) => void;
  onEnd?: (r: { casts: Cast[]; tally: Tally }) => void;
  onHud?: (h: HudInfo) => void;
}

interface NetAnim { th: Throw; closed: boolean }

const POWER_NAME: Record<BubbleKind, string> = { big: 'დიდი ბადე ×3', quick: 'სწრაფი ხელები', magnet: 'მაგნიტი', firework: 'ფეიერვერკი!' };
const POWER_COLOR: Record<BubbleKind, string> = { big: '#7fe0ff', quick: '#ffe14d', magnet: '#ff7a96', firework: '#d3a3ff' };
const FISH_COLOR: Record<FishKind, string> = { sprat: '#d6efff', red: '#ff8a6a', trout: '#a6e69a', carp: '#f5be62', golden: '#ffd24a', catfish: '#c4ccd6' };
const BUFFER_MS = 170;

export class Stage {
  readonly run: Run;
  readonly fx = new Fx();
  readonly casts: Cast[] = [];
  private nets: NetAnim[] = [];
  /** When each caught thing leaves the water on the screen (its net closes then, not when it was thrown). */
  private goneAt = new Map<number, number>();
  private swimmers: Swimmer[];
  private bubblesList: ReturnType<typeof buildSchedule>['bubbles'];
  private w = 360; private h = 640; private dpr = 1;
  private pending: { x: number; y: number; at: number } | null = null;
  private autoAt = 0;
  /** The throws still to be made on this stage, in order: given at the start, and fed as they arrive. */
  private queue: Cast[];
  private lastFed = -1;
  private lastFrame = 0;
  private time = 0;
  private shown = 0;
  private shownCombo = 0;
  private shownMult = 1;
  private displayScore = 0;
  private armShake = 0;
  private lastTick = -99;
  private lastHud = 0;
  private stunned = 0;
  private hourAnnounced = false;
  private countdown = -1;
  private endedAt = 0;
  private ended = false;
  private comboPulse = 0;
  private scorePulse = 0;
  private bigLeft = 0;
  private lastPos: { x: number; y: number } | null = null;
  private killed = false;

  constructor(private o: StageOpts) {
    this.run = new Run(o.seed);
    this.fx.mute = o.role === 'demo';
    this.queue = o.autoCasts ? [...o.autoCasts] : [];
    this.lastFed = this.queue.length ? this.queue[this.queue.length - 1]!.t : -1;
    const sch = buildSchedule(o.seed);
    this.swimmers = sch.swimmers;
    this.bubblesList = sch.bubbles;
    for (const c of o.initialCasts ?? []) this.replay(c);
  }

  /** Throws made before this stage was drawn: counted, kept, and not shown flying. */
  private replay(c: Cast): void {
    const th = this.run.throwNet(c.t, c.x, c.y);
    if (!th) return;
    this.casts.push({ t: th.t, x: th.x, y: th.y });
    for (const e of th.events) if (e.type === 'catch' || e.type === 'junk' || e.type === 'bubble') this.goneAt.set(e.id, th.closeAt);
    this.shown = th.score; this.displayScore = th.score; this.shownCombo = th.combo; this.shownMult = multOf(th.combo);
    this.bigLeft = this.run.bigLeft;
  }

  destroy(): void { this.killed = true; }

  /** A throw made by the one being watched arrives: it is made on this lake when its moment comes (in order, once). */
  feed(c: Cast): void { if (c.t <= this.lastFed) return; this.lastFed = c.t; this.queue.push(c); }

  resize(w: number, h: number, dpr: number): void { this.w = Math.max(120, w); this.h = Math.max(160, h); this.dpr = dpr; }

  /** The part of the lake's width that can be seen, in lake units: [left, right]. */
  private visibleX(): [number, number] {
    const { s, lx } = this.layout();
    return [Math.max(0, -lx / s), Math.min(W, (this.w - lx) / s)];
  }

  /** Where the lake is on the screen, in CSS pixels. */
  private layout(): { s: number; lx: number; ly: number; hudH: number; footH: number } {
    // A demonstration is a picture behind a menu: no numbers, and the lake covers whatever it is given.
    if (this.o.role === 'demo') { const s = Math.max(this.w / W, this.h / H); return { s, lx: (this.w - W * s) / 2, ly: (this.h - H * s) / 2, hudH: 0, footH: 0 }; }
    const hudH = clamp(this.h * 0.105, 62, 84), footH = 50;
    const availH = this.h - hudH - footH;
    // The lake is as tall as the room allows: on a tall phone that is wider than the screen, and the two edges are
    // cut off (a tenth of it at most, on each side) — fish come in from there, and nothing is lost but the arrival.
    const fit = Math.min(this.w / W, availH / H);
    const fill = Math.min(availH / H, this.w / (W * 0.82));
    const s = Math.max(0.2, fit, fill);
    return { s, lx: (this.w - W * s) / 2, ly: hudH + (availH - H * s) / 2, hudH, footH };
  }

  // ── Taps ────────────────────────────────────────────────────────────────────

  /** A finger went down at (px, py) in CSS pixels, relative to the canvas. */
  pointerDown(px: number, py: number): void {
    if (this.o.role !== 'play' || this.ended) return;
    const { s, lx, ly } = this.layout();
    const x = (px - lx) / s, y = (py - ly) / s;
    if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return;
    const t = Math.round(this.o.clock());
    if (t < 0) return;
    this.o.audio?.unlock();
    this.tryThrow(t, clamp(x, 0, W), clamp(y, 0, H), true);
  }

  private tryThrow(t: number, x: number, y: number, fromFinger: boolean): void {
    if (t >= ROUND_MS - FLIGHT_MS) return;
    if (this.run.canThrow(t)) { this.makeThrow(t, x, y); return; }
    // The arm is not ready: a tap a moment too soon is kept and thrown the moment it is; one far too soon is told so.
    if (fromFinger && this.run.readyAt() - t <= BUFFER_MS) this.pending = { x, y, at: t };
    else if (fromFinger) this.armShake = 0.28;
  }

  private makeThrow(t: number, x: number, y: number): void {
    const th = this.run.throwNet(t, x, y);
    if (!th) return;
    const cast = { t: th.t, x: th.x, y: th.y };
    this.casts.push(cast);
    this.nets.push({ th, closed: false });
    this.lastPos = { x: th.x, y: th.y };
    this.o.audio?.throwNet();
    this.o.onCast?.(cast);
  }

  // ── Time ────────────────────────────────────────────────────────────────────

  /** Everything that happens as the clock moves on: buffered throws, nets that close, the golden hour, the end. */
  private advance(t: number, dt: number): void {
    // somebody else's throws (a demonstration, or a player being watched), at their moments: the ones that are old by now are
    // counted without being shown flying
    if (this.o.role !== 'play') {
      const list = this.queue;
      while (this.autoAt < list.length && list[this.autoAt]!.t <= t) { const c = list[this.autoAt++]!; if (c.t > t - 400) this.makeThrow(c.t, c.x, c.y); else this.replay(c); }
    }
    if (this.pending) {
      if (t - this.pending.at > BUFFER_MS + 120) this.pending = null;
      else if (this.run.canThrow(t)) { const p = this.pending; this.pending = null; this.makeThrow(t, p.x, p.y); }
    }
    for (const n of this.nets) {
      if (!n.closed && t >= n.th.closeAt) { n.closed = true; this.close(n.th); }
    }
    this.nets = this.nets.filter(n => !n.closed || t - n.th.closeAt < 900);

    if (t >= ROUND_MS - LAST_MS && !this.hourAnnounced) {
      this.hourAnnounced = true;
      this.fx.float(W / 2, 250, 'ოქროს საათი! ×2', '#ffd24a', 40, 2.2);
      this.fx.confetti(W / 2, 330, 36);
      this.fx.blink('#ffd24a', 0.35);
      this.o.audio?.goldenHour();
    }
    if (this.o.role === 'play') {
      const left = Math.ceil((ROUND_MS - t) / 1000);
      if (left <= 5 && left >= 1 && left !== this.lastTick && t < ROUND_MS) { this.lastTick = left; this.o.audio?.tick(left === 1); }
      this.o.audio?.setMood(clamp(this.run.combo / 25, 0, 1), goldenHour(t));
    }
    if (t >= ROUND_MS && !this.ended) {
      this.ended = true; this.endedAt = t;
      this.o.audio?.end();
      this.fx.blink('#ffffff', 0.5);
    }
    this.fx.update(dt);
    this.armShake = Math.max(0, this.armShake - dt);
    this.comboPulse = Math.max(0, this.comboPulse - dt * 3);
    this.scorePulse = Math.max(0, this.scorePulse - dt * 4);
    this.displayScore += (this.shown - this.displayScore) * Math.min(1, dt * 9);
    if (Math.abs(this.shown - this.displayScore) < 0.6) this.displayScore = this.shown;
  }

  /** A net has closed: what it took is shown to be taken, and what it came to is added to the score on the screen. */
  private close(th: Throw): void {
    const a = this.o.audio;
    const quiet = this.o.role === 'demo';
    this.fx.splash(th.x, th.y, th.r, 14);
    this.fx.keepIn = this.visibleX();
    let any = false;
    let n = 0;
    for (const e of th.events) {
      switch (e.type) {
        case 'catch': {
          any = true; n++;
          this.goneAt.set(e.id, th.closeAt);
          const k = e.kind as FishKind;
          this.fx.pop(e.x, e.y, FISH_COLOR[k], k === 'golden' ? 22 : k === 'catfish' ? 26 : 10, k === 'golden' || k === 'catfish');
          if (k === 'golden') { this.fx.ring(e.x, e.y, 10, 90, 'rgba(255,225,110,.9)', 0.6, 4); this.fx.bump(4); }
          if (k === 'catfish') { this.fx.bump(10); this.fx.confetti(e.x, e.y, 30); }
          const big = k === 'golden' || k === 'catfish' || e.pts >= 150;
          this.fx.float(e.x, e.y - 16, `+${e.pts}`, e.golden ? '#ffb02e' : e.mult >= 2 ? '#ffe14d' : '#ffffff', big ? 30 : e.pts >= 40 ? 24 : 20, big ? 1.2 : 0.9);
          if (!quiet) { if (k === 'golden') a?.golden(); else if (k === 'catfish') a?.catfish(); }
          break;
        }
        case 'wound':
          this.fx.float(e.x, e.y - 24, 'კიდევ ერთი!', '#ff6b81', 28, 1.3);
          this.fx.ring(e.x, e.y, 20, 120, 'rgba(255,80,110,.9)', 0.5, 4); this.fx.bump(6);
          if (!quiet) a?.wound();
          break;
        case 'junk':
          this.goneAt.set(e.id, th.closeAt);
          this.fx.pop(e.x, e.y, '#8c8c8c', 8);
          this.fx.float(e.x, e.y - 12, e.pts ? `${e.pts}` : '😵', '#ff5d6c', 24, 1);
          this.fx.bump(5);
          if (!quiet) { if (e.kind === 'puffer') a?.puffer(); else a?.junk(); }
          break;
        case 'stun':
          this.stunned = e.until;
          this.fx.float(th.x, th.y - 34, 'ბადე დაპატარავდა!', '#ffb02e', 24, 1.5);
          this.fx.blink('#ffb02e', 0.25);
          break;
        case 'bubble': {
          this.goneAt.set(e.id, th.closeAt);
          this.fx.pop(e.x, e.y, POWER_COLOR[e.kind], 18, true);
          this.fx.ring(e.x, e.y, 12, 80, POWER_COLOR[e.kind], 0.55, 4);
          this.fx.float(e.x, e.y - 22, POWER_NAME[e.kind], POWER_COLOR[e.kind], 24, 1.5);
          if (!quiet) a?.power();
          break;
        }
        case 'multi':
          this.fx.float(th.x, th.y + 30, `ჯგუფი ×${e.n}  +${e.bonus}`, '#7dffb0', 22, 1.2);
          break;
        case 'combo':
          if (e.broke) { this.fx.float(W / 2, 150, 'კომბო გაწყდა', '#cfd8e6', 22, 1); if (!quiet) a?.comboBreak(); }
          else { this.fx.float(W / 2, 140, `×${e.mult}  კომბო!`, '#ffe14d', 38, 1.3); this.fx.ring(W / 2, 140, 20, 150, 'rgba(255,225,77,.85)', 0.5, 4); this.comboPulse = 1; if (!quiet) a?.comboUp(e.mult); }
          break;
        case 'firework':
          this.fx.confetti(e.x, e.y, 70, 360); this.fx.ring(e.x, e.y, 20, e.r, 'rgba(211,163,255,.9)', 0.7, 6); this.fx.blink('#ffffff', 0.5); this.fx.bump(8);
          if (!quiet) a?.firework();
          break;
        case 'miss':
          if (!quiet) a?.splash();
          break;
        default: break;
      }
    }
    if (any && !quiet) a?.catchFish(th.combo, n);
    if (!any && !th.events.some(e => e.type !== 'throw' && e.type !== 'miss' && e.type !== 'combo')) this.fx.bubbles(th.x, th.y, 4);
    if (th.gained !== 0 || th.score !== this.shown) this.scorePulse = 1;
    this.shown = th.score; this.shownCombo = th.combo; this.shownMult = multOf(th.combo);
    this.bigLeft = this.run.bigLeft;
  }

  // ── The picture ─────────────────────────────────────────────────────────────

  /** One frame. `now` is the clock, in ms since t = 0. Returns whether the round is still going. */
  frame(c: Ctx, nowMs: number): boolean {
    if (this.killed) return false;
    const t = nowMs;
    const dt = this.lastFrame ? clamp((performance.now() - this.lastFrame) / 1000, 0, 0.05) : 0.016;
    this.lastFrame = performance.now();
    this.time += dt;
    // The count-down before the round: 3, 2, 1, go.
    const secsToStart = Math.ceil(-t / 1000);
    if (t < 0 && secsToStart <= 3 && secsToStart !== this.countdown && this.o.role === 'play') { this.countdown = secsToStart; this.o.audio?.beep(); }
    if (t >= 0 && this.countdown !== 0 && this.o.role === 'play' && this.countdown > -1) { this.countdown = 0; this.o.audio?.go(); }
    if (t >= 0) this.advance(t, dt); else this.fx.update(dt);

    const { s, lx, ly, hudH, footH } = this.layout();
    const hourK = t >= ROUND_MS - LAST_MS ? ease(clamp((t - (ROUND_MS - LAST_MS)) / 1500, 0, 1)) : 0;

    c.save();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // beyond the lake: deep water, so a wide screen is not a white one
    c.fillStyle = '#0a3568'; c.fillRect(0, 0, this.w, this.h);

    // the lake
    c.save();
    roundRect(c, lx, ly, W * s, H * s, 16 * s); c.clip();
    const sh = this.fx.shake;
    c.translate(lx + (sh ? (Math.random() - 0.5) * sh * s : 0), ly + (sh ? (Math.random() - 0.5) * sh * s : 0));
    c.scale(s, s);
    drawLake(c, W, H, this.time, hourK);
    this.drawSwimmers(c, Math.max(0, t));
    this.drawNets(c, t);
    this.fx.draw(c);
    if (this.fx.flash > 0) { c.globalAlpha = this.fx.flash; c.fillStyle = this.fx.flashColor; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    // the edges darken a little, so that the middle is the place to look at
    const vg = c.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.78);
    vg.addColorStop(0, 'rgba(0,20,60,0)'); vg.addColorStop(1, 'rgba(0,20,60,.28)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    c.restore();
    // the frame round it (when the sides are cut off there is no frame to see there)
    c.save();
    roundRect(c, lx, ly, W * s, H * s, 16 * s);
    c.lineWidth = 3; c.strokeStyle = hourK > 0 ? `rgba(255,${Math.round(lerp(255, 200, hourK))},${Math.round(lerp(255, 80, hourK))},.95)` : 'rgba(255,255,255,.55)'; if (this.o.role !== 'demo') c.stroke();
    c.restore();

    if (this.o.role !== 'demo') { this.drawHud(c, t, hudH, hourK); this.drawFoot(c, t, this.h - footH, footH); }
    if (t < 0 && this.o.role !== 'demo') this.drawCountdown(c, t);
    if (this.ended && this.o.role !== 'demo') this.drawEnd(c, t);
    c.restore();

    // a few numbers for the screen around, a few times a second
    if (this.o.onHud && performance.now() - this.lastHud > 140) {
      this.lastHud = performance.now();
      this.o.onHud({
        score: this.shown, combo: this.shownCombo, mult: this.shownMult, bestCombo: this.run.bestCombo, throws: this.run.throws, hits: this.run.hits,
        left: Math.max(0, Math.ceil((ROUND_MS - t) / 1000)), hour: goldenHour(t), ready: this.run.canThrow(t), t,
      });
    }
    if (this.ended && t - this.endedAt > 1500) {
      this.o.onEnd?.({ casts: this.casts.slice(), tally: this.run.tally() });
      this.killed = true;
      return false;
    }
    return true;
  }

  private drawSwimmers(c: Ctx, t: number): void {
    const woundOf = (id: number): number => { const w = this.run.wounded.get(id); return w !== undefined && t >= w && t < w + WOUND_MS ? (w + WOUND_MS - t) / WOUND_MS : 0; };
    for (const sw of this.swimmers) {
      if (sw.t0 > t) break;
      if (sw.t1 < t) continue;
      const gone = this.goneAt.get(sw.id);
      if (gone !== undefined && t >= gone) continue;
      const p = posOf(sw, t);
      if (!p || p.x < -90 || p.x > W + 90) continue;
      const ahead = sw.path ? posOf(sw, t + 80) : null;
      const dir = headingOf(sw, p, ahead);
      const d = KINDS[sw.kind];
      // fading in at the surface, so nothing pops into being
      const fade = clamp((t - sw.t0) / 250, 0, 1);
      if (d.good) {
        const wnd = sw.kind === 'catfish' ? woundOf(sw.id) : 0;
        drawFish(c, sw.kind as FishKind, p.x, p.y, dir, this.time + sw.id, { wound: wnd, alpha: fade });
        if (wnd > 0) { c.save(); c.strokeStyle = '#ff6b81'; c.lineWidth = 4; c.beginPath(); c.arc(p.x, p.y, 84, -Math.PI / 2, -Math.PI / 2 + TAU * wnd); c.stroke(); c.restore(); }
      } else {
        drawJunk(c, sw.kind as 'boot' | 'can' | 'duck' | 'puffer', p.x, p.y, dir, this.time + sw.id, { alpha: fade });
      }
    }
    for (const b of this.bubblesList) {
      if (b.t0 > t) break;
      if (b.t1 < t) continue;
      const gone = this.goneAt.get(b.id);
      if (gone !== undefined && t >= gone) continue;
      const p = bubbleAt(b, t);
      if (p && p.y < H + 30) drawBubble(c, b.kind, p.x, p.y, this.time);
    }
  }

  private drawNets(c: Ctx, t: number): void {
    for (const n of this.nets) {
      const th = n.th;
      const k = (t - th.t) / FLIGHT_MS;
      if (k < 1) {
        // in the air: it leaves the bottom of the lake in an arc, spreads as it goes, and lands where the ring is
        const e = ease(clamp(k, 0, 1));
        const sx = W / 2 + (th.x - W / 2) * 0.35, sy = H + 30;
        const cx = lerp(sx, th.x, 0.5), cy = Math.min(sy, th.y) - 120;
        const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * th.x;
        const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * th.y;
        drawRing(c, th.x, th.y, th.r, 'rgba(255,255,255,.85)', this.time);
        drawNet(c, x, y, th.r, e, 0, e * 2.4);
      } else {
        // on the water: it is hauled in and fades
        const q = clamp((t - th.closeAt) / 650, 0, 1);
        const closed = ease(clamp(q * 1.6, 0, 1));
        drawNet(c, th.x, th.y, th.r, 1, closed, 2.4 + q * 0.6, 1 - Math.max(0, q - 0.45) / 0.55);
      }
    }
  }

  private drawHud(c: Ctx, t: number, hudH: number, hourK: number): void {
    const w = this.w;
    // a bar under the numbers, so that they are readable over anything
    const g = c.createLinearGradient(0, 0, 0, hudH);
    g.addColorStop(0, 'rgba(6,28,70,.92)'); g.addColorStop(1, 'rgba(6,28,70,.55)');
    c.fillStyle = g; c.fillRect(0, 0, w, hudH);
    c.textBaseline = 'alphabetic';
    // the score, left
    c.fillStyle = 'rgba(255,255,255,.7)'; c.font = `700 11px ${FONT}`; c.textAlign = 'left';
    c.fillText('ქულა', 14, 18);
    const pulse = 1 + this.scorePulse * 0.14;
    c.save(); c.translate(14, hudH * 0.62); c.scale(pulse, pulse);
    c.font = `800 ${Math.round(clamp(hudH * 0.5, 30, 42))}px ${FONT}`;
    c.lineWidth = 4; c.strokeStyle = INK; c.lineJoin = 'round';
    const txt = Math.round(this.displayScore).toLocaleString('en-US');
    c.strokeText(txt, 0, 0); c.fillStyle = hourK > 0.5 ? '#ffd24a' : '#ffffff'; c.fillText(txt, 0, 0);
    c.restore();
    // a rival's score under it: who is to be caught, or who is catching
    const gs = this.o.ghosts ?? [];
    if (gs.length) {
      let y = hudH - 6;
      c.font = `700 11.5px ${FONT}`;
      for (const gh of gs.slice(0, 2)) {
        const gsc = ghostScoreAt(gh, t);
        const ahead = gsc > this.shown;
        c.fillStyle = ahead ? '#ff9aa6' : '#9dffc0';
        c.fillText(`${gh.name}  ${gsc.toLocaleString('en-US')}`, 14, y);
        y -= 13;
      }
    }
    // the time, in the middle
    const left = clamp((ROUND_MS - t) / 1000, 0, ROUND_MS / 1000);
    const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    const low = left <= 10 && t >= 0;
    const tp = low ? 1 + Math.max(0, Math.sin(this.time * 10)) * 0.12 : 1;
    c.save(); c.translate(w * 0.5 + (gs.length ? 14 : 0), hudH * 0.58); c.scale(tp, tp);
    c.textAlign = 'center'; c.font = `800 ${Math.round(clamp(hudH * 0.44, 26, 36))}px ${FONT}`;
    c.lineWidth = 4; c.strokeStyle = INK; c.lineJoin = 'round';
    const ts = `${mm}:${String(ss).padStart(2, '0')}`;
    c.strokeText(ts, 0, 0); c.fillStyle = low ? '#ff6b6b' : hourK > 0 ? '#ffd24a' : '#ffffff'; c.fillText(ts, 0, 0);
    c.restore();
    if (hourK > 0 && t < ROUND_MS) { c.textAlign = 'center'; c.fillStyle = '#ffd24a'; c.font = `800 11px ${FONT}`; c.fillText('ოქროს საათი ×2', w * 0.5 + (gs.length ? 14 : 0), 15); }

    // the combo, right: the multiplier in a flame, the chain under it, and a ring that fills to the next
    const cx = w - 40, cy = hudH * 0.5;
    const mult = this.shownMult, combo = this.shownCombo;
    const heat = clamp((mult - 1) / 4, 0, 1);
    if (combo > 0) {
      const fl = 1 + this.comboPulse * 0.25;
      c.save(); c.translate(cx, cy + 2); c.scale(fl, fl);
      const fg = c.createRadialGradient(0, 4, 3, 0, 4, 30);
      fg.addColorStop(0, `rgba(255,${Math.round(lerp(220, 90, heat))},60,.95)`); fg.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = fg; c.beginPath(); c.arc(0, 4, 30, 0, TAU); c.fill();
      c.restore();
    }
    c.save(); c.translate(cx, cy); c.scale(1 + this.comboPulse * 0.2, 1 + this.comboPulse * 0.2);
    c.beginPath(); c.arc(0, 0, 21, 0, TAU); c.fillStyle = combo > 0 ? `rgb(${Math.round(lerp(40, 200, heat))},${Math.round(lerp(60, 50, heat))},${Math.round(lerp(120, 40, heat))})` : 'rgba(10,30,70,.85)'; c.fill();
    c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    const into = mult >= 5 ? 1 : (combo % 5) / 5;
    c.beginPath(); c.arc(0, 0, 21, -Math.PI / 2, -Math.PI / 2 + TAU * into); c.lineWidth = 4; c.strokeStyle = '#ffe14d'; c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 19px ${FONT}`; c.fillStyle = '#fff';
    c.fillText(`×${mult}`, 0, 1);
    c.restore();
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `700 11px ${FONT}`; c.fillStyle = combo > 0 ? '#ffe14d' : 'rgba(255,255,255,.55)';
    c.fillText(combo > 0 ? `${combo} ზედიზედ` : 'კომბო', cx, hudH - 6);
  }

  private drawFoot(c: Ctx, t: number, y0: number, h: number): void {
    const w = this.w;
    c.fillStyle = 'rgba(6,28,70,.88)'; c.fillRect(0, y0, w, h);
    c.textBaseline = 'middle';
    // the arm: a bar that fills while it is coming back, and goes green when it is ready
    const ready = this.run.canThrow(Math.max(0, t));
    const span = this.run.readyAt() - this.run.lastT;
    const prog = this.run.lastT < -1e8 ? 1 : clamp((t - this.run.lastT) / Math.max(1, span), 0, 1);
    const bw = Math.min(150, w * 0.36), bx = 14, by = y0 + h / 2;
    const shake = this.armShake > 0 ? Math.sin(this.armShake * 80) * 3 : 0;
    c.save(); c.translate(shake, 0);
    c.fillStyle = 'rgba(255,255,255,.14)'; roundRect(c, bx, by - 7, bw, 14, 7); c.fill();
    c.fillStyle = ready ? '#3ddc84' : this.armShake > 0 ? '#ff5d6c' : '#ffd24a'; roundRect(c, bx, by - 7, Math.max(8, bw * prog), 14, 7); c.fill();
    c.lineWidth = 2; c.strokeStyle = INK; roundRect(c, bx, by - 7, bw, 14, 7); c.stroke();
    c.restore();
    c.textAlign = 'left'; c.font = `700 11px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.75)';
    c.fillText(ready ? 'ხელი მზადაა' : 'ბადე ბრუნდება…', bx + bw + 8, by);

    // the powers in force
    const chips: Array<{ kind: BubbleKind | 'stun'; text: string }> = [];
    if (this.bigLeft > 0) chips.push({ kind: 'big', text: `×${this.bigLeft}` });
    if (t < this.run.quickUntil) chips.push({ kind: 'quick', text: `${Math.max(0, (this.run.quickUntil - t) / 1000).toFixed(1)}` });
    if (t < this.run.magnetUntil) chips.push({ kind: 'magnet', text: `${Math.max(0, (this.run.magnetUntil - t) / 1000).toFixed(1)}` });
    if (t < this.stunned && t < this.run.stunUntil) chips.push({ kind: 'stun', text: `${Math.max(0, (this.run.stunUntil - t) / 1000).toFixed(1)}` });
    let x = w - 10;
    c.textAlign = 'right';
    for (const ch of chips.reverse()) {
      const tw = 40;
      x -= tw + 6;
      if (ch.kind === 'stun') { c.fillStyle = '#f6c23e'; c.beginPath(); c.arc(x + 11, by, 11, 0, TAU); c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); c.fillStyle = INK; c.font = `800 12px ${FONT}`; c.textAlign = 'center'; c.fillText('!', x + 11, by + 1); }
      else drawBubbleIcon(c, ch.kind, x + 11, by, 11);
      c.textAlign = 'left'; c.font = `800 13px ${FONT}`; c.fillStyle = '#fff'; c.fillText(ch.text, x + 26, by + 1);
    }
  }

  private drawCountdown(c: Ctx, t: number): void {
    const secs = Math.ceil(-t / 1000);
    const k = 1 - ((-t / 1000) % 1 || 1);
    c.save();
    c.fillStyle = 'rgba(4,20,56,.35)'; c.fillRect(0, 0, this.w, this.h);
    c.translate(this.w / 2, this.h * 0.45); c.scale(1.4 - k * 0.4, 1.4 - k * 0.4);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 ${Math.round(clamp(this.w * 0.42, 90, 190))}px ${FONT}`;
    c.lineWidth = 12; c.strokeStyle = INK; c.lineJoin = 'round';
    const txt = secs > 3 ? 'მზად!' : String(secs);
    c.globalAlpha = secs > 3 ? 1 : 1 - k * 0.5;
    c.strokeText(txt, 0, 0); c.fillStyle = '#ffd24a'; c.fillText(txt, 0, 0);
    c.restore();
  }

  private drawEnd(c: Ctx, t: number): void {
    const k = clamp((t - this.endedAt) / 400, 0, 1);
    c.save();
    c.fillStyle = `rgba(4,20,56,${0.4 * k})`; c.fillRect(0, 0, this.w, this.h);
    c.translate(this.w / 2, this.h * 0.45); c.scale(0.6 + 0.4 * ease(k), 0.6 + 0.4 * ease(k));
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = k;
    c.font = `800 ${Math.round(clamp(this.w * 0.26, 64, 120))}px ${FONT}`;
    c.lineWidth = 10; c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText('დრო!', 0, 0); c.fillStyle = '#ffffff'; c.fillText('დრო!', 0, 0);
    c.restore();
  }
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + rr, y); c.arcTo(x + w, y, x + w, y + h, rr); c.arcTo(x + w, y + h, x, y + h, rr); c.arcTo(x, y + h, x, y, rr); c.arcTo(x, y, x + w, y, rr); c.closePath();
}

export type { DerbyEvent };
export { BIG_THROWS };
