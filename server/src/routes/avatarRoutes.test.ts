/**
 * A profile photo as an address: the table's state carries `/api/avatar/<id>?v=…` and the browser fetches the picture once.
 *
 * What can go wrong is quiet: a photo that is still sent whole (the state stays huge), an address that serves
 * something other than a picture, one that is kept for good although the photo changed, or one that asks the
 * database for the same picture every time.
 *
 *   npx tsx --test src/routes/avatarRoutes.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import type { Server } from 'http';
import express from 'express';

import { lightAvatar, avatarVersion, decodeAvatar } from '../lib/avatarUrl.js';
import { createAvatarRouter } from './avatarRoutes.js';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const JPEGISH = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

test('a stored photo becomes a short address; anything else is left as it is', () => {
  const a = lightAvatar('p1', PIXEL)!;
  assert.match(a, /^\/api\/avatar\/p1\?v=[0-9a-f]{10}$/);
  assert.ok(a.length < 60, 'the photo is still in the state');
  assert.equal(lightAvatar('p1', PIXEL), a, 'the same photo got another address');
  assert.notEqual(lightAvatar('p1', JPEGISH), a, 'a different photo kept the same address — the browser would keep showing the old one');
  assert.equal(lightAvatar('p1', null), null);
  assert.equal(lightAvatar('p1', undefined), null);
  assert.equal(lightAvatar('p1', 'https://example.com/me.jpg'), 'https://example.com/me.jpg', 'somebody else\'s link was rewritten');
  assert.equal(lightAvatar(null, PIXEL), PIXEL, 'a photo with nobody to ask for was dropped');
  const svg = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=';
  assert.equal(lightAvatar('p1', svg), svg, 'a picture the route would refuse was given an address that shows nothing');
  assert.equal(lightAvatar('p1', 'data:image/jpeg;charset=utf-8;base64,/9j/'), 'data:image/jpeg;charset=utf-8;base64,/9j/', 'an unusual data URL was given an address that shows nothing');
  assert.equal(lightAvatar('a b/c', PIXEL), `/api/avatar/a%20b%2Fc?v=${avatarVersion(PIXEL)}`, 'an id was put in the address as it is');
});

test('only pictures in a raster format are decoded', () => {
  assert.equal(decodeAvatar(PIXEL)!.type, 'image/png');
  assert.equal(decodeAvatar(JPEGISH)!.type, 'image/jpeg');
  assert.ok(decodeAvatar(PIXEL)!.bytes.length > 0);
  assert.equal(decodeAvatar('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+'), null, 'an SVG, which can carry script, was served');
  assert.equal(decodeAvatar('data:text/html;base64,PGgxPmhpPC9oMT4='), null);
  assert.equal(decodeAvatar('data:image/png;base64,'), null);
  assert.equal(decodeAvatar('data:image/png;charset=utf-8,<svg/>'), null);
  assert.equal(decodeAvatar('https://example.com/me.png'), null);
  assert.equal(decodeAvatar(null), null);
});

let server: Server;
let base = '';
let reads: string[] = [];
const stored: Record<string, string> = { p1: PIXEL, p2: JPEGISH, evil: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+' };

before(async () => {
  const app = express();
  app.use('/api/avatar', createAvatarRouter(async id => { reads.push(id); return stored[id] ?? null; }));
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => { server?.close(); });

test('the address serves the picture, kept for good — and the database is asked once for it', async () => {
  reads = [];
  const v = avatarVersion(PIXEL);
  const first = await fetch(`${base}/api/avatar/p1?v=${v}`);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/png');
  assert.match(first.headers.get('cache-control') ?? '', /immutable/);
  assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
  assert.match(first.headers.get('content-security-policy') ?? '', /sandbox/);
  const bytes = Buffer.from(await first.arrayBuffer());
  assert.deepEqual(bytes, decodeAvatar(PIXEL)!.bytes, 'not the stored picture');
  const second = await fetch(`${base}/api/avatar/p1?v=${v}`);
  assert.equal(second.status, 200);
  assert.deepEqual(reads, ['p1'], 'the database was asked again for a picture already served');
});

test('an old address still shows the current picture, but is not kept', async () => {
  const res = await fetch(`${base}/api/avatar/p2?v=0000000000`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.doesNotMatch(res.headers.get('cache-control') ?? '', /immutable/, 'a stale address was kept for good');
  const noV = await fetch(`${base}/api/avatar/p2`);
  assert.equal(noV.status, 200);
  assert.doesNotMatch(noV.headers.get('cache-control') ?? '', /immutable/);
});

test('nobody, or something that is not a safe picture, is not served', async () => {
  assert.equal((await fetch(`${base}/api/avatar/nobody?v=1`)).status, 404);
  assert.equal((await fetch(`${base}/api/avatar/evil?v=${avatarVersion(stored.evil!)}`)).status, 404, 'an SVG was served');
  assert.equal((await fetch(`${base}/api/avatar/${'x'.repeat(200)}`)).status, 404);
});
