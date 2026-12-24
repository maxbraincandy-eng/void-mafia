import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';
import {
  EVENT_LIMITS, _resetLiveRooms, openLiveRoom, enterRoom, dropSocket, sweepRoom, leaveRoom, hostGoneTooLong, raiseHand, handQueue, acceptHand, declineHand,
  toAudience, setMuted, setCohost, mayRemove, allowCamera, setCamera, canSpeak, canControl, canModerate, roleOf, audienceCount, eventVoiceRights, mayGoP2P, voiceRoomOf, type LiveRoom,
} from './eventRoom.js';

const p = (id: string) => ({ id, name: id, avatar: '', avatarUrl: null });
let r: LiveRoom;
const enter = (id: string, o: Partial<Parameters<typeof enterRoom>[2]> = {}) => enterRoom(r, p(id), { socketId: `s_${id}`, now: 1000, ...o });
beforeEach(() => { _resetLiveRooms(); r = openLiveRoom({ id: 'e1', hostId: 'host' }, 0); enter('host'); enter('ann'); enter('bob'); enter('cid'); });

test('only the stage may speak; everybody in the room may listen; outsiders neither', () => {
  const v = voiceRoomOf('e1');
  assert.deepEqual(eventVoiceRights(v, 'host'), { canPublish: true, canListen: true });
  assert.deepEqual(eventVoiceRights(v, 'ann'), { canPublish: false, canListen: true });
  assert.deepEqual(eventVoiceRights(v, 'stranger'), { canPublish: false, canListen: false });
  assert.deepEqual(eventVoiceRights(voiceRoomOf('nope'), 'host'), { canPublish: false, canListen: false });
  assert.equal(eventVoiceRights('alias_1', 'ann'), null);   // not a meetup's room: not ours to decide
  assert.equal(roleOf(r, 'host'), 'host'); assert.equal(roleOf(r, 'ann'), 'listener');
});

test('the hand queue is in the order the hands went up; only the speaker (or co-host) lets somebody speak', () => {
  raiseHand(r, 'bob', true, 2000); raiseHand(r, 'ann', true, 3000); raiseHand(r, 'cid', true, 2500);
  assert.deepEqual(handQueue(r).map(m => m.id), ['bob', 'cid', 'ann']);
  raiseHand(r, 'bob', true, 9000);   // raising again keeps the place
  assert.equal(handQueue(r)[0]!.id, 'bob');
  assert.equal(acceptHand(r, 'ann', 'bob').ok, false);
  assert.equal(acceptHand(r, 'host', 'bob').ok, true);
  assert.equal(canSpeak(r, 'bob'), true);
  assert.deepEqual(handQueue(r).map(m => m.id), ['cid', 'ann']);
  declineHand(r, 'host', 'cid');
  assert.equal(acceptHand(r, 'host', 'cid').ok, false, 'a lowered hand is not a way in');
  assert.equal(raiseHand(r, 'host', true).ok, false);
  assert.equal(raiseHand(r, 'nobody', true).ok, false);
});

test('mute, back to the audience, step down', () => {
  raiseHand(r, 'ann', true); acceptHand(r, 'host', 'ann');
  assert.equal(setMuted(r, 'bob', 'ann', true).ok, false);
  assert.equal(setMuted(r, 'host', 'ann', true).ok, true);
  assert.equal(canSpeak(r, 'ann'), false);
  assert.equal(setMuted(r, 'host', 'host', true).ok, false);
  setMuted(r, 'host', 'ann', false); assert.equal(canSpeak(r, 'ann'), true);
  assert.equal(toAudience(r, 'bob', 'ann').ok, false);
  assert.equal(toAudience(r, 'ann', 'ann').ok, true);   // stepping down needs nobody
  assert.equal(canSpeak(r, 'ann'), false);
});

test('the stage has a limit', () => {
  for (let i = 0; i < EVENT_LIMITS.stageMax; i++) { enter(`u${i}`); raiseHand(r, `u${i}`, true); }
  let ok = 0;
  for (let i = 0; i < EVENT_LIMITS.stageMax; i++) if (acceptHand(r, 'host', `u${i}`).ok) ok++;
  assert.equal(ok, EVENT_LIMITS.stageMax - 1);   // the host takes one place
});

