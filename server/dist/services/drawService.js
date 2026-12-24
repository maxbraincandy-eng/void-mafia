/**
 * დახაზე & გამოიცანი (Draw & Guess / Skribbl) — one player draws a secret
 * word while others guess in chat; faster correct guesses score more. Rotates
 * the drawer; most points after N rounds wins. Stroke relay + turn timers live
 * in the socket layer (draw.ts). Pure logic here; UNO/Blackout conventions.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice rights — is the
 * shared table kit's (tableKit.ts); what is this game's own is what happens to a
 * turn when somebody walks out, and what a watcher may see of it (never the word).
 */
import { randomBytes } from 'crypto';
import { DRAW_WORDS } from './drawWords.js';
import { isListed, bornPrivate } from './tablePrivacy.js';
import { person, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, hasSomeoneIn, isWatcher, isPlayer, } from './tableKit.js';
const matches = new Map();
/** Which table somebody is at — as a player or as a watcher. */
const playerMatch = new Map();
const code6 = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join(''); };
function shuffle(a) { const r = [...a]; for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
} return r; }
const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, '');
const isActive = (m) => m.status === 'choosing' || m.status === 'drawing' || m.status === 'turnend';
/** A game needs this many people actually there to go on. */
export const MIN_PLAYERS = 2;
const newPlayer = (userId, socketId, nickname, seat, who) => ({ userId, socketId, nickname, seat, connected: true, score: 0, guessedThisTurn: false, roundScore: 0, ...person(who) });
export function createMatch(hostId, socketId, nickname, opts, who) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'waiting', hostId,
        maxPlayers: Math.min(12, Math.max(2, Number(opts.maxPlayers ?? 8))),
        players: [newPlayer(hostId, socketId, nickname, 0, who)],
        spectators: [], kicked: new Set(), ...bornPrivate('draw', hostId), nudgedAt: new Map(), left: [],
        settings: { rounds: Math.min(8, Math.max(1, Number(opts.rounds ?? 3))), drawSeconds: Math.min(120, Math.max(30, Number(opts.drawSeconds ?? 70))) },
        deck: shuffle(DRAW_WORDS), deckPos: 0,
        turnOrder: [], turnIdx: -1, round: 1,
        drawerId: null, word: null, wordChoices: [], endsAt: 0, correctThisTurn: 0, segs: [], lastWord: null, winner: null, dissolved: false, createdAt: Date.now(),
    };
    matches.set(id, m);
    playerMatch.set(hostId, id);
    setTimeout(() => matches.delete(id), 3 * 60 * 60 * 1000).unref?.();
    return m;
}
export function getMatch(id) { return matches.get(id) ?? null; }
export function getMatchByCode(code) { for (const m of matches.values())
    if (m.code === code && m.status !== 'finished')
        return m; return null; }
export function getMatchForSocket(socketId) { for (const m of matches.values())
    if (m.players.some(p => p.socketId === socketId))
        return m; return null; }
function getWatchedMatchForSocket(socketId) { for (const m of matches.values())
    if (m.spectators.some(s => s.socketId === socketId))
        return m; return null; }
