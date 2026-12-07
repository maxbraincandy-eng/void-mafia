/**
 * ბალისტიქსი — a match played on the phone itself: against the computer, two on one phone, the tournament, practice,
 * and the little match that plays by itself behind the menu. It is a `Source` like the pipe to the server — the stage
 * draws it the same way — and it plays the very same world (bxCore.ts), so what is learnt against the computer is what
 * the server's matches are made of.
 */

import {
  newWorld, step, drain, roundOver, botInput, newMind, noInput, DT, ARENAS, type World, type Seat, type Input, type BotMind, type BxEvent, type ArenaId,
} from './bxCore';
import type { View } from './bxPipe';
import type { Source } from './bxStage';

export interface LocalOpts {
  seats: Seat[];
  /** By seat: a computer player's skill (0…1), or null for somebody at the screen. */
  skills: Array<number | null>;
  target: number;
  arena: ArenaId;
  seed?: number;
}

/** The skills a computer player can have, by the name the menus give them. */
export const LEVELS = [
  { id: 'easy', name: 'ახალბედა', skill: 0.38 },
  { id: 'mid', name: 'საშუალო', skill: 0.6 },
  { id: 'hard', name: 'რთული', skill: 0.8 },
  { id: 'legend', name: 'ლეგენდა', skill: 0.95 },
] as const;

let counter = 1;

export class LocalSource implements Source {
  readonly world: World;
  private minds: BotMind[];
  private sticks: number[];
  private presses: Array<{ dash: number; fire: number }>;
  private acc = 0;
  private last = 0;
  private listeners = new Set<(e: BxEvent[]) => void>();
  paused = false;
  /** Called once, when the match is over and its winner has been shown. */
  onFinish: ((winner: number, scores: number[]) => void) | null = null;
  private finished = false;
  readonly rd: number;

  constructor(private readonly o: LocalOpts) {
    const seed = o.seed ?? (Math.floor(Math.random() * 4294967296) | 0);
    this.rd = counter++;
    this.world = newWorld(o.seats, seed, { arena: o.arena, target: o.target });
    this.minds = o.seats.map((_, i) => newMind(seed + i * 31 + 7));
    this.sticks = o.seats.map(() => 0);
    this.presses = o.seats.map(() => ({ dash: 0, fire: 0 }));
    if (o.skills.every(s => s !== null)) this.world.phaseT = 0.6;        // no long count-down behind a menu
  }

  subscribe = (fn: (e: BxEvent[]) => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  /** A person's stick (−1…1, to the right as the guard looks in). */
  setStick(seat: number, x: number): void { if (this.o.skills[seat] === null) this.sticks[seat] = Math.max(-1, Math.min(1, x)); }
  press(seat: number, kind: 'dash' | 'fire'): void {
    if (this.o.skills[seat] !== null) return;
    const p = this.presses[seat]!;
    if (kind === 'dash') p.dash = 1; else p.fire = 1;
  }

  private inputs(): Input[] {
    const w = this.world;
    return this.o.seats.map((_, i) => {
      const sk = this.o.skills[i];
      if (sk === null || sk === undefined) {
        const p = this.presses[i]!;
        const inp: Input = { x: this.sticks[i]!, y: 0, dash: p.dash, fire: p.fire };
        p.dash = 0; p.fire = 0;
        return inp;
      }
      return w.phase === 'play' || w.phase === 'count' ? botInput(w, i, this.minds[i]!, DT, sk) : noInput();
    });
  }

  /** Plays what time has come for, and says what the arena looks like. */
  view(now: number): View | null {
    if (!this.last) this.last = now;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= DT && guard++ < 6) {
        this.acc -= DT;
        step(this.world, this.inputs());
        const ev = drain(this.world);
        if (ev.length) for (const fn of this.listeners) fn(ev);
        if (roundOver(this.world) && !this.finished) {
          this.finished = true;
          const w = this.world;
          queueMicrotask(() => this.onFinish?.(w.winner, w.scores.slice(0, this.o.seats.length)));
        }
      }
    }
    const w = this.world;
    return {
      rd: this.rd, t: w.t, phase: w.phase, phaseT: w.phaseT, target: w.target, sudden: w.sudden, arena: w.arena,
      scores: w.scores, combo: w.combo, balls: w.balls, paddles: w.paddles, queue: w.queue.length,
    };
  }
}

/** A world of four computer players, for the screen behind a menu. */
export class DemoSource extends LocalSource {
  constructor(seed = 11) {
    super({
      seats: (['sensei', 'yavela', 'mazana', 'toko'] as const).map((char, i) => ({ char, team: i })),
      skills: [0.8, 0.8, 0.8, 0.8], target: 0, arena: ARENAS[seed % ARENAS.length]!, seed,
    });
  }
}
