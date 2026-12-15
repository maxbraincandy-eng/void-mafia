/**
 * ერთი ღამე — the rules, with no table and no sockets: the cards, the night, the vote and who wins.
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. A card is an individual object (an index into the deck), so "was my card changed" (the insomniac) is about the
 *     physical card: a swap of two equal roles still counts as changed, and a swap that was swapped back does not.
 *  2. Every night action is done by the seat whose STARTING card is that role, and works on the SEAT's current card
 *     (the pickpocket who was robbed by nobody yet, the drunk who was already swapped by the intriguer, ...). The
 *     steps are strictly in the stated order, so a step only ever sees what the steps before it left.
 *  3. A lone mafioso is a single mafia card among the players; the other card is then in the middle.
 *     Two mafiosi among the players see each other and have no look at the middle.
 *  4. Brothers: with only one brother among the players he is told his brother is in the middle.
 *  5. The detective chooses one other player OR two different middle cards. Timeout: a random other player.
 *     Timeouts: pickpocket - random other player; drunk - random middle card; lone mafioso - random middle card;
 *     intriguer - skipped (nothing happens).
 *  6. Vote: a player who did not vote has no vote (nobody is voted for at random). Most votes dies if that count is
 *     at least 2; all players tied at the top die; no one has more than 1 vote -> nobody dies.
 *  7. Hunter: if the FINAL card of someone who died is the hunter, the one he voted for dies too; this chains (a
 *     hunter who is shot also shoots), and a hunter who did not vote shoots nobody.
 *  8. Winners, by FINAL card (M = mafiosi among the players, D = the dead):
 *       town (all town cards): M exists -> some mafioso is in D;  M is empty -> D is empty.
 *       mafia (mafioso): M exists (he is one) -> no mafioso in D, and the jester is not in D.
 *       informant: M exists -> as the mafia; M is empty -> someone other than him died (and the jester did not).
 *       jester: he is in D.  When the jester died "the mafia loses": the mafiosi and the informant lose, whatever
 *       else is true (this includes the informant who would have won alone). Town still wins only by its own rule.
 *     Several sides can win at once (town and jester; mafia-side and nobody else, ...), and none of town/mafia may win.
 *  9. A dead player's final card is public at the reveal; during the game nobody's card is shown but his own.
 */
export const ENGINE = 1;
export const ROLES = ['mafia', 'informant', 'brother', 'detective', 'pickpocket', 'intriguer', 'drunk', 'insomniac', 'hunter', 'jester', 'citizen'];
export const MAX_COPIES = {
    mafia: 2, informant: 1, brother: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, insomniac: 1, hunter: 1, jester: 1, citizen: 3,
};
export const TEAM_OF = {
    mafia: 'mafia', informant: 'mafia', jester: 'jester',
    brother: 'town', detective: 'town', pickpocket: 'town', intriguer: 'town', drunk: 'town', insomniac: 'town', hunter: 'town', citizen: 'town',
};
/** The night, in the order roles are woken. */
export const NIGHT_ORDER = ['mafia', 'informant', 'brother', 'detective', 'pickpocket', 'intriguer', 'drunk', 'insomniac'];
/**
 * The steps of THIS game's night: exactly the roles that are in the role set (that list is public, so skipping the
 * others leaks nothing), in the stated order. A role in the set keeps its step whether its card is with a player or
 * in the middle, so the length of the night never shows where a card is.
 */
