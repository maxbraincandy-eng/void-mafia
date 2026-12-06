/**
 * თოკო და ქაშაყუნები — ბადის დერბი: the rules of one round, and nothing else.
 *
 * Everybody in a room plays the same lake (one seed) at the same moment, each on their own phone. A throw
 * of the net is the only thing a player does: where, and when. Everything else — which fish swim where,
 * what a net closes over, what it is worth — is worked out from the seed and the throws, here, and the
 * server works it out again from the throws it is sent. So the points are never taken from a phone: they are
 * what the lake says those throws came to.
 *
 * THE SAME FILE RUNS ON THE PHONE AND ON THE SERVER (server/src/services/derbyCore.ts is a copy of this one,
 * and a test fails the moment they differ). That is why nothing in it may depend on where it runs:
 * only + − × ÷ and integer maths (no sin, cos, pow, exp — their last digit differs between engines), no
 * Date, no Math.random, no drawing and no sound. The pictures and the sounds are made by whatever watches
 * the events this hands out.
 *
 * THE LAKE
 * ────────
 * 600 wide, 800 deep (units, not pixels). The top of it is the surface (y 0), where the ducks swim; the
 * fish are below. Time is whole milliseconds since the round began. A fish's place is a function of time,
 * so any moment can be asked about at any time and answers the same.
 *
 * THE THROW
 * ─────────
 * Press the water and the net flies; FLIGHT_MS later it closes over a circle — whatever is inside the circle
 * then is caught. Misses cost nothing but the moment: after a throw the arm needs COOLDOWN_MS.
 *   • a throw that catches something good raises the combo by the number of good things caught;
 *     a throw that catches nothing, or any rubbish, breaks it.
 *   • the combo is worth up to ×5 (every 5 in a row, one more);
 *   • two or more in one net pay a bonus; the last LAST_MS of the round are the golden hour (everything ×2);
 *   • bubbles are caught like fish and give a power for a while: a bigger net, quick hands, a magnet, fireworks.
 *   • the catfish is too big for one net: the first throw wounds it, a second within WOUND_MS lands it.
 */

// ── The numbers ─────────────────────────────────────────────────────────────

/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not score each other's rounds. */
export const ENGINE = 1;

export const W = 600;
export const H = 800;
export const ROUND_MS = 75_000;
/** The golden hour: this long before the end, everything is worth double. */
export const LAST_MS = 15_000;
export const FLIGHT_MS = 250;
export const COOLDOWN_MS = 550;
export const QUICK_COOLDOWN_MS = 160;
export const NET_R = 68;
export const BIG_NET_R = 118;
export const MAGNET_R = 92;
export const FIREWORK_R = 330;
export const SMALL_NET_R = 40;
export const WOUND_MS = 2600;
export const BIG_THROWS = 3;
export const QUICK_MS = 5000;
export const MAGNET_MS = 8000;
export const STUN_MS = 3500;
export const MAX_THROWS = 200;

// ── What swims ──────────────────────────────────────────────────────────────

export const FISH_KINDS = ['sprat', 'red', 'trout', 'carp', 'golden', 'catfish'] as const;
export const JUNK_KINDS = ['boot', 'can', 'duck', 'puffer'] as const;
export const BUBBLE_KINDS = ['big', 'quick', 'magnet', 'firework'] as const;
export type FishKind = typeof FISH_KINDS[number];
export type JunkKind = typeof JUNK_KINDS[number];
export type BubbleKind = typeof BUBBLE_KINDS[number];
export type Kind = FishKind | JunkKind;

export interface KindDef { r: number; pts: number; good: boolean }
export const KINDS: Record<Kind, KindDef> = {
  sprat:   { r: 14, pts: 10,  good: true },
  red:     { r: 18, pts: 25,  good: true },
  trout:   { r: 20, pts: 45,  good: true },
  carp:    { r: 34, pts: 80,  good: true },
  golden:  { r: 17, pts: 250, good: true },
  catfish: { r: 52, pts: 400, good: true },
  boot:    { r: 18, pts: -15, good: false },
  can:     { r: 13, pts: -10, good: false },
  duck:    { r: 24, pts: -30, good: false },
  puffer:  { r: 22, pts: 0,   good: false },
};

