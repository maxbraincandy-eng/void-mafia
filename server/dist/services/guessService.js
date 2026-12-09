/**
 * გამოიცანი მოთამაშე — the rooms, the turns, the clues and the guesses.
 *
 * The rules are in guessCore.ts; the names come from the auction's list (aucStats.loadPool), handed to a room when it
 * starts. Two teams; on a team's turn its describer sees a name and gives clues (or talks), the others guess. Only the
 * describer sees the name (and watchers, who cannot play); the other team sees the clues and the guesses, and may
 * steal a name given up on.
 */
import { randomBytes } from 'crypto';
import { ENGINE, DEFAULT_SETTINGS, MAX_CLUES, WRONG_AFTER_LAST, cleanSettings, checkClue, isRight, pointsFor, namesFor, balanceTeams, } from './guessCore.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 4;
export const READY_MS = 5000;
export const STEAL_MS = 12000;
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
        phase: 'ready', deadline: 0, turnLeftMs: 0, current: null, feed: [], stealers: new Set(), score: { red: 0, blue: 0 }, per: {}, log: [], event: null, final: null,
        createdAt: now, emoteAt: new Map(), idleSince: null,
        players: [], spectators: [], kicked: new Set(), nudgedAt: new Map(),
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
export const listMatches = () => [...matches.values()].filter(m => m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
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
    m.feed = [];
    m.current = null;
    m.event = null;
    m.final = null;
    m.stealers = new Set();
    m.status = 'play';
    beginReady(m, now, true);
    return { ok: true, match: m };
}
let eventSeq = 0;
const say = (m, kind, text) => { m.event = { id: ++eventSeq, kind, text }; };
/** The pause before a turn: whose turn, who describes. */
function beginReady(m, now, first = false) {
    if (!first)
        m.turnTeam = other(m.turnTeam);
    m.turnNo += 1;
    const team = m.order[m.turnTeam].filter(id => present(m, id));
    const list = team.length ? team : m.order[m.turnTeam];
    m.describer = list[m.turnIdx[m.turnTeam] % list.length] ?? null;
    m.turnIdx[m.turnTeam] += 1;
    m.current = null;
    m.feed = [];
    m.stealers = new Set();
    m.phase = 'ready';
    m.deadline = now + READY_MS;
}
function drawName(m, now) {
    if (m.deckPos >= m.deck.length) {
        m.deck = shuffle(m.deck);
        m.deckPos = 0;
    }
    const name = m.deck[m.deckPos++];
    m.current = { name, clues: [], wrongAfterLast: 0, shownAt: now, fouled: false };
    m.feed = [];
}
function logName(m, result, points, now, by) {
    const c = m.current;
    m.log.push({ name: c.name, team: m.turnTeam, describer: m.describer ?? '', result, points, clues: [...c.clues], ms: now - c.shownAt, by });
}
/** Points to a team; true when that ends the game. */
function score(m, t, pts, now) {
    m.score[t] = Math.max(-99, m.score[t] + pts);
    if (m.score[t] >= m.settings.target) {
        finish(m, now, t);
        return true;
    }
    return false;
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    switch (m.phase) {
        case 'ready':
            if (now < m.deadline)
                return null;
            m.phase = 'turn';
            m.deadline = now + m.settings.turn * 1000;
            drawName(m, now);
            say(m, 'turn', `${m.turnTeam === 'red' ? '🔴' : '🔵'} ${nameOf(m, m.describer ?? '')} ხსნის!`);
            return { changed: true };
        case 'turn':
            if (now < m.deadline)
                return null;
            if (m.current)
                logName(m, 'timeout', 0, now);
            say(m, 'timeout', '⏰ დრო ამოიწურა!');
            return endTurn(m, now);
        case 'steal':
            if (now < m.deadline)
                return null;
            return endSteal(m, now, null);
        default:
            return null;
    }
}
function endTurn(m, now) {
    if (m.turnNo >= MAX_TURNS) {
        finish(m, now, m.score.red === m.score.blue ? null : m.score.red > m.score.blue ? 'red' : 'blue');
        return { changed: true };
    }
    beginReady(m, now);
    return { changed: true };
}
/** A name given up on: to the other team for a moment, if the host allowed it; else the next name. */
function giveUp(m, now, result) {
    const canSteal = m.settings.steal && result === 'skipped' && (m.settings.mode === 'voice' || (m.current?.clues.length ?? 0) > 0)
        && m.order[other(m.turnTeam)].some(id => present(m, id));
    if (canSteal) {
        m.turnLeftMs = Math.max(0, m.deadline - now);
        m.phase = 'steal';
        m.deadline = now + STEAL_MS;
        m.stealers = new Set();
        return { changed: true };
    }
    logName(m, result, 0, now);
    drawName(m, now);
    return { changed: true };
}
/** The steal is over (a right guess, everybody tried, or time): back to the turn, with the next name. */
function endSteal(m, now, thief) {
    const c = m.current;
    if (thief) {
        logName(m, 'stolen', 1, now, thief);
        m.per[thief] && (m.per[thief].steals += 1);
        say(m, 'stolen', `🕵️ ${nameOf(m, thief)}-მა მოიპარა: ${c.name}!`);
        if (score(m, other(m.turnTeam), 1, now))
            return { changed: true };
    }
    else {
        logName(m, 'skipped', m.settings.skipPenalty ? -1 : 0, now);
        say(m, 'steal-miss', `🤷 ვერავინ მიხვდა — ეს იყო ${c.name}`);
    }
    m.phase = 'turn';
    m.deadline = now + Math.max(3000, m.turnLeftMs);
    drawName(m, now);
    return { changed: true };
}
function finish(m, now, winner) {
    m.status = 'results';
    m.phase = 'results';
    m.final = { winner };
    if (recorder) {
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
        names: m.log.map(l => ({ name: l.name, guessed: l.result === 'guessed' || l.result === 'stolen', ms: l.ms })),
    };
}
// ── The turn ────────────────────────────────────────────────────────────────────
/** Right — unless it is exactly another name on the list that only looks the same ("ნინა 🫸👑🫷" is not "ნინა❤️‍🔥"). */
const rightFor = (m, g, name) => isRight(g, name) && !m.deck.some(n => n !== name && n.normalize('NFC') === g.normalize('NFC'));
const inTurn = (m) => !!m && m.status === 'play' && m.phase === 'turn' && !!m.current;
/** The describer's clue (not when talking). */
export function giveClue(matchId, userId, text) {
    const m = matches.get(matchId);
    if (!inTurn(m) || m.describer !== userId)
        return no('ახლა მინიშნებას ვერ მისცემ.');
    if (m.current.clues.length >= MAX_CLUES)
        return no(`მაქსიმუმ ${MAX_CLUES} მინიშნება.`);
    const r = checkClue(text, m.current.name, m.settings.mode);
    if (!r.ok)
        return no(r.error);
    m.current.clues.push(r.clue);
    return { ok: true, match: m };
}
/** A guess: from the team whose turn it is (not the describer), or, while stealing, from the other team, once each. */
export function guess(matchId, userId, text, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.current || !present(m, userId))
        return no('ახლა ვერ გამოიცნობ.');
    const g = String(text ?? '').trim().slice(0, 60);
    if (!g)
        return no('ცარიელია.');
    const c = m.current;
    if (m.phase === 'steal') {
        if (m.team[userId] !== other(m.turnTeam))
            return no('ახლა მოწინააღმდეგე გუნდი იპარავს.');
        if (m.stealers.has(userId))
            return no('ერთი ცდა გქონდა.');
        m.stealers.add(userId);
        const right = rightFor(m, g, c.name);
        m.feed.push({ by: userId, text: g, right, steal: true });
        if (right) {
            endSteal(m, now, userId);
            return { ok: true, match: m, right };
        }
        const thieves = m.order[other(m.turnTeam)].filter(id => present(m, id));
        if (thieves.every(id => m.stealers.has(id)))
            endSteal(m, now, null);
        return { ok: true, match: m, right };
    }
    if (m.phase !== 'turn')
        return no('ახლა ვერ გამოიცნობ.');
    if (m.team[userId] !== m.turnTeam || userId === m.describer)
        return no('ახლა სხვა გუნდი ხსნის.');
    if (m.settings.mode !== 'voice' && c.clues.length === 0)
        return no('ჯერ მინიშნებას დაელოდე.');
    const right = rightFor(m, g, c.name);
    m.feed.push({ by: userId, text: g, right });
    if (m.feed.length > 14)
        m.feed = m.feed.slice(-14);
    if (right) {
        const pts = pointsFor(m.settings.mode, c.clues.length);
        logName(m, 'guessed', pts, now, userId);
        if (m.describer && m.per[m.describer])
            m.per[m.describer].described += 1;
        if (m.per[userId])
            m.per[userId].guessed += 1;
        say(m, 'right', `🎯 ${nameOf(m, userId)}: ${c.name} (+${pts})`);
        if (score(m, m.turnTeam, pts, now))
            return { ok: true, match: m, right };
        drawName(m, now);
        return { ok: true, match: m, right };
    }
    if (m.settings.mode !== 'voice' && c.clues.length >= MAX_CLUES) {
        c.wrongAfterLast += 1;
        if (c.wrongAfterLast >= WRONG_AFTER_LAST) {
            say(m, 'skip', '😵 ვერ მიხვდნენ…');
            giveUp(m, now, 'skipped');
        }
    }
    return { ok: true, match: m, right };
}
/** The describer gives up on the name (a point lost, if the host said so). */
export function skip(matchId, userId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!inTurn(m) || m.describer !== userId)
        return no('ახლა ვერ გამოტოვებ.');
    if (m.settings.skipPenalty)
        m.score[m.turnTeam] -= 1;
    say(m, 'skip', `⏭ ${nameOf(m, userId)}-მა გამოტოვა`);
    giveUp(m, now, 'skipped');
    return { ok: true, match: m };
}
/** 🚨 Talking: the other team heard the name said. The name is lost, with a point. */
export function foul(matchId, userId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!inTurn(m) || m.settings.mode !== 'voice')
        return no('ახლა ვერ დაიძახებ.');
    if (m.team[userId] !== other(m.turnTeam))
        return no('ფოლს მოწინააღმდეგე იძახებს.');
    if (m.current.fouled)
        return no('უკვე დაიძახეს.');
    m.current.fouled = true;
    m.score[m.turnTeam] -= 1;
    say(m, 'foul', `🚨 ${nameOf(m, userId)}: სახელი თქვა! (−1) — ეს იყო ${m.current.name}`);
    giveUp(m, now, 'foul');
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
    m.feed = [];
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
    const watcher = flags.amSpectator;
    const showName = !!m.current && (describing || watcher || m.status !== 'play');
    const teamList = (t) => (m.status === 'lobby'
        ? humans(m).filter(p => m.chosen[p.userId] === t).map(p => p.userId)
        : m.order[t]).map(id => ({ id, name: nameOf(m, id), connected: !!m.players.find(p => p.userId === id)?.connected, left: !present(m, id) }));
    const best = (k) => {
        const e = Object.entries(m.per).sort((a, b) => b[1][k] - a[1][k])[0];
        return e && e[1][k] > 0 ? { name: nameOf(m, e[0]), n: e[1][k] } : null;
    };
    const inPlay = m.status === 'play';
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
        phase: m.phase, left: inPlay ? Math.max(0, m.deadline - now) : 0,
        turnTotal: m.phase === 'steal' ? STEAL_MS : m.phase === 'ready' ? READY_MS : m.settings.turn * 1000,
        turnTeam: m.turnTeam, turnNo: m.turnNo, describer: m.describer, describerName: m.describer ? nameOf(m, m.describer) : null,
        score: { ...m.score },
        teams: { red: teamList('red'), blue: teamList('blue') },
        chosen: Object.fromEntries(humans(m).map(p => [p.userId, m.chosen[p.userId] ?? null])),
        name: showName ? m.current.name : null,
        clues: m.current ? [...m.current.clues] : [], maxClues: MAX_CLUES,
        feed: m.feed.map(f => ({ byName: nameOf(m, f.by), text: f.text, right: f.right, steal: !!f.steal })),
        event: m.event,
        names: m.status === 'lobby' ? [] : [...m.deck].sort((a, b) => a.localeCompare(b)),
        me: {
            team: myTeam, describing,
            canGuess: inPlay && !!m.current && present(m, viewerUserId) && ((m.phase === 'turn' && myTeam === m.turnTeam && !describing && (m.settings.mode === 'voice' || m.current.clues.length > 0))
                || (m.phase === 'steal' && myTeam === other(m.turnTeam) && !m.stealers.has(viewerUserId))),
            canClue: inPlay && m.phase === 'turn' && describing && m.settings.mode !== 'voice' && !!m.current && m.current.clues.length < MAX_CLUES,
            canFoul: inPlay && m.phase === 'turn' && m.settings.mode === 'voice' && myTeam === other(m.turnTeam) && !!m.current && !m.current.fouled,
            stole: m.stealers.has(viewerUserId),
        },
        done: m.log.filter(l => l.team === m.turnTeam || true).slice(-6).map(l => ({ name: l.name, team: l.team, result: l.result, points: l.points })),
        final: m.status === 'results' && m.final ? {
            winner: m.final.winner,
            awards: { describer: best('described'), guesser: best('guessed'), thief: best('steals') },
            log: m.log.map(l => ({ name: l.name, team: l.team, result: l.result, points: l.points, clues: l.clues, describerName: nameOf(m, l.describer), byName: l.by ? nameOf(m, l.by) : null, secs: Math.round(l.ms / 100) / 10 })),
        } : null,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({ userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ...lookOf(p) })),
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null,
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
//# sourceMappingURL=guessService.js.map