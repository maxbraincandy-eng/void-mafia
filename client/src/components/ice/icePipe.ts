/**
 * ყინულის ბიძგი — the conversation between a phone and the server's ice, with nothing in it that draws.
 *
 * The server plays the round and sends a picture of the ice thirty times a second. What a phone shows is made of those
 * pictures in two ways:
 *
 *  - the OTHERS are shown a little behind (INTERP_SECS): between the two pictures that bracket that moment, so that
 *    they glide instead of jumping from picture to picture, and still glide if a picture is late or lost;
 *  - the phone's OWN body is shown where the server will have it when the thumbs of this very moment get there: from
 *    the latest picture it is played forward — with the same steering code the server runs (iceCore.predictBody) —
 *    through every thumb the server has not heard yet, each at the moment it will take effect, so that a touch is
 *    answered on the very next frame and the body goes on accelerating while the server is still being told.
 *    Every new picture puts it right, softly.
 *
 * The thumbs go the other way: where the stick is (when it moves, and every so often while it is held), and each
 * dodge or fire press at once. The server numbers nothing but takes the highest number it has heard; the numbers go up
 * and survive a reload (they follow the clock), and a picture says which number it has taken in, so a dodge that the
 * server has not heard yet can still be shown.
 *
 * What happened (a bump, a block breaking, a bomb) comes in the pictures as news, and is handed to the screen when the
 * moment it happened is the moment being shown — not before, or the sound of a hit would come ahead of the hit.
 */

import {
  bodyFrom, segFrom, predictBody, crateKindOf, DT, type Body, type Seat, type Snap, type BodySnap, type IceEvent, type Phase, type CrateKind, type Input,
} from './iceCore';

/** How far behind the latest picture the others are shown. */
export const INTERP_SECS = 0.07;
/** Past the last picture, a body is carried on by its speed for this long, and then waits. */
export const MAX_EXTRAP_SECS = 0.15;
/** The phone's own body is never played further ahead than this. */
export const MAX_AHEAD_SECS = 0.5;
/** The stick is sent at most this often when it moves, and at least this often while it is held. */
export const SEND_GAP_MS = 33;
export const KEEPALIVE_MS = 180;
const KEEP = 30;
/** More than this far from where the server says, the own body is put there at once; less, and it glides there. */
const SNAP_DIST = 70;
const SMOOTH_RATE = 24;

export interface Picture { rd: number; s: Snap; a: number[]; ev?: IceEvent[] }

export interface ViewCrate { id: number; kind: CrateKind; x: number; y: number; drop: number }
export interface ViewRocket { id: number; x: number; y: number; vx: number; vy: number; owner: number }

/** What is on the ice at the moment being shown. */
export interface View {
  rd: number;
  /** The world's time of the latest picture. */
  t: number;
  phase: Phase;
  phaseT: number;
  /** Seconds left of the round. */
  clock: number;
  sudden: boolean;
  radius: number;
  seg: boolean[];
  bodies: Body[];
  /** Seconds each body has been in the state it shows (a fall, a hang): the stage animates by it. */
  since: number[];
  crates: ViewCrate[];
  rockets: ViewRocket[];
}

export interface Thumbs { seq: number; x: number; y: number; dash: number; fire: number }

export interface PipeOpts {
  /** Who sits where: the seat order is the body order. */
  seats: () => readonly Seat[];
  /** This phone's seat, or −1 for a watcher. */
  mySeat: () => number;
  /** Where the thumbs go. */
  send: (msg: Thumbs) => void;
  /** What happened, at the moment it is shown. */
  onEvents?: (events: IceEvent[]) => void;
  /** The wall clock: milliseconds. (A test holds its own.) */
  clock?: () => number;
}

