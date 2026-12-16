/**
 * სენსეის კუჭები — what is remembered between visits: how far he has got, how much he has eaten, the
 * best of each level, and which achievements are his. It lives in the browser and nowhere else, and
 * a browser that will not keep it (a private window, a full disk) simply plays without it.
 */

import { ACHIEVEMENTS } from './senseiText.js';
import { LEVEL_COUNT, TOTAL_LEVELS, TOTAL_WORLDS, levelAt, levelId } from './senseiLevels.js';
import type { BossId } from './senseiTypes.js';

export interface LevelRecord { kuchebi: number; gold: number; secrets: number; time: number; capKept: boolean }

export interface Save {
  v: 1;
  /** The furthest level that may be played: 0 is only the first, 14 the last of the story, 20 the last of the bright worlds after it. */
  unlocked: number;
  /** Every კუჭი eaten, ever (the abilities come from this). */
  total: number;
  /** Every medal taken as Yavela, ever: a level played by two. The abilities come from this and the kuchebi together. */
  medals: number;
  /** Levels finished with somebody else. */
  together: number;
  deaths: number;
  capsLost: number;
  gold: number;
  secrets: number;
  thiefCaught: boolean;
  hatlessFlag: boolean;
  capTaps: number;
  konami: boolean;
  bosses: BossId[];
  legendary: boolean;
  records: Record<string, LevelRecord>;
  achievements: string[];
  seenOpening: boolean;
  seenWorlds: number[];
  /** null: do what the app's own sound setting says. */
  sound: boolean | null;
  music: boolean | null;
}

const KEY = 'sensei.save.v1';

export function freshSave(): Save {
  return {
    v: 1, unlocked: 0, total: 0, medals: 0, together: 0, deaths: 0, capsLost: 0, gold: 0, secrets: 0, thiefCaught: false, hatlessFlag: false, capTaps: 0, konami: false,
    bosses: [], legendary: false, records: {}, achievements: [], seenOpening: false, seenWorlds: [], sound: null, music: null,
  };
}

const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const bool = (v: unknown) => v === true;

/** Read what was stored, believing none of it more than it can be checked. */
export function parseSave(raw: string | null): Save {
  const s = freshSave();
  if (!raw) return s;
  let o: Record<string, unknown>;
  try { o = JSON.parse(raw) as Record<string, unknown>; } catch { return s; }
  if (!o || typeof o !== 'object' || o.v !== 1) return s;
  s.unlocked = Math.min(TOTAL_LEVELS - 1, num(o.unlocked, 99));
  s.total = num(o.total); s.medals = num(o.medals); s.together = num(o.together); s.deaths = num(o.deaths); s.capsLost = num(o.capsLost); s.gold = num(o.gold); s.secrets = num(o.secrets); s.capTaps = num(o.capTaps);
  s.thiefCaught = bool(o.thiefCaught); s.hatlessFlag = bool(o.hatlessFlag); s.konami = bool(o.konami); s.legendary = bool(o.legendary); s.seenOpening = bool(o.seenOpening);
  s.bosses = Array.isArray(o.bosses) ? (o.bosses as unknown[]).filter((b): b is BossId => b === 'soup' || b === 'guardian' || b === 'dough' || b === 'chef' || b === 'naz') : [];
  const known = new Set(ACHIEVEMENTS.map(a => a.id));
  s.achievements = Array.isArray(o.achievements) ? (o.achievements as unknown[]).filter((a): a is string => typeof a === 'string' && known.has(a)) : [];
  s.seenWorlds = Array.isArray(o.seenWorlds) ? (o.seenWorlds as unknown[]).filter((w): w is number => typeof w === 'number' && w >= 1 && w <= TOTAL_WORLDS) : [];
  s.sound = typeof o.sound === 'boolean' ? o.sound : null;
  s.music = typeof o.music === 'boolean' ? o.music : null;
  if (o.records && typeof o.records === 'object') {
    for (const [id, r] of Object.entries(o.records as Record<string, Record<string, unknown>>)) {
      const m = /^([1-7])-([1-3])$/.exec(id);
      if (!m || !r || typeof r !== 'object') continue;
      s.records[id] = { kuchebi: num(r.kuchebi), gold: num(r.gold), secrets: num(r.secrets), time: num(r.time, 1e6), capKept: bool(r.capKept) };
    }
  }
  // somebody who finished the story before the bright worlds existed has earned them: the way is open
  if (s.records[levelId(5, 3)] && s.unlocked < LEVEL_COUNT) s.unlocked = LEVEL_COUNT;
  return s;
}

