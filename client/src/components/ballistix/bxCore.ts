/**
 * ბალისტიქსი — the rules and the physics of one match, and nothing else.
 *
 * A square arena with a goal in the middle of each side. Up to four sit at it — Sensei on a khinkali, Yavela on the
 * blue star, Mazana in her pan, Toko on a herring — each guarding a side with a bumper that slides along their goal
 * line. Balls come out of the middle; whoever touched a ball last owns it, and a ball that goes into somebody else's
 * goal scores for its owner (into one's own goal, it costs a point). The balls get quicker with every hit. A bumper can
 * hit harder for a moment (the power shot) and each rider has one special trick on a cooldown.
 * The first side to the target score takes the match; with no target (practice) it goes on for ever.
 *
 * THE SAME FILE RUNS ON THE SERVER AND ON THE PHONE (server/src/services/bxCore.ts is a copy of this one, and a test
 * fails the moment they differ). The server plays the match — every ball, every hit — and sends where everything is;
 * the phone moves its own bumper ahead of what it has been told, and is put right by every picture. The same file also
 * plays the offline modes (against the computer, two on one phone, the tournament, practice) on the phone alone.
 * Nothing here draws, listens or reads a clock.
 *
 * Units are the arena's: it is 800 across, the centre is (0,0), x to the right and y down.
 */

// ── The numbers ─────────────────────────────────────────────────────────────

/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export const ENGINE = 1;

/** From the middle to each side. */
export const HALF = 400;
/** The goal's mouth reaches this far either side of the middle of its side. */
export const GOAL_HALF = 150;
export const BALL_R = 15;
export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const SUBSTEPS = 4;
export const COUNT_SECS = 3.2;
export const OVER_SECS = 3.6;

/** Where the bumper sits: this far in from the goal line, so that a ball can get past it into the goal. */
export const PAD_DEPTH = 40;
export const PAD_THICK = 16;
export const PAD_LEN = 96;
export const PAD_WIDE = 232;
export const PAD_SPEED = 560;
export const PAD_RANGE = GOAL_HALF - 8;

export const BALL_V0 = 400;
export const BALL_VMAX = 920;
export const SHOT_VMAX = 1100;
export const HIT_GAIN = 1.06;
export const SHOT_GAIN = 1.5;
export const SWING_SECS = 0.22;
export const SHOT_CD = 0.9;
/** What the bumper's own speed adds to the ball's sideways speed. */
export const PAD_CARRY = 0.3;
/** How far across the bumper's face the aim reaches (hit with the edge to send it wide). */
export const AIM = 0.5;
export const AIM_SHOT = 1.0;

export const CORNER = 90;
export const POST_R = 7;
export const BALL_E = 0.96;

/** A ball waits this long in the middle before it goes. */
export const SERVE_WAIT = 0.9;
export const RESPAWN_SECS = 1.4;
/** A match with a target is stopped at this time: the leader wins, or the next goal decides. */
export const CAP_SECS = 600;
export const COMBO_WINDOW = 6;

export type CharId = 'sensei' | 'yavela' | 'mazana' | 'toko';
export const CHARS: readonly CharId[] = ['sensei', 'yavela', 'mazana', 'toko'];
export const CHAR_NAMES: Record<CharId, string> = { sensei: 'სენსეი', yavela: 'ყაველა', mazana: 'მაზანა', toko: 'თოკო' };

/** The special tricks: what each rider does, how long it lasts and how long before it is back. */
export interface Trick { name: string; sub: string; dur: number; cd: number }
export const TRICKS: Record<CharId, Trick> = {
  sensei: { name: 'ხინკლის კედელი', sub: 'ბამპერი ორჯერ გრძელდება', dur: 2.6, cd: 13 },
  yavela: { name: 'ვარსკვლავის მაგნიტი', sub: 'ბურთებს გიზიდავს', dur: 1.6, cd: 12 },
  mazana: { name: 'ტაფის დარტყმა', sub: 'ახლო ბურთებს აფრქვევს', dur: 0.25, cd: 9 },
  toko: { name: 'ქაშაყის ნისლი', sub: 'ბურთები ნელდება', dur: 2.8, cd: 11 },
};
export const MAGNET_R = 300;
export const MAGNET_PULL = 760;
export const SLAM_R = 250;
export const FOG_R = 215;
export const FOG_DEPTH = 130;
export const FOG_SLOW = 0.45;

