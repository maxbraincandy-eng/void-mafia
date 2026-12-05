/**
 * თოკო და ქაშაყუნები — the fishing, and nothing else: no drawing is done here and no sound is made.
 * The engine changes its state and hands out `events`, and whatever is watching decides how that
 * should look and sound.
 *
 * ONE BUTTON
 * ──────────
 * The whole game is played with a single press (a finger anywhere, or the space bar):
 *
 *   idle    press            → the hook is cast
 *   wait    nothing to do    → the fish come; one or two nibble; one bites. A press now is too early:
 *                              the hook is reeled in, and nothing is lost but a moment.
 *   bite    press, in time   → it is hooked. Too late, and it is gone — a life.
 *   fight   hold             → a bar with the fish on it, and a green zone that goes up while the button
 *                              is held and sinks when it is let go. Keep the zone on the fish and the line
 *                              fills; let it go and the line empties. Full, and the fish is landed.
 *   land                     → and Toko says what he says to every fish.
 *
 * Three fish that get away and the day is over. There is no clock. What ends a day is failing, and the
 * fish get quicker and the zone smaller the more have been caught, so every day ends.
 *
 * Everything that is random comes from one seed, so that a day played the same way plays out the same way,
 * which is what lets the tests say what will happen.
 */

import { FISH_IDS, JUNK_IDS, type FishId, type JunkId } from './tokoTypes.js';

export const STEP = 1 / 120;
export const LIVES_START = 3;
export const LIVES_MAX = 5;
/** Every this-many fish landed, a life comes back. */
export const LIFE_EVERY = 12;

export const CAST_T = 0.6;
export const LAND_T = 1.6;
export const JUNK_T = 1.3;
export const ESCAPE_T = 1.0;
export const EARLY_T = 0.5;
export const FIGHT_MAX = 18;

const ZONE_UP = 3.2;
const ZONE_GRAVITY = 2.6;
const ZONE_VMAX = 1.4;
const START_PROGRESS = 0.3;
const PERFECT_OUT = 0.6;

export type Phase = 'idle' | 'cast' | 'wait' | 'bite' | 'fight' | 'land' | 'junk' | 'escape' | 'early' | 'over';

/** `press` is the moment the button goes down; `hold` is every moment it is down. */
export interface Input { press: boolean; hold: boolean }
export const noInput = (): Input => ({ press: false, hold: false });

export type TokoEvent =
  | { type: 'cast'; first: boolean }
  | { type: 'splash'; x: number }
  | { type: 'nibble' }
  | { type: 'bite'; fish: FishId | null; junk: JunkId | null }
  | { type: 'early' }
  | { type: 'hooked'; fish: FishId }
  | { type: 'catch'; fish: FishId; points: number; combo: number; mult: number; perfect: boolean; life: boolean }
  | { type: 'junk'; junk: JunkId }
  | { type: 'escape'; fish: FishId | null; why: 'late' | 'lost' }
  | { type: 'friends' }
  | { type: 'comboUp'; combo: number; mult: number }
  | { type: 'life'; lives: number }
  | { type: 'over' };

// ── The fish ───────────────────────────────────────────────────────────────────

export interface FishDef {
  points: number;
  /** How fast it moves in the fight, and how soon it changes its mind. */
  speed: number;
  /** The size of the zone, as a part of the bar. */
  zone: number;
  /** How fast the line fills while the zone is on it, and empties while it is not (per second). */
  fill: number;
  drain: number;
  /** How often it darts across the whole bar instead of drifting. */
  dart: number;
}

export const DEFS: Record<FishId, FishDef> = {
  small: { points: 8, speed: 0.55, zone: 0.30, fill: 0.40, drain: 0.18, dart: 0 },
  common: { points: 10, speed: 0.70, zone: 0.26, fill: 0.34, drain: 0.22, dart: 0 },
  shiny: { points: 15, speed: 0.85, zone: 0.24, fill: 0.32, drain: 0.24, dart: 0.1 },
  stingy: { points: 18, speed: 0.95, zone: 0.22, fill: 0.28, drain: 0.30, dart: 0.2 },
  sleepy: { points: 12, speed: 0.40, zone: 0.26, fill: 0.30, drain: 0.20, dart: 0 },
  old: { points: 30, speed: 0.65, zone: 0.20, fill: 0.22, drain: 0.26, dart: 0.1 },
  golden: { points: 60, speed: 1.30, zone: 0.18, fill: 0.30, drain: 0.32, dart: 0.5 },
};

