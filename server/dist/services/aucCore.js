/**
 * აუქციონი — the rules, and nothing else: who is a captain, who is for sale, how the bids go, how the points come.
 *
 * Eight seats at least, always a multiple of four: the people who are in the room, and computer players for the rest.
 * A quarter of the seats are captains (chosen from the people, at random); each captain has twenty coins and buys three
 * of the others, one lot at a time, the lots coming up in random order. A captain can never bid so much that they could
 * not still fill their open places at a coin each. Whoever is not bought in the end is handed out for nothing.
 *
 * Then the points: a few rounds of a reaction test, every seat in it. A seat's time is its real time, with a handicap for
 * strength (a stronger player is given less), and the four quickest score 4, 3, 2 and 1. A team is its captain and the
 * three it bought, and its score is the sum of their points. The points are kept hidden until the match is over.
 *
 * THE RULES ARE PURE: no clock, no socket, no database. The room (aucService.ts) gives them the time.
 */
export const ENGINE = 1;
export const COINS = 20;
export const MIN_BID = 1;
export const TEAM_SIZE = 3;
export const MIN_SEATS = 8;
export const ROUNDS = 5;
/** Points for the four quickest in a round. */
export const POINTS = [4, 3, 2, 1];
export const DEFAULT_STRENGTH = 5;
export const BOT_STRENGTH = 5;
/** A stronger player is given this much less time (ms) per point of strength above the middle. */
export const HANDICAP_MS = 15;
export const FALSE_START_PENALTY_MS = 1500;
export const NO_TAP_MS = 4000;
// ── Seats ───────────────────────────────────────────────────────────────────────
/** Seats needed for `humans` people: at least eight, and a multiple of four. */
export function seatCount(humans) {
    return Math.max(MIN_SEATS, Math.ceil(humans / 4) * 4);
}
/** Captains: a quarter of the seats. */
export function captainCount(seats) { return seats / 4; }
/** Strength is a whole number from 1 to 10. */
export function clampStrength(v) {
    const n = typeof v === 'number' ? Math.round(v) : Number.parseInt(String(v ?? ''), 10);
    if (!Number.isFinite(n))
        return DEFAULT_STRENGTH;
    return Math.max(1, Math.min(10, n));
}
/** The key a name is matched by: its letters and digits, lowercased — so an emoji, a dash or a capital does not matter. */
export function nameKey(name) {
    return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
/**
 * A pasted list: one player to a line, "name - 7". Numbering in front is ignored, and so is anything that is not a name
 * with a strength. A name repeated keeps its first strength. Returns what can be kept, and what could not be read.
 */
export function parseStrengthList(text) {
    const entries = [];
    const seen = new Set();
    let duplicates = 0, skipped = 0;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line)
            continue;
        const m = line.match(/^(.*?)[-–—]\s*(\d{1,2})\s*$/);
        if (!m) {
            skipped++;
            continue;
        }
        const name = m[1].replace(/^\s*\d+[.)]?\s+/, '').replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim();
        const key = nameKey(name);
        const strength = Number(m[2]);
        if (!key || strength < 1 || strength > 10) {
            skipped++;
            continue;
        }
        if (seen.has(key)) {
            duplicates++;
            continue;
        }
        seen.add(key);
        entries.push({ key, name, strength: clampStrength(strength) });
    }
    return { entries, duplicates, skipped };
}
// ── The auction ─────────────────────────────────────────────────────────────────
/** Hard cap on a lot: bids extend it, but not for ever. */
export const LOT_FIRST_MS = 15000;
export const LOT_AFTER_BID_MS = 8000;
export const LOT_CAP_MS = 35000;
/** The most a captain may bid right now: what they have, minus a coin for each place they would still have to fill after. */
export function maxBid(team, afterWinning = true) {
    const open = TEAM_SIZE - team.members.length - (afterWinning ? 1 : 0);
    return Math.max(0, team.coinsLeft - Math.max(0, open));
}
export function openPlaces(team) { return TEAM_SIZE - team.members.length; }
/** Starts an auction: the captains, the lots (the others, in a random order), and everybody's coins. */
export function newAuction(seats, captains, shuffle) {
    const teams = {};
    for (const c of captains)
        teams[c] = { captain: c, members: [], coinsLeft: COINS, buys: [] };
    const lots = seats.map(s => s.id).filter(id => !captains.includes(id));
    return { teams, order: [...captains], queue: shuffle(lots), unsold: [], lot: null, done: false };
}
/** Whether a captain may bid on the lot in front (not their own, places left, enough to bid at least the minimum). */
export function canBid(st, captain, bid) {
    const t = st.teams[captain];
    if (!t || st.done || !st.lot)
        return { ok: false, error: 'ახლა ვერ ბიდავ.' };
    if (st.lot.seat === captain)
        return { ok: false, error: 'საკუთარ თავს ვერ ყიდულობ.' };
    if (openPlaces(t) <= 0)
        return { ok: false, error: 'შენ გუნდს უკვე სავსე აქვს.' };
    if (st.lot.leader === captain)
        return { ok: false, error: 'შენ უკვე ხარ ყველაზე მაღალი.' };
    if (!Number.isInteger(bid) || bid < MIN_BID)
        return { ok: false, error: 'ბიდი მთელი რიცხვი უნდა იყოს.' };
    const min = Math.max(MIN_BID, st.lot.price + 1);
    if (bid < min)
        return { ok: false, error: `ბიდი ${min}-ზე ნაკლები არ უნდა იყოს.` };
    if (bid > maxBid(t))
        return { ok: false, error: `ამდენი ვერ გაიწევ — ${maxBid(t)} ქოინს ვერ გადააცილებ.` };
    return { ok: true };
}
/** Puts the next lot on the table, if there is one. */
export function openNextLot(st, now) {
    if (st.lot || st.done)
        return;
    const next = st.queue.shift();
    if (next === undefined) {
        st.done = true;
        return;
    }
    st.lot = { seat: next, price: 0, leader: null, endsAt: now + LOT_FIRST_MS, startedAt: now };
}
/** A bid on the lot in front: it becomes the leader, and the lot is given a little more time (up to the cap). */
export function placeBid(st, captain, bid, now) {
    const c = canBid(st, captain, bid);
    if (!c.ok)
        return c;
    const lot = st.lot;
    lot.price = bid;
    lot.leader = captain;
    lot.endsAt = Math.min(lot.startedAt + LOT_CAP_MS, Math.max(lot.endsAt, now + LOT_AFTER_BID_MS));
    return { ok: true };
}
/** A lot whose time has run out: sold to the leader, or set aside. */
export function closeLot(st, now) {
    const lot = st.lot;
    if (!lot || now < lot.endsAt)
        return null;
    st.lot = null;
    if (lot.leader) {
        const t = st.teams[lot.leader];
        t.members.push(lot.seat);
        t.coinsLeft -= lot.price;
        t.buys.push({ seat: lot.seat, price: lot.price });
        return { sold: true, seat: lot.seat, leader: lot.leader, price: lot.price };
    }
    st.unsold.push(lot.seat);
    return { sold: false, seat: lot.seat, leader: null, price: 0 };
}
/**
 * When every lot has been through the room: the set-aside ones go, for nothing, to whichever captains still have places
 * (in turn, so that nobody gets them all). Returns the placements.
 */
