/**
 * «გაშიფრე»: a puzzle is a question, four pictures opened one by one and an answer. Either somebody presents (sees the
 * answer, opens the pictures, judges) or the server checks what is typed.
 *
 * THE ONE RULE: until a puzzle is over nobody but its presenter is sent the answer, the variants, the explanation or a
 * picture that is not open yet. `stateFor` is the only thing that leaves this file for a screen.
 *
 * Nothing here knows about sockets or the database: the puzzles are handed in at the start.
 */
import { randomBytes } from 'crypto';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, } from './tableKit.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { hasWatchPass, isInvisible, isWatchHidden } from '../lib/stealth.js';
import { matches as answerMatches, canon } from './decodeAnswer.js';
export const ENGINE = 1;
export const MAX_PLAYERS = 12;
export const POINTS = [100, 75, 50, 25];
export const INTRO_MS = 4000;
/** Auto mode (and after a presenter is gone): how long the answer stays up. */
export const REVEAL_MS = 12000;
/** With a presenter, who may want to explain it or take an award back. */
export const PRESENTER_REVEAL_MS = 30000;
/** An award by the presenter can be taken back this long before the answer is shown. */
export const AWARD_MS = 5000;
export const APPEAL_MS = 15000;
/** A presenter who is offline this long is stood in for by the server. */
export const AWAY_MS = 10000;
/** A presenter who opens nothing this long is helped along: a game never stands still. */
export const IDLE_REVEAL_MS = 60000;
export const JUDGE_EXTRA_MS = 12000;
export const FALLBACK_REVEAL_SECS = 15;
export const SHORT_MS = 30000;
export const IDLE_CLOSE_MS = 90000;
export const RESULTS_RETURN_MS = 90000;
export const COOLDOWN_AUTO_MS = 4000;
export const COOLDOWN_PRESENTER_MS = 2000;
export const PENDING_MAX = 3;
export const ANSWER_MAX = 60;
const TRIES_MAX = 200;
const GC_MS = 3 * 60 * 60 * 1000;
export const DEFAULT_SETTINGS = { presenter: true, presenterId: null, count: 10, category: 'all', reveal: 'manual', lastSecs: 30, mode: 'solo', typed: true };
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let seenRecorder = null;
export function setSeenRecorder(fn) { seenRecorder = fn; }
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
const seatIn = (m, id) => (id ? m.players.find(p => p.userId === id) : undefined);
const smallerTeam = (m) => (present(m).filter(p => p.team === 0).length <= present(m).filter(p => p.team === 1).length ? 0 : 1);
const seatOf = (userId, socketId, nickname, who, team) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false, ready: false, team, goneAt: 0 });
// ── Who presents ────────────────────────────────────────────────────────────────
/** The person presenting right now, or null: auto mode, or the server standing in. */
export function actingPresenter(m, now = Date.now()) {
    if (!m.settings.presenter || m.autoOn)
        return null;
    const p = seatIn(m, m.presenterId);
    if (!p || p.left || (!p.connected && now - p.goneAt >= AWAY_MS))
        return null;
    return p.userId;
}
/** In the lobby: who will present if the game starts now. */
const lobbyPresenter = (m) => {
    if (!m.settings.presenter)
        return null;
    return present(m).some(p => p.userId === m.settings.presenterId) ? m.settings.presenterId : m.hostId;
};
const competitors = (m, presenter) => present(m).filter(p => p.userId !== presenter);
const mayScore = (m, userId, now) => {
    const p = seatIn(m, userId);
    return !!p && !p.left && actingPresenter(m, now) !== userId && !m.round?.peeked.has(userId);
};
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
        id, code: code6(), status: 'lobby', phase: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
        queue: [], index: 0, round: null, log: [], answers: [], presenterId: null, autoOn: false, nextPresenter: null, wasPresented: false,
        competed: new Set(), phaseEndsAt: 0, shortSince: null, idleSince: null, final: null, createdAt: now,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('decode', hostId), nudgedAt: new Map(),
    };
    m.players.push(seatOf(hostId, socketId, nickname, who, 0));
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
function sitBack(m, p, socketId) {
    p.socketId = socketId;
    p.connected = true;
    p.left = false;
    p.goneAt = 0;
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
    m.players.push(seatOf(userId, socketId, nickname, who, smallerTeam(m)));
    playerMatch.set(userId, matchId);
    m.idleSince = null;
    return { match: m, isNew: true };
}
export const unseenAllowed = (m, userId) => !m.isPrivate || !isWatchHidden(userId) || isInvisible(userId) || hasWatchPass(userId, `decode:${m.id}`);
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
    // during a game and on its result screen the seat stays: the points belong to it
    if (m.status !== 'lobby') {
        p.left = true;
        p.connected = false;
        p.goneAt = now - AWAY_MS;
    }
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (present(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(present(m)) ?? m.hostId;
    if (m.settings.presenterId === userId && m.status === 'lobby')
        m.settings.presenterId = null;
    if (m.status === 'play') {
        if (m.nextPresenter === userId)
            m.nextPresenter = null;
        if (m.round?.appeal?.userId === userId)
            m.round.appeal = null;
        if (m.presenterId === userId) {
            m.presenterId = null;
            syncPresenter(m, now);
        }
    }
    return m;
}
export function leaveMatch(matchId, userId) { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }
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
    if ('goneAt' in p)
        p.goneAt = 0;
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
            p.goneAt = now;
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
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?', playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status, presenter: m.settings.presenter,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const allMatches = () => [...matches.values()];
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
const no = (error) => ({ ok: false, error });
const yes = (match) => ({ ok: true, match });
export function startBlock(m) {
    const ps = present(m);
    if (ps.length < 2)
        return 'მინიმუმ 2 მოთამაშეა საჭირო.';
    if (m.settings.mode === 'team') {
        const c = competitors(m, lobbyPresenter(m));
        if (!c.some(p => p.team === 0) || !c.some(p => p.team === 1))
            return 'ორივე გუნდში თითო მოთამაშე მაინც უნდა იყოს (წამყვანის გარდა).';
    }
    if (ps.some(p => !p.connected))
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    if (ps.some(p => p.userId !== m.hostId && p.userId !== lobbyPresenter(m) && !p.ready))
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
    if (typeof i.presenter === 'boolean')
        next.presenter = i.presenter;
    if (typeof i.presenterId === 'string' && present(m).some(p => p.userId === i.presenterId))
        next.presenterId = i.presenterId;
    if ([5, 10, 15].includes(i.count))
        next.count = i.count;
    if (typeof i.category === 'string' && /^[a-z]{2,20}$/.test(i.category))
        next.category = i.category;
    if (i.reveal === 'manual' || [10, 15, 20].includes(i.reveal))
        next.reveal = i.reveal;
    if ([15, 30, 45, 60].includes(i.lastSecs))
        next.lastSecs = i.lastSecs;
    if (i.mode === 'solo' || i.mode === 'team')
        next.mode = i.mode;
    if (typeof i.typed === 'boolean')
        next.typed = i.typed;
    // without a presenter nobody can open a picture by hand or hear a spoken answer
    if (!next.presenter) {
        if (next.reveal === 'manual')
            next.reveal = 15;
        next.typed = true;
    }
    else if (!m.settings.presenter && i.reveal === undefined)
        next.reveal = 'manual';
    m.settings = next;
    return yes(m);
}
export function setReady(matchId, userId, on) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId);
    if (!m || !p || m.status !== 'lobby')
        return no('ახლა ვერ შეცვლი.');
    p.ready = on === true;
    return yes(m);
}
export function switchTeam(matchId, userId) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId);
    if (!m || !p || m.status !== 'lobby')
        return no('ახლა ვერ შეცვლი.');
    p.team = p.team === 0 ? 1 : 0;
    p.ready = false;
    return yes(m);
}
/**
 * `count` puzzles of the category, the ones the people at the table have not met (or met longest ago) first.
 * `seen` — puzzle id → when somebody here last saw it.
 */
