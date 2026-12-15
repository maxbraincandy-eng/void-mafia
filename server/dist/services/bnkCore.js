/**
 * ბუნკერი — the rules, with no sockets and no clock: the capacity, the elimination schedule, the cards and the special
 * cards, and how a vote is counted (ties, immunity, double votes). bnkService.ts is the table that uses them.
 *
 * Ending guarantee: the game ends when exactly `capacity(n)` players are alive. A round that cannot fill its quota (a tie that
 * stays a tie, a cancelled vote) hands the missing eliminations to the next round, capped per round (1 for four or five
 * players); after the last planned round, EXTRA rounds (one more card and one more vote each) go on until it is done.
 * After EXTRA_MAX extra rounds a tie is settled by a random pick among the tied, so the loop always ends.
 */
import cardData from '../data/bunkerCards.json' with { type: 'json' };
import scenarioData from '../data/bunkerScenarios.json' with { type: 'json' };
export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
/** After this many extra tie-break rounds a tie is settled by a random pick among the tied. */
export const EXTRA_MAX = 3;
export const fastMode = () => process.env.BNK_TEST_FAST === '1';
export const CATS = ['prof', 'bio', 'health', 'hobby', 'phobia', 'bag', 'fact'];
// ── Capacity, rounds, eliminations ──────────────────────────────────────────────
export const capacity = (n) => Math.floor(n / 2);
export const defaultRounds = (n) => (n <= 5 ? 3 : n <= 8 ? 4 : 5);
/** The most that may leave in one round: one for four or five players, three otherwise. */
export const maxPerRound = (n) => (n <= 5 ? 1 : 3);
/** How many planned rounds are possible for n players (the host may pick any of them). */
export function roundsRange(n) {
    const t = n - capacity(n);
    return { min: Math.max(2, Math.ceil(t / maxPerRound(n))), max: Math.min(8, t + 1) };
}
export function cleanRounds(n, v) {
    const { min, max } = roundsRange(n);
    const r = Number(v);
    return Number.isFinite(r) ? Math.max(min, Math.min(max, Math.floor(r))) : defaultRounds(n);
}
/**
 * The planned eliminations per round: they add up to n − capacity, none is negative, none is above maxPerRound, and the
 * extra ones go to the LAST rounds, so the first round is the one that may have none (small groups).
 */
export function eliminationSchedule(n, rounds = defaultRounds(n)) {
    const t = n - capacity(n);
    const r = cleanRounds(n, rounds);
    const base = Math.floor(t / r), extra = t % r;
    return Array.from({ length: r }, (_, i) => base + (i >= r - extra ? 1 : 0));
}
/**
 * This round's quota: the plan plus what earlier rounds failed to do, never more than maxPerRound or than is still needed.
 * `round` is 1-based; a round past the plan is an extra tie-break round.
 */
