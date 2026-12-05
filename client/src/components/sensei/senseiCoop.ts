/**
 * სენსეის კუჭები, ორნი — what two phones say to each other, and how each takes it in.
 *
 * Each phone runs the whole level for its own player, as when played alone: nothing a thumb does ever
 * waits for a network. What is shared is what has happened, and it is shared in two ways.
 *
 *   WHERE HE IS — a short list of numbers, a dozen times a second, sent and forgotten. The other phone
 *   draws him from it as a ghost, eased from one message to the next.
 *
 *   WHAT HE HAS DONE — what he has eaten, who he has beaten, which blocks he has broken, which flags he
 *   has reached, how strong the boss still is. These only ever grow, so they are sent as lists that can
 *   be taken in any order, twice, or late: a message that was lost is made up for by the next list that
 *   comes, and a phone that dropped for a moment is put right by the whole of it every few seconds.
 *
 * Nothing in this file touches a network, a screen or a clock of its own. It reads and changes a Game.
 */

import { TS, Tile, type Role, type Level } from './senseiTypes.js';
import { killEnemy, breakDough, newPlayer, coopOwner, PLAYER_W, PLAYER_H, type Game, type Ghost } from './senseiEngine.js';
import { bossRemoteHp, DYNAMIC_ID } from './senseiBosses.js';

// ── Where he is ────────────────────────────────────────────────────────────────

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What this phone says about its own player: nine numbers. */
export function encodeState(g: Game, paused: boolean): number[] {
  const p = g.player;
  const flags = (p.facing > 0 ? 1 : 0) | (p.onGround ? 2 : 0) | (p.hatless ? 4 : 0) | (p.gliding ? 8 : 0) | (p.alive ? 16 : 0) | (p.invuln > 0 ? 32 : 0)
    | (g.status === 'done' ? 64 : 0) | (paused ? 128 : 0);
  return [r1(p.x), r1(p.y), Math.round(p.vx), Math.round(p.vy), flags, r2(p.dashT), r2(p.spinT), r2(p.eatT), r2(p.hurtT)];
}

export function newGhost(role: Role, name: string): Ghost {
  return { role, name, p: newPlayer(0, 0), tx: 0, ty: 0, seenAt: 0, has: false, done: false, paused: false };
}

/** Take in a message. The first one puts him where he is; the rest are only where to head for. */
export function hearState(gh: Ghost, s: number[], now: number): void {
  if (s.length < 4) return;
  const p = gh.p;
  const f = s[4] ?? 0;
  gh.tx = s[0]!; gh.ty = s[1]!;
  p.vx = s[2]!; p.vy = s[3]!;
  p.facing = f & 1 ? 1 : -1;
  p.onGround = (f & 2) !== 0; p.hatless = (f & 4) !== 0; p.gliding = (f & 8) !== 0; p.alive = (f & 16) !== 0;
  p.invuln = (f & 32) !== 0 ? 0.5 : 0;
  gh.done = (f & 64) !== 0; gh.paused = (f & 128) !== 0;
  p.dashT = s[5] ?? 0; p.spinT = s[6] ?? 0; p.eatT = s[7] ?? 0; p.hurtT = s[8] ?? 0;
  gh.seenAt = now;
  if (!gh.has || Math.hypot(gh.tx - p.x, gh.ty - p.y) > 180) { p.x = gh.tx; p.y = gh.ty; gh.has = true; }
}

/**
 * Between two messages: ease him towards where he was last heard to be, a little ahead of it if he was
 * moving (but never more than a message's worth), and let the little timers of his poses run down.
 */
export function stepGhost(gh: Ghost, dt: number, now: number): void {
  if (!gh.has) return;
  const p = gh.p;
  const ahead = Math.min(0.12, Math.max(0, now - gh.seenAt));
  const gx = gh.tx + p.vx * ahead, gy = gh.ty + (p.onGround ? 0 : p.vy * ahead);
  const k = 1 - Math.exp(-16 * dt);
  p.x += (gx - p.x) * k;
  p.y += (gy - p.y) * k;
  p.dashT = Math.max(0, p.dashT - dt); p.spinT = Math.max(0, p.spinT - dt); p.eatT = Math.max(0, p.eatT - dt); p.hurtT = Math.max(0, p.hurtT - dt);
  p.landSquash = Math.max(0, p.landSquash - dt * 5);
}

// ── What he has done ───────────────────────────────────────────────────────────

export interface Tally { items: number; gold: number; secrets: number; deaths: number; time: number; capKept: boolean; legendary: boolean; role: Role }
export interface Sync {
  taken: number[]; killed: number[]; broken: number[]; flags: number[]; zones: number[];
  boss: number | null; done: Tally | null; full: boolean;
}