export function isSpectator(m, userId) { return isWatcher(m, userId); }
/** The table someone is at, as a player or a watcher. */
export function tableOf(userId) { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }
const hostName = (m) => m.players.find(p => p.userId === m.hostId)?.nickname ?? '?';
export function listMatches() {
    return [...matches.values()].filter(m => isListed(m) && m.status === 'waiting' && hasSomeoneIn(m.players)).map(m => ({ id: m.id, code: m.code, hostName: hostName(m), playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds, drawSeconds: m.settings.drawSeconds }));
}
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable() {
    return [...matches.values()].filter(m => isListed(m) && m.status !== 'finished' && hasSomeoneIn(m.players)).map(m => ({
        id: m.id, code: m.code, hostName: hostName(m), playerCount: m.players.length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.settings.rounds, drawSeconds: m.settings.drawSeconds, spectatorCount: watcherCount(m),
    }));
}
export function joinMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.kicked.has(userId))
        return null;
    const ex = m.players.find(p => p.userId === userId);
    if (ex) {
        ex.socketId = socketId;
        ex.connected = true;
        playerMatch.set(userId, matchId);
        return { match: m, isNew: false };
    }
    if (m.status !== 'waiting' || m.players.length >= m.maxPlayers)
        return null;
    // Somebody who was watching and now takes a seat is no longer watching.
    dropWatcher(m, userId);
    m.players.push(newPlayer(userId, socketId, nickname, m.players.length, who));
    playerMatch.set(userId, matchId);
    return { match: m, isNew: true };
}
/**
 * Sit down to watch — in the lobby or mid-game, never at a table that has finished. A watcher is not a player:
 * not counted for "full", for starting, or for "everyone has guessed"; never draws; never sees the word.
 */
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.status === 'finished')
        return null;
    const r = addWatcher(m, userId, socketId, nickname, who);
    if (!r)
        return null;
    playerMatch.set(userId, matchId);
    return { match: m, isNew: r.isNew };
}
/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId, userId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    dropWatcher(m, userId);
    if (playerMatch.get(userId) === matchId)
        playerMatch.delete(userId);
    if (m.players.length === 0 && m.spectators.length === 0) {
        matches.delete(matchId);
        return null;
    }
    return m;
}
/** End the game for everyone still here: too few are left to play it. Watchers are told by the state. */
function dissolve(m) {
    m.status = 'finished';
    m.dissolved = true;
    m.winner = null;
    m.word = null;
    m.wordChoices = [];
    m.segs = [];
    m.drawerId = null;
}
/**
 * The last player has gone. A table with people still watching stays, closed, so they are told it is over;
 * with nobody left it is deleted.
 */
function closeOrDelete(m) {
    if (m.spectators.length === 0) {
        matches.delete(m.id);
        return null;
    }
    dissolve(m);
    return m;
}
/** Every guesser still there has guessed (and there is at least one). Watchers are not guessers. */
export function everyoneGuessed(m) {
    const guessers = m.players.filter(p => p.connected && p.userId !== m.drawerId);
    return guessers.length > 0 && guessers.every(p => p.guessedThisTurn);
}
/**
 * The drawer is gone (walked out, removed, or dropped): their turn ends now. Still choosing — nothing was drawn,
 * so the next drawer is up at once; drawing — the word is shown, and the short pause before the next turn starts.
 */
function drawerGone(m) {
    if (m.status === 'choosing')
        advance(m);
    else if (m.status === 'drawing')
        endTurnOf(m);
}
/** After somebody left or was removed mid-game: can it go on, and was that the last guess the turn waited for? */
function recheck(m, goneId, wasDrawer) {
    if (!isActive(m))
        return;
    if (m.players.filter(p => p.connected).length < MIN_PLAYERS) {
        dissolve(m);
        return;
    }
    if (wasDrawer && m.drawerId === goneId) {
        drawerGone(m);
        return;
    }
    if (m.status === 'drawing' && everyoneGuessed(m))
        endTurnOf(m);
}
/**
 * A player leaves the table — by choice, or because they were removed. The table goes on without them: the host
 * passes to someone still there, a drawer's turn ends, the turn order closes up behind them, and the game ends
 * (as `dissolved`) only when fewer than two people are left at it to play.
 *
 * It used to end the match for everybody the moment anyone walked out mid-game — and the host walking out of the
 * lobby closed the room too.
 */
