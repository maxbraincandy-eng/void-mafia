/**
 * სენსეის კუჭები — the four who stand in his way.
 *
 * Each boss is a small machine of named states. Each one has a moment when it can be hurt (the
 * soup monster when its head is up, the guardian when it has run into a wall, the king when he has
 * landed, the chef when he has dived) and a moment when it is merely in the way. Learn the pattern
 * and the fight is easy; that is the whole of the design.
 *
 * The arenas are laid out by senseiLevels.ts; the numbers they share with this file (where the
 * floor is, where the soup monster's head can rise) are exported from here.
 */

import { TS, Tile, rnd, type Level, type BossId, type GameEvent, type Cause } from './senseiTypes.js';
import type { Game, Shot, Enemy } from './senseiEngine.js';

export interface Boss {
  id: BossId;
  x: number; y: number; w: number; h: number; vx: number; vy: number;
  hp: number; maxHp: number;
  /** 1, then 2 (and for the chef 3) as it gets hurt. */
  phase: number;
  state: string;
  /** Seconds in the current state. */
  t: number;
  dir: 1 | -1;
  alive: boolean;
  started: boolean;
  hurtT: number;
  /** Seconds after a hit when nothing more can land. */
  invuln: number;
  /** Seconds since it fell. */
  dying: number;
  /** Which attack is next, and how far through this one it is. */
  n: number;
  k: number;
  /** The soup monster's last slot. */
  last: number;
  floorY: number;
  x0: number; x1: number;
  /** Can be hurt this very moment (the picture lights it up). */
  vulnerable: boolean;
  /** Touching it does no harm (stunned, or only a head above the soup). */
  harmless: boolean;
  /** Where a dive is aimed. */
  tx: number;
  /** Counts down to the next shot, and (for the soup monster in its second half) to the next drop of rain. */
  spawnT: number;
  rain: number;
}

/** The three places the soup monster's head comes up, in pixels from the left of the lake. */
export const SOUP_SLOTS = [464, 752, 1040];
/** The row where the floor of every arena is. */
export const FLOOR_ROW = 13;
/** An id from here on belongs to something made during the fight, not set in the level. */
export const DYNAMIC_ID = 100000;
/** What the final boss leaves behind, so the game can tell it was eaten. */
export const LEGENDARY_ID = 60100;

const SIZE: Record<BossId, { w: number; h: number; hp: number }> = {
  soup: { w: 88, h: 64, hp: 5 },
  guardian: { w: 72, h: 56, hp: 4 },
  dough: { w: 80, h: 68, hp: 6 },
  chef: { w: 64, h: 72, hp: 12 },
  naz: { w: 34, h: 60, hp: 8 },
};