test('co-host: only the speaker names one; it runs the room but cannot touch the speaker', () => {
  assert.equal(setCohost(r, 'ann', 'bob').ok, false);
  assert.equal(setCohost(r, 'host', 'ann').ok, true);
  assert.equal(canControl(r, 'ann'), true); assert.equal(canSpeak(r, 'ann'), true);
  raiseHand(r, 'bob', true); assert.equal(acceptHand(r, 'ann', 'bob').ok, true);
  assert.equal(setMuted(r, 'ann', 'host', true).ok, false);
  assert.equal(mayRemove(r, 'ann', false, 'host', false).ok, false);
  assert.equal(mayRemove(r, 'ann', false, 'bob', false).ok, true);
  assert.equal(mayRemove(r, 'bob', false, 'cid', false).ok, false);
  assert.equal(mayRemove(r, 'ann', false, 'cid', true).ok, false, 'a moderator is not removed by the event’s people');
  assert.equal(mayRemove(r, 'cid', true, 'ann', false).ok, true, 'staff may');
  assert.equal(canModerate(r, 'cid', true), true); assert.equal(canControl(r, 'cid'), false);
  setCohost(r, 'host', null); assert.equal(canSpeak(r, 'ann'), false);
});

test('the camera: the speaker, or a guest on stage who was invited to use it', () => {
  assert.equal(setCamera(r, 'ann', true).ok, false);
  raiseHand(r, 'ann', true); acceptHand(r, 'host', 'ann');
  assert.equal(setCamera(r, 'ann', true).ok, false, 'on stage is not yet a camera');
  assert.equal(allowCamera(r, 'ann', 'ann', true).ok, false);
  assert.equal(allowCamera(r, 'host', 'ann', true).ok, true);
  assert.equal(setCamera(r, 'ann', true).ok, true);
  assert.equal(setCamera(r, 'host', true).ok, true);
  setCohost(r, 'host', 'bob');
  assert.equal(setCamera(r, 'bob', true).ok, false, 'two cameras at once');
  toAudience(r, 'host', 'ann');
  assert.equal(r.members.get('ann')!.camOn, false);
  assert.equal(setCamera(r, 'ann', true).ok, false);
});

test('capacity counts listeners; the speaker always gets in; phone to phone has a much lower one', () => {
  r.capacity = 4;
  assert.equal(enter('dee').ok, true);
  assert.equal(enter('eve').ok, false);
  assert.equal(enter('mod', { staff: true }).ok, true);
  leaveRoom(r, 'host'); assert.equal(enter('host').ok, true);
  assert.equal(enter('ann').ok, true, 'coming back is not a new seat');
  r.capacity = 0;
  for (let i = 0; r.members.size < EVENT_LIMITS.p2pTotal; i++) enter(`x${i}`);
  assert.equal(enter('late', { p2p: true }).ok, false);
  assert.equal(enter('late', { p2p: false }).ok, true);
  assert.equal(mayGoP2P(voiceRoomOf('e1'), 3), false, 'a full room is not moved to phone-to-phone');
  assert.equal(mayGoP2P('alias_1', 99), true);
});

test('a lost connection keeps its seat for a while; the event ends only when the speaker stays away', () => {
  raiseHand(r, 'ann', true); acceptHand(r, 'host', 'ann');
  dropSocket(r, 'ann', 's_ann', 5000);
  assert.equal(canSpeak(r, 'ann'), true);
  enterRoom(r, p('ann'), { socketId: 's_ann2', now: 6000 });
  assert.deepEqual(sweepRoom(r, 6000 + EVENT_LIMITS.memberGraceMs * 2), []);
  assert.equal(roleOf(r, 'ann'), 'speaker');
  dropSocket(r, 'host', 's_host', 10_000);
  assert.equal(audienceCount(r), 2);
  assert.equal(hostGoneTooLong(r, 10_000 + 60_000), false);
  assert.deepEqual(sweepRoom(r, 10_000 + EVENT_LIMITS.memberGraceMs), ['host']);
  assert.equal(hostGoneTooLong(r, 10_000 + EVENT_LIMITS.hostGraceMs), true);
  enter('host', { now: 20_000 });
  assert.equal(hostGoneTooLong(r, 10_000 + EVENT_LIMITS.hostGraceMs), false);
});
