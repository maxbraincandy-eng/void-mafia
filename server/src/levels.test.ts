/** Level coins and XP: the rules that need no database, and the sweep that keeps XP written in one place. */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { FIRST_REWARD_LEVEL, LEVEL_REWARD_COINS, LEVEL_THRESHOLDS, MAX_LEVEL, MAX_LEVEL_COINS, getLevel, rewardLevels } from './services/levels.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const client = (rel: string) => readFileSync(path.join(here, '..', '..', 'client', 'src', rel), 'utf8');

test('levels 8 and up pay, each once; below 8 nothing', () => {
  assert.deepEqual(rewardLevels(1, 7), []);
  assert.deepEqual(rewardLevels(7, 8), [8]);
  assert.deepEqual(rewardLevels(1, 10), [8, 9, 10]);
  assert.deepEqual(rewardLevels(20, 20), []);
  assert.deepEqual(rewardLevels(20, 12), [], 'XP taken away and regained pays nothing again');
  assert.deepEqual(rewardLevels(20, 22), [21, 22]);
  assert.deepEqual(rewardLevels(99, 140), [100], 'nothing past the last level');
  assert.equal(MAX_LEVEL_COINS, 9300);
  assert.equal(getLevel(LEVEL_THRESHOLDS[7]! - 1), 7);
  assert.equal(getLevel(LEVEL_THRESHOLDS[7]!), 8);
});

test('the client keeps the same curve and the same two numbers', () => {
  const block = /LEVEL_THRESHOLDS: readonly number\[\] = \[([\s\S]*?)\];/.exec(client('lib/level.ts'))![1]!;
  const theirs = block.replace(/\/\/.*$/gm, '').split(',').map(s => s.trim()).filter(Boolean).map(Number);
  assert.deepEqual(theirs, [...LEVEL_THRESHOLDS]);
  assert.equal(theirs.length, MAX_LEVEL);
  const reward = client('lib/levelReward.ts');
  assert.match(reward, new RegExp(`FIRST_REWARD_LEVEL = ${FIRST_REWARD_LEVEL};`));
  assert.match(reward, new RegExp(`LEVEL_REWARD_COINS = ${LEVEL_REWARD_COINS};`));
});

test('players.xp and players.level are written by xpCore.ts and nothing else', () => {
  const files = (dir = ''): string[] => readdirSync(path.join(here, dir), { withFileTypes: true }).flatMap(e => {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? files(rel) : rel.endsWith('.ts') && !rel.endsWith('.test.ts') ? [rel] : [];
  });
  const bad = files().filter(f => f !== 'services/xpCore.ts'
    && /UPDATE\s+players\b[^`]*?\bSET\b[^`]*?(?<![a-z_])(xp|level)\s*=/.test(readFileSync(path.join(here, f), 'utf8')));
  assert.deepEqual(bad, []);
});

test('a run the phone reports: one at a time, once, and not before it could have been played', async () => {
  const G = await import('./services/gameXp.js');
  G._resetRuns();
  const t = 1_000_000;
  assert.equal(G.startRun('u', 'no_such_game', t), null);
  assert.equal(G.startRun('u', 'toString', t), null);
  const quick = G.startRun('u', 'sensei', t)!;
  assert.equal(G.closeRun('u', quick, true, t + G.SOLO_RULES.sensei!.minMs - 1), null, 'too soon');
  assert.equal(G.closeRun('u', quick, true, t + 999_999), null, 'and it is closed: no second try');
  const run = G.startRun('u', 'sensei', t)!;
  assert.equal(G.closeRun('somebody', run, true, t + 60_000), null, 'another account');
  assert.deepEqual(G.closeRun('u', run, true, t + 60_000), { userId: 'u', game: 'sensei', outcome: 'win', ref: `run:${run}`, now: t + 60_000 });
  assert.equal(G.closeRun('u', run, true, t + 60_000), null, 'once per run');
  const first = G.startRun('u', 'sensei', t)!;
  const second = G.startRun('u', 'noir', t)!;
  assert.equal(G.closeRun('u', first, true, t + 600_000), null, 'two games cannot be timed at once');
  assert.ok(G.closeRun('u', second, true, t + 600_000));
  const exam = G.startRun('u', 'philotest', t)!;
  assert.equal(G.closeRun('u', exam, true, t + 600_000)!.outcome, 'played', 'a test cannot be won');
  assert.equal(G.RUN_XP_DAILY_CAP, null, 'no daily cap');
});
