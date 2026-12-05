/**
 * ყაველას თავგადასავალი — what falls, when, and where, from one number.
 *
 * Medals and cups fall from the top; "საფრთხე" and "დანებებული შავი" fall with them. There is no
 * clock to beat: the rain goes on for as long as he has a life left, and it gets a little quicker
 * and a little thicker the longer he lasts. Everybody in a room is given the same seed, so every
 * phone draws the same rain at the same moment and the contest is about hands, not luck. The server
 * keeps the same rain for the other reason: whatever a phone says it caught, it cannot have caught
 * more than was ever going to reach it.
 *
 * Because it never ends, the rain is made as it is needed (`Rain.ensure`) and not all at once; made
 * in pieces or made in one go, it is the same rain.
 *
 * KEEP IN SYNC. This file exists twice — client/src/components/yavela/yavelaSchedule.ts and
 * server/src/services/yavelaSchedule.ts — because the two packages share no code. Both are tested
 * against the same fixture, so a change made to one and not the other fails a test, not a player.
 *
 * Nothing in here may use Math.sin, Math.pow or the like: those are allowed to differ in the last
 * bit from one engine to the next, and the rain has to come out identical on all of them. Plain
 * arithmetic is exact, so plain arithmetic it is.
 */

/** The arena is a fixed 360 × 640 world, scaled to whatever screen it is shown on. */
export const ARENA_W = 360;
export const ARENA_H = 640;
export const LIVES = 3;
/** After a hit nothing else can hurt for this long, so a wall of hazards costs one life, not three. */
export const INVULN_MS = 1200;

/** The picture of him is 60 × 88; only the middle of it can be hit. */
export const PLAYER_W = 60;
export const PLAYER_H = 88;
export const PLAYER_TOP = ARENA_H - PLAYER_H - 14;
export const HIT_HALF_W = 24;
export const HIT_TOP = PLAYER_TOP + 8;
export const HIT_BOTTOM = ARENA_H - 18;

export type Good = 'bronze' | 'silver' | 'gold' | 'cup';
export type Bad = 'danger' | 'surrender';
export type Kind = Good | Bad;

export const GOODS: readonly Good[] = ['bronze', 'silver', 'gold', 'cup'];
export const BADS: readonly Bad[] = ['danger', 'surrender'];
export const isBad = (k: Kind): k is Bad => k === 'danger' || k === 'surrender';

/** What each is worth. A cup is the one that matters. */
export const POINTS: Record<Good, number> = { bronze: 1, silver: 3, gold: 5, cup: 10 };

/** The words on the two things that must not be touched — exactly as they are to be written. */
export const BAD_LABEL: Record<Bad, string> = { danger: 'საფრთხე', surrender: 'დანებებული შავი' };

export const SIZE: Record<Kind, { w: number; h: number }> = {
  bronze: { w: 44, h: 44 }, silver: { w: 44, h: 44 }, gold: { w: 46, h: 46 }, cup: { w: 50, h: 54 },
  danger: { w: 92, h: 50 }, surrender: { w: 100, h: 50 },
};

export interface Item {
  id: number;
  kind: Kind;
  /** Milliseconds into the run when it appears above the top edge. */
  t: number;
  /** Centre, in arena units. */
  x: number;
  /** Fall speed, arena units per second. */
  vy: number;
  w: number;
  h: number;
  /** The earliest moment it can touch him — nothing can have been caught before this. */
  arrive: number;
}

export interface Counts { bronze: number; silver: number; gold: number; cup: number }
export const emptyCounts = (): Counts => ({ bronze: 0, silver: 0, gold: 0, cup: 0 });
export function pointsOf(c: Counts): number {
  return c.bronze * POINTS.bronze + c.silver * POINTS.silver + c.gold * POINTS.gold + c.cup * POINTS.cup;
}

/** A small, fast generator whose every step is integer arithmetic: the same numbers on every engine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * How hard the rain is `t` milliseconds in: 0 at the start, then rising towards 1 and never quite
 * reaching it. At forty seconds it is half way, at two minutes three quarters, at five minutes
 * nearly all there is. One division, so it is exact.
 */
export const HARDEN_MS = 40_000;
export const hardness = (t: number): number => t / (t + HARDEN_MS);

const ORDER: readonly Kind[] = ['cup', 'gold', 'silver', 'bronze', 'danger', 'surrender'];
const SPEED_OF: Record<Kind, number> = { bronze: 1, silver: 1.05, gold: 1.12, cup: 1.2, danger: 1, surrender: 0.95 };

/** The first twelve seconds are gentler: somebody who has just learnt where his thumb goes is not ambushed. */
const WARM_UP_MS = 12_000;

