/**
 * «სასამართლო» — the rooms, the clock, the rules and what each person is allowed to see.
 *
 * A round is one case file (courtCases.ts): the case → prep → the script (accusation, defence, witness and both sides' questions, two
 * exchanges of evidence — the prosecution's card, then the defence's answer to it — last word, secret vote) → [judge's tie-break] →
 * verdict. Every phase has a deadline and a skip rule, so nobody leaving or losing signal can stall it. Secrets (the two hands, what
 * the witness saw and was told, the talking points, the votes) live here only; `stateFor` gives each viewer his own.
 */
import { randomBytes } from 'crypto';
import { CASES } from './courtCases.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, } from './tableKit.js';
export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
/** From this many players one of them is the judge. */
export const JUDGE_MIN = 7;
export const ROUND_OPTIONS = [2, 3, 4, 5, 6];
export const DEFAULT_ROUNDS = 3;
export const IDLE_CLOSE_MS = 60000;
export const RESULTS_MS = 180000;
const GC_MS = 3 * 60 * 60 * 1000;
const DEFAULT_TIMING = {
    case: 45000, prep: 45000, accuse: 60000, defend: 60000, witness: 40000, ask: 30000, pick: 20000, evidence: 35000, lastword: 30000,
    vote: 30000, tiebreak: 20000, verdict: 20000, hold: 6000, objection: 8000, cut: 10000, gone: 5000, lock: 1500,
    /** A multiplier on the bots' pauses (tests make them quick). */
    botPace: 1,
};
const timing = { ...DEFAULT_TIMING };
export function _setTiming(t) { Object.assign(timing, DEFAULT_TIMING, t ?? {}); }
/** For browser play-throughs: everything a lot shorter. */
if (process.env.COURT_TEST_FAST === '1')
    _setTiming({ case: 15000, prep: 20000, accuse: 15000, defend: 15000, witness: 12000, ask: 12000, pick: 10000, evidence: 12000, lastword: 10000, vote: 20000, verdict: 15000, hold: 3000 });
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
const one = (a) => a[Math.floor(rng() * a.length)];
const SPEECH = new Set(['accuse', 'defend', 'witness', 'ask', 'evidence', 'lastword']);
export const isSpeech = (p) => SPEECH.has(p);
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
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
const humans = (m) => m.players.filter(p => !p.left);
const real = (m) => m.players.filter(p => !p.left && !p.bot);
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false });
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
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { rounds: DEFAULT_ROUNDS },
        phase: 'case', deadline: 0, total: 0, game: null, gameNo: 0, createdAt: now, idleSince: null,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('court', hostId), nudgedAt: new Map(),
    };
    m.players.push(seatOf(hostId, socketId, nickname, who));
    matches.set(id, m);
    playerMatch.set(hostId, id);
    setTimeout(() => closeMatch(m), GC_MS).unref();
    return m;
}
function closeMatch(m) {
    matches.delete(m.id);
    for (const p of [...m.players, ...m.spectators])
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
}
export function joinMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.kicked.has(userId))
        return null;
    const there = m.players.find(p => p.userId === userId);
    if (there) {
        if (there.left)
            return null;
        there.socketId = socketId;
        there.connected = true;
        playerMatch.set(userId, matchId);
        m.idleSince = null;
        return { match: m, isNew: false };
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
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || !hasSomeoneIn(real(m)))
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
    if (real(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
/** In the lobby the seat goes. In a game it stays (the scores are on it), the person is "gone"; the clock skips what was his. */
function removePlayer(m, userId) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    if (m.status === 'play')
        p.left = true;
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (real(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(real(m)) ?? m.hostId;
    return m;
}
export function leaveMatch(matchId, userId) { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }
export function kickFromTable(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    const target = kickTarget(m, byUserId, targetUserId);
    if (!target || (target.bot && m.status !== 'lobby'))
        return null;
    const wasPlayer = m.players.some(p => p.userId === targetUserId);
    return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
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
        if (m.status !== 'lobby') {
            p.connected = false;
            if (!real(m).some(h => h.connected))
                m.idleSince = m.idleSince ?? now;
            return m.id;
        }
        removePlayer(m, p.userId);
        return m.id;
    }
    return null;
}
export function sweepIdle(now = Date.now()) {
    const gone = [];
    for (const m of [...matches.values()]) {
        if (m.status === 'lobby')
            continue;
        if (real(m).some(h => h.connected)) {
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
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
export const allMatches = () => [...matches.values()];
const no = (error) => ({ ok: false, error });
export const E = {
    noRoom: 'ოთახი ვერ მოიძებნა.', cannotJoin: 'ამ ოთახში ვერ შეხვალ.', stale: 'გვერდი განაახლე — თამაში ახალ ვერსიაზეა.',
    hostOnly: 'ამას მხოლოდ ჰოსტი აკეთებს.', started: 'თამაში უკვე დაიწყო.', notNow: 'ახლა ამის დრო არ არის.', notYou: 'ეს შენი სვლა არ არის.',
    minPlayers: `საჭიროა მინიმუმ ${MIN_PLAYERS} მოთამაშე.`, offline: 'ვიღაც კავშირს აღადგენს — დაელოდე.', badChoice: 'ასე არ შეიძლება.',
    once: 'ამ გამოსვლაზე უკვე იყო პროტესტი.', noBot: 'ბოტი ვერ მოიძებნა.', closed: 'ოთახი დაიხურა.',
};
export function startBlock(m) {
    const ps = humans(m);
    if (ps.length < MIN_PLAYERS)
        return E.minPlayers;
    if (ps.some(p => !p.connected))
        return E.offline;
    return null;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnly);
    if (m.status !== 'lobby')
        return no(E.started);
    const rounds = input?.rounds;
    if (!ROUND_OPTIONS.includes(rounds))
        return no(E.badChoice);
    m.settings = { rounds: rounds };
    return { ok: true, match: m };
}
export function addBot(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m)
        return no(E.noRoom);
    const r = addBotSeat(m, 'lobby', 'court', byUserId, b => ({ ...b, left: false }), rng);
    return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.noBot);
}
// ── Who is who ──────────────────────────────────────────────────────────────────
const seatIn = (m, id) => (id ? m.players.find(p => p.userId === id) : undefined);
/** Still at the table (his signal may be gone for a moment). */
const here = (m, id) => { const p = seatIn(m, id); return !!p && !p.left; };
const online = (m, id) => { const p = seatIn(m, id); return !!p && !p.left && p.connected; };
const isBot = (m, id) => !!seatIn(m, id)?.bot;
export function roleOf(r, id) {
    return r.roles.prosecutor === id ? 'prosecutor' : r.roles.lawyer === id ? 'lawyer' : r.roles.defendant === id ? 'defendant' : r.roles.judge === id ? 'judge' : r.jurors.includes(id) ? 'juror' : null;
}
export const sideOf = (role) => (role === 'prosecutor' ? 'prosecution' : role === 'lawyer' || role === 'defendant' ? 'defense' : null);
const other = (s) => (s === 'prosecution' ? 'defense' : 'prosecution');
const sideIds = (r, side) => (side === 'prosecution' ? [r.roles.prosecutor] : [r.roles.lawyer, r.roles.defendant]);
const step = (m) => m.game?.round.steps[m.game.round.at] ?? null;
/** Who has the floor in this step (those of them who are still at the table). */
export function speakersOf(m) {
    const s = step(m), r = m.game?.round;
    if (!s || !r || !isSpeech(m.phase))
        return [];
    const w = r.witness.id;
    // The witness's turns are about him: without him there are none.
    if ((s.phase === 'witness' || s.phase === 'ask') && !here(m, w))
        return [];
    const ids = s.phase === 'accuse' ? [r.roles.prosecutor]
        : s.phase === 'defend' ? [here(m, r.roles.lawyer) ? r.roles.lawyer : r.roles.defendant]
            : s.phase === 'lastword' ? [r.roles.defendant]
                : s.phase === 'witness' ? [w]
                    : s.phase === 'ask' ? [...sideIds(r, s.side), w]
                        : sideIds(r, s.side);
    // A question needs somebody to ask it.
    if (s.phase === 'ask' && !sideIds(r, s.side).some(id => here(m, id)))
        return [];
    return ids.filter(id => here(m, id));
}
// ── The round ───────────────────────────────────────────────────────────────────
/** Fewest turns first, then not yet in this role, so everybody gets a turn and they differ. */
function deal(m, g) {
    const pool = g.seats.filter(id => here(m, id));
    const taken = new Set();
    const pick = (role) => {
        var _a;
        const rank = (id) => (online(m, id) ? 0 : 1000) + (g.turns[id] ?? 0) * 10 + (g.had[id]?.has(role) ? 1 : 0);
        const best = pool.filter(id => !taken.has(id)).sort((a, b) => rank(a) - rank(b))[0];
        taken.add(best);
        g.turns[best] = (g.turns[best] ?? 0) + 1;
        ((_a = g.had)[best] ?? (_a[best] = new Set())).add(role);
        return best;
    };
    const roles = { defendant: pick('defendant'), prosecutor: pick('prosecutor'), lawyer: pick('lawyer'), judge: null };
    if (pool.length >= JUDGE_MIN)
        roles.judge = pick('judge');
    return { roles, jurors: pool.filter(id => !taken.has(id)) };
}
function newRound(m, g, n) {
    const { roles, jurors } = deal(m, g);
    let free = CASES.map((_, i) => i).filter(i => !g.usedCases.has(i));
    if (!free.length) {
        g.usedCases.clear();
        free = CASES.map((_, i) => i);
    }
    const caseNo = one(free);
    g.usedCases.add(caseNo);
    return {
        n, roles, jurors, caseNo, steps: [], at: -1, used: { prosecution: [], defense: [] },
        witness: { id: jurors.length >= 2 ? one(jurors) : null, lean: rng() < 0.5 ? 'pro' : 'anti' },
        timeline: [], say: null, ready: new Set(), objected: false, cut: false, objection: null, votes: {}, cont: new Set(), verdict: null,
    };
}
export const caseOf = (r) => CASES[r.caseNo];
const nameIn = (m, id) => m.game?.names[id] ?? '?';
const sideName = (m, side) => sideIds(m.game.round, side).filter(id => here(m, id)).map(id => nameIn(m, id)).join(', ');
function enter(m, phase, ms, now) {
    m.phase = phase;
    m.deadline = now + ms;
    m.total = ms;
    const g = m.game;
    g.stepNo++;
    g.phaseAt = now;
    g.botAt = new Map();
    g.botDone = new Set();
}
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnly);
    if (m.status !== 'lobby')
        return no(E.started);
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    const seats = shuffle(humans(m).map(p => p.userId));
    m.gameNo++;
    const base = {
        no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])), scores: Object.fromEntries(seats.map(s => [s, 0])),
        rounds: m.settings.rounds, turns: {}, had: {}, usedCases: new Set(),
        history: [], winners: [], botAt: new Map(), botDone: new Set(), stepNo: 0, phaseAt: now,
    };
    m.game = { ...base, round: newRound(m, base, 1) };
    m.status = 'play';
    enter(m, 'case', timing.case, now);
    return { ok: true, match: m };
}
/** Prep is over: the script of the round is written. Without a witness at the table his account goes into the materials as it is. */
function writeScript(m) {
    const r = m.game.round, c = caseOf(r);
    const steps = [{ phase: 'accuse', side: 'prosecution' }, { phase: 'defend', side: 'defense' }];
    if (r.witness.id)
        steps.push({ phase: 'witness', side: null }, { phase: 'ask', side: 'prosecution' }, { phase: 'ask', side: 'defense' });
    else
        r.timeline.push({ kind: 'witness', side: null, who: c.witness.name, text: c.witness.saw });
    for (let i = 0; i < 2; i++)
        for (const side of ['prosecution', 'defense'])
            steps.push({ phase: 'pick', side }, { phase: 'evidence', side });
    steps.push({ phase: 'lastword', side: 'defense' }, { phase: 'vote', side: null });
    r.steps = steps;
    r.at = -1;
}
const freeCards = (r, side) => [0, 1, 2].filter(i => !r.used[side].includes(i));
/** The accusation the defence is answering now (the last card the prosecution played in this exchange). */
const accusation = (r) => {
    const s = r.steps[r.at];
    return s?.side === 'defense' && (s.phase === 'pick' || s.phase === 'evidence') && r.used.prosecution.length >= r.used.defense.length + (s.phase === 'pick' ? 1 : 0) ? r.used.prosecution[r.used.prosecution.length - 1] : null;
};
function nextStep(m, now) {
    const g = m.game, r = g.round;
    for (;;) {
        r.at++;
        r.objected = false;
        r.cut = false;
        r.objection = null;
        r.say = null;
        const s = r.steps[r.at];
        if (!s)
            return closeVote(m, now);
        if (s.phase === 'vote')
            return r.jurors.some(j => here(m, j)) ? enter(m, 'vote', timing.vote, now) : closeVote(m, now);
        if (s.phase === 'pick') {
            // Nobody left to play a card: this turn and its speech are skipped.
            if (!sideIds(r, s.side).some(id => here(m, id))) {
                r.at++;
                continue;
            }
            return enter(m, 'pick', timing.pick, now);
        }
        // An evidence speech exists only for a card that was played.
        if (s.phase === 'evidence' && s.card === undefined)
            continue;
        m.phase = s.phase;
        const speakers = speakersOf(m);
        if (!speakers.length)
            continue;
        if (s.phase !== 'evidence') {
            const w = caseOf(r).witness.name;
            const who = s.phase === 'witness' ? `${w} — ${nameIn(m, r.witness.id)}` : s.phase === 'lastword' ? nameIn(m, r.roles.defendant) : s.phase === 'defend' ? nameIn(m, speakers[0]) : sideName(m, s.side);
            r.timeline.push({ kind: s.phase === 'witness' ? 'witness' : s.phase === 'ask' ? 'question' : 'speech', side: s.side, who, text: null });
        }
        return enter(m, s.phase, timing[s.phase], now);
    }
}
function playCard(m, card, now) {
    const r = m.game.round, side = step(m).side;
    r.used[side].push(card);
    r.timeline.push({ kind: 'card', side, who: sideName(m, side), text: caseOf(r)[side][card].text });
    r.steps[r.at + 1].card = card;
    nextStep(m, now);
}
/** Nobody chose in time: the defence answers the accusation that was made, the prosecution takes any card. */
function autoPick(m, now) {
    const r = m.game.round, side = step(m).side;
    const free = freeCards(r, side), acc = accusation(r);
    playCard(m, acc !== null && free.includes(acc) ? acc : one(free), now);
}
function endObjection(m, now) {
    const r = m.game.round;
    const left = r.objection.remaining;
    r.objection = null;
    r.say = null;
    m.deadline = now + left;
    m.total = timing[m.phase];
}
function closeVote(m, now) {
    const r = m.game.round;
    const votes = Object.values(r.votes);
    const yes = votes.filter(Boolean).length, nay = votes.length - yes;
    if (yes === nay && votes.length > 0 && online(m, r.roles.judge))
        return enter(m, 'tiebreak', timing.tiebreak, now);
    // A tie with no judge (or no votes at all) acquits.
    decide(m, yes > nay, yes === nay, false, now);
}
function decide(m, guilty, tie, byJudge, now) {
    const g = m.game, r = g.round;
    const points = {};
    const give = (id, n) => { if (id && here(m, id))
        points[id] = (points[id] ?? 0) + n; };
    if (guilty)
        give(r.roles.prosecutor, 3);
    else {
        give(r.roles.lawyer, 3);
        give(r.roles.defendant, 3);
    }
    if (!tie)
        for (const [id, v] of Object.entries(r.votes))
            if (v === guilty)
                give(id, 2);
    if ((r.witness.lean === 'pro') === guilty)
        give(r.witness.id, 1);
    give(r.roles.judge, 1);
    for (const [id, n] of Object.entries(points))
        g.scores[id] = (g.scores[id] ?? 0) + n;
    const punishment = guilty ? one(caseOf(r).punishments) : caseOf(r).apology;
    const punished = guilty ? r.roles.defendant : r.roles.prosecutor;
    r.verdict = { guilty, tie, byJudge, punishment, punished, points };
    g.history.push({ n: r.n, case: caseOf(r).title, defendant: g.names[r.roles.defendant] ?? '?', guilty, punishment });
    enter(m, 'verdict', timing.verdict, now);
}
function finish(m, now) {
    const g = m.game;
    const best = Math.max(0, ...g.seats.map(s => g.scores[s] ?? 0));
    g.winners = g.seats.filter(s => best > 0 && g.scores[s] === best);
    m.status = 'results';
    m.phase = 'results';
    m.deadline = now + RESULTS_MS;
    m.total = RESULTS_MS;
    if (recorder && g.history.length && countsForRewards(m)) {
        try {
            recorder({ at: now, bots: g.seats.some(isTableBot), winners: g.winners, players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s], score: g.scores[s] ?? 0, won: g.winners.includes(s) }))) });
        }
        catch { /* the board is not worth a game */ }
    }
}
const canPlayOn = (m) => m.game.seats.filter(id => here(m, id)).length >= MIN_PLAYERS;
function afterVerdict(m, now) {
    const g = m.game;
    if (g.round.n >= g.rounds || !canPlayOn(m))
        return finish(m, now);
    g.round = newRound(m, g, g.round.n + 1);
    enter(m, 'case', timing.case, now);
}
// ── The clock ───────────────────────────────────────────────────────────────────
/** Moves a room on. Returns true when something changed and the screens must hear of it. */
export function advance(m, now = Date.now()) {
    if (m.status !== 'play' || !m.game)
        return false;
    const g = m.game, r = g.round;
    // Too few left for a trial (a verdict already on the screen stays its time).
    if (m.phase !== 'verdict' && g.seats.filter(id => here(m, id)).length < 3) {
        finish(m, now);
        return true;
    }
    const due = now >= m.deadline;
    if (isSpeech(m.phase)) {
        if (r.objection) {
            if (due || !online(m, r.objection.by)) {
                endObjection(m, now);
                return true;
            }
            return botsAct(m, now);
        }
        const sp = speakersOf(m);
        if (due || !sp.length) {
            nextStep(m, now);
            return true;
        }
        // Everybody who has the floor lost the signal: a few seconds to come back, not the whole clock.
        if (!sp.some(id => online(m, id)) && m.deadline > now + timing.gone) {
            m.deadline = now + timing.gone;
            return true;
        }
        return botsAct(m, now);
    }
    switch (m.phase) {
        case 'case': {
            // Everybody has read it: no need to wait the clock out.
            const all = g.seats.filter(id => online(m, id));
            if (due || (all.every(id => r.cont.has(id)) && now - g.phaseAt >= timing.hold)) {
                r.cont.clear();
                enter(m, 'prep', timing.prep, now);
                return true;
            }
            return botsAct(m, now);
        }
        case 'prep': {
            const principals = [...sideIds(r, 'prosecution'), ...sideIds(r, 'defense')].filter(id => online(m, id));
            if (due || principals.every(id => r.ready.has(id))) {
                writeScript(m);
                nextStep(m, now);
                return true;
            }
            return botsAct(m, now);
        }
        case 'pick': {
            const side = sideIds(r, step(m).side).filter(id => here(m, id));
            if (!side.length) {
                r.at++;
                nextStep(m, now);
                return true;
            }
            if (due) {
                autoPick(m, now);
                return true;
            }
            if (!side.some(id => online(m, id)) && m.deadline > now + timing.gone) {
                m.deadline = now + timing.gone;
                return true;
            }
            return botsAct(m, now);
        }
        case 'vote': {
            if (due) {
                closeVote(m, now);
                return true;
            }
            const voters = r.jurors.filter(id => online(m, id));
            if (!r.jurors.some(id => here(m, id))) {
                closeVote(m, now);
                return true;
            }
            if (voters.length && voters.every(id => r.votes[id] !== undefined) && m.deadline > now + timing.lock) {
                m.deadline = now + timing.lock;
                return true;
            }
            return botsAct(m, now);
        }
        case 'tiebreak':
            if (due || !online(m, r.roles.judge)) {
                decide(m, false, true, false, now);
                return true;
            }
            return botsAct(m, now);
        case 'verdict': {
            const who = g.seats.filter(id => online(m, id));
            if (due || (who.every(id => r.cont.has(id)) && now - g.phaseAt >= timing.hold)) {
                afterVerdict(m, now);
                return true;
            }
            return botsAct(m, now);
        }
        default: return false;
    }
}
// ── What a player does ──────────────────────────────────────────────────────────
function playing(matchId, userId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.game || !here(m, userId) || !m.game.seats.includes(userId))
        return null;
    return { m, r: m.game.round, role: roleOf(m.game.round, userId) };
}
export function ready(matchId, userId) {
    const x = playing(matchId, userId);
    if (!x)
        return no(E.notNow);
    if (x.m.phase === 'prep' && sideOf(x.role))
        x.r.ready.add(userId);
    else if (x.m.phase === 'verdict' || x.m.phase === 'case')
        x.r.cont.add(userId);
    else
        return no(E.notNow);
    return { ok: true, match: x.m };
}
export function pickCard(matchId, userId, card, now = Date.now()) {
    const x = playing(matchId, userId);
    if (!x || x.m.phase !== 'pick')
        return no(E.notNow);
    const s = step(x.m);
    if (sideOf(x.role) !== s.side)
        return no(E.notYou);
    if (!freeCards(x.r, s.side).includes(card))
        return no(E.badChoice);
    playCard(x.m, card, now);
    return { ok: true, match: x.m };
}
/** „დავასრულე“: the speaker gives up the floor (or the objector ends his protest). */
export function done(matchId, userId, now = Date.now()) {
    const x = playing(matchId, userId);
    if (!x || !isSpeech(x.m.phase))
        return no(E.notNow);
    if (x.r.objection) {
        if (x.r.objection.by !== userId)
            return no(E.notYou);
        endObjection(x.m, now);
    }
    else {
        if (!speakersOf(x.m).includes(userId))
            return no(E.notYou);
        nextStep(x.m, now);
    }
    return { ok: true, match: x.m };
}
/** «პროტესტი!»: the other side, once per speech: the speaker's clock stops and the objector has 8 seconds. */
export function object(matchId, userId, now = Date.now()) {
    const x = playing(matchId, userId);
    if (!x || !isSpeech(x.m.phase))
        return no(E.notNow);
    const s = step(x.m);
    if (!s.side || sideOf(x.role) !== other(s.side))
        return no(E.notYou);
    if (x.r.objected)
        return no(E.once);
    x.r.objected = true;
    x.r.say = null;
    x.r.timeline.push({ kind: 'protest', side: other(s.side), who: nameIn(x.m, userId), text: null });
    x.r.objection = { by: userId, remaining: Math.max(3000, x.m.deadline - now) };
    x.m.deadline = now + timing.objection;
    x.m.total = timing.objection;
    return { ok: true, match: x.m };
}
/** The judge keeps order: once per speech he cuts what is left of it. */
export function cut(matchId, userId, now = Date.now()) {
    const x = playing(matchId, userId);
    if (!x || !isSpeech(x.m.phase))
        return no(E.notNow);
    if (x.role !== 'judge')
        return no(E.notYou);
    if (x.r.cut)
        return no(E.notNow);
    x.r.cut = true;
    if (x.r.objection)
        x.r.objection.remaining = Math.min(x.r.objection.remaining, timing.cut);
    else
        x.m.deadline = Math.min(x.m.deadline, now + timing.cut);
    return { ok: true, match: x.m };
}
export function vote(matchId, userId, guilty, now = Date.now()) {
    const x = playing(matchId, userId);
    if (!x || typeof guilty !== 'boolean')
        return no(E.notNow);
    if (x.m.phase === 'vote' && x.role === 'juror')
        x.r.votes[userId] = guilty;
    else if (x.m.phase === 'tiebreak' && x.role === 'judge')
        decide(x.m, guilty, true, true, now);
    else
        return no(E.notNow);
    return { ok: true, match: x.m };
}
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no(E.hostOnly);
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (real(m).length === 0) {
        closeMatch(m);
        return no(E.closed);
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(real(m));
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    m.status = 'lobby';
    m.phase = 'case';
    m.game = null;
    return { ok: true, match: m };
}
export function again(matchId, byUserId, now = Date.now()) {
    const r = rematch(matchId, byUserId);
    return r.ok ? startMatch(matchId, byUserId, now) : r;
}
// ── Bots ────────────────────────────────────────────────────────────────────────
/** True the first time `key` is due: its moment is picked when first asked and kept until the phase changes. */
function botWhen(g, key, now, min, max) {
    if (g.botDone.has(key))
        return false;
    const at = g.botAt.get(key);
    if (at === undefined) {
        g.botAt.set(key, now + Math.floor((min + rng() * Math.max(1, max - min)) * timing.botPace));
        return false;
    }
    if (now < at)
        return false;
    g.botDone.add(key);
    return true;
}
/** What a bot with the floor says — always about this case. */
function botLine(m, id) {
    const r = m.game.round, c = caseOf(r), s = step(m);
    if (s.phase === 'accuse')
        return c.bot.accuse;
    if (s.phase === 'defend')
        return c.bot.defend;
    if (s.phase === 'lastword')
        return c.bot.last;
    if (s.phase === 'witness')
        return c.witness.saw;
    if (s.phase === 'ask')
        return id === r.witness.id ? c.witness.saw : c.ask[s.side];
    return s.card === undefined ? null : c[s.side][s.card].hint;
}
function botsAct(m, now) {
    const g = m.game, r = g.round;
    const bots = g.seats.filter(id => here(m, id) && isBot(m, id));
    if (!bots.length)
        return false;
    const soon = (key, a = 700, b = 2500) => botWhen(g, key, now, a, b);
    const ticks = (set, ids, a, b) => {
        let did = false;
        for (const id of ids)
            if (!set.has(id) && soon(`ok:${id}`, a, b)) {
                set.add(id);
                did = true;
            }
        return did;
    };
    if (isSpeech(m.phase)) {
        if (r.objection) {
            if (bots.includes(r.objection.by) && soon('obj-end', 2000, 3500)) {
                endObjection(m, now);
                return true;
            }
            return false;
        }
        const sp = speakersOf(m), s = step(m);
        const talker = sp.find(id => isBot(m, id));
        if (talker && soon('say', 300, 1200)) {
            const text = botLine(m, talker);
            if (text) {
                r.say = { id: talker, text };
                const last = r.timeline[r.timeline.length - 1];
                // A bot's words join the materials, under the turn they were said in.
                if (last && last.text === null && last.kind !== 'protest')
                    last.text = text;
                return true;
            }
        }
        // A bot ends a speech only when no person shares the floor.
        if (sp.every(id => isBot(m, id)) && soon('done', 4500, 7000)) {
            nextStep(m, now);
            return true;
        }
        const opp = s.side ? sideIds(r, other(s.side)).filter(id => bots.includes(id)) : [];
        if (opp.length && !r.objected && soon('object', 1500, 3000) && rng() < 0.15)
            return object(m.id, opp[0], now).ok;
        return false;
    }
    if (m.phase === 'case')
        return ticks(r.cont, bots, 2000, 5000);
    if (m.phase === 'prep')
        return ticks(r.ready, bots.filter(id => sideOf(roleOf(r, id))), 2600, 4000);
    if (m.phase === 'pick') {
        const side = step(m).side;
        if (sideIds(r, side).every(id => !online(m, id) || isBot(m, id)) && soon('pick', 800, 2000)) {
            autoPick(m, now);
            return true;
        }
        return false;
    }
    if (m.phase === 'vote') {
        let did = false;
        for (const id of bots)
            if (r.jurors.includes(id) && r.votes[id] === undefined && soon(`vote:${id}`, 800, 4000)) {
                r.votes[id] = rng() < 0.5;
                did = true;
            }
        return did;
    }
    if (m.phase === 'tiebreak') {
        if (r.roles.judge && bots.includes(r.roles.judge) && soon('tie', 1500, 3000)) {
            decide(m, rng() < 0.5, true, true, now);
            return true;
        }
        return false;
    }
    return m.phase === 'verdict' && ticks(r.cont, bots, 2000, 4000);
}
/** The talking points of this viewer for this moment. */
function promptsFor(m, role) {
    const r = m.game?.round;
    if (!r || !role)
        return [];
    const c = caseOf(r), s = r.steps[r.at], side = sideOf(role);
    if (role === 'juror')
        return c.talk.jury;
    if (!side)
        return [];
    if (m.phase === 'ask')
        return s?.side === side ? [c.ask[side]] : [];
    if (m.phase === 'evidence' && s?.side === side && s.card !== undefined)
        return [c[side][s.card].hint, ...c.talk[side]];
    return c.talk[side];
}
export function stateFor(m, viewerUserId, now = Date.now()) {
    const g = m.game;
    const r = g?.round ?? null;
    const c = r ? caseOf(r) : null;
    const seated = !!g && here(m, viewerUserId) && g.seats.includes(viewerUserId);
    const role = seated && r && m.status === 'play' ? roleOf(r, viewerUserId) : null;
    const side = sideOf(role);
    const s = m.status === 'play' ? step(m) : null;
    const acc = r && m.status === 'play' ? accusation(r) : null;
    const card = c && s?.side && (m.phase === 'evidence' || (m.phase === 'pick' && acc !== null))
        ? { side: s.side, text: m.phase === 'evidence' && s.card !== undefined ? c[s.side][s.card].text : null, against: acc !== null ? c.prosecution[acc].text : null } : null;
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings }, phase: m.phase,
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0, total: m.total, step: g?.stepNo ?? 0,
        round: r?.n ?? 0, rounds: g?.rounds ?? m.settings.rounds,
        roles: r ? { ...r.roles } : null,
        case: c ? { title: c.title, story: c.story, facts: [...c.facts] } : null,
        side: s && m.phase !== 'vote' && m.phase !== 'verdict' && m.phase !== 'tiebreak' ? s.side : null,
        speakers: m.status === 'play' ? speakersOf(m) : [],
        objection: r?.objection ? { by: r.objection.by } : null,
        objected: !!r?.objected, cut: !!r?.cut,
        witness: c && r ? { name: c.witness.name, id: r.witness.id } : null,
        timeline: r ? r.timeline.map(e => ({ ...e })) : [],
        say: m.status === 'play' && r?.say ? { ...r.say } : null,
        card,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
            userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
            score: g?.scores[p.userId] ?? 0,
            ready: !!r && ((m.phase === 'prep' && r.ready.has(p.userId)) || ((m.phase === 'case' || m.phase === 'verdict') && r.cont.has(p.userId))),
            voted: m.phase === 'vote' && !!r && r.votes[p.userId] !== undefined,
            role: r && m.status === 'play' ? roleOf(r, p.userId) : null,
        })),
        me: {
            playing: seated, role, side,
            hand: side && r && c ? c[side].map((e, i) => ({ id: i, text: e.text, hint: e.hint, used: r.used[side].includes(i), reply: side === 'defense' && m.phase === 'pick' && acc === i })) : [],
            witness: seated && r && c && m.status === 'play' && r.witness.id === viewerUserId ? { saw: c.witness.saw, lean: c.witness[r.witness.lean] } : null,
            prompts: m.status === 'play' ? promptsFor(m, role) : [],
            vote: seated && r && m.phase === 'vote' ? r.votes[viewerUserId] ?? null : null,
            ready: seated && !!r && (m.phase === 'prep' ? r.ready.has(viewerUserId) : (m.phase === 'case' || m.phase === 'verdict') && r.cont.has(viewerUserId)),
        },
        verdict: r?.verdict && m.status === 'play' && m.phase === 'verdict' ? {
            guilty: r.verdict.guilty, tie: r.verdict.tie, byJudge: r.verdict.byJudge, punishment: r.verdict.punishment, punished: r.verdict.punished,
            points: { ...r.verdict.points }, votes: Object.entries(r.votes).map(([from, guilty]) => ({ from, guilty })),
        } : null,
        final: m.status === 'results' && g ? (() => {
            const standings = g.seats.map(id => ({ id, name: g.names[id] ?? '?', score: g.scores[id] ?? 0 })).sort((a, b) => b.score - a.score)
                .map((x, _i, all) => ({ ...x, place: 1 + all.filter(y => y.score > x.score).length }));
            return { standings, winners: [...g.winners], history: [...g.history] };
        })() : null,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
// ── Voice ───────────────────────────────────────────────────────────────────────
/** Who may be heard in `court_<id>` at all (tokens and handshake): the players; watchers listen. It does not change per phase. */
export const courtVoiceRights = voiceRights('court', id => matches.get(id) ?? null);
/** Who may be heard RIGHT NOW: in a speech only those who have the floor (in a protest only the objector); otherwise every player. */
export function courtCanPublish(m, identity) {
    if (!m.players.some(p => p.userId === identity && !p.left))
        return false;
    if (m.status !== 'play' || !isSpeech(m.phase))
        return true;
    const o = m.game?.round.objection;
    return o ? o.by === identity : speakersOf(m).includes(identity);
}
export const courtVoiceNow = (room, identity) => {
    const r = courtVoiceRights(room, identity);
    if (!r || !r.canPublish)
        return r;
    const m = matches.get(room.slice('court_'.length));
    return { canPublish: !m || courtCanPublish(m, identity) };
};
export function _reset() { matches.clear(); playerMatch.clear(); }
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=courtService.js.map