export function roundQuota(n, schedule, round, alive, eliminatedSoFar) {
    const need = Math.max(0, alive - capacity(n));
    const planned = schedule.slice(0, round).reduce((a, b) => a + b, 0);
    const owed = Math.max(0, planned - eliminatedSoFar);
    return Math.min(need, maxPerRound(n), owed);
}
export function tally(v) {
    const counts = {};
    for (const [from, to] of Object.entries(v.votes)) {
        if (v.veto?.has(from) || v.immune?.has(to))
            continue;
        counts[to] = (counts[to] ?? 0) + (v.double?.has(from) ? 2 : 1);
    }
    return counts;
}
/** Who leaves for `slots` places: the most votes first; a tie at the edge is returned, not decided. Only people with a vote can go. */
export function resolveVote(counts, slots) {
    const ranked = Object.entries(counts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
    const out = [];
    let i = 0;
    while (out.length < slots && i < ranked.length) {
        const c = ranked[i][1];
        const group = ranked.filter(([, k]) => k === c).map(([id]) => id);
        if (out.length + group.length <= slots) {
            out.push(...group);
            i += group.length;
        }
        else
            return { out, tied: group, tieSlots: slots - out.length, shortfall: 0 };
    }
    return { out, tied: [], tieSlots: 0, shortfall: slots - out.length };
}
/** The last resort of a tie that will not end: a random pick among the tied. */
export function pickRandom(xs, k, rnd) {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, k);
}
// ── Cards ───────────────────────────────────────────────────────────────────────
const POOLS = cardData;
export const poolSize = (cat) => POOLS[cat].length;
export function drawCard(cat, rnd, not) {
    const pool = POOLS[cat].filter(t => !not?.some(n => n.startsWith(t)));
    const list = pool.length ? pool : POOLS[cat];
    const base = list[Math.floor(rnd() * list.length)];
    // A profession comes with its years of experience.
    return { cat, text: cat === 'prof' ? `${base} · ${1 + Math.floor(rnd() * 30)} წლის გამოცდილება` : base };
}
/** Seven different cards, one of each kind. */
export const dealCards = (rnd) => CATS.map(c => drawCard(c, rnd));
export const SPECIAL_KINDS = ['swap_card', 'force_reveal', 'random_reveal', 'immunity', 'swap_health', 'double_vote', 'cancel_vote', 'veto', 'peek', 'fresh_start', 'exchange'];
/** What a special card needs when it is used. */
export const SPECIAL_NEEDS = {
    swap_card: { cat: 'mine' }, force_reveal: { target: true, cat: 'theirs' }, random_reveal: { target: true }, immunity: {}, swap_health: { target: true },
    double_vote: {}, cancel_vote: {}, veto: { target: true }, peek: { target: true, cat: 'theirs' }, fresh_start: {}, exchange: { target: true, cat: 'mine' },
};
export function dealSpecial(rnd) { return SPECIAL_KINDS[Math.floor(rnd() * SPECIAL_KINDS.length)]; }
export const SCENARIOS = scenarioData;
const str = (v, min, max) => {
    if (typeof v !== 'string')
        return null;
    const s = v.replace(/\s+/g, ' ').trim();
    return s.length >= min && s.length <= max ? s : null;
};
const georgian = (s) => {
    const letters = s.replace(/[^\p{L}]/gu, '');
    return letters.length > 0 && (s.match(/[Ⴀ-ჿ]/g) ?? []).length / letters.length >= 0.5;
};
const jsonOf = (raw) => {
    try {
        return JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    }
    catch {
        return undefined;
    }
};
/** The setup reply -> a scenario, or null when it is not strict, complete, Georgian JSON. */
export function parseScenario(raw) {
    const v = jsonOf(raw);
    if (!v || typeof v !== 'object')
        return null;
    const c = v.catastrophe, b = v.bunker;
    if (!c || typeof c !== 'object' || !b || typeof b !== 'object')
        return null;
    const title = str(c.title, 3, 70), description = str(c.description, 120, 900), outside = str(c.outside, 30, 500);
    const years = Number(v.years);
    const size = str(b.size, 3, 120), supplies = str(b.supplies, 5, 260), problem = str(b.problem, 5, 260);
    const facilities = b.facilities;
    if (!title || !description || !outside || !size || !supplies || !problem)
        return null;
    if (!Number.isInteger(years) || years < 1 || years > 5)
        return null;
    if (!Array.isArray(facilities) || facilities.length < 2 || facilities.length > 3)
        return null;
    const fac = facilities.map(f => str(f, 3, 140));
    if (fac.some(f => !f))
        return null;
    if (![title, description, outside, size, supplies, problem].every(georgian))
        return null;
    const sentences = description.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
    if (sentences < 3 || sentences > 5)
        return null;
    return { title, description, outside, years, bunker: { size, supplies, facilities: fac, problem } };
}
export const VERDICT_WORD = { survived: 'გადარჩნენ', partly: 'ნაწილობრივ გადარჩნენ', failed: 'ვერ გადარჩნენ' };
/** The epilogue reply -> epilogue + verdict + a line per eliminated player (by name, all of them required), or null. */
export function parseEpilogue(raw, eliminatedNames) {
    const v = jsonOf(raw);
    if (!v || typeof v !== 'object')
        return null;
    const epilogue = str(v.epilogue, 150, 2200);
    if (!epilogue || !georgian(epilogue))
        return null;
    const sentences = epilogue.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
    if (sentences < 5 || sentences > 12)
        return null;
    const word = typeof v.verdict === 'string' ? v.verdict.trim() : '';
    const verdict = Object.keys(VERDICT_WORD).find(k => VERDICT_WORD[k] === word);
    if (!verdict)
        return null;
    const lines = {};
    const given = v.eliminated;
    if (eliminatedNames.length > 0) {
        if (!given || typeof given !== 'object' || Array.isArray(given))
            return null;
        for (const name of eliminatedNames) {
            const l = str(given[name], 5, 220);
            if (!l)
                return null;
            lines[name] = l;
        }
    }
    return { epilogue, verdict, lines };
}
// ── The rule-based fallback epilogue ────────────────────────────────────────────
const sick = (t) => /დიაბეტი|უკმარისობა|ეპილეფსია|ტუბერკულოზი|იმუნიტეტი ძალიან სუსტი|თირკმლის|დაუძლურებული|გენეტიკური|ანემია|ფსიქიკური|ასთმა|წყლული/.test(t);
const medic = (t) => /ქირურგი|მედდა|ფარმაცევტი|ვეტერინარი/.test(t);
const food = (t) => /ფერმერი|აგრონომი|მზარეული|მეთევზე|მეფუტკრე/.test(t);
const fixer = (t) => /ელექტრიკოსი|სანტექნიკოსი|ინჟინერ|დურგალი|მშენებელი|მჭედელი|ტრაქტორისტი/.test(t);
const noKids = (t) => /შვილების გაჩენა (აღარ )?არ?\s?შეუძლია|შვილების გაჩენა აღარ შეუძლია|შვილების გაჩენა არ შეუძლია/.test(t);
const ageOf = (t) => Number(/(\d+) წლის/.exec(t)?.[1] ?? 30);
const female = (t) => t.startsWith('ქალი');
export function ruleVerdict(survivors) {
    const hasMedic = survivors.some(s => medic(s.cards.prof)), hasFood = survivors.some(s => food(s.cards.prof)), hasFixer = survivors.some(s => fixer(s.cards.prof));
    const sickN = survivors.filter(s => sick(s.cards.health)).length;
    const canKids = survivors.some(s => female(s.cards.bio) && !noKids(s.cards.bio) && ageOf(s.cards.bio) <= 42) && survivors.some(s => !female(s.cards.bio) && !noKids(s.cards.bio));
    const reasons = [];
    let score = 0;
    if (hasMedic)
        score++;
    else if (sickN > 0) {
        score--;
        reasons.push('noMedicSick');
    }
    if (hasFood)
        score++;
    else {
        score--;
        reasons.push('noFood');
    }
    if (hasFixer)
        score++;
    else
        reasons.push('noFixer');
    if (canKids)
        score++;
    else {
        score -= 2;
        reasons.push('noKids');
    }
    if (sickN * 2 > survivors.length) {
        score--;
        reasons.push('manySick');
    }
    const verdict = score >= 2 ? 'survived' : score >= 0 ? 'partly' : 'failed';
    return { verdict, reasons, score };
}
//# sourceMappingURL=bnkCore.js.map