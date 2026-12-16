/**
 * სენსეის კუჭები — the world, and how it moves.
 *
 * A fixed-step simulation (120 steps a second whatever the frame rate), so a slow phone and a fast
 * one jump the same distance. No drawing is done here and no sound is made: the engine changes its
 * state and hands out `events`, and whatever is watching decides how that should look and sound.
 *
 * THE CAP
 * ───────
 * The whole game rests on two facts, one a joke and one a rule. The joke is that he eats only the
 * little knob of dough on a khinkali — a კუჭი — and never the rest. The rule is that he must never
 * lose his black Diesel cap. So being hurt does not cost health; it knocks the cap off, and he has
 * to catch it again. Hit once with the cap on and it flies; hit again without it and that is the
 * end. The cap is never lost for good: if it falls where it cannot be reached it comes back.
 */

import {
  TS, Tile, rnd, type Level, type Spawn, type Input, type GameEvent, type Abilities, type Cause, type BossId, type EnemyKind, type Role,
} from './senseiTypes.js';
import { makeBoss, updateBoss, interactBoss, bossReward, DYNAMIC_ID, type Boss } from './senseiBosses.js';

export const STEP = 1 / 120;
/** A shut door tells him so, and then keeps quiet for this long. */
export const DOOR_SHUT_EVERY = 6;

// ── The numbers that make him feel the way he does ─────────────────────────────
export const RUN = 190;
const ACCEL_GROUND = 1500;
const ACCEL_AIR = 1100;
const AIR_BRAKE = 850;           // let go of the stick in the air and he slows: small platforms can be landed on
const FRICTION = 1700;
const GRAVITY = 1500;
const JUMP_V = 520;
const DOUBLE_V = 470;
const CUT_V = 220;               // the speed a short hop is cut to
const MAX_FALL = 720;
const COYOTE = 0.1;
const BUFFER = 0.12;
const DASH_V = 440;
const DASH_T = 0.19;
const DASH_COST = 20;
const SPIN_T = 0.46;
const SPIN_COST = 45;
const SPIN_R = 62;
const GLIDE_FALL = 75;
const GLIDE_DRAIN = 16;
const INVULN = 1.6;
const CAP_HOME_AFTER = 6;        // seconds a cap lies where it fell before it flies back to him
const SPRING_V = 760;
export const MAX_ENERGY = 100;
const EAT_ENERGY = 12;
const GOLD_ENERGY = 40;

export const PLAYER_W = 20;
export const PLAYER_H = 28;

export interface Box { x: number; y: number; w: number; h: number; vx: number; vy: number }

export interface Player extends Box {
  facing: 1 | -1;
  onGround: boolean;
  coyote: number;
  buffer: number;
  jumpHeld: boolean;
  jumpWas: boolean;
  dashWas: boolean;
  spinWas: boolean;
  doubleLeft: number;
  dashT: number;
  dashCd: number;
  spinT: number;
  gliding: boolean;
  /** In the air by his own jump (so letting go of the button cuts it short); a spring or a stomp is not that. */
  jumping: boolean;
  energy: number;
  hatless: boolean;
  invuln: number;
  eatT: number;
  hurtT: number;
  landSquash: number;
  alive: boolean;
  /** How long ago he last stood on solid ground, for the "lost footing" death line. */
  air: number;
  standing: Mover | null;
  dropT: number;
}

export interface Enemy extends Box {
  id: number;
  kind: EnemyKind;
  skin: number;
  dir: 1 | -1;
  onGround: boolean;
  t: number;
  state: 'walk' | 'wait' | 'hop' | 'dive' | 'flee' | 'throw' | 'dying';
  alive: boolean;
  baseY: number;
  homeX: number;
  loot: number;
  dying: number;
  shootT: number;
}

/** `own` is whose it is to take: the kuchebi are Sensei's, the medals Yavela's. Nothing says, and it is Sensei's. */
export interface Item { id: number; gold: boolean; x: number; y: number; taken: boolean; bob: number; from: 'level' | 'block' | 'loot' | 'boss'; own?: Role }
export interface Body { x: number; y: number; vx: number; vy: number; life: number; skin: number; rot: number; vr: number }
export interface Shot {
  x: number; y: number; w: number; h: number; vx: number; vy: number; g: number; life: number;
  kind: 'tomato' | 'dough' | 'soup' | 'pin' | 'flame' | 'crumb' | 'rain' | 'wave' | 'herring' | 'shoe' | 'howl';
  hurts: boolean;
  /** A warning first: while this counts down the thing is only drawn, not moved, and it hurts no one. */
  delay?: number;
}
export interface Mover { id: number; x: number; y: number; w: number; h: number; vx: number; vy: number; ox: number; oy: number; range: number; dir: 1 | -1; horizontal: boolean; dx: number; dy: number }
export interface Spring { x: number; y: number; t: number }
export interface Checkpoint { id: number; x: number; y: number; hit: boolean }
export interface Zone { id: number; x: number; y: number; w: number; h: number; found: boolean }
export interface CapEntity { x: number; y: number; vx: number; vy: number; t: number; rot: number; onGround: boolean; away: number }
/** A board with a word on it, or (with `npc`: 0 Toko, 1 Mazana) a friend who says it. */
export interface Sign { x: number; y: number; text: string; npc?: number }

/** What goes along the floor and is jumped, rather than flying and splashing on whatever it meets. */
const along = (k: Shot['kind']) => k === 'wave' || k === 'flame' || k === 'howl';

/**
 * The other player, in a level played by two: a picture of where he was last heard to be. He is eased
 * towards `tx`, `ty` between messages, so that fifteen of them a second look like a man running.
 */
export interface Ghost {
  role: Role;
  name: string;
  /** What is drawn. */
  p: Player;
  tx: number; ty: number;
  /** When (in the game's own seconds) he was last heard from. */
  seenAt: number;
  /** Heard from at all yet. */
  has: boolean;
  /** At the door. */
  done: boolean;
  paused: boolean;
}

