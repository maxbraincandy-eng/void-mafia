/**
 * ბადის დერბი — the conversation between a phone and the server about what the phone has thrown, played in full.
 *
 * The phone's side (client/src/components/toko/derbyPipe.ts) and the server's (tokoService.applyCasts) are two halves of a
 * protocol, and the half that is easy to get wrong is the one nobody sees: what happens when a message does not arrive, or
 * its answer does not, or the page is reloaded in the middle of a round, or a phone comes back after a minute with a hundred
 * throws to say. Here the two are joined by a network that loses things, driven by a virtual clock, and what must always hold
 * is the same: the score the server writes down is what the lake says the phone's throws came to.
 *
 *   npx tsx --test src/services/tokoPipe.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import { createMatch, joinMatch, startMatch, applyCasts, resumeInfo, finalize, closesAt, _reset, COUNTDOWN_MS } from './tokoService.js';
import { ROUND_MS, simulate, rng, type Cast } from './derbyCore.js';
import { Pipe, type PipeIo } from '../../../client/src/components/toko/derbyPipe.js';
import { botRound } from '../../../client/src/components/toko/derbyBot.js';

/** A clock that only moves when it is told to, and the things waiting on it. */
class World {
  now = 1_800_000_000_000;
  private timers: Array<{ at: number; fn: () => void; id: number }> = [];
  private seq = 0;
  readonly timersApi = {
    set: (fn: () => void, ms: number) => { const id = ++this.seq; this.timers.push({ at: this.now + ms, fn, id }); return id; },
    clear: (t: unknown) => { this.timers = this.timers.filter(x => x.id !== t); },
  };
  /** Move forward by `ms`, running whatever falls due, in order. */
  advance(ms: number): void {
    const until = this.now + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers[0];
      if (!next || next.at > until) break;
      this.timers.shift();
      this.now = Math.max(this.now, next.at);
      next.fn();
    }
    this.now = until;
  }
  at(ms: number, fn: () => void): void { this.timersApi.set(fn, ms); }
}

type Fate = 'ok' | 'lose' | 'lose-ack' | 'slow';

/** A phone, a server and a network between them: `fate` decides what becomes of each message. */
function setup(seed: number, fate: (n: number, event: string) => Fate = () => 'ok') {
  _reset();
  const w = new World();
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  startMatch(m.id, 'alice', w.now, seed);
  const startAt = m.startAt;
  let n = 0;
  let sent = 0;
  const io: PipeIo = {
    emit(event, body, ack) {
      const f = fate(n++, event);
      sent++;
      const deliver = () => {
        const r = applyCasts(m.id, 'alice', body.from, body.casts, w.now, event === 'toko:done');
        return { ok: true, data: { have: r ? r.have : -1 } };
      };
      if (f === 'lose') return;
      if (f === 'slow') { w.at(700, () => { const res = deliver(); w.at(40, () => ack(res)); }); return; }
      const res = deliver();
      if (f === 'ok') w.at(40, () => ack(res));
    },
  };
  const pipe = new Pipe(io, w.timersApi);
  pipe.reset(m.id, m.round);
  return { w, m, pipe, startAt, sent: () => sent, mine: () => m.players.find(p => p.userId === 'alice')! };
}

/** Play a round: each throw is pushed at its moment (on the server's clock), then the phone says it is done at the end. */
function play(world: ReturnType<typeof setup>, casts: readonly Cast[], opts: { except?: (c: Cast) => boolean } = {}): Cast[] {
  const { w, pipe, startAt } = world;
  const made: Cast[] = [];
  for (const c of casts) {
    if (opts.except?.(c)) continue;
    const due = startAt + c.t;
    if (due > w.now) w.advance(due - w.now);
    pipe.push(c);
    made.push(c);
  }
  return made;
}
function end(world: ReturnType<typeof setup>): void {
  const { w, pipe, startAt } = world;
  const due = startAt + ROUND_MS + 150;
  if (due > w.now) w.advance(due - w.now);
  pipe.finish();
  w.advance(5000);
}

const SEED = 4242;
const casts = botRound(SEED, 'amateur').casts;

test('on a good network: every throw arrives, in order, and the last word closes the player\'s round', () => {
  const world = setup(SEED);
  const made = play(world, casts);
  end(world);
  assert.equal(world.pipe.finalDone, true, 'the phone never heard that its last word was taken');
  assert.equal(world.mine().finished, true);
  assert.deepEqual({ ...world.mine().run!.tally(), refused: 0 }, { ...simulate(SEED, made), refused: 0 });
  assert.ok(world.mine().run!.score > 1000);
  assert.ok(world.sent() <= made.length + 3, `more messages (${world.sent()}) than throws (${made.length}): something is sent over and over`);
});

test('on a network that loses messages and answers, the same score comes out in the end — for many different losses', () => {
  for (const lossSeed of Array.from({ length: 60 }, (_, i) => i + 1)) {
    const R = rng(lossSeed * 7919);
    // a network far worse than any phone's: one message in seven never arrives, one in seven arrives and its answer does not,
    // one in ten is slow — the last word's too
    const world = setup(SEED, () => { const x = R(); return x < 0.14 ? 'lose' : x < 0.28 ? 'lose-ack' : x < 0.38 ? 'slow' : 'ok'; });
    const made = play(world, casts);
    end(world);
    assert.equal(world.mine().finished, true, `loss pattern ${lossSeed}: the player was never counted as done`);
    assert.deepEqual({ ...world.mine().run!.tally(), refused: 0 }, { ...simulate(SEED, made), refused: 0 }, `loss pattern ${lossSeed}: the server's score is not the phone's`);
  }
});

