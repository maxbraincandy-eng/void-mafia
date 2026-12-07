/**
 * ბალისტიქსი — the conversation between a phone and the server's arena, with nothing in it that draws.
 *
 * The server plays the match and sends a picture of the arena thirty times a second. What a phone shows is made of those
 * pictures in two ways:
 *
 *  - the BALLS and the OTHER bumpers are shown a little behind (INTERP_SECS): between the two pictures that bracket that
 *    moment, so that they glide instead of jumping from picture to picture, and still glide if a picture is late or lost;
 *  - the phone's OWN bumper is moved at once by the very code the server runs (bxCore.movePaddle), from where the thumb
 *    is now, and is drawn a little ahead of the server (the way there and back) — so that a touch is answered on the very
 *    next frame; every new picture puts it right, softly. A press of the shot or the trick is shown at once too.
 *
 * The thumbs go the other way: where the stick is (when it moves, and every so often while it is held), and each press
 * at once. The server numbers nothing but takes the highest number it has heard; the numbers go up and survive a reload
 * (they follow the clock), and a picture says which number it has taken in.
 *
 * What happened (a hit, a goal) comes in the pictures as news, and is handed to the screen when the moment it happened is
 * the moment being shown — not before, or the sound of a hit would come ahead of the hit.
 */

import { movePaddle, paddleFrom, PAD_RANGE, SHOT_CD, SWING_SECS, TRICKS, type Ball, type Paddle, type Seat, type Snap, type BxEvent, type Phase, type ArenaId } from './bxCore';

/** How far behind the latest picture the balls and the others are shown. */
export const INTERP_SECS = 0.07;
/** Past the last picture, a ball is carried on by its speed for this long, and then waits. */
export const MAX_EXTRAP_SECS = 0.15;
/** The phone's own bumper is never shown further ahead than this. */
export const MAX_AHEAD_SECS = 0.4;
export const SEND_GAP_MS = 33;
export const KEEPALIVE_MS = 180;
const KEEP = 30;
/** More than this far from where the server says, the own bumper is put there at once; less, and it glides there. */
const SNAP_DIST = 110;
const SMOOTH_RATE = 7;

export interface Picture { rd: number; s: Snap; a: number[]; ev?: BxEvent[] }

/** What is in the arena at the moment being shown. */
export interface View {
  rd: number;
  /** The world's time of the latest picture. */
  t: number;
  phase: Phase;
  phaseT: number;
  target: number;
  sudden: boolean;
  arena: ArenaId;
  scores: number[];
  combo: number[];
  balls: Ball[];
  paddles: Paddle[];
  /** Balls still to come. */
  queue: number;
}

export interface Thumbs { seq: number; x: number; y: number; dash: number; fire: number }

export interface PipeOpts {
  seats: () => readonly Seat[];
  /** This phone's seat, or −1 for a watcher. */
  mySeat: () => number;
  send: (msg: Thumbs) => void;
  onEvents?: (events: BxEvent[]) => void;
  clock?: () => number;
}

