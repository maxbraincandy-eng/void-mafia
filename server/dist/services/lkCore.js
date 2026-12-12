/**
 * ლუდო (Ludo King style) — the rules, as pure functions. No sockets, no clock, no randomness of their own: the room
 * (lkService.ts) rolls the dice and keeps the time; this file knows the board and what a roll allows.
 *
 * THE BOARD — a 15x15 grid, [row, col], a cross with arms three cells wide. The ring has 52 cells, numbered clockwise
 * from the cell after the top-left corner of the left arm. Four colours sit in the corners (the client draws the same
 * geometry — client/src/components/lk/lkGeom.ts — and a test compares the two):
 *
 *     green (1) top-left      yellow (2) top-right
 *     red   (0) bottom-left   blue   (3) bottom-right
 *
 * A piece's `pos` is relative to its own colour:   -1  in the yard
 *                                                 0..50 on the ring (0 = its coloured start cell, 50 = the cell
 *                                                       before the lane; the ring cell just behind the start is skipped)
 *                                                51..55 in its private home lane
 *                                                  56  home (done)
 * so the ring cell of a piece is (START[colour] + pos) % 52, and a piece needs 56 steps in all.
 *
 * RULES (documented decisions):
 *  - a 6 is needed to leave the yard (setting `needSix`; switched off, any roll brings a piece to its start cell);
 *  - the exact number is needed to reach home (a roll that overshoots cannot move that piece);
 *  - a 6 gives another roll; three sixes in a row forfeit the whole turn (the third 6 is not played);
 *  - landing on an opponent's lone piece on an unsafe ring cell sends it back to its yard; a capture gives another roll
 *    (setting `extraTurns`), and so does bringing a piece home;
 *  - safe cells (no capture): the four coloured start cells and the four stars, 8 cells after each start (ring 8, 21, 34, 47);
 *  - two or more pieces of one colour on one cell are a block: they cannot be captured (and do not block anybody);
 *  - nothing can be captured in a home lane; no roll that has no legal move is played, the turn simply passes;
 *  - a player who has all four pieces home takes the next place and is skipped; the game goes on until one is left.
 */
