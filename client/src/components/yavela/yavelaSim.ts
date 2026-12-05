/**
 * ყაველას თავგადასავალი — one player's run, with no screen in it.
 *
 * Time moves in fixed 8 ms steps whatever the frame rate, so a slow phone and a fast one see the
 * same item reach the same place at the same moment. The picture asks `itemY` where something is;
 * nothing here is integrated, so nothing drifts.
 *
 * The rules of the contact are the part people feel: medals are generous (the box that catches them
 * is a little wider than he is), hazards are not (the box that hurts is a little smaller than the
 * badge). A hit costs one of three lives and then he cannot be hurt for 1.2 s. There is no clock:
 * a run ends when the third life goes, and not before.
 */

import {
  ARENA_W, ARENA_H, HIT_HALF_W, HIT_TOP, HIT_BOTTOM, INVULN_MS, LIVES, POINTS,
  isBad, emptyCounts, pointsOf, type Rain, type Item, type Kind, type Counts, type Good,
} from './yavelaSchedule.js';

export const STEP_MS = 8;
/** The catching box is this much wider than the body, on every side. */
const GENEROUS = 6;
/** The hurting box is this much smaller than the badge, on every side. */
const FORGIVING = 8;

export type SimEvent =
  | { type: 'catch'; kind: Good; x: number; y: number; points: number }
  | { type: 'hit'; kind: Kind; x: number; y: number }
  | { type: 'over' };

export interface Sim {
  rain: Rain;
  /** Milliseconds into the run that have been played. */
  t: number;
  x: number;
  counts: Counts;
  hits: number;
  lives: number;
  invulnUntil: number;
  over: boolean;
  /** When it ended for him, ms into the run. */
  endedAt: number | null;
  next: number;
  /** Everything that has appeared and has not yet been caught or missed. */
  active: Item[];
  events: SimEvent[];
}

export function createSim(rain: Rain, startX: number = ARENA_W / 2): Sim {
  return {
    rain, t: 0, x: startX, counts: emptyCounts(), hits: 0, lives: LIVES, invulnUntil: -1,
    over: false, endedAt: null, next: 0, active: [], events: [],
  };
}

/** Where the middle of an item is, `t` milliseconds into the run. */
export function itemY(it: Item, t: number): number {
  return -it.h / 2 + it.vy * (t - it.t) / 1000;
}

export const scoreOf = (s: Sim): number => pointsOf(s.counts);
export const isInvulnerable = (s: Sim): boolean => s.t < s.invulnUntil;

/** The events since the last call, oldest first. */
export function drainEvents(s: Sim): SimEvent[] {
  const out = s.events;
  s.events = [];
  return out;
}

function finish(s: Sim, at: number): void {
  s.over = true;
  s.endedAt = at;
  s.events.push({ type: 'over' });
}

/**
 * Jump to `toMs` without playing what came before it: for somebody watching who sits down in the middle
 * of a round. What is already in the air is in the air, what has already fallen is gone, and nothing is
 * caught, missed or owed for the time skipped — playing it through with him standing wherever he stands
 * now would "catch" things he never caught and lose him his lives. What he has scored is not for the
 * simulation to say here: the server has it.
 */
export function seekSim(s: Sim, toMs: number): void {
  s.rain.ensure(toMs);
  s.t = Math.max(0, toMs);
  s.active = [];
  s.next = 0;
  const items = s.rain.items;
  while (s.next < items.length && items[s.next]!.t <= s.t) {
    const it = items[s.next++]!;
    if (itemY(it, s.t) - it.h / 2 <= ARENA_H + 10) s.active.push(it);
  }
  // Whatever is already on top of him does not hurt for the first moments: he has only just been seen.
  s.invulnUntil = s.t + 800;
}

/**
 * Somebody watching is shown a run that is not theirs, and their copy of it may end a moment before or
 * after the real one (a thumb that is a few units out is a hit that was not). It must not stop: the
 * real run ends when the server says it does. So a copy that has run out of lives is given them again.
 */
export function reviveSim(s: Sim): void {
  s.over = false; s.endedAt = null; s.hits = 0; s.lives = LIVES;
  s.invulnUntil = s.t + INVULN_MS;
}

/** Play on to `toMs` with him standing at `px`. */
export function stepSim(s: Sim, toMs: number, px: number): void {
  s.x = Math.min(ARENA_W - HIT_HALF_W, Math.max(HIT_HALF_W, px));
  while (!s.over && s.t < toMs) {
    s.t += Math.min(STEP_MS, toMs - s.t);
    s.rain.ensure(s.t);
    const items = s.rain.items;
    while (s.next < items.length && items[s.next]!.t <= s.t) s.active.push(items[s.next++]!);

    const bodyL = s.x - HIT_HALF_W, bodyR = s.x + HIT_HALF_W;
    for (let i = s.active.length - 1; i >= 0; i--) {
      const it = s.active[i]!;
      const y = itemY(it, s.t);
      const top = y - it.h / 2;
      if (top > ARENA_H + 10) { s.active.splice(i, 1); continue; }       // fell past him
      const bad = isBad(it.kind);
      // Goods are caught by a box a little bigger than him; hazards hurt only where the badge is solid.
      const grow = bad ? 0 : GENEROUS;
      const shrink = bad ? FORGIVING : 0;
      const touching =
        it.x + it.w / 2 - shrink > bodyL - grow && it.x - it.w / 2 + shrink < bodyR + grow &&
        y + it.h / 2 - shrink > HIT_TOP - grow && top + shrink < HIT_BOTTOM + grow;
      if (!touching) continue;

      if (!bad) {
        const kind = it.kind as Good;
        s.counts[kind]++;
        s.active.splice(i, 1);
        s.events.push({ type: 'catch', kind, x: it.x, y, points: POINTS[kind] });
      } else if (s.t >= s.invulnUntil) {
        s.hits++;
        s.lives--;
        s.invulnUntil = s.t + INVULN_MS;
        s.active.splice(i, 1);
        s.events.push({ type: 'hit', kind: it.kind, x: it.x, y });
        if (s.lives <= 0) { finish(s, s.t); return; }
      }
      // A hazard that touches him while he is protected just passes through.
    }
  }
}