interface Stored { at: number; t: number; s: Snap; ack: number }

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export class Pipe {
  rd = -1;
  private buf: Stored[] = [];
  private off: number | null = null;
  rtt = 90;
  private evQueue: Array<{ t: number; ev: BxEvent }> = [];
  private mine: Paddle | null = null;
  private lastView = 0;
  /** What was pressed here a moment ago, shown before the server's word is in. */
  private localShot = -1e9;
  private localTrick = -1e9;

  private stick = 0;
  private sentStick = 0;
  private lastSentAt = -1e9;
  private seq = 0;
  private readonly clock: () => number;

  constructor(private readonly o: PipeOpts) { this.clock = o.clock ?? (() => Date.now()); }

  reset(): void {
    this.rd = -1; this.buf = []; this.off = null; this.evQueue = []; this.mine = null;
    this.stick = 0; this.sentStick = 0; this.localShot = -1e9; this.localTrick = -1e9;
  }

  get latest(): Snap | null { return this.buf[this.buf.length - 1]?.s ?? null; }
  get pictures(): number { return this.buf.length; }

  // ── Pictures in ───────────────────────────────────────────────────────────────

  ingest(pic: Picture, now: number): void {
    if (pic.rd !== this.rd) { const keep = this.stick; this.reset(); this.rd = pic.rd; this.stick = keep; }
    const s = pic.s;
    const last = this.buf[this.buf.length - 1];
    if (last && s.t <= last.t) return;
    const me = this.o.mySeat();
    this.buf.push({ at: now, t: s.t, s, ack: me >= 0 ? pic.a[me] ?? 0 : 0 });
    if (this.buf.length > KEEP) this.buf.shift();
    const o = now - s.t * 1000;
    this.off = this.off === null ? o : o < this.off ? o : this.off + (o - this.off) * 0.02;
    if (pic.ev?.length) {
      const prev = last?.t ?? s.t;
      const at = prev + (s.t - prev) * 0.5;
      for (const ev of pic.ev) this.evQueue.push({ t: at, ev });
    }
  }

  // ── Thumbs out ────────────────────────────────────────────────────────────────

  setStick(x: number, _y: number = 0, now: number = this.clock()): void {
    this.stick = x;
    this.flush(now, false, 0, 0);
  }

  /** The trick (`dash`) or the shot (`fire`) pressed: it goes at once, and is shown at once. */
  press(kind: 'dash' | 'fire', now: number = this.clock()): void {
    const p = this.mine;
    if (kind === 'fire' && p && p.shotCd <= 0) this.localShot = now;
    if (kind === 'dash' && p && p.abilCd <= 0) this.localTrick = now;
    this.flush(now, true, kind === 'dash' ? 1 : 0, kind === 'fire' ? 1 : 0);
  }

  tick(now: number = this.clock()): void { this.flush(now, false, 0, 0); }

  private flush(now: number, force: boolean, dash: number, fire: number): void {
    const gap = now - this.lastSentAt;
    const moved = Math.abs(this.stick - this.sentStick) > 0.04 || ((this.stick === 0) !== (this.sentStick === 0));
    const held = this.stick !== 0 && gap >= KEEPALIVE_MS;
    if (!force && !(moved && gap >= SEND_GAP_MS) && !held) return;
    if (this.o.mySeat() < 0) return;
    this.seq = Math.max(this.seq + 1, Math.floor(this.clock()));
    this.sentStick = this.stick;
    this.lastSentAt = now;
    this.o.send({ seq: this.seq, x: this.stick, y: 0, dash, fire });
  }

  // ── What to show ──────────────────────────────────────────────────────────────

  view(now: number): View | null {
    const buf = this.buf;
    const latest = buf[buf.length - 1];
    if (!latest) return null;
    const me = this.o.mySeat();
    const off = this.off ?? latest.at - latest.t * 1000;
    const renderT = (now - off) / 1000 - INTERP_SECS;
    let hi = -1;
    for (let i = 0; i < buf.length; i++) if (buf[i]!.t >= renderT) { hi = i; break; }
    const dtFrame = Math.max(0, Math.min(0.1, (now - (this.lastView || now)) / 1000));
    this.lastView = now;

    // the pictures round the moment shown (or the one nearest to it)
    let lo: Stored, up: Stored, k: number, extra = 0;
    if (hi === -1) { lo = up = latest; k = 0; extra = Math.min(MAX_EXTRAP_SECS, Math.max(0, renderT - latest.t)); }
    else if (hi === 0) { lo = up = buf[0]!; k = 0; }
    else { lo = buf[hi - 1]!; up = buf[hi]!; k = (renderT - lo.t) / Math.max(1e-6, up.t - lo.t); }
    const near = k < 0.5 ? lo : up;

    // balls: matched by id between the two pictures; one that is only in one of them is where that picture has it
    const upBalls = new Map(up.s.b.map(b => [b[0], b]));
    const balls: Ball[] = near.s.b.map(nb => {
      const a = lo.s.b.find(b => b[0] === nb[0]), b = upBalls.get(nb[0]);
      if (a && b && lo !== up) {
        // a bounce between the two pictures is not slid across: where the direction changed sharply, the nearer picture is believed
        const turned = a[3] * b[3] + a[4] * b[4] < 0.3 * (Math.hypot(a[3], a[4]) * Math.hypot(b[3], b[4]));
        const jump = Math.hypot(b[1] - a[1], b[2] - a[2]) > 220;
        const t = turned || jump ? (k < 0.5 ? 0 : 1) : k;
        return { id: nb[0], x: lerp(a[1], b[1], t), y: lerp(a[2], b[2], t), vx: lerp(a[3], b[3], t), vy: lerp(a[4], b[4], t), owner: nb[5], hot: nb[6], wait: nb[7] };
      }
      return { id: nb[0], x: nb[1] + nb[3] * extra, y: nb[2] + nb[4] * extra, vx: nb[3], vy: nb[4], owner: nb[5], hot: nb[6], wait: nb[7] };
    });

    // bumpers: the others between the pictures; the phone's own played from its own thumb
    const seats = this.o.seats();
    const paddles: Paddle[] = latest.s.p.map((_, j) => {
      const a = lo.s.p[j]!, b = up.s.p[j]!;
      const nearP = k < 0.5 ? a : b;
      const p = paddleFrom(nearP, j);
      p.u = lerp(a[0], b[0], k); p.vu = lerp(a[1], b[1], k); p.len = lerp(a[2], b[2], k);
      return p;
    });
    if (me >= 0 && me < paddles.length && latest.s.ph === 'play' && !paddles[me]!.gone) {
      const srv = paddleFrom(latest.s.p[me]!, me);
      const ahead = Math.min(MAX_AHEAD_SECS, Math.max(0, (now - latest.at) / 1000 + this.rtt / 1000));
      const target = Math.max(-PAD_RANGE, Math.min(PAD_RANGE, srv.u + srv.vu * ahead));
      if (!this.mine || Math.abs(this.mine.u - target) > SNAP_DIST) this.mine = { ...srv, u: target };
      const m = this.mine;
      movePaddle(m, this.stick, dtFrame);
      const f = 1 - Math.exp(-SMOOTH_RATE * dtFrame);
      m.u += (target - m.u) * f;
      // the timers are the server's (decayed to now), except for a press the server has not answered yet
      const age = Math.max(0, (now - latest.at) / 1000);
      m.shotCd = Math.max(0, srv.shotCd - age); m.swing = Math.max(0, srv.swing - age);
      m.abilCd = Math.max(0, srv.abilCd - age); m.abilT = Math.max(0, srv.abilT - age);
      m.len = srv.len; m.gone = false;
      const char = seats[me]?.char;
      const sShot = (now - this.localShot) / 1000;
      if (sShot >= 0 && sShot < 0.25 && m.shotCd <= 0) { m.shotCd = SHOT_CD - sShot; m.swing = Math.max(0, SWING_SECS - sShot); }
      const sTr = (now - this.localTrick) / 1000;
      if (char && sTr >= 0 && sTr < 0.25 && m.abilCd <= 0) { m.abilCd = TRICKS[char].cd - sTr; m.abilT = Math.max(0, TRICKS[char].dur - sTr); }
      paddles[me] = { ...m };
    } else this.mine = null;

    // news whose moment has come
    if (this.evQueue.length) {
      const due: BxEvent[] = [];
      let i = 0;
      while (i < this.evQueue.length && this.evQueue[i]!.t <= renderT + 1e-9) due.push(this.evQueue[i++]!.ev);
      if (i > 0) { this.evQueue.splice(0, i); this.o.onEvents?.(due); }
      while (this.evQueue.length && this.evQueue[0]!.t < latest.t - 1) this.evQueue.shift();
    }

    const s = latest.s;
    return { rd: this.rd, t: s.t, phase: s.ph, phaseT: s.pt, target: s.tg, sudden: s.sd, arena: s.ar, scores: s.sc, combo: s.cb, balls, paddles, queue: s.q };
  }
}