/** One thing that swims: where it begins, how it moves, when it is there. All integers, so it is exact. */
export interface Swimmer {
  id: number;
  kind: Kind;
  /** The moment it appears, and the moment it has left (ms). */
  t0: number;
  t1: number;
  /** Where it is at t0, and how it moves: straight at vx units a second, with a wobble across (see posOf). */
  x0: number;
  y0: number;
  vx: number;
  amp: number;
  period: number;
  phase: number;
  /** A golden fish does not swim straight: its way is a list of points [ms since t0, x, y], and it goes along them. */
  path?: Array<[number, number, number]>;
}
export interface Bubble { id: number; kind: BubbleKind; t0: number; x: number; y0: number; vy: number; t1: number }
export interface Schedule { swimmers: Swimmer[]; bubbles: Bubble[] }

// ── The random numbers (mulberry32: only integer maths and one division) ────

export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KIND_RANGE: Record<Kind, { v: [number, number] }> = {
  sprat: { v: [85, 150] }, red: { v: [70, 120] }, trout: { v: [140, 205] }, carp: { v: [38, 70] },
  golden: { v: [190, 230] }, catfish: { v: [30, 40] }, boot: { v: [18, 46] }, can: { v: [18, 46] },
  duck: { v: [36, 60] }, puffer: { v: [55, 100] },
};

// ── The schedule: the lake for a seed ───────────────────────────────────────

const cache = new Map<number, Schedule>();

