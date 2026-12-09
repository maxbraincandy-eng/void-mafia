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
export const DEFAULT_SETTINGS = { mode: 'words2', target: 20, turn: 60, source: 'all', steal: true, skipPenalty: false };
const pick = (v, allowed, d) => allowed.includes(v) ? v : d;
export function cleanSettings(input, base = DEFAULT_SETTINGS) {
    const i = (input && typeof input === 'object' ? input : {});
    const has = (k) => Object.prototype.hasOwnProperty.call(i, k);
    return {
        mode: pick(has('mode') ? i.mode : base.mode, ['words2', 'words1', 'emoji', 'voice'], base.mode),
        target: pick(has('target') ? i.target : base.target, [15, 20, 30], base.target),
        turn: pick(has('turn') ? i.turn : base.turn, [45, 60, 90], base.turn),
        source: pick(has('source') ? i.source : base.source, ['all', 'famous', 'room'], base.source),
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
export function letters(s) {
    return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
/** The parts of a name worth hiding: each word of three letters or more, and the whole of it. */
function nameParts(name) {
    const words = name.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3);
    const whole = letters(name);
    return [...new Set([...words, ...(whole.length >= 3 ? [whole] : [])])];
}
/** Whether a clue may be given for this name in this mode; and the clue, tidied. */
export function checkClue(raw, name, mode) {
    if (mode === 'voice')
        return { ok: false, error: 'ამ რეჟიმში ხმით ხსნი.' };
    const clue = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clue)
        return { ok: false, error: 'მინიშნება ცარიელია.' };
    if (mode === 'emoji') {
        if (/[\p{L}\p{N}]/u.test(clue))
            return { ok: false, error: 'მხოლოდ ემოჯი — ასოები და ციფრები არა.' };
        return { ok: true, clue };
    }
    const words = clue.split(' ').filter(Boolean);
    const max = mode === 'words1' ? 1 : 2;
    if (words.length > max)
        return { ok: false, error: max === 1 ? 'მხოლოდ ერთი სიტყვა.' : 'მაქსიმუმ ორი სიტყვა.' };
    const flat = letters(clue);
    if (nameParts(name).some(p => flat.includes(p)))
        return { ok: false, error: 'სახელი (ან მისი ნაწილი) არ შეიძლება!' };
    return { ok: true, clue };
}
/** Whether a guess is the name: exactly, or the same letters and digits (an emoji, a dash or a capital do not matter). */
export function isRight(guess, name) {
    const g = String(guess ?? '').trim();
    if (!g)
        return false;
    if (g.normalize('NFC') === name.normalize('NFC'))
        return true;
    const a = letters(g), b = letters(name);
    return a.length > 0 && a === b;
}
/** What a name is worth when guessed after `clues` clues (talking: always 1). */
export function pointsFor(mode, clues) {
    if (mode === 'voice')
        return 1;
    return Math.max(1, 4 - Math.max(1, clues));
}
/** The names a match draws from. */
export function namesFor(pool, source, roomNames) {
    const base = source === 'famous' ? pool.filter(e => e.strength >= FAMOUS_FROM) : pool;
    const out = base.map(e => e.name);
    if (source === 'room')
        for (const n of roomNames)
            if (!out.some(x => letters(x) === letters(n)))
                out.push(n);
    return [...new Set(out)];
}
/** Two teams from the people in the room: as they chose, the rest filled in to even them out. */
export function balanceTeams(ids, chosen, shuffle) {
    const out = {};
    const free = [];
    for (const id of ids) {
        const c = chosen[id];
        if (c)
            out[id] = c;
        else
            free.push(id);
    }
    for (const id of shuffle(free)) {
        const red = Object.values(out).filter(t => t === 'red').length, blue = Object.values(out).filter(t => t === 'blue').length;
        out[id] = red <= blue ? 'red' : 'blue';
    }
    return out;
}
//# sourceMappingURL=guessCore.js.map