interface Snapshot { kuchebi: number; gold: number; secrets: number; taken: number[]; killed: number[]; broken: number[]; x: number; y: number; noCapLost: boolean }

export interface Game {
  level: Level;
  t: number;
  acc: number;
  player: Player;
  enemies: Enemy[];
  items: Item[];
  bodies: Body[];
  shots: Shot[];
  movers: Mover[];
  springs: Spring[];
  checkpoints: Checkpoint[];
  zones: Zone[];
  signs: Sign[];
  cap: CapEntity | null;
  crumble: Map<number, { t: number; fallen: boolean; back: number }>;
  broken: Set<number>;
  taken: Set<number>;
  killed: Set<number>;
  kuchebi: number;
  gold: number;
  secrets: number;
  abilities: Abilities;
  baseTotal: number;
  events: GameEvent[];
  status: 'play' | 'dead' | 'done';
  cause: Cause | null;
  deathT: number;
  boss: Boss | null;
  exitOpen: boolean;
  /** Seconds before a shut door may say so again (it is said when he comes to it, not every step he stands there). */
  doorT: number;
  noCapLost: boolean;
  hatlessCheckpoint: boolean;
  snapshot: Snapshot;
  nextId: number;
  deaths: number;
  seed: number;
  /** Who this phone is playing. */
  role: Role;
  /** A level played by two: the kuchebi and the medals are told apart, and the other one is in the picture. */
  coop: boolean;
  partner: Ghost | null;
  /** Who broke which block: what is inside is for whoever broke it. */
  brokenBy: Map<number, Role>;
  /** Thieves that got away with their loot: gone from this phone's level, but not beaten, so the other player's phone keeps them. */
  fled: Set<number>;
  /**
   * Somebody watching, not playing: nobody is in the level but the two players' pictures. The world goes
   * on around them — the creatures walk, the platforms move, the boss fights — but nothing is eaten,
   * nobody is hurt and nothing is decided here: what has happened comes from the players' phones, and
   * where each of them is comes from their phones too. `name` is whose picture is the one being followed.
   */
  observer: { name: string } | null;
}

/** In a level played by two, which of them a kuchi is for: the clusters take turns. */
export function coopOwner(s: Spawn): Role { return (s.grp ?? s.id) % 2 === 0 ? 'sensei' : 'yavela'; }

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

const emit = (g: Game, e: GameEvent) => { g.events.push(e); };

// ── Setting a level up ─────────────────────────────────────────────────────────

export const ABILITY_AT = { double: 15, glide: 45, dash: 90, spin: 170 } as const;

/** Which abilities a lifetime total of that many კუჭები has earned. */
export function abilitiesFor(total: number): Abilities {
  return { double: total >= ABILITY_AT.double, glide: total >= ABILITY_AT.glide, dash: total >= ABILITY_AT.dash, spin: total >= ABILITY_AT.spin };
}

export function newPlayer(x: number, y: number): Player {
  return {
    x, y, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0, facing: 1, onGround: false, coyote: 0, buffer: 0, jumpHeld: false, jumpWas: false, dashWas: false,
    spinWas: false, doubleLeft: 0, dashT: 0, dashCd: 0, spinT: 0, gliding: false, jumping: false, energy: MAX_ENERGY, hatless: false, invuln: 0, eatT: 0, hurtT: 0,
    landSquash: 0, alive: true, air: 0, standing: null, dropT: 0,
  };
}

const SIZE: Record<EnemyKind, { w: number; h: number }> = {
  walker: { w: 26, h: 24 }, hopper: { w: 24, h: 24 }, flyer: { w: 26, h: 22 }, thief: { w: 28, h: 22 }, shooter: { w: 28, h: 30 },
};

function spawnEnemy(g: Game, s: Spawn): Enemy {
  const { w, h } = SIZE[s.type as EnemyKind];
  const x = s.x * TS + (TS - w) / 2, y = (s.y + 1) * TS - h;
  return {
    id: s.id, kind: s.type as EnemyKind, skin: s.skin ?? 0, x, y, w, h, vx: 0, vy: 0, dir: -1, onGround: false, t: 0,
    state: s.type === 'walker' ? 'walk' : s.type === 'thief' ? 'wait' : 'wait', alive: true, baseY: y, homeX: x, loot: 0, dying: 0,
    shootT: 1 + (s.id % 5) * 0.3,
  };
}

/** Put the things of a level where they belong — all of them, except what has already been taken or killed. */
function populate(g: Game): void {
  g.enemies = []; g.items = []; g.movers = []; g.springs = []; g.checkpoints = []; g.zones = []; g.signs = []; g.bodies = []; g.shots = [];
  for (const s of g.level.spawns) {
    switch (s.type) {
      case 'kuchi': case 'gold':
        g.items.push({ id: s.id, gold: s.type === 'gold', x: s.x * TS + TS / 2, y: s.y * TS + TS / 2, taken: g.taken.has(s.id), bob: s.id * 0.7, from: 'level', own: g.coop ? coopOwner(s) : 'sensei' });
        break;
      case 'walker': case 'hopper': case 'flyer': case 'thief': case 'shooter':
        if (!g.killed.has(s.id)) g.enemies.push(spawnEnemy(g, s));
        break;
      case 'checkpoint': g.checkpoints.push({ id: s.id, x: s.x * TS, y: s.y * TS, hit: g.snapshot.x >= s.x * TS && g.snapshot.x > 0 }); break;
      case 'secret': g.zones.push({ id: s.id, x: s.x * TS, y: s.y * TS, w: (s.w ?? 1) * TS, h: (s.h ?? 1) * TS, found: false }); break;
      case 'spring': g.springs.push({ x: s.x * TS, y: s.y * TS, t: 0 }); break;
      case 'mover': {
        const horizontal = (s.h ?? 0) === 0;
        g.movers.push({
          id: s.id, x: s.x * TS, y: s.y * TS, w: (s.w ?? 3) * TS, h: 10, vx: 0, vy: 0, ox: s.x * TS, oy: s.y * TS, range: (s.range ?? 4) * TS,
          dir: 1, horizontal, dx: 0, dy: 0,
        });
        break;
      }
      case 'sign': g.signs.push({ x: s.x * TS, y: s.y * TS, text: s.text ?? '' }); break;
      case 'npc': g.signs.push({ x: s.x * TS, y: s.y * TS, text: s.text ?? '', npc: s.skin ?? 0 }); break;
      default: break;
    }
  }
  // What the blocks that are already broken let out, and what a fallen boss left.
  for (const i of g.broken) { const it = blockItem(g, i); if (it) g.items.push(it); }
  if (g.boss && !g.boss.alive) bossReward(g);
}

