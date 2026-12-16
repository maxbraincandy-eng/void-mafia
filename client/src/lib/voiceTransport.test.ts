/** npx tsx --test src/lib/voiceTransport.test.ts — how a phone picks its voice transport and follows the server's word on a room. */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  parseRoomModeAck, pickTransport, shouldApplyMode, iceCacheFresh, normalizeIceServers, hasRelay, kindOf,
  ROOM_MODE_ASK_MS, DEMOTE_WAIT_MS, MAX_HOPS, ICE_TTL_MS, STUN_FALLBACK,
} from './voiceTransport.js';

test('the ack of voice:room_mode is parsed strictly: ok + a known mode + a number epoch, else it is no answer', () => {
  assert.deepEqual(parseRoomModeAck({ ok: true, mode: 'cfsfu', epoch: 3 }), { mode: 'cfsfu', epoch: 3 });
  assert.deepEqual(parseRoomModeAck({ ok: true, mode: 'p2p', epoch: 0 }), { mode: 'p2p', epoch: 0 });
  assert.deepEqual(parseRoomModeAck({ ok: true, mode: 'livekit', epoch: '7' }), { mode: 'livekit', epoch: 7 });
  assert.deepEqual(parseRoomModeAck({ ok: true, mode: 'p2p', epoch: -4 }), { mode: 'p2p', epoch: 0 });
  assert.deepEqual(parseRoomModeAck({ ok: true, mode: 'p2p' }), { mode: 'p2p', epoch: 0 });
  for (const bad of [null, undefined, 'p2p', 5, {}, { ok: false, mode: 'p2p', epoch: 1 }, { ok: true, mode: 'webrtc', epoch: 1 }, { ok: true, epoch: 1 }, { ok: 1, mode: 'p2p' }]) assert.equal(parseRoomModeAck(bad), null, JSON.stringify(bad));
  assert.ok(ROOM_MODE_ASK_MS === 2000 && DEMOTE_WAIT_MS === 3000 && MAX_HOPS === 2);
});

test('the transport follows the SERVER when it answers, whatever the page cached; the cache is only the fallback for no answer', () => {
  // the cache says p2p (a tab opened before VOICE_MODE was switched on) but the room is on the SFU: join the SFU
  assert.deepEqual(pickTransport({ ack: { mode: 'cfsfu', epoch: 1 }, cached: 'p2p', cfOk: true }), { transport: 'cfsfu', epoch: 1, source: 'server', needsDemote: false });
  // the cache says cfsfu but the room has been moved to p2p: join p2p
  assert.deepEqual(pickTransport({ ack: { mode: 'p2p', epoch: 4 }, cached: 'cfsfu', cfOk: true }), { transport: 'p2p', epoch: 4, source: 'server', needsDemote: false });
  assert.equal(pickTransport({ ack: { mode: 'livekit', epoch: 0 }, cached: 'p2p', cfOk: true }).transport, 'livekit');
  // no answer within the 2 s: the cache
  assert.deepEqual(pickTransport({ ack: null, cached: 'cfsfu', cfOk: true }), { transport: 'cfsfu', epoch: 0, source: 'cache', needsDemote: false });
  assert.deepEqual(pickTransport({ ack: null, cached: 'p2p', cfOk: true }), { transport: 'p2p', epoch: 0, source: 'cache', needsDemote: false });
  // a browser that cannot do the SFU in an SFU room: p2p, and it asks for the whole room to be moved so it is not alone
  assert.deepEqual(pickTransport({ ack: { mode: 'cfsfu', epoch: 2 }, cached: 'cfsfu', cfOk: false }), { transport: 'p2p', epoch: 2, source: 'server', needsDemote: true });
  assert.deepEqual(pickTransport({ ack: null, cached: 'cfsfu', cfOk: false }), { transport: 'p2p', epoch: 0, source: 'cache', needsDemote: true });
  // …but in a p2p room it just joins
  assert.equal(pickTransport({ ack: { mode: 'p2p', epoch: 1 }, cached: 'cfsfu', cfOk: false }).needsDemote, false);
});

