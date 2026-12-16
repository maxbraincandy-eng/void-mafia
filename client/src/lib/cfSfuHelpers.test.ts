/** npx tsx --test src/lib/cfSfuHelpers.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  planPulls, tuneOpusSdp, speakingFromLevels, backoffMs, recoveryPlan, firstRecoveryDelayMs, reasonKind, stallStep, timersFrozen,
  pcVerdict, pullEscalation, linkNext, MAX_RECOVERY_ATTEMPTS, STALL_MS, FIRST_PACKET_MS, type RxSample, type VoiceLink,
  PUSH_CONNECT_MS, recoveryPlanFor, rejoinJitterMs, isBenignRecover, countsAsFailedRecovery, troubleGate, judgeable, iceGatherDone, stallReport, pullTroubleKind, recoverTroubleKind, type TroubleNote,
} from './cfSfuHelpers.js';

test('planPulls skips myself, my own session, what is already pulled and duplicates', () => {
  const pubs = [
    { identity: 'me', sessionId: 'S0', trackName: 'mic' },
    { identity: 'a', sessionId: 'S1', trackName: 'mic' },
    { identity: 'a', sessionId: 'S1', trackName: 'mic' },
    { identity: 'b', sessionId: 'S2', trackName: 'mic' },
    { identity: 'c', sessionId: 'S3', trackName: 'mic' },
  ];
  assert.deepEqual(planPulls(pubs, new Set(['S2/mic']), 'me', 'S3'), [{ sessionId: 'S1', trackName: 'mic' }]);
});

test('tuneOpusSdp edits an existing fmtp line and adds a missing one', () => {
  const a = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=0\r\n';
  const r = tuneOpusSdp(a, 24);
  assert.match(r, /a=fmtp:111 minptime=10;useinbandfec=1;stereo=0;sprop-stereo=0;maxaveragebitrate=24000\r\n/);
  const b = tuneOpusSdp('m=audio 9 X 111\r\na=rtpmap:111 opus/48000/2\r\na=sendonly\r\n');
  assert.match(b, /a=rtpmap:111 opus\/48000\/2\r\na=fmtp:111 stereo=0;.*maxaveragebitrate=32000\r\na=sendonly/);
  assert.equal(tuneOpusSdp('v=0\r\n'), 'v=0\r\n');
});

test('speakingFromLevels keeps the loudest few above the threshold', () => {
  const s = speakingFromLevels([{ identity: 'a', level: 0.5 }, { identity: 'b', level: 0.01 }, { identity: 'c', level: 0.3 }, { identity: 'd', level: 0.1 }], 0.02, 2);
  assert.deepEqual([...s].sort(), ['a', 'c']);
});

test('tuneOpusSdp: mono, in-band FEC on, 32 kbps by default, and never DTX', () => {
  const r = tuneOpusSdp('v=0\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;usedtx=0;useinbandfec=0\r\n');
  assert.match(r, /useinbandfec=1/); assert.match(r, /stereo=0/); assert.match(r, /maxaveragebitrate=32000/);
  assert.doesNotMatch(r, /usedtx=1/);
});

test('backoffMs: 1, 2, 4, 8 s then capped at 15 s, with jitter inside +-20% and never above the cap', () => {
  const mid = () => 0.5;   // jitter factor 1.0
  assert.deepEqual([0, 1, 2, 3, 4, 5, 20].map(a => backoffMs(a, mid)), [1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  assert.equal(backoffMs(0, () => 0), 800); assert.equal(backoffMs(0, () => 1), 1200);
  assert.equal(backoffMs(3, () => 1), 9600); assert.equal(backoffMs(4, () => 1), 15000);
  for (let i = 0; i < 200; i++) { const v = backoffMs(i % 8); assert.ok(v >= 800 && v <= 15000); }
  assert.equal(backoffMs(-3, mid), 1000); assert.equal(backoffMs(1.9, mid), 2000);
});

test('recoveryPlan retries with backoff, then gives the SFU up (p2p) after the max attempts', () => {
  const mid = () => 0.5;
  const plans = Array.from({ length: MAX_RECOVERY_ATTEMPTS + 1 }, (_, i) => recoveryPlan(i, MAX_RECOVERY_ATTEMPTS, mid));
  assert.deepEqual(plans.slice(0, -1).map(p => (p.action === 'retry' ? p.delayMs : -1)), [0, 1000, 2000, 4000, 8000, 15000]);
  assert.deepEqual(plans.at(-1), { action: 'fallback' });
  assert.deepEqual(recoveryPlan(2, 2), { action: 'fallback' }); assert.equal(MAX_RECOVERY_ATTEMPTS, 6);
});

test('firstRecoveryDelayMs waits longest after a socket reconnect (the app signs in again first) and is bounded', () => {
  assert.ok(firstRecoveryDelayMs('socket', () => 0) >= 400 && firstRecoveryDelayMs('socket', () => 1) <= 1600);
  assert.ok(firstRecoveryDelayMs('push', () => 1) <= 500); assert.ok(firstRecoveryDelayMs('mic', () => 1) <= 200);
});

test('reasonKind keeps only short letters, digits and dashes', () => {
  assert.equal(reasonKind('Push Failed!!'), 'pushfailed'); assert.equal(reasonKind('a'.repeat(40)).length, 12); assert.equal(reasonKind(''), 'unknown');
  assert.match(`cf-reconnect-${reasonKind('socket')}`, /^cf-reconnect-socket$/);
});

test('stallStep: nothing yet for 6 s = stalled; packets then growing = flowing; frozen counter for 5 s = stalled', () => {
  let s: RxSample | undefined;
  let r = stallStep(s, 0, 1000); s = r.next; assert.deepEqual([r.stalled, r.flowing], [false, false]);
  r = stallStep(s, 0, 1000 + FIRST_PACKET_MS - 1); assert.equal(r.stalled, false);
  r = stallStep(s, 0, 1000 + FIRST_PACKET_MS); assert.equal(r.stalled, true);   // never started
  r = stallStep(s, 50, 3000); s = r.next; assert.deepEqual([r.stalled, r.flowing], [false, true]);
  r = stallStep(s, 100, 4000); s = r.next; assert.equal(r.stalled, false);
  r = stallStep(s, 100, 4000 + STALL_MS - 1); assert.equal(r.stalled, false);   // same count, not yet 5 s
  r = stallStep(s, 100, 4000 + STALL_MS); assert.deepEqual([r.stalled, r.flowing], [true, true]);   // stopped later
  r = stallStep(r.next, 130, 20000); assert.equal(r.stalled, false);   // it came back
  // a counter that goes backwards (a new receiver) is not growth and does not reset the clock
  assert.equal(stallStep({ n: 100, since: 0 }, 5, STALL_MS).stalled, true);
});

test('timersFrozen: a gap far beyond the tick means the page slept; the first tick never counts', () => {
  assert.equal(timersFrozen(0, 99999), false); assert.equal(timersFrozen(1000, 2000), false);
  assert.equal(timersFrozen(1000, 1000 + 3001), true);
});

test('pcVerdict: failed/closed rebuild at once; disconnected waits out its grace; connected resets', () => {
  assert.equal(pcVerdict('connected', null, 0).verdict, 'ok');
  assert.equal(pcVerdict('connecting', null, 0).verdict, 'ok');
  assert.equal(pcVerdict('failed', null, 0).verdict, 'recover');
  assert.equal(pcVerdict('closed', null, 0).verdict, 'recover');
  let r = pcVerdict('disconnected', null, 1000); assert.deepEqual(r, { verdict: 'wait', since: 1000 });
  r = pcVerdict('disconnected', r.since, 4999); assert.equal(r.verdict, 'wait');
  r = pcVerdict('disconnected', r.since, 5000); assert.equal(r.verdict, 'recover');
  assert.deepEqual(pcVerdict('connected', 1000, 9000), { verdict: 'ok', since: null });   // it healed: the clock is cleared
  assert.equal(pcVerdict(undefined, null, 0).verdict, 'ok');
});

test('pullEscalation: pull again x3, then rebuild the pull connection x2, then rejoin', () => {
  assert.deepEqual([0, 1, 2].map(n => pullEscalation(n, 0)), ['repull', 'repull', 'repull']);
  assert.equal(pullEscalation(3, 0), 'reset'); assert.equal(pullEscalation(3, 1), 'reset'); assert.equal(pullEscalation(3, 2), 'rejoin');
});

test('link state machine: ok -> reconnecting -> ok; giving the SFU up = p2p; failed -> retry -> joined', () => {
  const run = (start: VoiceLink, ...ev: Parameters<typeof linkNext>[1][]) => ev.reduce<VoiceLink>((c, e) => linkNext(c, e), start);
  assert.equal(run('ok', 'trouble'), 'reconnecting');
  assert.equal(run('ok', 'trouble', 'trouble', 'recovered'), 'ok');
  assert.equal(run('ok', 'trouble', 'fallback'), 'p2p');
  assert.equal(run('p2p', 'trouble', 'recovered'), 'p2p');   // p2p stays blue
  assert.equal(run('ok', 'failed'), 'failed');
  assert.equal(run('failed', 'trouble', 'recovered'), 'failed');   // only a retry gets out of red
  assert.equal(run('failed', 'retry'), 'reconnecting');
  assert.equal(run('failed', 'retry', 'joined'), 'ok');
  assert.equal(run('reconnecting', 'recovered'), 'ok');
});

test('recoveryPlanFor: a PUBLISHER gives the SFU up after 6 failed rejoins; a phone that only LISTENS never does (it would be alone on p2p) and stays at 15 s', () => {
  const mid = () => 0.5;
  assert.deepEqual(recoveryPlanFor(MAX_RECOVERY_ATTEMPTS, true, mid), { action: 'fallback' });
  assert.deepEqual(recoveryPlanFor(MAX_RECOVERY_ATTEMPTS - 1, true, mid), { action: 'retry', delayMs: 15000 });
  for (const n of [6, 7, 20, 500, 100000]) assert.deepEqual(recoveryPlanFor(n, false, mid), { action: 'retry', delayMs: 15000 }, `listener ${n}`);
  assert.deepEqual(recoveryPlanFor(0, false, mid), { action: 'retry', delayMs: 0 });
  assert.deepEqual(recoveryPlanFor(2, false, mid), { action: 'retry', delayMs: 2000 });
});

test('rejoinJitterMs spreads a restart herd over 0…800 ms', () => {
  assert.equal(rejoinJitterMs(() => 0), 0); assert.equal(rejoinJitterMs(() => 1), 800); assert.equal(rejoinJitterMs(() => 0.5), 400);
  for (let i = 0; i < 100; i++) { const v = rejoinJitterMs(); assert.ok(v >= 0 && v <= 800); }
});

test('a recovery that did not lead to 20 s of healthy lines counts as failed — except for reasons that say nothing about the SFU', () => {
  assert.equal(countsAsFailedRecovery(true, 'stall'), true);
  assert.equal(countsAsFailedRecovery(true, 'push'), true);
  assert.equal(countsAsFailedRecovery(true, 'rebuild'), true);
  assert.equal(countsAsFailedRecovery(false, 'stall'), false);        // the last one worked (20 s of health): this is a new episode
  for (const benign of ['socket', 'mic', 'wake', 'wakepush', 'wakepull']) { assert.equal(isBenignRecover(benign), true); assert.equal(countsAsFailedRecovery(true, benign), false); }
  assert.equal(isBenignRecover('stall'), false);
  // so an endless "rejoin succeeds, nothing is heard, rejoin…" reaches the fallback: 6 in a row
  let attempts = 0, unstable = false;
  for (let i = 0; i < 6; i++) { if (countsAsFailedRecovery(unstable, 'stall')) attempts++; unstable = true; }
  assert.equal(attempts, 5);   // the first is free, the next five count: with the join failures between them it ends at MAX_RECOVERY_ATTEMPTS
  assert.equal(PUSH_CONNECT_MS, 12000);
});

test('troubleGate: one report per kind per 5 s and 8 a minute; older notes fall out; a refused report is not recorded', () => {
  const h: TroubleNote[] = [];
  assert.equal(troubleGate(h, 'stall', 1000), true);
  assert.equal(troubleGate(h, 'stall', 3000), false);              // same kind within 5 s
  assert.equal(troubleGate(h, 'pull-pcdown', 3000), true);          // another kind: fine
  assert.equal(troubleGate(h, 'stall', 6001), true);               // 5 s later
  assert.equal(h.length, 3);
  for (let i = 0; i < 5; i++) assert.equal(troubleGate(h, 'k' + i, 7000 + i), true);   // up to 8
  assert.equal(troubleGate(h, 'one-too-many', 8000), false);
  assert.equal(h.length, 8);
  assert.equal(troubleGate(h, 'later', 62_000), true);              // the minute moved on: the first notes are gone
  assert.ok(h.every(n => 62_000 - n.at < 60_000));
});

test('a track is not judged while its publisher says the microphone is OFF (the game locked it) — also when it never delivered a packet', () => {
  assert.equal(judgeable(false), false);
  assert.equal(judgeable(true), true);
  assert.equal(judgeable(undefined), true);   // unknown = on
  // the old rule skipped a muted publisher only once its track had flowed: a Bunker listener pulling an always-muted publisher then saw "never started" after 6 s,
  // re-pulled 3 times, rebuilt the pull line twice and rejoined — over and over. With `judgeable` none of that starts:
  let s: RxSample | undefined; let stalled = 0;
  for (let t = 1000; t < 60_000; t += 1000) { if (!judgeable(false)) { s = { n: 0, since: t }; continue; } const r = stallStep(s, 0, t); s = r.next; if (r.stalled) stalled++; }
  assert.equal(stalled, 0);
});

test('ICE gathering is done once a server-reflexive or relay candidate is there and nothing new came for 500 ms; host candidates alone never are', () => {
  assert.equal(iceGatherDone(['host'], 5000), false);
  assert.equal(iceGatherDone(['host', 'srflx'], 499), false);
  assert.equal(iceGatherDone(['host', 'srflx'], 500), true);
  assert.equal(iceGatherDone(['host', 'relay'], 600), true);          // a UDP-blocked phone: the relay (TURN over TLS) is what it has
  assert.equal(iceGatherDone([], 9999), false);
  assert.equal(iceGatherDone(['host', 'prflx'], 9999), false);
  // with TURN configured: a srflx alone waits longer (1.5 s) for the relay candidate a UDP-blocked network needs; once the relay is there, 500 ms
  assert.equal(iceGatherDone(['host', 'srflx'], 600, 500, true), false);
  assert.equal(iceGatherDone(['host', 'srflx'], 1500, 500, true), true);
  assert.equal(iceGatherDone(['host', 'srflx', 'relay'], 500, 500, true), true);
  assert.equal(iceGatherDone(['host'], 9999, 500, true), false);
});

test('stallReport: routine blips are silent; what the smaller repair did not cure is reported', () => {
  assert.equal(stallReport(0, 1, 3), null);                // first stall of one track: just pull it again
  assert.equal(stallReport(0, 2, 3), null);                // two of three: still routine
  assert.equal(stallReport(1, 1, 3), 'stall');             // it came back stalled after a re-pull
  assert.equal(stallReport(2, 2, 3), 'stall');
  assert.equal(stallReport(0, 3, 3, 0), null);             // everything stalled once: the pull line is rebuilt first — maybe it was only my network
  assert.equal(stallReport(0, 3, 3, 1), 'stallall');       // …and again after that rebuild: now it is trouble
  assert.equal(stallReport(0, 2, 2, 1), 'stallall');
  assert.equal(stallReport(0, 1, 1), null);                // a single track out of a single track is not "all" (needs two)
  assert.equal(stallReport(1, 1, 1), 'stall');
});

test('pullTroubleKind / recoverTroubleKind: first repairs and the phone\'s own network are never reported; a repair that did not hold is', () => {
  assert.equal(pullTroubleKind('stallall', 1), null);       // the first rebuild of the pull line (pullResets is already 1 when asked)
  assert.equal(pullTroubleKind('stallall', 2), 'pull-stallall');
  assert.equal(pullTroubleKind('pcfailed', 2), 'pull-pcfailed');
  assert.equal(pullTroubleKind('session', 5), null);        // an expired session is the routine self-heal
  assert.equal(pullTroubleKind('wakepull', 5), null);       // the phone woke up
  assert.equal(recoverTroubleKind('push', false), null);    // a first rejoin after a quiet spell
  assert.equal(recoverTroubleKind('push', true), 'rec-push');   // the previous one did not stick
  assert.equal(recoverTroubleKind('stall', false), 'rec-stall'); // the stall escalation had used up its smaller steps
  assert.equal(recoverTroubleKind('socket', true), null); assert.equal(recoverTroubleKind('mic', true), null); assert.equal(recoverTroubleKind('wakepush', true), null);
});
