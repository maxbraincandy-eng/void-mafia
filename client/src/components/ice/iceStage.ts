/**
 * ყინულის ბიძგი — the ice, the sea, the sky and everyone on them, drawn sixty times a second on a canvas.
 *
 * The stage owns no rules and no network. It is given something that can say what is on the ice at a moment (a `Source`:
 * the pipe to the server, or a little world playing by itself behind a menu), and it draws that: a round floe of ice seen
 * a little from above, a ring of ice blocks round it that disappear where they have broken, the four riders on their
 * mounts with their names above their heads, crates that fall out of the sky, rockets, bombs, and all the sparks of what
 * happens (it is told what happened, and when, by the same source).
 *
 * The world is flat, x to the right and y down the screen; it is drawn tilted (the floe is an ellipse, TILT as high as it
 * is wide) and what is lower on the screen is nearer and is drawn later.
 */

import { BODY_R, CHAR_NAMES, R_PLAY, SEGMENTS, RECOVER_COST, BOMB_FUSE, segAngle, type Body, type CharId, type CrateKind, type IceEvent } from './iceCore';
import { CRATE_COLOR, INK, drawBomb, drawCrate, drawDizzy, drawGlove, drawRocket, drawShard, riderSprite } from './iceArt';
import type { IceAudio } from './iceAudio';
import type { View } from './icePipe';

export const TILT = 0.72;
const TAU = Math.PI * 2;
const FONT = '"Noto Sans Georgian", "BPG Nino Mtavruli", system-ui, -apple-system, "Segoe UI", sans-serif';

/** What the stage draws: the ice at a moment. */
export interface Source { view(now: number): View | null }

export interface StageSeat { char: CharId; team: number; nickname: string }

/** What the screen around the canvas shows, and is told a few times a second. */
export interface HudInfo {
  clock: number;
  phase: View['phase'];
  sudden: boolean;
  round: number;
  /** This phone's rider: the dodge bar, rockets held, seconds left on a bomb held, and what state it is in. */
  stamina: number;
  rockets: number;
  bomb: number;
  state: Body['state'];
  /** By seat: still in the round. */
  alive: boolean[];
}

export interface StageOpts {
  source: Source;
  seats: () => readonly StageSeat[];
  mySeat: () => number;
  audio: IceAudio | null;
  role: 'play' | 'watch' | 'demo';
  /** Where news of what happened comes from (the pipe tells it, at the moment it is shown). Returns what to call to stop. */
  subscribe: (fn: (events: IceEvent[]) => void) => () => void;
  onHud?: (h: HudInfo) => void;
  /** Two sides: the names take their side's colour. */
  duo?: () => boolean;
}

// ── Particles and words ─────────────────────────────────────────────────────────

type PKind = 'snow' | 'shard' | 'spark' | 'ring' | 'fire' | 'splash' | 'smoke' | 'confetti' | 'burst';
interface P { k: PKind; x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; size: number; color: string; rot: number; vr: number }
interface Popup { x: number; y: number; text: string; color: string; at: number; dur: number; size: number }
interface Banner { text: string; sub?: string; color: string; at: number; dur: number }

const TEAM_COLOR = ['#4aa3ff', '#ff6a5a', '#ffd24a', '#5fd16b'];

