/** npx tsx --test src/lib/adpcm.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { encodeChunk, decodeChunk, newState, CHUNK, CHUNK_BYTES } from './adpcm.js';

const tone = (n0: number, freq: number, amp: number): Float32Array => Float32Array.from({ length: CHUNK }, (_, i) => amp * Math.sin((2 * Math.PI * freq * (n0 + i)) / 16000));

test('a voice-like tone survives: the packet is small, and what comes out is close to what went in', () => {
  const st = newState();
  let sig = 0, err = 0;
  for (let c = 0; c < 20; c++) {
    const x = tone(c * CHUNK, 300 + c * 20, 0.5);
    const pkt = encodeChunk(x, st);
    assert.equal(pkt.length, CHUNK_BYTES);
    const y = decodeChunk(pkt)!;
    for (let i = 0; i < CHUNK; i++) { sig += x[i]! ** 2; err += (x[i]! - y[i]!) ** 2; }
  }
  const snr = 10 * Math.log10(sig / err);
  assert.ok(snr > 18, `signal-to-noise ${snr.toFixed(1)} dB`);
});

test('a lost chunk costs only itself: the next one decodes on its own', () => {
  const st = newState();
  const chunks = Array.from({ length: 6 }, (_, c) => encodeChunk(tone(c * CHUNK, 440, 0.4), st));
  const y = decodeChunk(chunks[4]!)!; // chunks 0–3 never arrived
  let err = 0, sig = 0;
  const x = tone(4 * CHUNK, 440, 0.4);
  for (let i = 0; i < CHUNK; i++) { sig += x[i]! ** 2; err += (x[i]! - y[i]!) ** 2; }
  assert.ok(10 * Math.log10(sig / err) > 12);
  assert.equal(decodeChunk(new Uint8Array(10)), null, 'not ours');
});

test('silence stays silent', () => {
  const y = decodeChunk(encodeChunk(new Float32Array(CHUNK), newState()))!;
  assert.ok(Math.max(...y.map(Math.abs)) < 0.01);
});