export type ArenaId = 'classic' | 'bumpers' | 'pillar';
export const ARENAS: readonly ArenaId[] = ['classic', 'bumpers', 'pillar'];
export const ARENA_NAMES: Record<ArenaId, string> = { classic: 'კლასიკური', bumpers: 'ბამპერები', pillar: 'სვეტი' };
export const ARENA_SUB: Record<ArenaId, string> = { classic: 'ცარიელი ველი — სუფთა რეაქცია', bumpers: 'ოთხი ნეონის ბოძი ბურთს აჩქარებს', pillar: 'შუაში სვეტია — ბურთი გვერდებზე იშლება' };
export interface Pin { x: number; y: number; r: number; kick: number }
export const PINS: Record<ArenaId, readonly Pin[]> = {
  classic: [],
  bumpers: [{ x: -140, y: -140, r: 28, kick: 1.12 }, { x: 140, y: -140, r: 28, kick: 1.12 }, { x: -140, y: 140, r: 28, kick: 1.12 }, { x: 140, y: 140, r: 28, kick: 1.12 }],
  pillar: [{ x: 0, y: 0, r: 64, kick: 1.0 }],
};

/** The targets a host may pick, and the one a room starts with. */
export const TARGETS: readonly number[] = [5, 7, 10, 15, 20];
export const DEFAULT_TARGET = 7;

// ── Sides ───────────────────────────────────────────────────────────────────

/** Each seat guards one side. `n` points into the arena, `t` runs to the guard's right as they look in; `o` is the middle of the goal line. */
export interface Side { n: [number, number]; t: [number, number]; o: [number, number] }
export const SIDES: readonly Side[] = [
  { n: [0, -1], t: [1, 0], o: [0, HALF] },
  { n: [0, 1], t: [-1, 0], o: [0, -HALF] },
  { n: [1, 0], t: [0, 1], o: [-HALF, 0] },
  { n: [-1, 0], t: [0, -1], o: [HALF, 0] },
];

/** A world point as a guard of `side` sees it: `a` along the goal line to their right, `b` in from it. */
export function toLocal(side: number, x: number, y: number): { a: number; b: number } {
  const s = SIDES[side]!;
  const rx = x - s.o[0], ry = y - s.o[1];
  return { a: rx * s.t[0] + ry * s.t[1], b: rx * s.n[0] + ry * s.n[1] };
}
export function toWorld(side: number, a: number, b: number): { x: number; y: number } {
  const s = SIDES[side]!;
  return { x: s.o[0] + s.t[0] * a + s.n[0] * b, y: s.o[1] + s.t[1] * a + s.n[1] * b };
}

// ── Types ───────────────────────────────────────────────────────────────────

export type Phase = 'count' | 'play' | 'over';
export interface Seat { char: CharId; team: number }
/** What a thumb is doing: the stick along the goal line (−1…1, to the right as the guard looks in), and how many times it pressed the trick and the shot. */
export interface Input { x: number; y: number; dash: number; fire: number }
export const noInput = (): Input => ({ x: 0, y: 0, dash: 0, fire: 0 });

export interface Paddle {
  side: number;
  /** Where along the goal line, and how fast. */
  u: number; vu: number;
  len: number;
  shotCd: number; swing: number;
  abilCd: number; abilT: number;
  gone: boolean;
}
export interface Ball { id: number; x: number; y: number; vx: number; vy: number; owner: number; hot: number; wait: number }

export type BxEvent =
  | { k: 'count'; n: number }
  | { k: 'go' }
  | { k: 'serve'; x: number; y: number }
  | { k: 'hit'; i: number; v: number; x: number; y: number; power: boolean }
  | { k: 'wall'; v: number; x: number; y: number }
  | { k: 'pin'; x: number; y: number; v: number }
  | { k: 'clash'; v: number; x: number; y: number }
  | { k: 'goal'; i: number; g: number; team: number; pts: number; combo: number; x: number; y: number }
  | { k: 'own'; i: number; g: number; team: number; x: number; y: number }
  | { k: 'lost'; g: number; x: number; y: number }
  | { k: 'trick'; i: number; char: CharId }
  | { k: 'shot'; i: number }
  | { k: 'sudden' }
  | { k: 'win'; team: number };

export interface World {
  t: number;
  rng: number;
  phase: Phase;
  phaseT: number;
  seats: Seat[];
  arena: ArenaId;
  /** Points that win; 0 is no target at all (practice). */
  target: number;
  /** By team (a team is a side of the table: in a solo match each seat is its own). */
  scores: number[];
  combo: number[];
  comboAt: number[];
  paddles: Paddle[];
  balls: Ball[];
  /** Seconds until each ball still to come arrives. */
  queue: number[];
  nextId: number;
  winner: number;
  sudden: boolean;
  countN: number;
  ev: BxEvent[];
}