interface Stored { at: number; t: number; s: Snap; ack: number }

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export class Pipe {
  /** The round the pictures belong to; a new one starts them again. */
  rd = -1;
  private buf: Stored[] = [];
  /** Client time minus world time (ms), the smallest seen: the quickest a picture has come. */
  private off: number | null = null;
  /** The way to the server and back, ms. */
  rtt = 90;
  private bodies: Body[] = [];
  private states: Array<{ state: string; at: number } | null> = [];
  private evQueue: Array<{ t: number; ev: IceEvent }> = [];
  private self: { x: number; y: number } | null = null;
  private lastView = 0;

  private stick = { x: 0, y: 0 };
  private sent = { x: 0, y: 0 };
  private lastSentAt = -1e9;
  private seq = 0;
  /** What was sent and the server has not said it has taken in: when, the stick, and whether it carried a dodge. */
  private pending: Array<{ seq: number; at: number; x: number; y: number; dash: boolean }> = [];
  /** The stick the server is steering this phone's body by, as of the latest picture (the last message it has taken in). */
  private applied = { x: 0, y: 0 };
  private readonly clock: () => number;

  constructor(private readonly o: PipeOpts) { this.clock = o.clock ?? (() => Date.now()); }

  /** Forget everything: another room, or the round begins again. */
  reset(): void {
    this.rd = -1; this.buf = []; this.off = null; this.bodies = []; this.states = []; this.evQueue = []; this.self = null;
    this.pending = []; this.applied = { x: 0, y: 0 }; this.stick = { x: 0, y: 0 }; this.sent = { x: 0, y: 0 };
  }

  get latest(): Snap | null { return this.buf[this.buf.length - 1]?.s ?? null; }
  get pictures(): number { return this.buf.length; }

  // ── Pictures in ───────────────────────────────────────────────────────────────

  ingest(pic: Picture, now: number): void {
    if (pic.rd !== this.rd) {
      // A new round: its ice is a new thing, and so is everything that was built on the last.
      const keepStick = this.stick;
      this.reset();
      this.rd = pic.rd;
      this.stick = keepStick;
    }
    const s = pic.s;
    const last = this.buf[this.buf.length - 1];
    if (last && s.t <= last.t) return;                                         // late, and older than one already seen
    const me = this.o.mySeat();
    const ack = me >= 0 ? pic.a[me] ?? 0 : 0;
    this.buf.push({ at: now, t: s.t, s, ack });
    if (this.buf.length > KEEP) this.buf.shift();
    const o = now - s.t * 1000;
    this.off = this.off === null ? o : o < this.off ? o : this.off + (o - this.off) * 0.02;
    if (me >= 0) {
      const done = this.pending.filter(p => p.seq <= ack);
      if (done.length) this.applied = { x: done[done.length - 1]!.x, y: done[done.length - 1]!.y };
      this.pending = this.pending.filter(p => p.seq > ack);
    }
    if (pic.ev?.length) {
      const prev = last?.t ?? s.t;
      const at = prev + (s.t - prev) * 0.5;
      for (const ev of pic.ev) this.evQueue.push({ t: at, ev });
    }
  }

  // ── Thumbs out ────────────────────────────────────────────────────────────────

  /** Where the stick is now (−1…1 each way). */
  setStick(x: number, y: number, now: number = this.clock()): void {
    this.stick = { x, y };
    this.flush(now, false, 0, 0);
  }

  /** Dodge or fire pressed: it goes at once, and a dodge is remembered until the server says it has heard it. */
  press(kind: 'dash' | 'fire', now: number = this.clock()): void {
    this.flush(now, true, kind === 'dash' ? 1 : 0, kind === 'fire' ? 1 : 0);
  }

  /** Called every frame: a stick that is held is repeated, so that the server knows the phone is still there. */
  tick(now: number = this.clock()): void { this.flush(now, false, 0, 0); }

  private flush(now: number, force: boolean, dash: number, fire: number): void {
    const gap = now - this.lastSentAt;
    const moved = Math.hypot(this.stick.x - this.sent.x, this.stick.y - this.sent.y) > 0.04
      || ((this.stick.x === 0 && this.stick.y === 0) !== (this.sent.x === 0 && this.sent.y === 0));
    const held = (this.stick.x !== 0 || this.stick.y !== 0) && gap >= KEEPALIVE_MS;
    if (!force && !(moved && gap >= SEND_GAP_MS) && !held) return;
    if (this.o.mySeat() < 0) return;
    this.seq = Math.max(this.seq + 1, Math.floor(this.clock()));
    this.sent = { ...this.stick };
    this.lastSentAt = now;
    this.pending.push({ seq: this.seq, at: now, x: this.stick.x, y: this.stick.y, dash: !!dash });
    if (this.pending.length > 120) this.pending.splice(0, this.pending.length - 120);
    this.o.send({ seq: this.seq, x: this.stick.x, y: this.stick.y, dash, fire });
  }

  // ── What to show ──────────────────────────────────────────────────────────────

  /** The ice as it is to be drawn at `now`; null before the first picture. */
  view(now: number): View | null {
    const buf = this.buf;
    const latest = buf[buf.length - 1];
    if (!latest) return null;
    const seats = this.o.seats();
    const me = this.o.mySeat();
    const off = this.off ?? latest.at - latest.t * 1000;
    const renderT = (now - off) / 1000 - INTERP_SECS;

    // the two pictures round the moment shown
    let hi = -1;
    for (let i = 0; i < buf.length; i++) if (buf[i]!.t >= renderT) { hi = i; break; }
    const frame = (dt: number) => Math.max(0, Math.min(0.1, dt));
    const dtFrame = frame((now - (this.lastView || now)) / 1000);
    this.lastView = now;

    const n = latest.s.b.length;
    const out: Body[] = [];
    const since: number[] = [];
    for (let j = 0; j < n; j++) {
      let a: BodySnap, b: BodySnap, k: number, extra = 0;
      if (hi === -1) { a = b = latest.s.b[j]!; k = 0; extra = Math.min(MAX_EXTRAP_SECS, Math.max(0, renderT - latest.t)); }
      else if (hi === 0) { a = b = buf[0]!.s.b[j]!; k = 0; }
      else {
        const lo = buf[hi - 1]!, up = buf[hi]!;
        a = lo.s.b[j]!; b = up.s.b[j]!;
        k = (renderT - lo.t) / Math.max(1e-6, up.t - lo.t);
      }
      const near = k < 0.5 ? a : b;
      const body = bodyFrom(near, this.bodies[j], seats[j]);
      // somebody who has just left the ice (fall, hang) is not slid from where they were to where they are
      const jump = a[5] !== b[5];
      body.x = jump ? near[1] : lerp(a[1], b[1], k) + (near[5] === 0 ? near[3] * extra : 0);
      body.y = jump ? near[2] : lerp(a[2], b[2], k) + (near[5] === 0 ? near[4] * extra : 0);
      body.vx = lerp(a[3], b[3], k); body.vy = lerp(a[4], b[4], k);
      body.size = lerp(a[6], b[6], k); body.stamina = lerp(a[7], b[7], k); body.facing = lerpAngle(a[8], b[8], k);
      this.bodies[j] = body;
      const st = this.states[j];
      if (!st || st.state !== body.state) this.states[j] = { state: body.state, at: now };
      since[j] = (now - this.states[j]!.at) / 1000;
      out[j] = body;
    }

    // the phone's own body: from the latest picture, played forward
    const lateSnap = latest.s;
    if (me >= 0 && me < n && lateSnap.ph === 'play' && lateSnap.b[me]![5] === 0) {
      const scratch = bodyFrom(lateSnap.b[me]!, undefined, seats[me]);
      const world = { seg: segFrom(lateSnap.sg), radius: lateSnap.rd, sudden: lateSnap.sd };
      // The picture is `age` old, and the thumbs of this moment reach the server `rtt` after the picture's own moment plus its age:
      // that is where the body is shown. Each thumb the server has not taken in takes effect at its own moment on the way there.
      const ahead = Math.min(MAX_AHEAD_SECS, Math.max(0, (now - latest.at) / 1000 + this.rtt / 1000));
      const effective = (at: number) => Math.min(ahead, Math.max(0, (at - latest.at) / 1000 + this.rtt / 1000));
      const input: Input = { x: this.applied.x, y: this.applied.y, dash: 0, fire: 0 };
      let at = 0;
      const playTo = (to: number): void => {
        while (to - at > 1e-9) { const len = Math.min(DT, to - at); predictBody(scratch, input, len, world); at += len; }
      };
      for (const p of this.pending) {
        playTo(effective(p.at));
        input.x = p.x; input.y = p.y;
        if (p.dash) predictBody(scratch, { x: p.x, y: p.y, dash: 1, fire: 0 }, 1e-6, world);
      }
      playTo(ahead);
      const mine = out[me]!;
      if (!this.self || Math.hypot(scratch.x - this.self.x, scratch.y - this.self.y) > SNAP_DIST || mine.state !== 'alive') this.self = { x: scratch.x, y: scratch.y };
      else {
        const f = 1 - Math.exp(-SMOOTH_RATE * dtFrame);
        this.self = { x: this.self.x + (scratch.x - this.self.x) * f, y: this.self.y + (scratch.y - this.self.y) * f };
      }
      // (the latest picture says it is on the ice: whatever the moment shown said about it, it is not hanging any more)
      mine.state = 'alive';
      if (this.states[me]?.state !== 'alive') { this.states[me] = { state: 'alive', at: now }; since[me] = 0; }
      mine.x = this.self.x; mine.y = this.self.y; mine.vx = scratch.vx; mine.vy = scratch.vy;
      mine.stamina = scratch.stamina; mine.charging = scratch.charging; mine.stun = scratch.stun; mine.size = scratch.size; mine.facing = scratch.facing;
    } else this.self = null;

    // news whose moment has come
    if (this.evQueue.length) {
      const due: IceEvent[] = [];
      let i = 0;
      while (i < this.evQueue.length && this.evQueue[i]!.t <= renderT + 1e-9) due.push(this.evQueue[i++]!.ev);
      if (i > 0) { this.evQueue.splice(0, i); this.o.onEvents?.(due); }
      // a picture that was lost may leave news that will never be "due": nothing is kept for more than a second
      while (this.evQueue.length && this.evQueue[0]!.t < latest.t - 1) this.evQueue.shift();
    }

    // crates and rockets: whichever picture is nearer; rockets carried on by their speed to the moment shown
    const near = hi === -1 ? latest : hi === 0 ? buf[0]! : (renderT - buf[hi - 1]!.t < buf[hi]!.t - renderT ? buf[hi - 1]! : buf[hi]!);
    return {
      rd: this.rd, t: latest.t, phase: latest.s.ph, phaseT: latest.s.pt, clock: latest.s.cl, sudden: latest.s.sd, radius: near.s.rd, seg: segFrom(near.s.sg),
      bodies: out, since,
      crates: near.s.c.map(c => ({ id: c[0], kind: crateKindOf(c[1]), x: c[2], y: c[3], drop: c[4] })),
      rockets: near.s.r.map(r => { const dt = renderT - near.t; return { id: r[0], x: r[1] + r[3] * dt, y: r[2] + r[4] * dt, vx: r[3], vy: r[4], owner: r[5] }; }),
    };
  }
}
