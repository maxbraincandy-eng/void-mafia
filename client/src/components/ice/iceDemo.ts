/**
 * ყინულის ბიძგი — a little world playing by itself, for the screen behind a menu: four computer players on the ice,
 * round after round. It is a `Source` like the pipe to the server, so the stage draws it the same way.
 */

import { newWorld, step, drain, roundOver, botInput, newMind, noInput, DT, CHARS, type World, type IceEvent, type BotMind, type Body } from './iceCore';
import type { View } from './icePipe';
import type { Source } from './iceStage';

export class DemoSource implements Source {
  private w: World;
  private minds: BotMind[] = [];
  private acc = 0;
  private last = 0;
  private rd = 1;
  private states: Array<{ state: string; at: number } | null> = [];
  private listeners = new Set<(e: IceEvent[]) => void>();
  private seed: number;

  constructor(seed = 7, private readonly teams = false) {
    this.seed = seed;
    this.w = this.make();
  }

  private make(): World {
    const w = newWorld(CHARS.map((char, i) => ({ char, team: this.teams ? i % 2 : i })), this.seed++);
    this.minds = CHARS.map((_, i) => newMind(this.seed * 5 + i));
    w.phaseT = 1;                                    // no long count-down behind a menu
    return w;
  }

  subscribe = (fn: (e: IceEvent[]) => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  view(now: number): View | null {
    if (!this.last) this.last = now;
    this.acc += Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    while (this.acc >= DT) {
      this.acc -= DT;
      const w = this.w;
      step(w, w.bodies.map((_, i) => (w.phase === 'play' ? botInput(w, i, this.minds[i]!, DT, 0.8) : noInput())));
      const ev = drain(w);
      if (ev.length) for (const fn of this.listeners) fn(ev);
      if (roundOver(w)) { this.w = this.make(); this.rd++; this.states = []; }
    }
    const w = this.w;
    const since = w.bodies.map((b: Body, i) => {
      const st = this.states[i];
      if (!st || st.state !== b.state) this.states[i] = { state: b.state, at: now };
      return (now - this.states[i]!.at) / 1000;
    });
    return {
      rd: this.rd, t: w.t, phase: w.phase, phaseT: w.phaseT, clock: w.clock, sudden: w.sudden, radius: w.radius, seg: w.seg, bodies: w.bodies, since,
      crates: w.crates.map(c => ({ id: c.id, kind: c.kind, x: c.x, y: c.y, drop: c.drop })),
      rockets: w.rockets.map(r => ({ id: r.id, x: r.x, y: r.y, vx: r.vx, vy: r.vy, owner: r.owner })),
    };
  }
}
