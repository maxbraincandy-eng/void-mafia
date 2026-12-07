/**
 * ბალისტიქსი — the arena, the balls and the four riders, drawn sixty times a second on a canvas.
 *
 * The stage owns no rules and no network. It is given something that can say what is in the arena at a moment (a
 * `Source`: the pipe to the server, or a world playing on the phone itself), and it draws that: a neon-lit square floor
 * seen a little from above, a goal in the middle of each side, the riders on their mounts riding bumpers along the goal
 * lines with their names above their heads, chrome balls with their fiery trails, and all the sparks of what happens
 * (it is told what happened, and when, by the same source).
 *
 * The picture is turned so that the guard it belongs to is always at the bottom (a watcher sees the first seat there).
 * The world is flat, x to the right and y down; it is drawn tilted (this.tilt as high as it is wide), and what is lower on the
 * screen is nearer and is drawn later.
 */

import {
  HALF, GOAL_HALF, CORNER, BALL_R, PAD_DEPTH, PAD_THICK, PINS, SIDES, TRICKS, FOG_R, FOG_DEPTH, MAGNET_R, SLAM_R, CHAR_NAMES, SHOT_CD, toWorld,
  type Ball, type BxEvent, type CharId, type Paddle, type Phase,
} from './bxCore';
import type { View } from './bxPipe';
import type { BxAudio } from './bxAudio';
import { riderSprite } from '../ice/iceArt';

export const TILT = 0.86;
const TAU = Math.PI * 2;
const FONT = '"Noto Sans Georgian", "BPG Nino Mtavruli", system-ui, -apple-system, "Segoe UI", sans-serif';
export const TEAM_COLOR = ['#4aa3ff', '#ff6a5a', '#ffd24a', '#5fd16b'];
const CHAR_COLOR: Record<CharId, string> = { sensei: '#7fc4ff', yavela: '#ffd24a', mazana: '#ff8a7a', toko: '#6fe3c7' };

/** What the stage draws: the arena at a moment. */
export interface Source { view(now: number): View | null }

export interface StageSeat { char: CharId; team: number; nickname: string }

/** What the screen around the canvas shows, and is told a few times a second. */
export interface HudInfo {
  phase: Phase;
  phaseT: number;
  sudden: boolean;
  target: number;
  scores: number[];
  combo: number[];
  /** This phone's rider: the shot and the trick, how long until they are back, and how long the trick has left. */
  shotCd: number; swing: number;
  abilCd: number; abilT: number;
  /** By seat: still guarding. */
  alive: boolean[];
  balls: number;
}

export interface StageOpts {
  source: Source;
  seats: () => readonly StageSeat[];
  mySeat: () => number;
  audio: BxAudio | null;
  role: 'play' | 'watch' | 'demo';
  subscribe: (fn: (events: BxEvent[]) => void) => () => void;
  onHud?: (h: HudInfo) => void;
  /** Two sides: the names take their side's colour. */
  duo?: () => boolean;
  /** Which seat's side is at the bottom of the picture, when it is not the phone's own (two on one phone). */
  viewSeat?: () => number;
}

type PKind = 'spark' | 'ring' | 'fire' | 'smoke' | 'confetti' | 'burst' | 'star';
interface P { k: PKind; x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; size: number; color: string; rot: number; vr: number }
interface Popup { x: number; y: number; text: string; color: string; at: number; dur: number; size: number }
interface Banner { text: string; sub?: string; color: string; at: number; dur: number }

