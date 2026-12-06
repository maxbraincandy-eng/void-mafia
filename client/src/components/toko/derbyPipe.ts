/**
 * ბადის დერბი — the throws on their way to the server.
 *
 * The phone plays the round itself and tells the server only what it did: where, and when, it threw. They are sent in
 * small messages a few times a second, each saying how many the phone believes were heard; the answer says how many were, so
 * what is lost on the way (a message, an answer, a whole connection) is sent again from where the server got to. The last
 * message says the phone is done. Nothing in here knows about sockets: it is handed a way to send, and a clock to wait by,
 * so that the whole conversation can be played against the server's rules in a test.
 */

import type { Cast } from './derbyCore';

export interface PipeIo {
  /** Send one message and say what came back (never called if the connection swallowed it). */
  emit(event: 'toko:casts' | 'toko:done', body: { matchId: string; from: number; casts: number[][] }, ack: (res: unknown) => void): void;
}
export interface PipeTimers { set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void }

/** How many throws one message holds (the server reads no more than this from one). */
export const BATCH = 80;
/** How long throws are kept back to go together in one message. */
export const FLUSH_MS = 250;
/** How long an answer is waited for before the message is taken to be lost — and for the last one, which has little time left to be sent again. */
export const ANSWER_MS = 2500;
export const FINAL_ANSWER_MS = 900;

export class Pipe {
  matchId: string | null = null;
  round = 0;
  /** Everything thrown this round, in order — `null` stands for a throw the server heard before this phone came back (it will not be sent again). */
  casts: Array<Cast | null> = [];
  /** How many the server has said it heard. */
  acked = 0;
  inflight = false;
  wantFinal = false;
  finalDone = false;
  tries = 0;
  /** A phone that has just been reloaded in the middle of a round knows nothing of what the server has heard: it says nothing until it is told. */
  hold = false;
  private timer: unknown = null;
  private epoch = 0;

  constructor(private io: PipeIo, private timers: PipeTimers = { set: (f, ms) => setTimeout(f, ms), clear: t => clearTimeout(t as ReturnType<typeof setTimeout>) }) {}

  /** A round begins (or there is none): start again, empty. */
  reset(matchId: string | null, round: number): void {
    if (this.timer) this.timers.clear(this.timer);
    this.epoch++;
    Object.assign(this, { matchId, round, casts: [], acked: 0, inflight: false, wantFinal: false, finalDone: false, tries: 0, hold: false });
    this.timer = null;
  }

  /** What the server heard from this phone before it was reloaded: carry on from there. */
  adopt(heard: readonly Cast[], received: number): void {
    const n = Math.max(received, heard.length);
    this.casts = [...heard, ...Array<null>(n - heard.length).fill(null)];
    this.acked = n;
    this.hold = false;
  }

  /** A throw was made: it goes with the next message. */
  push(c: Cast): void { this.casts.push(c); this.schedule(FLUSH_MS); }

  /** The round is over for this phone: everything not yet sent goes, and the last word with it. */
  finish(): void {
    this.wantFinal = true;
    if (this.timer) { this.timers.clear(this.timer); this.timer = null; }
    this.flush();
  }

  /** The throws as the server heard them (for a phone that came back). */
  heard(): Cast[] { return this.casts.filter((c): c is Cast => !!c); }

  private schedule(ms: number): void {
    if (this.timer || this.finalDone) return;
    this.timer = this.timers.set(() => { this.timer = null; this.flush(); }, ms);
  }

  flush(): void {
    if (!this.matchId || this.finalDone) return;
    if (this.hold) { this.schedule(300); return; }
    if (this.inflight) { this.schedule(250); return; }
    const from = this.acked;
    const slice = this.casts.slice(from, from + BATCH);
    const last = from + slice.length >= this.casts.length;
    const final = this.wantFinal && last;
    if (!slice.length && !final) return;
    this.inflight = true;
    const matchId = this.matchId, epoch = this.epoch;
    const guard = this.timers.set(() => { if (this.epoch !== epoch) return; this.inflight = false; this.schedule(200); }, final ? FINAL_ANSWER_MS : ANSWER_MS);
    const body = { matchId, from, casts: slice.map(c => (c ? [c.t, c.x, c.y] : [0, -1, -1])) };
    this.io.emit(final ? 'toko:done' : 'toko:casts', body, (res: unknown) => {
      this.timers.clear(guard);
      if (this.epoch !== epoch) return;
      this.inflight = false;
      const r = res as { ok?: boolean; data?: { have?: number } } | null;
      const have = r?.ok ? r.data?.have : undefined;
      if (typeof have === 'number' && have >= 0) {
        this.acked = Math.min(have, this.casts.length);
        this.tries = 0;
        if (final && this.acked >= this.casts.length) { this.finalDone = true; return; }
        if (this.acked < this.casts.length || this.wantFinal) this.schedule(final ? 120 : 80);
      } else if (++this.tries < 8) {
        // Turned away (too often, or the round is not on): try again a little later — a few times, then let the room go on without it.
        this.schedule(300);
      }
    });
  }
}
