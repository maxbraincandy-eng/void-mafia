/**
 * გამოიცანი მოთამაშე — the rules, and nothing else: the host's settings, the points, the names and the teams.
 *
 * Played as Alias is: two teams; on a team's turn one of them (the describer, in turn) sees a name from the community's
 * list and explains it out loud in the room's voice, and the team shouts. The describer marks each name: ✓ guessed
 * (+1) or → skipped (−1, if the host said so; never below nothing). When the time runs out the last name is for
 * everybody: the describer says which team got it.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */
export const ENGINE = 2;
export const DEFAULT_SETTINGS = { target: 20, turn: 60, source: 'all', lastName: true, skipPenalty: true };
const pick = (v, allowed, d) => allowed.includes(v) ? v : d;
export function cleanSettings(input, base = DEFAULT_SETTINGS) {
    const i = (input && typeof input === 'object' ? input : {});
    const has = (k) => Object.prototype.hasOwnProperty.call(i, k);
    return {
        target: pick(has('target') ? i.target : base.target, [15, 20, 30], base.target),
        turn: pick(has('turn') ? i.turn : base.turn, [45, 60, 90], base.turn),
        source: pick(has('source') ? i.source : base.source, ['all', 'famous', 'room'], base.source),
        lastName: has('lastName') ? i.lastName === true : base.lastName,
        skipPenalty: has('skipPenalty') ? i.skipPenalty === true : base.skipPenalty,
    };
}
/** The strongest on the list, for "the famous": a strength of this or more. */
export const FAMOUS_FROM = 7;
/** A name's letters and digits, lowercased. */
export function letters(s) {
    return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
/** A mark of a name: +1 guessed; a skip −1 if the host said so (the score never below nothing). */
export function applyMark(score, got, skipPenalty) {
    if (got)
        return score + 1;
    return skipPenalty ? Math.max(0, score - 1) : score;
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