/** Naz has two bodies: the girl she begins as, and the wolf she turns into at half her strength. */
export const NAZ_GIRL = { w: 34, h: 60 };
export const NAZ_WOLF = { w: 78, h: 44 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const emit = (g: Game, e: GameEvent) => { g.events.push(e); };
const set = (b: Boss, s: string, t = 0) => { b.state = s; b.t = t; b.k = 0; };
const minions = (g: Game) => g.enemies.filter(e => e.alive && e.id >= DYNAMIC_ID).length;

function floorRowOf(level: Level, col: number): number {
  for (let y = 0; y < level.h; y++) if (level.tiles[y * level.w + col] === Tile.SOLID) return y;
  return FLOOR_ROW;
}

export function makeBoss(level: Level): Boss {
  const id = level.boss as BossId;
  const a = level.arena ?? { x0: 0, x1: level.w };
  const x0 = a.x0 * TS, x1 = a.x1 * TS;
  const floorY = floorRowOf(level, a.x0 + 2) * TS;
  const s = SIZE[id];
  const b: Boss = {
    id, x: 0, y: 0, w: s.w, h: s.h, vx: 0, vy: 0, hp: s.hp, maxHp: s.hp, phase: 1, state: 'wait', t: 0, dir: -1, alive: true, started: false,
    hurtT: 0, invuln: 0, dying: 0, n: 0, k: 0, last: -1, floorY, x0, x1, vulnerable: false, harmless: true, tx: 0, spawnT: 0, rain: 1,
  };
  switch (id) {
    case 'soup': b.x = SOUP_SLOTS[1]! - s.w / 2; b.y = floorY + 40; break;
    case 'guardian': b.x = x1 - 7 * TS - s.w; b.y = floorY - s.h; break;
    case 'dough': b.x = x1 - 6 * TS - s.w; b.y = floorY - s.h; break;
    case 'chef': b.x = (x0 + x1) / 2 - s.w / 2; b.y = floorY - 195; break;
    case 'naz': b.x = x1 - 7 * TS - s.w; b.y = floorY - s.h; break;
  }
  return b;
}

function addShot(g: Game, s: Partial<Shot> & Pick<Shot, 'x' | 'y' | 'w' | 'h' | 'kind'>): void {
  g.shots.push({ vx: 0, vy: 0, g: 0, life: 3, hurts: true, ...s });
}

function addMinion(g: Game, kind: 'walker' | 'flyer', x: number, y: number, skin: number, dir: 1 | -1): void {
  const [w, h] = kind === 'walker' ? [26, 24] : [26, 22];
  const e: Enemy = {
    id: g.nextId++, kind, skin, x, y, w, h, vx: 0, vy: 0, dir, onGround: false, t: 0, state: kind === 'walker' ? 'walk' : 'wait', alive: true,
    baseY: y, homeX: x, loot: 0, dying: 0, shootT: 1,
  };
  g.enemies.push(e);
}

/** Phase for the hit points left. */
function phaseFor(b: Boss): number {
  switch (b.id) {
    case 'soup': case 'guardian': return b.hp <= 2 ? 2 : 1;
    case 'dough': return b.hp <= 3 ? 2 : 1;
    case 'chef': return b.hp <= 4 ? 3 : b.hp <= 8 ? 2 : 1;
    case 'naz': return b.hp <= b.maxHp / 2 ? 2 : 1;
  }
}

// ── The soup monster ───────────────────────────────────────────────────────────

function soupAI(g: Game, b: Boss, dt: number): void {
  const p = g.player;
  const hidden = b.floorY + 34, risen = b.floorY - 44;
  const fast = b.phase >= 2;
  b.vulnerable = false; b.harmless = true;
  switch (b.state) {
    case 'wait': b.y = hidden; set(b, 'sunk', -0.5); break;
    case 'sunk': {
      b.y = hidden;
      if (b.t >= (fast ? 0.7 : 1.2)) {
        // Sixty times in a hundred it comes up where he is, so the fight does not become a chase.
        const px = p.x + p.w / 2;
        const idx = SOUP_SLOTS.map((_, i) => i).filter(i => i !== b.last).sort((a, c) => Math.abs(SOUP_SLOTS[a]! - px) - Math.abs(SOUP_SLOTS[c]! - px));
        const i = rnd(g) < 0.6 ? idx[0]! : idx[Math.floor(rnd(g) * idx.length)]!;
        b.last = i;
        b.x = SOUP_SLOTS[i]! - b.w / 2;
        set(b, 'telegraph');
      }
      break;
    }
    case 'telegraph': b.y = hidden; if (b.t >= (fast ? 0.6 : 0.9)) set(b, 'rise'); break;
    case 'rise':
      b.y = hidden + (risen - hidden) * Math.min(1, b.t / 0.35);
      if (b.t >= 0.35) { set(b, 'risen'); b.spawnT = 0.7; }
      break;
    case 'risen': {
      b.y = risen + Math.sin(b.t * 6) * 2;
      b.vulnerable = true;
      b.spawnT -= dt;
      if (b.spawnT <= 0) {
        b.spawnT = fast ? 0.9 : 1.25;
        const sx = b.x + b.w / 2 - 6, sy = b.y + 6;
        const dx = p.x + p.w / 2 - (sx + 6);
        for (const off of fast ? [-70, 70] : [0]) {
          addShot(g, { x: sx, y: sy, w: 12, h: 12, vx: clamp(dx * 0.8 + off, -250, 250), vy: -360, g: 720, life: 4, kind: 'soup' });
        }
        emit(g, { type: 'shot', x: sx, y: sy });
      }
      if (b.t >= (fast ? 3.0 : 3.6)) set(b, 'sink');
      break;
    }
    case 'sink':
      b.y = risen + (hidden - risen) * Math.min(1, b.t / 0.35);
      if (b.t >= 0.35) set(b, 'sunk');
      break;
    default: set(b, 'sunk');
  }
  // In the second half it rains soup, and he has to keep moving.
  if (fast && b.state !== 'wait') {
    b.rain -= dt;
    if (b.rain <= 0) {
      b.rain = 1.15;
      const x = clamp(p.x + p.w / 2 + (rnd(g) - 0.5) * 220, b.x0 + 16, b.x1 - 16);
      addShot(g, { x: x - 6, y: Math.max(-160, p.y - 300), w: 12, h: 14, vy: 0, g: 900, life: 3, kind: 'rain' });
    }
  }
}

// ── The guardian ───────────────────────────────────────────────────────────────

function guardianAI(g: Game, b: Boss, dt: number): void {
  const p = g.player;
  const px = p.x + p.w / 2, cx = b.x + b.w / 2;
  const fast = b.phase >= 2;
  b.vulnerable = false; b.harmless = false;
  b.y = b.floorY - b.h;
  const lo = b.x0 + 2 * TS, hi = b.x1 - 2 * TS - b.w;
  switch (b.state) {
    case 'wait': set(b, 'idle'); break;
    case 'idle': b.dir = px < cx ? -1 : 1; if (b.t >= (fast ? 0.6 : 1.0)) set(b, 'telegraph'); break;
    case 'telegraph':
      // He is aimed while his eyes warm up, and not for the last moment: that is the dodge.
      if (b.t < (fast ? 0.4 : 0.65)) b.dir = px < cx ? -1 : 1;
      if (b.t >= (fast ? 0.7 : 1.1)) set(b, 'charge');
      break;
    case 'charge': {
      b.x += b.dir * (fast ? 330 : 270) * dt;
      if (b.x <= lo || b.x >= hi) {
        b.x = clamp(b.x, lo, hi);
        emit(g, { type: 'quake', x: b.x + b.w / 2, y: b.floorY });
        // Whatever was holding the ceiling up comes down, one piece after another, each with a shadow first.
        const n = fast ? 7 : 4;
        for (let i = 0; i < n; i++) {
          addShot(g, { x: lo + rnd(g) * (hi + b.w - lo) - 7, y: b.floorY - 330, w: 14, h: 14, vy: 0, g: 800, life: 2.5, kind: 'crumb', delay: 0.4 + i * 0.2 });
        }
        set(b, 'quake');
      }
      break;
    }
    case 'quake': b.harmless = true; if (b.t >= 0.5) set(b, 'stun'); break;
    case 'stun': b.vulnerable = true; b.harmless = true; if (b.t >= 3.2) set(b, 'recover'); break;
    case 'recover': if (b.t >= 0.5) set(b, 'idle'); break;
    default: set(b, 'idle');
  }
}

// ── The king of dough ──────────────────────────────────────────────────────────

const KING_G = 1300;

function doughAI(g: Game, b: Boss, dt: number): void {
  const p = g.player;
  const px = p.x + p.w / 2, cx = b.x + b.w / 2;
  const fast = b.phase >= 2;
  const floor = b.floorY - b.h;
  const lo = b.x0 + 2 * TS, hi = b.x1 - 2 * TS - b.w;
  b.vulnerable = false; b.harmless = false;
  switch (b.state) {
    case 'wait': b.y = floor; set(b, 'idle'); break;
    case 'idle': {
      b.y = floor;
      b.dir = px < cx ? -1 : 1;
      if (b.t >= (fast ? 0.6 : 0.95)) {
        const seq = fast ? ['hop', 'throw', 'hop', 'summon'] : ['hop', 'throw', 'summon'];
        const next = seq[b.n % seq.length]!;
        b.n++;
        set(b, next);
        b.spawnT = 0.4;
      }
      break;
    }
    case 'hop': {
      b.y = floor;
      if (b.t >= 0.5) {
        const air = 0.85;
        b.vx = clamp((px - cx) / air, -280, 280);
        b.vy = -KING_G * air / 2;
        set(b, 'air');
      }
      break;
    }
    case 'air': {
      b.vy += KING_G * dt;
      b.x = clamp(b.x + b.vx * dt, lo, hi);
      b.y += b.vy * dt;
      if (b.vy > 0 && b.y >= floor) {
        b.y = floor; b.vx = 0; b.vy = 0;
        emit(g, { type: 'quake', x: b.x + b.w / 2, y: b.floorY });
        for (const d of [-1, 1]) {
          addShot(g, { x: b.x + b.w / 2 + d * 30 - 13, y: b.floorY - 16, w: 26, h: 16, vx: d * (fast ? 270 : 220), life: 3.5, kind: 'wave' });
        }
        set(b, 'dazed');
      }
      break;
    }
    case 'dazed': b.y = floor; b.vulnerable = true; b.harmless = true; if (b.t >= (fast ? 1.3 : 1.8)) set(b, 'idle'); break;
    case 'throw': {
      b.y = floor;
      if (b.t >= 0.4 && b.k < 3) {
        b.spawnT -= dt;
        if (b.spawnT <= 0) {
          b.spawnT = 0.3;
          const sx = b.x + b.w / 2 - 7, sy = b.y + 8;
          addShot(g, { x: sx, y: sy, w: 14, h: 14, vx: clamp((px - sx) * 0.9 + (b.k - 1) * 60, -260, 260), vy: -300, g: 600, life: 4, kind: 'dough' });
          emit(g, { type: 'shot', x: sx, y: sy });
          b.k++;
        }
      }
      if (b.k >= 3 && b.t >= 1.6) set(b, 'idle');
      break;
    }
    case 'summon': {
      b.y = floor;
      if (b.t >= 0.6 && b.k === 0) {
        b.k = 1;
        const room = 3 - minions(g);
        if (room >= 1) addMinion(g, 'walker', lo + 40, b.floorY - 24, 3, 1);
        if (room >= 2) addMinion(g, 'walker', hi + b.w - 66, b.floorY - 24, 3, -1);
        set(b, 'tired');
      }
      break;
    }
    case 'tired': b.y = floor; b.vulnerable = true; b.harmless = true; if (b.t >= 1.8) set(b, 'idle'); break;
    default: set(b, 'idle');
  }
}

// ── The chef ───────────────────────────────────────────────────────────────────

function chefAI(g: Game, b: Boss, dt: number): void {
  const p = g.player;
  const px = p.x + p.w / 2, cx = b.x + b.w / 2;
  const ph = b.phase;
  const hover = b.floorY - 195;
  const floor = b.floorY - b.h;
  const lo = b.x0 + 2 * TS, hi = b.x1 - 2 * TS - b.w;
  b.vulnerable = false; b.harmless = false;
  switch (b.state) {
    case 'wait': b.y = hover; set(b, 'idle'); break;
    case 'idle': {
      b.y = hover + Math.sin(g.t * 2.2) * 8;
      const dx = px - cx;
      const sp = ph === 1 ? 70 : ph === 2 ? 95 : 120;
      b.x = clamp(b.x + Math.sign(dx) * Math.min(Math.abs(dx), sp * dt), lo, hi);
      b.dir = dx < 0 ? -1 : 1;
      if (b.t >= (ph === 1 ? 1.4 : ph === 2 ? 1.0 : 0.7)) {
        const seq = ph === 1 ? ['pins', 'dive', 'pins', 'dive'] : ph === 2 ? ['flames', 'pins', 'summon', 'dive'] : ['ring', 'flames', 'dive', 'summon', 'dive'];
        const next = seq[b.n % seq.length]!;
        b.n++;
        set(b, next);
        b.spawnT = 0;
      }
      break;
    }
    case 'pins': {
      b.y = hover;
      if (b.t >= 0.5 && b.k < 3) {
        b.spawnT -= dt;
        if (b.spawnT <= 0) {
          b.spawnT = 0.22;
          const sx = b.x + b.w / 2 - 9, sy = b.y + 20;
          addShot(g, { x: sx, y: sy, w: 18, h: 18, vx: clamp((px - sx) * 0.8 + (b.k - 1) * 70, -270, 270), vy: -250, g: 650, life: 4, kind: 'pin' });
          emit(g, { type: 'shot', x: sx, y: sy });
          b.k++;
        }
      }
      if (b.k >= 3 && b.t >= 1.5) set(b, 'idle');
      break;
    }
    case 'ring': {
      b.y = hover;
      if (b.t >= 0.6 && b.k === 0) {
        b.k = 1;
        const turn = rnd(g) * Math.PI / 4;
        for (let i = 0; i < 8; i++) {
          const a = turn + i * Math.PI / 4;
          addShot(g, { x: b.x + b.w / 2 - 9, y: b.y + 30, w: 18, h: 18, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, g: 0, life: 2.6, kind: 'pin' });
        }
        emit(g, { type: 'shot', x: b.x + b.w / 2, y: b.y });
      }
      if (b.t >= 1.7) set(b, 'idle');
      break;
    }
    case 'flames': {
      b.y = hover;
      if (b.t >= 0.4 && b.k === 0) {
        b.k = 1;
        for (const off of [-96, 0, 96]) {
          addShot(g, { x: clamp(px + off, b.x0 + 2 * TS + 14, b.x1 - 2 * TS - 14) - 14, y: b.floorY - 120, w: 28, h: 120, life: 0.9, kind: 'flame', delay: 0.9 });
        }
      }
      if (b.t >= 2.3) set(b, 'idle');
      break;
    }
    case 'summon': {
      b.y = hover;
      if (b.t >= 0.5 && b.k === 0) {
        b.k = 1;
        const room = 3 - minions(g);
        if (room >= 1) addMinion(g, 'flyer', b.x - 20, b.y + 20, 4, -1);
        if (room >= 2) addMinion(g, ph >= 3 ? 'walker' : 'flyer', ph >= 3 ? lo + 30 : b.x + b.w - 6, ph >= 3 ? b.floorY - 24 : b.y + 20, 4, 1);
      }
      if (b.t >= 1.3) set(b, 'idle');
      break;
    }
    case 'dive': {
      // He hangs over Sensei and follows him, then stops a moment before he drops: that moment is the warning.
      if (b.t < 0.65) { b.x = clamp(b.x + Math.sign(px - cx) * Math.min(Math.abs(px - cx), 230 * dt), lo, hi); b.tx = px; }
      b.y = hover + (b.t > 0.65 ? Math.sin(b.t * 60) * 2 : 0);
      if (b.t >= 0.95) set(b, 'fall');
      break;
    }
    case 'fall': {
      b.y += 820 * dt;
      if (b.y >= floor) {
        b.y = floor;
        emit(g, { type: 'quake', x: b.x + b.w / 2, y: b.floorY });
        if (ph >= 2) for (const d of [-1, 1]) addShot(g, { x: b.x + b.w / 2 + d * 30 - 13, y: b.floorY - 16, w: 26, h: 16, vx: d * (ph >= 3 ? 280 : 230), life: 3.5, kind: 'wave' });
        set(b, 'tired');
      }
      break;
    }
    case 'tired': {
      b.y = floor; b.vulnerable = true; b.harmless = true;
      if (b.t >= (ph === 1 ? 2.6 : ph === 2 ? 2.1 : 1.7)) set(b, 'rise');
      break;
    }
    case 'rise': {
      b.y -= 380 * dt;
      if (b.y <= hover) { b.y = hover; set(b, 'idle'); }
      break;
    }
    default: set(b, 'idle');
  }
}

// ── Naz, and the wolf she turns into ───────────────────────────────────────────

/**
 * She begins as a girl in black with a pink bow ("ironic"), who throws her shoes and dashes across the
 * hall, and stops at the wall to fix her lipstick: that is when she can be jumped on. At half strength
 * she screams that she is a goth, turns into a wolf, and keeps the same three habits, bigger: a pounce,
 * a dash and a howl whose shock waves go along the floor. Every one of them is a warning first, and
 * every one of them ends with her tired.
 */
function nazAI(g: Game, b: Boss, dt: number): void {
  const p = g.player;
  const px = p.x + p.w / 2, cx = b.x + b.w / 2;
  const wolf = b.phase >= 2;
  const face: 1 | -1 = px < cx ? -1 : 1;
  const lo = b.x0 + 2 * TS, hi = b.x1 - 2 * TS - b.w;
  const floor = b.floorY - b.h;
  b.vulnerable = false; b.harmless = false;
  switch (b.state) {
    case 'wait': b.y = floor; set(b, 'idle'); break;
    case 'idle': {
      b.y = floor; b.dir = face;
      // she comes into the picture quickly, then keeps her distance from his boots: no closer than a couple of jumps
      const dist = Math.abs(px - cx);
      if (dist > 150) b.x = clamp(b.x + face * (dist > 340 ? (wolf ? 260 : 200) : (wolf ? 120 : 55)) * dt, lo, hi);
      // and nothing is thrown, or run, or pounced until she is where he can see it
      if (b.t >= (wolf ? 0.7 : 1.0) && dist < 380) {
        const seq = wolf ? ['crouch', 'dashwind', 'howl', 'crouch', 'howl', 'dashwind'] : ['throw', 'dashwind', 'throw', 'dashwind'];
        const next = seq[b.n % seq.length]!;
        b.n++;
        set(b, next);
        b.spawnT = 0.3;
      }
      break;
    }
    case 'throw': {
      b.y = floor; b.dir = face;
      if (b.t >= 0.5 && b.k < 3) {
        b.spawnT -= dt;
        if (b.spawnT <= 0) {
          b.spawnT = 0.32;
          const sx = b.x + b.w / 2 - 8, sy = b.y + 10;
          addShot(g, { x: sx, y: sy, w: 16, h: 12, vx: clamp((px - sx) * 0.9 + (b.k - 1) * 70, -270, 270), vy: -300, g: 600, life: 4, kind: 'shoe' });
          emit(g, { type: 'shot', x: sx, y: sy });
          b.k++;
        }
      }
      if (b.k >= 3 && b.t >= 1.7) set(b, 'idle');
      break;
    }
    case 'dashwind': {
      b.y = floor;
      if (b.t < (wolf ? 0.35 : 0.45)) b.dir = face;
      if (b.t >= (wolf ? 0.65 : 0.85)) set(b, 'dash');
      break;
    }
    case 'dash': {
      b.y = floor;
      b.x += b.dir * (wolf ? 420 : 300) * dt;
      if (b.x <= lo || b.x >= hi) {
        b.x = clamp(b.x, lo, hi);
        emit(g, { type: 'quake', x: b.x + b.w / 2, y: b.floorY });
        set(b, 'tired');
      }
      break;
    }
    case 'crouch': {
      b.y = floor;
      if (b.t < 0.3) { b.dir = face; b.tx = px; }
      if (b.t >= 0.65) {
        const air = 0.8;
        b.vx = clamp((b.tx - cx) / air, -320, 320);
        b.vy = -KING_G * air / 2;
        set(b, 'air');
      }
      break;
    }
    case 'air': {
      b.vy += KING_G * dt;
      b.x = clamp(b.x + b.vx * dt, lo, hi);
      b.y += b.vy * dt;
      if (b.vy > 0 && b.y >= floor) {
        b.y = floor; b.vx = 0; b.vy = 0;
        emit(g, { type: 'quake', x: b.x + b.w / 2, y: b.floorY });
        for (const d of [-1, 1]) addShot(g, { x: b.x + b.w / 2 + d * 36 - 13, y: b.floorY - 16, w: 26, h: 16, vx: d * 200, life: 3.2, kind: 'wave' });
        set(b, 'dazed');
      }
      break;
    }
    case 'howl': {
      b.y = floor; b.dir = face;
      if (b.k === 0 && b.t >= 0.7) {
        b.k = 1;
        emit(g, { type: 'bossShout', boss: 'naz', x: b.x + b.w / 2, y: b.y });
        for (const d of [-1, 1]) addShot(g, { x: b.x + b.w / 2 + d * 40 - 15, y: b.floorY - 22, w: 30, h: 22, vx: d * 170, life: 4.2, kind: 'howl' });
      }
      if (b.k === 1 && b.t >= 1.3) {
        b.k = 2;
        for (const d of [-1, 1]) addShot(g, { x: b.x + b.w / 2 + d * 40 - 15, y: b.floorY - 22, w: 30, h: 22, vx: d * 250, life: 3.2, kind: 'howl' });
      }
      if (b.t >= 1.6) set(b, 'hoarse');
      break;
    }
    case 'transform': {
      b.harmless = true;
      // she goes dark at the middle of it, and comes out a wolf, standing where the girl stood
      if (b.k === 0 && b.t >= 0.9) {
        b.k = 1;
        const mid = b.x + b.w / 2;
        b.w = NAZ_WOLF.w; b.h = NAZ_WOLF.h;
        b.x = clamp(mid - b.w / 2, b.x0 + 2 * TS, b.x1 - 2 * TS - b.w);
      }
      b.y = b.floorY - b.h;
      if (b.t >= 1.9) set(b, 'idle');
      break;
    }
    case 'tired': b.y = floor; b.vulnerable = true; b.harmless = true; if (b.t >= (wolf ? 2.0 : 2.6)) set(b, 'idle'); break;
    case 'dazed': b.y = floor; b.vulnerable = true; b.harmless = true; if (b.t >= 1.6) set(b, 'idle'); break;
    case 'hoarse': b.y = floor; b.vulnerable = true; b.harmless = true; if (b.t >= 1.3) set(b, 'idle'); break;
    case 'recover': b.y = floor; b.harmless = true; if (b.t >= 0.5) set(b, 'idle'); break;
    default: set(b, 'idle');
  }
}

// ── Stepping ───────────────────────────────────────────────────────────────────

export function updateBoss(g: Game, dt: number): void {
  const b = g.boss;
  if (!b) return;
  b.t += dt;
  b.hurtT = Math.max(0, b.hurtT - dt);
  b.invuln = Math.max(0, b.invuln - dt);
  if (!b.alive) { b.dying += dt; return; }
  if (!b.started) {
    if (g.player.x + g.player.w / 2 > b.x0 + 4 * TS) { b.started = true; emit(g, { type: 'bossIntro', boss: b.id }); }
    return;
  }
  switch (b.id) {
    case 'soup': soupAI(g, b, dt); break;
    case 'guardian': guardianAI(g, b, dt); break;
    case 'dough': doughAI(g, b, dt); break;
    case 'chef': chefAI(g, b, dt); break;
    case 'naz': nazAI(g, b, dt); break;
  }
}

/** The part of it that can be touched right now. */
export function bossBox(b: Boss): { x: number; y: number; w: number; h: number } | null {
  if (!b.alive) return null;
  if (b.id === 'soup') {
    const up = b.state === 'risen' || b.state === 'sink' || (b.state === 'rise' && b.t > 0.15);
    return up ? { x: b.x + 6, y: b.y, w: b.w - 12, h: 26 } : null;
  }
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

/**
 * Three golden kuchebi (and, for the last of them, the legendary one), laid where he fell. In a level
 * played by two there is a set for each of them — Sensei's kuchebi, and beside them Yavela's cups, with
 * numbers a thousand higher — so that the end of a fight is worth the same to both.
 */
export function bossReward(g: Game): void {
  const b = g.boss;
  if (!b) return;
  const cx = b.x + b.w / 2;
  const y = b.floorY - 30;
  for (const own of g.coop ? (['sensei', 'yavela'] as const) : (['sensei'] as const)) {
    const off = own === 'yavela' ? 1000 : 0;
    const dx = own === 'yavela' ? 22 : 0, dy = own === 'yavela' ? -10 : 0;
    for (let k = 0; k < 3; k++) {
      const id = 60000 + off + k;
      if (g.items.some(i => i.id === id)) continue;
      g.items.push({ id, gold: true, x: cx + (k - 1) * 40 + dx, y: y + dy, taken: g.taken.has(id), bob: k, from: 'loot', own });
    }
    const lid = LEGENDARY_ID + off;
    if (b.id === 'chef' && !g.items.some(i => i.id === lid)) {
      g.items.push({ id: lid, gold: true, x: cx + dx, y: y - 36 + dy, taken: g.taken.has(lid), bob: 0, from: 'boss', own });
    }
  }
}

function kill(g: Game, b: Boss): void {
  b.alive = false;
  b.dying = 0;
  b.vulnerable = false;
  b.harmless = true;
  g.exitOpen = true;
  g.shots = [];
  for (const e of g.enemies) if (e.alive) { e.alive = false; e.state = 'dying'; e.dying = 0; e.vy = -220; g.killed.add(e.id); }
  emit(g, { type: 'bossDie', boss: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
  bossReward(g);
}

function damage(g: Game, b: Boss): void {
  b.hp -= 1;
  b.hurtT = 0.45;
  b.invuln = 1.2;
  emit(g, { type: 'bossHit', boss: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2, hp: b.hp });
  if (b.hp <= 0) { kill(g, b); return; }
  const ph = phaseFor(b);
  const turned = ph > b.phase;
  if (turned) { b.phase = ph; emit(g, { type: 'bossPhase', boss: b.id, phase: ph }); }
  switch (b.id) {
    case 'soup': set(b, 'sink'); break;
    case 'guardian': set(b, 'recover'); break;
    case 'dough': set(b, 'idle', -0.4); break;
    case 'chef': set(b, 'rise'); break;
    case 'naz':
      if (turned) { set(b, 'transform'); b.vulnerable = false; b.harmless = true; emit(g, { type: 'bossShout', boss: 'naz', x: b.x + b.w / 2, y: b.y }); }
      else { set(b, 'recover'); b.vulnerable = false; b.harmless = true; }
      break;
  }
}

/** The other player has hurt it: take it down to the strength he saw it at (it never comes back up). */
export function bossRemoteHp(g: Game, hp: number): void {
  const b = g.boss;
  if (!b) return;
  for (let guard = 0; b.alive && b.hp > hp && guard < 20; guard++) damage(g, b);
}

/** What it does to him, and what he does to it. */
export function interactBoss(g: Game, dt: number, hurt: (g: Game, cause: Cause, knock: number) => void): void {
  const b = g.boss;
  if (!b || !b.alive || !b.started) return;
  const p = g.player;
  if (!p.alive) return;
  const box = bossBox(b);
  if (!box) return;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const canHurt = b.vulnerable && b.invuln <= 0;

  // The spin reaches a little way out.
  if (p.spinT > 0) {
    const nx = clamp(cx, box.x, box.x + box.w), ny = clamp(cy, box.y, box.y + box.h);
    if (Math.hypot(cx - nx, cy - ny) < 62) { if (canHurt) damage(g, b); return; }
  }
  const touching = p.x < box.x + box.w && p.x + p.w > box.x && p.y < box.y + box.h && p.y + p.h > box.y;
  if (!touching) return;
  if (p.dashT > 0) {
    if (canHurt) damage(g, b);
    p.dashT = 0; p.vx = -p.facing * 200; p.vy = -200;
    return;
  }
  const prevBottom = p.y + p.h - p.vy * dt;
  if (p.vy > 0 && prevBottom <= box.y + 18) {
    p.jumping = false;
    if (canHurt) { damage(g, b); p.vy = -(p.jumpHeld ? 500 : 400); p.doubleLeft = g.abilities.double ? 1 : 0; }
    else p.vy = -330;     // a hard head: he bounces and nothing else happens
    return;
  }
  if (b.harmless || b.invuln > 0.5) return;
  hurt(g, 'boss', cx < box.x + box.w / 2 ? -1 : 1);
}
