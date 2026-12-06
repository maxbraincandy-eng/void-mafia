/**
 * ყინულის ბიძგი — the rules and the physics of one round, and nothing else.
 *
 * Four of them (Sensei on a Mercedes, Yavela on a blue star, Mazana on a frying pan, Toko on a herring) slide about
 * on a round slab of ice in the sea and push each other off it. The ice has an edge of blocks round it; the first time
 * anyone is slammed into a block it breaks there, and a gap is a way out. Whoever is pushed through a gap does not fall
 * at once: they hang by the edge, flailing, and can pull themselves back with a dodge — if the dodge has come back —
 * but not if somebody hits them again, and not if the time runs out. The last one on the ice (or the last team) wins
 * the round and takes a trophy; five trophies win the match.
 *
 * THE SAME FILE RUNS ON THE SERVER AND ON THE PHONE (server/src/services/iceCore.ts is a copy of this one, and a test
 * fails the moment they differ). The server plays the round — every body, every collision — and sends where everything
 * is; the phone plays its own body ahead of what it has been told (so that a touch is answered at once) and is put right
 * by every message. Nothing here draws, listens or reads a clock.
 *
 * Units are the arena's: the ice is 300 from its middle to its blocks. A second is a second.
 */
// ── The numbers ─────────────────────────────────────────────────────────────
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export const ENGINE = 1;
/** From the middle of the ice to the inside of the blocks. */
export const R_PLAY = 300;
/** The blocks round the edge. */
export const SEGMENTS = 20;
export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const SUBSTEPS = 2;
/** A round lasts this long; then the ice starts to melt in from the edge, so that somebody has to win. */
export const ROUND_SECS = 240;
export const COUNT_SECS = 3.5;
export const OVER_SECS = 3.4;
/** Trophies that win the match. */
export const WINS_TO_WIN = 5;
export const BODY_R = 24;
export const ACC = 600;
/** How quickly the ice lets a body slow down by itself: a body left alone loses about 85% of its speed in a second. */
export const FRIC = 2.0;
/** Nothing goes faster than this. */
export const V_HARD = 860;
/** A dodge costs this much of the bar (which holds 1), and the bar fills at STAMINA_REGEN a second. */
export const DASH_COST = 0.5;
export const STAMINA_REGEN = 0.26;
/** What a dodge adds to the speed, in the direction being steered. */
export const DASH_KICK = 340;
/** For this long after a dodge a body hits harder: it is ramming. */
export const CHARGE_SECS = 0.4;
export const CHARGE_BONUS = 1.4;
export const E_BODY = 0.88;
export const E_WALL = 0.6;
/** A block breaks when a body hits it at least this fast. */
export const BREAK_V = 70;
export const HANG_SECS = 1.5;
/** Somebody who has just been pushed over the edge cannot be knocked down for this long: they get a moment to grab the ice. */
export const HANG_GUARD = 0.35;
export const FALL_SECS = 1.0;
/** What pulls a body back from the edge when it saves itself, and how long it is then safe from being hung again. */
/** Pulling itself back needs this much of the bar (a dodge needs half): somebody who has just dodged twice has nothing left to save themselves with. */
export const RECOVER_COST = 0.6;
export const RECOVER_KICK = 380;
export const RECOVER_INV = 1.0;
/** How far past the edge of the ice a body's middle must go for it to go over. */
export const EDGE_OUT = 4;
export const BOMB_FUSE = 5;
/** Passed on, a bomb has at least this long left — enough to pass it again. */
export const BOMB_PASS_MIN = 1.6;
export const BOMB_BLAST_R = 150;
export const BOMB_BLAST_KICK = 520;
export const ROCKET_SPEED = 620;
export const ROCKET_KICK = 640;
export const ROCKET_LIFE = 1.5;
export const ROCKET_STUN = 0.5;
export const CRATE_R = 20;
export const MAX_CRATES = 3;
export const CRATE_DROP_SECS = 1.2;
export const GROW_SIZE = 1.55;
export const SHRINK_SIZE = 0.62;
export const GROW_SECS = 10;
export const SHRINK_SECS = 8;
export const TURBO_SECS = 6;
export const SHIELD_SECS = 7;
export const ENERGY_SECS = 8;
export const SHRINK_EDGE_SPEED = 11;
export const MIN_RADIUS = 20;
export const CHARS = ['sensei', 'yavela', 'mazana', 'toko'];
export const CHAR_NAMES = { sensei: 'სენსეი', yavela: 'ყაველა', mazana: 'მაზანა', toko: 'თოკო' };
export const CRATE_KINDS = ['grow', 'shrink', 'bomb', 'rocket', 'turbo', 'shield', 'energy', 'repair'];
/** How often each kind comes down, relative to the others. */
const CRATE_WEIGHT = { grow: 18, shrink: 12, bomb: 9, rocket: 16, turbo: 12, shield: 10, energy: 10, repair: 8 };
export const noInput = () => ({ x: 0, y: 0, dash: 0, fire: 0 });
// ── Small things ────────────────────────────────────────────────────────────
const TAU = Math.PI * 2;
const hyp = (x, y) => Math.sqrt(x * x + y * y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** mulberry32, kept in the world: the crates come down the same way for the same seed. */
export function random(w) {
    w.rng = (w.rng + 0x6d2b79f5) | 0;
    let t = Math.imul(w.rng ^ (w.rng >>> 15), 1 | w.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const radiusOf = (b) => BODY_R * b.size;
/** A shielded body is as good as heavy: it hardly moves when hit, and sends the one who hits it back. */
export const massOf = (b) => b.size * b.size * (b.shield > 0 ? 3.5 : 1);
export const dashCost = (b) => (b.turbo > 0 ? DASH_COST * 0.5 : DASH_COST);
export const isHere = (b) => b.state === 'alive' || b.state === 'hang';
/** Which block of the edge a place is in (0 to SEGMENTS−1, going round from the left). */
export function segOf(x, y) {
    const a = Math.atan2(y, x) + Math.PI; // 0 … 2π
    return Math.min(SEGMENTS - 1, Math.floor((a / TAU) * SEGMENTS));
}
/** The middle of block `s`, as an angle. */
export const segAngle = (s) => ((s + 0.5) / SEGMENTS) * TAU - Math.PI;
/** Where seat `i` of `n` starts: spread round the ice, facing its middle. */
export function spawnOf(i, n) {
    const a = -Math.PI / 2 + ((i + 0.5) * TAU) / Math.max(1, n);
    const r = 185;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, facing: a + Math.PI };
}
function makeBody(i, n, seat) {
    const s = spawnOf(i, n);
    return {
        id: i, char: seat.char, team: seat.team, x: s.x, y: s.y, vx: 0, vy: 0, size: 1, state: 'alive', stateT: 0, hangAngle: 0, stamina: 1,
        charging: 0, stun: 0, inv: 0, passT: 0, grow: 0, shrink: 0, turbo: 0, shield: 0, energy: 0, bomb: 0, rockets: 0, facing: s.facing,
    };
}
/** A new round: everybody in their place, the ice whole, the clock at full. `seed` decides what comes down and where. */
export function newWorld(seats, seed) {
    return {
        t: 0, rng: seed | 0, phase: 'count', phaseT: COUNT_SECS, clock: ROUND_SECS, sudden: false, radius: R_PLAY,
        bodies: seats.map((s, i) => makeBody(i, seats.length, s)), seg: Array.from({ length: SEGMENTS }, () => true),
        crates: [], rockets: [], nextCrate: 5, nextId: 1, events: [], winner: -1,
    };
}
/** Take (and forget) what has happened since the last time. */
export function drain(w) {
    const e = w.events;
    w.events = [];
    return e;
}
const emit = (w, e) => { if (w.events.length < 300)
    w.events.push(e); };
// ── One body, on its own ────────────────────────────────────────────────────
/** The way a body is being steered: the thumb's, or failing that where it is already going. */
function steer(b, inp) {
    const l = hyp(inp.x, inp.y);
    if (l > 0.2)
        return { x: inp.x / Math.max(1, l), y: inp.y / Math.max(1, l), on: true };
    const v = hyp(b.vx, b.vy);
    if (v > 20)
        return { x: b.vx / v, y: b.vy / v, on: false };
    return { x: Math.cos(b.facing), y: Math.sin(b.facing), on: false };
}
/** Time passing for one body: its effects wearing off, its bar filling, its size easing to what it should be. */
function ageBody(b, h) {
    b.charging = Math.max(0, b.charging - h);
    b.stun = Math.max(0, b.stun - h);
    b.inv = Math.max(0, b.inv - h);
    b.passT = Math.max(0, b.passT - h);
    b.grow = Math.max(0, b.grow - h);
    b.shrink = Math.max(0, b.shrink - h);
    b.turbo = Math.max(0, b.turbo - h);
    b.shield = Math.max(0, b.shield - h);
    b.energy = Math.max(0, b.energy - h);
    if (b.state === 'alive' || b.state === 'hang')
        b.stamina = Math.min(1, b.stamina + STAMINA_REGEN * (b.energy > 0 ? 3 : 1) * h);
    const want = b.grow > 0 ? GROW_SIZE : b.shrink > 0 ? SHRINK_SIZE : 1;
    b.size += (want - b.size) * Math.min(1, 6 * h);
    if (Math.abs(b.size - want) < 0.002)
        b.size = want;
}
/** Steer, slide and wear down the speed — the part of a body's life that needs nobody else. Collisions come after. */
function glide(b, inp, h, canSteer) {
    if (canSteer) {
        const s = steer(b, inp);
        if (s.on) {
            const acc = ACC * (b.turbo > 0 ? 1.5 : 1) * Math.min(1, hyp(inp.x, inp.y));
            b.vx += s.x * acc * h;
            b.vy += s.y * acc * h;
            b.facing = Math.atan2(s.y, s.x);
        }
        else if (hyp(b.vx, b.vy) > 40)
            b.facing = Math.atan2(b.vy, b.vx);
    }
    const k = Math.exp(-FRIC * h);
    b.vx *= k;
    b.vy *= k;
    const v = hyp(b.vx, b.vy);
    if (v > V_HARD) {
        b.vx *= V_HARD / v;
        b.vy *= V_HARD / v;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
}
/**
 * What a phone does with its own body between two messages from the server: steer it, let it slide, and keep it behind the
 * blocks that are still whole. No other body is looked at, so a hit it cannot see is only found out about when the server says.
 */
export function predictBody(b, inp, dt, w) {
    if (b.state !== 'alive')
        return;
    const h = dt / SUBSTEPS;
    for (let k = 0; k < SUBSTEPS; k++) {
        ageBody(b, h);
        glide(b, inp, h, b.stun <= 0);
        if (k === 0 && inp.dash > 0 && b.stun <= 0 && b.stamina >= dashCost(b)) {
            const s = steer(b, inp);
            b.stamina -= dashCost(b);
            b.vx += s.x * DASH_KICK;
            b.vy += s.y * DASH_KICK;
            b.charging = CHARGE_SECS;
        }
        const d = hyp(b.x, b.y), r = radiusOf(b), lim = w.radius;
        if (!w.sudden && d + r > lim && w.seg[segOf(b.x, b.y)]) {
            const nx = b.x / d, ny = b.y / d, vn = b.vx * nx + b.vy * ny;
            if (vn > 0) {
                b.vx -= (1 + E_WALL) * vn * nx;
                b.vy -= (1 + E_WALL) * vn * ny;
            }
            b.x = nx * (lim - r);
            b.y = ny * (lim - r);
        }
    }
}
// ── The step ────────────────────────────────────────────────────────────────
function pickKind(w) {
    let total = 0;
    for (const k of CRATE_KINDS)
        total += CRATE_WEIGHT[k];
    let x = random(w) * total;
    for (const k of CRATE_KINDS) {
        x -= CRATE_WEIGHT[k];
        if (x < 0)
            return k;
    }
    return 'grow';
}
function dropCrate(w) {
    for (let tries = 0; tries < 12; tries++) {
        const a = random(w) * TAU, r = Math.sqrt(random(w)) * (w.radius - 90);
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (w.crates.some(c => hyp(c.x - x, c.y - y) < 80))
            continue;
        if (w.bodies.some(b => isHere(b) && hyp(b.x - x, b.y - y) < radiusOf(b) + 50))
            continue;
        const c = { id: w.nextId++, kind: pickKind(w), x, y, drop: CRATE_DROP_SECS };
        w.crates.push(c);
        emit(w, { k: 'drop', id: c.id, kind: c.kind, x, y });
        return;
    }
}
function goOver(w, b, why) {
    if (b.state === 'fall' || b.state === 'dead')
        return;
    b.state = 'fall';
    b.stateT = 0;
    b.bomb = 0;
    b.rockets = 0;
    emit(w, { k: 'fall', i: b.id, why });
}
/** Somebody leaves in the middle of a round: their body is gone from the ice (and takes a bomb it holds with it). */
export function forfeit(w, i) {
    const b = w.bodies[i];
    if (b && isHere(b))
        goOver(w, b, 'edge');
}
function startHang(w, b, ang) {
    b.state = 'hang';
    b.stateT = 0;
    b.hangAngle = ang;
    b.vx = 0;
    b.vy = 0;
    b.x = Math.cos(ang) * (w.radius + 2);
    b.y = Math.sin(ang) * (w.radius + 2);
    emit(w, { k: 'hang', i: b.id });
}
function applyCrate(w, b, c) {
    switch (c.kind) {
        case 'grow':
            b.grow = GROW_SECS;
            b.shrink = 0;
            break;
        case 'shrink':
            b.shrink = SHRINK_SECS;
            b.grow = 0;
            break;
        case 'bomb':
            if (b.bomb <= 0)
                b.bomb = BOMB_FUSE;
            break;
        case 'rocket':
            b.rockets = Math.min(3, b.rockets + 2);
            break;
        case 'turbo':
            b.turbo = TURBO_SECS;
            break;
        case 'shield':
            b.shield = SHIELD_SECS;
            break;
        case 'energy':
            b.energy = ENERGY_SECS;
            b.stamina = 1;
            break;
        case 'repair': {
            // the two blocks nearest to where it is picked up that are broken
            const mine = segOf(b.x, b.y);
            const gone = w.seg.map((ok, s) => (ok ? -1 : s)).filter(s => s >= 0).sort((p, q) => Math.min(Math.abs(p - mine), SEGMENTS - Math.abs(p - mine)) - Math.min(Math.abs(q - mine), SEGMENTS - Math.abs(q - mine)));
            for (const s of gone.slice(0, 2)) {
                w.seg[s] = true;
                emit(w, { k: 'repair', s });
            }
            break;
        }
    }
}
/** Two bodies that touch: the push, the bomb that changes hands, and a hanging body that is hit and goes. */
function collide(w, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy), rr = radiusOf(a) + radiusOf(b);
    if (d >= rr || d < 1e-6)
        return;
    // somebody hanging by the edge is not pushed: whoever touches them sends them down
    if (a.state === 'hang' || b.state === 'hang') {
        const hung = a.state === 'hang' ? a : b, other = hung === a ? b : a;
        if (other.state === 'alive' && other.team !== hung.team && hung.stateT >= HANG_GUARD)
            goOver(w, hung, 'hit');
        return;
    }
    const nx = dx / d, ny = dy / d;
    const wa = 1 / massOf(a), wb = 1 / massOf(b);
    const over = rr - d;
    a.x -= nx * over * (wa / (wa + wb));
    a.y -= ny * over * (wa / (wa + wb));
    b.x += nx * over * (wb / (wa + wb));
    b.y += ny * over * (wb / (wa + wb));
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0)
        return;
    const imp = (-(1 + E_BODY) * vn) / (wa + wb);
    // whoever has just dodged is ramming, and what the other takes is more
    const toB = a.charging > 0 ? CHARGE_BONUS : 1, toA = b.charging > 0 ? CHARGE_BONUS : 1;
    b.vx += imp * toB * wb * nx;
    b.vy += imp * toB * wb * ny;
    a.vx -= imp * toA * wa * nx;
    a.vy -= imp * toA * wa * ny;
    if (a.charging > 0 && b.shield <= 0)
        b.stun = Math.max(b.stun, 0.22);
    if (b.charging > 0 && a.shield <= 0)
        a.stun = Math.max(a.stun, 0.22);
    emit(w, { k: 'bump', i: a.id, j: b.id, v: -vn, x: a.x + nx * radiusOf(a), y: a.y + ny * radiusOf(a) });
    // a bomb is a hot potato: whoever holds it and touches somebody else (not their own side) hands it on
    for (const [from, to] of [[a, b], [b, a]]) {
        if (from.bomb > 0 && to.bomb <= 0 && to.passT <= 0 && from.team !== to.team) {
            to.bomb = Math.max(from.bomb, BOMB_PASS_MIN);
            from.bomb = 0;
            from.passT = 0.8;
            to.passT = 0.8;
            emit(w, { k: 'pass', from: from.id, to: to.id });
        }
    }
}
/** The blocks, and the edge behind them. */
function atEdge(w, b) {
    if (b.state !== 'alive')
        return;
    const d = hyp(b.x, b.y), r = radiusOf(b), lim = w.radius;
    if (w.sudden) {
        // the ice is melting: whoever is beyond it goes
        if (d > lim)
            goOver(w, b, 'melt');
        return;
    }
    if (d + r <= lim)
        return;
    const nx = b.x / Math.max(d, 1e-6), ny = b.y / Math.max(d, 1e-6);
    const s = segOf(b.x, b.y);
    if (w.seg[s]) {
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) {
            if (vn >= BREAK_V) {
                w.seg[s] = false;
                emit(w, { k: 'break', s, x: nx * lim, y: ny * lim });
            }
            b.vx -= (1 + E_WALL) * vn * nx;
            b.vy -= (1 + E_WALL) * vn * ny;
        }
        b.x = nx * (lim - r);
        b.y = ny * (lim - r);
        return;
    }
    // a gap: the way out, and over once the middle of the body is past the edge — unless it has just saved itself
    if (b.inv > 0) {
        if (d + r > lim + 30) {
            b.x = nx * (lim + 30 - r);
            b.y = ny * (lim + 30 - r);
            b.vx *= 0.5;
            b.vy *= 0.5;
        }
        return;
    }
    if (d > lim + EDGE_OUT)
        startHang(w, b, Math.atan2(b.y, b.x));
}
function rocketsMove(w, h) {
    for (const rk of w.rockets) {
        rk.x += rk.vx * h;
        rk.y += rk.vy * h;
        rk.life -= h;
        const owner = w.bodies[rk.owner];
        for (const b of w.bodies) {
            if (!isHere(b) || b.id === rk.owner || (owner && b.team === owner.team))
                continue;
            if (hyp(b.x - rk.x, b.y - rk.y) > radiusOf(b) + 12)
                continue;
            rk.life = 0;
            emit(w, { k: 'rocket_hit', i: rk.owner, j: b.id, x: rk.x, y: rk.y });
            if (b.shield > 0)
                break;
            if (b.state === 'hang') {
                goOver(w, b, 'rocket');
                break;
            }
            const v = hyp(rk.vx, rk.vy) || 1;
            b.vx += (rk.vx / v) * (ROCKET_KICK / b.size);
            b.vy += (rk.vy / v) * (ROCKET_KICK / b.size);
            b.stun = Math.max(b.stun, ROCKET_STUN);
            break;
        }
        if (rk.life > 0 && !w.sudden && hyp(rk.x, rk.y) >= R_PLAY) {
            // it hits the blocks, and breaks the one it hits
            const s = segOf(rk.x, rk.y);
            rk.life = 0;
            if (w.seg[s]) {
                w.seg[s] = false;
                emit(w, { k: 'break', s, x: rk.x, y: rk.y });
            }
        }
    }
    w.rockets = w.rockets.filter(r => r.life > 0);
}
function explode(w, b) {
    emit(w, { k: 'boom', i: b.id, x: b.x, y: b.y });
    for (const o of w.bodies) {
        if (o === b || !isHere(o))
            continue;
        const dx = o.x - b.x, dy = o.y - b.y, d = hyp(dx, dy);
        if (d > BOMB_BLAST_R)
            continue;
        if (o.state === 'hang') {
            goOver(w, o, 'bomb');
            continue;
        }
        const k = (1 - d / BOMB_BLAST_R) * (BOMB_BLAST_KICK / o.size) / Math.max(d, 1);
        o.vx += dx * k;
        o.vy += dy * k;
    }
    goOver(w, b, 'bomb');
}
function substep(w, inputs, h, first) {
    // the phases
    if (w.phase === 'count') {
        w.phaseT -= h;
        if (w.phaseT <= 0) {
            w.phase = 'play';
            w.phaseT = 0;
            emit(w, { k: 'go' });
        }
    }
    const playing = w.phase === 'play';
    if (playing && !w.sudden) {
        w.clock -= h;
        if (w.clock <= 0) {
            w.clock = 0;
            w.sudden = true;
            emit(w, { k: 'sudden' });
        }
    }
    if (w.sudden && w.phase !== 'count')
        w.radius = Math.max(MIN_RADIUS, w.radius - SHRINK_EDGE_SPEED * h);
    // what comes down
    if (playing && !w.sudden) {
        w.nextCrate -= h;
        if (w.nextCrate <= 0) {
            if (w.crates.length < MAX_CRATES)
                dropCrate(w);
            w.nextCrate = 3.5 + random(w) * 3.5;
        }
    }
    for (const c of w.crates)
        c.drop = Math.max(0, c.drop - h);
    // the bodies, one by one
    for (const b of w.bodies) {
        const inp = inputs[b.id] ?? noInput();
        ageBody(b, h);
        if (b.state === 'fall') {
            b.stateT += h;
            b.x += b.vx * h;
            b.y += b.vy * h;
            const k = Math.exp(-FRIC * h);
            b.vx *= k;
            b.vy *= k;
            if (b.stateT >= FALL_SECS)
                b.state = 'dead';
            continue;
        }
        if (b.state === 'dead')
            continue;
        // a bomb counts down in whoever holds it, hanging or not
        if (b.bomb > 0 && playing) {
            b.bomb -= h;
            if (b.bomb <= 0) {
                b.bomb = 0;
                explode(w, b);
                continue;
            }
        }
        if (b.state === 'hang') {
            b.stateT += h;
            if (first && inp.dash > 0 && playing && b.stamina >= RECOVER_COST) {
                // pulling itself back: only if the dodge has come back
                b.stamina -= RECOVER_COST;
                b.state = 'alive';
                b.stateT = 0;
                b.inv = RECOVER_INV;
                const a = b.hangAngle;
                b.vx = -Math.cos(a) * RECOVER_KICK;
                b.vy = -Math.sin(a) * RECOVER_KICK;
                b.x = Math.cos(a) * (w.radius - radiusOf(b) - 4);
                b.y = Math.sin(a) * (w.radius - radiusOf(b) - 4);
                b.facing = Math.atan2(b.vy, b.vx);
                emit(w, { k: 'save', i: b.id });
            }
            else if (b.stateT >= HANG_SECS)
                goOver(w, b, 'edge');
            continue;
        }
        // alive
        const canMove = playing || w.phase === 'over';
        glide(b, inp, h, canMove && b.stun <= 0 && w.phase !== 'over');
        if (first && playing && b.stun <= 0) {
            if (inp.dash > 0 && b.stamina >= dashCost(b)) {
                const s = steer(b, inp);
                b.stamina -= dashCost(b);
                b.vx += s.x * DASH_KICK;
                b.vy += s.y * DASH_KICK;
                b.charging = CHARGE_SECS;
                emit(w, { k: 'dash', i: b.id });
            }
            if (inp.fire > 0 && b.rockets > 0) {
                b.rockets--;
                const dx = Math.cos(b.facing), dy = Math.sin(b.facing);
                const id = w.nextId++;
                w.rockets.push({ id, owner: b.id, x: b.x + dx * (radiusOf(b) + 10), y: b.y + dy * (radiusOf(b) + 10), vx: dx * ROCKET_SPEED, vy: dy * ROCKET_SPEED, life: ROCKET_LIFE });
                emit(w, { k: 'fire', i: b.id, x: b.x, y: b.y });
            }
        }
    }
    // bodies against bodies
    for (let i = 0; i < w.bodies.length; i++) {
        const a = w.bodies[i];
        if (!isHere(a))
            continue;
        for (let j = i + 1; j < w.bodies.length; j++) {
            const b = w.bodies[j];
            if (isHere(b))
                collide(w, a, b);
        }
    }
    for (const b of w.bodies)
        atEdge(w, b);
    rocketsMove(w, h);
    // what is picked up
    if (playing) {
        for (const b of w.bodies) {
            if (b.state !== 'alive')
                continue;
            for (const c of w.crates) {
                if (c.drop > 0 || c.id < 0)
                    continue;
                if (hyp(b.x - c.x, b.y - c.y) > radiusOf(b) + CRATE_R)
                    continue;
                applyCrate(w, b, c);
                emit(w, { k: 'pick', i: b.id, kind: c.kind, x: c.x, y: c.y });
                c.id = -c.id; // taken: removed below
            }
        }
        w.crates = w.crates.filter(c => c.id > 0);
    }
    // the end of the round: when one side — or nobody — is left on the ice
    if (playing) {
        const sides = new Set(w.bodies.filter(isHere).map(b => b.team));
        if (sides.size <= 1) {
            w.phase = 'over';
            w.phaseT = OVER_SECS;
            w.winner = sides.size === 1 ? [...sides][0] : -1;
            emit(w, { k: 'win', team: w.winner });
        }
    }
    else if (w.phase === 'over')
        w.phaseT = Math.max(0, w.phaseT - h);
    w.t += h;
}
/** Play `dt` seconds of the round. `inputs[i]` is what body `i` was doing: its dodge and fire presses count once. */
export function step(w, inputs, dt = DT) {
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++)
        substep(w, inputs, h, s === 0);
}
/** Whether the round is finished (the winner shown for a while, and the next one can be made). */
export const roundOver = (w) => w.phase === 'over' && w.phaseT <= 0;
// ── What goes over the wire ─────────────────────────────────────────────────
const STATE_CODE = { alive: 0, hang: 1, fall: 2, dead: 3 };
const STATE_NAME = ['alive', 'hang', 'fall', 'dead'];
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
/** The flags: ramming, grown, shrunk, turbo, shield, energy, safe. */
const F = { charging: 1, grow: 2, shrink: 4, turbo: 8, shield: 16, energy: 32, inv: 64 };
export function pack(w) {
    let sg = 0;
    for (let s = 0; s < SEGMENTS; s++)
        if (w.seg[s])
            sg |= 1 << s;
    return {
        t: r2(w.t), ph: w.phase, pt: r2(w.phaseT), cl: r1(w.clock), sd: w.sudden, rd: r1(w.radius), sg,
        b: w.bodies.map(b => [
            b.id, r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), STATE_CODE[b.state], r2(b.size), r2(b.stamina), r2(b.facing), r1(b.bomb), b.rockets, r2(b.stun),
            (b.charging > 0 ? F.charging : 0) | (b.grow > 0 ? F.grow : 0) | (b.shrink > 0 ? F.shrink : 0) | (b.turbo > 0 ? F.turbo : 0) | (b.shield > 0 ? F.shield : 0) | (b.energy > 0 ? F.energy : 0) | (b.inv > 0 ? F.inv : 0),
            r2(b.hangAngle),
        ]),
        c: w.crates.map(c => [c.id, CRATE_KINDS.indexOf(c.kind), r1(c.x), r1(c.y), r2(c.drop)]),
        r: w.rockets.map(r => [r.id, r1(r.x), r1(r.y), r1(r.vx), r1(r.vy), r.owner]),
    };
}
/** A body as the snapshot says it is (what the phone knows of everybody it does not play itself). */
export function bodyFrom(s, was, seat) {
    const f = s[12];
    const base = was ?? makeBody(s[0], 4, seat ?? { char: 'sensei', team: s[0] });
    return {
        ...base, id: s[0], x: s[1], y: s[2], vx: s[3], vy: s[4], state: STATE_NAME[s[5]] ?? 'alive', size: s[6], stamina: s[7], facing: s[8], bomb: s[9], rockets: s[10],
        stun: s[11], charging: f & F.charging ? 0.2 : 0, grow: f & F.grow ? 1 : 0, shrink: f & F.shrink ? 1 : 0, turbo: f & F.turbo ? 1 : 0, shield: f & F.shield ? 1 : 0,
        energy: f & F.energy ? 1 : 0, inv: f & F.inv ? 0.3 : 0, hangAngle: s[13],
    };
}
export const segFrom = (sg) => Array.from({ length: SEGMENTS }, (_, s) => (sg & (1 << s)) !== 0);
export const crateKindOf = (i) => CRATE_KINDS[i] ?? 'grow';
export const newMind = (seed = 1) => ({ aim: 0, wait: 0, fireWait: 0, rng: seed | 0 });
/** Where a body ends up if it is left alone from here: the ice slows it down by itself. */
const restOf = (b) => ({ x: b.x + b.vx / FRIC, y: b.y + b.vy / FRIC });
/**
 * What a computer player does: it goes for the nearest of the other side, rams it when it is close and lined up (above all
 * when that one is near the edge), keeps itself from sliding off — thinking of where it will stop, not only where it is —
 * takes the crates that help and leaves the ones that do not, runs from a bomb and hands its own on by ramming, fires a
 * rocket when it is lined up, and pulls itself back from the edge when it can. It is not good at it: it is slow to react
 * and sometimes wrong, more so the lower its `skill` (0 to 1).
 */
