/**
 * ბალისტიქსი — what a phone shows of the server's pictures: the balls and the others a little behind and gliding, its own
 * bumper moved at once by its own thumb, the news at the moment it is shown, the thumbs sent in order.
 *
 *   npx tsx --test src/components/ballistix/bxPipe.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Pipe, INTERP_SECS, type Thumbs } from './bxPipe';
import { newWorld, step, noInput, drain, pack, PAD_RANGE, type Seat, type BxEvent, type Snap } from './bxCore';

const seats: Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }];

function make(me = 0) {
  const sent: Thumbs[] = [];
  const events: BxEvent[][] = [];
  let clock = 1_000_000;
  const pipe = new Pipe({ seats: () => seats, mySeat: () => me, send: m => sent.push(m), onEvents: e => events.push(e), clock: () => clock });
  return { pipe, sent, events, now: () => clock, advance: (ms: number) => { clock += ms; return clock; } };
}

/** A world played for a while, picture by picture. */
function pictures(n: number, seed = 3): Array<{ s: Snap; ev: BxEvent[] }> {
  const w = newWorld(seats, seed, { target: 9 });
  const out: Array<{ s: Snap; ev: BxEvent[] }> = [];
  for (let i = 0; i < n; i++) { step(w, [noInput(), noInput()]); out.push({ s: pack(w), ev: drain(w) }); }
  return out;
}

test('before any picture there is nothing to show; then the balls and bumpers come, and a ball glides between two pictures', () => {
  const t = make();
  assert.equal(t.pipe.view(t.now()), null);
  const pics = pictures(150);
  const play = pics.filter(p => p.s.ph === 'play' && p.s.b.length > 0 && p.s.b.every(b => b[7] === 0));
  assert.ok(play.length > 10);
  const a = play[2]!, b = play[3]!;
  t.pipe.ingest({ rd: 1, s: a.s, a: [0, 0] }, t.now());
  t.advance(33);
  t.pipe.ingest({ rd: 1, s: b.s, a: [0, 0] }, t.now());
  // a moment between the two, INTERP_SECS behind the latest: halfway
  const half = (a.s.t + b.s.t) / 2;
  const at = (half + INTERP_SECS) * 1000 + (t.now() - b.s.t * 1000);
  const v = t.pipe.view(at)!;
  assert.equal(v.phase, 'play');
  const ba = a.s.b[0]!, bb = b.s.b.find(x => x[0] === ba[0])!;
  const shown = v.balls.find(x => x.id === ba[0])!;
  assert.ok(Math.abs(shown.x - (ba[1] + bb[1]) / 2) < 3 && Math.abs(shown.y - (ba[2] + bb[2]) / 2) < 3, `halfway: ${shown.x},${shown.y} between ${ba[1]},${ba[2]} and ${bb[1]},${bb[2]}`);
  assert.equal(v.paddles.length, 2);
});

test('the phone\'s own bumper follows its thumb at once, stays in range, and is put right by the server', () => {
  const t = make(0);
  const pics = pictures(120);
  const last = pics.filter(p => p.s.ph === 'play')[0]!;
  t.pipe.ingest({ rd: 1, s: last.s, a: [0, 0] }, t.now());
  const v0 = t.pipe.view(t.now())!;
  const u0 = v0.paddles[0]!.u;
  t.pipe.setStick(1);
  let v = v0;
  for (let i = 0; i < 20; i++) { t.advance(16); v = t.pipe.view(t.now())!; }
  assert.ok(v.paddles[0]!.u > u0 + 25, `it moved on its own: ${u0} → ${v.paddles[0]!.u}`);
  assert.ok(v.paddles[0]!.u <= PAD_RANGE);
  // the other bumper is not the phone's to move
  assert.equal(v.paddles[1]!.u, last.s.p[1]![0]);
  t.pipe.setStick(0);
  for (let i = 0; i < 80; i++) { t.advance(16); v = t.pipe.view(t.now())!; }
  assert.ok(Math.abs(v.paddles[0]!.u - u0) < 150, 'it settles near where the server says');
});

test('thumbs go out in order with rising numbers; a press goes at once and is shown at once', () => {
  const t = make(0);
  const pics = pictures(120);
  const play = pics.filter(p => p.s.ph === 'play');
  t.pipe.ingest({ rd: 1, s: play[0]!.s, a: [0, 0] }, t.now());
  t.pipe.view(t.now());
  t.pipe.setStick(0.8);
  t.advance(40); t.pipe.setStick(-0.5);
  t.pipe.press('fire');
  t.pipe.press('dash');
  assert.ok(t.sent.length >= 3);
  for (let i = 1; i < t.sent.length; i++) assert.ok(t.sent[i]!.seq > t.sent[i - 1]!.seq, 'numbers go up');
  const fire = t.sent.find(m => m.fire === 1)!, dash = t.sent.find(m => m.dash === 1)!;
  assert.ok(fire && dash);
  const v = t.pipe.view(t.now() + 16)!;
  assert.ok(v.paddles[0]!.shotCd > 0 && v.paddles[0]!.swing > 0, 'the shot is wound up on the screen already');
  assert.ok(v.paddles[0]!.abilCd > 5, 'and the trick is cooling');
  // a held stick is repeated so the server knows the phone is there
  const n = t.sent.length;
  t.advance(400); t.pipe.tick();
  assert.ok(t.sent.length > n);
  // a watcher sends nothing
  const w = make(-1);
  w.pipe.setStick(1); w.pipe.press('fire');
  assert.equal(w.sent.length, 0);
});

test('news is handed over when its moment is the moment shown, not before', () => {
  const t = make(0);
  const pics = pictures(150);
  const withEv = pics.findIndex((p, i) => i > 0 && p.ev.length > 0);
  assert.ok(withEv > 0, 'the world said something');
  t.pipe.ingest({ rd: 1, s: pics[withEv - 1]!.s, a: [0, 0] }, t.now());
  t.advance(33);
  t.pipe.ingest({ rd: 1, s: pics[withEv]!.s, a: [0, 0], ev: pics[withEv]!.ev }, t.now());
  // right now the shown moment is before the news
  t.pipe.view(t.now() - 200);
  assert.equal(t.events.length, 0, 'not yet');
  t.advance(200);
  t.pipe.view(t.now() + 100);
  assert.ok(t.events.length >= 1 && t.events[0]!.length === pics[withEv]!.ev.length, 'now');
});

test('a new match starts the pictures again, and an old late picture is ignored', () => {
  const t = make(0);
  const pics = pictures(60);
  t.pipe.ingest({ rd: 1, s: pics[10]!.s, a: [0, 0] }, t.now());
  t.pipe.ingest({ rd: 1, s: pics[5]!.s, a: [0, 0] }, t.now());
  assert.equal(t.pipe.pictures, 1, 'the late one is dropped');
  t.pipe.ingest({ rd: 2, s: pics[5]!.s, a: [0, 0] }, t.now());
  assert.equal(t.pipe.pictures, 1);
  assert.equal(t.pipe.rd, 2);
});
