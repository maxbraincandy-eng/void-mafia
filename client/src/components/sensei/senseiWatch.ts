/**
 * სენსეის კუჭები, ორნი — somebody watching.
 *
 * A level for two is run by two phones, each for its own player. A third who sits down to watch runs it
 * too — but for nobody: the creatures walk, the platforms move, the boss fights, and the two players are
 * pictures put where their phones say they are. What has happened (what is eaten, who is beaten, which
 * block is broken, which flag is up, how strong the boss still is) is taken in exactly as the other
 * player's phone takes it in — the same lists, in any order, twice or late — except that a watcher has
 * no "other player" to assume: each message says who said it.
 *
 * The one the picture follows is "the player" as far as the engine is concerned: the camera, the
 * picture and the creatures' eyes are on him. Following the other one is only a matter of swapping
 * which of the two pictures that is.
 *
 * Nothing in this file touches a network, a screen or a clock of its own. It reads and changes a Game.
 */

import { TS, type Role, type Level } from './senseiTypes.js';
import { createGame, PLAYER_W, PLAYER_H, coopOwner, type Game, type Ghost } from './senseiEngine.js';
import { newGhost, hearState, stepGhost, absorb, coopTotals, type Sync, type Tally } from './senseiCoop.js';

export interface WatchRun {
  roomId: string;
  /** Which level of the room this is: what arrives tagged with another is not for this one. */
  round: number;
  names: Record<Role, string>;
  ghosts: Record<Role, Ghost>;
  /** Whose picture the camera follows. */
  follow: Role;
  /** What each said at the door. */
  tallies: Record<Role, Tally | null>;
}

const OTHER: Record<Role, Role> = { sensei: 'yavela', yavela: 'sensei' };
export const otherRole = (r: Role): Role => OTHER[r];

/** Both of them at the start of the level, until the first message says otherwise. */
export function newWatchRun(roomId: string, round: number, names: Record<Role, string>, level: Level): WatchRun {
  const x = level.start.x * TS + (TS - PLAYER_W) / 2, y = level.start.y * TS + TS - PLAYER_H;
  const make = (role: Role): Ghost => { const gh = newGhost(role, names[role]); gh.p.x = x; gh.p.y = y; gh.tx = x; gh.ty = y; return gh; };
  return { roomId, round, names, ghosts: { sensei: make('sensei'), yavela: make('yavela') }, follow: 'sensei', tallies: { sensei: null, yavela: null } };
}

/**
 * Point the game at the two pictures: the one that is followed stands where "the player" does, the other
 * where "the partner" does. Called every frame, so that a change of who is followed shows at once.
 */
export function aim(g: Game, run: WatchRun): void {
  g.role = run.follow;
  g.player = run.ghosts[run.follow].p;
  g.partner = run.ghosts[OTHER[run.follow]];
  g.observer = { name: run.names[run.follow] };
}

/** The level, with nobody in it but the two pictures. */
export function createWatchGame(level: Level, run: WatchRun): Game {
  const g = createGame(level, { role: run.follow, coop: true, observer: true });
  aim(g, run);
  return g;
}

export function setFollow(g: Game, run: WatchRun, role: Role): void {
  run.follow = role;
  aim(g, run);
}

/** Where one of them is, as his phone said it. */
export function hearWatch(run: WatchRun, role: Role, s: number[], now: number): void {
  hearState(run.ghosts[role], s, now);
}

/** What one of them has done, as his phone said it. */
export function absorbWatch(g: Game, run: WatchRun, role: Role, m: Sync): void {
  absorb(g, m, role);
  if (m.done) run.tallies[role] = m.done;
}

/** Between two messages: ease both pictures towards where they were last heard to be. */
export function stepWatch(g: Game, run: WatchRun, dt: number, now: number): void {
  stepGhost(run.ghosts.sensei, dt, now);
  stepGhost(run.ghosts.yavela, dt, now);
  aim(g, run);
}

/**
 * What is for this level, out of a queue that two phones keep adding to. A message from an earlier level
 * is thrown away; one from a later level — it got here a moment before the screen knew a new level had
 * begun — is kept for then.
 */
export function takeFor<T extends { rd: number }>(queue: T[], round: number): T[] {
  const mine: T[] = [];
  const later: T[] = [];
  for (const m of queue.splice(0)) { if (m.rd === round) mine.push(m); else if (m.rd > round) later.push(m); }
  queue.push(...later);
  return mine;
}

export interface Progress { items: number; total: number }

/**
 * How much of the level each has taken, as far as the screen can tell: the kuchebi are Sensei's and the
 * medals Yavela's, a golden one counting ten (the hidden blocks are for whoever breaks them, and are not
 * counted — see coopTotals).
 */
export function progressOf(g: Game): Record<Role, Progress> {
  const total = coopTotals(g.level);
  const got: Record<Role, number> = { sensei: 0, yavela: 0 };
  for (const s of g.level.spawns) {
    if ((s.type === 'kuchi' || s.type === 'gold') && g.taken.has(s.id)) got[coopOwner(s)] += s.type === 'gold' ? 10 : 1;
  }
  return { sensei: { items: got.sensei, total: total.sensei }, yavela: { items: got.yavela, total: total.yavela } };
}

/** Both have said they are at the door. */
export const bothDone = (run: WatchRun): boolean => !!run.tallies.sensei && !!run.tallies.yavela;
