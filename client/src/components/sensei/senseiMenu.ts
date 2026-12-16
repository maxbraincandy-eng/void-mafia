/**
 * სენსეის კუჭები — the menu of levels, as arithmetic.
 *
 * Which levels may be picked, which are finished, which are still locked, and what is remembered about
 * each: all of it is read from the save and nothing else, so it can be tested without a screen. A level
 * is open when the one before it has been finished (finishing one opens the next, see `applyResult`),
 * and a level that has been finished can always be played again.
 */

import { TOTAL_LEVELS, TOTAL_WORLDS, STAGE_COUNT, WORLD_COUNT, LEVEL_COUNT, BOSS_OF_WORLD, levelAt, levelId, levelIndex } from './senseiLevels.js';
import type { Save, LevelRecord } from './senseiSave.js';
import type { BossId } from './senseiTypes.js';

export type StageStatus = 'locked' | 'open' | 'done';

export interface StageInfo {
  index: number; world: number; stage: number; id: string;
  status: StageStatus;
  /** The boss at the end of it, if it is a boss's. */
  boss: BossId | null;
  /** One of the bright worlds after the story. */
  bonus: boolean;
  /** What is remembered about it: the best of each, or nothing. */
  record: LevelRecord | null;
}

export interface WorldInfo { world: number; bonus: boolean; stages: StageInfo[]; done: number; playable: number }

export const isLevel = (index: number): boolean => Number.isInteger(index) && index >= 0 && index < TOTAL_LEVELS;

/** May this one be played? Everything up to the furthest that is open, and anything that has been finished. */
export function canPlay(save: Save, index: number): boolean {
  if (!isLevel(index)) return false;
  // Every level is open to pick: progress lives in this browser only, and somebody who had finished the story on another
  // device (or after the storage was cleared) must not meet a wall of locks. The ✓ marks still show what was finished here.
  void save;
  return true;
}

export function stageStatus(save: Save, index: number): StageStatus {
  if (!isLevel(index)) return 'locked';
  const { world, stage } = levelAt(index);
  if (save.records[levelId(world, stage)]) return 'done';
  return canPlay(save, index) ? 'open' : 'locked';
}

export function stageInfo(save: Save, index: number): StageInfo {
  const { world, stage } = levelAt(index);
  return {
    index, world, stage, id: levelId(world, stage), status: stageStatus(save, index),
    boss: stage === STAGE_COUNT ? BOSS_OF_WORLD[world] ?? null : null,
    bonus: world > WORLD_COUNT,
    record: save.records[levelId(world, stage)] ?? null,
  };
}

/** Every world with its three stages, in the order they are played. */
export function levelMenu(save: Save): WorldInfo[] {
  const out: WorldInfo[] = [];
  for (let w = 1; w <= TOTAL_WORLDS; w++) {
    const stages = Array.from({ length: STAGE_COUNT }, (_, s) => stageInfo(save, levelIndex(w, s + 1)));
    out.push({ world: w, bonus: w > WORLD_COUNT, stages, done: stages.filter(x => x.status === 'done').length, playable: stages.filter(x => x.status !== 'locked').length });
  }
  return out;
}

/** Where "continue" goes: the furthest level that is open (and, once all are, the last). */
export function continueIndex(save: Save): number {
  return Math.max(0, Math.min(TOTAL_LEVELS - 1, save.unlocked));
}

/** Has it been finished before — so that playing it now is playing it again? */
export const isReplay = (save: Save, index: number): boolean => stageStatus(save, index) === 'done';

/** The one that follows, or null after the last of all. */
export const nextIndex = (index: number): number | null => (isLevel(index) && index + 1 < TOTAL_LEVELS ? index + 1 : null);

/** The story's ending belongs to the first time its last boss falls; played again, the door simply leads on. */
export const showsEnding = (index: number, finishedBefore: boolean): boolean => index === LEVEL_COUNT - 1 && !finishedBefore;

/** How many are finished, of how many there are. */
export function progress(save: Save): { done: number; total: number; storyDone: boolean; bonusOpen: boolean } {
  let done = 0;
  for (let i = 0; i < TOTAL_LEVELS; i++) if (stageStatus(save, i) === 'done') done++;
  return { done, total: TOTAL_LEVELS, storyDone: stageStatus(save, LEVEL_COUNT - 1) === 'done', bonusOpen: stageStatus(save, LEVEL_COUNT - 1) === 'done' };
}