const hash = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class Stage {
  private W = 0; private H = 0; private dpr = 1;
  private s = 1; private cx = 0; private cy = 0;
  /** How flat the arena is drawn: a tall phone has room for it to be nearly square. */
  private tilt = 0.86;
  private bg: CanvasGradient | null = null;
  private parts: P[] = [];
  private popups: Popup[] = [];
  private banners: Banner[] = [];
  private shake = 0;
  private flash = 0;
  private flashColor = '#fff';
  private lastNow = 0;
  private lastCount = -1;
  private lastRound = -1;
  private hudAt = 0;
  private lastView: View | null = null;
  private off: (() => void) | null = null;
  private side = 0;
  private squash: number[] = [];
  private shockAt: Array<{ at: number; kind: CharId }> = [];
  private trailAt = new Map<number, number>();
  private goalFlash: number[] = [0, 0, 0, 0];

  constructor(private readonly o: StageOpts) { this.off = o.subscribe(ev => this.onEvents(ev)); }

  destroy(): void { this.off?.(); this.off = null; }

  resize(w: number, h: number, dpr: number): void {
    this.W = w; this.H = h; this.dpr = dpr;
    // the arena fills the width, as far as the height lets it; on a tall screen it is drawn nearly square, on a wide one it lies back
    this.tilt = Math.max(0.74, Math.min(0.98, (h * 0.8) / (w * 0.97)));
    this.s = Math.min(w * 0.88 / (HALF * 2 + 70), h * 0.9 / ((HALF * 2 + 70) * this.tilt + 60));
    this.cx = w / 2; this.cy = h * 0.5;
    this.bg = null;
  }

  // ── Where things are on the screen ──────────────────────────────────────────

  /** The world, turned so that the viewer's side is at the bottom. */
  private rot(x: number, y: number): { X: number; Y: number } {
    switch (this.side) {
      case 1: return { X: -x, Y: -y };
      case 2: return { X: y, Y: -x };
      case 3: return { X: -y, Y: x };
      default: return { X: x, Y: y };
    }
  }
  private px(x: number, y: number): { x: number; y: number } {
    const r = this.rot(x, y);
    return { x: this.cx + r.X * this.s, y: this.cy + r.Y * this.s * this.tilt };
  }
  private pxs(wx: number, wy: number, up = 0): { x: number; y: number } { const p = this.px(wx, wy); return { x: p.x, y: p.y - up * this.s }; }

  // ── News ────────────────────────────────────────────────────────────────────

  private onEvents(events: BxEvent[]): void {
    const a = this.o.audio, me = this.o.mySeat();
    const seats = this.o.seats();
    const now = Date.now();
    const duo = this.o.duo?.() ?? false;
    for (const e of events) {
      switch (e.k) {
        case 'count': a?.beep(); break;
        case 'go': this.banners.push({ text: 'დავიწყოთ!', color: '#ffd24a', at: now, dur: 900 }); a?.go(); break;
        case 'serve': a?.serve(); break;
        case 'hit': {
          a?.hit(e.v, e.power);
          const p = this.px(e.x, e.y);
          this.burst(p.x, p.y, e.power ? 900 : e.v, e.power ? '#ffd27a' : '#e8f7ff');
          this.squash[e.i] = e.power ? 1 : 0.6;
          if (e.power) { this.shake = Math.max(this.shake, 6); this.ring(p.x, p.y, '#ffb02e', 60); }
          if (e.i === me && e.power) this.vibrate(20);
          break;
        }
        case 'shot': if (e.i !== me) a?.shot(); break;
        case 'wall': a?.wall(e.v); if (e.v > 300) { const p = this.px(e.x, e.y); this.spark(p.x, p.y, '#9fe0ff', 4); } break;
        case 'pin': { a?.pin(); const p = this.px(e.x, e.y); this.ring(p.x, p.y, '#ff7ad9', 34); this.spark(p.x, p.y, '#ffb7ee', 6); break; }
        case 'clash': a?.clash(); break;
        case 'trick': {
          if (e.i !== me) a?.trick(e.char);
          this.shockAt[e.i] = { at: now, kind: e.char };
          const pad = this.lastView?.paddles[e.i];
          if (pad) { const w = toWorld(pad.side, pad.u, PAD_DEPTH); const p = this.px(w.x, w.y); this.ring(p.x, p.y, CHAR_COLOR[e.char], e.char === 'mazana' ? SLAM_R * this.s : 70); if (e.char === 'mazana') { this.shake = Math.max(this.shake, 9); this.spark(p.x, p.y, '#ffd0c0', 14); } }
          break;
        }
        case 'goal': {
          const mine = me >= 0 && seats[me]?.team === e.team;
          a?.goal(mine, e.pts);
          const p = this.px(e.x, e.y);
          this.explosion(p.x, p.y, e.pts > 1 ? 1.4 : 1);
          this.shake = Math.max(this.shake, 14); this.flash = 0.42; this.flashColor = '#ffe9a8';
          this.goalFlash[e.g] = now;
          const who = seats[e.i];
          const name = who ? (who.nickname || CHAR_NAMES[who.char]) : '';
          const teamText = duo ? ` · ${e.team === 0 ? 'ლურჯი' : 'წითელი'}` : '';
          this.banners.push({ text: e.combo >= 3 ? `გოლი! ×2 კომბო 🔥` : 'გოლი!', sub: `${name}${teamText} +${e.pts}`, color: e.combo >= 3 ? '#ff9f1c' : '#ffd24a', at: now, dur: 1700 });
          if (mine) this.vibrate([30, 30, 60]);
          break;
        }
        case 'own': {
          a?.own();
          const p = this.px(e.x, e.y);
          this.explosion(p.x, p.y, 0.6);
          this.shake = Math.max(this.shake, 8);
          this.goalFlash[e.g] = now;
          const who = seats[e.i];
          this.banners.push({ text: 'ჩემი ბურთები! 🙈', sub: `${who ? (who.nickname || CHAR_NAMES[who.char]) : ''} — თავის კარში · −1`, color: '#ff8a7a', at: now, dur: 1900 });
          break;
        }
        case 'lost': { a?.lost(); const p = this.px(e.x, e.y); this.ring(p.x, p.y, '#cfe8ff', 40); this.goalFlash[e.g] = now; break; }
        case 'sudden': a?.sudden(); a?.setHurry(true); this.banners.push({ text: 'ფრე — ოქროს გოლი!', sub: 'შემდეგი გოლი წყვეტს', color: '#ff7a6a', at: now, dur: 2600 }); break;
        case 'win': {
          const mine = me >= 0 && seats[me]?.team === e.team;
          a?.win(mine);
          const names = seats.filter(s => s.team === e.team).map(s => s.nickname || CHAR_NAMES[s.char]);
          this.banners.push({ text: `🏆 ${names.join(' & ')}`, sub: names.length > 1 ? 'გუნდი იმარჯვებს!' : 'იმარჯვებს!', color: '#ffd24a', at: now, dur: 3300 });
          this.confetti();
          break;
        }
      }
    }
  }

  private vibrate(p: number | number[]): void { try { if (this.o.role === 'play') navigator.vibrate?.(p); } catch { /* not everywhere */ } }

  // ── Particles ───────────────────────────────────────────────────────────────

  private add(p: Partial<P> & Pick<P, 'k' | 'x' | 'y'>): void {
    if (this.parts.length > 300) this.parts.shift();
    this.parts.push({ vx: 0, vy: 0, g: 0, life: 0, max: 0.8, size: 4, color: '#fff', rot: 0, vr: 0, ...p });
  }
  private burst(x: number, y: number, v: number, color = '#fff6c0'): void {
    const n = 4 + Math.min(8, Math.round(v / 110));
    this.add({ k: 'burst', x, y, max: 0.25, size: 10 + Math.min(18, v / 40), color });
    this.spark(x, y, color, n);
  }
  private spark(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = 60 + Math.random() * 150; this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, g: 200, max: 0.4 + Math.random() * 0.25, size: 2 + Math.random() * 2.4, color }); }
  }
  private ring(x: number, y: number, color: string, size: number): void { this.add({ k: 'ring', x, y, max: 0.5, size, color }); }
  private explosion(x: number, y: number, k = 1): void {
    this.add({ k: 'ring', x, y, max: 0.45, size: 110 * k, color: '#ffd27a' });
    this.add({ k: 'ring', x, y, max: 0.7, size: 160 * k, color: '#ff8a4a' });
    for (let i = 0; i < 26 * k; i++) { const a = Math.random() * TAU, sp = 60 + Math.random() * 260; this.add({ k: 'fire', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, g: -40, max: 0.5 + Math.random() * 0.5, size: 6 + Math.random() * 10, color: Math.random() < 0.5 ? '#ffb02e' : '#ff5d3a' }); }
    for (let i = 0; i < 12 * k; i++) { const a = Math.random() * TAU; this.add({ k: 'star', x, y, vx: Math.cos(a) * (90 + Math.random() * 160), vy: Math.sin(a) * (90 + Math.random() * 160) - 60, g: 300, max: 0.9, size: 5 + Math.random() * 5, color: '#fff3a0', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 }); }
    for (let i = 0; i < 8 * k; i++) this.add({ k: 'smoke', x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 50, vy: -30 - Math.random() * 60, max: 1.1, size: 10 + Math.random() * 14, color: '#2a2f46' });
  }
  private confetti(): void {
    for (let i = 0; i < 80; i++) this.add({ k: 'confetti', x: Math.random() * this.W, y: -10 - Math.random() * 80, vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140, g: 30, max: 2.6 + Math.random(), size: 4 + Math.random() * 4, color: ['#ffd24a', '#ff6a5a', '#4aa3ff', '#5fd16b', '#ff6fa3'][i % 5]!, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
  }

  // ── A frame ─────────────────────────────────────────────────────────────────

  frame(c: CanvasRenderingContext2D, now: number): boolean {
    const dt = Math.min(0.05, Math.max(0, (now - (this.lastNow || now)) / 1000));
    this.lastNow = now;
    const t = now / 1000;
    const W = this.W, H = this.H;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackdrop(c, t);
    const v = this.o.source.view(now);
    this.lastView = v;
    const me = this.o.mySeat();
    this.side = this.o.viewSeat ? this.o.viewSeat() : me >= 0 ? me : 0;
    if (!v) { this.drawArena(c, null, t); return true; }

    this.shake = Math.max(0, this.shake - dt * 32);
    c.save();
    if (this.shake > 0.2) c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    this.drawArena(c, v, t);

    const seats = this.o.seats();
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    for (const pin of PINS[v.arena]) items.push({ y: this.rot(pin.x, pin.y).Y, draw: () => this.drawPin(c, pin.x, pin.y, pin.r, pin.kick, t) });
    for (const b of v.balls) items.push({ y: this.rot(b.x, b.y).Y, draw: () => this.drawBall(c, b, v, seats, t) });
    v.paddles.forEach((p, i) => {
      if (p.gone) return;
      const seat = seats[i];
      if (!seat) return;
      const w = toWorld(p.side, p.u, PAD_DEPTH);
      items.push({ y: this.rot(w.x, w.y).Y, draw: () => this.drawGuard(c, p, i, seat, v, t, i === me) });
    });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    this.updateParticles(c, dt);
    this.drawPopups(c, Date.now());
    c.restore();

    this.drawBanners(c, v, now);
    if (this.flash > 0.01) { c.fillStyle = this.flashColor; c.globalAlpha = Math.min(0.55, this.flash); c.fillRect(0, 0, W, H); c.globalAlpha = 1; this.flash *= Math.pow(0.02, dt); }
    if (v.sudden) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,80,60,0)'); g.addColorStop(1, `rgba(255,70,50,${0.18 + Math.sin(t * 4) * 0.06})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    this.tell(v, now);
    return true;
  }

  private tell(v: View, now: number): void {
    const a = this.o.audio;
    if (v.rd !== this.lastRound) { this.lastRound = v.rd; this.lastCount = -1; this.banners = []; this.squash = []; a?.setHurry(false); }
    if (this.o.onHud && now - this.hudAt > 100) {
      this.hudAt = now;
      const me = this.o.mySeat();
      const mine = me >= 0 ? v.paddles[me] : undefined;
      this.o.onHud({
        phase: v.phase, phaseT: v.phaseT, sudden: v.sudden, target: v.target, scores: v.scores, combo: v.combo,
        shotCd: mine?.shotCd ?? 0, swing: mine?.swing ?? 0, abilCd: mine?.abilCd ?? 0, abilT: mine?.abilT ?? 0,
        alive: v.paddles.map(p => !p.gone), balls: v.balls.length + v.queue,
      });
    }
  }

  // ── The backdrop and the floor ──────────────────────────────────────────────

  private drawBackdrop(c: CanvasRenderingContext2D, t: number): void {
    const W = this.W, H = this.H;
    if (!this.bg) {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#080320'); g.addColorStop(0.5, '#120a3c'); g.addColorStop(1, '#06102e');
      this.bg = g;
    }
    c.fillStyle = this.bg; c.fillRect(0, 0, W, H);
    // a slow neon grid receding up the screen
    c.save();
    c.strokeStyle = 'rgba(120,90,255,0.13)'; c.lineWidth = 1;
    for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(W / 2 + i * W * 0.09, H * 0.05); c.lineTo(W / 2 + i * W * 0.22, H); c.stroke(); }
    for (let k = 0; k < 9; k++) { const f = ((k + (t * 0.25) % 1) / 9); const y = H * (0.05 + f * f * 0.95); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.restore();
    for (let i = 0; i < 40; i++) {
      const x = hash(i) * W, y = hash(i + 99) * H;
      c.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(t * 1.2 + i * 1.7));
      c.fillStyle = i % 3 ? '#9fb4ff' : '#ff9fe8'; c.fillRect(x, y, 1.6, 1.6);
    }
    c.globalAlpha = 1;
  }

  private outline(): Array<[number, number]> {
    const H = HALF, C = CORNER;
    return [[-H + C, -H], [H - C, -H], [H, -H + C], [H, H - C], [H - C, H], [-H + C, H], [-H, H - C], [-H, -H + C]];
  }

  private drawArena(c: CanvasRenderingContext2D, v: View | null, t: number): void {
    const s = this.s;
    const out = this.outline();
    const path = (dy = 0, grow = 0) => {
      c.beginPath();
      out.forEach(([x, y], i) => {
        const cx = Math.sign(x) * grow, cy = Math.sign(y) * grow;
        const p = this.px(x + cx, y + cy);
        if (i === 0) c.moveTo(p.x, p.y + dy); else c.lineTo(p.x, p.y + dy);
      });
      c.closePath();
    };
    // the thickness of the table, below the floor
    path(16 * s * 1.2, 14); c.fillStyle = '#0a0626'; c.fill();
    path(8 * s * 1.2, 14); c.fillStyle = '#1a1050'; c.fill();
    // the floor
    path(0, 0);
    const g = c.createRadialGradient(this.cx, this.cy, 20, this.cx, this.cy, HALF * s * 1.15);
    g.addColorStop(0, '#5d6f9a'); g.addColorStop(0.55, '#3e4c78'); g.addColorStop(1, '#2a3560');
    c.fillStyle = g; c.fill();
    // markings
    c.save(); path(0, 0); c.clip();
    c.strokeStyle = 'rgba(180,200,255,0.18)'; c.lineWidth = 2;
    const mid = this.px(0, 0);
    c.beginPath(); c.ellipse(mid.x, mid.y, 120 * s, 120 * s * this.tilt, 0, 0, TAU); c.stroke();
    c.beginPath(); c.ellipse(mid.x, mid.y, 40 * s, 40 * s * this.tilt, 0, 0, TAU); c.stroke();
    for (let i = -4; i <= 4; i++) {
      const a = this.px(i * 100, -HALF), b = this.px(i * 100, HALF);
      c.globalAlpha = 0.05; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      const a2 = this.px(-HALF, i * 100), b2 = this.px(HALF, i * 100);
      c.beginPath(); c.moveTo(a2.x, a2.y); c.lineTo(b2.x, b2.y); c.stroke();
    }
    c.globalAlpha = 1;
    // the chevrons that point from each goal to the middle, as on the real thing
    for (let sd = 0; sd < 4; sd++) {
      const guarded = !v || (v.paddles[sd] && !v.paddles[sd]!.gone);
      if (!guarded) continue;
      for (let k = 0; k < 3; k++) {
        const w = toWorld(sd, 0, 150 + k * 26);
        const n = SIDES[sd]!.n, tt = SIDES[sd]!.t;
        const p0 = this.px(w.x - tt[0] * 34 + n[0] * 16, w.y - tt[1] * 34 + n[1] * 16), p1 = this.px(w.x, w.y), p2 = this.px(w.x + tt[0] * 34 + n[0] * 16, w.y + tt[1] * 34 + n[1] * 16);
        c.strokeStyle = `rgba(255,255,255,${0.16 - k * 0.04})`; c.lineWidth = 4 * s * 1.4; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.lineTo(p2.x, p2.y); c.stroke();
      }
    }
    c.restore();

    // the rim: lit from within
    for (let i = 0; i < out.length; i++) {
      const a = out[i]!, b = out[(i + 1) % out.length]!;
      const pa = this.px(a[0], a[1]), pb = this.px(b[0], b[1]);
      c.strokeStyle = '#2a1d7a'; c.lineWidth = 12 * s; c.lineCap = 'round';
      c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke();
    }
    c.save();
    c.shadowColor = '#7a5cff'; c.shadowBlur = 14;
    for (let i = 0; i < out.length; i++) {
      const a = out[i]!, b = out[(i + 1) % out.length]!;
      const pa = this.px(a[0], a[1]), pb = this.px(b[0], b[1]);
      c.strokeStyle = `hsl(${(t * 40 + i * 45) % 360},90%,68%)`; c.lineWidth = 3.4 * s * 1.3;
      c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke();
    }
    c.restore();

    // the goals, and the wall where there is no goal
    const seats = this.o.seats();
    for (let sd = 0; sd < 4; sd++) {
      const guarded = !v || (v.paddles[sd] && !v.paddles[sd]!.gone);
      const si = SIDES[sd]!;
      if (!guarded) {
        const w0 = toWorld(sd, -GOAL_HALF, 0), w1 = toWorld(sd, GOAL_HALF, 0);
        const p0 = this.px(w0.x, w0.y), p1 = this.px(w1.x, w1.y);
        c.strokeStyle = '#4b3bb0'; c.lineWidth = 12 * s; c.lineCap = 'round'; c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke();
        c.strokeStyle = '#8f7dff'; c.lineWidth = 3.4 * s * 1.3; c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke();
        continue;
      }
      const seat = seats[sd];
      const col = seat ? (this.o.duo?.() ? TEAM_COLOR[seat.team] ?? CHAR_COLOR[seat.char] : CHAR_COLOR[seat.char]) : '#9fb4ff';
      const fl = Math.max(0, 1 - (Date.now() - (this.goalFlash[sd] ?? 0)) / 900);
      const A = toWorld(sd, -GOAL_HALF, 0), B = toWorld(sd, GOAL_HALF, 0), A2 = toWorld(sd, -GOAL_HALF + 20, -70), B2 = toWorld(sd, GOAL_HALF - 20, -70);
      const pA = this.px(A.x, A.y), pB = this.px(B.x, B.y), pA2 = this.px(A2.x, A2.y), pB2 = this.px(B2.x, B2.y);
      // the pocket behind the line
      c.beginPath(); c.moveTo(pA.x, pA.y); c.lineTo(pB.x, pB.y); c.lineTo(pB2.x, pB2.y); c.lineTo(pA2.x, pA2.y); c.closePath();
      const mx = (pA.x + pB.x) / 2, my = (pA.y + pB.y) / 2, mx2 = (pA2.x + pB2.x) / 2, my2 = (pA2.y + pB2.y) / 2;
      const gg = c.createLinearGradient(mx, my, mx2, my2);
      gg.addColorStop(0, `rgba(10,6,40,${0.92})`); gg.addColorStop(1, '#02010e');
      c.fillStyle = gg; c.fill();
      if (fl > 0) { c.fillStyle = col; c.globalAlpha = fl * 0.8; c.fill(); c.globalAlpha = 1; }
      // the goal line, in the guard's colour
      c.save();
      c.shadowColor = col; c.shadowBlur = 12 + fl * 22;
      c.strokeStyle = col; c.lineWidth = 3.6 * s * 1.3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(pA.x, pA.y); c.lineTo(pB.x, pB.y); c.stroke();
      c.restore();
      // the posts
      for (const P of [pA, pB]) { c.fillStyle = '#fff'; c.strokeStyle = '#1b1262'; c.lineWidth = 2; c.beginPath(); c.arc(P.x, P.y, 6.5 * s * 1.5, 0, TAU); c.fill(); c.stroke(); }
      void si;
    }
    void v;
  }

  private drawPin(c: CanvasRenderingContext2D, x: number, y: number, r: number, kick: number, t: number): void {
    const s = this.s, p = this.px(x, y);
    const R = r * s;
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(p.x, p.y + 3, R * 1.1, R * 0.55, 0, 0, TAU); c.fill();
    const hot = kick > 1;
    const g = c.createRadialGradient(p.x - R * 0.3, p.y - R * 0.8, R * 0.1, p.x, p.y - R * 0.4, R * 1.3);
    g.addColorStop(0, hot ? '#ffd0f4' : '#d6d0ff'); g.addColorStop(0.6, hot ? '#e03fb8' : '#6a58d8'); g.addColorStop(1, hot ? '#6a0f55' : '#261a70');
    c.fillStyle = g; c.beginPath(); c.ellipse(p.x, p.y - R * 0.45, R, R * 0.95, 0, 0, TAU); c.fill();
    c.strokeStyle = hot ? `rgba(255,150,230,${0.6 + Math.sin(t * 5) * 0.3})` : 'rgba(190,180,255,.8)'; c.lineWidth = 2.4;
    c.stroke();
  }

  // ── Balls ───────────────────────────────────────────────────────────────────

  private drawBall(c: CanvasRenderingContext2D, b: Ball, v: View, seats: readonly StageSeat[], t: number): void {
    const s = this.s, p = this.px(b.x, b.y);
    const R = BALL_R * s * 1.15;
    const lift = 7 * s;
    const owner = b.owner >= 0 ? seats[b.owner] : undefined;
    const ownCol = owner ? (this.o.duo?.() ? TEAM_COLOR[owner.team] : CHAR_COLOR[owner.char]) : '#cfe8ff';
    // the shadow
    c.fillStyle = 'rgba(0,0,10,.38)'; c.beginPath(); c.ellipse(p.x, p.y + 2, R * 1.05, R * 0.55, 0, 0, TAU); c.fill();
    const sp = Math.hypot(b.vx, b.vy);
    // a trail that gets longer with speed
    if (sp > 480 || b.hot > 0) {
      const last = this.trailAt.get(b.id) ?? 0;
      if (Date.now() - last > 28) {
        this.trailAt.set(b.id, Date.now());
        this.add({ k: 'fire', x: p.x, y: p.y - lift, max: b.hot > 0 ? 0.42 : 0.24, size: R * (b.hot > 0 ? 1.0 : 0.6), color: b.hot > 0 ? (Math.random() < 0.5 ? '#ffb02e' : '#ff5d3a') : ownCol });
      }
    }
    if (b.wait > 0) {
      // waiting to be served: it pulses
      const k = 1 + Math.sin(t * 14) * 0.12;
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 2; c.beginPath(); c.ellipse(p.x, p.y - lift, R * 1.9 * k, R * 1.9 * k * this.tilt, 0, 0, TAU); c.stroke();
      c.globalAlpha = 0.6;
    }
    // the ball: chrome, with the owner's colour in a ring
    c.save();
    c.shadowColor = b.hot > 0 ? '#ffb02e' : ownCol; c.shadowBlur = b.hot > 0 ? 22 : 9;
    const g = c.createRadialGradient(p.x - R * 0.35, p.y - lift - R * 0.4, R * 0.1, p.x, p.y - lift, R * 1.05);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, b.hot > 0 ? '#ffe2a0' : '#c9d7ee'); g.addColorStop(1, b.hot > 0 ? '#e0701e' : '#5a6a90');
    c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y - lift, R, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = ownCol; c.lineWidth = 2.2; c.globalAlpha = c.globalAlpha * 0.9; c.beginPath(); c.arc(p.x, p.y - lift, R * 0.97, 0, TAU); c.stroke();
    c.globalAlpha = 1;
    void v;
  }

  // ── Guards ──────────────────────────────────────────────────────────────────

  private drawGuard(c: CanvasRenderingContext2D, p: Paddle, i: number, seat: StageSeat, v: View, t: number, mine: boolean): void {
    const s = this.s;
    const si = SIDES[p.side]!;
    const duo = this.o.duo?.() ?? false;
    const col = duo ? TEAM_COLOR[seat.team] ?? CHAR_COLOR[seat.char] : CHAR_COLOR[seat.char];
    const ctr = toWorld(p.side, p.u, PAD_DEPTH);
    const a0 = toWorld(p.side, p.u - p.len / 2, PAD_DEPTH), a1 = toWorld(p.side, p.u + p.len / 2, PAD_DEPTH);
    const pa = this.px(a0.x, a0.y), pb = this.px(a1.x, a1.y), pc = this.px(ctr.x, ctr.y);
    const sq = Math.max(0, (this.squash[i] ?? 0) - 0.07);
    this.squash[i] = sq;

    // the effects of the trick, under everything of the guard
    const char = seat.char;
    const shock = this.shockAt[i];
    if (p.abilT > 0) {
      if (char === 'toko') {
        const f = toWorld(p.side, p.u, FOG_DEPTH), fp = this.px(f.x, f.y);
        const R = FOG_R * s;
        const g = c.createRadialGradient(fp.x, fp.y, R * 0.1, fp.x, fp.y, R);
        g.addColorStop(0, 'rgba(120,255,200,0.34)'); g.addColorStop(1, 'rgba(120,255,200,0)');
        c.fillStyle = g; c.beginPath(); c.ellipse(fp.x, fp.y, R, R * this.tilt, 0, 0, TAU); c.fill();
        for (let k = 0; k < 5; k++) { const a = t * 0.8 + k * 1.26; c.fillStyle = 'rgba(170,255,220,0.18)'; c.beginPath(); c.arc(fp.x + Math.cos(a) * R * 0.55, fp.y + Math.sin(a) * R * 0.4, R * 0.22, 0, TAU); c.fill(); }
      } else if (char === 'yavela') {
        const m = toWorld(p.side, p.u, PAD_DEPTH + 24), mp = this.px(m.x, m.y);
        for (let k = 0; k < 3; k++) { const f = ((t * 1.4 + k / 3) % 1); c.strokeStyle = `rgba(255,214,74,${0.5 * (1 - f)})`; c.lineWidth = 2.4; c.beginPath(); c.ellipse(mp.x, mp.y, MAGNET_R * s * (1 - f), MAGNET_R * s * (1 - f) * this.tilt, 0, 0, TAU); c.stroke(); }
      }
    }
    void shock;

    // the bumper
    const thick = PAD_THICK * 1.4 * s;
    c.save();
    c.shadowColor = col; c.shadowBlur = (p.swing > 0 ? 26 : p.abilT > 0 ? 18 : 10);
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    const L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L;
    c.lineCap = 'round';
    c.strokeStyle = '#150d44'; c.lineWidth = thick * 1.55;
    c.beginPath(); c.moveTo(pa.x, pa.y + 3); c.lineTo(pb.x, pb.y + 3); c.stroke();
    c.strokeStyle = col; c.lineWidth = thick * (1 + sq * 0.5);
    c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = thick * 0.28; c.lineCap = 'round';
    c.beginPath(); c.moveTo(pa.x + nx * thick * 0.2, pa.y + ny * thick * 0.2); c.lineTo(pb.x + nx * thick * 0.2, pb.y + ny * thick * 0.2); c.stroke();
    // the shot, wound up: a flash along the bumper
    if (p.swing > 0) { c.strokeStyle = `rgba(255,240,170,${0.55 + 0.4 * Math.sin(t * 40)})`; c.lineWidth = thick * 1.9; c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke(); }

    // the rider, behind the bumper on the goal side, upright, looking into the arena
    const back = toWorld(p.side, p.u, PAD_DEPTH - 52), bp = this.px(back.x, back.y);
    const sprite = riderSprite(char, Math.min(3, Math.max(1.5, this.dpr * 0.9)));
    const K = 0.78 * s * (1 + sq * 0.1);
    const rotN = this.rot(si.n[0], si.n[1]);
    const dir = Math.abs(rotN.X) > 0.5 ? (rotN.X > 0 ? 1 : -1) : 1;
    const bob = Math.sin(t * 6 + i * 1.7) * 1.4;
    c.fillStyle = 'rgba(0,0,10,.3)'; c.beginPath(); c.ellipse(bp.x, bp.y + 2, 38 * K * 2.4, 12 * K * 2.4, 0, 0, TAU); c.fill();
    c.save();
    c.translate(bp.x, bp.y - 4 * s + bob);
    c.scale(dir * K, K * (1 - sq * 0.08));
    c.drawImage(sprite.canvas, -sprite.footX, -sprite.footY, sprite.w, sprite.h);
    c.restore();
    // a wall of khinkali: Sensei's trick draws its glow
    if (char === 'sensei' && p.abilT > 0) { c.save(); c.strokeStyle = `rgba(127,196,255,${0.6 + 0.3 * Math.sin(t * 12)})`; c.lineWidth = thick * 0.5; c.beginPath(); c.moveTo(pa.x, pa.y - thick); c.lineTo(pb.x, pb.y - thick); c.stroke(); c.restore(); }
    void v; void SLAM_R; void SHOT_CD; void TRICKS;

    // above the head: the name
    const topY = bp.y - sprite.top * K - 8 + bob;
    const name = seat.nickname || CHAR_NAMES[seat.char];
    c.font = `800 ${Math.max(10, 12.5 * Math.min(1.15, this.s * 2.1))}px ${FONT}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(name).width + 14;
    const h = 17;
    const ny0 = Math.max(10, topY - 4);
    const lx = Math.max(w / 2 + 3, Math.min(this.W - w / 2 - 3, bp.x));       // a name never leaves the screen
    c.fillStyle = 'rgba(8,6,32,.78)'; c.strokeStyle = mine ? '#ffffff' : col; c.lineWidth = mine ? 2 : 1.4;
    c.beginPath(); c.roundRect?.(lx - w / 2, ny0 - h / 2, w, h, 9); if (!c.roundRect) c.rect(lx - w / 2, ny0 - h / 2, w, h); c.fill(); c.stroke();
    c.fillStyle = mine ? '#fff' : col;
    c.fillText(name, lx, ny0 + 0.5);
    if (mine) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(lx - 5, ny0 + h / 2 + 2); c.lineTo(lx + 5, ny0 + h / 2 + 2); c.lineTo(lx, ny0 + h / 2 + 8); c.fill(); }
    void pc;
  }

  // ── Particles, words, banners ───────────────────────────────────────────────

  private updateParticles(c: CanvasRenderingContext2D, dt: number): void {
    const keep: P[] = [];
    for (const p of this.parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      const f = p.life / p.max;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      c.globalAlpha = Math.max(0, 1 - f);
      switch (p.k) {
        case 'ring': c.strokeStyle = p.color; c.lineWidth = 3 * (1 - f) + 1; c.beginPath(); c.ellipse(p.x, p.y, p.size * (0.3 + f * 0.9), p.size * (0.3 + f * 0.9) * this.tilt, 0, 0, TAU); c.stroke(); break;
        case 'burst': c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + f), 0, TAU); c.fill(); break;
        case 'fire': c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (1 - f * 0.7), 0, TAU); c.fill(); break;
        case 'smoke': c.fillStyle = p.color; c.globalAlpha = 0.4 * (1 - f); c.beginPath(); c.arc(p.x, p.y, p.size * (1 + f), 0, TAU); c.fill(); break;
        case 'star': c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.color; c.beginPath(); for (let k = 0; k < 5; k++) { const a = (k * 4 * Math.PI) / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * p.size, Math.sin(a) * p.size); } c.closePath(); c.fill(); c.restore(); break;
        case 'confetti': c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.color; c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); c.restore(); break;
        default: c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      keep.push(p);
    }
    c.globalAlpha = 1;
    this.parts = keep;
  }

  private drawPopups(c: CanvasRenderingContext2D, now: number): void {
    this.popups = this.popups.filter(p => now - p.at < p.dur);
    for (const p of this.popups) {
      const f = (now - p.at) / p.dur;
      c.globalAlpha = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      c.font = `900 ${p.size}px ${FONT}`; c.textAlign = 'center'; c.fillStyle = p.color; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3;
      c.strokeText(p.text, p.x, p.y - f * 26); c.fillText(p.text, p.x, p.y - f * 26);
    }
    c.globalAlpha = 1;
  }

  private drawBanners(c: CanvasRenderingContext2D, v: View, now: number): void {
    const W = this.W, H = this.H;
    const wall = Date.now();
    this.banners = this.banners.filter(b => wall - b.at < b.dur);
    // the count-down
    if (v.phase === 'count') {
      const n = Math.max(1, Math.ceil(v.phaseT - 0.2));
      const f = 1 - ((v.phaseT - 0.2) - Math.floor(v.phaseT - 0.2));
      const k = 1 + (1 - Math.min(1, f * 2)) * 0.5;
      c.save(); c.translate(W / 2, H * 0.46); c.scale(k, k);
      c.font = `900 ${Math.min(W, H) * 0.3}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffd24a'; c.strokeStyle = '#2a1a14'; c.lineWidth = 8; c.globalAlpha = Math.min(1, 1.4 - f * 0.9);
      c.strokeText(String(n), 0, 0); c.fillText(String(n), 0, 0);
      c.restore(); c.globalAlpha = 1;
    }
    for (const b of this.banners) {
      const f = (wall - b.at) / b.dur;
      const pop = f < 0.12 ? f / 0.12 : 1;
      const fade = f > 0.8 ? 1 - (f - 0.8) / 0.2 : 1;
      c.save(); c.globalAlpha = fade; c.translate(W / 2, H * 0.2); c.scale(0.6 + pop * 0.4, 0.6 + pop * 0.4);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${Math.min(34, W * 0.085)}px ${FONT}`;
      c.lineWidth = 6; c.strokeStyle = '#1b0f3c'; c.fillStyle = b.color;
      c.strokeText(b.text, 0, 0); c.fillText(b.text, 0, 0);
      if (b.sub) { c.font = `800 ${Math.min(16, W * 0.04)}px ${FONT}`; c.lineWidth = 4; c.fillStyle = '#fff'; c.strokeText(b.sub, 0, 30); c.fillText(b.sub, 0, 30); }
      c.restore();
    }
    void now;
  }
}