export const nightSteps = (counts) => NIGHT_ORDER.filter(s => (counts[s] ?? 0) > 0);
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
// ── Role sets ───────────────────────────────────────────────────────────────────
/** Always in a preset: 2 mafiosi, the detective, the pickpocket and the intriguer. */
const PRESETS = {
    3: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1 },
    4: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1 },
    5: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, citizen: 1 },
    6: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, insomniac: 1, citizen: 1 },
    7: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, insomniac: 1, hunter: 1, citizen: 1 },
    8: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, insomniac: 1, hunter: 1, brother: 2 },
    9: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, insomniac: 1, hunter: 1, brother: 2, citizen: 1 },
    10: { mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, informant: 1, insomniac: 1, hunter: 1, brother: 2, jester: 1, citizen: 1 },
};
export const presetFor = (players) => ({ ...PRESETS[Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, players))] });
export const countCards = (c) => ROLES.reduce((n, r) => n + (c[r] ?? 0), 0);
/** Null when this set can be dealt to `players`: players+3 cards, at least one mafioso, brothers in a pair, no role over its copies. */
export function validateRoles(c, players) {
    for (const r of ROLES) {
        const n = c[r] ?? 0;
        if (n > MAX_COPIES[r] || n < 0 || !Number.isInteger(n))
            return { code: 'max', role: r, max: MAX_COPIES[r] };
    }
    if (countCards(c) !== players + 3)
        return { code: 'cards', have: countCards(c), need: players + 3 };
    if ((c.mafia ?? 0) < 1)
        return { code: 'mafia' };
    if ((c.brother ?? 0) === 1)
        return { code: 'brothers' };
    return null;
}
export function cleanCounts(input) {
    const out = {};
    if (input && typeof input === 'object')
        for (const r of ROLES) {
            const v = Math.floor(Number(input[r] ?? 0));
            if (Number.isFinite(v) && v > 0)
                out[r] = Math.min(MAX_COPIES[r], v);
        }
    return out;
}
export const deckOf = (c) => ROLES.flatMap(r => Array.from({ length: c[r] ?? 0 }, () => r));
export const DAY_OPTIONS = [120, 180, 300, 480];
export const STEP_OPTIONS = [4, 6, 8, 10];
export const DEFAULT_SETTINGS = { rolesMode: 'auto', roles: {}, day: 300, step: 6, ai: false, narrate: false };
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export const fastMode = () => process.env.ONE_TEST_FAST === '1';
export function cleanSettings(input, cur) {
    const p = (input && typeof input === 'object' ? input : {});
    const next = { ...cur, roles: { ...cur.roles } };
    const pickNum = (v, opts, fb) => {
        const n = Number(v);
        if (opts.includes(n))
            return n;
        return fastMode() && Number.isFinite(n) && n >= 1 && n <= 600 ? Math.floor(n) : fb;
    };
    if (p.rolesMode === 'auto' || p.rolesMode === 'manual')
        next.rolesMode = p.rolesMode;
    if (p.roles !== undefined)
        next.roles = cleanCounts(p.roles);
    if (p.day !== undefined)
        next.day = pickNum(p.day, DAY_OPTIONS, cur.day);
    if (p.step !== undefined)
        next.step = pickNum(p.step, STEP_OPTIONS, cur.step);
    if (typeof p.ai === 'boolean')
        next.ai = p.ai;
    if (typeof p.narrate === 'boolean')
        next.narrate = p.narrate;
    return next;
}
export const cloneBoard = (b) => ({ deck: b.deck, cards: { ...b.cards }, mid: [...b.mid] });
export const roleAt = (b, seat) => b.deck[b.cards[seat]];
export const midRoles = (b) => b.mid.map(i => b.deck[i]);
export const seatRoles = (b) => Object.fromEntries(Object.keys(b.cards).map(s => [s, roleAt(b, s)]));
/** Deal a shuffled deck: one card to each seat, three to the middle. */
export function deal(seats, counts, rnd) {
    const deck = deckOf(counts);
    const order = deck.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const cards = {};
    seats.forEach((s, i) => { cards[s] = order[i]; });
    return { deck, cards, mid: order.slice(seats.length, seats.length + 3) };
}
/** The seats whose STARTING card is the step's role. */
export const actorsOf = (start, step) => Object.keys(start).filter(s => start[s] === step);
/** The step's own action, if it has one that is chosen (the rest are shown to the seat on its own). */
export function actionStep(start, step) {
    const a = actorsOf(start, step);
    if (a.length === 0)
        return null;
    if (step === 'mafia')
        return a.length === 1 ? 'lone' : null;
    if (step === 'detective' || step === 'pickpocket' || step === 'intriguer' || step === 'drunk')
        return step;
    return null;
}
/** Check a submitted action against the table; returns it cleaned, or null. */
export function cleanAction(step, actor, raw, board) {
    const r = (raw ?? {});
    const seats = Object.keys(board.cards);
    const isOther = (v) => typeof v === 'string' && v !== actor && seats.includes(v);
    const mid = (v) => (Number.isInteger(v) && v >= 0 && v < 3 ? v : null);
    switch (step) {
        case 'mafia': {
            const i = mid(r.mid);
            return i === null ? null : { kind: 'lone', mid: i };
        }
        case 'detective':
            if (isOther(r.player))
                return { kind: 'detective', player: r.player };
            if (Array.isArray(r.mid) && r.mid.length === 2) {
                const a = mid(r.mid[0]), b = mid(r.mid[1]);
                if (a !== null && b !== null && a !== b)
                    return { kind: 'detective', mid: [a, b] };
            }
            return null;
        case 'pickpocket': return isOther(r.target) ? { kind: 'pickpocket', target: r.target } : null;
        case 'intriguer': return isOther(r.a) && isOther(r.b) && r.a !== r.b ? { kind: 'intriguer', a: r.a, b: r.b } : null;
        case 'drunk': {
            const i = mid(r.mid);
            return i === null ? null : { kind: 'drunk', mid: i };
        }
        default: return null;
    }
}
/** What the server does for a seat that did not choose in time ("random, or skipped where that is logical"). */
export function autoAction(step, actor, board, rnd) {
    const others = Object.keys(board.cards).filter(s => s !== actor);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    switch (step) {
        case 'mafia': return { kind: 'lone', mid: Math.floor(rnd() * 3) };
        case 'detective': return { kind: 'detective', player: pick(others) };
        case 'pickpocket': return { kind: 'pickpocket', target: pick(others) };
        case 'drunk': return { kind: 'drunk', mid: Math.floor(rnd() * 3) };
        default: return null; // the intriguer does nothing
    }
}
const add = (info, seat, i) => { (info[seat] ?? (info[seat] = [])).push(i); };
/**
 * The passive part of a step, done when the step begins: what mafiosi, the informant and brothers are shown, and
 * the insomniac's look (it is the last step, so the cards are as they will stay).
 */