/** mulberry32, kept in the world: the balls go out the same way for the same seed. */
export function random(w: { rng: number }): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(w.rng ^ (w.rng >>> 15), 1 | w.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const r1 = (v: number): number => Math.round(v * 10) / 10;

export const teamOf = (w: Pick<World, 'seats'>, seat: number): number => w.seats[seat]?.team ?? -1;

/** How many balls are wanted at this moment of the match: two to begin with, more as it goes on. */
export function ballsWanted(t: number, practice = false): number {
  if (practice) return 3;
  return t >= 110 ? 4 : t >= 45 ? 3 : 2;
}

export function newPaddle(side: number): Paddle {
  return { side, u: 0, vu: 0, len: PAD_LEN, shotCd: 0, swing: 0, abilCd: 0, abilT: 0, gone: false };
}

/** A new match: everybody in their place, nothing scored, the count-down running. `target` 0 is endless. */
export function newWorld(seats: readonly Seat[], seed: number, opts: { arena?: ArenaId; target?: number } = {}): World {
  const w: World = {
    t: 0, rng: seed | 0, phase: 'count', phaseT: COUNT_SECS, seats: seats.map(s => ({ char: s.char, team: s.team })),
    arena: opts.arena && ARENAS.includes(opts.arena) ? opts.arena : 'classic', target: Math.max(0, Math.floor(opts.target ?? DEFAULT_TARGET)),
    scores: [0, 0, 0, 0], combo: [0, 0, 0, 0], comboAt: [-99, -99, -99, -99],
    paddles: seats.map((_, i) => newPaddle(i)), balls: [], queue: [], nextId: 1, winner: -1, sudden: false, countN: 4, ev: [],
  };
  for (let i = 0; i < ballsWanted(0, w.target === 0); i++) w.queue.push(0);
  return w;
}

/** A player who walked out: their side is a wall from now on. */
export function forfeit(w: World, seat: number): void {
  const p = w.paddles[seat];
  if (p) { p.gone = true; p.vu = 0; }
}

// ── Paddles ─────────────────────────────────────────────────────────────────

/** The bumper's own movement, which the phone also plays ahead of the server's word. */
export function movePaddle(p: Paddle, stick: number, dt: number): void {
  const slow = p.abilT > 0 && p.len > PAD_LEN + 40 ? 0.82 : 1;
  const target = clamp(stick, -1, 1) * PAD_SPEED * slow;
  p.vu += (target - p.vu) * Math.min(1, 16 * dt);
  p.u = clamp(p.u + p.vu * dt, -PAD_RANGE, PAD_RANGE);
  if ((p.u >= PAD_RANGE && p.vu > 0) || (p.u <= -PAD_RANGE && p.vu < 0)) p.vu = 0;
}

function trickTimers(p: Paddle, char: CharId, dt: number): void {
  if (p.shotCd > 0) p.shotCd = Math.max(0, p.shotCd - dt);
  if (p.swing > 0) p.swing = Math.max(0, p.swing - dt);
  if (p.abilCd > 0) p.abilCd = Math.max(0, p.abilCd - dt);
  if (p.abilT > 0) p.abilT = Math.max(0, p.abilT - dt);
  const wantLen = char === 'sensei' && p.abilT > 0 ? PAD_WIDE : PAD_LEN;
  p.len += (wantLen - p.len) * Math.min(1, 9 * dt);
  if (Math.abs(p.len - wantLen) < 0.5) p.len = wantLen;
}

function useTrick(w: World, i: number): void {
  const p = w.paddles[i]!, seat = w.seats[i]!;
  if (p.gone || p.abilCd > 0) return;
  const tr = TRICKS[seat.char];
  p.abilCd = tr.cd; p.abilT = tr.dur;
  w.ev.push({ k: 'trick', i, char: seat.char });
  if (seat.char === 'mazana') {
    const c = toWorld(p.side, p.u, PAD_DEPTH);
    const n = SIDES[p.side]!.n;
    for (const b of w.balls) {
      if (b.wait > 0) continue;
      const dx = b.x - c.x, dy = b.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d > SLAM_R) continue;
      // away from the pan, leaning into the arena
      let ux = d > 1e-6 ? dx / d : n[0], uy = d > 1e-6 ? dy / d : n[1];
      ux += n[0] * 0.8; uy += n[1] * 0.8;
      const l = Math.hypot(ux, uy) || 1;
      const sp = clamp(Math.max(Math.hypot(b.vx, b.vy), BALL_V0) * 1.25 + 120, BALL_V0, SHOT_VMAX);
      b.vx = ux / l * sp; b.vy = uy / l * sp; b.owner = i; b.hot = 1.0;
    }
  }
}

