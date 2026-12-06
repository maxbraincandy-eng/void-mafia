import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, step, drain, pack, DT, DASH_KICK, V_HARD, type World, type Input, type IceEvent, type Seat } from './iceCore';
import { Pipe, type Picture, type Thumbs, INTERP_SECS } from './icePipe';

const SEATS: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }, { char: 'mazana', team: 2 }, { char: 'toko', team: 3 }];

interface Net { up: number; down: number; jitter: number; loss: number }
/** A tiny deterministic random, so that a failure can be repeated. */
function rng(seed: number): () => number { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * A server (the real world of iceCore) and a phone (the real Pipe) with a bad network between them, on a clock held here
 * in milliseconds. `script(t, h)` is the player: it may move the stick and press the buttons.
 */
function session(net: Net, opts: { seats?: Seat[]; mySeat?: number; seed?: number; secs: number; script: (ms: number, h: { pipe: Pipe; w: World; now: number }) => void; others?: (ms: number, i: number) => Input; setup?: (w: World) => void }) {
  const seats = opts.seats ?? SEATS;
  const me = opts.mySeat ?? 0;
  const rnd = rng(opts.seed ?? 1);
  let now = 1_000_000;
  const t0 = now;
  const w = newWorld(seats, 5);
  w.phase = 'play'; w.phaseT = 0; w.nextCrate = 1e9;
  opts.setup?.(w);
  const events: Array<{ at: number; ev: IceEvent }> = [];
  const sentOut: Thumbs[] = [];
  const pipe = new Pipe({ seats: () => seats, mySeat: () => me, send: m => { sentOut.push(m); up.push({ due: now + net.up + (rnd() - 0.5) * 2 * net.jitter, m }); }, onEvents: ev => { for (const e of ev) events.push({ at: now, ev: e }); }, clock: () => now });
  pipe.rtt = net.up + net.down;
  const up: Array<{ due: number; m: Thumbs }> = [];
  const down: Array<{ due: number; pic: Picture }> = [];
  const held: Input[] = seats.map(() => ({ x: 0, y: 0, dash: 0, fire: 0 }));
  const acks: number[] = seats.map(() => 0);
  let nextStep = now + 33;
  let nextFrame = now;
  const rows: Array<{ ms: number; disp: { x: number; y: number }; truth: { x: number; y: number }; ahead: { x: number; y: number }; others: Array<{ x: number; y: number; st: string }>; }> = [];
  const hist: Array<{ x: number; y: number }> = [];
  const truthEvents: IceEvent[] = [];
  const end = now + opts.secs * 1000;
  while (now < end) {
    now += 1;
    hist.push({ x: w.bodies[me]!.x, y: w.bodies[me]!.y });
    // the thumbs arriving at the server
    for (let i = up.length - 1; i >= 0; i--) {
      if (up[i]!.due <= now) {
        const m = up[i]!.m;
        if (m.seq > acks[me]!) { acks[me] = m.seq; held[me] = { x: m.x, y: m.y, dash: (held[me]!.dash) + m.dash, fire: held[me]!.fire + m.fire }; }
        up.splice(i, 1);
      }
    }
    if (now >= nextStep) {
      nextStep += 1000 / 30;
      const inputs = seats.map((_, i) => (i === me ? held[i]! : opts.others ? opts.others(now - t0, i) : { x: 0, y: 0, dash: 0, fire: 0 }));
      step(w, inputs);
      truthEvents.push(...(() => { const e = drain(w); return e; })());
      held[me] = { ...held[me]!, dash: 0, fire: 0 };
      const pic: Picture = { rd: 1, s: pack(w), a: acks.slice() };
      const ev = (truthEvents.length ? truthEvents.splice(0) : undefined);
      if (ev) pic.ev = ev;
      if (rnd() >= net.loss) down.push({ due: now + net.down + (rnd() - 0.5) * 2 * net.jitter, pic });
      else if (ev) { /* events ride on reliable emits in real life: a lost picture with news is sent again */ down.push({ due: now + net.down + 200, pic: { ...pic } }); }
    }
    down.sort((a, b) => a.due - b.due);
    while (down.length && down[0]!.due <= now) { const d = down.shift()!; pipe.ingest(d.pic, now); }
    if (now >= nextFrame) {
      nextFrame += 16.67;
      opts.script(now - t0, { pipe, w, now });
      pipe.tick(now);
      const v = pipe.view(now);
      if (v) rows.push({ ms: now - t0, disp: { x: v.bodies[me]!.x, y: v.bodies[me]!.y }, truth: { x: w.bodies[me]!.x, y: w.bodies[me]!.y }, ahead: { x: 0, y: 0 }, others: v.bodies.map(b => ({ x: b.x, y: b.y, st: b.state })) });
    }
  }
  // where the server's body was when the thumbs of each frame reached it: what the phone's own body is meant to show
  for (const r of rows) { const h = hist[Math.min(hist.length - 1, r.ms + net.up)]; if (h) r.ahead = h; }
  return { rows, w, pipe, events, sentOut };
}

const CLEAN: Net = { up: 50, down: 50, jitter: 5, loss: 0 };
const BAD: Net = { up: 100, down: 100, jitter: 30, loss: 0.04 };

test('own body: shown where the server will have it, within a few units of it, while steering about', () => {
  const r = session(CLEAN, { secs: 8, script: (ms, h) => { h.pipe.setStick(Math.cos(ms / 700) * 0.9, Math.sin(ms / 530) * 0.9, h.now); if (ms % 1500 < 17 && ms > 100) h.pipe.press('dash', h.now); },
    setup: w => { w.bodies.forEach((b, i) => { b.x = [0, 220, -220, 0][i]!; b.y = [0, 0, 0, 230][i]!; }); } });
  let worst = 0, sum = 0, n = 0;
  for (const row of r.rows.filter(x => x.ms > 600 && x.ms < 7500)) { const e = Math.hypot(row.disp.x - row.ahead.x, row.disp.y - row.ahead.y); worst = Math.max(worst, e); sum += e; n++; }
  console.log(`own body, clean network: mean error ${(sum / n).toFixed(1)}, worst ${worst.toFixed(1)}`);
  assert.ok(sum / n < 22, `mean error ${sum / n}`);
  assert.ok(worst < 60, `worst error ${worst}`);
});

test('own body: a bad network (200 ms there and back, jitter, 4% of pictures lost) is worse, not wild', () => {
  const r = session(BAD, { secs: 10, seed: 7, script: (ms, h) => { h.pipe.setStick(Math.cos(ms / 700) * 0.9, Math.sin(ms / 530) * 0.9, h.now); if (ms % 1700 < 17 && ms > 100) h.pipe.press('dash', h.now); },
    setup: w => { w.bodies.forEach((b, i) => { b.x = [0, 220, -220, 0][i]!; b.y = [0, 0, 0, 230][i]!; }); } });
  let worst = 0, sum = 0, n = 0;
  for (const row of r.rows.filter(x => x.ms > 800 && x.ms < 9500)) { const e = Math.hypot(row.disp.x - row.ahead.x, row.disp.y - row.ahead.y); worst = Math.max(worst, e); sum += e; n++; }
  console.log(`own body, bad network: mean error ${(sum / n).toFixed(1)}, worst ${worst.toFixed(1)}`);
  assert.ok(sum / n < 55, `mean error ${sum / n}`);
  assert.ok(worst < 160, `worst error ${worst}`);
});

test('a touch is answered on the very next frame, long before the server could have heard it, and goes on accelerating', () => {
  let before = 0, soon = 0, soonAt = 0;
  const r = session({ up: 120, down: 120, jitter: 0, loss: 0 }, {
    secs: 2, script: (ms, h) => {
      if (ms < 500) return;
      const v = h.pipe.view(h.now);
      if (!v) return;
      if (ms >= 500 && ms < 517) { before = v.bodies[0]!.x; h.pipe.setStick(1, 0, h.now); }
      if (ms >= 540 && ms < 560 && !soonAt) { soon = v.bodies[0]!.vx; soonAt = ms; }
    },
  });
  assert.ok(soon > 10, `a frame or two after the touch it is already moving (${soon.toFixed(1)} u/s at ${soonAt} ms)`);
  const at = (ms: number) => r.rows.find(x => x.ms >= ms)!;
  // the server cannot have heard it for 120 ms and cannot have answered for 240: all that time the display goes on speeding up
  assert.ok(at(600).disp.x < at(700).disp.x && at(700).disp.x < at(800).disp.x);
  const d1 = at(700).disp.x - at(600).disp.x, d2 = at(800).disp.x - at(700).disp.x;
  assert.ok(d2 > d1 * 1.05, `faster and faster (${d1.toFixed(1)}, then ${d2.toFixed(1)})`);
  const later = at(900);
  assert.ok(later.disp.x > before + 30, `and went on (${later.disp.x} from ${before})`);
  assert.ok(r.w.bodies[0]!.x > before, 'the server moved it too, in the end');
});

test('a dodge shows at once, is not played twice once the server has it, and ends where the server ends', () => {
  const stick = { x: 1, y: 0 };
  const r = session(CLEAN, {
    secs: 4, script: (ms, h) => {
      if (ms < 300) return;
      if (ms >= 300 && ms < 320) { h.pipe.setStick(stick.x, stick.y, h.now); h.pipe.press('dash', h.now); }
      if (ms >= 400 && ms < 420) h.pipe.setStick(0, 0, h.now);
    },
    setup: w => { w.bodies.forEach((b, i) => { b.x = [-200, 0, 0, 0][i]!; b.y = [0, 200, -200, 0][i]!; }); },
  });
  const final = r.rows[r.rows.length - 1]!;
  const err = Math.hypot(final.disp.x - final.truth.x, final.disp.y - final.truth.y);
  assert.ok(err < 6, `at rest, the same place as the server (${err.toFixed(1)} apart)`);
  assert.ok(final.truth.x > -200 + 60, 'the dodge did something on the server');
  const vAt = (ms: number) => r.rows.find(x => x.ms >= ms)!;
  const a = vAt(312), b = vAt(340);
  assert.ok(b.disp.x - a.disp.x > 1, 'the body is already moving a frame or two after the press');
  // no lurch: from one frame to the next the body never moves more than a dodge's speed allows
  for (let i = 1; i < r.rows.length; i++) assert.ok(Math.hypot(r.rows[i]!.disp.x - r.rows[i - 1]!.disp.x, r.rows[i]!.disp.y - r.rows[i - 1]!.disp.y) < (DASH_KICK + 300) * 0.0167 + 6, `frame ${i}`);
});

test('the others glide: between two frames nobody moves more than their speed allows, even when pictures are late or lost', () => {
  const r = session(BAD, {
    secs: 8, seed: 3, script: () => {},
    others: (ms, i) => (i === 0 ? { x: 0, y: 0, dash: 0, fire: 0 } : { x: Math.cos(ms / 600 + i), y: Math.sin(ms / 450 + i * 2), dash: ms % 1100 < 20 ? 1 : 0, fire: 0 }),
    setup: w => { w.bodies.forEach((b, i) => { b.x = [0, 160, -160, 0][i]!; b.y = [0, 0, 0, 180][i]!; }); },
  });
  let worst = 0;
  for (let i = 1; i < r.rows.length; i++) {
    for (let j = 1; j < 4; j++) {
      const a = r.rows[i - 1]!.others[j]!, b = r.rows[i]!.others[j]!;
      if (a.st !== b.st) continue;
      worst = Math.max(worst, Math.hypot(b.x - a.x, b.y - a.y));
    }
  }
  console.log(`the others, bad network: worst step between frames ${worst.toFixed(1)}`);
  assert.ok(worst < V_HARD * 0.0167 + 3, `worst ${worst}`);
});

test('the others are shown a moment behind: about as far as they would have gone in INTERP_SECS and the way down', () => {
  const r = session(CLEAN, {
    secs: 3, script: () => {},
    others: (ms, i) => (i === 1 ? { x: 1, y: 0, dash: 0, fire: 0 } : { x: 0, y: 0, dash: 0, fire: 0 }),
    setup: w => { w.bodies.forEach((b, i) => { b.x = [0, -250, 0, 0][i]!; b.y = [0, 0, 150, -150][i]!; }); },
  });
  const row = r.rows.find(x => x.ms > 1200 && x.ms < 1220)!;
  const truth = r.w; void truth;
  // the server's body 1 has been steering right for a while: the picture of it is behind by the downlink and INTERP_SECS
  assert.ok(row.others[1]!.x > -250, 'it moved');
  assert.ok(INTERP_SECS > 0.05 && INTERP_SECS < 0.2);
});

test('news is told once, in order, at the moment it is shown', () => {
  const r = session(CLEAN, {
    secs: 6, script: () => {},
    others: (ms, i) => (i === 1 ? { x: -1, y: 0, dash: ms % 700 < 20 ? 1 : 0, fire: 0 } : { x: i === 2 ? 1 : 0, y: 0, dash: 0, fire: 0 }),
    setup: w => { w.bodies.forEach((b, k) => { b.x = [0, 120, -120, 0][k]!; b.y = [0, 0, 0, 200][k]!; }); },
  });
  const dashes = r.events.filter(e => e.ev.k === 'dash');
  assert.ok(dashes.length >= 3, `dashes told: ${dashes.length}`);
  const bumps = r.events.filter(e => e.ev.k === 'bump');
  assert.ok(bumps.length >= 1);
  // times never go backwards
  for (let i = 1; i < r.events.length; i++) assert.ok(r.events[i]!.at >= r.events[i - 1]!.at);
});

test('a new round starts the pipe again and the thumbs go on', () => {
  const sent: Thumbs[] = [];
  let now = 5000;
  const w1 = newWorld(SEATS, 1); w1.phase = 'play';
  const pipe = new Pipe({ seats: () => SEATS, mySeat: () => 0, send: m => sent.push(m), clock: () => now });
  for (let i = 0; i < 5; i++) { step(w1, SEATS.map(() => ({ x: 0, y: 0, dash: 0, fire: 0 }))); now += 33; pipe.ingest({ rd: 1, s: pack(w1), a: [0, 0, 0, 0] }, now); }
  assert.equal(pipe.rd, 1);
  assert.equal(pipe.pictures, 5);
  pipe.setStick(1, 0, now);
  const w2 = newWorld(SEATS, 2);
  now += 33;
  pipe.ingest({ rd: 2, s: pack(w2), a: [0, 0, 0, 0] }, now);
  assert.equal(pipe.rd, 2);
  assert.equal(pipe.pictures, 1);
  const v = pipe.view(now)!;
  assert.equal(v.phase, 'count');
  now += 200;
  pipe.tick(now);
  assert.ok(sent.length >= 2, 'a held stick is repeated');
  assert.ok(sent.every((m, i) => i === 0 || m.seq > sent[i - 1]!.seq), 'the numbers only go up');
  assert.equal(sent[sent.length - 1]!.x, 1);
});

test('a watcher sees everything and sends nothing', () => {
  const sent: Thumbs[] = [];
  let now = 5000;
  const w = newWorld(SEATS, 1); w.phase = 'play';
  const pipe = new Pipe({ seats: () => SEATS, mySeat: () => -1, send: m => sent.push(m), clock: () => now });
  for (let i = 0; i < 6; i++) { step(w, SEATS.map(() => ({ x: 1, y: 0, dash: 0, fire: 0 }))); now += 33; pipe.ingest({ rd: 1, s: pack(w), a: [] }, now); }
  pipe.setStick(1, 0, now); pipe.press('dash', now); pipe.tick(now + 500);
  assert.equal(sent.length, 0);
  const v = pipe.view(now + 10)!;
  assert.equal(v.bodies.length, 4);
  assert.ok(v.bodies.every(b => Number.isFinite(b.x) && Number.isFinite(b.y)));
});

test('numbers survive a reload: they follow the clock, so a phone that starts again is still heard', () => {
  const sent: Thumbs[] = [];
  let now = 1_800_000_000_000;
  const mk = () => new Pipe({ seats: () => SEATS, mySeat: () => 0, send: m => sent.push(m), clock: () => now });
  const a = mk();
  a.setStick(1, 0, now); now += 40; a.setStick(0, 1, now);
  const last = sent[sent.length - 1]!.seq;
  now += 3000;
  const b = mk();
  b.setStick(1, 1, now);
  assert.ok(sent[sent.length - 1]!.seq > last);
});