export function pickPuzzles(all, category, count, seen, rng = Math.random) {
    const pool = all.filter(p => category === 'all' || p.category === category);
    const ranked = pool.map(p => ({ p, at: seen.get(p.id) ?? 0, r: rng() })).sort((a, b) => a.at - b.at || a.r - b.r);
    return ranked.slice(0, count).map(x => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map(x => x.x.p);
}
export function startMatch(matchId, byUserId, all, seen = new Map(), now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    const queue = pickPuzzles(all, m.settings.category, m.settings.count, seen);
    if (!queue.length)
        return no('ამ კატეგორიაში თავსატეხი არ არის.');
    gameStarts(m);
    m.queue = queue;
    m.index = -1;
    m.round = null;
    m.log = [];
    m.final = null;
    m.competed = new Set();
    m.answers = all.flatMap(p => [p.answer, ...p.variants]);
    m.presenterId = lobbyPresenter(m);
    m.autoOn = false;
    m.nextPresenter = null;
    m.shortSince = null;
    m.wasPresented = !!m.presenterId;
    m.status = 'play';
    m.phase = 'intro';
    m.phaseEndsAt = now + INTRO_MS;
    return yes(m);
}
// ── The round ───────────────────────────────────────────────────────────────────
const autoSecs = (m, now) => {
    if (actingPresenter(m, now))
        return m.settings.reveal === 'manual' ? null : m.settings.reveal;
    return m.settings.reveal === 'manual' ? FALLBACK_REVEAL_SECS : m.settings.reveal;
};
function nextPuzzle(m, now) {
    if (m.round)
        m.log.push({ puzzle: m.round.puzzle, winner: m.round.winner });
    m.round = null;
    if (m.index + 1 >= m.queue.length) {
        finish(m, now);
        return;
    }
    if (m.nextPresenter && present(m).some(p => p.userId === m.nextPresenter)) {
        m.presenterId = m.nextPresenter;
        m.autoOn = false;
    }
    m.nextPresenter = null;
    m.index += 1;
    const acting = actingPresenter(m, now);
    m.wasPresented = !!acting;
    const secs = autoSecs(m, now);
    m.round = {
        puzzle: m.queue[m.index], shown: 1, openedAt: now, nextAt: secs ? now + secs * 1000 : 0, deadline: 0, extended: false,
        tries: [], cooldown: new Map(), winner: null, pausedAt: 0, appeal: null, appealed: new Set(), lastAppeal: null, peeked: new Set(acting ? [acting] : []),
    };
    m.phase = 'guess';
    for (const p of competitors(m, acting))
        m.competed.add(p.userId);
    try {
        seenRecorder?.([...present(m), ...m.spectators].map(p => p.userId), m.round.puzzle.id);
    }
    catch { /* only a preference */ }
}
function openNext(m, now) {
    const r = m.round;
    if (r.shown >= 4)
        return;
    r.shown += 1;
    r.openedAt = now;
    const secs = autoSecs(m, now);
    r.nextAt = secs && r.shown < 4 ? now + secs * 1000 : 0;
    if (r.shown === 4)
        r.deadline = now + m.settings.lastSecs * 1000;
}
function toReveal(m, now) {
    m.phase = 'reveal';
    m.phaseEndsAt = now + (actingPresenter(m, now) ? PRESENTER_REVEAL_MS : REVEAL_MS);
}
function win(m, userId, shown, tryNo, at) {
    const p = seatIn(m, userId);
    m.round.winner = { userId, points: POINTS[shown - 1], shown, team: p.team, try: tryNo, voice: tryNo === null, at };
    m.competed.add(userId);
}
const fits = (m, text) => {
    const pz = m.round.puzzle;
    return answerMatches(text, [pz.answer, ...pz.variants], m.answers);
};
/** The presenter came, went or came back: the clocks follow, and nothing typed is left waiting for nobody. */
function syncPresenter(m, now) {
    if (m.status !== 'play')
        return false;
    const acting = !!actingPresenter(m, now);
    if (acting === m.wasPresented)
        return false;
    m.wasPresented = acting;
    const r = m.round;
    if (!r)
        return true;
    if (acting) {
        r.peeked.add(m.presenterId);
        r.openedAt = now;
    }
    if (m.phase === 'guess') {
        const secs = autoSecs(m, now);
        r.nextAt = secs && r.shown < 4 ? now + secs * 1000 : 0;
        if (!acting) {
            for (const t of r.tries.filter(x => x.verdict === 'pending')) {
                const ok = !r.winner && mayScore(m, t.userId, now) && fits(m, t.text);
                t.verdict = ok ? 'yes' : 'no';
                if (ok) {
                    win(m, t.userId, t.shown, t.n, t.at);
                    toReveal(m, now);
                }
            }
        }
    }
    return true;
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    let changed = syncPresenter(m, now);
    const out = () => (changed ? { changed } : null);
    if (competitors(m, actingPresenter(m, now)).length === 0) {
        m.shortSince = m.shortSince ?? now;
        if (now - m.shortSince >= SHORT_MS) {
            finish(m, now);
            return { changed: true };
        }
    }
    else
        m.shortSince = null;
    if (m.phase === 'intro') {
        if (now >= m.phaseEndsAt) {
            nextPuzzle(m, now);
            changed = true;
        }
        return out();
    }
    const r = m.round;
    if (m.phase === 'awarded') {
        if (now >= m.phaseEndsAt) {
            toReveal(m, now);
            changed = true;
        }
        return out();
    }
    if (m.phase === 'reveal') {
        const a = r.appeal;
        if (a) {
            if (now >= a.deadline) {
                closeAppeal(m, now, true);
                changed = true;
            }
            return out();
        }
        if (now >= m.phaseEndsAt) {
            nextPuzzle(m, now);
            changed = true;
        }
        return out();
    }
    if (r.shown < 4) {
        const manual = autoSecs(m, now) === null;
        if ((!manual && now >= r.nextAt) || (manual && now - r.openedAt >= IDLE_REVEAL_MS)) {
            openNext(m, now);
            changed = true;
        }
    }
    else if (now >= r.deadline) {
        if (!r.extended && actingPresenter(m, now) && r.tries.some(t => t.verdict === 'pending')) {
            r.extended = true;
            r.deadline = now + JUDGE_EXTRA_MS;
        }
        else
            toReveal(m, now);
        changed = true;
    }
    return out();
}
// ── What the players do ─────────────────────────────────────────────────────────
export function submit(matchId, userId, turn, text, now = Date.now()) {
    const m = matches.get(matchId);
    const r = m?.round;
    if (!m || !r || m.status !== 'play' || m.phase !== 'guess' || turn !== m.index)
        return no('ახლა პასუხი არ მიიღება.');
    if (!mayScore(m, userId, now))
        return no('ამ თავსატეხზე ვერ უპასუხებ.');
    const acting = actingPresenter(m, now);
    if (acting && !m.settings.typed)
        return no('ამ თამაშში პასუხობენ მხოლოდ ხმით.');
    const clean = typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, ANSWER_MAX) : '';
    if (!canon(clean))
        return no('დაწერე პასუხი.');
    if ((r.cooldown.get(userId) ?? 0) > now)
        return no('ცოტა ხანს დაელოდე.');
    if (r.tries.some(t => t.userId === userId && canon(t.text) === canon(clean)))
        return no('ეს უკვე დაწერე.');
    if (r.tries.length >= TRIES_MAX || r.tries.filter(t => t.userId === userId).length >= 30)
        return no('ძალიან ბევრი ცდაა.');
    if (acting && r.tries.filter(t => t.userId === userId && t.verdict === 'pending').length >= PENDING_MAX)
        return no('დაელოდე წამყვანს.');
    const t = { n: r.tries.length + 1, userId, text: clean, shown: r.shown, verdict: 'pending', at: now };
    r.tries.push(t);
    if (acting) {
        r.cooldown.set(userId, now + COOLDOWN_PRESENTER_MS);
        return { ok: true, match: m, correct: null };
    }
    if (fits(m, clean)) {
        t.verdict = 'yes';
        win(m, userId, t.shown, t.n, now);
        toReveal(m, now);
        return { ok: true, match: m, correct: true };
    }
    t.verdict = 'no';
    r.cooldown.set(userId, now + COOLDOWN_AUTO_MS);
    return { ok: true, match: m, correct: false };
}
// ── What the presenter does ─────────────────────────────────────────────────────
const presenting = (m, userId, turn, now) => !!m && m.status === 'play' && !!m.round && turn === m.index && actingPresenter(m, now) === userId;
const NOT_NOW = 'ახლა ვერ გააკეთებ.';
export function openPicture(matchId, userId, turn, shown, now = Date.now()) {
    const m = matches.get(matchId);
    // `shown` is what the presenter saw: a double tap opens one picture, not two
    if (!presenting(m, userId, turn, now) || m.phase !== 'guess' || m.round.shown >= 4)
        return no(NOT_NOW);
    if (shown !== m.round.shown)
        return no(NOT_NOW);
    openNext(m, now);
    return yes(m);
}
function awardNow(m, userId, shown, tryNo, at, now) {
    win(m, userId, shown, tryNo, at);
    if (m.phase === 'guess') {
        m.round.pausedAt = now;
        m.phase = 'awarded';
        m.phaseEndsAt = now + AWARD_MS;
    }
}
/** ✓ or ✗ on one typed answer. */
export function judge(matchId, userId, turn, tryNo, ok, now = Date.now()) {
    const m = matches.get(matchId);
    if (!presenting(m, userId, turn, now))
        return no(NOT_NOW);
    const r = m.round;
    const t = r.tries.find(x => x.n === tryNo);
    if (!t)
        return no('ასეთი პასუხი არ არის.');
    if (ok !== true) {
        if (r.winner?.try === t.n)
            return undo(matchId, userId, turn, now);
        t.verdict = 'no';
        return yes(m);
    }
    if (r.winner)
        return no('ქულა უკვე მიენიჭა — ჯერ გააუქმე.');
    if (!mayScore(m, t.userId, now))
        return no('ამ მოთამაშეს ქულას ვერ მისცემ.');
    t.verdict = 'yes';
    awardNow(m, t.userId, t.shown, t.n, t.at, now);
    return yes(m);
}
/** Somebody said it aloud. */
export function givePoint(matchId, userId, turn, target, now = Date.now()) {
    const m = matches.get(matchId);
    if (!presenting(m, userId, turn, now))
        return no(NOT_NOW);
    if (m.round.winner)
        return no('ქულა უკვე მიენიჭა — ჯერ გააუქმე.');
    if (typeof target !== 'string' || !mayScore(m, target, now))
        return no('ამ მოთამაშეს ქულას ვერ მისცემ.');
    awardNow(m, target, m.round.shown, null, now, now);
    return yes(m);
}
export function undo(matchId, userId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!presenting(m, userId, turn, now) || !m.round.winner)
        return no(NOT_NOW);
    const r = m.round;
    const t = r.tries.find(x => x.n === r.winner.try);
    if (t)
        t.verdict = 'no';
    r.winner = null;
    if (m.phase === 'awarded') {
        // the puzzle goes on where it stopped
        const paused = now - r.pausedAt;
        if (r.nextAt)
            r.nextAt += paused;
        if (r.deadline)
            r.deadline += paused;
        r.openedAt += paused;
        m.phase = 'guess';
    }
    return yes(m);
}
/** «პასუხის ჩვენება» / skip. */
export function showAnswer(matchId, userId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!presenting(m, userId, turn, now) || (m.phase !== 'guess' && m.phase !== 'awarded'))
        return no(NOT_NOW);
    toReveal(m, now);
    return yes(m);
}
export function goNext(matchId, userId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'reveal' || turn !== m.index)
        return no(NOT_NOW);
    if (userId !== m.hostId && userId !== actingPresenter(m, now))
        return no(NOT_NOW);
    if (m.round.appeal)
        return no('ჯერ კენჭისყრა დასრულდეს.');
    nextPuzzle(m, now);
    return yes(m);
}
/** The host names a presenter: at once when nobody is presenting, otherwise from the next puzzle. */
export function choosePresenter(matchId, byUserId, target, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId || m.status !== 'play')
        return no('წამყვანს მხოლოდ ჰოსტი ირჩევს.');
    if (!m.settings.presenter)
        return no('ეს თამაში წამყვანის გარეშეა.');
    if (target === 'auto') {
        m.autoOn = true;
        m.presenterId = null;
        m.nextPresenter = null;
        syncPresenter(m, now);
        return yes(m);
    }
    const p = present(m).find(x => x.userId === target && x.connected);
    if (!p)
        return no('ეს მოთამაშე ხაზზე არ არის.');
    const acting = actingPresenter(m, now);
    if (acting && m.index >= 0) {
        m.nextPresenter = p.userId === acting ? null : p.userId;
        return yes(m);
    }
    m.presenterId = p.userId;
    m.autoOn = false;
    m.nextPresenter = null;
    syncPresenter(m, now);
    return yes(m);
}
// ── «სწორი იყო» ─────────────────────────────────────────────────────────────────
const voters = (m, appellant) => present(m).filter(p => p.connected && p.userId !== appellant).map(p => p.userId);
/** The answer this player may ask the table about: only after the answer is up, when everybody can judge it. */
function appealable(m, userId, now) {
    const r = m.round;
    if (!r || m.phase !== 'reveal' || r.appeal || r.appealed.has(userId) || actingPresenter(m, now) || !mayScore(m, userId, now))
        return null;
    const t = r.tries.filter(x => x.userId === userId && x.verdict === 'no').pop();
    if (!t || (r.winner && (r.winner.userId === userId || r.winner.at <= t.at)))
        return null;
    return voters(m, userId).length ? t : null;
}
export function appeal(matchId, userId, turn, tryNo, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || turn !== m.index)
        return no(NOT_NOW);
    const r = m.round;
    const last = m.phase === 'reveal' ? appealable(m, userId, now) : null;
    // any of their refused answers may be put to the table, not only the last
    const t = r?.tries.find(x => x.n === tryNo && x.userId === userId && x.verdict === 'no');
    if (!last || !t || (r.winner && r.winner.at <= t.at))
        return no('ახლა ვერ გაასაჩივრებ.');
    r.appealed.add(userId);
    r.appeal = { userId, try: t.n, votes: new Map(), deadline: now + APPEAL_MS };
    return yes(m);
}
export function vote(matchId, userId, turn, up, now = Date.now()) {
    const m = matches.get(matchId);
    const a = m?.round?.appeal;
    if (!m || !a || m.status !== 'play' || turn !== m.index || !voters(m, a.userId).includes(userId))
        return no('ახლა ვერ მისცემ ხმას.');
    a.votes.set(userId, up === true);
    closeAppeal(m, now, false);
    return yes(m);
}
function closeAppeal(m, now, timedOut) {
    const r = m.round;
    const a = r.appeal;
    const who = voters(m, a.userId);
    const cast = who.filter(id => a.votes.has(id)).map(id => a.votes.get(id));
    const up = cast.filter(Boolean).length, down = cast.length - up;
    const settled = up > who.length / 2 || down >= who.length / 2 || cast.length === who.length;
    if (!timedOut && !settled)
        return;
    const upheld = up > down;
    r.appeal = null;
    r.lastAppeal = { userId: a.userId, upheld };
    const t = r.tries.find(x => x.n === a.try);
    if (upheld && t && seatIn(m, a.userId) && !seatIn(m, a.userId).left) {
        const old = r.tries.find(x => x.n === r.winner?.try);
        if (old)
            old.verdict = 'no';
        t.verdict = 'yes';
        win(m, a.userId, t.shown, t.n, t.at);
    }
    m.phaseEndsAt = now + REVEAL_MS / 2;
}
// ── The end ─────────────────────────────────────────────────────────────────────
const wins = (m) => [...m.log.map(d => d.winner), m.round?.winner ?? null].filter((w) => !!w);
export const scoreOf = (m, userId) => wins(m).filter(w => w.userId === userId).reduce((s, w) => s + w.points, 0);
const teamScores = (m) => {
    const all = wins(m);
    return [0, 1].map(t => all.filter(w => w.team === t).reduce((s, w) => s + w.points, 0));
};
function finish(m, now) {
    if (m.status !== 'play')
        return;
    if (m.round) {
        m.log.push({ puzzle: m.round.puzzle, winner: m.round.winner });
        m.round = null;
    }
    m.status = 'results';
    m.phase = 'results';
    m.phaseEndsAt = now + RESULTS_RETURN_MS;
    const ids = [...m.competed].filter(id => seatIn(m, id));
    const all = wins(m);
    const rows = ids.map(id => ({ id, points: scoreOf(m, id), solved: all.filter(w => w.userId === id).length }));
    const places = rows.map(r => ({ ...r, place: 1 + rows.filter(o => o.points > r.points).length })).sort((a, b) => a.place - b.place);
    let winners = places.filter(p => p.place === 1 && p.points > 0).map(p => p.id);
    if (winners.length === places.length && places.length > 1)
        winners = [];
    let winnerTeam = null, teamPoints = null;
    if (m.settings.mode === 'team') {
        teamPoints = teamScores(m);
        winnerTeam = teamPoints[0] > teamPoints[1] ? 0 : teamPoints[1] > teamPoints[0] ? 1 : null;
        winners = ids.filter(id => seatIn(m, id).team === winnerTeam);
    }
    m.final = { places, winners, winnerTeam, teamPoints };
    if (recorder && countsForRewards(m) && places.length >= 2 && places.some(p => p.points > 0)) {
        try {
            recorder({ at: now, team: m.settings.mode === 'team', players: places.map(p => ({ userId: p.id, place: p.place, won: winners.includes(p.id), score: p.points })) });
        }
        catch { /* the record is not worth a match */ }
    }
}
export function endNow(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.hostId !== byUserId)
        return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
    // a puzzle nobody has seen the answer of is not listed among the played ones
    if (m.phase === 'guess')
        m.round = null;
    finish(m, now);
    return yes(m);
}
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
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w, smallerTeam(m)));
    for (const p of m.players)
        p.ready = false;
    if (!m.players.some(p => p.userId === m.settings.presenterId))
        m.settings.presenterId = null;
    m.status = 'lobby';
    m.phase = 'lobby';
    m.queue = [];
    m.round = null;
    m.log = [];
    m.final = null;
    m.index = 0;
    m.presenterId = null;
    m.autoOn = false;
    m.nextPresenter = null;
    return yes(m);
}
// ── What is sent to the screens ─────────────────────────────────────────────────
const secretOf = (p) => ({ answer: p.answer, variants: [...p.variants], explanation: p.explanation, notes: [...p.notes], pictures: [...p.pictures] });
export function stateFor(m, viewer, now = Date.now()) {
    const playing = m.status === 'play';
    const acting = playing ? actingPresenter(m, now) : m.status === 'lobby' ? lobbyPresenter(m) : null;
    const r = m.round;
    const mine = playing && acting === viewer;
    const open = !!r && m.phase === 'reveal';
    const me = seatIn(m, viewer);
    const winner = r?.winner ? { userId: r.winner.userId, points: r.winner.points, voice: r.winner.voice, team: r.winner.team } : null;
    let round = null;
    if (r && playing) {
        const timer = m.phase !== 'guess' ? { left: Math.max(0, m.phaseEndsAt - now), total: m.phase === 'awarded' ? AWARD_MS : acting ? PRESENTER_REVEAL_MS : REVEAL_MS }
            : r.shown >= 4 ? { left: Math.max(0, r.deadline - now), total: r.extended ? JUDGE_EXTRA_MS : m.settings.lastSecs * 1000 }
                : r.nextAt ? { left: Math.max(0, r.nextAt - now), total: (autoSecs(m, now) ?? FALLBACK_REVEAL_SECS) * 1000 } : null;
        const tries = mine || open ? r.tries : r.tries.filter(t => t.userId === viewer);
        const a = r.appeal;
        const appealTry = a ? r.tries.find(t => t.n === a.try) : null;
        round = {
            category: r.puzzle.category, question: r.puzzle.question, shown: r.shown, points: POINTS[r.shown - 1], timer,
            pictures: r.puzzle.pictures.slice(0, open || mine ? 4 : r.shown),
            secret: mine || open ? secretOf(r.puzzle) : null,
            winner,
            tries: tries.map(t => ({ n: t.n, userId: t.userId, text: t.text, shown: t.shown, verdict: t.verdict })),
            triesCount: r.tries.length,
            cooldown: Math.max(0, (r.cooldown.get(viewer) ?? 0) - now),
            canAnswer: m.phase === 'guess' && mayScore(m, viewer, now) && (!acting || m.settings.typed),
            canAppeal: !!appealable(m, viewer, now),
            appeal: a && appealTry ? {
                userId: a.userId, text: appealTry.text, left: Math.max(0, a.deadline - now),
                yes: [...a.votes.values()].filter(Boolean).length, no: [...a.votes.values()].filter(v => !v).length,
                canVote: voters(m, a.userId).includes(viewer), mine: a.votes.get(viewer) ?? null,
            } : null,
            lastAppeal: r.lastAppeal,
        };
    }
    const all = wins(m);
    return {
        id: m.id, code: m.code, status: m.status, phase: m.phase, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
        index: m.index, total: m.queue.length, round,
        presenterId: acting, nextPresenterId: m.nextPresenter,
        /** The presenter is gone and the server is checking: the host may name another. */
        standIn: playing && m.settings.presenter && !acting,
        autoOn: m.autoOn,
        players: m.players.filter(p => !(p.left && m.status === 'lobby')).map(p => ({
            userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ready: p.ready, team: p.team, ...lookOf(p),
            presenter: acting === p.userId, points: scoreOf(m, p.userId), solved: all.filter(w => w.userId === p.userId).length,
        })),
        teamPoints: m.settings.mode === 'team' ? teamScores(m) : null,
        amSeated: !!me && !me.left,
        final: m.final,
        // only puzzles that are over
        recap: m.status === 'results' ? m.log.map(d => ({ question: d.puzzle.question, answer: d.puzzle.answer, winnerId: d.winner?.userId ?? null, points: d.winner?.points ?? 0 })) : [],
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null,
        seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewer), myUserId: viewer,
    };
}
/** The presenter knows the answer: it may not be written where the others read. Nobody else is checked (that would be an oracle). */
export function spoils(m, writerId, text) {
    if (m.status !== 'play' || !m.round || m.phase === 'reveal' || !m.round.peeked.has(writerId))
        return false;
    const t = canon(text).replace(/ /g, '');
    return [m.round.puzzle.answer, ...m.round.puzzle.variants].some(a => { const k = canon(a).replace(/ /g, ''); return k.length >= 3 && t.includes(k); });
}
export const decodeVoiceRights = voiceRights('decode', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=decodeService.js.map