function removePlayer(m, userId) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(pl => pl.userId === userId);
    if (!p)
        return m;
    const wasDrawer = isActive(m) && m.drawerId === userId;
    m.players = m.players.filter(pl => pl.userId !== userId);
    m.players.forEach((pl, i) => { pl.seat = i; });
    if (m.status !== 'waiting')
        m.left.push({ userId: p.userId, nickname: p.nickname, score: p.score, ...lookOf(p) });
    const i = m.turnOrder.indexOf(userId);
    if (i >= 0) {
        m.turnOrder.splice(i, 1);
        // Before the current drawer, or the drawer: the index moves back one, so the next turn is the same person's.
        if (i <= m.turnIdx)
            m.turnIdx--;
    }
    if (m.players.length === 0)
        return closeOrDelete(m);
    if (m.hostId === userId)
        m.hostId = nextHost(m.players);
    recheck(m, userId, wasDrawer);
    return m;
}
export function leaveMatch(matchId, userId) {
    const m = matches.get(matchId);
    return m ? removePlayer(m, userId) : null;
}
/**
 * Remove someone from the table (the host, or staff at the table). They cannot sit back down at it. A player is
 * taken out like one who left; a watcher simply stops watching.
 */
export function kickFromTable(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    const target = kickTarget(m, byUserId, targetUserId);
    if (!target)
        return null;
    return { match: isPlayer(m, targetUserId) ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
/** The host hands the table to another player who is there. */
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    return m && handOver(m, byUserId, targetUserId) ? m : null;
}
/** "Wake up": players only, one per pair every few seconds. */
export function nudge(matchId, byUserId, targetUserId, now = Date.now()) {
    const m = matches.get(matchId);
    return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}
/** Re-attach a player (or a watcher) who came back on a new socket. See liesService.resumeForUser. */
export function resumeForUser(userId, socketId) {
    const id = playerMatch.get(userId);
    const m = id ? matches.get(id) : null;
    if (!m || m.dissolved || m.status === 'finished') {
        if (id)
            playerMatch.delete(userId);
        return null;
    }
    const p = m.players.find(pl => pl.userId === userId);
    if (p) {
        p.socketId = socketId;
        p.connected = true;
        return m;
    }
    const s = m.spectators.find(sp => sp.userId === userId);
    if (s) {
        s.socketId = socketId;
        s.connected = true;
        return m;
    }
    playerMatch.delete(userId);
    return null;
}
export function disconnectSocket(socketId) {
    // A watcher who drops is simply gone — nothing waits for them. A reload sits them down again.
    const watched = getWatchedMatchForSocket(socketId);
    if (watched) {
        const who = watched.spectators.find(sp => sp.socketId === socketId);
        leaveSpectator(watched.id, who.userId);
        return watched.id;
    }
    const m = getMatchForSocket(socketId);
    if (!m)
        return null;
    const p = m.players.find(pl => pl.socketId === socketId);
    if (m.status === 'waiting' || m.status === 'finished') {
        removePlayer(m, p.userId);
        return m.id;
    }
    // Mid-game a dropped phone keeps its seat (and its points) for when it comes back — but nothing waits for it:
    // a drawer's turn ends, and a turn that was waiting only for their guess is over.
    p.connected = false;
    if (m.drawerId === p.userId)
        drawerGone(m);
    else if (m.status === 'drawing' && everyoneGuessed(m))
        endTurnOf(m);
    return m.id;
}
function threeWords(m) {
    const out = [];
    for (let i = 0; i < 3; i++) {
        if (m.deckPos >= m.deck.length) {
            m.deck = shuffle(DRAW_WORDS);
            m.deckPos = 0;
        }
        out.push(m.deck[m.deckPos++]);
    }
    return out;
}
export function startMatch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId || m.status !== 'waiting' || m.players.length < MIN_PLAYERS)
        return null;
    m.turnOrder = shuffle(m.players.map(p => p.userId));
    m.turnIdx = -1;
    m.round = 1;
    m.left = [];
    m.players.forEach(p => { p.score = 0; });
    advance(m);
    return m;
}
/** Enter the word-choice phase for this drawer. */
function beginChoosing(m, drawerId) {
    m.drawerId = drawerId;
    m.status = 'choosing';
    m.word = null;
    m.wordChoices = threeWords(m);
    m.segs = [];
    m.correctThisTurn = 0;
    m.players.forEach(p => { p.guessedThisTurn = false; });
    m.endsAt = Date.now() + 15000; // auto-pick fallback
}
/** The rounds are played out: the most points wins (a tie goes to whoever is first in the list). */
function finish(m) {
    m.status = 'finished';
    let best = null;
    for (const p of m.players)
        if (!best || p.score > best.score)
            best = p;
    m.winner = best?.userId ?? null;
    m.drawerId = null;
    m.word = null;
    m.wordChoices = [];
}
/**
 * The next drawer: the next one in the order who is there (a dropped phone is passed over); a full pass through
 * the order is a round, and past the last round the game is over. Nobody there to draw at all ends it.
 */
