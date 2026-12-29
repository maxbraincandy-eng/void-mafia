import { ok, err, } from './types/index.js';
import { setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch, kickFromTable, transferHost, nudge, addBot, removeBot, startMatch, advance, bid, passBid, vetoBid, stealPlayer, setSettings, rematch, abortMatch, castVote, endVote, allyPropose, allyAnswer, giftTo, takeTimeout, say, sayHistory, muteUser, emote, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, tableOf, ENGINE, } from './services/aucService.js';
import { kingRecord } from './services/kingStats.js';
import { recordMatch, getBoard, importPool, loadPool, poolCount, removeFromPool, setStrength, addToPool, marketFor, getMarket } from './services/aucStats.js';
import { isOwner } from './services/testBots.js';
import { clampStrength } from './services/aucCore.js';
import { createHash, timingSafeEqual } from 'crypto';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
const ROOM = (id) => `auc:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
setMatchRecorder(r => { void kingRecord('auc', r); void recordMatch(r).catch(e => console.warn('[auc] a match could not be kept:', e?.message ?? e)); });
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'auc:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('auc:list_update', listMatches()); }
const LOOP_MS = 250;
let loop = null;
let lastSweep = 0;
function tick(io) {
    const now = Date.now();
    for (const m of activeMatches()) {
        let out = null;
        try {
            out = advance(m, now);
        }
        catch (e) {
            console.warn('[auc] a room could not be moved on:', e?.message ?? e);
            continue;
        }
        if (!out)
            continue;
        broadcastState(io, m.id);
        if (m.status !== 'play')
            broadcastList(io);
    }
    if (now - lastSweep > 1000) {
        lastSweep = now;
        for (const id of sweepIdle(now)) {
            io.to(ROOM(id)).emit('auc:gone', { id });
            broadcastList(io);
        }
    }
    if (activeMatches().length === 0 && loop) {
        clearInterval(loop);
        loop = null;
    }
}
function ensureLoop(io) {
    if (loop)
        return;
    loop = setInterval(() => tick(io), LOOP_MS);
    loop.unref();
}
function settle(io, matchId, m) {
    if (m)
        broadcastState(io, matchId);
    else
        io.to(ROOM(matchId)).emit('auc:gone', { id: matchId });
    broadcastList(io);
}
function standUp(io, socket, matchId) {
    const cur = getMatch(matchId);
    if (!cur)
        return;
    const me = userId(socket);
    const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
    socket.leave(ROOM(matchId));
    settle(io, matchId, m);
}
function leaveOtherTable(io, socket, keepMatchId) {
    const cur = tableOf(userId(socket));
    if (cur && cur.id !== keepMatchId)
        standUp(io, socket, cur.id);
}
/**
 * The first filling of the list, once, from the place this version was made: the list the owner sent with the request,
 * put in by a key that only that place holds (here is only its hash), and only until the day after the release. After
 * that the list is the owner's alone, from the game's own screen.
 */
const SEED_HASH = 'd636e28228a8c2f6b59987e51d90d4309c5ccefa991fadcda23bee8777772e1c';
const SEED_UNTIL = Date.parse('2026-12-10T00:00:00Z');
function seedKeyOk(token) {
    if (typeof token !== 'string' || token.length > 200 || Date.now() > SEED_UNTIL)
        return false;
    const a = createHash('sha256').update(token).digest();
    const b = Buffer.from(SEED_HASH, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
}
export function registerAucHandlers(io, socket) {
    const uid = () => userId(socket);
    const engineOk = (d) => d.engine === undefined || d.engine === ENGINE;
    const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';
    registerTableExtras(io, socket, {
        prefix: 'auc',
        label: 'მაფიის აუქციონი',
        room: ROOM,
        getMatch,
        getMatchByCode,
        spectate: spectateMatch,
        kick: kickFromTable, bots: { add: (id, by) => addBot(id, by), remove: removeBot },
        transferHost,
        nudge,
        listWatchable,
        stateFor,
        broadcast: broadcastState,
        settle,
        leaveOther: leaveOtherTable,
        onWatch: () => { },
    });
    const on = (event, handler) => socket.on(`auc:${event}`, (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const r = handler(data, ack);
            if (r && typeof r.catch === 'function')
                r.catch(e => ack(err(e?.message ?? 'error')));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    on('time', (_d, ack) => ack(ok({ now: Date.now() })));
    /** 📊 The market: what each player on the list has gone for (never a strength). */
    on('market', async (_d, ack) => ack(ok(await getMarket())));
    on('list', (_d, ack) => ack(ok(listMatches())));
    on('board', async (d, ack) => ack(ok(await getBoard(d.scope === 'season' ? 'season' : 'all', socket.data.profileId ?? null))));
    on('create', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(STALE));
        const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
        leaveOtherTable(io, socket);
        const who = await whoIsProfile(socket.data.profileId);
        const m = createMatch(uid(), socket.id, nickname, who);
        socket.join(ROOM(m.id));
        broadcastList(io);
        ack(ok(stateFor(m, uid())));
    });
    on('join', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(STALE));
        const code = String(d.code ?? '').trim().toUpperCase();
        const nickname = String(d.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
        const m = getMatchByCode(code);
        if (!m)
            return ack(err('ოთახი ვერ ვიპოვე.'));
        leaveOtherTable(io, socket, m.id);
        const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
        if (!result)
            return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.'));
        socket.join(ROOM(m.id));
        if (result.isNew)
            broadcastState(io, m.id);
        broadcastList(io);
        ack(ok(stateFor(result.match, uid())));
    });
    on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });
    on('start', async (d, ack) => {
        const id = String(d.matchId ?? '');
        const m = getMatch(id);
        if (!m)
            return ack(err('ოთახი ვერ ვიპოვე.'));
        if (m.hostId !== uid())
            return ack(err('თამაშს მხოლოდ ჰოსტი იწყებს.'));
        const pool = await loadPool();
        const market = await marketFor(pool.map(e => e.name)).catch(() => new Map());
        const r = startMatch(id, uid(), pool, Date.now(), market);
        if (!r.ok)
            return ack(err(r.error));
        ensureLoop(io);
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    /** A captain's bid on the lot in front. */
    on('bid', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = bid(id, uid(), d.amount);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** The host's choices, in the lobby. */
    on('settings', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = setSettings(id, uid(), d.settings);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** 🚫 A veto on the lot in front. */
    on('veto', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = vetoBid(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** 🦹 A theft: a bought player from another team. */
    on('steal', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = stealPlayer(id, uid(), d.victim, d.lot);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** A captain will not bid on the lot in front (when everybody who could has passed, it ends at once). */
    on('pass', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = passBid(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        const m = getMatch(id);
        if (m)
            advance(m);
        broadcastState(io, id);
        ack(ok(null));
    });
    /** 🗳 A player's vote for a team (a captain's id); the host can close the vote early. Both answer with the state at once. */
    on('vote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = castVote(id, uid(), d.team);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        if (r.match.status !== 'play')
            broadcastList(io);
        ack(ok(null));
    });
    on('endvote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = endVote(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        if (r.match.status !== 'play')
            broadcastList(io);
        ack(ok(null));
    });
    /** ⛔ The host ends the match that is going on; everybody is back in the lobby. */
    on('abort', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = abortMatch(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    /** 🤝 An offer to buy the lot together, and the answer to it. */
    on('ally', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = allyPropose(id, uid(), d.to);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    on('ally_answer', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = allyAnswer(id, uid(), d.yes);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** 🎁 The fresh lot goes to another captain. */
    on('gift', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = giftTo(id, uid(), d.to);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** ⏱ Ten seconds more on the lot. */
    on('timeout', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = takeTimeout(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** 💬 A line to the room, from a player or a watcher; and the host's way to silence somebody. */
    on('say', (d, ack) => {
        const id = String(d.matchId ?? '');
        const line = say(id, uid(), d.text);
        if (line === 'slow')
            return ack(err('ცოტა ხანს დაელოდე 🙂'));
        if (line === 'muted')
            return ack(err('ჰოსტმა ჩატი გამოგიმეტა — ვერ წერ.'));
        if (!line)
            return ack(ok(null));
        io.to(ROOM(id)).emit('auc:say', { id, ...line });
        ack(ok(null));
    });
    on('say_hist', (d, ack) => {
        const lines = sayHistory(String(d.matchId ?? ''), uid());
        ack(lines ? ok(lines) : err('ოთახი ვერ ვიპოვე.'));
    });
    on('mute', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = muteUser(id, uid(), d.target, d.on);
        if (!r.ok)
            return ack(err(r.error));
        ack(ok(null));
    });
    on('rematch', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = rematch(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    on('emote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const e = emote(id, uid(), d.e);
        if (e)
            io.to(ROOM(id)).emit('auc:emote', { id, ...e });
        ack(ok(null));
    });
    /** How many players are on the list (anybody may know that much; never who is how strong). */
    on('pool_info', async (_d, ack) => ack(ok({ total: await poolCount() })));
    /**
     * The owner's list, pasted: one player to a line, "name - 7". "merge" adds and corrects; "replace" makes it the whole
     * list. Only the owner may do it, and only the owner is ever shown the numbers.
     */
    on('pool_import', async (d, ack) => {
        if (!(await isOwner(socket.data.profileId)))
            return ack(err('მხოლოდ ოუნერს შეუძლია სიის შეცვლა.'));
        const text = String(d.text ?? '').slice(0, 30000);
        if (!text.trim())
            return ack(err('სია ცარიელია.'));
        ack(ok(await importPool(text, d.mode === 'replace' ? 'replace' : 'merge')));
    });
    on('pool_list', async (_d, ack) => {
        if (!(await isOwner(socket.data.profileId)))
            return ack(err('მხოლოდ ოუნერს შეუძლია.'));
        ack(ok(await loadPool()));
    });
    on('pool_remove', async (d, ack) => {
        if (!(await isOwner(socket.data.profileId)))
            return ack(err('მხოლოდ ოუნერს შეუძლია.'));
        ack(ok({ removed: await removeFromPool(String(d.name ?? '')), total: await poolCount() }));
    });
    // One player's strength, changed on its own (the owner types a new number beside the name), and one player added.
    on('pool_set', async (d, ack) => {
        if (!(await isOwner(socket.data.profileId)))
            return ack(err('მხოლოდ ოუნერს შეუძლია.'));
        const ok2 = await setStrength(String(d.name ?? ''), d.strength);
        ack(ok2 ? ok({ name: String(d.name), strength: clampStrength(d.strength) }) : err('ასეთი მოთამაშე სიაში არ არის.'));
    });
    on('pool_add', async (d, ack) => {
        if (!(await isOwner(socket.data.profileId)))
            return ack(err('მხოლოდ ოუნერს შეუძლია.'));
        const r = await addToPool(String(d.name ?? '').slice(0, 80), d.strength);
        if (r === 'bad')
            return ack(err('სახელი ცარიელია.'));
        ack(ok({ result: r, total: await poolCount() }));
    });
    /** The first filling (see SEED_HASH): replaces the list once, by the key, before the day is out. */
    on('pool_seed', async (d, ack) => {
        if (!seedKeyOk(d.key))
            return ack(err('არა.'));
        const text = String(d.text ?? '').slice(0, 30000);
        if (!text.trim())
            return ack(err('სია ცარიელია.'));
        const r = await importPool(text, 'replace');
        ack(ok({ added: r.added, updated: r.updated, removed: r.removed, duplicates: r.duplicates.length, skipped: r.skipped.length, total: r.total }));
    });
    on('resume', (_d, ack) => {
        const m = resumeForUser(uid(), socket.id);
        if (!m)
            return ack(ok(null));
        socket.join(ROOM(m.id));
        ensureLoop(io);
        broadcastState(io, m.id);
        ack(ok(stateFor(m, uid())));
    });
}
export function handleAucDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=auc.js.map