export function buildSchedule(seed: number): Schedule {
  const seen = cache.get(seed);
  if (seen) return seen;
  const R = rng(seed);
  const ri = (a: number, b: number): number => a + Math.floor(R() * (b - a + 1));
  const swimmers: Swimmer[] = [];
  let nextId = 1;

  const lane = (): number => 130 + 40 * ri(0, 15);                   // 130 … 730
  const add = (s: Omit<Swimmer, 'id' | 't1'> & { t1?: number }): Swimmer => {
    const span = 700 + 130;
    const dur = s.vx === 0 ? 0 : Math.ceil((span / Math.abs(s.vx)) * 1000);
    const sw: Swimmer = { ...s, id: nextId++, t1: s.t1 ?? s.t0 + dur };
    swimmers.push(sw);
    return sw;
  };
  const enter = (kind: Kind, t0: number, y0: number, dir: number, speed: number, extra: Partial<Swimmer> = {}): Swimmer =>
    add({ kind, t0, x0: dir > 0 ? -60 : W + 60, y0, vx: dir * speed, amp: ri(5, 20), period: ri(1800, 3400), phase: ri(0, 999), ...extra });

  // Waves: a school, a pair, a single — the gap between them shrinks as the round goes on.
  let t = 500;
  while (t < ROUND_MS - 3500) {
    const late = t / ROUND_MS;                                      // 0 → 1
    const roll = R();
    const dir = R() < 0.5 ? -1 : 1;
    const y = lane();
    if (roll < 0.34) {                                              // a school of sprats
      const n = ri(4, 9);
      const v = ri(KIND_RANGE.sprat.v[0], KIND_RANGE.sprat.v[1]);
      for (let i = 0; i < n; i++) enter('sprat', t + i * 170 + ri(0, 110), y + ri(-42, 42), dir, v + ri(-8, 8));
    } else if (roll < 0.54) {                                       // reds, in twos and threes
      const n = ri(2, 3);
      const v = ri(KIND_RANGE.red.v[0], KIND_RANGE.red.v[1]);
      for (let i = 0; i < n; i++) enter('red', t + i * 260, y + ri(-24, 24), dir, v);
    } else if (roll < 0.70 && late > 0.12) {                        // a trout: quick, alone
      enter('trout', t, y, dir, ri(KIND_RANGE.trout.v[0], KIND_RANGE.trout.v[1]));
    } else if (roll < 0.80 && late > 0.18) {                        // a carp: big, slow
      enter('carp', t, 300 + 40 * ri(0, 10), dir, ri(KIND_RANGE.carp.v[0], KIND_RANGE.carp.v[1]));
    } else if (roll < 0.88) {                                       // boots and tins drift about
      enter(R() < 0.5 ? 'boot' : 'can', t, lane(), dir, ri(18, 46));
    } else if (roll < 0.94) {                                       // the duck, on the top
      enter('duck', t, 64, dir, ri(36, 60), { amp: 3, period: 2200 });
    } else {                                                        // the puffer
      enter('puffer', t, lane(), dir, ri(55, 100));
    }
    const gap = ri(Math.round(700 - 330 * late), Math.round(1500 - 700 * late));
    t += gap;
  }

  // Golden sprats: seven, spread over the round, each on a zig-zag of its own.
  for (let g = 0; g < 7; g++) {
    const t0 = 4500 + g * 9000 + ri(0, 3500);
    const dir = R() < 0.5 ? -1 : 1;
    let x = dir > 0 ? -50 : W + 50;
    let y = 140 + ri(0, 560);
    const path: Array<[number, number, number]> = [[0, x, y]];
    let at = 0;
    for (let k = 0; k < 6; k++) {
      const leg = ri(900, 1500);
      x += dir * ri(70, 130);
      y = Math.min(740, Math.max(130, y + ri(-230, 230)));
      at += leg;
      path.push([at, x, y]);
    }
    // and out the far side
    at += 900;
    path.push([at, dir > 0 ? W + 70 : -70, y]);
    add({ kind: 'golden', t0, t1: t0 + at, x0: path[0]![1], y0: path[0]![2], vx: 0, amp: 0, period: 1, phase: 0, path });
  }

  // The catfish: once, about half way through, slowly across the deep.
  const cdir = R() < 0.5 ? -1 : 1;
  enter('catfish', 34_000 + ri(0, 5000), 560 + ri(0, 120), cdir, ri(KIND_RANGE.catfish.v[0], KIND_RANGE.catfish.v[1]), { amp: 10, period: 3600 });

  // Bubbles: rise from the bottom, nine of them, four kinds in turn.
  const bubbles: Bubble[] = [];
  for (let b = 0; b < 9; b++) {
    const t0 = 5000 + b * 7000 + ri(0, 2500);
    const vy = ri(80, 110);
    bubbles.push({ id: 1000 + b, kind: BUBBLE_KINDS[(b + ri(0, 3)) % BUBBLE_KINDS.length]!, t0, x: ri(70, W - 70), y0: H + 30, vy, t1: t0 + Math.ceil(((H + 60) / vy) * 1000) });
  }

  swimmers.sort((a, b) => a.t0 - b.t0 || a.id - b.id);
  const sched: Schedule = { swimmers, bubbles };
  if (cache.size > 24) cache.delete(cache.keys().next().value as number);
  cache.set(seed, sched);
  return sched;
}

// ── Where a thing is at a moment ────────────────────────────────────────────

/** A triangle wave in [-1, 1]: u is in turns. Only + − × ÷, so it is the same everywhere. */
function tri(u: number): number {
  const f = u - Math.floor(u);
  const a = f < 0.5 ? f : 1 - f;                                    // 0 … 0.5 … 0
  return 4 * a - 1;                                                 // -1 … 1 … -1
}

export function posOf(s: Swimmer, t: number): { x: number; y: number } | null {
  if (t < s.t0 || t > s.t1) return null;
  const dt = t - s.t0;
  if (s.path) {
    const p = s.path;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1]!, b = p[i]!;
      if (dt <= b[0]) {
        const k = (dt - a[0]) / (b[0] - a[0]);
        return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k };
      }
    }
    const last = p[p.length - 1]!;
    return { x: last[1], y: last[2] };
  }
  return { x: s.x0 + (s.vx * dt) / 1000, y: s.y0 + s.amp * tri(dt / s.period + s.phase / 1000) };
}

