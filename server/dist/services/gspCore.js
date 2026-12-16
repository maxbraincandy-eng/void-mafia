/**
 * ჭორიანი სოფელი — the rules, with no table and no sockets: roles, the rumor options, who hears a rumor, the vote and who wins.
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. Roles: Gossiper (x1 or x2; two only from 7 players) and Villagers. Gossipers do NOT know each other.
 *  2. Night, fixed length (host option), the same screen for everybody. Each alive Gossiper chooses a TARGET (an alive player other than
 *     himself who has not switched "🙈 არ მინდა ჩემზე ჭორები" on; another Gossiper is a legal target) and ONE rumor out of exactly 4
 *     options. The options are `OPTIONS` distinct templates drawn from the pool, avoiding those already used this game; they are drawn
 *     again whenever he changes the target. Both choices can be changed until the night ends. Nothing chosen = a random target and a random
 *     one of the 4 (a half-made choice is completed the same way). No valid target at all = no rumor from him that night.
 *  3. Morning: the rumors are posted anonymously on the village board. Each rumor reaches k = max(1, floor(aliveNonGossipers / 3))
 *     random alive non-Gossipers (drawn per rumor, so with two Gossipers the sets may overlap); the union is "silenced" for the day: no
 *     chat, no emoji reactions, no voice (all enforced by the server), but they read, and they vote. The silence lasts until the next
 *     night begins (the vote and the reveal are part of "the day"). A night with no rumor silences nobody.
 *  4. Day: discussion. All alive and present ready -> a 3 s notice -> the vote. Vote: secret and simultaneous for one other alive player;
 *     plurality with at least 2 votes expels; a tie at the top (each with >= 2) -> ONE runoff among the tied; still tied, or nobody with 2
 *     votes -> nobody. The expulsion reveals only "gossiper" or "innocent".
 *  5. Win: Villagers when no Gossiper is alive; Gossipers when alive Gossipers >= alive Villagers (after every expulsion and at the start
 *     of every night). Villagers are checked first. A Villager victory is everybody's but the Gossipers'; a Gossiper victory is the
 *     Gossipers' only (alive or not).
 *  6. Departed and offline players stay as bodies: alive, targets, listeners, expellable; they never hold a phase up.
 */
import { TEMPLATES, FORBIDDEN_STEMS } from './gspStrings.js';
export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
export const TWO_GOSSIPER_MIN = 7;
/** How many rumors a Gossiper is offered each night. */
export const OPTIONS = 4;
export const DAY_OPTIONS = [120, 180, 300, 480];
export const NIGHT_OPTIONS = [8, 10, 12];
export const DEFAULT_SETTINGS = { gossipers: 1, day: 180, night: 10, ai: false };
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export const fastMode = () => process.env.GSP_TEST_FAST === '1';
export function cleanSettings(input, cur) {
    const p = (input && typeof input === 'object' ? input : {});
    const next = { ...cur };
    const pickNum = (v, opts, fb) => {
        const n = Number(v);
        if (opts.includes(n))
            return n;
        return fastMode() && Number.isFinite(n) && n >= 1 && n <= 600 ? Math.floor(n) : fb;
    };
    if (p.gossipers === 1 || p.gossipers === 2)
        next.gossipers = p.gossipers;
    if (p.day !== undefined)
        next.day = pickNum(p.day, DAY_OPTIONS, cur.day);
    if (p.night !== undefined)
        next.night = pickNum(p.night, NIGHT_OPTIONS, cur.night);
    if (typeof p.ai === 'boolean')
        next.ai = p.ai;
    return next;
}
export const settingsIssue = (s, players) => (s.gossipers === 2 && players < TWO_GOSSIPER_MIN ? { code: 'two', need: TWO_GOSSIPER_MIN } : null);
export const roleCounts = (s, players) => ({ gossiper: s.gossipers, villager: Math.max(0, players - s.gossipers) });
// ── The rumors ──────────────────────────────────────────────────────────────────
export const POOL_SIZE = TEMPLATES.length;
export const templateText = (id) => (Number.isInteger(id) && id >= 0 && id < POOL_SIZE ? TEMPLATES[id] : null);
/** The finished rumor: the template with the target's name in its hole. */
export const renderRumor = (id, name) => (templateText(id) ?? '').replace('{name}', () => name);
/** What a template must satisfy: `{name}` exactly once, at the start, and none of the forbidden stems. Returns the problems (empty = fine). */
export function templateIssues(t) {
    const out = [];
    if ((t.match(/\{name\}/g) ?? []).length !== 1)
        out.push('name-count');
    if (!t.startsWith('{name} '))
        out.push('name-position');
    if (/\{|\}/.test(t.replace('{name}', '')))
        out.push('stray-brace');
    for (const w of FORBIDDEN_STEMS)
        if (t.includes(w))
            out.push(`forbidden:${w}`);
    if (t.length < 20 || t.length > 160)
        out.push('length');
    return out;
}
/** `OPTIONS` DISTINCT template ids, drawn at random, avoiding `used` (the ones already offered or posted this game) while enough others are left. */
export function drawOptions(used, rnd, n = OPTIONS, pool = POOL_SIZE) {
    const all = Array.from({ length: pool }, (_, i) => i);
    const fresh = all.filter(i => !used.has(i));
    const src = fresh.length >= n ? fresh : all;
    const out = [];
    const bag = [...src];
    while (out.length < n && bag.length > 0)
        out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]);
    return out;
}
/** Who a Gossiper may choose: alive, not himself, not somebody who switched the privacy off the rumors. */
export const validTargets = (gossiper, alive, noGossip) => alive.filter(a => a !== gossiper && !noGossip.has(a));
export const pickOne = (xs, rnd) => (xs.length === 0 ? null : xs[Math.floor(rnd() * xs.length)]);
/** How many people one rumor reaches. */
export const listenerCount = (aliveNonGossipers) => Math.max(1, Math.floor(aliveNonGossipers / 3));
/** `k` distinct random listeners out of the alive non-Gossipers (never a Gossiper; fewer when there are fewer). */
export function pickListeners(candidates, k, rnd) {
    const bag = [...candidates];
    const out = [];
    while (out.length < k && bag.length > 0)
        out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]);
    return out;
}
/** `n` distinct seats. */
export function pickGossipers(seats, n, rnd) { return pickListeners(seats, n, rnd); }
/** `votes`: voter -> the one he voted for. The most votes expels, but only with at least 2 and a plurality. */
export function resolveRound(votes) {
    const counts = {};
    for (const t of Object.values(votes))
        counts[t] = (counts[t] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const top = max >= 2 ? Object.keys(counts).filter(k => counts[k] === max) : [];
    return { counts, max, top, expelled: top.length === 1 ? top[0] : null, tied: top.length > 1 ? top : [] };
}
/** Null while the game goes on. Villagers first: with no Gossiper left nothing else counts. */
export function judge(aliveCount, liveGossipers) {
    if (liveGossipers === 0)
        return 'villagers';
    return liveGossipers >= aliveCount - liveGossipers ? 'gossipers' : null;
}
//# sourceMappingURL=gspCore.js.map