export function createGame(level: Level, opts: { baseTotal?: number; abilities?: Abilities; role?: Role; coop?: boolean; observer?: boolean } = {}): Game {
  const baseTotal = opts.baseTotal ?? 0;
  const g: Game = {
    level, t: 0, acc: 0, player: newPlayer(level.start.x * TS + (TS - PLAYER_W) / 2, level.start.y * TS + TS - PLAYER_H),
    enemies: [], items: [], bodies: [], shots: [], movers: [], springs: [], checkpoints: [], zones: [], signs: [], cap: null, crumble: new Map(),
    broken: new Set(), taken: new Set(), killed: new Set(), kuchebi: 0, gold: 0, secrets: 0,
    abilities: { ...abilitiesFor(baseTotal), ...(opts.abilities ?? {}) }, baseTotal, events: [], status: 'play', cause: null, deathT: 0, boss: null,
    exitOpen: !level.boss, doorT: 0, noCapLost: true, hatlessCheckpoint: false,
    snapshot: { kuchebi: 0, gold: 0, secrets: 0, taken: [], killed: [], broken: [], x: 0, y: 0, noCapLost: true }, nextId: DYNAMIC_ID, deaths: 0,
    seed: hashOf(level.id), role: opts.role ?? 'sensei', coop: !!opts.coop, partner: null, brokenBy: new Map(), fled: new Set(),
    observer: opts.observer ? { name: '' } : null,
  };
  // Abilities already earned stay earned, however the number of this run goes.
  g.abilities = { double: g.abilities.double || baseTotal >= ABILITY_AT.double, glide: g.abilities.glide || baseTotal >= ABILITY_AT.glide, dash: g.abilities.dash || baseTotal >= ABILITY_AT.dash, spin: g.abilities.spin || baseTotal >= ABILITY_AT.spin };
  populate(g);
  if (level.boss) g.boss = makeBoss(level);
  return g;
}

// ── Tiles ──────────────────────────────────────────────────────────────────────

/** What a tile is *now*: a broken block is air, a crumbled platform is air. */
export function tileAt(g: Game, tx: number, ty: number): number {
  const l = g.level;
  if (tx < 0 || tx >= l.w) return Tile.SOLID;
  if (ty < 0) return Tile.EMPTY;
  if (ty >= l.h) return Tile.EMPTY;
  const i = ty * l.w + tx;
  const t = l.tiles[i]!;
  if (t === Tile.DOUGH && g.broken.has(i)) return Tile.EMPTY;
  if (t === Tile.CRUMBLE && g.crumble.get(i)?.fallen) return Tile.EMPTY;
  return t;
}
const isSolidTile = (t: number) => t === Tile.SOLID || t === Tile.DOUGH || t === Tile.CRUMBLE;

// ── Moving a box through tiles ─────────────────────────────────────────────────

interface Moved { hitX: boolean; landed: boolean; bumped: boolean; ceilTx: number; ceilTy: number; onOneWay: boolean }

/**
 * Advance a box by its velocity and push it out of whatever it has entered. `oneWay` says whether
 * a thin platform may be landed on (anything that can be dropped through is let through by the
 * caller). Speeds here are far below a tile per step, so nothing tunnels.
 */
function moveBox(g: Game, b: Box, dt: number, oneWay = true, ignoreSolids = false): Moved {
  const out: Moved = { hitX: false, landed: false, bumped: false, ceilTx: -1, ceilTy: -1, onOneWay: false };
  b.x += b.vx * dt;
  if (!ignoreSolids) {
    const ty0 = Math.floor(b.y / TS), ty1 = Math.floor((b.y + b.h - 0.01) / TS);
    if (b.vx > 0) {
      const tx = Math.floor((b.x + b.w) / TS);
      for (let ty = ty0; ty <= ty1; ty++) if (isSolidTile(tileAt(g, tx, ty))) { b.x = tx * TS - b.w; b.vx = 0; out.hitX = true; break; }
    } else if (b.vx < 0) {
      const tx = Math.floor(b.x / TS);
      for (let ty = ty0; ty <= ty1; ty++) if (isSolidTile(tileAt(g, tx, ty))) { b.x = (tx + 1) * TS; b.vx = 0; out.hitX = true; break; }
    }
  }
  const prevBottom = b.y + b.h;
  b.y += b.vy * dt;
  const tx0 = Math.floor(b.x / TS), tx1 = Math.floor((b.x + b.w - 0.01) / TS);
  if (b.vy > 0) {
    const ty = Math.floor((b.y + b.h) / TS);
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = tileAt(g, tx, ty);
      if ((!ignoreSolids && isSolidTile(t)) || (oneWay && t === Tile.ONEWAY && prevBottom <= ty * TS + 0.6)) {
        b.y = ty * TS - b.h; b.vy = 0; out.landed = true; out.onOneWay = t === Tile.ONEWAY;
        if (t === Tile.CRUMBLE) { const i = ty * g.level.w + tx; if (!g.crumble.has(i)) g.crumble.set(i, { t: 0.5, fallen: false, back: 0 }); }
        break;
      }
    }
  } else if (b.vy < 0 && !ignoreSolids) {
    const ty = Math.floor(b.y / TS);
    for (let tx = tx0; tx <= tx1; tx++) {
      if (isSolidTile(tileAt(g, tx, ty))) { b.y = (ty + 1) * TS; b.vy = 0; out.bumped = true; out.ceilTx = tx; out.ceilTy = ty; break; }
    }
  }
  return out;
}

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// ── Eating, breaking, being hurt ───────────────────────────────────────────────