// ── The step ────────────────────────────────────────────────────────────────

function spawnBall(w: World): void {
  const goals: number[] = [];
  for (const p of w.paddles) if (!p.gone) goals.push(p.side);
  // out towards one of the guarded sides, a little off true
  const side = goals.length ? goals[Math.floor(random(w) * goals.length)]! : 0;
  const n = SIDES[side]!.n;
  const ang = Math.atan2(-n[1], -n[0]) + Math.PI + (random(w) - 0.5) * 1.1;
  const sp = BALL_V0 * 0.8;
  w.balls.push({ id: w.nextId++, x: 0, y: 0, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, owner: -1, hot: 0, wait: SERVE_WAIT });
  w.ev.push({ k: 'serve', x: 0, y: 0 });
}

function bounce(b: Ball, nx: number, ny: number, e: number): number {
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return 0;
  b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
  return -vn;
}

/** A hair of spin on a wall hit, so that a ball never settles into bouncing straight between two walls for ever. */
function jitter(w: World, b: Ball): void {
  const a = (random(w) - 0.5) * 0.07;
  const c = Math.cos(a), s = Math.sin(a);
  const vx = b.vx * c - b.vy * s, vy = b.vx * s + b.vy * c;
  b.vx = vx; b.vy = vy;
}

function hitPaddle(w: World, b: Ball, i: number): boolean {
  const p = w.paddles[i]!;
  if (p.gone) return false;
  const lb = toLocal(p.side, b.x, b.y);
  const hl = p.len / 2, ht = PAD_THICK / 2;
  const cx = clamp(lb.a, p.u - hl, p.u + hl), cy = clamp(lb.b, PAD_DEPTH - ht, PAD_DEPTH + ht);
  let dx = lb.a - cx, dy = lb.b - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= BALL_R * BALL_R) return false;
  const s = SIDES[p.side]!;
  const face = lb.b >= PAD_DEPTH + ht - 0.001 && Math.abs(lb.a - p.u) <= hl + 2;     // the arena-side face
  const power = p.swing > 0;
  let nla: number, nlb: number;
  if (face) {
    const off = clamp((lb.a - p.u) / hl, -1, 1);
    const k = power ? AIM_SHOT : AIM;
    const l = Math.hypot(off * k, 1);
    nla = off * k / l; nlb = 1 / l;
  } else {
    const d = Math.sqrt(d2);
    if (d < 1e-6) { dx = 0; dy = lb.b >= PAD_DEPTH ? 1 : -1; nla = 0; nlb = dy; } else { nla = dx / d; nlb = dy / d; }
    // the end of a bumper never sends a ball behind it, into the goal it guards: it leans into the arena
    if (lb.b >= PAD_DEPTH - ht && nlb < 0.75) { nlb = 0.75; const l = Math.hypot(nla, nlb); nla /= l; nlb /= l; }
  }
  // in the world
  const nx = s.t[0] * nla + s.n[0] * nlb, ny = s.t[1] * nla + s.n[1] * nlb;
  const vn = b.vx * nx + b.vy * ny;
  // the ball is put out of the bumper whatever it was doing
  const gap = BALL_R - Math.sqrt(d2);
  b.x += nx * (gap + 0.05); b.y += ny * (gap + 0.05);
  const behind = lb.b < PAD_DEPTH - ht;                                      // from the goal side: too late, and nobody's hit
  if (vn >= 0 && !face && behind) return false;
  let speed = Math.hypot(b.vx, b.vy);
  // reflect
  let vx = b.vx, vy = b.vy;
  if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; }
  if (face || !behind) {
    // the aim: a hit from the arena side leaves along the aimed direction, not the mirror one
    const l0 = Math.hypot(nx, ny) || 1;
    const out = Math.max(speed, BALL_V0);
    vx = nx / l0 * out; vy = ny / l0 * out;
  }
  // the bumper's own speed along the goal line is carried
  vx += s.t[0] * p.vu * PAD_CARRY; vy += s.t[1] * p.vu * PAD_CARRY;
  speed = Math.hypot(vx, vy) || 1;
  let out = Math.max(BALL_V0, speed * HIT_GAIN + 6);
  if (power) { out = Math.min(SHOT_VMAX, Math.max(out, BALL_V0 * 1.3) * SHOT_GAIN); b.hot = 1.3; p.swing = 0; }
  else out = Math.min(BALL_VMAX, out);
  b.vx = vx / speed * out; b.vy = vy / speed * out;
  if (!behind) b.owner = i;
  w.ev.push({ k: 'hit', i, v: Math.round(out), x: r1(b.x), y: r1(b.y), power });
  return true;
}