export function handOutUnsold(st, shuffle) {
    const out = [];
    for (const seat of shuffle([...st.unsold])) {
        const open = st.order.filter(c => openPlaces(st.teams[c]) > 0);
        if (open.length === 0)
            break;
        const cap = open.sort((a, b) => st.teams[a].members.length - st.teams[b].members.length)[0];
        st.teams[cap].members.push(seat);
        st.teams[cap].buys.push({ seat, price: 0 });
        out.push({ seat, captain: cap });
    }
    st.unsold = [];
    return out;
}
/** Each team: the captain and what they bought. Every seat is on exactly one team once the auction is over. */
export function teamSeats(st, captain) {
    const t = st.teams[captain];
    return [t.captain, ...t.members];
}
// ── The points ──────────────────────────────────────────────────────────────────
/**
 * A round, as the times came in: each seat's time (ms from "now!"), or null for no tap. A false start counts as the worst
 * time it can be. Strength is a handicap: the stronger the seat, the more is taken off its time. Returns the four quickest
 * (by adjusted time) with their points, and everybody's adjusted time for the record.
 */
export function scoreRound(times) {
    const adjusted = times.map(t => {
        // a false start is a penalty; no tap at all is the slowest there is
        const raw = t.falseStart ? FALSE_START_PENALTY_MS : t.ms ?? NO_TAP_MS;
        return { seat: t.seat, scored: t.ms !== null && !t.falseStart, adj: raw + (10 - clampStrength(t.strength)) * HANDICAP_MS };
    });
    adjusted.sort((a, b) => a.adj - b.adj || a.seat.localeCompare(b.seat));
    const points = {};
    for (const t of times)
        points[t.seat] = 0;
    let place = 0;
    for (const a of adjusted) {
        if (!a.scored || place >= POINTS.length)
            continue;
        points[a.seat] = POINTS[place];
        place++;
    }
    return { points, order: adjusted.map(a => a.seat) };
}
/** A bot's reaction: a little better for a stronger bot, with some luck. Deterministic for a given draw. */
export function botTime(strength, roll) {
    return Math.round(260 + roll * 420 - (clampStrength(strength) - 5) * 18);
}
/** Every team's total, and who won (the highest total; a tie shares it). */
export function teamResults(st, points) {
    const teams = st.order.map(c => {
        const seats = teamSeats(st, c);
        const t = st.teams[c];
        return { captain: c, members: [...t.members], points: seats.reduce((s, id) => s + (points[id] ?? 0), 0), spent: t.buys.reduce((s, b) => s + b.price, 0) };
    });
    const best = Math.max(0, ...teams.map(t => t.points));
    return { teams, winners: teams.filter(t => t.points === best && best > 0).map(t => t.captain) };
}
//# sourceMappingURL=aucCore.js.map