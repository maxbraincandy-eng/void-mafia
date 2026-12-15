import test from 'node:test';
import assert from 'node:assert/strict';
import { registerP2PVoice, refreshP2PHidden, _p2pRooms } from './p2pVoice.js';
import { setWatchHidden } from './lib/stealth.js';

type Handler = (data: any, cb?: (r: any) => void) => void;
function fakeSocket(id: string, profileId: string, emitted: Array<{ to: string; ev: string; msg: any }>, io: any) {
  const handlers = new Map<string, Handler>();
  const socket: any = { id, data: { profileId }, on: (ev: string, h: Handler) => handlers.set(ev, h) };
  registerP2PVoice(io, socket, { privateRoomFor: () => null });
  const join = (room: string, publish: boolean) => new Promise<any>(res => handlers.get('p2p:join')!({ room, identity: profileId, publish }, res));
  return { join };
}

test('a watcher in stealth is flagged hidden to the others, and a later switch is announced', async () => {
  const emitted: Array<{ to: string; ev: string; msg: any }> = [];
  const io: any = { to: (to: string) => ({ emit: (ev: string, msg: any) => emitted.push({ to, ev, msg }) }) };
  const room = 'hidden-test-room';
  const a = fakeSocket('sidA', 'pidA', emitted, io);
  const w = fakeSocket('sidW', 'pidW', emitted, io);
  await a.join(room, true);
  // switched on BEFORE joining the voice room (the usual order: the watch choice is asked first)
  setWatchHidden('pidW', true);
  const r = await w.join(room, false);
  assert.equal(r.hidden, true);
  assert.equal(emitted.find(e => e.to === 'sidA' && e.msg.sid === 'sidW')?.msg.hidden, true);
  // a player (publishing) is never hidden, even in stealth: he is heard
  const p = fakeSocket('sidP', 'pidW', emitted, io);
  assert.equal((await p.join('another-room', true)).hidden, false);
  // switched on AFTER joining: the others hear about it
  setWatchHidden('pidW', false);
  emitted.length = 0;
  refreshP2PHidden(io, 'pidW');
  assert.equal(emitted.find(e => e.to === 'sidA')?.msg.hidden, false);
  setWatchHidden('pidW', true);
  emitted.length = 0;
  refreshP2PHidden(io, 'pidW');
  assert.equal(emitted.find(e => e.to === 'sidA' && e.msg.sid === 'sidW')?.msg.hidden, true);
  // a newcomer is told the watcher is hidden
  const c = fakeSocket('sidC', 'pidC', emitted, io);
  const rc = await c.join(room, true);
  assert.equal(rc.peers.find((x: any) => x.sid === 'sidW')?.hidden, true);
  setWatchHidden('pidW', false);
  _p2pRooms().clear();
});
