/**
 * The voice token for an Alias room: the players may speak, everyone else only listens.
 *
 * This goes through the real route and decodes the real token, because the whole point is what
 * LiveKit will be told — a spectator who can publish is a spectator the players can hear.
 *
 *   npx tsx --test src/routes/livekitAliasRoom.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import type { Server } from 'http';
import express from 'express';

// Dummy credentials: a token can be signed and read back without a LiveKit server.
process.env.LIVEKIT_API_KEY = 'testkey';
process.env.LIVEKIT_API_SECRET = 'test_secret_that_is_long_enough_for_hs256_signing';
process.env.LIVEKIT_URL = 'wss://livekit.invalid';

import { createLiveKitRouter } from './livekitRoutes.js';
import { createMatch, joinMatch, spectateMatch, aliasVoiceRoom } from '../services/aliasService.js';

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

test('in an Alias room the players may publish and a spectator may only listen', async () => {
  const m = createMatch('lk_host', 'lk_sock_host', 'Host', {});
  joinMatch(m.id, 'lk_two', 'lk_sock_two', 'Two');
  spectateMatch(m.id, 'lk_eye', 'lk_sock_eye', 'Eye');
  const room = aliasVoiceRoom(m.id);

  const host = await grants('lk_host', room);
  assert.equal(host.canPublish, true);
  assert.equal(host.canSubscribe, true);
  assert.equal((await grants('lk_two', room)).canPublish, true);

  const eye = await grants('lk_eye', room);
  assert.equal(eye.canPublish, false, 'a spectator can be heard');
  assert.equal(eye.canPublishData, false);
  assert.equal(eye.canSubscribe, true, 'a spectator cannot hear the players');
  assert.equal(eye.room, room);
});

test('what the asker says does not change it', async () => {
  const m = createMatch('lk2_host', 'lk2_sock_host', 'Host', {});
  spectateMatch(m.id, 'lk2_eye', 'lk2_sock_eye', 'Eye');
  const room = aliasVoiceRoom(m.id);
  // A spectator asking for the right to publish, and a stranger who only knows the match id.
  assert.equal((await grants('lk2_eye', room, '&canPublish=1')).canPublish, false);
  assert.equal((await grants('lk2_a_stranger', room, '&canPublish=true')).canPublish, false);
  // A player who asks for less is not given more or less than the table says.
  assert.equal((await grants('lk2_host', room, '&canPublish=0')).canPublish, true);
});

test('other games\' rooms are left as they were', async () => {
  assert.equal((await grants('someone', 'mafia_room_42')).canPublish, true);
  assert.equal((await grants('someone', 'space_lobby')).canPublish, true);
});