function checkUnlocks(g: Game): void {
  const total = g.baseTotal + g.kuchebi;
  for (const k of ['double', 'glide', 'dash', 'spin'] as const) {
    if (!g.abilities[k] && total >= ABILITY_AT[k]) { g.abilities[k] = true; emit(g, { type: 'unlock', ability: k }); }
  }
}

function eat(g: Game, it: Item): void {
  it.taken = true;
  g.taken.add(it.id);
  // A golden one is worth ten; the legendary one the last boss leaves behind, twenty-five.
  const n = it.from === 'boss' ? 25 : it.gold ? 10 : 1;
  g.kuchebi += n;
  if (it.gold) g.gold += 1;
  g.player.energy = Math.min(MAX_ENERGY, g.player.energy + (it.gold ? GOLD_ENERGY : EAT_ENERGY));
  g.player.eatT = it.gold ? 0.9 : 0.5;
  emit(g, { type: 'eat', x: it.x, y: it.y, gold: it.gold, id: it.id });
  // What is left of the khinkali is left. He does not want it.
  if (g.bodies.length < 40) g.bodies.push({ x: it.x, y: it.y + 4, vx: (rnd(g) - 0.5) * 60, vy: -120, life: 14, skin: it.id % 4, rot: 0, vr: (rnd(g) - 0.5) * 6 });
  checkUnlocks(g);
}

/** What a broken block lets out has an id of its own that does not change, so it can be let out again after a respawn. */
const blockItemId = (tileIndex: number) => 50000 + tileIndex;

function blockItem(g: Game, i: number): Item | null {
  const hid = g.level.hidden[i];
  if (!hid) return null;
  const tx = i % g.level.w, ty = Math.floor(i / g.level.w);
  const id = blockItemId(i);
  return { id, gold: hid === 'gold', x: tx * TS + TS / 2, y: ty * TS + TS / 2 - 6, taken: g.taken.has(id), bob: 0, from: 'block', own: g.brokenBy.get(i) ?? 'sensei' };
}

/** A block is broken, by `by`: what was inside is for that one. */
export function breakDough(g: Game, tx: number, ty: number, by: Role = g.role): void {
  const i = ty * g.level.w + tx;
  if (g.level.tiles[i] !== Tile.DOUGH || g.broken.has(i)) return;
  g.broken.add(i);
  g.brokenBy.set(i, by);
  emit(g, { type: 'break', x: tx * TS + TS / 2, y: ty * TS + TS / 2 });
  const it = blockItem(g, i);
  if (it) g.items.push(it);
}

export function die(g: Game, cause: Cause): void {
  if (g.status !== 'play') return;
  g.status = 'dead';
  g.cause = cause;
  g.deathT = 0;
  g.deaths += 1;
  g.player.alive = false;
  g.player.vx = 0;
  g.player.vy = -380;
  emit(g, { type: 'die', cause });
}

/**
 * Hurt him. With the cap on, it is knocked off and he is protected for a moment; with it off, this
 * is the end. `knock` is which way he is thrown.
 */
export function hurt(g: Game, cause: Cause, knock: number): void {
  const p = g.player;
  if (!p.alive || p.invuln > 0) return;
  if (p.hatless) { die(g, p.hatless && cause === 'enemy' ? 'hatless' : cause); return; }
  p.hatless = true;
  g.noCapLost = false;
  p.invuln = INVULN;
  p.hurtT = 0.5;
  p.vx = knock * 170;
  p.vy = -250;
  p.jumping = false;
  p.dashT = 0;
  p.spinT = 0;
  g.cap = { x: p.x + p.w / 2 - 9, y: p.y - 6, vx: -knock * 90 + (rnd(g) - 0.5) * 60, vy: -380, t: 0, rot: 0, onGround: false, away: 0 };
  emit(g, { type: 'capOff', x: p.x + p.w / 2, y: p.y });
}

export function killEnemy(g: Game, e: Enemy, byStomp: boolean): void {
  if (!e.alive) return;
  e.alive = false;
  e.state = 'dying';
  e.dying = 0;
  g.killed.add(e.id);
  emit(g, byStomp ? { type: 'stomp', x: e.x + e.w / 2, y: e.y, kind: e.kind } : { type: 'enemyDie', x: e.x + e.w / 2, y: e.y, kind: e.kind });
  if (e.loot > 0) {
    // A thief that is caught drops everything it took.
    const n = e.loot;
    for (let i = 0; i < Math.min(n, 8); i++) {
      g.items.push({ id: g.nextId++, gold: false, x: e.x + e.w / 2 + (i - 3) * 8, y: e.y - 10 - (i % 3) * 8, taken: false, bob: i, from: 'loot', own: g.role });
    }
    g.kuchebi += Math.max(0, n - Math.min(n, 8));
    emit(g, { type: 'recover', x: e.x + e.w / 2, y: e.y, amount: n });
    e.loot = 0;
  }
}

// ── Enemies ────────────────────────────────────────────────────────────────────

function groundAhead(g: Game, e: Enemy): boolean {
  const tx = Math.floor((e.dir > 0 ? e.x + e.w + 2 : e.x - 2) / TS);
  const ty = Math.floor((e.y + e.h + 2) / TS);
  const t = tileAt(g, tx, ty);
  return isSolidTile(t) || t === Tile.ONEWAY;
}

