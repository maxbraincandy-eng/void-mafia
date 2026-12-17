/** npx tsx --test src/lib/micTurn.test.ts — the microphone at a speaker's turn: a tap gets it, and a gate can never leave a speaker permanently muted. */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { micWasOn, tapAction, shouldResumeMic, needsPublishUpgrade, needsTapState, noTapState, type TapCtx } from './micTurn.js';

const ctx = (o: Partial<TapCtx> = {}): TapCtx => ({ publishing: true, dead: false, forceMuted: false, micEnabled: false, micNeedsTap: false, hasStream: false, intent: true, ...o });

test('a tap: open the microphone when it should be on and is not; take it (closed) when the game has the line locked; nothing otherwise', () => {
  assert.equal(tapAction(ctx()), 'open');                                            // joined, the open failed (no gesture): the tap opens it
  assert.equal(tapAction(ctx({ micNeedsTap: true })), 'open');
  assert.equal(tapAction(ctx({ micEnabled: true, hasStream: true })), 'none');       // already on
  assert.equal(tapAction(ctx({ forceMuted: true })), 'warm');                        // not my turn yet and no microphone: get it NOW (a tap is allowed to), keep it closed
  assert.equal(tapAction(ctx({ forceMuted: true, hasStream: true })), 'none');       // locked and already holding it
  assert.equal(tapAction(ctx({ forceMuted: true, micNeedsTap: true })), 'warm');     // the lock beats the wish: never open it in the lock
  assert.equal(tapAction(ctx({ intent: false })), 'warm');                           // the player switched it off himself: stays off, but the line is ready
  assert.equal(tapAction(ctx({ intent: false, hasStream: true })), 'none');
  assert.equal(tapAction(ctx({ publishing: false })), 'none');                       // a spectator has no microphone to take
  assert.equal(tapAction(ctx({ dead: true })), 'none');                              // a dead player's line is listen-only
  assert.equal(tapAction(ctx({ dead: true, forceMuted: true })), 'none');
});

test('what a gate remembers at the lock: a microphone waiting for a tap counts as ON', () => {
  assert.equal(micWasOn({ micEnabled: true }), true);
  assert.equal(micWasOn({ micEnabled: false }), false);
  assert.equal(micWasOn({ micEnabled: false, micNeedsTap: true }), true);
  assert.equal(micWasOn({ micEnabled: false, micNeedsTap: false }), false);
});

test('lifting a lock resumes the microphone when the gate says so, OR when it was waiting for a tap when the lock came; never for a dead player', () => {
  assert.equal(shouldResumeMic({ resumeMic: true, lockHadNeedTap: false, dead: false }), true);
  assert.equal(shouldResumeMic({ resumeMic: undefined, lockHadNeedTap: false, dead: false }), true);   // the default: resume
  assert.equal(shouldResumeMic({ resumeMic: false, lockHadNeedTap: false, dead: false }), false);       // a mic the player switched off stays off
  assert.equal(shouldResumeMic({ resumeMic: false, lockHadNeedTap: true, dead: false }), true);         // the gate thought "off" because it never opened: restore the intent
  assert.equal(shouldResumeMic({ resumeMic: true, lockHadNeedTap: true, dead: true }), false);
});

/** A model of one phone's microphone through a turn-based game, built from the same pure rules the glue uses. */
function phone(gestureNeeded: boolean) {
  const s = { micEnabled: false, micNeedsTap: false, micTapWhy: null as 'join' | 'turn' | null, hasStream: false, forceMuted: false, intent: true, dead: false, lockHadNeedTap: false, wasOn: true, publishing: true };
  const open = (gesture: boolean): boolean => { if (gestureNeeded && !gesture) return false; s.hasStream = true; return true; };
  return {
    s,
    /** the join opens the microphone by itself (no gesture on iOS after a reload) */
    join() { if (open(false)) { s.micEnabled = true; } else Object.assign(s, needsTapState('join')); },
    /** the gate locks the line: it remembers whether the mic was on, and mutes */
    lock() { s.wasOn = micWasOn(s); s.lockHadNeedTap = s.micNeedsTap; s.forceMuted = true; s.micEnabled = false; Object.assign(s, noTapState); },
    /** the gate lifts the lock at the speaker's turn (a server event: no gesture) */
    unlock() {
      s.forceMuted = false;
      if (!shouldResumeMic({ resumeMic: s.wasOn && !s.dead, lockHadNeedTap: s.lockHadNeedTap, dead: s.dead })) return;
      if (s.hasStream || open(false)) { s.micEnabled = true; Object.assign(s, noTapState); } else Object.assign(s, needsTapState('turn'));
    },
    /** a tap anywhere */
    tap() {
      const a = tapAction({ publishing: s.publishing, dead: s.dead, forceMuted: s.forceMuted, micEnabled: s.micEnabled, micNeedsTap: s.micNeedsTap, hasStream: s.hasStream, intent: s.intent });
      if (a === 'open') { if (open(true)) { s.micEnabled = true; Object.assign(s, noTapState); } }
      if (a === 'warm') open(true);
      return a;
    },
    userMute() { s.intent = false; s.micEnabled = false; Object.assign(s, noTapState); },
  };
}

