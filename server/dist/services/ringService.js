/**
 * «ბეჭედი»: 3–16 people in a circle. Whoever holds the ring gets a question («გადაეცი ბეჭედი იმას, ვინც …») and passes
 * the ring to somebody; that one answers for it by voice, the others say whether it was deserved, and the ring is theirs.
 *
 * THE ONE SECRET: in the «საიდუმლო» mode only the holder is sent the question. Everybody else gets it among three once
 * the ring has landed, guesses, and only then is told. `stateFor` is the only thing that leaves this file for a screen.
 */
import { randomBytes } from 'crypto';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, } from './tableKit.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { hasWatchPass, isInvisible, isWatchHidden } from '../lib/stealth.js';
import { RING_QUESTIONS, RING_CATS } from './ringQuestions.js';
export const ENGINE = 1;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 16;
export const INTRO_MS = 3500;
export const GUESS_MS = 18000;
export const DEFEND_MS = 15000;
/** A holder who is offline is not waited for longer than this. */
export const AWAY_MS = 8000;
/** Fewer than three left: this long to come back before the game ends with what there is. */
export const SHORT_MS = 30000;
export const IDLE_CLOSE_MS = 90000;
export const RESULTS_RETURN_MS = 90000;
export const GUESS_POINTS = 100;
const GC_MS = 3 * 60 * 60 * 1000;
export const DEFAULT_SETTINGS = { mode: 'open', passes: 25, turnSecs: 30, cats: [...RING_CATS] };
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
const pick = (a) => a[Math.floor(rng() * a.length)];
const matches = new Map();
const playerMatch = new Map();
const code6 = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
        const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
        if (![...matches.values()].some(m => m.code === c))
            return c;
    }
};
const present = (m) => m.players.filter(p => !p.left);
const seatIn = (m, id) => m.players.find(p => p.userId === id);
/** In the circle and not walked out. */
const inCircle = (m, id) => { const p = seatIn(m, id); return !!p && !p.left && m.seats.includes(id); };
const circle = (m) => m.seats.filter(id => inCircle(m, id));
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false, ready: false, swapped: false, points: 0, correct: 0 });
// ── Rooms ───────────────────────────────────────────────────────────────────────
export const getMatch = (id) => matches.get(id) ?? null;
export function getMatchByCode(code) {
    const c = code.trim().toUpperCase();
    for (const m of matches.values())
        if (m.code === c)
            return m;
    return null;
}
export const isSpectator = (m, userId) => isWatcher(m, userId);
export function tableOf(userId) { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }
export function createMatch(hostId, socketId, nickname, who, now = Date.now()) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'lobby', phase: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, cats: [...RING_CATS] },
        seats: [], used: new Set(), turn: 0, holder: null, giver: null, question: null, done: 0, pass: null, history: [],
        deadline: 0, awayCut: false, shortSince: null, idleSince: null, final: null, createdAt: now,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('ring', hostId), nudgedAt: new Map(),
    };
    m.players.push(seatOf(hostId, socketId, nickname, who));
    matches.set(id, m);
    playerMatch.set(hostId, id);
    setTimeout(() => closeMatch(m), GC_MS).unref();
    return m;
}
function closeMatch(m) {
    matches.delete(m.id);
    for (const p of m.players)
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    for (const w of m.spectators)
        if (playerMatch.get(w.userId) === m.id)
            playerMatch.delete(w.userId);
}
/** A seat that is already mine: back in it (also after walking out of a running game). */
function sitBack(m, p, socketId) {
    p.socketId = socketId;
    p.connected = true;
    p.left = false;
    playerMatch.set(p.userId, m.id);
    m.idleSince = null;
}
export function joinMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.kicked.has(userId))
        return null;
    const there = m.players.find(p => p.userId === userId);
    if (there) {
        const back = there.left;
        sitBack(m, there, socketId);
        return { match: m, isNew: back };
    }
    if (m.status !== 'lobby') {
        const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
        if (!w)
            return null;
        playerMatch.set(userId, matchId);
        m.idleSince = null;
        return { match: m, isNew: w.isNew };
    }
    if (m.players.length >= m.maxPlayers)
        return null;
    dropWatcher(m, userId);
    m.players.push(seatOf(userId, socketId, nickname, who));
    playerMatch.set(userId, matchId);
    m.idleSince = null;
    return { match: m, isNew: true };
}
/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export const unseenAllowed = (m, userId) => !m.isPrivate || !isWatchHidden(userId) || isInvisible(userId) || hasWatchPass(userId, `ring:${m.id}`);
/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export function dropForbiddenWatchers(m) {
    const out = m.spectators.filter(s => !unseenAllowed(m, s.userId));
    for (const s of out) {
        dropWatcher(m, s.userId);
        if (playerMatch.get(s.userId) === m.id)
            playerMatch.delete(s.userId);
    }
    return out;
}
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || !hasSomeoneIn(present(m)) || m.kicked.has(userId))
        return null;
    const seat = m.players.find(p => p.userId === userId);
    if (seat) {
        sitBack(m, seat, socketId);
        return { match: m, isNew: false };
    }
    if (!unseenAllowed(m, userId))
        return null;
    const r = addWatcher(m, userId, socketId, nickname, who);
    if (!r)
        return null;
    playerMatch.set(userId, matchId);
    return { match: m, isNew: r.isNew };
}
export function leaveSpectator(matchId, userId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    dropWatcher(m, userId);
    if (playerMatch.get(userId) === matchId)
        playerMatch.delete(userId);
    if (present(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
function removePlayer(m, userId, now = Date.now()) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    // during a game and on its result screen the seat stays (the ring's story belongs to it)
    if (m.status !== 'lobby') {
        p.left = true;
        p.connected = false;
    }
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (present(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(present(m)) ?? m.hostId;
    // a leaver never stalls the ring
    if (m.status === 'play')
        advance(m, now);
    return m;
}
export function leaveMatch(matchId, userId, now) { const m = matches.get(matchId); return m ? removePlayer(m, userId, now) : null; }
export function kickFromTable(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    const target = kickTarget(m, byUserId, targetUserId);
    if (!target)
        return null;
    const wasPlayer = m.players.some(p => p.userId === targetUserId);
    return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    return m && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId, byUserId, targetUserId, now = Date.now()) {
    const m = matches.get(matchId);
    return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}
export function resumeForUser(userId, socketId) {
    const id = playerMatch.get(userId);
    const m = id ? matches.get(id) : null;
    if (!m) {
        if (id)
            playerMatch.delete(userId);
        return null;
    }
    const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
    if (!p || p.left) {
        playerMatch.delete(userId);
        return null;
    }
    p.socketId = socketId;
    p.connected = true;
    m.idleSince = null;
    return m;
}
export function disconnectSocket(socketId, now = Date.now()) {
    for (const m of matches.values()) {
        const w = m.spectators.find(s => s.socketId === socketId);
        if (w) {
            leaveSpectator(m.id, w.userId);
            return m.id;
        }
        const p = m.players.find(x => x.socketId === socketId);
        if (!p)
            continue;
        if (m.status === 'play') {
            p.connected = false;
            if (!present(m).some(h => h.connected))
                m.idleSince = m.idleSince ?? now;
            return m.id;
        }
        removePlayer(m, p.userId, now);
        return m.id;
    }
    return null;
}
export function sweepIdle(now = Date.now()) {
    const gone = [];
    for (const m of [...matches.values()]) {
        if (m.status === 'lobby')
            continue;
        if (present(m).some(h => h.connected)) {
            m.idleSince = null;
            continue;
        }
        m.idleSince = m.idleSince ?? now;
        if (now - m.idleSince >= IDLE_CLOSE_MS) {
            closeMatch(m);
            gone.push(m.id);
        }
    }
    return gone;
}
const listItem = (m) => ({
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?', playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status, mode: m.settings.mode,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const allMatches = () => [...matches.values()];
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
const no = (error) => ({ ok: false, error });
export function startBlock(m) {
    const ps = present(m);
    if (ps.length < MIN_PLAYERS)
        return `მინიმუმ ${MIN_PLAYERS} მოთამაშეა საჭირო.`;
    if (ps.some(p => !p.connected))
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    if (ps.some(p => p.userId !== m.hostId && !p.ready))
        return 'ველოდებით, სანამ ყველა დააჭერს «მზად ვარ»-ს.';
    return null;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const i = (input ?? {});
    const next = { ...m.settings };
    if (i.mode === 'open' || i.mode === 'secret')
        next.mode = i.mode;
    if ([15, 25, 40].includes(i.passes))
        next.passes = i.passes;
    if ([20, 30, 45, 60].includes(i.turnSecs))
        next.turnSecs = i.turnSecs;
    if (Array.isArray(i.cats)) {
        const cats = RING_CATS.filter(c => i.cats.includes(c));
        if (!cats.length)
            return no('ერთი კატეგორია მაინც დატოვე.');
        next.cats = cats;
    }
    m.settings = next;
    return { ok: true, match: m };
}
export function setReady(matchId, userId, on) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId);
    if (!m || !p || m.status !== 'lobby')
        return no('ახლა ვერ შეცვლი.');
    p.ready = on === true;
    return { ok: true, match: m };
}
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    m.seats = shuffle(present(m).map(p => p.userId));
    for (const p of m.players) {
        p.swapped = false;
        p.points = 0;
        p.correct = 0;
    }
    m.turn = 0;
    m.done = 0;
    m.pass = null;
    m.history = [];
    m.final = null;
    m.holder = pick(m.seats);
    m.giver = null;
    m.question = null;
    m.shortSince = null;
    m.status = 'play';
    m.phase = 'intro';
    m.deadline = now + INTRO_MS;
    return { ok: true, match: m };
}
// ── The ring ────────────────────────────────────────────────────────────────────
const pool = (m) => m.settings.cats.flatMap(cat => RING_QUESTIONS[cat].map(q => ({ q, cat })));
/** A question this table has not had yet; a long evening starts the pile over. */
function draw(m) {
    const all = pool(m);
    let free = all.filter(x => !m.used.has(x.q));
    if (!free.length) {
        m.used.clear();
        free = all.filter(x => x.q !== m.question?.q);
    }
    const got = pick(free.length ? free : all);
    m.used.add(got.q);
    return got;
}
/**
 * Who may be given the ring: never oneself, and not straight back to whoever gave it — unless there are only three
 * (the ring would only ever go round one way) or nobody else is here.
 */
export function targets(m, holder) {
    const others = circle(m).filter(id => id !== holder);
    const here = others.filter(id => seatIn(m, id).connected);
    const from = here.length ? here : others;
    if (circle(m).length <= MIN_PLAYERS)
        return from;
    const fresh = from.filter(id => id !== m.giver);
    return fresh.length ? fresh : from;
}
function hold(m, holder, giver, now) {
    m.holder = holder;
    m.giver = giver;
    m.turn += 1;
    m.pass = null;
    m.awayCut = false;
    m.question = draw(m);
    m.phase = 'hold';
    m.deadline = now + m.settings.turnSecs * 1000;
}
function makePass(m, to, auto, now) {
    const q = m.question;
    const pass = { n: m.done + 1, from: m.holder, to, q, auto, options: [], guesses: new Map(), revealed: true, votes: new Map() };
    m.done += 1;
    m.pass = pass;
    // a question chosen for nobody (the clock moved the ring) is not worth guessing
    if (m.settings.mode === 'secret' && !auto) {
        const all = pool(m).filter(x => x.q !== q.q);
        const near = shuffle(all.filter(x => x.cat === q.cat)), far = shuffle(all.filter(x => x.cat !== q.cat));
        // one from the same kind, one from anywhere: not too easy, not a coin toss
        const decoys = [near[0], far[0] ?? near[1]].filter(Boolean).map(x => x.q);
        pass.options = shuffle([q.q, ...decoys]);
        pass.revealed = false;
        m.phase = 'guess';
        m.deadline = now + GUESS_MS;
        return;
    }
    m.phase = 'defend';
    m.deadline = now + DEFEND_MS;
}
/** Everybody but the one who passed guesses. */
const guessers = (m) => (m.pass ? circle(m).filter(id => id !== m.pass.from) : []);
function reveal(m, now) {
    const p = m.pass;
    p.revealed = true;
    const right = p.options.indexOf(p.q.q);
    for (const [id, i] of p.guesses) {
        const s = seatIn(m, id);
        if (s && i === right) {
            s.correct += 1;
            s.points += GUESS_POINTS;
        }
    }
    m.phase = 'defend';
    m.deadline = now + DEFEND_MS;
}
/** The receiver has answered for it (or the time is up): the ring is theirs. */
function settlePass(m, now) {
    const p = m.pass;
    m.history.push(p);
    if (m.done >= m.settings.passes) {
        finish(m, now);
        return;
    }
    if (inCircle(m, p.to))
        hold(m, p.to, p.from, now);
    else
        hold(m, pick(circle(m).length ? circle(m) : m.seats), null, now);
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    const changed = { changed: true };
    const here = circle(m);
    if (here.length < MIN_PLAYERS) {
        m.shortSince = m.shortSince ?? now;
        if (now - m.shortSince >= SHORT_MS || here.length < 2) {
            finish(m, now);
            return changed;
        }
    }
    else
        m.shortSince = null;
    if (m.phase === 'intro') {
        if (now < m.deadline)
            return null;
        hold(m, inCircle(m, m.holder) ? m.holder : pick(here), null, now);
        return changed;
    }
    if (m.phase === 'hold') {
        // the holder walked out: the ring goes to somebody else, and no pass is counted
        if (!inCircle(m, m.holder)) {
            hold(m, pick(targets(m, m.holder)), null, now);
            return changed;
        }
        if (!seatIn(m, m.holder).connected && !m.awayCut) {
            m.awayCut = true;
            if (m.deadline > now + AWAY_MS) {
                m.deadline = now + AWAY_MS;
                return changed;
            }
        }
        if (now < m.deadline)
            return null;
        makePass(m, pick(targets(m, m.holder)), true, now);
        return changed;
    }
    if (m.phase === 'guess') {
        const waiting = guessers(m).filter(id => seatIn(m, id).connected && !m.pass.guesses.has(id));
        if (now < m.deadline && waiting.length > 0 && inCircle(m, m.pass.to))
            return null;
        reveal(m, now);
        return changed;
    }
    if (now < m.deadline && inCircle(m, m.pass.to))
        return null;
    settlePass(m, now);
    return changed;
}
// ── What a player does ──────────────────────────────────────────────────────────
const holding = (m, userId, turn) => !!m && m.status === 'play' && m.phase === 'hold' && m.holder === userId && m.turn === turn && inCircle(m, userId);
export function give(matchId, userId, turn, to, now = Date.now()) {
    const m = matches.get(matchId);
    if (!holding(m, userId, turn))
        return no('ბეჭედი ახლა შენთან არ არის.');
    if (to === userId)
        return no('საკუთარ თავს ვერ გადასცემ.');
    if (typeof to !== 'string' || !targets(m, userId).includes(to))
        return no(to === m.giver ? 'ბეჭედს იქვე ვერ დააბრუნებ — აირჩიე სხვა.' : 'ამ მოთამაშეს ვერ გადასცემ.');
    makePass(m, to, false, now);
    return { ok: true, match: m };
}
/** Once a game: a different question, on the same clock. */
export function swap(matchId, userId, turn) {
    const m = matches.get(matchId);
    if (!holding(m, userId, turn))
        return no('ახლა ვერ შეცვლი.');
    const p = seatIn(m, userId);
    if (p.swapped)
        return no('კითხვა ერთხელ უკვე შეცვალე.');
    p.swapped = true;
    m.question = draw(m);
    return { ok: true, match: m };
}
export function guess(matchId, userId, turn, index, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'guess' || m.turn !== turn || !m.pass)
        return no('გამოცნობის დრო არ არის.');
    if (!guessers(m).includes(userId))
        return no('შენ კითხვა უკვე იცი.');
    if (!Number.isInteger(index) || index < 0 || index >= m.pass.options.length)
        return no('უცნობი პასუხი.');
    if (m.pass.guesses.has(userId))
        return no('პასუხი უკვე გაეცი.');
    m.pass.guesses.set(userId, index);
    advance(m, now);
    return { ok: true, match: m };
}
export function vote(matchId, userId, turn, v) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'defend' || m.turn !== turn || !m.pass)
        return no('ხმის მიცემის დრო არ არის.');
    if (!inCircle(m, userId) || userId === m.pass.to)
        return no('აქ ხმას ვერ მისცემ.');
    if (v !== 'yes' && v !== 'no')
        return no('უცნობი პასუხი.');
    m.pass.votes.set(userId, v);
    return { ok: true, match: m };
}
/** The receiver (or the host) says the defence is over. */
export function defended(matchId, userId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'defend' || m.turn !== turn || !m.pass)
        return no('ახლა ვერ.');
    if (userId !== m.pass.to && userId !== m.hostId)
        return no('ამას მხოლოდ ბეჭდის მიმღები ასრულებს.');
    settlePass(m, now);
    return { ok: true, match: m };
}
export function endNow(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.hostId !== byUserId)
        return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
    finish(m, now);
    return { ok: true, match: m };
}
// ── The end ─────────────────────────────────────────────────────────────────────
export const TITLES = {
    fun: 'კომპანიის კლოუნი', mafia: 'მთავარი ეჭვმიტანილი', character: 'ხასიათი საკუთარი', habits: 'ჩვევების კოლექციონერი',
    future: 'მომავლის ვარსკვლავი', spicy: 'ჭორების გმირი', nice: 'ყველას საყვარელი',
};
export const NO_TITLE = 'უჩინარი';
function titleOf(cats) {
    if (!cats.length)
        return NO_TITLE;
    const count = (c) => cats.filter(x => x === c).length;
    // the kind they got most; between equals, the latest
    return TITLES[cats.reduceRight((best, c) => (count(c) > count(best) ? c : best), cats[cats.length - 1])];
}
const top = (list) => {
    const n = Math.max(0, ...list.map(x => x.n));
    return n > 0 ? { ids: list.filter(x => x.n === n).map(x => x.id), n } : null;
};
export function awards(m) {
    const got = (id) => m.history.filter(p => p.to === id);
    const received = m.seats.map(id => ({ id, n: got(id).length })).sort((a, b) => b.n - a.n);
    return {
        passes: m.history.length,
        received,
        mostRing: top(received),
        // only a question somebody chose them for says anything about them
        titles: received.map(({ id }) => {
            const mine = got(id).filter(p => !p.auto);
            return { id, title: titleOf(mine.map(p => p.q.cat)), questions: mine.map(p => p.q.q) };
        }),
        bestGuesser: m.settings.mode === 'secret' ? top(m.seats.map(id => ({ id, n: seatIn(m, id)?.correct ?? 0 }))) : null,
    };
}
function finish(m, now) {
    if (m.status !== 'play')
        return;
    // a pass on the screen right now counts too
    if (m.pass && !m.history.includes(m.pass)) {
        if (m.phase === 'guess')
            reveal(m, now);
        m.history.push(m.pass);
    }
    m.status = 'results';
    m.phase = 'results';
    m.holder = null;
    m.giver = null;
    m.question = null;
    m.pass = null;
    m.deadline = now + RESULTS_RETURN_MS;
    m.final = awards(m);
    // A game where hands did the passing: a table left to the clock earns nobody anything.
    if (m.seats.length >= MIN_PLAYERS && m.history.filter(p => !p.auto).length >= m.seats.length)
        record(m, now);
}
function record(m, now) {
    const pts = (id) => seatIn(m, id)?.points ?? 0;
    const secret = m.settings.mode === 'secret';
    const players = m.seats.map(id => {
        // guessing is the only thing that can be won; the open game places nobody (all behind the podium)
        const place = secret && pts(id) > 0 ? 1 + m.seats.filter(o => pts(o) > pts(id)).length : 4;
        return { userId: id, place, won: place === 1, score: secret ? pts(id) : 1 };
    });
    if (recorder && countsForRewards(m)) {
        try {
            recorder({ at: now, players });
        }
        catch { /* the record is not worth a match */ }
    }
}
/** «თავიდან თამაში»: the same table, back in its lobby. */
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი თამაში ვერ დაიწყება.');
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (m.players.length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(m.players);
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    for (const p of m.players) {
        p.ready = false;
        p.points = 0;
        p.correct = 0;
        p.swapped = false;
    }
    m.status = 'lobby';
    m.phase = 'lobby';
    m.seats = [];
    m.history = [];
    m.pass = null;
    m.final = null;
    m.holder = null;
    m.giver = null;
    m.question = null;
    m.turn = 0;
    m.done = 0;
    return { ok: true, match: m };
}
// ── What is sent to the screens ─────────────────────────────────────────────────
const passView = (m, p, viewer) => {
    const knows = p.revealed || viewer === p.from;
    return {
        n: p.n, from: p.from, to: p.to, auto: p.auto,
        q: knows ? p.q.q : null,
        options: p.options.slice(),
        correct: p.revealed && p.options.length ? p.options.indexOf(p.q.q) : null,
        myGuess: p.guesses.get(viewer) ?? null,
        guessed: [...p.guesses.keys()],
        right: p.revealed ? [...p.guesses].filter(([, i]) => p.options[i] === p.q.q).map(([id]) => id) : [],
        yes: [...p.votes].filter(([, v]) => v === 'yes').map(([id]) => id),
        no: [...p.votes].filter(([, v]) => v === 'no').map(([id]) => id),
        myVote: p.votes.get(viewer) ?? null,
    };
};
export function stateFor(m, viewer, now = Date.now()) {
    const meSeat = inCircle(m, viewer);
    const players = m.players.filter(p => !(p.left && m.status === 'lobby')).map(p => ({
        userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ready: p.ready, ...lookOf(p),
        playing: m.seats.includes(p.userId), points: p.points,
    }));
    const holderSees = m.phase === 'hold' && m.question && (m.settings.mode === 'open' || viewer === m.holder);
    return {
        id: m.id, code: m.code, status: m.status, phase: m.phase, hostId: m.hostId, maxPlayers: m.maxPlayers,
        settings: { ...m.settings, cats: [...m.settings.cats] },
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
        turn: m.turn, done: m.done, seats: m.seats.slice(), holderId: m.holder, giverId: m.giver,
        question: holderSees ? m.question.q : null,
        pass: m.pass ? passView(m, m.pass, viewer) : null,
        me: {
            playing: meSeat,
            canSwap: meSeat && m.phase === 'hold' && m.holder === viewer && !seatIn(m, viewer).swapped,
            targets: meSeat && m.phase === 'hold' && m.holder === viewer ? targets(m, viewer) : [],
        },
        // the last few passes, newest last: all of them are out in the open by the time they are here
        history: m.history.slice(-8).map(p => ({ n: p.n, from: p.from, to: p.to, q: p.q.q, auto: p.auto })),
        final: m.final,
        players,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null,
        seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewer), myUserId: viewer,
    };
}
export const ringVoiceRights = voiceRights('ring', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=ringService.js.map