function updateEnemy(g: Game, e: Enemy, dt: number): void {
  const p = g.player;
  e.t += dt;
  if (e.state === 'dying') { e.dying += dt; e.vy += GRAVITY * 0.6 * dt; e.y += e.vy * dt; return; }
  const near = Math.abs(p.x - e.x) < 9 * TS && Math.abs(p.y - e.y) < 6 * TS;
  switch (e.kind) {
    case 'walker': {
      e.vx = e.dir * 46;
      e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      const m = moveBox(g, e, dt);
      e.onGround = m.landed;
      if (m.hitX || (e.onGround && !groundAhead(g, e))) e.dir = (e.dir * -1) as 1 | -1;
      break;
    }
    case 'hopper': {
      e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      const m = moveBox(g, e, dt);
      if (m.landed) { e.onGround = true; e.vx = 0; }
      if (e.onGround) {
        e.state = 'wait';
        if (e.t > 1.1 && near) {
          e.dir = p.x < e.x ? -1 : 1;
          e.vy = -400; e.vx = e.dir * 80; e.onGround = false; e.t = 0; e.state = 'hop';
        }
      }
      if (m.hitX) e.vx = 0;
      break;
    }
    case 'flyer': {
      e.x += e.dir * 55 * dt;
      e.y = e.baseY + Math.sin(e.t * 2.4) * 18;
      if (Math.abs(e.x - e.homeX) > 3 * TS) e.dir = (e.x > e.homeX ? -1 : 1);
      break;
    }
    case 'thief': {
      if (e.state === 'wait') {
        e.y = e.baseY + Math.sin(e.t * 3) * 6;
        e.x = e.homeX + Math.sin(e.t * 1.2) * 20;
        if (near && Math.abs(p.x - e.x) < 6 * TS && g.kuchebi > 0 && p.alive) { e.state = 'dive'; e.t = 0; }
      } else if (e.state === 'dive') {
        const dx = p.x + p.w / 2 - (e.x + e.w / 2), dy = p.y + p.h / 2 - (e.y + e.h / 2);
        const d = Math.hypot(dx, dy) || 1;
        e.x += (dx / d) * 150 * dt; e.y += (dy / d) * 150 * dt;
        if (e.t > 3) { e.state = 'flee'; e.t = 0; }
      } else if (e.state === 'flee') {
        e.x += (e.homeX < p.x ? -1 : 1) * 170 * dt;
        e.y -= 60 * dt;
        // It got away, and what it took goes with it. (It is gone, not fallen: dying is past the point where it is drawn.)
        if (e.t > 6 || e.y < -3 * TS) { e.alive = false; e.state = 'dying'; e.dying = 2; g.killed.add(e.id); g.fled.add(e.id); }
      }
      break;
    }
    case 'shooter': {
      e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      moveBox(g, e, dt);
      e.dir = p.x < e.x ? -1 : 1;
      e.shootT -= dt;
      if (e.shootT <= 0 && near) {
        e.shootT = 2.2;
        const dx = (p.x + p.w / 2) - (e.x + e.w / 2);
        g.shots.push({ x: e.x + e.w / 2 - 5, y: e.y, w: 10, h: 10, vx: Math.max(-170, Math.min(170, dx * 0.7)), vy: -330, g: 700, life: 4, kind: e.skin === 6 ? 'herring' : 'tomato', hurts: true });
        emit(g, { type: 'shot', x: e.x, y: e.y });
      }
      break;
    }
  }
}

// ── The player ─────────────────────────────────────────────────────────────────

