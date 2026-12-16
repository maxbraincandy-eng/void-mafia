/**
 * აზაზელი — the rules, with no table and no sockets: the possession, the night, the vote and who wins.
 * (The internal prefix is still `one`: files, socket events `one:*` and the room kit are unchanged; only the game is new.)
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. Azazel is a demon, not a card: it lives in ONE player at a time (its host). Several demons never share a host.
 *     The roles are Azazel (x1 or x2), Exorcist (optional) and Citizen. A player who hosts a demon is still a citizen
 *     (or the exorcist) by role; "possessed" is only a state, and it is secret and private to him.
 *  2. Nobody dies at night. The only way out is the day vote (an expelled player becomes a ghost: a spectator who still
 *     sees the table).
 *  3. The night, in this order: (a) if the exorcist is alive he protects ONE OTHER alive player (a timeout or no choice
 *     = a random other alive player; he never protects himself; the choice must arrive inside his window, the first
 *     part of the night); (b) each demon, in a random order, leaves its host and moves to a random alive player who is
 *     not a CURRENT host of any demon (so the demon always changes body and two demons never share one), not the
 *     protected player, and not already taken by another demon this night. If nobody is left it stays. It may move
 *     into the exorcist. The old host is NOT told where it went: he only learns, next morning, that evil is no longer in
 *     him ("შენში ბოროტება არ არის").
 *  4. The night lasts exactly `night` seconds whether or not the exorcist exists or is alive, and whatever anyone does,
 *     so timing tells nothing. The screen of the night is the same for everybody, an exorcist step is shown whenever the
 *     exorcist is IN the game (alive or not), and the orb that hops between silhouettes on it is decoration only.
 *  5. Private message, after the deal and every morning, to every alive player and about HIMSELF only: possessed or
 *     not. Nobody learns anything about anybody else, and the exorcist knows only that he is the exorcist.
 *  6. The vote: everybody alive votes secretly and at once for one OTHER alive player. The most votes expels, but only
 *     with at least 2 votes and a plurality. A tie among the top (each with at least 2 votes) -> ONE runoff vote among
 *     the tied only (everybody alive votes, for a tied candidate other than himself); a tie again, or nobody with 2
 *     votes -> nobody is expelled. Someone who did not vote has no vote. Expulsion reveals ONLY whether the expelled
 *     was possessed. A possessed player expelled destroys that demon.
 *  7. Win: citizens (everybody but the live hosts) when no demon is left. The demons when, after any expulsion (and at
 *     the start of every night), alive hosts >= alive non-hosts (1 demon: 1 host vs 1 citizen; 2 demons: 2 vs 2, 2 vs 1).
 *     Citizens are checked first. Winners: a citizen victory is everybody's (the expelled hosts were victims, freed
 *     with the rest); a demon victory belongs to the hosts alive at the end only.
 *  8. Players who left or are offline stay in the game as bodies: they are alive, can be possessed, protected or
 *     expelled, never hold the game up (they have no vote and nobody waits for them), and the exorcist who left
 *     protects a random player.
 *  9. Talk: the living chat in the lobby, the day, the vote, the reveal, the expulsion and the results; the deal and the night are
 *     silent for them (atmosphere, and nobody can signal while the demon moves). The expelled and the watchers are "ghosts": while a game is
 *     on they have a chat of their own that only ghosts see (they may write at night too: no living player can read it), and in the voice
 *     room the expelled and the watchers only listen (services/oneService.ts: say, audience, history, oneVoiceRights).
 * 10. The exorcist switch is ON by default and works at every table size (4 players: 1 Azazel + 1 exorcist + 2 citizens). It is a role dealt
 *     to ONE random seat (a bot too); only he is told, so at a table of 4 an observer sees him in one game out of four.
 */