function substep(w: World, h: number): void {
  for (let i = 0; i < w.paddles.length; i++) trickTimers(w.paddles[i]!, w.seats[i]!.char, h);
  const pins = PINS[w.arena];
  const fogs: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < w.paddles.length; i++) {
    const p = w.paddles[i]!;
    if (!p.gone && p.abilT > 0 && w.seats[i]!.char === 'toko') fogs.push(toWorld(p.side, p.u, FOG_DEPTH));
  }
  const dead: number[] = [];
  for (let bi = 0; bi < w.balls.length; bi++) {
    const b = w.balls[bi]!;
    if (b.hot > 0) b.hot = Math.max(0, b.hot - h);
    if (b.wait > 0) { b.wait = Math.max(0, b.wait - h); continue; }
    // the magnets of the stars
    for (let i = 0; i < w.paddles.length; i++) {
      const p = w.paddles[i]!;
      if (p.gone || p.abilT <= 0 || w.seats[i]!.char !== 'yavela') continue;
      const c = toWorld(p.side, p.u, PAD_DEPTH + 24);
      const dx = c.x - b.x, dy = c.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d > MAGNET_R || d < 1) continue;
      const k = (1 - d / MAGNET_R) * MAGNET_PULL * h / d;
      b.vx += dx * k; b.vy += dy * k;
      const damp = Math.exp(-1.3 * h);
      b.vx *= damp; b.vy *= damp;
    }
    // the fog of the herring: time goes slow inside it
    let ts = 1;
    for (const f of fogs) if (Math.hypot(b.x - f.x, b.y - f.y) < FOG_R) { ts = FOG_SLOW; break; }
    const hh = h * ts;
    b.x += b.vx * hh; b.y += b.vy * hh;

    // the posts and pins
    for (const pin of pins) {
      const dx = b.x - pin.x, dy = b.y - pin.y;
      const d = Math.hypot(dx, dy), rr = pin.r + BALL_R;
      if (d < rr && d > 1e-6) {
        const nx = dx / d, ny = dy / d;
        b.x = pin.x + nx * (rr + 0.05); b.y = pin.y + ny * (rr + 0.05);
        const v = bounce(b, nx, ny, 1);
        if (v > 0) {
          if (pin.kick !== 1) { const sp = Math.hypot(b.vx, b.vy); const out = Math.min(BALL_VMAX, sp * pin.kick); b.vx = b.vx / sp * out; b.vy = b.vy / sp * out; }
          w.ev.push({ k: 'pin', x: r1(b.x), y: r1(b.y), v: Math.round(v) });
        }
      }
    }
    // the walls, the goal mouths and their posts
    let scored = -1;
    for (let s = 0; s < 4; s++) {
      const guarded = w.paddles[s] !== undefined && !w.paddles[s]!.gone;
      const lb = toLocal(s, b.x, b.y);
      const si = SIDES[s]!;
      // in the mouth of a guarded side the ball may go through; otherwise there is a wall
      if (guarded && Math.abs(lb.a) < GOAL_HALF) {
        if (lb.b < -BALL_R * 0.4) { scored = s; break; }
        continue;
      }
      // posts at the ends of the mouth
      if (guarded) {
        for (const pa of [-GOAL_HALF, GOAL_HALF]) {
          const dx = lb.a - pa, dy = lb.b;
          const d = Math.hypot(dx, dy), rr = BALL_R + POST_R;
          if (d < rr && d > 1e-6) {
            const nla = dx / d, nlb = dy / d;
            const nx = si.t[0] * nla + si.n[0] * nlb, ny = si.t[1] * nla + si.n[1] * nlb;
            const pw = toWorld(s, pa, 0);
            b.x = pw.x + nx * (rr + 0.05); b.y = pw.y + ny * (rr + 0.05);
            const v = bounce(b, nx, ny, BALL_E);
            if (v > 40) { jitter(w, b); w.ev.push({ k: 'wall', v: Math.round(v), x: r1(b.x), y: r1(b.y) }); }
          }
        }
      }
      if (lb.b < BALL_R) {
        // a ball outside a mouth, or an unguarded side: the wall
        const inMouth = guarded && Math.abs(lb.a) < GOAL_HALF + BALL_R * 0.5;
        if (!inMouth) {
          b.x += si.n[0] * (BALL_R - lb.b); b.y += si.n[1] * (BALL_R - lb.b);
          const v = bounce(b, si.n[0], si.n[1], BALL_E);
          if (v > 30) { jitter(w, b); w.ev.push({ k: 'wall', v: Math.round(v), x: r1(b.x), y: r1(b.y) }); }
        }
      }
    }
    // the chamfered corners
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const dist = (sx * b.x + sy * b.y) / Math.SQRT2;
      const lim = (2 * HALF - CORNER) / Math.SQRT2 - BALL_R;
      if (dist > lim) {
        const nx = -sx / Math.SQRT2, ny = -sy / Math.SQRT2;
        b.x += nx * (dist - lim); b.y += ny * (dist - lim);
        const v = bounce(b, nx, ny, BALL_E);
        if (v > 30) { jitter(w, b); w.ev.push({ k: 'wall', v: Math.round(v), x: r1(b.x), y: r1(b.y) }); }
      }
    }
    if (scored >= 0) { dead.push(bi); goalAt(w, b, scored); continue; }
    // the bumpers
    for (let i = 0; i < w.paddles.length; i++) hitPaddle(w, b, i);
    // never slower than a ball should be, never quicker than the world allows
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < BALL_V0 * 0.8 && sp > 1e-6 && b.hot <= 0 && w.phase === 'play') { const k = BALL_V0 * 0.8 / sp; b.vx *= k; b.vy *= k; }
    else if (sp > SHOT_VMAX) { const k = SHOT_VMAX / sp; b.vx *= k; b.vy *= k; }
    // a ball that has somehow got out of the arena is put back in the middle
    if (Math.abs(b.x) > HALF + 120 || Math.abs(b.y) > HALF + 120) { dead.push(bi); w.queue.push(RESPAWN_SECS * 0.5); }
  }
  // ball against ball
  for (let i = 0; i < w.balls.length; i++) {
    const a = w.balls[i]!;
    if (a.wait > 0 || dead.includes(i)) continue;
    for (let j = i + 1; j < w.balls.length; j++) {
      const c = w.balls[j]!;
      if (c.wait > 0 || dead.includes(j)) continue;
      const dx = c.x - a.x, dy = c.y - a.y;
      const d = Math.hypot(dx, dy), rr = BALL_R * 2;
      if (d >= rr || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d;
      const push = (rr - d) / 2 + 0.02;
      a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push;
      const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
      if (rv < 0) {
        a.vx += rv * nx; a.vy += rv * ny; c.vx -= rv * nx; c.vy -= rv * ny;
        if (-rv > 60) w.ev.push({ k: 'clash', v: Math.round(-rv), x: r1((a.x + c.x) / 2), y: r1((a.y + c.y) / 2) });
      }
    }
  }
  if (dead.length) {
    const gone = new Set(dead);
    w.balls = w.balls.filter((_, i) => !gone.has(i));
  }
}

