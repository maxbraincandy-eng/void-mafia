/**
 * გამოიცანი მოთამაშე — the rooms and the turns, played as Alias is.
 *
 * The rules are in guessCore.ts; the names come from the auction's list (aucStats.loadPool), handed to a room when it
 * starts. Two teams; on a team's turn its describer presses "start", sees a name and explains it in the room's voice;
 * the team shouts; the describer marks it ✓ or →. Only the describer sees the name (and watchers, who cannot play).
 * When the time runs out, the last name is for everybody, and the describer says who got it.
 */
import { randomBytes } from 'crypto';
import { ENGINE, DEFAULT_SETTINGS, cleanSettings, applyMark, namesFor, balanceTeams } from './guessCore.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 4;
/** The describer starts the turn; if they do not, it starts by itself after this long. */
export const READY_MS = 20000;
/** The last name, for everybody: this long for the describer to say who got it. */
export const LAST_MS = 12000;
export const MAX_TURNS = 30;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '👏', '🤯', '🤦', '🕵️', '🎯', '🤡'];
export const EMOTE_GAP_MS = 1200;
const other = (t) => (t === 'red' ? 'blue' : 'red');
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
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
const nameOf = (m, id) => m.players.find(p => p.userId === id)?.nickname ?? '?';
const present = (m, id) => m.players.some(p => p.userId === id && !p.left);
function seatOf(userId, socketId, nickname, who) {
    return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false };
}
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
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
        chosen: {}, team: {}, order: { red: [], blue: [] }, turnIdx: { red: 0, blue: 0 }, deck: [], deckPos: 0, turnTeam: 'red', turnNo: 0, describer: null,
        phase: 'ready', deadline: 0, current: null, score: { red: 0, blue: 0 }, per: {}, log: [], event: null, final: null,
        createdAt: now, emoteAt: new Map(), idleSince: null,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('guess', hostId), nudgedAt: new Map(),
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
    if (m.status !== 'lobby' || m.players.length >= m.maxPlayers)
        return null;
    dropWatcher(m, userId);
    m.players.push(seatOf(userId, socketId, nickname, who));
    playerMatch.set(userId, matchId);
    m.idleSince = null;
    return { match: m, isNew: true };
}
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || !hasSomeoneIn(humans(m)))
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
    if (humans(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
/**
 * A player walks out, or is taken out. In the lobby the seat goes. In a match their team stays as it is (no more bids;
 * what is short is handed out at the end), and it is still placed.
 */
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
    if (humans(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(humans(m)) ?? m.hostId;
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
            if (!humans(m).some(h => h.connected))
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
        if (humans(m).some(h => h.connected)) {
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
    playerCount: humans(m).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
export function startBlock(m) {
    const hs = humans(m);
    if (hs.length < MIN_PLAYERS)
        return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს (ორი გუნდი, ორ-ორი).`;
    if (hs.filter(p => p.connected).length < MIN_PLAYERS)
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    const red = hs.filter(p => m.chosen[p.userId] === 'red').length, blue = hs.filter(p => m.chosen[p.userId] === 'blue').length;
    const free = hs.length - red - blue;
    if (red + free < 2 || blue + free < 2 || Math.abs(red - blue) > free + 1)
        return 'გუნდები ძალიან არათანაბარია.';
    return null;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    m.settings = cleanSettings(input, m.settings);
    return { ok: true, match: m };
}
/** A player picks a team in the lobby (or none: the room puts them where they are needed). */
export function chooseTeam(matchId, userId, t) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'lobby' || !present(m, userId))
        return no('ახლა გუნდს ვერ შეცვლი.');
    m.chosen[userId] = t === 'red' || t === 'blue' ? t : undefined;
    return { ok: true, match: m };
}
/** The host deals the teams out at random. */
export function shuffleTeams(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId || m.status !== 'lobby')
        return no('გუნდებს მხოლოდ ჰოსტი არევს.');
    const ids = shuffle(humans(m).map(p => p.userId));
    m.chosen = Object.fromEntries(ids.map((id, i) => [id, i % 2 ? 'blue' : 'red']));
    return { ok: true, match: m };
}
export function startMatch(matchId, byUserId, pool, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    const hs = humans(m);
    const names = namesFor(pool, m.settings.source, hs.map(p => p.nickname));
    if (names.length < 10)
        return no(pool.length === 0 ? 'მოთამაშეების სია ცარიელია — ოუნერმა უნდა ატვირთოს.' : 'სიაში ძალიან ცოტა სახელია ამ არჩევანით.');
    for (const p of m.players)
        p.left = false;
    m.team = balanceTeams(hs.map(p => p.userId), m.chosen, shuffle);
    m.order = { red: shuffle(hs.filter(p => m.team[p.userId] === 'red').map(p => p.userId)), blue: shuffle(hs.filter(p => m.team[p.userId] === 'blue').map(p => p.userId)) };
    m.turnIdx = { red: 0, blue: 0 };
    m.deck = shuffle(names);
    m.deckPos = 0;
    m.turnTeam = rng() < 0.5 ? 'red' : 'blue';
    m.turnNo = 0;
    m.describer = null;
    m.score = { red: 0, blue: 0 };
    m.per = Object.fromEntries(hs.map(p => [p.userId, { described: 0, guessed: 0, steals: 0 }]));
    m.log = [];
    m.current = null;
    m.event = null;
    m.final = null;
    m.status = 'play';
    beginReady(m, now, true);
    return { ok: true, match: m };
}
let eventSeq = 0;
const say = (m, kind, text) => { m.event = { id: ++eventSeq, kind, text }; };
/** The pause before a turn: whose turn, who describes. The describer presses "start" (or it starts by itself). */
function beginReady(m, now, first = false) {
    if (!first)
        m.turnTeam = other(m.turnTeam);
    m.turnNo += 1;
    const team = m.order[m.turnTeam].filter(id => present(m, id));
    const list = team.length ? team : m.order[m.turnTeam];
    m.describer = list[m.turnIdx[m.turnTeam] % list.length] ?? null;
    m.turnIdx[m.turnTeam] += 1;
    m.current = null;
    m.phase = 'ready';
    m.deadline = now + READY_MS;
}
function drawName(m, now) {
    if (m.deckPos >= m.deck.length) {
        m.deck = shuffle(m.deck);
        m.deckPos = 0;
    }
    m.current = { name: m.deck[m.deckPos++], shownAt: now };
}
function logName(m, result, points, now) {
    const c = m.current;
    m.log.push({ name: c.name, team: m.turnTeam, describer: m.describer ?? '', result, points, ms: now - c.shownAt, turn: m.turnNo });
}
/** True when that ends the game. */
function checkWin(m, now) {
    for (const t of ['red', 'blue'])
        if (m.score[t] >= m.settings.target) {
            finish(m, now, t);
            return true;
        }
    return false;
}
function beginTurn(m, now) {
    m.phase = 'turn';
    m.deadline = now + m.settings.turn * 1000;
    drawName(m, now);
    say(m, 'turn', `${m.turnTeam === 'red' ? '🔴' : '🔵'} ${nameOf(m, m.describer ?? '')} ხსნის!`);
    return { changed: true };
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    switch (m.phase) {
        case 'ready':
            if (now < m.deadline)
                return null;
            return beginTurn(m, now);
        case 'turn':
            if (now < m.deadline)
                return null;
            if (m.settings.lastName && m.current) {
                m.phase = 'last';
                m.deadline = now + LAST_MS;
                say(m, 'last', '⏰ დრო! ბოლო სახელი — ყველასთვის!');
                return { changed: true };
            }
            say(m, 'timeout', '⏰ დრო ამოიწურა!');
            return endTurn(m, now);
        case 'last':
            if (now < m.deadline)
                return null;
            logName(m, 'last-none', 0, now);
            return endTurn(m, now);
        default:
            return null;
    }
}
function endTurn(m, now) {
    m.current = null;
    if (m.turnNo >= MAX_TURNS) {
        finish(m, now, m.score.red === m.score.blue ? null : m.score.red > m.score.blue ? 'red' : 'blue');
        return { changed: true };
    }
    beginReady(m, now);
    return { changed: true };
}
function finish(m, now, winner) {
    m.status = 'results';
    m.phase = 'results';
    m.current = null;
    m.final = { winner };
    if (recorder && countsForRewards(m)) {
        try {
            recorder(recordOf(m, now));
        }
        catch { /* the board is not worth a match */ }
    }
}
function recordOf(m, now) {
    const w = m.final.winner;
    return {
        at: now,
        players: Object.keys(m.team).map(id => ({
            userId: id, nickname: nameOf(m, id), won: !!w && m.team[id] === w,
            described: m.per[id]?.described ?? 0, guessed: m.per[id]?.guessed ?? 0, steals: m.per[id]?.steals ?? 0,
        })),
        score: { ...m.score }, winner: w,
        names: m.log.map(l => ({ name: l.name, guessed: l.result === 'guessed' || l.result === 'last-us' || l.result === 'last-them', ms: l.ms })),
    };
}
// ── The turn ────────────────────────────────────────────────────────────────────
/** The describer is ready: the turn starts now. */
export function startTurn(matchId, userId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'ready' || m.describer !== userId)
        return no('ახლა ვერ დაიწყებ.');
    beginTurn(m, now);
    return { ok: true, match: m };
}
/** The describer marks the name: ✓ guessed (+1), or → skipped (−1 if the host said so). */
export function mark(matchId, userId, got, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'turn' || !m.current || m.describer !== userId)
        return no('ახლა ვერ მონიშნავ.');
    if (now >= m.deadline)
        return no('დრო ამოიწურა.');
    const g = got === true;
    const before = m.score[m.turnTeam];
    m.score[m.turnTeam] = applyMark(before, g, m.settings.skipPenalty);
    logName(m, g ? 'guessed' : 'skipped', m.score[m.turnTeam] - before, now);
    if (g && m.per[userId])
        m.per[userId].described += 1;
    say(m, g ? 'right' : 'skip', g ? `✓ ${m.current.name}` : `→ ${m.current.name}`);
    if (checkWin(m, now))
        return { ok: true, match: m };
    drawName(m, now);
    return { ok: true, match: m };
}
/** The last name, for everybody: the describer says who got it — us, them, or nobody. */
export function lastName(matchId, userId, who, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'last' || !m.current || m.describer !== userId)
        return no('ახლა ვერ მონიშნავ.');
    const w = who === 'us' ? m.turnTeam : who === 'them' ? other(m.turnTeam) : null;
    if (w) {
        m.score[w] += 1;
        if (w === m.turnTeam && m.per[userId])
            m.per[userId].described += 1;
        if (w !== m.turnTeam)
            for (const id of m.order[w])
                if (m.per[id])
                    m.per[id].steals += 1;
    }
    logName(m, w === m.turnTeam ? 'last-us' : w ? 'last-them' : 'last-none', w ? 1 : 0, now);
    say(m, 'right', w ? `🏁 ${m.current.name} — ${w === 'red' ? '🔴 წითლებს' : '🔵 ლურჯებს'} +1` : `🏁 ${m.current.name} — ვერავინ`);
    if (checkWin(m, now))
        return { ok: true, match: m };
    endTurn(m, now);
    return { ok: true, match: m };
}
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი თამაში ვერ დაიწყება.');
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (humans(m).length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(humans(m));
    m.chosen = Object.fromEntries(Object.entries(m.team).filter(([id]) => present(m, id)));
    m.status = 'lobby';
    m.phase = 'ready';
    m.current = null;
    m.log = [];
    m.event = null;
    m.final = null;
    m.score = { red: 0, blue: 0 };
    m.team = {};
    return { ok: true, match: m };
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
export function stateFor(m, viewerUserId, now = Date.now()) {
    const flags = viewerFlags(m, viewerUserId);
    const myTeam = m.status === 'lobby' ? (m.chosen[viewerUserId] ?? null) : (m.team[viewerUserId] ?? null);
    const describing = m.status === 'play' && m.describer === viewerUserId;
    const showName = !!m.current && (describing || flags.amSpectator);
    const teamList = (t) => (m.status === 'lobby'
        ? humans(m).filter(p => m.chosen[p.userId] === t).map(p => p.userId)
        : m.order[t]).map(id => ({ id, name: nameOf(m, id), connected: !!m.players.find(p => p.userId === id)?.connected, left: !present(m, id) }));
    const turnLog = m.log.filter(l => l.turn === m.turnNo);
    const prevNo = m.phase === 'ready' ? m.turnNo - 1 : -1;
    const prev = m.log.filter(l => l.turn === prevNo);
    const best = Object.entries(m.per).sort((a, b) => b[1].described - a[1].described)[0];
    const inPlay = m.status === 'play';
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
        phase: m.phase, left: inPlay ? Math.max(0, m.deadline - now) : 0,
        turnTotal: m.phase === 'last' ? LAST_MS : m.phase === 'ready' ? READY_MS : m.settings.turn * 1000,
        turnTeam: m.turnTeam, turnNo: m.turnNo, describer: m.describer, describerName: m.describer ? nameOf(m, m.describer) : null,
        score: { ...m.score },
        teams: { red: teamList('red'), blue: teamList('blue') },
        chosen: Object.fromEntries(humans(m).map(p => [p.userId, m.chosen[p.userId] ?? null])),
        name: showName ? m.current.name : null,
        event: m.event,
        thisTurn: {
            got: turnLog.filter(l => l.result === 'guessed').length, skipped: turnLog.filter(l => l.result === 'skipped').length,
            names: turnLog.map(l => ({ name: l.name, result: l.result })),
        },
        lastTurn: prev.length ? { team: prev[0].team, describerName: nameOf(m, prev[0].describer), names: prev.map(l => ({ name: l.name, result: l.result })) } : null,
        me: { team: myTeam, describing },
        final: m.status === 'results' && m.final ? {
            winner: m.final.winner,
            awards: { describer: best && best[1].described > 0 ? { name: nameOf(m, best[0]), n: best[1].described } : null },
            perTeam: {
                red: { got: m.log.filter(l => l.team === 'red' && l.result === 'guessed').length, skipped: m.log.filter(l => l.team === 'red' && l.result === 'skipped').length },
                blue: { got: m.log.filter(l => l.team === 'blue' && l.result === 'guessed').length, skipped: m.log.filter(l => l.team === 'blue' && l.result === 'skipped').length },
            },
            log: m.log.map(l => ({ name: l.name, team: l.team, result: l.result, points: l.points, describerName: nameOf(m, l.describer), secs: Math.round(l.ms / 100) / 10 })),
        } : null,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({ userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ...lookOf(p) })),
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'lobby' ? Math.max(0, m.maxPlayers - m.players.length) : 0,
        serverNow: now, engine: ENGINE, ...flags, myUserId: viewerUserId,
    };
}
export function emote(matchId, userId, e, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || !m.players.some(p => p.userId === userId && !p.left))
        return null;
    if (typeof e !== 'string' || !EMOTES.includes(e))
        return null;
    if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS)
        return null;
    m.emoteAt.set(userId, now);
    return { u: userId, e };
}
export const guessVoiceRoom = (matchId) => `guess_${matchId}`;
export const guessVoiceRights = voiceRights('guess', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=guessService.js.map