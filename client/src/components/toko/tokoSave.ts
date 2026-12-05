/**
 * თოკო და ქაშაყუნები — what is remembered between visits: the best day, how many fish of each kind he
 * has landed, what has come up on the hook that was not a fish, and which achievements are his. It lives
 * in the browser and nowhere else; a browser that will not keep it (a private window, a full disk)
 * simply plays without it.
 */

import { ACHIEVEMENTS } from './tokoText.js';
import { FISH_IDS, JUNK_IDS, type FishId, type JunkId } from './tokoTypes.js';

export interface Save {
  v: 1;
  /** The best score of a day. */
  best: number;
  /** The longest run of fish in a row. */
  bestCombo: number;
  /** Fish landed, ever. */
  total: number;
  /** Days spent at the pond. */
  sessions: number;
  /** Fish landed without leaving the zone (nearly). */
  perfects: number;
  caught: Record<FishId, number>;
  junk: Record<JunkId, number>;
  achievements: string[];
  seenHelp: boolean;
  /** null: do what the app's own sound setting says. */
  sound: boolean | null;
  music: boolean | null;
}

const KEY = 'toko.save.v1';

const zeros = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map(k => [k, 0])) as Record<K, number>;

export function freshSave(): Save {
  return {
    v: 1, best: 0, bestCombo: 0, total: 0, sessions: 0, perfects: 0, caught: zeros(FISH_IDS), junk: zeros(JUNK_IDS),
    achievements: [], seenHelp: false, sound: null, music: null,
  };
}

const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Read what was stored, believing none of it more than it can be checked. */
export function parseSave(raw: string | null): Save {
  const s = freshSave();
  if (!raw) return s;
  let o: Record<string, unknown>;
  try { o = JSON.parse(raw) as Record<string, unknown>; } catch { return s; }
  if (!o || typeof o !== 'object' || o.v !== 1) return s;
  s.best = num(o.best); s.bestCombo = num(o.bestCombo, 9999); s.sessions = num(o.sessions); s.perfects = num(o.perfects);
  const c = (o.caught && typeof o.caught === 'object' ? o.caught : {}) as Record<string, unknown>;
  const j = (o.junk && typeof o.junk === 'object' ? o.junk : {}) as Record<string, unknown>;
  for (const id of FISH_IDS) s.caught[id] = num(c[id]);
  for (const id of JUNK_IDS) s.junk[id] = num(j[id]);
  s.total = FISH_IDS.reduce((n, id) => n + s.caught[id], 0);
  const known = new Set(ACHIEVEMENTS.map(a => a.id));
  s.achievements = Array.isArray(o.achievements) ? (o.achievements as unknown[]).filter((a): a is string => typeof a === 'string' && known.has(a)) : [];
  s.seenHelp = o.seenHelp === true;
  s.sound = typeof o.sound === 'boolean' ? o.sound : null;
  s.music = typeof o.music === 'boolean' ? o.music : null;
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

/** What a day came to. */
export interface Run {
  score: number;
  caught: Partial<Record<FishId, number>>;
  junk: Partial<Record<JunkId, number>>;
  bestCombo: number;
  perfects: number;
}

/** A day is over: put it in the book. */
export function applyRun(s: Save, r: Run): void {
  s.sessions += 1;
  s.best = Math.max(s.best, r.score);
  s.bestCombo = Math.max(s.bestCombo, r.bestCombo);
  s.perfects += r.perfects;
  for (const id of FISH_IDS) { s.caught[id] += r.caught[id] ?? 0; s.total += r.caught[id] ?? 0; }
  for (const id of JUNK_IDS) s.junk[id] += r.junk[id] ?? 0;
}

/**
 * What he has earned, given everything so far. `live` is the day that is still going and is not yet in
 * the book, so that an achievement is given the moment it is earned and not at the end of the day.
 */
export function earned(s: Save, live: Partial<Run> & { combo?: number } = {}): string[] {
  const caught = (id: FishId) => s.caught[id] + (live.caught?.[id] ?? 0);
  const total = FISH_IDS.reduce((n, id) => n + caught(id), 0);
  const combo = Math.max(s.bestCombo, live.bestCombo ?? 0, live.combo ?? 0);
  const has: Record<string, boolean> = {
    first: total >= 1,
    ten: total >= 10,
    hundred: total >= 100,
    golden: caught('golden') >= 1,
    combo5: combo >= 5,
    combo10: combo >= 10,
    perfect: s.perfects + (live.perfects ?? 0) >= 1,
    shoe: s.junk.shoe + (live.junk?.shoe ?? 0) >= 1,
    score500: Math.max(s.best, live.score ?? 0) >= 500,
    allfish: FISH_IDS.every(id => caught(id) >= 1),
  };
  return ACHIEVEMENTS.filter(a => has[a.id]).map(a => a.id);
}

/** Add what is newly earned to his achievements, and say which those are. */
export function grant(s: Save, live: Partial<Run> & { combo?: number } = {}): string[] {
  const fresh = earned(s, live).filter(id => !s.achievements.includes(id));
  s.achievements.push(...fresh);
  return fresh;
}