export function bubbleAt(b: Bubble, t: number): { x: number; y: number } | null {
  if (t < b.t0 || t > b.t1) return null;
  return { x: b.x + 14 * tri((t - b.t0) / 2400), y: b.y0 - (b.vy * (t - b.t0)) / 1000 };
}

// ── Score ──────────────────────────────────────────────────────────────────

export const multOf = (combo: number): number => Math.min(5, 1 + Math.floor(Math.max(0, combo) / 5));
export const goldenHour = (t: number): boolean => t >= ROUND_MS - LAST_MS;
/** The bonus for catching several good things in one net: for the 2nd, the 3rd… */
export const MULTI_BONUS = 15;

// ── The events: what the screen and the speakers are told ───────────────────

export type DerbyEvent =
  | { type: 'throw'; t: number; x: number; y: number; r: number; closeAt: number }
  | { type: 'miss'; t: number; x: number; y: number; closeAt: number }
  | { type: 'catch'; t: number; closeAt: number; id: number; kind: Kind; x: number; y: number; pts: number; mult: number; golden: boolean }
  | { type: 'wound'; t: number; closeAt: number; id: number; x: number; y: number }
  | { type: 'junk'; t: number; closeAt: number; id: number; kind: JunkKind; x: number; y: number; pts: number }
  | { type: 'stun'; t: number; closeAt: number; until: number }
  | { type: 'bubble'; t: number; closeAt: number; id: number; kind: BubbleKind; x: number; y: number }
  | { type: 'multi'; t: number; closeAt: number; n: number; bonus: number }
  | { type: 'combo'; t: number; closeAt: number; combo: number; mult: number; broke: boolean }
  | { type: 'firework'; t: number; closeAt: number; x: number; y: number; r: number };

/** The throws as they are reported: when (ms into the round) and where (units). */
export interface Cast { t: number; x: number; y: number }

export interface Throw {
  t: number;
  closeAt: number;
  x: number;
  y: number;
  r: number;
  events: DerbyEvent[];
  gained: number;
  score: number;
  combo: number;
}

export interface Tally {
  score: number;
  throws: number;
  hits: number;
  bestCombo: number;
  caught: Partial<Record<FishKind, number>>;
  junk: Partial<Record<JunkKind, number>>;
  bubbles: Partial<Record<BubbleKind, number>>;
  /** Throws that were refused (too soon, too many, outside the round, outside the lake). */
  refused: number;
}

export class Run {
  readonly seed: number;
  readonly schedule: Schedule;
  score = 0;
  combo = 0;
  bestCombo = 0;
  throws = 0;
  hits = 0;
  refused = 0;
  lastT = -1e9;
  stunUntil = -1;
  quickUntil = -1;
  magnetUntil = -1;
  bigLeft = 0;
  readonly gone = new Set<number>();
  readonly wounded = new Map<number, number>();
  readonly caught: Partial<Record<FishKind, number>> = {};
  readonly junk: Partial<Record<JunkKind, number>> = {};
  readonly bubbles: Partial<Record<BubbleKind, number>> = {};
  readonly log: Throw[] = [];

  constructor(seed: number) { this.seed = seed | 0; this.schedule = buildSchedule(this.seed); }

  /** When the arm is ready for the next throw. */
  readyAt(): number { return this.lastT + (this.lastT < this.quickUntil ? QUICK_COOLDOWN_MS : COOLDOWN_MS); }

  /** May a throw be made at t? (The screen greys the water while this is false.) */
  canThrow(t: number): boolean {
    return t >= 0 && t < ROUND_MS - FLIGHT_MS && t >= this.readyAt() && this.throws < MAX_THROWS;
  }

