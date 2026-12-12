import { test } from 'node:test';
import { strict as assert } from 'assert';
import { suspicionScore, checkQuickAct, maxBanSeconds, likeEscape, rankOf, type QuickAction } from './modQuickCore.js';

const base = { openReports24h: 0, distinctReporters24h: 0, warnMute7d: 0, accountAgeMs: 30 * 86_400_000 };

test('score: nothing means zero', () => assert.equal(suspicionScore(base), 0));
test('score: 3 per open report', () => assert.equal(suspicionScore({ ...base, openReports24h: 2, distinctReporters24h: 1 }), 6));
test('score: +2 per extra distinct reporter', () => {
  assert.equal(suspicionScore({ ...base, openReports24h: 3, distinctReporters24h: 3 }), 9 + 4);
});
test('score: +2 per warning/mute in 7 days', () => assert.equal(suspicionScore({ ...base, warnMute7d: 3 }), 6));
test('score: new account bonus needs a report', () => {
  assert.equal(suspicionScore({ ...base, accountAgeMs: 3_600_000 }), 0);
  assert.equal(suspicionScore({ ...base, accountAgeMs: 3_600_000, openReports24h: 1, distinctReporters24h: 1 }), 6);
  assert.equal(suspicionScore({ ...base, accountAgeMs: 25 * 3_600_000, openReports24h: 1, distinctReporters24h: 1 }), 3);
});
test('score: ranks a multi-reporter case above a single grudge', () => {
  const grudge = suspicionScore({ ...base, openReports24h: 3, distinctReporters24h: 1 });
  const crowd = suspicionScore({ ...base, openReports24h: 3, distinctReporters24h: 3 });
  assert.ok(crowd > grudge);
});
test('score: garbage inputs never go negative', () => {
  assert.equal(suspicionScore({ openReports24h: -5, distinctReporters24h: -1, warnMute7d: -2, accountAgeMs: 0 }), 0);
});

const run = (level: string | null, action: QuickAction, extra: any = {}) =>
  checkQuickAct({ viewerId: 'me', viewerIsModerator: level != null, viewerLevel: level, action, targetId: 't', targetLevel: null, minutes: 10, reportId: 'r', ...extra } as any);

test('matrix: a plain player can do nothing', () => {
  for (const a of ['warn', 'mute', 'unmute', 'kick', 'ban', 'resolve', 'assign'] as QuickAction[]) {
    assert.equal(run(null, a).ok, false, a);
  }
});
test('matrix: moderator may warn/mute/unmute/kick/assign but not ban/resolve', () => {
  for (const a of ['warn', 'mute', 'unmute', 'kick', 'assign'] as QuickAction[]) assert.equal(run('moderator', a).ok, true, a);
  assert.equal(run('moderator', 'ban', { minutes: 60 }).ok, false);
  assert.equal(run('moderator', 'resolve').ok, false);
});
test('matrix: senior may ban up to 24h and resolve', () => {
  assert.equal(run('senior_moderator', 'resolve').ok, true);
  assert.equal(run('senior_moderator', 'ban', { minutes: 1440 }).ok, true);
  assert.equal(run('senior_moderator', 'ban', { minutes: 1441 }).ok, false);
});
test('matrix: ban caps by level', () => {
  assert.equal(maxBanSeconds(0), 0);
  assert.equal(run('admin', 'ban', { minutes: 7 * 1440 }).ok, true);
  assert.equal(run('admin', 'ban', { minutes: 7 * 1440 + 1 }).ok, false);
  assert.equal(run('owner', 'ban', { minutes: 365 * 1440 }).ok, true);
});
test('matrix: moderator mute is capped at 24h', () => {
  assert.equal(run('moderator', 'mute', { minutes: 1440 }).ok, true);
  assert.equal(run('moderator', 'mute', { minutes: 1441 }).ok, false);
  assert.equal(run('admin', 'mute', { minutes: 1441 }).ok, true);
});
test('matrix: never on equal/higher level, never on self', () => {
  assert.equal(run('moderator', 'warn', { targetLevel: 'moderator' }).ok, false);
  assert.equal(run('moderator', 'warn', { targetLevel: 'admin' }).ok, false);
  assert.equal(run('admin', 'kick', { targetLevel: 'admin' }).ok, false);
  assert.equal(run('admin', 'ban', { targetLevel: 'senior_moderator', minutes: 60 }).ok, true);
  assert.equal(run('owner', 'ban', { targetLevel: 'owner', minutes: 60 }).ok, false);
  assert.equal(run('owner', 'warn', { targetId: 'me' }).ok, false);
});
test('matrix: a flagged non-moderator account with a level string is still rejected', () => {
  assert.equal(checkQuickAct({ viewerId: 'x', viewerIsModerator: false, viewerLevel: 'owner', action: 'warn', targetId: 't' }).ok, false);
});
test('matrix: bad durations and unknown actions', () => {
  assert.equal(run('owner', 'mute', { minutes: 0 }).ok, false);
  assert.equal(run('owner', 'mute', { minutes: 'abc' }).ok, false);
  assert.equal(run('owner', 'explode' as any).ok, false);
  assert.equal(run('owner', 'warn', { targetId: null }).ok, false);
});
test('matrix: mute returns seconds', () => {
  const r = run('moderator', 'mute', { minutes: 10 }); assert.ok(r.ok && r.seconds === 600);
});
test('rankOf / likeEscape', () => {
  assert.equal(rankOf(null), -1); assert.equal(rankOf('owner'), 3);
  assert.equal(likeEscape('a%b_c\\d'), 'a\\%b\\_c\\\\d');
});