test('a message heard twice (its answer was lost and it was sent again) is not played twice', () => {
  // every answer is lost for the first minute: the phone keeps sending from where it was told it got to — which is nowhere
  const world = setup(SEED, n => (n < 30 ? 'lose-ack' : 'ok'));
  const made = play(world, casts);
  end(world);
  assert.deepEqual({ ...world.mine().run!.tally(), refused: 0 }, { ...simulate(SEED, made), refused: 0 });
  assert.equal(world.mine().casts.length, simulate(SEED, made).throws, 'a throw was played twice');
});

test('a phone that was offline for a minute and has a great deal to say: it is said in messages of the size allowed, and the last one is the last word', () => {
  const world = setup(SEED, n => (n < 9999 && world0.offline ? 'lose' : 'ok'));
  const world0 = { offline: true };
  // a hundred and twenty throws in the minute (the arm will not allow them all — the server hears them and plays what it can)
  const flood: Cast[] = Array.from({ length: 120 }, (_, i) => ({ t: 2000 + i * 400, x: 100 + (i * 37) % 400, y: 150 + (i * 53) % 500 }));
  const made = play(world, flood);
  assert.equal(world.mine().received, 0, 'something got through the broken network');
  world0.offline = false;
  end(world);
  assert.equal(world.pipe.finalDone, true);
  assert.equal(world.mine().received, 120, 'what the server heard is not what the phone said');
  assert.equal(world.mine().finished, true);
  assert.deepEqual({ ...world.mine().run!.tally(), refused: 0 }, { ...simulate(SEED, made), refused: 0 });
});

test('a phone reloaded in the middle of a round takes up where the server heard it, and the rest of the round comes out right', () => {
  const world = setup(SEED);
  const gap = (c: Cast) => c.t > 30_000 && c.t < 36_000;                      // six seconds in which the page was not there
  // the first half, to a moment just before the reload
  const first = play(world, casts.filter(c => c.t <= 30_000));
  world.w.advance(Math.max(0, world.startAt + 30_100 - world.w.now));
  // the page goes: the new one knows nothing and says nothing until it has been told
  const fresh = new Pipe({
    emit(event, body, ack) {
      const r = applyCasts(world.m.id, 'alice', body.from, body.casts, world.w.now, event === 'toko:done');
      world.w.at(40, () => ack({ ok: true, data: { have: r ? r.have : -1 } }));
    },
  }, world.w.timersApi);
  fresh.reset(world.m.id, world.m.round);
  fresh.hold = true;
  fresh.push({ t: 31_000, x: 1, y: 1 });                                       // a throw before it has been told: kept, not sent
  fresh.casts.pop();
  world.w.advance(5000);                                                       // (the page is loading)
  assert.equal(world.mine().received, first.length, 'a phone that had not been told anything said something');
  // the server's answer to the page's question
  const info = resumeInfo(world.m, 'alice')!;
  fresh.reset(world.m.id, world.m.round);
  fresh.adopt(info.myCasts.map(c => ({ t: c[0]!, x: c[1]!, y: c[2]! })), info.received);
  assert.equal(fresh.acked, info.received);
  // the rest of the round, from where the page is back
  const rest = casts.filter(c => c.t >= 36_000 && !gap(c));
  const w = world.w;
  for (const c of rest) {
    const due = world.startAt + c.t;
    if (due > w.now) w.advance(due - w.now);
    fresh.push(c);
  }
  const due = world.startAt + ROUND_MS + 150;
  w.advance(Math.max(0, due - w.now));
  fresh.finish();
  w.advance(5000);
  assert.equal(fresh.finalDone, true);
  assert.deepEqual({ ...world.mine().run!.tally(), refused: 0 }, { ...simulate(SEED, [...first, ...rest]), refused: 0 }, 'the round after a reload does not come to what the throws came to');
});

test('a throw sent before the round is not heard, and the phone is not stuck with it: it is told again and again until the round is on', () => {
  _reset();
  const w = new World();
  const m = createMatch('alice', 's1', 'Alice', {}, {}, true);
  joinMatch(m.id, 'bob', 's2', 'Bob', {}, true);
  startMatch(m.id, 'alice', w.now, SEED);
  const heardAt: number[] = [];
  const pipe = new Pipe({
    emit(event, body, ack) {
      const r = applyCasts(m.id, 'alice', body.from, body.casts, w.now, event === 'toko:done');
      if (r) heardAt.push(r.have);
      w.at(40, () => ack({ ok: true, data: { have: r ? r.have : -1 } }));
    },
  }, w.timersApi);
  pipe.reset(m.id, m.round);
  w.advance(COUNTDOWN_MS - 1500);              // a phone whose clock is ahead says something with the round still 1.5 s off
  pipe.push({ t: 100, x: 300, y: 400 });
  w.advance(2600);                             // by now the round is on: the retry goes through
  assert.ok(heardAt.length >= 1 && heardAt[heardAt.length - 1] === 1, `the throw was never heard (${JSON.stringify(heardAt)})`);
  assert.ok(closesAt(m) > w.now);
  finalize(m.id);
});