/** A ball has gone into the goal of `side`. */
function goalAt(w: World, b: Ball, side: number): void {
  const x = r1(clamp(b.x, -HALF, HALF)), y = r1(clamp(b.y, -HALF, HALF));
  w.queue.push(RESPAWN_SECS);
  if (w.phase !== 'play') return;
  const defTeam = teamOf(w, side);
  if (b.owner < 0) { w.ev.push({ k: 'lost', g: side, x, y }); return; }
  const team = teamOf(w, b.owner);
  if (team === defTeam) {
    w.scores[team] = Math.max(0, (w.scores[team] ?? 0) - 1);
    w.combo[team] = 0;
    w.ev.push({ k: 'own', i: b.owner, g: side, team, x, y });
  } else {
    const combo = w.t - (w.comboAt[team] ?? -99) <= COMBO_WINDOW ? (w.combo[team] ?? 0) + 1 : 1;
    const pts = combo >= 3 ? 2 : 1;
    w.combo[team] = combo; w.comboAt[team] = w.t;
    w.scores[team] = (w.scores[team] ?? 0) + pts;
    w.ev.push({ k: 'goal', i: b.owner, g: side, team, pts, combo, x, y });
  }
  checkEnd(w);
}

function leaders(w: World): { best: number; team: number; tie: boolean } {
  let best = -1, team = -1, tie = false;
  const teams = new Set(w.seats.map(s => s.team));
  for (const t of teams) {
    const s = w.scores[t] ?? 0;
    if (s > best) { best = s; team = t; tie = false; } else if (s === best) tie = true;
  }
  return { best, team, tie };
}

