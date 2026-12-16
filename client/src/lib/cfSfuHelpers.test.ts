/** npx tsx --test src/lib/cfSfuHelpers.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { planPulls, tuneOpusSdp, speakingFromLevels } from './cfSfuHelpers.js';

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
  assert.match(r, /a=fmtp:111 minptime=10;useinbandfec=1;stereo=0;sprop-stereo=0;usedtx=1;maxaveragebitrate=24000\r\n/);
  const b = tuneOpusSdp('m=audio 9 X 111\r\na=rtpmap:111 opus/48000/2\r\na=sendonly\r\n');
  assert.match(b, /a=rtpmap:111 opus\/48000\/2\r\na=fmtp:111 stereo=0;.*maxaveragebitrate=28000\r\na=sendonly/);
  assert.equal(tuneOpusSdp('v=0\r\n'), 'v=0\r\n');
});

test('speakingFromLevels keeps the loudest few above the threshold', () => {
  const s = speakingFromLevels([{ identity: 'a', level: 0.5 }, { identity: 'b', level: 0.01 }, { identity: 'c', level: 0.3 }, { identity: 'd', level: 0.1 }], 0.02, 2);
  assert.deepEqual([...s].sort(), ['a', 'c']);
});
