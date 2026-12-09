/**
 * გამოიცანი მოთამაშე — the rules, and nothing else: the host's settings, what a clue may be, when a guess is right, and
 * what it is worth.
 *
 * Two teams. On a team's turn one of them (the describer, in turn) sees a name from the community's list and gets their
 * team to say it: with a clue of two words (or one word, or only emoji), or by talking in the room's voice. A name
 * guessed on the first clue is worth 3, on the second 2, on the third 1 (talking: 1 each). A name given up on goes to the
 * other team for a moment: one guess each, and a right one steals a point.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */

export const ENGINE = 1;

export type GuessMode = 'words2' | 'words1' | 'emoji' | 'voice';
export type GuessSource = 'all' | 'famous' | 'room';

export interface GuessSettings {
  mode: GuessMode;
  /** Points to win. */
  target: 15 | 20 | 30;
  /** Seconds a turn lasts. */
  turn: 45 | 60 | 90;
  /** Whose names come up: the whole list, only the strongest ("the famous"), or the list and the people in the room. */
  source: GuessSource;
  /** Whether the other team may steal a name given up on. */
  steal: boolean;
  /** Whether giving up on a name costs a point. */
  skipPenalty: boolean;
}

export const DEFAULT_SETTINGS: GuessSettings = { mode: 'words2', target: 20, turn: 60, source: 'all', steal: true, skipPenalty: false };

const pick = <T>(v: unknown, allowed: readonly T[], d: T): T => (allowed as readonly unknown[]).includes(v) ? v as T : d;
export function cleanSettings(input: unknown, base: GuessSettings = DEFAULT_SETTINGS): GuessSettings {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(i, k);
  return {
    mode: pick(has('mode') ? i.mode : base.mode, ['words2', 'words1', 'emoji', 'voice'] as const, base.mode),
    target: pick(has('target') ? i.target : base.target, [15, 20, 30] as const, base.target),
    turn: pick(has('turn') ? i.turn : base.turn, [45, 60, 90] as const, base.turn),
    source: pick(has('source') ? i.source : base.source, ['all', 'famous', 'room'] as const, base.source),
    steal: has('steal') ? i.steal === true : base.steal,
    skipPenalty: has('skipPenalty') ? i.skipPenalty === true : base.skipPenalty,
  };
}

/** The strongest on the list, for "the famous": a strength of this or more. */
export const FAMOUS_FROM = 7;
/** At most this many clues for one name. */
export const MAX_CLUES = 3;
/** After the last clue, this many wrong guesses and the name is given up on. */
export const WRONG_AFTER_LAST = 3;

/** A name's letters and digits, lowercased: how a guess and a clue are compared with it. */
export function letters(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** The parts of a name worth hiding: each word of three letters or more, and the whole of it. */
function nameParts(name: string): string[] {
  const words = name.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3);
  const whole = letters(name);
  return [...new Set([...words, ...(whole.length >= 3 ? [whole] : [])])];
}

/** Whether a clue may be given for this name in this mode; and the clue, tidied. */
export function checkClue(raw: unknown, name: string, mode: GuessMode): { ok: true; clue: string } | { ok: false; error: string } {
  if (mode === 'voice') return { ok: false, error: 'ამ რეჟიმში ხმით ხსნი.' };
  const clue = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!clue) return { ok: false, error: 'მინიშნება ცარიელია.' };
  if (mode === 'emoji') {
    if (/[\p{L}\p{N}]/u.test(clue)) return { ok: false, error: 'მხოლოდ ემოჯი — ასოები და ციფრები არა.' };
    return { ok: true, clue };
  }
  const words = clue.split(' ').filter(Boolean);
  const max = mode === 'words1' ? 1 : 2;
  if (words.length > max) return { ok: false, error: max === 1 ? 'მხოლოდ ერთი სიტყვა.' : 'მაქსიმუმ ორი სიტყვა.' };
  const flat = letters(clue);
  if (nameParts(name).some(p => flat.includes(p))) return { ok: false, error: 'სახელი (ან მისი ნაწილი) არ შეიძლება!' };
  return { ok: true, clue };
}

/** Whether a guess is the name: exactly, or the same letters and digits (an emoji, a dash or a capital do not matter). */
export function isRight(guess: unknown, name: string): boolean {
  const g = String(guess ?? '').trim();
  if (!g) return false;
  if (g.normalize('NFC') === name.normalize('NFC')) return true;
  const a = letters(g), b = letters(name);
  return a.length > 0 && a === b;
}

/** What a name is worth when guessed after `clues` clues (talking: always 1). */
export function pointsFor(mode: GuessMode, clues: number): number {
  if (mode === 'voice') return 1;
  return Math.max(1, 4 - Math.max(1, clues));
}

/** The names a match draws from. */
export function namesFor(pool: Array<{ name: string; strength: number }>, source: GuessSource, roomNames: string[]): string[] {
  const base = source === 'famous' ? pool.filter(e => e.strength >= FAMOUS_FROM) : pool;
  const out = base.map(e => e.name);
  if (source === 'room') for (const n of roomNames) if (!out.some(x => letters(x) === letters(n))) out.push(n);
  return [...new Set(out)];
}

/** Two teams from the people in the room: as they chose, the rest filled in to even them out. */
export function balanceTeams(ids: string[], chosen: Record<string, 'red' | 'blue' | undefined>, shuffle: <T>(a: T[]) => T[]): Record<string, 'red' | 'blue'> {
  const out: Record<string, 'red' | 'blue'> = {};
  const free: string[] = [];
  for (const id of ids) { const c = chosen[id]; if (c) out[id] = c; else free.push(id); }
  for (const id of shuffle(free)) {
    const red = Object.values(out).filter(t => t === 'red').length, blue = Object.values(out).filter(t => t === 'blue').length;
    out[id] = red <= blue ? 'red' : 'blue';
  }
  return out;
}