/** How far a day has got: 0 at the start, 1 from forty fish on. */
export const tierOf = (n: number): number => Math.min(1, Math.max(0, n) / 40);

/** How long a bite can be answered: a second at the start, half a second at the end. */
export const biteWindow = (n: number): number => 1.05 - 0.5 * tierOf(n);

/** What a fish is worth, by the number landed in a row before it. */
export const multOf = (streak: number): number => Math.min(3, 1 + 0.25 * Math.floor(Math.max(0, streak) / 3));

/** What is likely to bite, and how it changes as the day goes on. */
export function fishWeights(n: number): Record<FishId, number> {
  const t = tierOf(n);
  return {
    small: 22 - 10 * t,
    common: 34,
    shiny: 14 + 4 * t,
    stingy: n >= 3 ? 9 + 4 * t : 0,
    sleepy: 9,
    old: n >= 6 ? 3 + 7 * t : 0,
    golden: n >= 4 ? 1.3 + 2.2 * t : 0,
  };
}

/** How the fight with this fish goes, this far into the day. */
export function fightFor(id: FishId, n: number): { size: number; speed: number; fill: number; drain: number; dart: number } {
  const d = DEFS[id], t = tierOf(n);
  return { size: Math.max(0.12, d.zone * (1 - 0.35 * t)), speed: d.speed * (1 + 0.6 * t), fill: d.fill, drain: d.drain * (1 + 0.5 * t), dart: d.dart };
}

// ── The state ──────────────────────────────────────────────────────────────────

export interface Target {
  fish: FishId | null;
  junk: JunkId | null;
  /** Where it starts, and where it ends up (the hook): across the pond, and down it, each from 0 to 1. */
  fromX: number;
  fromDepth: number;
  biteAt: number;
  nibbles: number[];
  nibbled: number;
  /** More fish about than usual: the friends have come. */
  friends: boolean;
}

export interface Fight {
  fish: FishId;
  /** The zone and the fish, on the bar (0 at the bottom, 1 at the top). */
  z: number; zv: number; size: number;
  f: number; target: number; retarget: number;
  /** The line: 0 empty, 1 landed. */
  p: number;
  time: number;
  /** How long the fish has been outside the zone. */
  out: number;
  speed: number; fill: number; drain: number; dart: number;
  /** How hard it pulls, from 0 to 1: how far the fish is from the zone. */
  tension: number;
}

export interface Last { fish: FishId | null; junk: JunkId | null; points: number; perfect: boolean; combo: number }

export interface Game {
  seed: number;
  t: number;
  phase: Phase;
  phaseT: number;
  score: number;
  lives: number;
  /** Fish landed in a row. */
  combo: number;
  bestCombo: number;
  /** Fish landed in all. */
  n: number;
  casts: number;
  escapes: number;
  perfects: number;
  caught: Record<FishId, number>;
  junk: Record<JunkId, number>;
  /** The friends are coming: the next bite is quicker. */
  friends: boolean;
  hook: { x: number; depth: number };
  target: Target | null;
  fight: Fight | null;
  last: Last | null;
  /** Seconds into the wait. */
  waitT: number;
  events: TokoEvent[];
  over: boolean;
}

/** A small seeded generator (mulberry32). */
function rnd(g: { seed: number }): number {
  g.seed = (g.seed + 0x6D2B79F5) | 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const emit = (g: Game, e: TokoEvent) => { g.events.push(e); };
const zeros = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map(k => [k, 0])) as Record<K, number>;

export function createGame(seed: number = (Date.now() ^ 0x9e3779b9) | 0): Game {
  return {
    seed: seed | 0, t: 0, phase: 'idle', phaseT: 0, score: 0, lives: LIVES_START, combo: 0, bestCombo: 0, n: 0, casts: 0, escapes: 0, perfects: 0,
    caught: zeros(FISH_IDS), junk: zeros(JUNK_IDS), friends: false, hook: { x: 0.6, depth: 0.4 }, target: null, fight: null, last: null,
    waitT: 0, events: [], over: false,
  };
}

/** Pick what bites, by the weights of the day. */
export function pickFish(g: { seed: number }, n: number): FishId {
  const w = fishWeights(n);
  const total = FISH_IDS.reduce((s, id) => s + w[id], 0);
  let v = rnd(g) * total;
  for (const id of FISH_IDS) { v -= w[id]; if (v <= 0 && w[id] > 0) return id; }
  return 'common';
}