function pickKind(roll: number, q: number, sinceCup: number, t: number): Kind {
  // A cup is rare: never two within five seconds, and only about one in thirty after that. The
  // hazards grow more common the longer he has lasted.
  const warm = 0.35 + 0.65 * Math.min(1, t / WARM_UP_MS);
  const weight: Record<Kind, number> = {
    cup: sinceCup > 5000 ? 0.035 : 0, gold: 0.07, silver: 0.14, bronze: 0.34,
    danger: (0.22 + 0.14 * q) * warm, surrender: (0.20 + 0.12 * q) * warm,
  };
  let total = 0;
  for (const k of ORDER) total += weight[k];
  let x = roll * total;
  for (const k of ORDER) { x -= weight[k]; if (x < 0) return k; }
  return 'bronze';
}

/**
 * Can this go here? Two hazards that reach him within 0.6 s of each other must be far apart across
 * — wide enough that he always fits between them — and nothing is dropped on top of something that
 * has just appeared. Hazards fall at different speeds, so it is the moment they *arrive* that is
 * compared, not the moment they appear.
 */
function fits(items: readonly Item[], kind: Kind, t: number, arrive: number, x: number, w: number): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!;
    if (t - it.t > 3500) break;          // too long ago to be anywhere near him at the same time
    if (isBad(kind) && isBad(it.kind) && Math.abs(arrive - it.arrive) < 600 && Math.abs(x - it.x) < 190) return false;
    if (t - it.t < 240 && Math.abs(x - it.x) < (w + it.w) / 2 + 8) return false;
  }
  return true;
}

/**
 * The rain for one seed, made as far ahead as it is asked for. Everything that appears at or before
 * `ensure(ms)` is in `items`, in the order it appears, and asking again for less changes nothing.
 */
export class Rain {
  readonly seed: number;
  readonly items: Item[] = [];
  /** When the next thing will appear. */
  private t = 700;
  private readonly r: () => number;
  private lastCup = -1e9;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.r = mulberry32(this.seed);
  }

  ensure(ms: number): void {
    while (this.t <= ms) this.next();
  }

  private next(): void {
    const r = this.r, t = this.t;
    const q = hardness(t);
    let kind = pickKind(r(), q, t - this.lastCup, t);
    let size = SIZE[kind];
    const jitter = 0.92 + 0.16 * r();
    const speed = (k: Kind) => Math.round((190 + 300 * q) * SPEED_OF[k] * jitter);
    let vy = speed(kind);
    let arrive = t + Math.round(1000 * PLAYER_TOP / vy);
    let x = 0;
    let placed = false;
    for (let tries = 0; tries < 8 && !placed; tries++) {
      x = Math.round(size.w / 2 + 10 + r() * (ARENA_W - size.w - 20));
      placed = fits(this.items, kind, t, arrive, x, size.w);
    }
    if (!placed && isBad(kind)) {
      // No room for a hazard that is fair to dodge: a medal goes there instead.
      kind = 'bronze';
      size = SIZE.bronze;
      vy = speed(kind);
      arrive = t + Math.round(1000 * PLAYER_TOP / vy);
      x = Math.round(size.w / 2 + 10 + r() * (ARENA_W - size.w - 20));
    }
    if (kind === 'cup') this.lastCup = t;
    this.items.push({ id: this.items.length, kind, t, x, vy, w: size.w, h: size.h, arrive });
    this.t += Math.round((660 - 400 * q) * (0.75 + 0.5 * r()));
  }
}

/** The first `horizonMs` of the rain, all at once — for the tests and for anything that wants a plain list. */
export function makeSchedule(seed: number, horizonMs = 60_000): Item[] {
  const rain = new Rain(seed);
  rain.ensure(horizonMs);
  return rain.items.filter(it => it.t < horizonMs);
}

/**
 * How much could have reached him by `ms` — the ceiling on any claim made at that moment.
 * Goods are counted per kind; hazards together.
 */
export function arrived(schedule: Rain | readonly Item[], ms: number): { counts: Counts; hazards: number } {
  let items: readonly Item[];
  if (schedule instanceof Rain) { schedule.ensure(ms); items = schedule.items; } else items = schedule;
  const counts = emptyCounts();
  let hazards = 0;
  for (const it of items) {
    if (it.arrive > ms) continue;
    if (isBad(it.kind)) hazards++; else counts[it.kind]++;
  }
  return { counts, hazards };
}

/** The ranks, by hands played — played, not won: that is the whole joke. */
export const RANKS: ReadonlyArray<{ min: number; name: string; color: string }> = [
  { min: 0, name: 'ახალბედა', color: '#9aa4b2' },
  { min: 5, name: 'Soldato', color: '#cd7f32' },
  { min: 15, name: 'Capo', color: '#c7cfda' },
  { min: 40, name: 'Consigliere', color: '#3d8bff' },
  { min: 100, name: 'Underboss', color: '#a855f7' },
  { min: 250, name: 'Don', color: '#ffd24a' },
];

export function rankOf(rounds: number): { index: number; name: string; color: string; next: { name: string; at: number } | null } {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (rounds >= RANKS[i]!.min) index = i;
  const r = RANKS[index]!;
  const n = RANKS[index + 1];
  return { index, name: r.name, color: r.color, next: n ? { name: n.name, at: n.min } : null };
}