function advance(m) {
    if (!m.turnOrder.some(uid => m.players.some(p => p.userId === uid && p.connected))) {
        dissolve(m);
        return;
    }
    for (;;) {
        let pos = m.turnIdx + 1;
        if (pos >= m.turnOrder.length) {
            pos = 0;
            m.round++;
        }
        m.turnIdx = pos;
        if (m.round > m.settings.rounds) {
            finish(m);
            return;
        }
        const uid = m.turnOrder[pos];
        if (m.players.some(p => p.userId === uid && p.connected)) {
            beginChoosing(m, uid);
            return;
        }
    }
}
export function chooseWord(matchId, byUserId, word) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'choosing' || m.drawerId !== byUserId || !isPlayer(m, byUserId))
        return null;
    const w = m.wordChoices.includes(word) ? word : m.wordChoices[0];
    m.word = w;
    m.wordChoices = [];
    m.status = 'drawing';
    m.endsAt = Date.now() + m.settings.drawSeconds * 1000;
    return m;
}
/** Auto-pick the first choice if the drawer dawdles. */
export function autoChoose(matchId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'choosing')
        return null;
    // A drawer who is no longer there is not given a word to draw for nobody.
    if (!m.players.some(p => p.userId === m.drawerId && p.connected)) {
        advance(m);
        return m;
    }
    return chooseWord(matchId, m.drawerId, m.wordChoices[0]);
}
export function guess(matchId, userId, text) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'drawing')
        return null;
    const p = m.players.find(pl => pl.userId === userId);
    if (!p)
        return null; // a watcher does not guess
    const clean = String(text ?? '').trim().slice(0, 60);
    if (!clean)
        return null;
    if (userId === m.drawerId || p.guessedThisTurn)
        return { kind: 'insider', nickname: p.nickname, text: clean };
    if (m.word && norm(clean) === norm(m.word)) {
        p.guessedThisTurn = true;
        const frac = Math.max(0, (m.endsAt - Date.now()) / (m.settings.drawSeconds * 1000));
        p.score += 60 + Math.round(frac * 90) + Math.max(0, 30 - m.correctThisTurn * 8); // speed + order bonus
        m.correctThisTurn++;
        const drawer = m.players.find(pl => pl.userId === m.drawerId);
        if (drawer)
            drawer.score += 35; // drawer rewarded per correct guess
        return { kind: 'correct', nickname: p.nickname, allGuessed: everyoneGuessed(m) };
    }
    if (m.word && norm(m.word).length > 1 && norm(clean).includes(norm(m.word)))
        return { kind: 'insider', nickname: p.nickname, text: clean };
    return { kind: 'chat', nickname: p.nickname, text: clean };
}
/** Who may be sent a message that could give the word away: the drawer and whoever has guessed it. */
export function insiders(m) {
    return m.players.filter(p => p.userId === m.drawerId || p.guessedThisTurn);
}
function endTurnOf(m) {
    m.lastWord = m.word ?? (m.wordChoices[0] ?? null);
    m.status = 'turnend';
    m.word = null;
    m.wordChoices = [];
    m.endsAt = Date.now() + 6000;
}
/** Time up or everyone guessed → reveal, brief scoreboard, then advance. */
export function endTurn(matchId) {
    const m = matches.get(matchId);
    if (!m || (m.status !== 'drawing' && m.status !== 'choosing'))
        return null;
    endTurnOf(m);
    return m;
}
export function nextTurn(matchId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'turnend')
        return null;
    advance(m);
    return m;
}
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'finished' || m.hostId !== byUserId)
        return null;
    m.status = 'waiting';
    m.players = m.players.filter(p => p.connected);
    m.players.forEach((p, i) => { p.seat = i; p.score = 0; p.guessedThisTurn = false; });
    if (m.players.length === 0) {
        matches.delete(matchId);
        return null;
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(m.players);
    m.turnOrder = [];
    m.turnIdx = -1;
    m.round = 1;
    m.drawerId = null;
    m.word = null;
    m.wordChoices = [];
    m.segs = [];
    m.lastWord = null;
    m.winner = null;
    m.dissolved = false;
    m.left = [];
    return m;
}
// Drawing ops (relayed by socket layer; accumulated for late joiners and watchers).
export function addSeg(matchId, byUserId, seg) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'drawing' || m.drawerId !== byUserId || !isPlayer(m, byUserId))
        return false;
    if (m.segs.length < 6000)
        m.segs.push(seg);
    return true;
}
export function clearCanvas(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'drawing' || m.drawerId !== byUserId || !isPlayer(m, byUserId))
        return false;
    m.segs = [];
    return true;
}
function maskFor(word) {
    if (!word)
        return null;
    return word.split('').map(ch => (ch === ' ' ? '  ' : '_')).join(' ') + ` (${word.replace(/\s/g, '').length})`;
}
/**
 * One viewer's version of the table. A watcher gets the mask, the scores, the clock and who is drawing — never the
 * word, never the drawer's three choices.
 */
