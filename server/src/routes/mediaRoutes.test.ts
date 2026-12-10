/** npx tsx --test src/routes/mediaRoutes.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import express from 'express';
import type { AddressInfo } from 'net';
import { createMediaRouter, type MediaSource } from './mediaRoutes.js';
import { lightPostMedia, lightStoryImage, mediaVersion, decodeMedia } from '../lib/mediaUrl.js';

const PNG = 'data:image/png;base64,' + Buffer.from('PNGBYTES-1234567890').toString('base64');
const JPG = 'data:image/jpeg;base64,' + Buffer.from('JPEGBYTES').toString('base64');
const AUD = 'data:audio/webm;codecs=opus;base64,' + Buffer.from('0123456789abcdef').toString('base64');

test('what becomes an address, and what is left as it was', () => {
  const u = lightPostMedia('p1', 'i0', PNG, true)!;
  assert.match(u, /^\/api\/media\/post\/p1\/i0\?v=[a-z0-9]+$/);
  assert.equal(u, lightPostMedia('p1', 'i0', PNG, true), 'the same content, the same address');
  assert.notEqual(u, lightPostMedia('p1', 'i0', JPG, true));
  assert.match(lightPostMedia('p1', 'a', AUD, true)!, /\/api\/media\/post\/p1\/a\?v=/);
  assert.equal(lightPostMedia('p1', 'i0', PNG, false), PNG, 'a post that is not public keeps its picture inline');
  assert.equal(lightPostMedia('p1', 'i0', 'https://x.test/a.jpg', true), 'https://x.test/a.jpg', 'a link stays a link');
  assert.equal(lightPostMedia('p1', 'i0', 'data:image/svg+xml;base64,AAAA', true), 'data:image/svg+xml;base64,AAAA', 'no SVG is served');
  assert.equal(lightPostMedia('p1', 'a', PNG, true), PNG, 'a picture is not a recording');
  assert.equal(lightPostMedia('p1', 'i0', null, true), null);
  assert.match(lightStoryImage('s1', JPG)!, /^\/api\/media\/story\/s1\?v=/);
  assert.deepEqual(decodeMedia(AUD)!.type, 'audio/webm');
  assert.equal(decodeMedia('data:text/html;base64,AAAA'), null);
  assert.ok(lightPostMedia('p1', 'i0', PNG, true)!.length < 80, 'short');
  assert.equal(mediaVersion(PNG).length > 0, true);
});

function server(src: MediaSource) {
  const app = express(); app.use('/api/media', createMediaRouter(src));
  return new Promise<{ url: string; close: () => void }>(r => { const s = app.listen(0, () => r({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, close: () => s.close() })); });
}

test('the route: the picture itself with the right type and a long life; ranges for sound; only what the feed shows anyone', async () => {
  const posts: Record<string, any> = {
    pub: { image_url: PNG, image_urls: JSON.stringify([PNG, JPG]), audio_url: AUD, visibility: 'public', hidden: false, deleted_at: null },
    fr: { image_url: PNG, image_urls: null, audio_url: null, visibility: 'friends_only', hidden: false, deleted_at: null },
    hid: { image_url: PNG, image_urls: null, audio_url: null, visibility: 'public', hidden: true, deleted_at: null },
  };
  const src: MediaSource = {
    post: async id => posts[id] ?? null,
    story: async id => (id === 's1' ? { image_url: JPG, expires_at: Date.now() + 60_000 } : id === 'old' ? { image_url: JPG, expires_at: Date.now() - 1 } : null),
  };
  const s = await server(src);
  try {
    const v = mediaVersion(PNG);
    let r = await fetch(`${s.url}/api/media/post/pub/i0?v=${v}`);
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
    assert.match(r.headers.get('cache-control')!, /immutable/);
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'PNGBYTES-1234567890');
    r = await fetch(`${s.url}/api/media/post/pub/i1`);
    assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.doesNotMatch(r.headers.get('cache-control')!, /immutable/, 'no fingerprint, no long life');
    assert.equal((await fetch(`${s.url}/api/media/post/pub/i2`)).status, 404);
    r = await fetch(`${s.url}/api/media/post/pub/a`, { headers: { Range: 'bytes=4-9' } });
    assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 4-9/16');
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), '456789');
    assert.equal((await fetch(`${s.url}/api/media/post/pub/a`, { headers: { Range: 'bytes=99-' } })).status, 416);
    assert.equal((await fetch(`${s.url}/api/media/post/fr/i0`)).status, 404, 'friends only');
    assert.equal((await fetch(`${s.url}/api/media/post/hid/i0`)).status, 404, 'hidden');
    assert.equal((await fetch(`${s.url}/api/media/post/nope/i0`)).status, 404);
    assert.equal((await fetch(`${s.url}/api/media/post/pub/x9`)).status, 404, 'a bad slot');
    assert.equal((await fetch(`${s.url}/api/media/story/s1`)).status, 200);
    assert.equal((await fetch(`${s.url}/api/media/story/old`)).status, 404, 'an expired story');
    assert.match((await fetch(`${s.url}/api/media/story/s1`)).headers.get('content-security-policy')!, /sandbox/);
  } finally { s.close(); }
});
