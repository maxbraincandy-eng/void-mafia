/** A watched video is not muted by the iPhone's silent switch; idle sounds still mix with other apps. */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';

const src = (p: string) => readFileSync(new URL(`../../client/src/${p}`, import.meta.url), 'utf8');

test('a video heard holds the playback session, and idle sounds stand down meanwhile', () => {
  const cap = src('lib/voiceCapture.ts');
  assert.match(cap, /function prepareAmbient\(\): void \{\s*if \(liveCaptures > 0 \|\| loudVideos > 0/);
  assert.match(cap, /export function holdPlayback/);
  for (const f of ['components/community/VideoEmbed.tsx', 'components/watchparty/SyncedPlayer.tsx']) assert.match(src(f), /holdPlayback\(\)/, f);
});
