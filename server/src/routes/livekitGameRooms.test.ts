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
import { setInvisible, _resetStealthForTests } from '../lib/stealth.js';
import { createRoom, joinRoom, spectateRoom, senseiVoiceRoom } from '../services/senseiCoopService.js';
import { createMatch, joinMatch, spectateMatch, yavelaVoiceRoom } from '../services/yavelaService.js';
import { createMatch as tokoCreate, joinMatch as tokoJoin, spectateMatch as tokoSpectate, tokoVoiceRoom } from '../services/tokoService.js';
import { createMatch as wwwCreate, joinMatch as wwwJoin, spectateMatch as wwwSpectate, wwwVoiceRoom } from '../services/wwwService.js';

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
async function grants(identity: string, room: string, extra = ''): Promise<{ canPublish: boolean; canSubscribe: boolean; canPublishData: boolean; room: string; hidden?: boolean }> {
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

test('in a Toko room the players may publish and a watcher may only listen', async () => {
  const m = tokoCreate('lkt_p1', 'lkt_s1', 'Host', {}, {}, true);
  tokoJoin(m.id, 'lkt_p2', 'lkt_s2', 'Two', {}, true);
  tokoSpectate(m.id, 'lkt_eye', 'lkt_se', 'Eye', {});
  const room = tokoVoiceRoom(m.id);

  assert.equal((await grants('lkt_p1', room)).canPublish, true);
  assert.equal((await grants('lkt_p2', room)).canPublish, true);
  const eye = await grants('lkt_eye', room);
  assert.equal(eye.canPublish, false, 'a watcher can be heard');
  assert.equal(eye.canSubscribe, true);
  assert.equal((await grants('lkt_eye', room, '&canPublish=1')).canPublish, false);
  assert.equal((await grants('lkt_a_stranger', room, '&canPublish=true')).canPublish, false);
  assert.deepEqual(gameVoiceRights(room, 'lkt_p1'), { canPublish: true });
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

test('in რა? სად? როდის? a team\'s own room is open to that team alone — nobody else is given a token, even to listen', async () => {
  const m = wwwCreate('lkw_host', 'lkw_sh', 'Host', {});
  wwwJoin(m.id, 'lkw_a1', 'lkw_sa', 'A1');        // the smaller team: A
  wwwJoin(m.id, 'lkw_b1', 'lkw_sb', 'B1');        // then B
  wwwSpectate(m.id, 'lkw_eye', 'lkw_se', 'Eye');
  const shared = wwwVoiceRoom(m.id);
  const roomA = wwwVoiceRoom(m.id, 'team_a');

  // the shared room: the host and the players speak, a watcher listens
  assert.equal((await grants('lkw_host', shared)).canPublish, true);
  assert.equal((await grants('lkw_a1', shared)).canPublish, true);
  assert.equal((await grants('lkw_eye', shared)).canPublish, false);
  assert.equal((await grants('lkw_eye', shared)).canSubscribe, true);

  // team A's room: team A speaks and hears
  const a = await grants('lkw_a1', roomA);
  assert.equal(a.canPublish, true);
  assert.equal(a.canSubscribe, true);
  // everybody else is refused outright
  for (const who of ['lkw_b1', 'lkw_host', 'lkw_eye', 'lkw_a_stranger']) {
    const res = await fetch(`${base}/livekit/token?identity=${who}&room=${roomA}&canPublish=1`);
    assert.equal(res.status, 403, `${who} was given a token for team A's private room`);
    assert.equal(((await res.json()) as { ok: boolean }).ok, false);
  }
});

test('the owner who listens in stealth is hidden from the room\'s participants — a listener only, and only the owner', async () => {
  _resetStealthForTests();
  const r = createRoom('lkh_alice', 'lkh_sa', 'Alice');
  joinRoom(r.code, 'lkh_bob', 'lkh_sb', 'Bob');
  spectateRoom(r.code, 'lkh_eye', 'lkh_se', 'Eye');
  spectateRoom(r.code, 'lkh_owner', 'lkh_so', 'Owner');
  const room = senseiVoiceRoom(r.id);

  // Nobody in stealth: nobody is hidden.
  assert.ok(!(await grants('lkh_owner', room)).hidden, 'hidden without stealth');
  setInvisible('lkh_owner', true);
  const owner = await grants('lkh_owner', room);
  assert.equal(owner.hidden, true, 'the listening owner is listed among the room\'s participants');
  assert.equal(owner.canPublish, false);
  assert.equal(owner.canSubscribe, true, 'hidden, they must still hear the table');
  assert.ok(!(await grants('lkh_eye', room)).hidden, 'an ordinary watcher was hidden');
  // A player is heard, so is not hidden: LiveKit does not let a hidden participant publish.
  setInvisible('lkh_alice', true);
  const alice = await grants('lkh_alice', room);
  assert.equal(alice.canPublish, true);
  assert.ok(!alice.hidden, 'a player who speaks was hidden');
  // What the asker says changes nothing.
  assert.equal((await grants('lkh_owner', room, '&canPublish=1')).hidden, true);
  _resetStealthForTests();
});