function updatePlayer(g: Game, input: Input, dt: number): void {
  const p = g.player;
  p.invuln = Math.max(0, p.invuln - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.eatT = Math.max(0, p.eatT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.landSquash = Math.max(0, p.landSquash - dt * 5);
  p.dropT = Math.max(0, p.dropT - dt);
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0 && p.hurtT <= 0) p.facing = dir as 1 | -1;

  const jumpPressed = input.jump && !p.jumpWas;
  const dashPressed = input.dash && !p.dashWas;
  const spinPressed = input.spin && !p.spinWas;
  p.jumpWas = input.jump; p.dashWas = input.dash; p.spinWas = input.spin;
  p.jumpHeld = input.jump;
  if (jumpPressed) p.buffer = BUFFER; else p.buffer = Math.max(0, p.buffer - dt);
  p.coyote = p.onGround ? COYOTE : Math.max(0, p.coyote - dt);

  // abilities
  if (dashPressed && g.abilities.dash && p.dashT <= 0 && p.dashCd <= 0 && p.energy >= DASH_COST && p.hurtT <= 0) {
    p.dashT = DASH_T; p.dashCd = 0.45; p.energy -= DASH_COST; p.invuln = Math.max(p.invuln, DASH_T + 0.05);
    p.vx = p.facing * DASH_V; p.vy = 0;
    emit(g, { type: 'dash', x: p.x + p.w / 2, y: p.y + p.h / 2 });
  }
  if (spinPressed && g.abilities.spin && p.spinT <= 0 && p.energy >= SPIN_COST && p.hurtT <= 0) {
    p.spinT = SPIN_T; p.energy -= SPIN_COST; p.invuln = Math.max(p.invuln, SPIN_T);
    emit(g, { type: 'spin', x: p.x + p.w / 2, y: p.y + p.h / 2 });
  }
  p.dashT = Math.max(0, p.dashT - dt);
  p.spinT = Math.max(0, p.spinT - dt);

  // horizontal
  const top = RUN * (p.hatless ? 0.92 : 1);
  if (p.dashT > 0) {
    p.vx = p.facing * DASH_V;
    p.vy = 0;
  } else if (p.hurtT <= 0) {
    const a = (p.onGround ? ACCEL_GROUND : ACCEL_AIR) * dt;
    if (dir !== 0) p.vx += Math.max(-a, Math.min(a, dir * top - p.vx)) * (Math.sign(p.vx) !== dir && p.vx !== 0 ? 1.6 : 1);
    else { const f = (p.onGround ? FRICTION : AIR_BRAKE) * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
    p.vx = Math.max(-top * 1.15, Math.min(top * 1.15, p.vx));
  }

  // jumping
  if (p.buffer > 0 && p.coyote > 0 && p.hurtT <= 0) {
    p.vy = -JUMP_V; p.onGround = false; p.coyote = 0; p.buffer = 0; p.doubleLeft = g.abilities.double ? 1 : 0; p.jumping = true;
    emit(g, { type: 'jump', x: p.x + p.w / 2, y: p.y + p.h });
  } else if (jumpPressed && !p.onGround && p.doubleLeft > 0 && g.abilities.double && p.dashT <= 0) {
    p.vy = -DOUBLE_V; p.doubleLeft = 0; p.buffer = 0; p.jumping = true;
    emit(g, { type: 'double', x: p.x + p.w / 2, y: p.y + p.h });
  }

  // gravity, and the cap as a propeller
  const wasGliding = p.gliding;
  p.gliding = false;
  if (p.dashT <= 0) {
    let gr = GRAVITY;
    if (p.jumping && p.vy < 0 && !input.jump) gr *= 2.4;    // let go: a short hop
    p.vy = Math.min(MAX_FALL, p.vy + gr * dt);
    if (p.jumping && p.vy < -CUT_V && !input.jump && p.vy > -JUMP_V) p.vy = Math.max(p.vy, -CUT_V);
    if (g.abilities.glide && !p.onGround && input.jump && p.vy > 0 && p.energy > 1 && !p.hatless && p.hurtT <= 0) {
      p.gliding = true;
      p.vy = Math.min(p.vy, GLIDE_FALL);
      p.energy = Math.max(0, p.energy - GLIDE_DRAIN * dt);
      if (!wasGliding) emit(g, { type: 'glide', x: p.x + p.w / 2, y: p.y });
    }
  }

  // moving
  const wasGround = p.onGround;
  const prevVy = p.vy;
  // standing on a thing that moves carries him
  if (p.standing && p.onGround) { p.x += p.standing.dx; p.y += p.standing.dy; }
  const dropping = input.down && p.dropT <= 0 && p.onGround;
  if (dropping) p.dropT = 0.25;
  const m = moveBox(g, p, dt, p.dropT <= 0);
  p.onGround = m.landed;
  if (m.landed) {
    p.coyote = COYOTE; p.doubleLeft = g.abilities.double ? 1 : 0; p.jumping = false;
    if (!wasGround) { p.landSquash = Math.min(1, prevVy / 600); emit(g, { type: 'land', x: p.x + p.w / 2, y: p.y + p.h, hard: prevVy > 420 }); }
  }
  if (m.bumped && m.ceilTx >= 0) breakDough(g, m.ceilTx, m.ceilTy);
  // the movers are platforms too
  p.standing = null;
  for (const mv of g.movers) {
    const feet = p.y + p.h;
    if (p.vy >= 0 && p.x + p.w > mv.x && p.x < mv.x + mv.w && feet >= mv.y - 2 && feet <= mv.y + 12 + Math.max(0, p.vy * dt) && p.dropT <= 0) {
      p.y = mv.y - p.h; p.vy = 0; p.onGround = true; p.standing = mv; p.coyote = COYOTE; p.doubleLeft = g.abilities.double ? 1 : 0;
    }
  }
  p.air = p.onGround ? 0 : p.air + dt;

  // dash breaks the soft blocks it runs into
  if (p.dashT > 0 || p.spinT > 0) {
    const reach = p.dashT > 0 ? 6 : SPIN_R * 0.55;
    const tx0 = Math.floor((p.x - reach) / TS), tx1 = Math.floor((p.x + p.w + reach) / TS), ty0 = Math.floor(p.y / TS), ty1 = Math.floor((p.y + p.h - 1) / TS);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (g.level.tiles[ty * g.level.w + tx] === Tile.DOUGH) breakDough(g, tx, ty);
  }
}

function interactions(g: Game, dt: number): void {
  const p = g.player;
  if (!p.alive) return;

  // eating
  for (const it of g.items) {
    if (it.taken) continue;
    it.bob += dt * 3;
    if ((it.own ?? 'sensei') !== g.role) continue;     // not his: the medals are Yavela's to take, the kuchebi Sensei's
    const box = { x: it.x - 11, y: it.y - 11, w: 22, h: 22 };
    if (overlap(p, box) || (p.spinT > 0 && Math.hypot(it.x - (p.x + p.w / 2), it.y - (p.y + p.h / 2)) < SPIN_R)) eat(g, it);
  }

  // the creatures
  for (const e of g.enemies) {
    if (!e.alive) continue;
    const reach = p.spinT > 0 && Math.hypot(e.x + e.w / 2 - (p.x + p.w / 2), e.y + e.h / 2 - (p.y + p.h / 2)) < SPIN_R + e.w / 2;
    if (reach) { killEnemy(g, e, false); continue; }
    if (!overlap(p, e)) continue;
    if (p.dashT > 0) { killEnemy(g, e, false); continue; }
    const prevBottom = p.y + p.h - p.vy * dt;
    if (p.vy > 0 && prevBottom <= e.y + 8) {
      killEnemy(g, e, true);
      p.vy = -(p.jumpHeld ? 470 : 340);
      p.doubleLeft = g.abilities.double ? 1 : 0;
      p.jumping = false;
      continue;
    }
    if (e.kind === 'thief' && e.state === 'dive') {
      const n = Math.min(5, g.kuchebi);
      if (n > 0) {
        g.kuchebi -= n; e.loot += n; e.state = 'flee'; e.t = 0;
        emit(g, { type: 'steal', x: e.x, y: e.y, amount: n });
        p.invuln = Math.max(p.invuln, 0.6);
        continue;
      }
    }
    hurt(g, e.kind === 'thief' ? 'thief' : 'enemy', p.x + p.w / 2 < e.x + e.w / 2 ? -1 : 1);
  }
  // the things thrown at him
  for (const s of g.shots) {
    if (s.delay !== undefined && s.delay > 0) { s.delay -= dt; continue; }
    s.life -= dt;
    s.vy += s.g * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (!along(s.kind)) {
      // Whatever flies splashes on a wall, a floor or the top of a platform it is falling onto.
      const tt = tileAt(g, Math.floor((s.x + s.w / 2) / TS), Math.floor((s.y + s.h) / TS));
      if (isSolidTile(tt) || (tt === Tile.ONEWAY && s.vy > 0)) s.life = 0;
    }
    if (s.hurts && s.life > 0 && overlap(p, s)) {
      if (p.spinT > 0 || p.dashT > 0) { s.life = 0; continue; }
      hurt(g, 'enemy', s.vx >= 0 ? 1 : -1);
      if (!along(s.kind)) s.life = 0;
    }
  }
  g.shots = g.shots.filter(s => s.life > 0 && s.y < (g.level.h + 2) * TS && s.x > -4 * TS && s.x < (g.level.w + 4) * TS);

  // spikes, soup
  const tx0 = Math.floor(p.x / TS), tx1 = Math.floor((p.x + p.w - 1) / TS), ty0 = Math.floor(p.y / TS), ty1 = Math.floor((p.y + p.h - 1) / TS);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const t = tileAt(g, tx, ty);
    if (t === Tile.SOUP) { if (p.y + p.h > ty * TS + 10) { die(g, 'soup'); return; } }
    else if (t === Tile.SPIKES && p.y + p.h > ty * TS + TS * 0.45 && p.invuln <= 0) {
      if (p.hatless) { die(g, 'spikes'); return; }
      hurt(g, 'spikes', p.vx >= 0 ? -1 : 1);
      p.vy = -380;
    }
  }

  // springs
  for (const s of g.springs) {
    s.t = Math.max(0, s.t - dt);
    if (p.vy >= 0 && p.x + p.w > s.x + 2 && p.x < s.x + TS - 2 && p.y + p.h >= s.y + TS - 12 && p.y + p.h <= s.y + TS + 6) {
      p.vy = -SPRING_V; s.t = 0.3; p.doubleLeft = g.abilities.double ? 1 : 0; p.jumping = false;
      emit(g, { type: 'spring', x: s.x + TS / 2, y: s.y });
    }
  }

  // flags, hidden rooms
  for (const c of g.checkpoints) {
    if (!c.hit && Math.abs(p.x + p.w / 2 - (c.x + TS / 2)) < TS && Math.abs(p.y - c.y) < 3 * TS) {
      c.hit = true;
      if (p.hatless) g.hatlessCheckpoint = true;
      g.snapshot = {
        kuchebi: g.kuchebi, gold: g.gold, secrets: g.secrets, taken: [...g.taken], killed: [...g.killed], broken: [...g.broken], x: c.x + (TS - PLAYER_W) / 2, y: c.y + TS - PLAYER_H,
        noCapLost: g.noCapLost,
      };
      emit(g, { type: 'checkpoint', x: c.x + TS / 2, y: c.y });
    }
  }
  for (const z of g.zones) if (!z.found && overlap(p, z)) { z.found = true; g.secrets += 1; emit(g, { type: 'secret', x: z.x + z.w / 2, y: z.y + z.h / 2 }); }

  // the exit: open, it ends the level; shut (the boss is still standing), it says so — a door that does nothing looks like a bug
  const ex = g.level.exit;
  g.doorT = Math.max(0, g.doorT - dt);
  if (ex && overlap(p, { x: ex.x * TS - 6, y: ex.y * TS - TS, w: TS + 12, h: TS * 2 })) {
    if (g.exitOpen) {
      g.status = 'done';
      emit(g, { type: 'levelDone' });
    } else if (g.doorT <= 0) {
      g.doorT = DOOR_SHUT_EVERY;
      emit(g, { type: 'doorShut', x: ex.x * TS + TS / 2, y: ex.y * TS, boss: g.boss && g.boss.alive ? g.boss.id : null });
    }
  }

  // the cap
  const cap = g.cap;
  if (cap) {
    cap.t += dt;
    if (cap.t > CAP_HOME_AFTER) {
      // Left behind for too long, it flies back to him by itself. It is never lost.
      const dx = p.x + p.w / 2 - 9 - cap.x, dy = p.y - cap.y;
      const d = Math.hypot(dx, dy) || 1;
      cap.x += (dx / d) * 260 * dt; cap.y += (dy / d) * 260 * dt; cap.rot += 12 * dt; cap.onGround = false;
    } else {
      cap.vy = Math.min(600, cap.vy + 1100 * dt);
      cap.rot += (cap.onGround ? 0 : 9) * dt;
      const box: Box = { x: cap.x, y: cap.y, w: 18, h: 12, vx: cap.vx, vy: cap.vy };
      const m = moveBox(g, box, dt, true);
      cap.x = box.x; cap.y = box.y; cap.vx = box.vx; cap.vy = box.vy;
      if (m.landed) { cap.onGround = true; cap.vy = cap.t < 1.5 ? -140 : 0; cap.vx *= 0.6; } else cap.onGround = false;
      if (m.hitX) cap.vx = -cap.vx * 0.5;
      if (cap.y > (g.level.h + 1) * TS || tileAt(g, Math.floor((cap.x + 9) / TS), Math.floor((cap.y + 6) / TS)) === Tile.SOUP) {
        // Into a pit or the soup: it comes back, a little above where he is.
        cap.away += dt;
        cap.x = p.x; cap.y = Math.max(0, p.y - TS * 2); cap.vx = 0; cap.vy = 0; cap.onGround = false;
      }
    }
    if (cap.t > 0.45 && overlap(p, { x: cap.x - 2, y: cap.y - 2, w: 22, h: 16 })) {
      g.cap = null; p.hatless = false; p.invuln = Math.max(p.invuln, 0.6);
      emit(g, { type: 'capBack', x: p.x + p.w / 2, y: p.y });
    }
  }
}

function updateMovers(g: Game, dt: number): void {
  for (const m of g.movers) {
    const speed = 55;
    const px = m.x, py = m.y;
    // Back and forth between where it starts and `range` further on.
    if (m.horizontal) {
      m.x += m.dir * speed * dt;
      if (m.x >= m.ox + m.range) { m.x = m.ox + m.range; m.dir = -1; } else if (m.x <= m.ox) { m.x = m.ox; m.dir = 1; }
    } else {
      m.y += m.dir * speed * dt;
      if (m.y >= m.oy + m.range) { m.y = m.oy + m.range; m.dir = -1; } else if (m.y <= m.oy) { m.y = m.oy; m.dir = 1; }
    }
    m.dx = m.x - px; m.dy = m.y - py;
  }
}

function updateBodies(g: Game, dt: number): void {
  for (const b of g.bodies) {
    b.life -= dt;
    b.vy = Math.min(500, b.vy + 900 * dt);
    const box: Box = { x: b.x - 6, y: b.y - 5, w: 12, h: 10, vx: b.vx, vy: b.vy };
    const m = moveBox(g, box, dt, true);
    b.x = box.x + 6; b.y = box.y + 5; b.vx = box.vx; b.vy = box.vy;
    if (m.landed) { b.vx *= 0.8; b.vr *= 0.5; }
    b.rot += b.vr * dt;
  }
  g.bodies = g.bodies.filter(b => b.life > 0 && b.y < (g.level.h + 2) * TS);
}

function updateCrumble(g: Game, dt: number): void {
  for (const [i, c] of g.crumble) {
    if (!c.fallen) { c.t -= dt; if (c.t <= 0) { c.fallen = true; c.back = 3.2; } }
    else {
      c.back -= dt;
      // It comes back only when nobody is standing in its place.
      if (c.back <= 0 && !overlap(g.player, { x: (i % g.level.w) * TS, y: Math.floor(i / g.level.w) * TS, w: TS, h: TS })) g.crumble.delete(i);
    }
  }
}

// ── The step ───────────────────────────────────────────────────────────────────

/**
 * One step of a level somebody is only watching. Everything that belongs to a player is left out — his
 * movement, what he touches, what hurts him, the fight with the boss — because the players' phones are
 * running those, and what comes of them arrives as what has been eaten, beaten and broken (see
 * senseiCoop.ts). What is left is the world itself.
 */
function stepObserver(g: Game, dt: number): void {
  updateMovers(g, dt);
  for (const e of g.enemies) updateEnemy(g, e, dt);
  g.enemies = g.enemies.filter(e => e.alive || e.dying < 1.2);
  if (g.boss) updateBoss(g, dt);
  updateBodies(g, dt);
  updateCrumble(g, dt);
}

export function stepGame(g: Game, input: Input): void {
  const dt = STEP;
  g.t += dt;
  if (g.observer) { stepObserver(g, dt); return; }
  if (g.status === 'done') return;
  if (g.status === 'dead') {
    g.deathT += dt;
    const p = g.player;
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
    p.y += p.vy * dt;
    for (const e of g.enemies) if (e.alive) updateEnemy(g, e, dt);
    return;
  }
  updateMovers(g, dt);
  updatePlayer(g, input, dt);
  for (const e of g.enemies) updateEnemy(g, e, dt);
  g.enemies = g.enemies.filter(e => e.alive || e.dying < 1.2);
  if (g.boss) { updateBoss(g, dt); }
  interactions(g, dt);
  if (g.boss && g.status === 'play') interactBoss(g, dt, hurt);
  updateBodies(g, dt);
  updateCrumble(g, dt);
  const p = g.player;
  // The regeneration is slow: eating is how he is fed.
  if (p.dashT <= 0 && !p.gliding && p.energy < MAX_ENERGY) p.energy = Math.min(MAX_ENERGY, p.energy + 5 * dt);
  if (g.status === 'play' && p.y > (g.level.h + 1) * TS) die(g, 'pit');
}

/** Advance by `dtSec` of real time, in whole steps. */
export function advance(g: Game, dtSec: number, input: Input): void {
  g.acc += Math.min(dtSec, 0.1);
  let n = 0;
  while (g.acc >= STEP && n < 14) { stepGame(g, input); g.acc -= STEP; n++; }
}

/** Drain what happened since the last call. */
export function takeEvents(g: Game): GameEvent[] {
  const out = g.events;
  g.events = [];
  return out;
}

/** Start again from the last flag — with everything after it back where it was. */
export function respawn(g: Game): void {
  const s = g.snapshot;
  const start = { x: g.level.start.x * TS + (TS - PLAYER_W) / 2, y: g.level.start.y * TS + TS - PLAYER_H };
  g.kuchebi = s.kuchebi; g.gold = s.gold; g.secrets = s.secrets;
  g.taken = new Set(s.taken); g.killed = new Set(s.killed); g.broken = new Set(s.broken);
  g.crumble = new Map();
  g.noCapLost = s.noCapLost;
  g.status = 'play'; g.cause = null; g.deathT = 0; g.cap = null; g.doorT = 0;
  g.player = newPlayer(s.x > 0 ? s.x : start.x, s.x > 0 ? s.y : start.y);
  g.player.invuln = 1;
  g.shots = [];
  populate(g);
  for (const c of g.checkpoints) if (c.x <= (s.x || 0) + 1) c.hit = true;
  // A boss that has fallen stays fallen; one that has not starts again, with all its strength.
  if (g.level.boss && !(g.boss && !g.boss.alive)) g.boss = makeBoss(g.level);
}

/**
 * Back on his feet after a fall, in a level played by two. Unlike a level played alone, nothing is put
 * back: what was eaten stays eaten, what was beaten stays beaten, and the other player is still in
 * the middle of it. Only he goes back — to the last flag either of them reached.
 */
export function respawnCoop(g: Game): void {
  const s = g.snapshot;
  const start = { x: g.level.start.x * TS + (TS - PLAYER_W) / 2, y: g.level.start.y * TS + TS - PLAYER_H };
  g.status = 'play'; g.cause = null; g.deathT = 0; g.cap = null;
  g.player = newPlayer(s.x > 0 ? s.x : start.x, s.x > 0 ? s.y : start.y);
  g.player.invuln = 1.2;
  g.shots = [];
  g.crumble = new Map();
}

export type { Boss };
export { Tile, TS };
export const ENEMY_SIZE = SIZE;
export type { BossId };