export function getSafeState(m, viewerUserId) {
    const viewer = m.players.find(p => p.userId === viewerUserId) ?? null;
    const amDrawer = !!viewer && m.drawerId === viewerUserId;
    const drawer = m.drawerId ? m.players.find(p => p.userId === m.drawerId) : null;
    // Players who already guessed correctly may see the word too.
    const canSeeWord = amDrawer || (viewer?.guessedThisTurn ?? false);
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers,
        players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, seat: p.seat, connected: p.connected, score: p.score, guessedThisTurn: p.guessedThisTurn, ...lookOf(p) })),
        spectators: publicWatchers(m),
        left: m.left.map(l => ({ ...l })),
        settings: m.settings, round: Math.min(m.round, m.settings.rounds), totalRounds: m.settings.rounds,
        drawerId: m.drawerId, drawerName: drawer?.nickname ?? null, amDrawer,
        myWord: canSeeWord ? m.word : null,
        myChoices: amDrawer && m.status === 'choosing' ? m.wordChoices : null,
        wordMask: m.status === 'drawing' ? maskFor(m.word) : null,
        revealedWord: m.status === 'turnend' ? m.lastWord : null,
        endsAt: m.endsAt,
        iGuessed: viewer?.guessedThisTurn ?? false,
        winnerId: m.winner,
        dissolved: m.dissolved,
        ...viewerFlags(m, viewerUserId),
        myUserId: viewerUserId,
    };
}
/** The voice room of a match is named after it — the client and the token route both rely on this. */
export const drawVoiceRoom = (matchId) => `draw_${matchId}`;
/** Who may be HEARD in a match's voice room: its players. A watcher or a stranger only listens. */
export const drawVoiceRights = voiceRights('draw', getMatch);
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) {
    const m = matches.get(id);
    if (!m)
        return;
    matches.delete(id);
    for (const p of [...m.players, ...m.spectators])
        if (playerMatch.get(p.userId) === id)
            playerMatch.delete(p.userId);
}
//# sourceMappingURL=drawService.js.map