/**
 * The voice token for a Sensei room and a Yavela room: the players may speak, everyone else only listens.
 *
 * This goes through the real route and decodes the real token, because the whole point is what
 * LiveKit will be told — a watcher who can publish is a watcher the players can hear.
 *
 *   npx tsx --test src/routes/livekitGameRooms.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import type { Server } from 'http';
import express from 'express';

// Dummy credentials: a token can be signed and read back without a LiveKit server.
process.env.LIVEKIT_API_KEY = 'testkey';
process.env.LIVEKIT_API_SECRET = 'test_secret_that_is_long_enough_for_hs256_signing';
process.env.LIVEKIT_URL = 'wss://livekit.invalid';

import { createLiveKitRouter, gameVoiceRights } from './livekitRoutes.js';
import { createRoom, joinRoom, spectateRoom, senseiVoiceRoom } from '../services/senseiCoopService.js';
import { createMatch, joinMatch, spectateMatch, yavelaVoiceRoom } from '../services/yavelaService.js';

let server: Server;
let base = '';

before(async () => {
  const app = express();
  app.use('/livekit', createLiveKitRouter());
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => { server?.close(); });

/** What the token lets its holder do, read straight out of the JWT. */
async function grants(identity: string, room: string, extra = ''): Promise<{ canPublish: boolean; canSubscribe: boolean; canPublishData: boolean; room: string }> {
  const res = await fetch(`${base}/livekit/token?identity=${identity}&room=${room}${extra}`);
  const body = await res.json() as { ok: boolean; token: string };
  assert.ok(body.ok, 'no token was issued');
  const claims = JSON.parse(Buffer.from(body.token.split('.')[1]!, 'base64url').toString());
  return claims.video;
}

test('in a Sensei room the two players may publish and a watcher may only listen', async () => {
  const r = createRoom('lks_alice', 'lks_sa', 'Alice');
  joinRoom(r.code, 'lks_bob', 'lks_sb', 'Bob');
  spectateRoom(r.code, 'lks_eye', 'lks_se', 'Eye');
  const room = senseiVoiceRoom(r.id);

  assert.equal((await grants('lks_alice', room)).canPublish, true);
  assert.equal((await grants('lks_bob', room)).canPublish, true);
  const eye = await grants('lks_eye', room);
  assert.equal(eye.canPublish, false, 'a watcher can be heard');
  assert.equal(eye.canPublishData, false);
  assert.equal(eye.canSubscribe, true, 'a watcher cannot hear the players');
  assert.equal(eye.room, room);
  // What the asker says does not change it.
  assert.equal((await grants('lks_eye', room, '&canPublish=1')).canPublish, false);
  assert.equal((await grants('lks_a_stranger', room, '&canPublish=true')).canPublish, false);
  assert.equal((await grants('lks_alice', room, '&canPublish=0')).canPublish, true);
});

test('in a Yavela room the players may publish and a watcher may only listen', async () => {
  const m = createMatch('lky_p1', 'lky_s1', 'Host', {});
  joinMatch(m.code, 'lky_p2', 'lky_s2', 'Two', {});
  spectateMatch(m.code, 'lky_eye', 'lky_se', 'Eye');
  const room = yavelaVoiceRoom(m.id);

  assert.equal((await grants('lky_p1', room)).canPublish, true);
  assert.equal((await grants('lky_p2', room)).canPublish, true);
  const eye = await grants('lky_eye', room);
  assert.equal(eye.canPublish, false, 'a watcher can be heard');
  assert.equal(eye.canSubscribe, true);
  assert.equal((await grants('lky_eye', room, '&canPublish=1')).canPublish, false);
  assert.equal((await grants('lky_a_stranger', room, '&canPublish=true')).canPublish, false);
});

test('one game\'s rooms are ruled on by that game only, and every other room is left as it was', async () => {
  const r = createRoom('lkz_alice', 'lkz_sa', 'Alice');
  const m = createMatch('lkz_p1', 'lkz_s1', 'Host', {});
  assert.deepEqual(gameVoiceRights(senseiVoiceRoom(r.id), 'lkz_alice'), { canPublish: true });
  assert.deepEqual(gameVoiceRights(yavelaVoiceRoom(m.id), 'lkz_p1'), { canPublish: true });
  // a Yavela player is nobody in a Sensei room that happens to have another id
  assert.deepEqual(gameVoiceRights(senseiVoiceRoom(m.id), 'lkz_p1'), { canPublish: false });
  assert.equal(gameVoiceRights('mafia_room_42', 'someone'), null);
  assert.equal((await grants('someone', 'mafia_room_42')).canPublish, true);
  assert.equal((await grants('someone', 'space_lobby')).canPublish, true);
});