const hash = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class Stage {
  private W = 0; private H = 0; private dpr = 1;
  private s = 1; private cx = 0; private cy = 0;
  private skyGrad: CanvasGradient | null = null;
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
  private suddenAt = 0;
  private squash: number[] = [];
  private dir: number[] = [1, 1, 1, 1];
  private trailAt: number[] = [0, 0, 0, 0];
  private tickAt: number[] = [-1, -1, -1, -1];
  private shown = new Map<number, number>();
  private off: (() => void) | null = null;
  private lastView: View | null = null;
  private breakAt = new Map<number, number>();
  private wasDown: boolean[] = [];

  constructor(private readonly o: StageOpts) {
    this.off = o.subscribe(ev => this.onEvents(ev));
  }

  destroy(): void { this.off?.(); this.off = null; }

  /** This phone's dodge, pressed: the sound and the snow are not waited for from the server. */
  localDash(): void {
    const me = this.o.mySeat();
    const b = me >= 0 ? this.lastView?.bodies[me] : undefined;
    if (!b || b.state !== 'alive' || b.stun > 0) return;
    if (b.stamina < (b.turbo > 0 ? 0.25 : 0.5)) return;
    this.o.audio?.dash();
    this.puff(me);
  }

  resize(w: number, h: number, dpr: number): void {
    this.W = w; this.H = h; this.dpr = dpr;
    // the floe fills the width; what is left above is sky and below is where the thumbs go
    this.s = Math.min(w * 0.485 / (R_PLAY + 30), h * 0.46 / ((R_PLAY + 30) * TILT + 70));
    this.cx = w / 2; this.cy = h * 0.5;
    this.skyGrad = null;
  }

  /** The world's point, on the screen. */
  private px(x: number, y: number): { x: number; y: number } { return { x: this.cx + x * this.s, y: this.cy + y * this.s * TILT }; }

  // ── News ────────────────────────────────────────────────────────────────────

  private onEvents(events: IceEvent[]): void {
    const a = this.o.audio, me = this.o.mySeat();
    const seats = this.o.seats();
    const now = Date.now();
    for (const e of events) {
      switch (e.k) {
        case 'go': this.banners.push({ text: 'დავიწყოთ!', color: '#ffd24a', at: now, dur: 900 }); a?.go(); break;
        case 'dash': if (e.i !== me) { a?.dash(); this.puff(e.i); } break;
        case 'bump': {
          a?.bump(e.v);
          const p = this.px(e.x, e.y);
          this.burst(p.x, p.y, e.v);
          this.squash[e.i] = 1; this.squash[e.j] = 1;
          if (e.i === me || e.j === me) { this.shake = Math.max(this.shake, Math.min(10, e.v / 55)); if (e.v > 200) this.vibrate(18); }
          break;
        }
        case 'break': { a?.crack(); this.shards(e.x, e.y); this.shake = Math.max(this.shake, 7); this.breakAt.set(e.s, now); break; }
        case 'hang': { a?.hang(); if (e.i === me) this.vibrate(40); break; }
        case 'save': { a?.save(); const b = this.lastView?.bodies[e.i]; if (b) { const p = this.px(b.x, b.y); this.ring(p.x, p.y, '#9dffb0'); } if (e.i === me) this.vibrate(25); break; }
        case 'fall': {
          a?.fall();
          const b = this.lastView?.bodies[e.i];
          if (b) { const p = this.px(b.x, b.y); this.splash(p.x, p.y, 1); }
          if (e.i === me) { this.vibrate([40, 40, 80]); this.banners.push({ text: 'ჩავარდი…', color: '#ff8a8a', at: now, dur: 1200 }); }
          break;
        }
        case 'drop': a?.drop(); break;
        case 'pick': {
          const good = e.kind !== 'shrink' && e.kind !== 'bomb';
          a?.pick(good);
          const p = this.px(e.x, e.y);
          this.sparkle(p.x, p.y, CRATE_COLOR[e.kind].glow);
          this.popups.push({ x: p.x, y: p.y - 40, text: CRATE_COLOR[e.kind].name, color: CRATE_COLOR[e.kind].glow, at: now, dur: 1300, size: 15 });
          break;
        }
        case 'pass': {
          a?.pass();
          const b = this.lastView?.bodies[e.to];
          if (b) { const p = this.px(b.x, b.y); this.popups.push({ x: p.x, y: p.y - 80 * this.s - 20, text: '💣 გადაგიგდეს!', color: '#ffb02e', at: now, dur: 1200, size: 14 }); }
          if (e.to === me) this.vibrate(35);
          break;
        }
        case 'boom': {
          a?.boom();
          const p = this.px(e.x, e.y);
          this.explosion(p.x, p.y);
          this.shake = Math.max(this.shake, 16); this.flash = 0.5; this.flashColor = '#ffd8a0';
          if (e.i === me) this.vibrate([60, 30, 120]);
          break;
        }
        case 'fire': a?.fire(); break;
        case 'rocket_hit': { a?.rocketHit(); const p = this.px(e.x, e.y); this.burst(p.x, p.y, 420); this.explosion(p.x, p.y, 0.5); if (e.j === me) this.shake = Math.max(this.shake, 9); break; }
        case 'repair': { a?.repair(); const a1 = segAngle(e.s); const p = this.px(Math.cos(a1) * R_PLAY, Math.sin(a1) * R_PLAY); this.sparkle(p.x, p.y, '#d0fffd'); break; }
        case 'sudden': { a?.sudden(); a?.setHurry(true); this.suddenAt = now; this.banners.push({ text: 'ყინული დნება!', sub: 'ბოლო გადარჩენილი იმარჯვებს', color: '#ff7a6a', at: now, dur: 2600 }); this.shake = Math.max(this.shake, 8); break; }
        case 'win': {
          const names = seats.filter(s => s.team === e.team).map(s => CHAR_NAMES[s.char]);
          const mine = me >= 0 && seats[me]?.team === e.team;
          a?.win(mine);
          if (e.team >= 0) { this.banners.push({ text: `🏆 ${names.join(' & ')}`, sub: names.length > 1 ? 'გუნდი იმარჯვებს!' : 'იმარჯვებს!', color: '#ffd24a', at: now, dur: 3300 }); this.confetti(); }
          else this.banners.push({ text: 'ფრე!', sub: 'ყველა ჩავარდა', color: '#cfe8ff', at: now, dur: 3000 });
          break;
        }
      }
    }
  }

  private vibrate(p: number | number[]): void { try { if (this.o.role === 'play') navigator.vibrate?.(p); } catch { /* not everywhere */ } }

  // ── Making particles ────────────────────────────────────────────────────────

  private add(p: Partial<P> & Pick<P, 'k' | 'x' | 'y'>): void {
    if (this.parts.length > 260) this.parts.shift();
    this.parts.push({ vx: 0, vy: 0, g: 0, life: 0, max: 0.8, size: 4, color: '#fff', rot: 0, vr: 0, ...p });
  }
  private burst(x: number, y: number, v: number): void {
    const n = 5 + Math.min(8, Math.round(v / 60));
    this.add({ k: 'burst', x, y, max: 0.28, size: 10 + Math.min(18, v / 18), color: '#fff6c0' });
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = 60 + Math.random() * 140; this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, g: 260, max: 0.45 + Math.random() * 0.25, size: 2 + Math.random() * 2.4, color: '#e8f7ff' }); }
  }
  private shards(wx: number, wy: number): void {
    const p = this.px(wx, wy);
    for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, sp = 70 + Math.random() * 190; this.add({ k: 'shard', x: p.x, y: p.y - 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 130, g: 520, max: 0.9 + Math.random() * 0.5, size: 4 + Math.random() * 6, color: '#d8f3ff', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14 }); }
    this.add({ k: 'ring', x: p.x, y: p.y, max: 0.45, size: 46 * this.s + 18, color: '#e9faff' });
  }
  private splash(x: number, y: number, k: number): void {
    for (let i = 0; i < 16 * k; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 90 + Math.random() * 220; this.add({ k: 'splash', x, y, vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp, g: 640, max: 0.7 + Math.random() * 0.3, size: 2.5 + Math.random() * 3.5, color: '#bfe7ff' }); }
    this.add({ k: 'ring', x, y, max: 0.7, size: 40, color: '#bfe7ff' });
  }
  private explosion(x: number, y: number, k = 1): void {
    this.add({ k: 'ring', x, y, max: 0.45, size: 120 * k, color: '#ffd27a' });
    this.add({ k: 'ring', x, y, max: 0.7, size: 170 * k, color: '#ff8a4a' });
    for (let i = 0; i < 26 * k; i++) { const a = Math.random() * TAU, sp = 60 + Math.random() * 260; this.add({ k: 'fire', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, g: -40, max: 0.5 + Math.random() * 0.5, size: 6 + Math.random() * 10, color: Math.random() < 0.5 ? '#ffb02e' : '#ff5d3a' }); }
    for (let i = 0; i < 10 * k; i++) this.add({ k: 'smoke', x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 50, vy: -30 - Math.random() * 60, max: 1.2, size: 10 + Math.random() * 14, color: '#3a3f4c' });
  }
  private sparkle(x: number, y: number, color: string): void {
    for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, sp = 40 + Math.random() * 120; this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, g: 120, max: 0.6, size: 2.4 + Math.random() * 2.4, color }); }
    this.add({ k: 'ring', x, y, max: 0.5, size: 36, color });
  }
  private ring(x: number, y: number, color: string): void { this.add({ k: 'ring', x, y, max: 0.55, size: 50, color }); }
  private confetti(): void {
    for (let i = 0; i < 70; i++) this.add({ k: 'confetti', x: Math.random() * this.W, y: -10 - Math.random() * 80, vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140, g: 30, max: 2.6 + Math.random(), size: 4 + Math.random() * 4, color: ['#ffd24a', '#ff6a5a', '#4aa3ff', '#5fd16b', '#ff6fa3'][i % 5]!, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
  }
  private puff(i: number): void {
    const b = this.lastView?.bodies[i];
    if (!b) return;
    const p = this.px(b.x, b.y);
    for (let k = 0; k < 7; k++) this.add({ k: 'snow', x: p.x + (Math.random() - 0.5) * 16, y: p.y - 2, vx: -b.vx * 0.12 * this.s + (Math.random() - 0.5) * 50, vy: -b.vy * 0.06 * this.s - Math.random() * 40, max: 0.45, size: 5 + Math.random() * 6, color: '#ffffff' });
  }

  // ── A frame ─────────────────────────────────────────────────────────────────

  /** Draw the ice as it is at `now` (milliseconds, the clock of the source). False to stop. */
  frame(c: CanvasRenderingContext2D, now: number): boolean {
    const dt = Math.min(0.05, Math.max(0, (now - (this.lastNow || now)) / 1000));
    this.lastNow = now;
    const t = now / 1000;
    const W = this.W, H = this.H;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSky(c, t);
    const v = this.o.source.view(now);
    this.lastView = v;
    if (!v) { this.drawSea(c, t, R_PLAY); this.drawFloe(c, t, R_PLAY); return true; }

    // a shaking screen
    this.shake = Math.max(0, this.shake - dt * 30);
    c.save();
    if (this.shake > 0.2) c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    const radius = v.radius;
    this.drawSea(c, t, radius);
    this.drawFloe(c, t, radius);
    this.drawMarks(c, v, t);

    // everything that stands on the ice, farthest first
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    const seats = this.o.seats();
    const me = this.o.mySeat();
    const hide = Math.min(1, v.sudden ? Math.max(0, 1 - (Date.now() - this.suddenAt) / 1400) : 1);
    if (hide > 0) {
      for (let sIdx = 0; sIdx < SEGMENTS; sIdx++) {
        const a0 = (sIdx / SEGMENTS) * TAU - Math.PI, a1 = ((sIdx + 1) / SEGMENTS) * TAU - Math.PI, am = (a0 + a1) / 2;
        const whole = v.seg[sIdx];
        const midY = Math.sin(am) * (R_PLAY + 14);
        if (whole) items.push({ y: midY, draw: () => this.drawBlockAt(c, sIdx, a0, a1, hide, t) });
        else items.push({ y: -1e4, draw: () => this.drawRubble(c, sIdx, am) });
      }
    }
    for (const cr of v.crates) items.push({ y: cr.y, draw: () => this.drawCrateAt(c, cr, t) });
    for (const r of v.rockets) items.push({ y: r.y, draw: () => { const p = this.px(r.x, r.y); const k = this.s * 1.25; c.fillStyle = 'rgba(10,30,60,.25)'; c.beginPath(); c.ellipse(p.x, p.y + 14 * this.s, 7 * k, 3 * k, 0, 0, TAU); c.fill(); drawRocket(c, p.x, p.y - 16 * this.s, Math.atan2(r.vy * TILT, r.vx), 24 * k, t); if (Math.random() < 0.5) this.add({ k: 'smoke', x: p.x - Math.cos(Math.atan2(r.vy * TILT, r.vx)) * 12, y: p.y - 16 * this.s, max: 0.5, size: 5, color: '#cfd8e2', vy: -10 }); } });
    v.bodies.forEach((b, i) => {
      if (b.state === 'dead') return;
      const seat = seats[i];
      if (!seat) return;
      items.push({ y: b.y + (b.state === 'fall' ? 400 : 0), draw: () => this.drawRider(c, b, i, seat, v, t, i === me) });
    });
    items.sort((p, q) => p.y - q.y);
    for (const it of items) it.draw();

    this.updateParticles(c, dt);
    this.drawPopups(c, Date.now());
    c.restore();

    // the whole screen: what the moment is
    this.drawBanners(c, v, now);
    if (this.flash > 0.01) { c.fillStyle = this.flashColor; c.globalAlpha = Math.min(0.6, this.flash); c.fillRect(0, 0, W, H); c.globalAlpha = 1; this.flash *= Math.pow(0.02, dt); }
    if (v.sudden) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,80,60,0)'); g.addColorStop(1, `rgba(255,70,50,${0.18 + Math.sin(t * 4) * 0.06})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }

    this.tell(v, now);
    return true;
  }

  /** Sounds that follow the state, not an event: the count-down, the ticking of a bomb. And the screen's own numbers. */
  private tell(v: View, now: number): void {
    const a = this.o.audio;
    if (v.rd !== this.lastRound) { this.lastRound = v.rd; this.lastCount = -1; this.banners = []; this.squash = []; this.wasDown = []; a?.setHurry(false); }
    if (v.phase === 'count') {
      const n = Math.ceil(v.phaseT - 0.5);
      if (n !== this.lastCount) { this.lastCount = n; if (n >= 1) a?.beep(); }
    }
    v.bodies.forEach((b, i) => {
      if (b.bomb > 0 && b.state !== 'dead') {
        const sec = Math.ceil(b.bomb);
        if (this.tickAt[i] !== sec) { this.tickAt[i] = sec; a?.tick(b.bomb); }
      } else this.tickAt[i] = -1;
    });
    if (this.o.onHud && now - this.hudAt > 100) {
      this.hudAt = now;
      const me = this.o.mySeat();
      const mine = me >= 0 ? v.bodies[me] : undefined;
      this.o.onHud({
        clock: v.clock, phase: v.phase, sudden: v.sudden, round: v.rd, stamina: mine?.stamina ?? 0, rockets: mine?.rockets ?? 0, bomb: mine?.bomb ?? 0,
        state: mine?.state ?? 'dead', alive: v.bodies.map(b => b.state === 'alive' || b.state === 'hang'),
      });
    }
  }

  // ── The backdrop ────────────────────────────────────────────────────────────

  private drawSky(c: CanvasRenderingContext2D, t: number): void {
    const W = this.W, H = this.H;
    if (!this.skyGrad) {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#050f2e'); g.addColorStop(0.32, '#0b2f63'); g.addColorStop(0.55, '#1a6aa5'); g.addColorStop(1, '#0a3d6e');
      this.skyGrad = g;
    }
    c.fillStyle = this.skyGrad; c.fillRect(0, 0, W, H);
    // stars
    for (let i = 0; i < 64; i++) {
      const x = hash(i) * W, y = hash(i + 99) * H * 0.34;
      c.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t * (0.6 + hash(i + 5)) + i));
      c.fillStyle = '#eaf6ff'; c.fillRect(x, y, 1.6, 1.6);
    }
    c.globalAlpha = 1;
    // the northern lights: three slow curtains
    c.save(); c.globalCompositeOperation = 'lighter';
    const cols = [['rgba(80,255,170,', 0.0], ['rgba(70,200,255,', 0.35], ['rgba(190,110,255,', 0.7]] as const;
    cols.forEach(([col, ph], k) => {
      const base = H * (0.1 + k * 0.045);
      const g = c.createLinearGradient(0, base - 40, 0, base + 100);
      g.addColorStop(0, col + '0)'); g.addColorStop(0.4, col + '0.2)'); g.addColorStop(1, col + '0)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, base + 100);
      for (let x = 0; x <= W + 20; x += 20) c.lineTo(x, base + Math.sin(x * 0.012 + t * 0.35 + ph * 6) * 26 + Math.sin(x * 0.03 - t * 0.2) * 9);
      c.lineTo(W, base + 130); c.closePath(); c.fill();
    });
    c.restore();
    // a rocket goes across the sky now and then
    const lap = (t / 26) % 1;
    if (lap < 0.5) { const p = lap / 0.5; drawRocket(c, -30 + p * (W + 60), H * 0.1 + Math.sin(p * 5) * 12, 0.12, 18, t); }
  }

  private drawSea(c: CanvasRenderingContext2D, t: number, radius: number): void {
    const W = this.W, H = this.H;
    const horizon = this.cy - (R_PLAY + 30) * this.s * TILT - 30;
    const g = c.createLinearGradient(0, horizon, 0, H);
    g.addColorStop(0, '#2a89bd'); g.addColorStop(0.25, '#115f95'); g.addColorStop(1, '#06284d');
    c.fillStyle = g; c.fillRect(0, horizon, W, H - horizon);
    // a bright line at the horizon, and waves
    c.fillStyle = 'rgba(190,235,255,.5)'; c.fillRect(0, horizon, W, 1.5);
    c.strokeStyle = 'rgba(200,240,255,.16)'; c.lineWidth = 1.5;
    for (let row = 0; row < 11; row++) {
      const y = horizon + 14 + row * ((H - horizon) / 11) * (0.7 + row * 0.07);
      c.beginPath();
      for (let x = 0; x <= W; x += 14) { const yy = y + Math.sin(x * 0.03 + t * (0.8 + row * 0.07) + row * 2) * (1.2 + row * 0.35); if (x === 0) c.moveTo(x, yy); else c.lineTo(x, yy); }
      c.stroke();
    }
    // the shadow and the foam round the floe
    const R = radius * this.s;
    c.fillStyle = 'rgba(2,20,50,.35)'; c.beginPath(); c.ellipse(this.cx, this.cy + 36 * this.s + 8, R + 12, R * TILT + 10, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(235,250,255,.5)'; c.lineWidth = 3; c.beginPath(); c.ellipse(this.cx, this.cy + 22 * this.s, R + 7 + Math.sin(t * 1.7) * 2, (R + 7) * TILT, 0, 0, TAU); c.stroke();
  }

  private drawFloe(c: CanvasRenderingContext2D, t: number, radius: number): void {
    const cx = this.cx, cy = this.cy, R = radius * this.s, ry = R * TILT, th = 30 * this.s;
    // the side of it, below the edge
    const side = c.createLinearGradient(cx - R, 0, cx + R, 0);
    side.addColorStop(0, '#d9f1ff'); side.addColorStop(0.45, '#9fd2f0'); side.addColorStop(1, '#5d9fcc');
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx - R, cy + th); c.ellipse(cx, cy + th, R, ry, 0, Math.PI, 0, true); c.lineTo(cx + R, cy); c.closePath();
    c.fillStyle = side; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
    // streaks of old ice down the side
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.08 + i * 0.105); const x = cx + Math.cos(a) * R * 0.97, y = cy + Math.sin(a) * ry * 0.97; c.beginPath(); c.moveTo(x, y + 2); c.lineTo(x, y + th * (0.45 + hash(i) * 0.45)); c.stroke(); }
    // the top
    const top = c.createRadialGradient(cx - R * 0.2, cy - ry * 0.3, R * 0.1, cx, cy, R);
    top.addColorStop(0, '#ffffff'); top.addColorStop(0.65, '#e4f5ff'); top.addColorStop(1, '#b9e0f7');
    c.beginPath(); c.ellipse(cx, cy, R, ry, 0, 0, TAU); c.fillStyle = top; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    // lines and cracks that are always there, and a sparkle
    c.save(); c.beginPath(); c.ellipse(cx, cy, R - 2, ry - 2, 0, 0, TAU); c.clip();
    c.strokeStyle = 'rgba(120,180,220,.35)'; c.lineWidth = 1.4;
    for (const k of [0.62, 0.3]) { c.beginPath(); c.ellipse(cx, cy, R * k, ry * k, 0, 0, TAU); c.stroke(); }
    c.strokeStyle = 'rgba(120,180,220,.4)';
    for (let i = 0; i < 7; i++) { const a = hash(i + 3) * TAU, r0 = 0.15 + hash(i) * 0.3, r1 = r0 + 0.2 + hash(i + 9) * 0.3; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * r0, cy + Math.sin(a) * ry * r0); c.lineTo(cx + Math.cos(a + 0.2) * R * (r0 + r1) / 2, cy + Math.sin(a + 0.2) * ry * (r0 + r1) / 2); c.lineTo(cx + Math.cos(a + 0.1) * R * r1, cy + Math.sin(a + 0.1) * ry * r1); c.stroke(); }
    for (let i = 0; i < 14; i++) { c.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.2 + i * 1.9)); c.fillStyle = '#fff'; const a = hash(i + 40) * TAU, r = Math.sqrt(hash(i + 70)) * 0.9; c.fillRect(cx + Math.cos(a) * R * r, cy + Math.sin(a) * ry * r, 2.2, 2.2); }
    c.globalAlpha = 1; c.restore();
  }

  /** What is drawn on the ice itself: the mark under my own rider, and the trails. */
  private drawMarks(c: CanvasRenderingContext2D, v: View, t: number): void {
    const me = this.o.mySeat();
    const b = me >= 0 ? v.bodies[me] : undefined;
    if (b && b.state === 'alive') {
      const p = this.px(b.x, b.y), r = BODY_R * b.size * this.s * 1.45;
      c.strokeStyle = 'rgba(52,224,207,.8)'; c.lineWidth = 2.6;
      c.beginPath(); c.ellipse(p.x, p.y, r, r * TILT, 0, 0, TAU); c.stroke();
      // the dodge bar, a ring that fills — white when there is enough to save oneself with
      const k = Math.max(0, Math.min(1, b.stamina));
      c.lineWidth = 4.2; c.lineCap = 'round';
      c.strokeStyle = k >= RECOVER_COST ? '#ffffff' : k >= 0.5 ? '#ffd24a' : '#ff8a5c';
      c.beginPath(); c.ellipse(p.x, p.y, r * 1.14, r * 1.14 * TILT, 0, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
      void t;
    }
    // light skid lines behind the quick
    v.bodies.forEach((o, i) => {
      if (o.state !== 'alive') return;
      const sp = Math.hypot(o.vx, o.vy);
      const now = performance.now();
      if (sp > 140 && now - (this.trailAt[i] ?? 0) > 70) {
        this.trailAt[i] = now;
        const p = this.px(o.x, o.y);
        this.add({ k: 'snow', x: p.x, y: p.y + 2, vx: -o.vx * 0.03 * this.s, vy: -o.vy * 0.02 * this.s, max: 0.35, size: 3 + Math.min(4, sp / 120), color: 'rgba(255,255,255,.8)' });
      }
    });
  }

  // ── The edge ────────────────────────────────────────────────────────────────

  private drawBlockAt(c: CanvasRenderingContext2D, sIdx: number, a0: number, a1: number, alpha: number, t: number): void {
    const s = this.s, hh = 44 * s * 1.15, rin = R_PLAY, rout = R_PLAY + 30;
    const P = (r: number, a: number) => this.px(Math.cos(a) * r, Math.sin(a) * r);
    const i0 = P(rin, a0), i1 = P(rin, a1), o0 = P(rout, a0), o1 = P(rout, a1);
    const am = (a0 + a1) / 2;
    // a block that is hit shakes for a moment; one that was just put back drops in
    const wob = 0;
    c.save(); c.globalAlpha = alpha; c.translate(wob, alpha < 1 ? (1 - alpha) * 16 : 0);
    const light = 0.5 + 0.5 * Math.cos(am + 2.3);                                // light from the upper left
    const hue = (l: number) => `hsl(${198 + l * 6} ${62 + l * 14}% ${58 + l * 24}%)`;
    const poly = (pts: Array<{ x: number; y: number }>, fill: string): void => { c.beginPath(); pts.forEach((p, k) => (k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fillStyle = fill; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(); };
    const up = (p: { x: number; y: number }) => ({ x: p.x, y: p.y - hh });
    // the ends (seen where a neighbour has gone), the faces that look at us, and the top
    poly([i0, o0, up(o0), up(i0)], hue(0.2 + light * 0.3));
    poly([i1, o1, up(o1), up(i1)], hue(0.1 + light * 0.3));
    if (Math.sin(am) > 0) poly([o0, o1, up(o1), up(o0)], hue(0.45 + light * 0.4));
    else poly([i0, i1, up(i1), up(i0)], hue(0.45 + light * 0.4));
    poly([up(i0), up(i1), up(o1), up(o0)], '#f2fbff');
    // a glint and a crack, always the same for the same block
    const fa = Math.sin(am) > 0 ? [o0, o1] : [i0, i1];
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.6; c.lineCap = 'round';
    const gx = fa[0]!.x + (fa[1]!.x - fa[0]!.x) * (0.25 + hash(sIdx) * 0.2), gy = fa[0]!.y + (fa[1]!.y - fa[0]!.y) * (0.25 + hash(sIdx) * 0.2);
    c.beginPath(); c.moveTo(gx, gy - hh * 0.8); c.lineTo(gx, gy - hh * 0.5); c.stroke();
    c.strokeStyle = 'rgba(60,120,170,.55)'; c.lineWidth = 1.2;
    const kx = fa[0]!.x + (fa[1]!.x - fa[0]!.x) * (0.6 + hash(sIdx + 7) * 0.2), ky = fa[0]!.y + (fa[1]!.y - fa[0]!.y) * (0.6 + hash(sIdx + 7) * 0.2);
    c.beginPath(); c.moveTo(kx, ky - hh * 0.9); c.lineTo(kx - 3, ky - hh * 0.6); c.lineTo(kx + 2, ky - hh * 0.35); c.stroke();
    c.restore();
    void t;
  }

  /** Where a block was: a few pieces of it on the floor. */
  private drawRubble(c: CanvasRenderingContext2D, sIdx: number, am: number): void {
    for (let k = 0; k < 3; k++) {
      const a = am + (hash(sIdx * 5 + k) - 0.5) * 0.28, r = R_PLAY + 4 + hash(sIdx * 7 + k) * 22;
      const p = this.px(Math.cos(a) * r, Math.sin(a) * r);
      drawShard(c, p.x, p.y - 2, 3 + hash(sIdx + k) * 4 * this.s * 1.6, hash(sIdx * 3 + k) * TAU, 0.95);
    }
  }

  // ── Crates ──────────────────────────────────────────────────────────────────

  private drawCrateAt(c: CanvasRenderingContext2D, cr: View['crates'][number], t: number): void {
    const p = this.px(cr.x, cr.y), s = this.s;
    const k = cr.drop > 0 ? cr.drop / 1.2 : 0;
    // the shadow shows where it will land, and grows as it comes down
    c.fillStyle = `rgba(10,30,60,${0.14 + (1 - k) * 0.2})`; c.beginPath(); c.ellipse(p.x, p.y + 2, 24 * s * (0.5 + (1 - k) * 0.55), 10 * s * (0.5 + (1 - k) * 0.55), 0, 0, TAU); c.fill();
    const lift = k * k * 340 * s;
    const bob = k > 0 ? 0 : Math.sin(t * 3 + cr.id) * 2.5;
    drawCrate(c, cr.kind, p.x, p.y - lift - bob, 52 * Math.max(0.8, s * 1.3), t, k > 0.7 ? 0.8 : 1);
  }

  // ── Riders ──────────────────────────────────────────────────────────────────

  private drawRider(c: CanvasRenderingContext2D, b: Body, i: number, seat: StageSeat, v: View, t: number, mine: boolean): void {
    const s = this.s;
    const sprite = riderSprite(seat.char, Math.min(3, Math.max(1.5, this.dpr * 0.9)));
    const p = this.px(b.x, b.y);
    const since = v.since[i] ?? 0;
    const K = 0.74 * s * b.size;
    // facing: the way it is going, kept until it clearly turns
    const cosf = Math.cos(b.facing);
    if (Math.abs(cosf) > 0.22) this.dir[i] = cosf >= 0 ? 1 : -1;
    const dir = this.dir[i] ?? 1;
    const sq = Math.max(0, (this.squash[i] ?? 0) - 0.06);
    this.squash[i] = sq;
    const hanging = b.state === 'hang', falling = b.state === 'fall';

    let ox = 0, oy = 0, rot = Math.max(-0.28, Math.min(0.28, b.vx / 1500)) * (hanging ? 0 : 1), sc = 1, alpha = 1;
    if (hanging) { oy = 20 * s + 6 * Math.sin(t * 13 + i); rot = Math.sin(t * 11 + i) * 0.13; ox = Math.sin(t * 17 + i * 2) * 2; }
    if (falling) {
      const f = Math.min(1, since);
      oy = f * f * 280 * s; sc = 1 - f * 0.55; rot = f * 6 * (i % 2 ? 1 : -1); alpha = Math.max(0, 1 - f * 1.05);
      if (!this.wasDown[i]) { this.wasDown[i] = true; }
    } else this.wasDown[i] = false;
    if (b.state === 'alive' && b.inv > 0) alpha = 0.55 + 0.45 * Math.abs(Math.sin(t * 16));

    // the shadow on the ice
    if (!falling || since < 0.25) {
      c.fillStyle = 'rgba(10,30,60,.28)'; c.beginPath(); c.ellipse(p.x, p.y + 1, BODY_R * b.size * s * 1.5 * (falling ? 1 - since * 3 : 1), BODY_R * b.size * s * 0.62, 0, 0, TAU); c.fill();
    }
    // auras: what it has on it
    this.aura(c, b, p.x, p.y, t);

    // a ram leaves a ghost behind
    const sp = Math.hypot(b.vx, b.vy);
    c.save();
    c.translate(p.x + ox, p.y + oy);
    if (b.charging > 0 && sp > 60) {
      const gx = -b.vx / sp * 16 * s * 1.6, gy = -b.vy / sp * 16 * s * 0.8;
      c.globalAlpha = 0.28 * alpha; c.save(); c.translate(gx, gy); c.scale(dir * K * sc, K * sc); c.drawImage(sprite.canvas, -sprite.footX, -sprite.footY, sprite.w, sprite.h); c.restore();
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2.2; c.lineCap = 'round';
      for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(gx * 1.5 - b.vy / sp * k * 9, gy * 1.5 + b.vx / sp * k * 5); c.lineTo(gx * 3.2 - b.vy / sp * k * 9, gy * 3.2 + b.vx / sp * k * 5); c.stroke(); }
    }
    c.globalAlpha = alpha;
    c.rotate(rot);
    c.scale(dir * K * sc * (1 + sq * 0.16), K * sc * (1 - sq * 0.16));
    c.drawImage(sprite.canvas, -sprite.footX, -sprite.footY, sprite.w, sprite.h);
    c.restore();

    if (hanging) {
      // two gloves on the edge, flailing
      for (const side of [-1, 1]) drawGlove(c, p.x + side * 16 * s * b.size + Math.sin(t * 16 + side) * 3, p.y - 2 * s + Math.cos(t * 13 + side * 2) * 3, 17 * s * 1.4, Math.sin(t * 14 + side) * 0.5);
      // sweat
      c.fillStyle = '#9fe0ff'; for (let k = 0; k < 2; k++) { const f = (t * 3 + k * 0.5) % 1; c.globalAlpha = 1 - f; c.beginPath(); c.ellipse(p.x - 26 * s - k * 8, p.y - 34 * s + f * 26, 2, 3.2, 0, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
    }
    if (b.stun > 0 && b.state === 'alive') drawDizzy(c, p.x, p.y - sprite.top * K * 0.98, 15 * s * b.size * 1.3, t);

    if (falling) return;
    // above the head: the name, the bomb, the rockets
    const topY = p.y + oy - sprite.top * K * sc - 6;
    const bomb = b.bomb;
    let y = topY;
    if (bomb > 0) { drawBomb(c, p.x, y - 20, 25, bomb, t); y -= 52; if (bomb < BOMB_FUSE) c.globalAlpha = 1; }
    if (b.rockets > 0) { for (let k = 0; k < b.rockets; k++) drawRocket(c, p.x + (k - (b.rockets - 1) / 2) * 20, y - 10, -Math.PI / 4, 11, t); y -= 20; }
    this.drawName(c, p.x, y, seat, mine, t);
    if (hanging && mine) this.hint(c, p.x, y - 22, b.stamina >= RECOVER_COST ? '⚡ დოჯი!' : '… ძალას აგროვებ', b.stamina >= RECOVER_COST, t);
  }

  private aura(c: CanvasRenderingContext2D, b: Body, x: number, y: number, t: number): void {
    const s = this.s, r = BODY_R * b.size * s;
    const ring = (col: string, k = 1.7) => { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, r * k, r * k * TILT, 0, 0, TAU); c.stroke(); };
    if (b.grow > 0) { c.globalAlpha = 0.5 + Math.sin(t * 6) * 0.2; ring('#7dff8a', 1.95); c.globalAlpha = 1; }
    if (b.shrink > 0) { c.globalAlpha = 0.5 + Math.sin(t * 6) * 0.2; ring('#c77cff', 1.9); c.globalAlpha = 1; }
    if (b.turbo > 0) { c.globalAlpha = 0.85; for (let k = 0; k < 3; k++) { const f = (t * 4 + k / 3) % 1; c.fillStyle = `rgba(255,${180 + k * 20},60,${1 - f})`; c.beginPath(); c.ellipse(x - Math.sign(b.vx || 1) * (10 + f * 26) * s * 1.5, y - 4 - f * 6, 5 * (1 - f) * s * 2, 3 * (1 - f) * s * 2, 0, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    if (b.shield > 0) {
      const g = c.createRadialGradient(x, y - 22 * s, r * 0.5, x, y - 22 * s, r * 3.1);
      g.addColorStop(0, 'rgba(120,190,255,0)'); g.addColorStop(0.8, 'rgba(120,190,255,.18)'); g.addColorStop(1, 'rgba(180,225,255,.6)');
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y - 24 * s, r * 3.1, r * 3.4, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(220,240,255,.85)'; c.lineWidth = 2; c.stroke();
    }
    if (b.energy > 0) { for (let k = 0; k < 3; k++) { const f = (t * 1.6 + k / 3) % 1; c.fillStyle = `rgba(255,120,180,${1 - f})`; c.beginPath(); c.arc(x + Math.sin(t * 3 + k * 2) * r * 1.2, y - f * 60 * s - 10, 2.6, 0, TAU); c.fill(); } }
    if (b.bomb > 0) { c.globalAlpha = 0.25 + 0.2 * Math.abs(Math.sin(t * (b.bomb < 2 ? 14 : 6))); c.fillStyle = '#ff4a3a'; c.beginPath(); c.ellipse(x, y, r * 2.2, r * 2.2 * TILT, 0, 0, TAU); c.fill(); c.globalAlpha = 1; }
  }

  private drawName(c: CanvasRenderingContext2D, x: number, y: number, seat: StageSeat, mine: boolean, t: number): void {
    const name = CHAR_NAMES[seat.char];
    const duo = this.o.duo?.() ?? false;
    const col = duo ? (TEAM_COLOR[seat.team] ?? '#fff') : '#ffffff';
    c.font = `800 ${Math.round(13.5)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(name).width + 14;
    c.fillStyle = 'rgba(5,16,40,.72)'; c.beginPath(); c.roundRect?.(x - w / 2, y - 10, w, 20, 10); if (!c.roundRect) c.rect(x - w / 2, y - 10, w, 20); c.fill();
    if (duo) { c.strokeStyle = col; c.lineWidth = 1.8; c.stroke(); }
    c.lineWidth = 3; c.strokeStyle = 'rgba(5,16,40,.9)'; c.strokeText(name, x, y + 0.5);
    c.fillStyle = col; c.fillText(name, x, y + 0.5);
    if (mine) { c.fillStyle = '#34e0cf'; c.beginPath(); const by = y - 17 + Math.sin(t * 6) * 2; c.moveTo(x - 6, by - 6); c.lineTo(x + 6, by - 6); c.lineTo(x, by + 3); c.closePath(); c.fill(); c.lineWidth = 1.6; c.strokeStyle = INK; c.stroke(); }
  }

  private hint(c: CanvasRenderingContext2D, x: number, y: number, text: string, hot: boolean, t: number): void {
    c.font = `900 ${hot ? 17 + Math.sin(t * 14) * 1.5 : 13}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 4; c.strokeStyle = INK; c.strokeText(text, x, y); c.fillStyle = hot ? '#fff36a' : '#cfe8ff'; c.fillText(text, x, y);
  }

  // ── Particles, words ────────────────────────────────────────────────────────

  private updateParticles(c: CanvasRenderingContext2D, dt: number): void {
    const keep: P[] = [];
    for (const p of this.parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const f = p.life / p.max;
      c.save(); c.globalAlpha = Math.max(0, 1 - f);
      switch (p.k) {
        case 'ring': c.strokeStyle = p.color; c.lineWidth = 3 * (1 - f) + 1; c.beginPath(); c.ellipse(p.x, p.y, p.size * (0.3 + f), p.size * (0.3 + f) * TILT, 0, 0, TAU); c.stroke(); break;
        case 'burst': c.fillStyle = p.color; c.translate(p.x, p.y); c.rotate(0.4); { const r = p.size * (0.5 + f * 0.9); c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, rr = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); c.fill(); } break;
        case 'shard': drawShard(c, p.x, p.y, p.size, p.rot, 1 - f); break;
        case 'smoke': c.fillStyle = p.color; c.globalAlpha = (1 - f) * 0.55; c.beginPath(); c.arc(p.x, p.y, p.size * (0.6 + f), 0, TAU); c.fill(); break;
        case 'fire': c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (1 - f * 0.7), 0, TAU); c.fill(); break;
        case 'confetti': c.fillStyle = p.color; c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); break;
        default: c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (p.k === 'snow' ? 0.6 + f * 0.8 : 1 - f * 0.5), 0, TAU); c.fill();
      }
      c.restore();
      keep.push(p);
    }
    this.parts = keep;
  }

  private drawPopups(c: CanvasRenderingContext2D, now: number): void {
    this.popups = this.popups.filter(p => now - p.at < p.dur);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const p of this.popups) {
      const f = (now - p.at) / p.dur;
      c.globalAlpha = f < 0.7 ? 1 : (1 - f) / 0.3;
      c.font = `800 ${p.size}px ${FONT}`; c.lineWidth = 4; c.strokeStyle = 'rgba(5,16,40,.9)';
      const y = p.y - f * 28;
      c.strokeText(p.text, p.x, y); c.fillStyle = p.color; c.fillText(p.text, p.x, y);
    }
    c.globalAlpha = 1;
  }

  private drawBanners(c: CanvasRenderingContext2D, v: View, now: number): void {
    const t = Date.now();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (v.phase === 'count') {
      const n = Math.ceil(v.phaseT - 0.5);
      const f = 1 - ((v.phaseT - 0.5) - Math.floor(v.phaseT - 0.5));
      const txt = n >= 1 ? String(n) : 'მზად!';
      c.save(); c.translate(this.W / 2, this.cy - 10); c.scale(1 + (1 - f) * 0.35, 1 + (1 - f) * 0.35); c.globalAlpha = Math.min(1, 0.4 + f);
      c.font = `900 ${n >= 1 ? 120 : 54}px ${FONT}`; c.lineWidth = 10; c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText(txt, 0, 0); c.fillStyle = n >= 1 ? '#fff' : '#ffd24a'; c.fillText(txt, 0, 0);
      c.restore();
    }
    this.banners = this.banners.filter(b => t - b.at < b.dur);
    this.banners.forEach((b, i) => {
      const f = (t - b.at) / b.dur;
      const pop = f < 0.12 ? 0.6 + (f / 0.12) * 0.5 : f < 0.2 ? 1.1 - (f - 0.12) / 0.08 * 0.1 : 1;
      c.save(); c.translate(this.W / 2, this.cy - this.H * 0.17 + i * 70); c.scale(pop, pop); c.globalAlpha = f > 0.85 ? (1 - f) / 0.15 : 1;
      c.font = `900 ${Math.min(46, this.W / 9)}px ${FONT}`; c.lineWidth = 8; c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText(b.text, 0, 0); c.fillStyle = b.color; c.fillText(b.text, 0, 0);
      if (b.sub) { c.font = `800 ${Math.min(19, this.W / 21)}px ${FONT}`; c.lineWidth = 5; c.strokeText(b.sub, 0, 34); c.fillStyle = '#fff'; c.fillText(b.sub, 0, 34); }
      c.restore();
    });
    void now;
  }
}

/** The colours a crate kind is drawn in, for a legend elsewhere. */
export const crateColor = (k: CrateKind): string => CRATE_COLOR[k].lid;