const setPhase = (g: Game, p: Phase) => { g.phase = p; g.phaseT = 0; };

// ── The moves ──────────────────────────────────────────────────────────────────

function startCast(g: Game): void {
  g.casts += 1;
  g.hook = { x: 0.46 + rnd(g) * 0.36, depth: 0.22 + rnd(g) * 0.5 };
  emit(g, { type: 'cast', first: g.casts === 1 });
  setPhase(g, 'cast');
}

function startWait(g: Game): void {
  emit(g, { type: 'splash', x: g.hook.x });
  const friends = g.friends;
  g.friends = false;
  // Now and then it is not a fish at all.
  const isJunk = g.n >= 1 && rnd(g) < 0.07;
  const junk = isJunk ? JUNK_IDS[Math.floor(rnd(g) * JUNK_IDS.length)]! : null;
  const fish = isJunk ? null : pickFish(g, g.n);
  const base = 1.7 + rnd(g) * 2.1;
  const biteAt = Math.max(0.9, base * (friends ? 0.6 : 1) * (1 - 0.05 * Math.min(6, g.combo)));
  const nibbles: number[] = [];
  const count = rnd(g) < 0.65 ? 2 : 1;
  for (let i = 0; i < count; i++) nibbles.push(biteAt * (0.3 + 0.35 * (i + rnd(g) * 0.6) / count));
  nibbles.sort((a, b) => a - b);
  const side = rnd(g) < 0.5 ? -1 : 1;
  g.target = {
    fish, junk, fromX: clamp(g.hook.x + side * (0.22 + rnd(g) * 0.2), 0.06, 0.94), fromDepth: clamp(g.hook.depth + (rnd(g) - 0.5) * 0.3, 0.08, 0.92),
    biteAt, nibbles, nibbled: 0, friends,
  };
  g.waitT = 0;
  setPhase(g, 'wait');
}

function reelInEarly(g: Game): void {
  emit(g, { type: 'early' });
  g.target = null;
  setPhase(g, 'early');
}

function startBite(g: Game): void {
  const t = g.target!;
  emit(g, { type: 'bite', fish: t.fish, junk: t.junk });
  setPhase(g, 'bite');
}

function hook(g: Game): void {
  const t = g.target!;
  if (t.junk) {
    g.junk[t.junk] += 1;
    g.last = { fish: null, junk: t.junk, points: 0, perfect: false, combo: g.combo };
    emit(g, { type: 'junk', junk: t.junk });
    setPhase(g, 'junk');
    return;
  }
  const id = t.fish!;
  const p = fightFor(id, g.n);
  g.fight = { fish: id, z: 0.3, zv: 0, size: p.size, f: 0.5, target: 0.5, retarget: 0.4, p: START_PROGRESS, time: 0, out: 0, speed: p.speed, fill: p.fill, drain: p.drain, dart: p.dart, tension: 0 };
  emit(g, { type: 'hooked', fish: id });
  setPhase(g, 'fight');
}

function miss(g: Game): void {
  const t = g.target!;
  if (t.junk) { g.target = null; setPhase(g, 'early'); return; }   // the rubbish went away, and nobody minds
  lose(g, t.fish, 'late');
}

function lose(g: Game, fish: FishId | null, why: 'late' | 'lost'): void {
  g.lives = Math.max(0, g.lives - 1);
  g.escapes += 1;
  g.combo = 0;
  g.fight = null;
  g.last = { fish, junk: null, points: 0, perfect: false, combo: 0 };
  emit(g, { type: 'escape', fish, why });
  setPhase(g, 'escape');
}

function land(g: Game): void {
  const f = g.fight!;
  const perfect = f.out < PERFECT_OUT;
  const def = DEFS[f.fish];
  const mult = multOf(g.combo);
  const points = Math.round(def.points * mult * (perfect ? 1.5 : 1));
  const before = multOf(g.combo + 1);
  g.score += points;
  g.combo += 1;
  g.bestCombo = Math.max(g.bestCombo, g.combo);
  g.n += 1;
  g.caught[f.fish] += 1;
  if (perfect) g.perfects += 1;
  // a life comes back for the golden one, and for every twelfth
  const life = (f.fish === 'golden' || g.n % LIFE_EVERY === 0) && g.lives < LIVES_MAX;
  if (life) g.lives += 1;
  g.last = { fish: f.fish, junk: null, points, perfect, combo: g.combo };
  emit(g, { type: 'catch', fish: f.fish, points, combo: g.combo, mult, perfect, life });
  if (before > mult) emit(g, { type: 'comboUp', combo: g.combo, mult: before });
  if (life) emit(g, { type: 'life', lives: g.lives });
  g.friends = true;
  emit(g, { type: 'friends' });
  g.fight = null;
  setPhase(g, 'land');
}