/** What this phone has already told the other, so that a message carries only what is new. */
export interface Cursor { taken: Set<number>; killed: Set<number>; broken: Set<number>; flags: Set<number>; zones: Set<number>; boss: number }
export const newCursor = (): Cursor => ({ taken: new Set(), killed: new Set(), broken: new Set(), flags: new Set(), zones: new Set(), boss: -1 });

/**
 * What this phone knows that the other may not: the new things since the last message — or, with
 * `full`, everything, which is sent every few seconds so that nothing lost on the way stays lost.
 * Null when there is nothing to say.
 */
export function collect(g: Game, cur: Cursor, full: boolean): Sync | null {
  const m: Sync = { taken: [], killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full };
  const add = (src: Iterable<number>, sent: Set<number>, out: number[], skip?: Set<number>) => {
    for (const id of src) {
      if (id >= DYNAMIC_ID || skip?.has(id)) continue;     // what is made during a fight has a number of its own on each phone
      if (full || !sent.has(id)) { out.push(id); sent.add(id); }
    }
  };
  add(g.taken, cur.taken, m.taken);
  add(g.killed, cur.killed, m.killed, g.fled);
  add(g.broken, cur.broken, m.broken);
  for (const c of g.checkpoints) if (c.hit && (full || !cur.flags.has(c.id))) { m.flags.push(c.id); cur.flags.add(c.id); }
  for (const z of g.zones) if (z.found && (full || !cur.zones.has(z.id))) { m.zones.push(z.id); cur.zones.add(z.id); }
  if (g.boss) {
    const hp = g.boss.alive ? g.boss.hp : 0;
    if (full || hp !== cur.boss) { m.boss = hp; cur.boss = hp; }
  }
  const nothing = !m.taken.length && !m.killed.length && !m.broken.length && !m.flags.length && !m.zones.length && m.boss === null;
  if (nothing && !full) return null;
  return m;
}

export interface Absorbed { taken: number; killed: number; broken: number; flags: number; zones: number; boss: boolean }

/**
 * Take in what the other phone knows. Anything already known is skipped, so this can be called with
 * the same list twice, or in any order, and leave the level the same.
 */
export function absorb(g: Game, m: Pick<Sync, 'taken' | 'killed' | 'broken' | 'flags' | 'zones' | 'boss'>, partner: Role): Absorbed {
  const out: Absorbed = { taken: 0, killed: 0, broken: 0, flags: 0, zones: 0, boss: false };
  const L = g.level;

  // Blocks first: what they let out may be taken in the same message.
  for (const i of m.broken) {
    if (g.broken.has(i) || i < 0 || i >= L.w * L.h || L.tiles[i] !== Tile.DOUGH) continue;
    breakDough(g, i % L.w, Math.floor(i / L.w), partner);
    out.broken++;
  }
  for (const id of m.taken) {
    if (g.taken.has(id)) continue;
    g.taken.add(id);                       // an item that is made later (a block's, a boss's) is born taken
    const it = g.items.find(x => x.id === id);
    if (it && !it.taken) { it.taken = true; out.taken++; }
  }
  for (const id of m.killed) {
    if (g.killed.has(id)) continue;
    const e = g.enemies.find(x => x.id === id);
    if (e && e.alive) { killEnemy(g, e, true); out.killed++; } else g.killed.add(id);
  }
  for (const id of m.flags) {
    const c = g.checkpoints.find(x => x.id === id);
    if (!c || c.hit) continue;
    c.hit = true;
    out.flags++;
    // He starts again from the furthest flag either of them has reached.
    const x = c.x + (TS - PLAYER_W) / 2;
    if (x > g.snapshot.x) g.snapshot = { ...g.snapshot, x, y: c.y + TS - PLAYER_H };
  }
  for (const id of m.zones) {
    const z = g.zones.find(x => x.id === id);
    if (z && !z.found) { z.found = true; out.zones++; }
  }
  if (m.boss !== null && g.boss && g.boss.alive && m.boss < g.boss.hp) { bossRemoteHp(g, m.boss); out.boss = true; }
  return out;
}

// ── Who has what to fetch ──────────────────────────────────────────────────────

/** What each of them can take from a level (a golden one counts ten): the hidden blocks are for whoever breaks them, and are not counted. */
export function coopTotals(level: Level): Record<Role, number> {
  const t: Record<Role, number> = { sensei: 0, yavela: 0 };
  for (const s of level.spawns) {
    if (s.type === 'kuchi') t[coopOwner(s)] += 1;
    else if (s.type === 'gold') t[coopOwner(s)] += 10;
  }
  return t;
}

/** What one phone says at the door, and what the other puts on the result beside its own. */
export function tallyOf(g: Game, time: number, legendary: boolean): Tally {
  return { items: g.kuchebi, gold: g.gold, secrets: g.secrets, deaths: g.deaths, time: Math.round(time), capKept: g.noCapLost, legendary, role: g.role };
}