export const ENGINE = 2;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
export const TWO_AZAZEL_MIN = 7;
export const DAY_OPTIONS = [120, 180, 300, 480];
export const NIGHT_OPTIONS = [6, 8, 10];
export const DEFAULT_SETTINGS = { azazels: 1, exorcist: true, day: 180, night: 8, ai: false, narrate: false };
/** The exorcist chooses during the first part of the night; the rest is the demon's move. */
export const EXORCIST_WINDOW = 0.62;
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export const fastMode = () => process.env.ONE_TEST_FAST === '1';
export function cleanSettings(input, cur) {
    const p = (input && typeof input === 'object' ? input : {});
    const next = { ...cur };
    const pickNum = (v, opts, fb) => {
        const n = Number(v);
        if (opts.includes(n))
            return n;
        return fastMode() && Number.isFinite(n) && n >= 1 && n <= 600 ? Math.floor(n) : fb;
    };
    if (p.azazels === 1 || p.azazels === 2)
        next.azazels = p.azazels;
    if (typeof p.exorcist === 'boolean')
        next.exorcist = p.exorcist;
    if (p.day !== undefined)
        next.day = pickNum(p.day, DAY_OPTIONS, cur.day);
    if (p.night !== undefined)
        next.night = pickNum(p.night, NIGHT_OPTIONS, cur.night);
    if (typeof p.ai === 'boolean')
        next.ai = p.ai;
    if (typeof p.narrate === 'boolean')
        next.narrate = p.narrate;
    return next;
}
/** Two Azazels need a big enough table. */
export const settingsIssue = (s, players) => (s.azazels === 2 && players < TWO_AZAZEL_MIN ? { code: 'two', need: TWO_AZAZEL_MIN } : null);
export const roleCounts = (s, players) => ({ azazel: s.azazels, exorcist: s.exorcist ? 1 : 0, citizen: Math.max(0, players - s.azazels - (s.exorcist ? 1 : 0)) });
/** `n` distinct random seats. */
export function pickHosts(seats, n, rnd) {
    const pool = [...seats];
    const out = [];
    while (out.length < n && pool.length > 0)
        out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    return out;
}
/** The exorcist's choice, checked: an alive player other than himself. */
export function cleanProtect(exorcist, alive, raw) {
    return typeof raw === 'string' && raw !== exorcist && alive.includes(raw) ? raw : null;
}
/** What he gets when he did not choose in time: a random other alive player. */
export function autoProtect(exorcist, alive, rnd) {
    const others = alive.filter(a => a !== exorcist);
    return others.length === 0 ? null : others[Math.floor(rnd() * others.length)];
}
/**
 * Every live demon leaves its host and enters a random alive player who is not a current host, not the protected one and
 * not taken by another demon this night; with nobody left it stays. The demons go in a random order. Pure: `demons` is
 * not changed, the new hosts are in `moves`.
 */
export function moveDemons(alive, demons, protectedId, rnd) {
    const live = demons.map((d, i) => ({ d, i })).filter(x => x.d.alive);
    const current = new Set(live.map(x => x.d.host));
    const taken = new Set();
    const order = live.map(x => x.i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const moves = [];
    for (const i of order) {
        const from = demons[i].host;
        const free = alive.filter(a => !current.has(a) && a !== protectedId && !taken.has(a));
        if (free.length === 0) {
            moves.push({ demon: i, from, to: from, stayed: true });
            continue;
        }
        const to = free[Math.floor(rnd() * free.length)];
        taken.add(to);
        moves.push({ demon: i, from, to, stayed: false });
    }
    return moves.sort((a, b) => a.demon - b.demon);
}
/** `votes`: voter -> the one he voted for (in a runoff only the candidates may be in it). */
export function resolveRound(votes) {
    const counts = {};
    for (const t of Object.values(votes))
        counts[t] = (counts[t] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const top = max >= 2 ? Object.keys(counts).filter(k => counts[k] === max) : [];
    return { counts, max, top, expelled: top.length === 1 ? top[0] : null, tied: top.length > 1 ? top : [] };
}
/** Null while the game goes on. Citizens first: with no demon left nothing else counts. */
export function judge(aliveCount, liveHosts) {
    if (liveHosts === 0)
        return 'citizens';
    return liveHosts >= aliveCount - liveHosts ? 'azazel' : null;
}
//# sourceMappingURL=oneCore.js.map