test('SCENARIO iOS reload mid-game: joined locked, the player taps while waiting, his turn comes → his microphone is open (no tap needed at the turn)', () => {
  const p = phone(true);
  p.join();                                   // reload: the join cannot open the mic
  assert.deepEqual([p.s.micEnabled, p.s.micNeedsTap, p.s.micTapWhy], [false, true, 'join']);
  p.lock();                                   // the gate: not his turn (the old gate remembered "mic off" here)
  assert.equal(p.s.wasOn, true);              // …now it remembers it as wanted
  assert.equal(p.tap(), 'warm');              // the first tap anywhere: the microphone is taken, kept closed
  assert.equal(p.s.hasStream, true); assert.equal(p.s.micEnabled, false);
  p.unlock();                                 // his turn: no gesture, none needed
  assert.deepEqual([p.s.micEnabled, p.s.micNeedsTap], [true, false]);
});

test('SCENARIO the speaker never tapped: the unlock cannot open the mic, a big "tap" appears (why: turn), and the next tap — anywhere — opens it', () => {
  const p = phone(true);
  p.join(); p.lock();                         // joined with no mic, locked, and NO tap before his turn
  p.unlock();
  assert.deepEqual([p.s.micEnabled, p.s.micNeedsTap, p.s.micTapWhy], [false, true, 'turn']);
  assert.equal(p.tap(), 'open');
  assert.deepEqual([p.s.micEnabled, p.s.micNeedsTap, p.s.micTapWhy], [true, false, null]);
});

test('SCENARIO the old failure: the gate remembered "off" because the mic never opened → with micNeedsTap it is restored anyway (a speaker is never left muted for good)', () => {
  const p = phone(true);
  p.join();
  p.s.wasOn = false; p.s.lockHadNeedTap = true;   // what the OLD gate stored (v.micEnabled was false), plus the new flag
  p.s.forceMuted = true; p.s.micEnabled = false; Object.assign(p.s, noTapState);
  p.unlock();
  assert.deepEqual([p.s.micEnabled, p.s.micNeedsTap], [false, true]);   // could not open without a gesture…
  p.tap();
  assert.equal(p.s.micEnabled, true);                                   // …and the tap does
});

test('SCENARIO a player who switched his microphone off stays off through the lock and the turn; a tap only takes the microphone, closed', () => {
  const p = phone(false);                     // a browser that needs no gesture
  p.join(); assert.equal(p.s.micEnabled, true);
  p.userMute();
  p.lock(); assert.equal(p.s.wasOn, false);
  p.unlock();
  assert.equal(p.s.micEnabled, false);        // restored to what he had: off
  assert.equal(p.tap(), 'none');              // it already has the stream
});

test('SCENARIO a dead player is never given a microphone, locked or not; and an Android phone (no gesture needed) simply works through a whole game', () => {
  const d = phone(true); d.s.dead = true; d.join(); d.s.micNeedsTap = false;
  assert.equal(d.tap(), 'none'); d.lock(); d.unlock(); assert.equal(d.s.micEnabled, false);
  const a = phone(false);
  a.join(); a.lock(); assert.equal(a.s.micEnabled, false); a.unlock(); assert.equal(a.s.micEnabled, true);
  a.lock(); a.unlock(); assert.equal(a.s.micEnabled, true); assert.equal(a.s.micNeedsTap, false);
});

test('a tap that WAS a gesture and still could not open the microphone leaves the state alone (the caller shows the permission error, no endless pulsing)', () => {
  const p = phone(true);
  p.join();
  // simulate a refusal even with a gesture
  const open = () => false;
  const a = tapAction({ publishing: true, dead: false, forceMuted: false, micEnabled: false, micNeedsTap: true, hasStream: false, intent: true });
  assert.equal(a, 'open'); assert.equal(open(), false);
  assert.deepEqual(needsTapState('turn'), { micEnabled: false, micNeedsTap: true, micTapWhy: 'turn' });
  assert.deepEqual(noTapState, { micNeedsTap: false, micTapWhy: null });
});

test('a spectator who becomes a player re-joins with publish rights; a publisher never re-joins', () => {
  assert.equal(needsPublishUpgrade(false, true), true);   // joined listen-only, may speak now
  assert.equal(needsPublishUpgrade(false, false), false);
  assert.equal(needsPublishUpgrade(true, true), false);
  assert.equal(needsPublishUpgrade(true, false), false);  // died: stays on its line, only locked
  assert.equal(needsPublishUpgrade(null, true), false);   // not joined yet: the normal join handles it
});