export const ENGINE = 1;
export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const COLOR_NAMES = ['წითელი', 'მწვანე', 'ყვითელი', 'ლურჯი'];
export const TRACK = 52;
export const WIN = 56;
export const START = [39, 0, 13, 26];
/** Seats are given out in this order, so that two players face each other across the board. */
export const SEAT_ORDER = [0, 2, 1, 3];
export const STARS = [8, 21, 34, 47];
export const SAFE = new Set([...START, ...STARS]);
function buildRing() {
    const r = [];
    for (let c = 1; c <= 5; c++)
        r.push([6, c]);
    for (let x = 5; x >= 0; x--)
        r.push([x, 6]);
    r.push([0, 7]);
    for (let x = 0; x <= 5; x++)
        r.push([x, 8]);
    for (let c = 9; c <= 14; c++)
        r.push([6, c]);
    r.push([7, 14]);
    for (let c = 14; c >= 9; c--)
        r.push([8, c]);
    for (let x = 9; x <= 14; x++)
        r.push([x, 8]);
    r.push([14, 7]);
    for (let x = 14; x >= 9; x--)
        r.push([x, 6]);
    for (let c = 5; c >= 0; c--)
        r.push([8, c]);
    r.push([7, 0]);
    r.push([6, 0]);
    return r;
}
export const RING = buildRing();
/** The private lane of each colour, from the ring towards the middle. */
export const HOME_LANE = [
    [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
export const DEFAULT_SETTINGS = { turnTime: 25, needSix: true, extraTurns: true, botLevel: 'normal' };
export function cleanSettings(input, base = DEFAULT_SETTINGS) {
    const i = (input && typeof input === 'object' ? input : {});
    const out = { ...base };
    if (i.turnTime === 15 || i.turnTime === 25 || i.turnTime === 40)
        out.turnTime = i.turnTime;
    if (typeof i.needSix === 'boolean')
        out.needSix = i.needSix;
    if (typeof i.extraTurns === 'boolean')
        out.extraTurns = i.extraTurns;
    if (i.botLevel === 'easy' || i.botLevel === 'normal')
        out.botLevel = i.botLevel;
    return out;
}
export const emptyTally = () => ({ captures: 0, home: 0, lost: 0, sixes: 0, moves: 0 });
export function newGame(colors, first) {
    const cs = [...new Set(colors)].sort((a, b) => a - b);
    if (cs.length < 2)
        throw new Error('two players at least');
    return {
        colors: cs,
        pos: [0, 1, 2, 3].map(c => (cs.includes(c) ? [-1, -1, -1, -1] : [])),
        turn: first !== undefined && cs.includes(first) ? first : cs[0],
        dice: null, sixes: 0, ranks: [], tally: [emptyTally(), emptyTally(), emptyTally(), emptyTally()],
    };
}
export const ringOf = (c, pos) => (START[c] + pos) % TRACK;
export const onRing = (pos) => pos >= 0 && pos <= 50;
export const isHomePiece = (pos) => pos === WIN;
export const finished = (g, c) => g.pos[c].length > 0 && g.pos[c].every(p => p === WIN);
export const progress = (g, c) => g.pos[c].reduce((s, p) => s + (p + 1), 0);
export const unfinished = (g) => g.colors.filter(c => !g.ranks.includes(c));
export const isOver = (g) => unfinished(g).length <= 1;
/** Where piece `i` of colour `c` would stand after `roll`, or null when it cannot move. */
export function target(g, c, i, roll, s) {
    const p = g.pos[c]?.[i];
    if (p === undefined || p === WIN)
        return null;
    if (p === -1)
        return roll === 6 || !s.needSix ? 0 : null;
    const n = p + roll;
    return n > WIN ? null : n;
}
export function legalMoves(g, c, roll, s) {
    const out = [];
    for (let i = 0; i < 4; i++)
        if (target(g, c, i, roll, s) !== null)
            out.push(i);
    return out;
}
/** Opponent pieces that landing on ring cell `cell` would capture: lone pieces on an unsafe cell (a block is safe). */
export function capturesAt(g, mover, cell) {
    if (SAFE.has(cell))
        return [];
    const out = [];
    for (const o of g.colors) {
        if (o === mover)
            continue;
        const here = [];
        g.pos[o].forEach((p, i) => { if (onRing(p) && ringOf(o, p) === cell)
            here.push({ color: o, piece: i, from: p }); });
        if (here.length === 1)
            out.push(here[0]);
    }
    return out;
}
/** A roll for the player whose turn it is. Three sixes in a row forfeit the turn; the caller passes it on after showing the dice. */
export function rollDice(g, value, s) {
    g.dice = value;
    g.sixes = value === 6 ? g.sixes + 1 : 0;
    if (value === 6)
        g.tally[g.turn].sixes++;
    if (g.sixes >= 3) {
        g.sixes = 0;
        return { value, legal: [], forfeit: true };
    }
    return { value, legal: legalMoves(g, g.turn, value, s), forfeit: false };
}
export function nextColor(g, from) {
    const idx = g.colors.indexOf(from);
    for (let k = 1; k <= g.colors.length; k++) {
        const c = g.colors[(idx + k) % g.colors.length];
        if (!g.ranks.includes(c))
            return c;
    }
    return from;
}
/** The turn goes to the next player still in the game. */
export function passTurn(g) { g.turn = nextColor(g, g.turn); g.sixes = 0; }
/** Plays the latest roll with piece `i` of the player whose turn it is. Throws on an illegal move. */
export function applyMove(g, i, s) {
    const c = g.turn;
    if (g.dice === null)
        throw new Error('no roll');
    const to = target(g, c, i, g.dice, s);
    if (to === null)
        throw new Error('illegal move');
    const from = g.pos[c][i];
    const captured = onRing(to) ? capturesAt(g, c, ringOf(c, to)) : [];
    g.pos[c][i] = to;
    for (const k of captured) {
        g.pos[k.color][k.piece] = -1;
        g.tally[k.color].lost++;
    }
    const t = g.tally[c];
    t.moves++;
    t.captures += captured.length;
    const home = to === WIN;
    if (home)
        t.home++;
    let place = null;
    if (finished(g, c)) {
        g.ranks.push(c);
        place = g.ranks.length;
    }
    const over = isOver(g);
    if (over)
        for (const u of unfinished(g))
            g.ranks.push(u);
    const extra = !over && place === null && (g.dice === 6 || (s.extraTurns && (captured.length > 0 || home)));
    if (!over && !extra)
        passTurn(g);
    return { color: c, piece: i, from, to, captured, home, extra, place, over };
}
/** When nobody is left who could still be playing, the rest are placed by how far they got. */
export function finishByProgress(g) {
    const rest = unfinished(g).sort((a, b) => progress(g, b) - progress(g, a) || a - b);
    g.ranks.push(...rest);
}
// ── The bot ─────────────────────────────────────────────────────────────────────
/** Is ring cell `cell` within reach (1..6 behind) of a piece of some other colour? */
export function threatened(g, c, cell) {
    if (SAFE.has(cell))
        return false;
    for (const o of g.colors) {
        if (o === c)
            continue;
        for (const p of g.pos[o]) {
            if (!onRing(p))
                continue;
            const d = (cell - ringOf(o, p) + TRACK) % TRACK;
            if (d >= 1 && d <= 6 && p + d <= 50)
                return true;
        }
    }
    return false;
}
function score(g, c, i, roll, s) {
    const from = g.pos[c][i];
    const to = target(g, c, i, roll, s);
    let v = to * 0.35;
    if (to === WIN)
        v += 100;
    else if (to > 50)
        v += 28;
    if (from === -1)
        v += 52;
    const caps = onRing(to) ? capturesAt(g, c, ringOf(c, to)) : [];
    for (const k of caps)
        v += 70 + k.from * 0.6;
    if (onRing(to)) {
        const cell = ringOf(c, to);
        if (SAFE.has(cell))
            v += 20;
        else if (threatened(g, c, cell))
            v -= 32;
        const mates = g.pos[c].filter((p, k) => k !== i && p === to).length;
        if (mates > 0 && !SAFE.has(cell))
            v += 14;
    }
    if (onRing(from)) {
        const cell = ringOf(c, from);
        if (!SAFE.has(cell) && threatened(g, c, cell))
            v += 30;
        if (SAFE.has(cell))
            v -= 6;
    }
    return v;
}
/** Which of the legal pieces a bot moves. `easy` is often careless; `normal` weighs captures, safety and getting home. */
export function chooseMove(g, c, roll, legal, s, level, rng) {
    if (legal.length === 1)
        return legal[0];
    if (level === 'easy' && rng() < 0.4)
        return legal[Math.floor(rng() * legal.length)];
    let best = legal[0], bestV = -Infinity;
    for (const i of legal) {
        const v = score(g, c, i, roll, s) + (level === 'easy' ? (rng() - 0.5) * 50 : rng() * 0.5);
        if (v > bestV) {
            bestV = v;
            best = i;
        }
    }
    return best;
}
//# sourceMappingURL=lkCore.js.map