export function botInput(w, i, mind, dt = DT, skill = 0.75) {
    const b = w.bodies[i];
    const out = noInput();
    mind.wait -= dt;
    mind.fireWait -= dt;
    if (b.state === 'hang') {
        if (b.stamina >= RECOVER_COST && b.stateT >= 0.3 * (1.3 - skill))
            out.dash = 1;
        return out;
    }
    if (b.state !== 'alive' || w.phase !== 'play')
        return out;
    const d = hyp(b.x, b.y), r = radiusOf(b), lim = w.radius;
    const sp = hyp(b.vx, b.vy);
    // the nearest of the other side
    let foe = null, best = 1e9;
    for (const o of w.bodies) {
        if (o === b || !isHere(o) || o.team === b.team)
            continue;
        const dd = hyp(o.x - b.x, o.y - b.y);
        if (dd < best) {
            best = dd;
            foe = o;
        }
    }
    // where to go: at the foe — a little ahead of where it is going — or at a crate worth having
    let tx = foe ? foe.x + foe.vx * 0.2 : 0, ty = foe ? foe.y + foe.vy * 0.2 : 0;
    if (!foe || best > 170) {
        let bestC = 1e9;
        for (const c of w.crates) {
            if (c.drop > 0 || c.kind === 'bomb' || c.kind === 'shrink')
                continue;
            const dd = hyp(c.x - b.x, c.y - b.y);
            if (dd < bestC && dd < 260) {
                bestC = dd;
                tx = c.x;
                ty = c.y;
            }
        }
    }
    let ax = tx - b.x, ay = ty - b.y;
    const al = hyp(ax, ay) || 1;
    ax /= al;
    ay /= al;
    // somebody else's bomb: keep away from it
    const holder = w.bodies.find(o => o !== b && isHere(o) && o.bomb > 0 && o.team !== b.team);
    if (holder && b.bomb <= 0) {
        const hx = b.x - holder.x, hy = b.y - holder.y, hd = hyp(hx, hy) || 1;
        if (hd < 230) {
            const k = clamp((230 - hd) / 150, 0.3, 1);
            ax = ax * (1 - k) + (hx / hd) * k;
            ay = ay * (1 - k) + (hy / hd) * k;
        }
    }
    // keep from sliding off: where would it stop if it let go now? if that is too near the edge — or past a gap — brake and turn in
    const rest = restOf(b), rd = hyp(rest.x, rest.y);
    const gapThere = !w.sudden && !w.seg[segOf(rest.x, rest.y)];
    const room = lim - r - (w.sudden ? 30 : gapThere ? 55 : 8);
    if (sp > 40 && rd > room) {
        const k = clamp((rd - room) / 70, 0.35, 1);
        const bx = -b.vx / sp * 0.8 - (b.x / Math.max(d, 1)) * 0.5, by = -b.vy / sp * 0.8 - (b.y / Math.max(d, 1)) * 0.5;
        ax = ax * (1 - k) + bx * k;
        ay = ay * (1 - k) + by * k;
    }
    else if (d > lim - r - 45) {
        // standing near the edge: go in
        const k = clamp((d - (lim - r - 45)) / 45, 0.3, 1) * (gapThere || !w.seg[segOf(b.x, b.y)] ? 1 : 0.6);
        ax = ax * (1 - k) - (b.x / d) * k;
        ay = ay * (1 - k) - (b.y / d) * k;
    }
    const l = hyp(ax, ay) || 1;
    ax /= l;
    ay /= l;
    // a little wandering, so that two computer players do not do the same thing
    mind.aim = clamp(mind.aim + (random(mind) - 0.5) * 0.4 * (1.2 - skill), -0.5, 0.5);
    const c = Math.cos(mind.aim), s = Math.sin(mind.aim);
    out.x = ax * c - ay * s;
    out.y = ax * s + ay * c;
    // ramming: close, lined up, and not so as to go over the edge itself
    if (foe && b.stamina >= dashCost(b) && mind.wait <= 0 && b.stun <= 0) {
        const lined = sp < 40 ? 1 : (b.vx * (foe.x - b.x) + b.vy * (foe.y - b.y)) / (sp * Math.max(best, 1));
        const foeNearEdge = hyp(foe.x, foe.y) > lim - 100;
        const after = { x: b.x + (b.vx + out.x * DASH_KICK) * 0.55 / FRIC, y: b.y + (b.vy + out.y * DASH_KICK) * 0.55 / FRIC };
        const safe = hyp(after.x, after.y) < lim - r - (w.sudden ? 10 : 25);
        const keepBar = b.stamina >= dashCost(b) + (foeNearEdge ? 0 : 0.25 * skill);
        if (best < 150 && lined > 0.5 && (safe || b.bomb > 0) && keepBar && (foeNearEdge || b.bomb > 0 || w.sudden || random(mind) < 0.28 * skill)) {
            out.dash = 1;
            mind.wait = 0.45 + random(mind) * 0.5;
        }
    }
    if (foe && b.rockets > 0 && mind.fireWait <= 0 && best > 90 && best < 480) {
        let diff = Math.atan2(foe.y - b.y, foe.x - b.x) - b.facing;
        while (diff > Math.PI)
            diff -= TAU;
        while (diff < -Math.PI)
            diff += TAU;
        if (Math.abs(diff) < 0.22) {
            out.fire = 1;
            mind.fireWait = 0.8;
        }
    }
    return out;
}
//# sourceMappingURL=iceCore.js.map