function finish(w: World, team: number): void {
  w.phase = 'over'; w.phaseT = OVER_SECS; w.winner = team; w.balls = []; w.queue = [];
  w.ev.push({ k: 'win', team });
}

function checkEnd(w: World): void {
  if (w.phase !== 'play' || w.target <= 0) return;
  const { best, team, tie } = leaders(w);
  if (best >= w.target) { finish(w, team); return; }
  if (w.t >= CAP_SECS && !tie) finish(w, team);
}

export function roundOver(w: World): boolean { return w.phase === 'over' && w.phaseT <= 0; }

/** One tick (1/30 s): the thumbs come in (a press is acted on at once), then the world moves in four small steps. */
export function step(w: World, inputs: readonly Input[]): void {
  w.t += DT;
  if (w.phase === 'over') { w.phaseT = Math.max(0, w.phaseT - DT); return; }
  if (w.phase === 'count') {
    w.phaseT -= DT;
    const n = Math.ceil(w.phaseT);
    if (n < w.countN && n >= 1) { w.countN = n; w.ev.push({ k: 'count', n }); }
    for (let i = 0; i < w.paddles.length; i++) { const p = w.paddles[i]!; if (!p.gone) movePaddle(p, inputs[i]?.x ?? 0, DT); }
    if (w.phaseT <= 0) { w.phase = 'play'; w.phaseT = 0; w.t = 0; w.ev.push({ k: 'go' }); }
    return;
  }
  // presses
  for (let i = 0; i < w.paddles.length; i++) {
    const p = w.paddles[i]!, inp = inputs[i];
    if (!inp || p.gone) continue;
    if (inp.fire > 0 && p.shotCd <= 0) { p.shotCd = SHOT_CD; p.swing = SWING_SECS; w.ev.push({ k: 'shot', i }); }
    if (inp.dash > 0) useTrick(w, i);
  }
  const h = DT / SUBSTEPS;
  for (let s = 0; s < SUBSTEPS && w.phase === 'play'; s++) {
    for (let i = 0; i < w.paddles.length; i++) { const p = w.paddles[i]!; if (!p.gone) movePaddle(p, inputs[i]?.x ?? 0, h); }
    substep(w, h);
  }
  if (w.phase !== 'play') return;
  // the balls to come
  for (let q = w.queue.length - 1; q >= 0; q--) {
    w.queue[q]! -= DT;
    if (w.queue[q]! <= 0) { w.queue.splice(q, 1); spawnBall(w); }
  }
  const want = ballsWanted(w.t, w.target === 0);
  while (w.balls.length + w.queue.length < want) w.queue.push(RESPAWN_SECS * 0.6);
  // time is up in a match with a target: the leader wins, and a tie goes on until the next goal
  if (w.target > 0 && w.t >= CAP_SECS) {
    const { tie } = leaders(w);
    if (tie) { if (!w.sudden) { w.sudden = true; w.ev.push({ k: 'sudden' }); } } else checkEnd(w);
  }
}

/** What happened since the last call. */
export function drain(w: World): BxEvent[] { const e = w.ev; w.ev = []; return e; }

// ── The picture ─────────────────────────────────────────────────────────────

export type BallSnap = [id: number, x: number, y: number, vx: number, vy: number, owner: number, hot: number, wait: number];
export type PaddleSnap = [u: number, vu: number, len: number, shotCd: number, swing: number, abilCd: number, abilT: number, gone: number];

export interface Snap {
  t: number; ph: Phase; pt: number; tg: number; sd: boolean; ar: ArenaId;
  sc: number[]; cb: number[];
  b: BallSnap[]; p: PaddleSnap[]; q: number;
}

