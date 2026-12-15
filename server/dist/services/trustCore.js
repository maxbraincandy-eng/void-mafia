/**
 * ნდობა თუ ღალატი — the rules, and nothing else: who meets whom, what is in the pot, and what each pair takes home.
 *
 * Every round the room is paired off (an odd one out rests, in turn). Each pair has a pot. They talk, and then each
 * chooses in secret: 🤝 split or 🗡 steal.
 *   both split  → each takes half the pot
 *   one steals  → the thief takes the whole pot, the trusting one nothing
 *   both steal  → nobody takes anything
 * The pot grows from round to round, and the last round is worth double. Most points at the end wins.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */
export const ENGINE = 1;
export const DEFAULT_SETTINGS = { rounds: 7, talk: 30, reputation: true };
const pick = (v, allowed, d) => allowed.includes(v) ? v : d;
export function cleanSettings(input, base = DEFAULT_SETTINGS) {
    const i = (input && typeof input === 'object' ? input : {});
    const has = (k) => Object.prototype.hasOwnProperty.call(i, k);
    return {
        rounds: pick(has('rounds') ? i.rounds : base.rounds, [5, 7, 10], base.rounds),
        talk: pick(has('talk') ? i.talk : base.talk, [20, 30, 45], base.talk),
        reputation: has('reputation') ? i.reputation === true : base.reputation,
    };
}
/** The pot of a round (1-based): 4, 6, 8, … and the last round is worth double. */
export function potOf(round, rounds) {
    const base = 2 + 2 * round;
    return round === rounds ? base * 2 : base;
}
/** What a pair takes home. */
export function payoff(a, b, pot) {
    if (a === 'split' && b === 'split')
        return [pot / 2, pot / 2];
    if (a === 'steal' && b === 'split')
        return [pot, 0];
    if (a === 'split' && b === 'steal')
        return [0, pot];
    return [0, 0];
}
/**
 * The pairs of every round, by the circle method: in n−1 rounds (n even) everybody meets everybody once; then it goes
 * round again. With an odd number a "rest" seat is added, and whoever meets it rests that round.
 */
export function schedule(players, rounds) {
    const REST = '\u0000rest';
    const ring = players.length % 2 ? [...players, REST] : [...players];
    const n = ring.length;
    const out = [];
    if (n < 2)
        return Array.from({ length: rounds }, () => ({ pairs: [], rest: players[0] ?? null }));
    let arr = [...ring];
    for (let r = 0; r < rounds; r++) {
        const pairs = [];
        let rest = null;
        for (let i = 0; i < n / 2; i++) {
            const a = arr[i], b = arr[n - 1 - i];
            if (a === REST)
                rest = b;
            else if (b === REST)
                rest = a;
            else
                pairs.push([a, b]);
        }
        out.push({ pairs, rest });
        arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
    }
    return out;
}
export const emptyTally = () => ({ points: 0, splits: 0, steals: 0, betrayed: 0, betrayals: 0, rests: 0 });
/** One pair's round, added to both tallies. Returns what each took. */
export function settle(ta, tb, a, b, pot) {
    const [pa, pb] = payoff(a, b, pot);
    ta.points += pa;
    tb.points += pb;
    for (const [t, mine, theirs] of [[ta, a, b], [tb, b, a]]) {
        if (mine === 'split')
            t.splits++;
        else
            t.steals++;
        if (mine === 'split' && theirs === 'steal')
            t.betrayed++;
        if (mine === 'steal' && theirs === 'split')
            t.betrayals++;
    }
    return [pa, pb];
}
/** How often someone has trusted (split), as a whole percentage; null before their first choice. */
export function trustRate(t) {
    const n = t.splits + t.steals;
    return n ? Math.round((t.splits / n) * 100) : null;
}
/** The final places: most points first; on a tie, more trust first; still a tie, the same place. */
export function ranking(tallies) {
    const ids = Object.keys(tallies);
    const key = (id) => [tallies[id].points, trustRate(tallies[id]) ?? 0];
    ids.sort((a, b) => key(b)[0] - key(a)[0] || key(b)[1] - key(a)[1]);
    const out = [];
    ids.forEach((id, i) => {
        const prev = out[i - 1];
        const same = prev && key(prev.id)[0] === key(id)[0] && key(prev.id)[1] === key(id)[1];
        out.push({ id, place: same ? prev.place : i + 1 });
    });
    return out;
}
export const PERSONAS = ['trusting', 'tit', 'treacherous'];
/**
 * A bot's choice. It sees only the round number and what its LAST partner did to it (null before the first round) —
 * never the choice its partner is making now.
 */
export function botChoice(persona, round, rounds, lastTheirs, rnd) {
    const last = round >= rounds;
    switch (persona) {
        case 'trusting': return rnd() < (last ? 0.3 : 0.08) ? 'steal' : 'split';
        case 'tit': return lastTheirs === 'steal' ? (rnd() < 0.85 ? 'steal' : 'split') : (last && rnd() < 0.3 ? 'steal' : 'split');
        case 'treacherous': return rnd() < (round === 1 ? 0.5 : 0.85) ? 'steal' : 'split';
    }
}
//# sourceMappingURL=trustCore.js.map