function toIdle(g: Game): void { g.target = null; g.fight = null; setPhase(g, 'idle'); }

function finish(g: Game): void {
  g.over = true;
  g.target = null;
  setPhase(g, 'over');
  emit(g, { type: 'over' });
}

function stepFight(g: Game, dt: number, hold: boolean): void {
  const f = g.fight!;
  f.time += dt;
  const half = f.size / 2;
  // the zone: up while held, sinking when let go, and a little bounce at the ends
  f.zv = clamp(f.zv + (hold ? ZONE_UP : -ZONE_GRAVITY) * dt, -ZONE_VMAX, ZONE_VMAX);
  f.z += f.zv * dt;
  if (f.z < half) { f.z = half; f.zv = Math.max(0, -f.zv * 0.3); }
  if (f.z > 1 - half) { f.z = 1 - half; f.zv = Math.min(0, -f.zv * 0.4); }
  // the fish: it drifts, and now and then it darts
  f.retarget -= dt;
  if (f.retarget <= 0) {
    f.target = rnd(g) < f.dart ? 0.05 + rnd(g) * 0.9 : clamp(f.f + (rnd(g) - 0.5) * 0.7, 0.05, 0.95);
    f.retarget = (0.5 + rnd(g) * 0.7) / Math.max(0.5, f.speed);
  }
  f.f += (f.target - f.f) * Math.min(1, dt * 2.4 * f.speed);
  // the line
  const inside = Math.abs(f.f - f.z) <= half;
  f.p = Math.min(1, f.p + (inside ? f.fill : -f.drain) * dt);
  if (!inside) f.out += dt;
  f.tension = clamp(Math.abs(f.f - f.z) / 0.5, 0, 1);
  if (f.p >= 1) land(g);
  else if (f.p <= 0 || f.time > FIGHT_MAX) lose(g, f.fish, 'lost');
}

/** One step of a hundred and twentieth of a second. */
export function stepGame(g: Game, input: Input): void {
  const dt = STEP;
  g.t += dt;
  g.phaseT += dt;
  switch (g.phase) {
    case 'idle': if (input.press) startCast(g); break;
    case 'cast': if (g.phaseT >= CAST_T) startWait(g); break;
    case 'wait': {
      g.waitT += dt;
      const t = g.target!;
      while (t.nibbled < t.nibbles.length && g.waitT >= t.nibbles[t.nibbled]!) { t.nibbled += 1; emit(g, { type: 'nibble' }); }
      if (input.press) { reelInEarly(g); break; }
      if (g.waitT >= t.biteAt) startBite(g);
      break;
    }
    case 'bite': if (input.press) hook(g); else if (g.phaseT >= biteWindow(g.n)) miss(g); break;
    case 'fight': stepFight(g, dt, input.hold); break;
    case 'land': if (g.phaseT >= LAND_T) toIdle(g); break;
    case 'junk': if (g.phaseT >= JUNK_T) toIdle(g); break;
    case 'escape': if (g.phaseT >= ESCAPE_T) { if (g.lives <= 0) finish(g); else toIdle(g); } break;
    case 'early': if (g.phaseT >= EARLY_T) toIdle(g); break;
    case 'over': break;
  }
}

/** Advance by `dtSec` of real time, in whole steps. A press counts once, in the first of them. */
export function advance(g: Game, dtSec: number, input: Input, acc: { v: number }): void {
  acc.v += Math.min(dtSec, 0.1);
  let first = true, n = 0;
  while (acc.v >= STEP && n < 14) {
    stepGame(g, { press: input.press && first, hold: input.hold });
    first = false;
    acc.v -= STEP; n++;
  }
}

/** Drain what happened since the last call. */
export function takeEvents(g: Game): TokoEvent[] {
  const out = g.events;
  g.events = [];
  return out;
}

/** What the day has come to, for the book. */
export function runOf(g: Game): { score: number; caught: Record<FishId, number>; junk: Record<JunkId, number>; bestCombo: number; perfects: number } {
  return { score: g.score, caught: { ...g.caught }, junk: { ...g.junk }, bestCombo: g.bestCombo, perfects: g.perfects };
}