export function loadSave(): Save {
  try { return parseSave(localStorage.getItem(KEY)); } catch { return freshSave(); }
}

export function storeSave(s: Save): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* it cannot be kept; the game goes on */ }
}

export function clearSave(): Save {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
  return freshSave();
}

export interface Result {
  kuchebi: number; gold: number; secrets: number; time: number; capKept: boolean; boss: BossId | null; legendary: boolean;
  /** Medals taken as Yavela in a level played by two (the kuchebi are then none), and whether it was one. */
  medals?: number; together?: boolean;
}

/** A level has been finished: put what happened in the book, and open the next one. */
export function applyResult(s: Save, index: number, r: Result): void {
  const { world, stage } = levelAt(index);
  const id = levelId(world, stage);
  const old = s.records[id];
  // A level played again counts only what is more than the best of it: the same kuchebi are not eaten twice for the abilities and the medals.
  s.total += old ? Math.max(0, r.kuchebi - old.kuchebi) : r.kuchebi;
  s.medals += r.medals ?? 0;
  if (r.together) s.together += 1;
  s.unlocked = Math.max(s.unlocked, Math.min(TOTAL_LEVELS - 1, index + 1));
  s.records[id] = {
    kuchebi: Math.max(old?.kuchebi ?? 0, r.kuchebi), gold: Math.max(old?.gold ?? 0, r.gold), secrets: Math.max(old?.secrets ?? 0, r.secrets),
    time: old && old.time > 0 ? Math.min(old.time, Math.round(r.time)) : Math.round(r.time), capKept: (old?.capKept ?? false) || r.capKept,
  };
  if (r.boss && !s.bosses.includes(r.boss)) s.bosses.push(r.boss);
  if (r.legendary) s.legendary = true;
}

/** What he has earned, given everything so far — `live` is for what has happened in the level now running and is not yet in the book. */
export function earned(s: Save, live: { kuchebi?: number } = {}): string[] {
  const total = s.total + (live.kuchebi ?? 0);
  const rec = Object.values(s.records);
  const has: Record<string, boolean> = {
    first: total >= 1,
    eat100: total >= 100,
    eat500: total >= 500,
    eat1500: total >= 1500,
    capkeeper: rec.some(r => r.capKept),
    hatless: s.hatlessFlag,
    thief: s.thiefCaught,
    secret: s.secrets >= 1,
    gold: s.gold >= 1,
    gold5: s.gold >= 5,
    world1: !!s.records['1-3'],
    soup: s.bosses.includes('soup'),
    guardian: s.bosses.includes('guardian'),
    dough: s.bosses.includes('dough'),
    chef: s.bosses.includes('chef') && s.legendary,
    wolf: s.bosses.includes('naz'),
    bonus: [6, 7].every(w => [1, 2, 3].every(st => !!s.records[levelId(w, st)])),
    die10: s.deaths >= 10,
    cap5: s.capTaps >= 5,
    konami: s.konami,
    abilities: total + s.medals >= 170,
    together: s.together >= 1,
  };
  return ACHIEVEMENTS.filter(a => has[a.id]).map(a => a.id);
}

/** Add what is newly earned to his achievements, and say which those are. */
export function grant(s: Save, live: { kuchebi?: number } = {}): string[] {
  const fresh = earned(s, live).filter(id => !s.achievements.includes(id));
  s.achievements.push(...fresh);
  return fresh;
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
