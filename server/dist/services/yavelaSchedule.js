/**
 * ყაველას თავგადასავალი — what falls, when, and where, from one number.
 *
 * Medals and cups fall from the top; "საფრთხე" and "დანებებული შავი" fall with them. Everybody in a
 * room is given the same seed, so every phone draws the same rain at the same moment and the
 * contest is about hands, not luck. The server keeps the same list for the other reason: whatever a
 * phone says it caught, it cannot have caught more than was ever going to reach it.
 *
 * KEEP IN SYNC. This file exists twice — client/src/components/yavela/yavelaSchedule.ts and
 * server/src/services/yavelaSchedule.ts — because the two packages share no code. Both are tested
 * against the same fixture, so a change made to one and not the other fails a test, not a player.
 *
 * Nothing in here may use Math.sin, Math.pow or the like: those are allowed to differ in the last
 * bit from one engine to the next, and the schedule has to come out identical on all of them.
 * Plain arithmetic is exact, so plain arithmetic it is.
 */
/** The arena is a fixed 360 × 640 world, scaled to whatever screen it is shown on. */
export const ARENA_W = 360;
export const ARENA_H = 640;
export const ROUND_MS = 60000;
export const LIVES = 3;
/** After a hit nothing else can hurt for this long, so a wall of hazards costs one life, not three. */
export const INVULN_MS = 1200;
/** The picture of him is 60 × 88; only the middle of it can be hit. */
export const PLAYER_W = 60;
export const PLAYER_H = 88;
export const PLAYER_TOP = ARENA_H - PLAYER_H - 14;
export const HIT_HALF_W = 24;
export const HIT_TOP = PLAYER_TOP + 8;
export const HIT_BOTTOM = ARENA_H - 18;
export const GOODS = ['bronze', 'silver', 'gold', 'cup'];
export const BADS = ['danger', 'surrender'];
export const isBad = (k) => k === 'danger' || k === 'surrender';
/** What each is worth. A cup is the one that matters. */
export const POINTS = { bronze: 1, silver: 3, gold: 5, cup: 10 };
/** The words on the two things that must not be touched — exactly as they are to be written. */
export const BAD_LABEL = { danger: 'საფრთხე', surrender: 'დანებებული შავი' };
export const SIZE = {
    bronze: { w: 44, h: 44 }, silver: { w: 44, h: 44 }, gold: { w: 46, h: 46 }, cup: { w: 50, h: 54 },
    danger: { w: 92, h: 50 }, surrender: { w: 100, h: 50 },
};
export const emptyCounts = () => ({ bronze: 0, silver: 0, gold: 0, cup: 0 });
export function pointsOf(c) {
    return c.bronze * POINTS.bronze + c.silver * POINTS.silver + c.gold * POINTS.gold + c.cup * POINTS.cup;
}
/** A small, fast generator whose every step is integer arithmetic: the same numbers on every engine. */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const ORDER = ['cup', 'gold', 'silver', 'bronze', 'danger', 'surrender'];
const SPEED_OF = { bronze: 1, silver: 1.05, gold: 1.12, cup: 1.2, danger: 1, surrender: 0.95 };
/** The first twelve seconds are gentler: somebody who has just learnt where his thumb goes is not ambushed. */
const WARM_UP_MS = 12000;
function pickKind(roll, p, sinceCup, t) {
    // A cup is rare: never two within five seconds, and only about one in thirty after that.
    const warm = 0.35 + 0.65 * Math.min(1, t / WARM_UP_MS);
    const weight = {
        cup: sinceCup > 5000 ? 0.035 : 0, gold: 0.07, silver: 0.14, bronze: 0.34,
        danger: (0.22 + 0.08 * p) * warm, surrender: (0.20 + 0.06 * p) * warm,
    };
    let total = 0;
    for (const k of ORDER)
        total += weight[k];
    let x = roll * total;
    for (const k of ORDER) {
        x -= weight[k];
        if (x < 0)
            return k;
    }
    return 'bronze';
}
/**
 * Can this go here? Two hazards close together in time must be far apart across — wide enough that
 * he always fits between them — and nothing is dropped on top of something that has just appeared.
 */
function fits(items, kind, t, x, w) {
    for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        const dt = t - it.t;
        if (dt >= 600)
            break;
        if (isBad(kind) && isBad(it.kind) && Math.abs(x - it.x) < 190)
            return false;
        if (dt < 240 && Math.abs(x - it.x) < (w + it.w) / 2 + 8)
            return false;
    }
    return true;
}
/** The whole round, in the order things appear. */
export function makeSchedule(seed, durationMs = ROUND_MS) {
    const r = mulberry32(seed);
    const items = [];
    let t = 700;
    let lastCup = -1e9;
    let id = 0;
    while (t < durationMs) {
        const p = t / durationMs;
        let kind = pickKind(r(), p, t - lastCup, t);
        let size = SIZE[kind];
        let x = 0;
        let placed = false;
        for (let tries = 0; tries < 8 && !placed; tries++) {
            x = Math.round(size.w / 2 + 10 + r() * (ARENA_W - size.w - 20));
            placed = fits(items, kind, t, x, size.w);
        }
        if (!placed && isBad(kind)) {
            // No room for a hazard that is fair to dodge: a medal goes there instead.
            kind = 'bronze';
            size = SIZE.bronze;
            x = Math.round(size.w / 2 + 10 + r() * (ARENA_W - size.w - 20));
        }
        if (kind === 'cup')
            lastCup = t;
        const vy = Math.round((190 + 190 * p) * SPEED_OF[kind] * (0.92 + 0.16 * r()));
        items.push({ id: id++, kind, t, x, vy, w: size.w, h: size.h, arrive: t + Math.round(1000 * PLAYER_TOP / vy) });
        t += Math.round((660 - 340 * p) * (0.75 + 0.5 * r()));
    }
    return items;
}
/**
 * How much could have reached him by `ms` — the ceiling on any claim made at that moment.
 * Goods are counted per kind; hazards together.
 */
export function arrived(schedule, ms) {
    const counts = emptyCounts();
    let hazards = 0;
    for (const it of schedule) {
        if (it.arrive > ms)
            continue;
        if (isBad(it.kind))
            hazards++;
        else
            counts[it.kind]++;
    }
    return { counts, hazards };
}
/** The ranks, by hands played — played, not won: that is the whole joke. */
export const RANKS = [
    { min: 0, name: 'ახალბედა', color: '#9aa4b2' },
    { min: 5, name: 'Soldato', color: '#cd7f32' },
    { min: 15, name: 'Capo', color: '#c7cfda' },
    { min: 40, name: 'Consigliere', color: '#3d8bff' },
    { min: 100, name: 'Underboss', color: '#a855f7' },
    { min: 250, name: 'Don', color: '#ffd24a' },
];
export function rankOf(rounds) {
    let index = 0;
    for (let i = 0; i < RANKS.length; i++)
        if (rounds >= RANKS[i].min)
            index = i;
    const r = RANKS[index];
    const n = RANKS[index + 1];
    return { index, name: r.name, color: r.color, next: n ? { name: n.name, at: n.min } : null };
}
//# sourceMappingURL=yavelaSchedule.js.map