export function openStep(board, start, step) {
    const info = {};
    const who = actorsOf(start, step);
    const sees = (ids) => ids;
    if (step === 'mafia' && who.length >= 2) {
        for (const s of who)
            add(info, s, { k: 'mafia', mates: sees(who.filter(x => x !== s)) });
        return { info, chron: { k: 'mafia', by: who } };
    }
    if (step === 'informant' && who.length === 1) {
        const m = actorsOf(start, 'mafia');
        add(info, who[0], { k: 'informant', mafia: m });
        return { info, chron: { k: 'informant', by: who[0], saw: m } };
    }
    if (step === 'brother' && who.length >= 1) {
        for (const s of who)
            add(info, s, { k: 'brother', mates: who.filter(x => x !== s) });
        return { info, chron: { k: 'brother', by: who } };
    }
    if (step === 'insomniac' && who.length === 1) {
        const s = who[0], role = roleAt(board, s), changed = board.cards[s] !== startCardOf(board, s);
        add(info, s, { k: 'insomnia', role, changed });
        return { info, chron: { k: 'insomniac', by: s, role, changed } };
    }
    return { info, chron: null };
}
// The card each seat was dealt: kept beside the board by the table (see `Dealt`), so the insomniac can compare cards.
const dealt = new WeakMap();
export function rememberDeal(board) { dealt.set(board, { ...board.cards }); }
export const startCardOf = (board, seat) => dealt.get(board)?.[seat] ?? board.cards[seat];
/** Do a chosen (or automatic) action by the seat whose starting card is the step's role. Mutates the board. */
export function doAction(board, step, actor, a, auto = false) {
    const info = {};
    if (!a)
        return { info, chron: step === 'intriguer' ? { k: 'intriguer', by: actor, skipped: true } : null };
    const A = auto || undefined;
    switch (a.kind) {
        case 'lone': {
            const role = board.deck[board.mid[a.mid]];
            add(info, actor, { k: 'lone', idx: a.mid, role });
            return { info, chron: { k: 'mafia', by: [actor], idx: a.mid, role } };
        }
        case 'detective':
            if ('player' in a) {
                const role = roleAt(board, a.player);
                add(info, actor, { k: 'det-player', id: a.player, role });
                return { info, chron: { k: 'detective', by: actor, player: a.player, saw: [role], auto: A } };
            }
            else {
                const seen = a.mid.map(i => ({ idx: i, role: board.deck[board.mid[i]] }));
                add(info, actor, { k: 'det-mid', seen });
                return { info, chron: { k: 'detective', by: actor, mid: [...a.mid], saw: seen.map(s => s.role), auto: A } };
            }
        case 'pickpocket': {
            const gave = roleAt(board, actor), took = roleAt(board, a.target);
            [board.cards[actor], board.cards[a.target]] = [board.cards[a.target], board.cards[actor]];
            add(info, actor, { k: 'pick', id: a.target, role: took });
            return { info, chron: { k: 'pickpocket', by: actor, target: a.target, took, gave, auto: A } };
        }
        case 'intriguer': {
            [board.cards[a.a], board.cards[a.b]] = [board.cards[a.b], board.cards[a.a]];
            return { info, chron: { k: 'intriguer', by: actor, a: a.a, b: a.b } };
        }
        case 'drunk': {
            const gave = roleAt(board, actor), took = board.deck[board.mid[a.mid]];
            [board.cards[actor], board.mid[a.mid]] = [board.mid[a.mid], board.cards[actor]];
            return { info, chron: { k: 'drunk', by: actor, idx: a.mid, took, gave, auto: A } };
        }
    }
}
export const snapshot = (b) => ({ seats: seatRoles(b), mid: midRoles(b) });
/** `votes`: voter -> the one he voted for. The most votes dies (at least 2); all tied at the top die; hunters take their vote with them. */
export function resolveVote(votes, finalRoles) {
    const counts = {};
    for (const t of Object.values(votes))
        counts[t] = (counts[t] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const top = max >= 2 ? Object.keys(counts).filter(k => counts[k] === max) : [];
    const dead = [...top];
    const shots = [];
    for (let i = 0; i < dead.length; i++) {
        const h = dead[i];
        if (finalRoles[h] !== 'hunter')
            continue;
        const t = votes[h];
        if (t && !dead.includes(t)) {
            dead.push(t);
            shots.push({ hunter: h, target: t });
        }
    }
    return { counts, top, dead, shots };
}
export function judge(finalRoles, dead) {
    const seats = Object.keys(finalRoles);
    const D = new Set(dead);
    const mafiosi = seats.filter(s => finalRoles[s] === 'mafia');
    const mafiaDead = mafiosi.some(s => D.has(s));
    const jesterDead = seats.some(s => finalRoles[s] === 'jester' && D.has(s));
    const town = mafiosi.length > 0 ? mafiaDead : D.size === 0;
    const mafia = mafiosi.length > 0 && !mafiaDead && !jesterDead;
    const won = {};
    for (const s of seats) {
        const r = finalRoles[s];
        if (r === 'jester')
            won[s] = D.has(s);
        else if (r === 'mafia')
            won[s] = mafia;
        else if (r === 'informant')
            won[s] = mafiosi.length > 0 ? mafia : (!jesterDead && [...D].some(x => x !== s));
        else
            won[s] = town;
    }
    return { town, mafia, jester: jesterDead, winners: seats.filter(s => won[s]), won };
}
//# sourceMappingURL=oneCore.js.map