  /** The radius the net would close over, if thrown at t. */
  radiusAt(t: number): number {
    if (this.bigLeft > 0) return BIG_NET_R;
    if (t < this.magnetUntil) return MAGNET_R;
    if (t < this.stunUntil) return SMALL_NET_R;
    return NET_R;
  }

  /** Throw the net at (x, y), at t. Returns what it came to, or null if it was not allowed. */
  throwNet(t: number, x: number, y: number): Throw | null {
    t = Math.round(t); x = Math.round(x); y = Math.round(y);
    if (!(x >= 0 && x <= W && y >= 0 && y <= H) || !this.canThrow(t)) { this.refused++; return null; }
    const closeAt = t + FLIGHT_MS;
    const events: DerbyEvent[] = [];
    const wasQuick = t < this.quickUntil;
    const r = this.radiusAt(t);
    const usedBig = this.bigLeft > 0;
    if (usedBig) this.bigLeft--;
    this.throws++;
    this.lastT = t;
    events.push({ type: 'throw', t, x, y, r, closeAt });

    // What is inside the circle when it closes.
    const sch = this.schedule;
    const inHour = goldenHour(closeAt);
    const got: Array<{ s: Swimmer; px: number; py: number }> = [];
    const magnet = t < this.magnetUntil;
    let cx = x, cy = y;
    if (magnet) {                                                   // the magnet leans the net toward the nearest good fish, a little
      let bd = 1e18, bx = x, by = y;
      for (const s of sch.swimmers) {
        if (this.gone.has(s.id) || !KINDS[s.kind].good) continue;
        const p = posOf(s, closeAt); if (!p) continue;
        const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
        if (d < bd && d <= 160 * 160) { bd = d; bx = p.x; by = p.y; }
      }
      if (bd < 1e18) { cx = x + Math.round((bx - x) * 0.4); cy = y + Math.round((by - y) * 0.4); }
    }
    for (const s of sch.swimmers) {
      if (s.t0 > closeAt) break;
      if (this.gone.has(s.id)) continue;
      const p = posOf(s, closeAt); if (!p) continue;
      const dx = p.x - cx, dy = p.y - cy;
      if (dx * dx + dy * dy <= r * r) got.push({ s, px: p.x, py: p.y });
    }

    let gained = 0;
    let good = 0;
    let rubbish = false;
    const hour = inHour ? 2 : 1;
    const mult0 = multOf(this.combo);
    for (const { s, px, py } of got) {
      const def = KINDS[s.kind];
      if (s.kind === 'catfish') {
        const first = this.wounded.get(s.id);
        if (first === undefined || closeAt - first > WOUND_MS) {    // the first throw only wounds it
          this.wounded.set(s.id, closeAt);
          events.push({ type: 'wound', t, closeAt, id: s.id, x: px, y: py });
          continue;
        }
      }
      this.gone.add(s.id);
      if (def.good) {
        good++;
        const pts = Math.round(def.pts * mult0 * hour);
        gained += pts;
        this.caught[s.kind as FishKind] = (this.caught[s.kind as FishKind] ?? 0) + 1;
        events.push({ type: 'catch', t, closeAt, id: s.id, kind: s.kind, x: px, y: py, pts, mult: mult0, golden: inHour });
      } else {
        rubbish = true;
        const pts = Math.round(def.pts * hour);
        gained += pts;
        this.junk[s.kind as JunkKind] = (this.junk[s.kind as JunkKind] ?? 0) + 1;
        events.push({ type: 'junk', t, closeAt, id: s.id, kind: s.kind as JunkKind, x: px, y: py, pts });
        if (s.kind === 'puffer') {
          this.stunUntil = closeAt + STUN_MS;
          events.push({ type: 'stun', t, closeAt, until: this.stunUntil });
        }
      }
    }

    // Bubbles inside the circle.
    for (const b of sch.bubbles) {
      if (b.t0 > closeAt) break;
      if (this.gone.has(b.id)) continue;
      const p = bubbleAt(b, closeAt); if (!p) continue;
      const dx = p.x - cx, dy = p.y - cy;
      if (dx * dx + dy * dy > (r + 14) * (r + 14)) continue;
      this.gone.add(b.id);
      this.bubbles[b.kind] = (this.bubbles[b.kind] ?? 0) + 1;
      events.push({ type: 'bubble', t, closeAt, id: b.id, kind: b.kind, x: p.x, y: p.y });
      if (b.kind === 'big') this.bigLeft = BIG_THROWS;
      else if (b.kind === 'quick') this.quickUntil = Math.max(this.quickUntil, closeAt + QUICK_MS);
      else if (b.kind === 'magnet') this.magnetUntil = Math.max(this.magnetUntil, closeAt + MAGNET_MS);
      else {                                                        // fireworks: everything good, near the centre of the lake, goes
        events.push({ type: 'firework', t, closeAt, x: p.x, y: p.y, r: FIREWORK_R });
        for (const s of sch.swimmers) {
          if (s.t0 > closeAt) break;
          if (this.gone.has(s.id) || !KINDS[s.kind].good || s.kind === 'catfish') continue;
          const q = posOf(s, closeAt); if (!q) continue;
          const ddx = q.x - p.x, ddy = q.y - p.y;
          if (ddx * ddx + ddy * ddy > FIREWORK_R * FIREWORK_R) continue;
          this.gone.add(s.id);
          good++;
          const pts = Math.round(KINDS[s.kind].pts * mult0 * hour);
          gained += pts;
          this.caught[s.kind as FishKind] = (this.caught[s.kind as FishKind] ?? 0) + 1;
          events.push({ type: 'catch', t, closeAt, id: s.id, kind: s.kind, x: q.x, y: q.y, pts, mult: mult0, golden: inHour });
        }
      }
    }
    void usedBig; void wasQuick;

    // Several in one net pay a bonus; the combo moves.
    if (good >= 2) {
      const bonus = Math.round((good - 1) * MULTI_BONUS * mult0 * hour);
      gained += bonus;
      events.push({ type: 'multi', t, closeAt, n: good, bonus });
    }
    const before = this.combo;
    if (good > 0 && !rubbish) this.combo += good; else this.combo = 0;
    if (good > 0) this.hits++;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (good === 0 && got.length === 0 && events.length === 1) events.push({ type: 'miss', t, x, y, closeAt });
    if (multOf(this.combo) !== multOf(before) || (this.combo === 0 && before > 0)) {
      events.push({ type: 'combo', t, closeAt, combo: this.combo, mult: multOf(this.combo), broke: this.combo === 0 && before > 0 });
    }
    this.score = Math.max(0, this.score + gained);

    const th: Throw = { t, closeAt, x, y, r, events, gained, score: this.score, combo: this.combo };
    this.log.push(th);
    return th;
  }

  tally(): Tally {
    return { score: this.score, throws: this.throws, hits: this.hits, bestCombo: this.bestCombo, caught: { ...this.caught }, junk: { ...this.junk }, bubbles: { ...this.bubbles }, refused: this.refused };
  }
}

/**
 * The server's way: play the lake for a seed with the throws that were reported, and say what it came to.
 * Throws that were not allowed (too soon, outside the round) simply do not happen — the same as on the phone,
 * which would not have made them.
 */
export function simulate(seed: number, casts: readonly Cast[]): Tally {
  const run = new Run(seed);
  for (const c of casts) run.throwNet(c.t, c.x, c.y);
  return run.tally();
}

/** Casts that cannot be the work of a phone — for the server to refuse the whole report. */
export function plausible(casts: readonly Cast[]): boolean {
  if (casts.length > MAX_THROWS) return false;
  let last = -1e9;
  for (const c of casts) {
    if (!Number.isFinite(c.t) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return false;
    if (c.t < last) return false;
    last = c.t;
  }
  return true;
}