test('epochs: a voice:mode that is older, repeated, or says what we know changes nothing; a newer one applies', () => {
  const cur = { mode: 'cfsfu' as const, epoch: 1 };
  assert.equal(shouldApplyMode(cur, { mode: 'p2p', epoch: 2 }), true);                 // the demotion
  assert.equal(shouldApplyMode(cur, { mode: 'cfsfu', epoch: 1 }), false);              // a repeat
  assert.equal(shouldApplyMode(cur, { mode: 'p2p', epoch: 0 }), false);                // from the past
  assert.equal(shouldApplyMode({ mode: 'p2p', epoch: 5 }, { mode: 'p2p', epoch: 5 }), false);
  assert.equal(shouldApplyMode({ mode: 'p2p', epoch: 5 }, { mode: 'cfsfu', epoch: 4 }), false);   // a late message must not move the room back
  assert.equal(shouldApplyMode({ mode: 'p2p', epoch: 5 }, { mode: 'cfsfu', epoch: 6 }), true);    // a genuinely newer word is followed
  assert.equal(shouldApplyMode(cur, { mode: 'p2p', epoch: 1 }), true);                 // (never sent by the server) the same epoch with another mode is not ignored
  assert.equal(shouldApplyMode(null, { mode: 'p2p', epoch: 1 }), true);                // nothing known yet
  for (const bad of [{ mode: 'x', epoch: 2 }, { mode: 'p2p', epoch: 'soon' }, { mode: undefined, epoch: 2 }, { mode: 'p2p', epoch: NaN }]) assert.equal(shouldApplyMode(cur, bad), false);
});

test('a duplicated demotion (the broadcast AND the ack of voice:demote) is applied once: after the first, the same message is not news', () => {
  let cur: { mode: 'cfsfu' | 'p2p'; epoch: number } | null = { mode: 'cfsfu', epoch: 1 };
  let applied = 0;
  for (const msg of [{ mode: 'p2p', epoch: 2 }, { mode: 'p2p', epoch: 2 }, { mode: 'cfsfu', epoch: 1 }]) {
    if (shouldApplyMode(cur, msg)) { applied++; cur = { mode: msg.mode as 'p2p', epoch: msg.epoch }; }
  }
  assert.equal(applied, 1);
});

test('ICE cache: fresh for 10 minutes, not before it was fetched, not after', () => {
  assert.equal(ICE_TTL_MS, 600_000);
  assert.equal(iceCacheFresh(1000, 1000 + ICE_TTL_MS - 1), true);
  assert.equal(iceCacheFresh(1000, 1000 + ICE_TTL_MS), false);
  assert.equal(iceCacheFresh(0, 5), false);          // never fetched
  assert.equal(iceCacheFresh(5000, 1000), false);    // a clock that went backwards: fetch again
  assert.equal(iceCacheFresh(1000, 1500, 100), false);
});

test('normalizeIceServers keeps well-formed STUN/TURN/TURNS entries (the shape Cloudflare sends too) and drops the rest; TURN needs credentials', () => {
  const cf = { urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:80?transport=tcp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' };
  // the server sends an array; Cloudflare's own answer is a single object — both work
  assert.deepEqual(normalizeIceServers([{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, cf]), [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, cf]);
  assert.deepEqual(normalizeIceServers(cf), [cf]);
  assert.deepEqual(normalizeIceServers([{ urls: 'stun:a:1' }]), [{ urls: 'stun:a:1' }]);
  // junk is dropped, never thrown on
  assert.deepEqual(normalizeIceServers(null), []); assert.deepEqual(normalizeIceServers('x'), []); assert.deepEqual(normalizeIceServers([null, 5, {}, { urls: 7 }, { urls: ['http://evil'] }, { urls: ['javascript:alert(1)'] }]), []);
  // TURN without credentials cannot work: only the STUN part of that entry stays
  assert.deepEqual(normalizeIceServers([{ urls: ['stun:s:1', 'turn:t:1'] }]), [{ urls: ['stun:s:1'] }]);
  assert.deepEqual(normalizeIceServers([{ urls: 'turn:t:1', username: 'u' }]), []);
  // credentials on a STUN-only entry are not passed along
  assert.deepEqual(normalizeIceServers([{ urls: 'stun:s:1', username: 'u', credential: 'c' }]), [{ urls: 'stun:s:1' }]);
  assert.equal(hasRelay(normalizeIceServers([cf])), true); assert.equal(hasRelay(STUN_FALLBACK), false);
  assert.equal(hasRelay([{ urls: 'turns:x:443?transport=tcp' }]), true);
});

test('kindOf keeps short letters, digits and dashes only', () => {
  assert.equal(kindOf('Recover-Exhausted'), 'recover-exhausted'); assert.equal(kindOf('<b>x</b>'), 'bxb'); assert.equal(kindOf(''), 'unknown');
  assert.equal(kindOf('a'.repeat(50)).length, 24); assert.equal(kindOf(undefined), 'unknown'); assert.equal(kindOf('recover-exhausted'), 'recover-exhausted');
});