export function pack(w: World): Snap {
  return {
    t: Math.round(w.t * 1000) / 1000, ph: w.phase, pt: r1(w.phaseT), tg: w.target, sd: w.sudden, ar: w.arena,
    sc: w.scores.slice(), cb: w.combo.slice(),
    b: w.balls.map(b => [b.id, r1(b.x), r1(b.y), Math.round(b.vx), Math.round(b.vy), b.owner, Math.round(b.hot * 10) / 10, Math.round(b.wait * 10) / 10]),
    p: w.paddles.map(p => [r1(p.u), Math.round(p.vu), r1(p.len), Math.round(p.shotCd * 100) / 100, Math.round(p.swing * 100) / 100, Math.round(p.abilCd * 10) / 10, Math.round(p.abilT * 10) / 10, p.gone ? 1 : 0]),
    q: w.queue.length,
  };
}

export function paddleFrom(s: PaddleSnap, side: number): Paddle {
  return { side, u: s[0], vu: s[1], len: s[2], shotCd: s[3], swing: s[4], abilCd: s[5], abilT: s[6], gone: s[7] === 1 };
}

// ── A computer player ───────────────────────────────────────────────────────

/** What a computer player remembers between steps. `rng` is its own: two of them with the same seed play the same game. */
export interface BotMind { aim: number; wait: number; fireWait: number; rng: number }
export const newMind = (seed = 1): BotMind => ({ aim: 0, wait: 0, fireWait: 0, rng: seed | 0 });

/** Folds a straight-line guess back inside the arena, as walls would. */
function fold(a: number): number {
  const span = HALF * 2;
  let v = (a + HALF) % (span * 2);
  if (v < 0) v += span * 2;
  return (v > span ? span * 2 - v : v) - HALF;
}

/**
 * What a computer player does with its thumbs. `skill` is 0…1: how well it reads the ball, how quickly it changes its
 * mind, how well it aims, and how often it remembers to use its shot and its trick.
 */
export function botInput(w: World, seat: number, mind: BotMind, dt: number = DT, skill = 0.7): Input {
  const p = w.paddles[seat];
  if (!p || p.gone || w.phase === 'over') return noInput();
  const char = w.seats[seat]!.char;
  const rnd = () => random(mind);
  mind.wait -= dt; mind.fireWait -= dt;
  // the ball that will arrive first
  let best: Ball | null = null, bestT = Infinity, bestA = 0;
  for (const b of w.balls) {
    if (b.wait > 0) continue;
    const l = toLocal(p.side, b.x, b.y);
    const vb = b.vx * SIDES[p.side]!.n[0] + b.vy * SIDES[p.side]!.n[1];
    const va = b.vx * SIDES[p.side]!.t[0] + b.vy * SIDES[p.side]!.t[1];
    if (vb >= -20) continue;
    const t = (l.b - PAD_DEPTH) / -vb;
    if (t < 0 || t >= bestT) continue;
    best = b; bestT = t; bestA = fold(l.a + va * t);
  }
  if (mind.wait <= 0) {
    mind.wait = 0.08 + (1 - skill) * 0.3 + rnd() * 0.06;
    if (best) {
      const err = (rnd() - 0.5) * 2 * (1 - skill) * 90;
      // meet it with the edge of the bumper now and then, to send it wide
      const edge = (rnd() - 0.5) * (p.len * 0.55) * skill;
      mind.aim = clamp(bestA + err + edge, -PAD_RANGE, PAD_RANGE);
    } else mind.aim = clamp(mind.aim * 0.9 + (rnd() - 0.5) * 30, -PAD_RANGE, PAD_RANGE);
  }
  const x = clamp((mind.aim - p.u) / 34, -1, 1);
  let fire = 0, dash = 0;
  if (best && p.shotCd <= 0 && mind.fireWait <= 0 && bestT < 0.2 && bestT > 0.04 && Math.abs(best.vx) + Math.abs(best.vy) > 1 && rnd() < 0.35 + skill * 0.5) { fire = 1; mind.fireWait = 0.5 + rnd(); }
  if (p.abilCd <= 0 && rnd() < 0.02 + skill * 0.05) {
    if (char === 'sensei' && best && bestT < 1.1) dash = 1;
    else if (char === 'yavela' && best && bestT < 1.3) dash = 1;
    else if (char === 'toko' && best && bestT < 1.1) dash = 1;
    else if (char === 'mazana') {
      const c = toWorld(p.side, p.u, PAD_DEPTH);
      if (w.balls.some(b => b.wait <= 0 && Math.hypot(b.x - c.x, b.y - c.y) < SLAM_R * 0.8)) dash = 1;
    }
  }
  return { x, y: 0, dash, fire };
}
