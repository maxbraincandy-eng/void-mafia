/**
 * ყაველას თავგადასავალი — one player's round, with no screen in it.
 *
 * Time moves in fixed 8 ms steps whatever the frame rate, so a slow phone and a fast one see the
 * same item reach the same place at the same moment. The picture asks `itemY` where something is;
 * nothing here is integrated, so nothing drifts.
 *
 * The rules of the contact are the part people feel: medals are generous (the box that catches them
 * is a little wider than he is), hazards are not (the box that hurts is a little smaller than the
 * badge). A hit costs one of three lives and then he cannot be hurt for 1.2 s.
 */

import {
  ARENA_W, ARENA_H, HIT_HALF_W, HIT_TOP, HIT_BOTTOM, INVULN_MS, LIVES, ROUND_MS, POINTS,
  isBad, emptyCounts, pointsOf, type Item, type Kind, type Counts, type Good,
} from './yavelaSchedule.js';

export const STEP_MS = 8;
/** The catching box is this much wider than the body, on every side. */
const GENEROUS = 6;
/** The hurting box is this much smaller than the badge, on every side. */
const FORGIVING = 8;

export type SimEvent =
  | { type: 'catch'; kind: Good; x: number; y: number; points: number }
  | { type: 'hit'; kind: Kind; x: number; y: number }
  | { type: 'over'; reason: 'time' | 'lives' };

export interface Sim {
  schedule: readonly Item[];
  durationMs: number;
  /** Milliseconds into the round that have been played. */
  t: number;
  x: number;
  counts: Counts;
  hits: number;
  lives: number;
  invulnUntil: number;
  over: boolean;
  reason: 'time' | 'lives' | null;
  /** When it ended for him, ms into the round. */
  endedAt: number | null;
  next: number;
  /** Everything that has appeared and has not yet been caught or missed. */
  active: Item[];
  events: SimEvent[];
}

export function createSim(schedule: readonly Item[], durationMs: number = ROUND_MS, startX: number = ARENA_W / 2): Sim {
  return {
    schedule, durationMs, t: 0, x: startX, counts: emptyCounts(), hits: 0, lives: LIVES, invulnUntil: -1,
    over: false, reason: null, endedAt: null, next: 0, active: [], events: [],
  };
}

/** Where the middle of an item is, `t` milliseconds into the round. */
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

function finish(s: Sim, reason: 'time' | 'lives', at: number): void {
  s.over = true;
  s.reason = reason;
  s.endedAt = at;
  s.events.push({ type: 'over', reason });
}

/** Play on to `toMs` with him standing at `px`. */
export function stepSim(s: Sim, toMs: number, px: number): void {
  s.x = Math.min(ARENA_W - HIT_HALF_W, Math.max(HIT_HALF_W, px));
  const end = Math.min(toMs, s.durationMs);
  while (!s.over && s.t < end) {
    s.t += Math.min(STEP_MS, end - s.t);
    while (s.next < s.schedule.length && s.schedule[s.next]!.t <= s.t) s.active.push(s.schedule[s.next++]!);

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
        if (s.lives <= 0) { finish(s, 'lives', s.t); return; }
      }
      // A hazard that touches him while he is protected just passes through.
    }
    if (s.t >= s.durationMs) finish(s, 'time', s.durationMs);
  }
}
