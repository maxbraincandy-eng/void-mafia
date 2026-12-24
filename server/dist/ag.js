import { ok, err, } from './types/index.js';
import * as G from './services/agService.js';
import { botsAct } from './services/agBots.js';
import { recordAgStats, agRankings } from './services/agStats.js';
import { CLIP_GROUPS, clipVersions, saveClip, deleteClip, ClipError } from './services/agClips.js';
import { mintSealCoin } from './services/coinService.js';
import { getPlayer } from './services/playerService.js';
import { kingRecord } from './services/kingStats.js';
import { emitToPlayers, socketForUser } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
export const SEAL_DESCRIPTION = 'არისტოკრატის ბეჭედი — ჯილდო გლეხს';
const NOT_OWNER = 'ამას მხოლოდ მფლობელი აკეთებს.';
const ROOM = (id) => `ag:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
G.setMatchRecorder(r => {
    void kingRecord('ag', r);
    void recordAgStats(r).catch(e => console.warn('[ag] rankings not kept:', e?.message ?? e));
});
let mint = mintSealCoin;
export function _setMint(fn) { mint = fn ?? mintSealCoin; }
function broadcastState(io, matchId) {
    const m = G.getMatch(matchId);
    if (!m)
        return;
    m.dirty = false;
    lastSent.set(m, Date.now());
    emitToPlayers(io, [...m.players, ...m.spectators], 'ag:state', p => G.stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('ag:list_update', G.listMatches()); }
const LOOP_MS = 200;
/** Taps are told together, not one by one. */
const TAP_BEAT_MS = 700;
const lastSent = new WeakMap();
let loop = null;
let lastSweep = 0;
function tick(io) {
    const now = Date.now();
    for (const m of G.activeMatches()) {
        let out = false;
        try {
            const b = botsAct(m, now);
            out = G.advance(m, now) || b;
        }
        catch (e) {
            console.warn('[ag] a room could not be moved on:', e?.message ?? e);
            continue;
        }
        if (!out && !(m.dirty && now - (lastSent.get(m) ?? 0) >= TAP_BEAT_MS))
            continue;
        broadcastState(io, m.id);
        if (m.status !== 'play')
            broadcastList(io);
    }
    if (now - lastSweep > 1000) {
        lastSweep = now;
        for (const id of G.sweepIdle(now)) {
            io.to(ROOM(id)).emit('ag:gone', { id });
            broadcastList(io);
        }
    }
    if (G.activeMatches().length === 0 && loop) {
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
        io.to(ROOM(matchId)).emit('ag:gone', { id: matchId });
    broadcastList(io);
}
function standUp(io, socket, matchId) {
    const cur = G.getMatch(matchId);
    if (!cur)
        return;
    const me = userId(socket);
    const m = G.isSpectator(cur, me) ? G.leaveSpectator(matchId, me) : G.leaveMatch(matchId, me);
    socket.leave(ROOM(matchId));
    settle(io, matchId, m);
}
function leaveOtherTable(io, socket, keepMatchId) {
    const cur = G.tableOf(userId(socket));
    if (cur && cur.id !== keepMatchId)
        standUp(io, socket, cur.id);
}
export function registerAgHandlers(io, socket) {
    const uid = () => userId(socket);
    const account = () => G.isAccount(uid(), socket.data.profileId);
    const engineOk = (d) => d.engine === undefined || d.engine === G.ENGINE;
    registerTableExtras(io, socket, {
        lobby: { all: G.allMatches, get: G.getMatch, over: 'results', lobby: 'lobby', rematch: G.rematch, returnMs: G.RESULTS_MS },
        prefix: 'ag', label: 'არისტოკრატები და გლეხები', room: ROOM, getMatch: G.getMatch, getMatchByCode: G.getMatchByCode,
        spectate: (id, u, sid, nickname, who) => G.spectateMatch(id, u, sid, nickname, who, account()),
        kick: G.kickFromTable, transferHost: G.transferHost, nudge: G.nudge, listWatchable: G.listWatchable, stateFor: G.stateFor,
        broadcast: broadcastState, settle, leaveOther: leaveOtherTable,
    });
    const on = (event, handler) => socket.on(`ag:${event}`, (a, b) => {
        const data = (typeof a === 'function' ? {} : a ?? {});
        const ack = typeof a === 'function' ? a : typeof b === 'function' ? b : () => { };
        const fail = (e) => ack(err(e?.message ?? 'error'));
        try {
            const r = handler(data, ack);
            if (r && typeof r.catch === 'function')
                r.catch(fail);
        }
        catch (e) {
            fail(e);
        }
    });
    on('list', (_d, ack) => ack(ok(G.listMatches())));
    on('create', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(G.E.stale));
        const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
        leaveOtherTable(io, socket);
        const m = G.createMatch(uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId), account());
        socket.join(ROOM(m.id));
        broadcastList(io);
        ack(ok(G.stateFor(m, uid())));
    });
    on('join', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(G.E.stale));
        const nickname = String(d.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
        const m = G.getMatchByCode(String(d.code ?? ''));
        if (!m)
            return ack(err(G.E.noRoom));
        leaveOtherTable(io, socket, m.id);
        const result = G.joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId), account());
        if (!result)
            return ack(err(G.E.cannotJoin));
        socket.join(ROOM(m.id));
        if (result.isNew)
            broadcastState(io, m.id);
        broadcastList(io);
        ack(ok(G.stateFor(result.match, uid())));
    });
    on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });
    /** An action at the table: done, everybody is told, and the clock looks at once (somebody may have been the last one). */
    const act = (event, fn) => on(event, (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = fn(id, d);
        if (!r.ok)
            return ack(err(r.error));
        const m = G.getMatch(id);
        if (m) {
            ensureLoop(io);
            G.advance(m);
        }
        broadcastState(io, id);
        ack(ok(null));
    });
    act('settings', (id, d) => G.setSettings(id, uid(), d.settings));
    act('start', id => G.startMatch(id, uid()));
    act('ready', id => G.ready(id, uid()));
    act('bid', (id, d) => G.bid(id, uid(), d.amount));
    act('pass', id => G.pass(id, uid()));
    act('foreman', (id, d) => G.foreman(id, uid(), d.peasant));
    act('shout', (id, d) => G.shout(id, uid(), d.target, d.phrase));
    act('reply', (id, d) => G.reply(id, uid(), d.phrase));
    act('trick', (id, d) => G.trick(id, uid(), d.peasant, d.kind));
    act('violation', (id, d) => G.violation(id, uid(), d.target));
    act('claim', id => G.claimTask(id, uid()));
    act('catch', (id, d) => G.catchTask(id, uid(), d.suspect, d.task));
    act('share', (id, d) => G.share(id, uid(), d.choice));
    act('search', (id, d) => G.search(id, uid(), d.peasant));
    act('trust', id => G.trust(id, uid()));
    act('bribe', (id, d) => G.bribe(id, uid(), d.amount));
    act('bribe_answer', (id, d) => G.bribeAnswer(id, uid(), d.peasant, d.accept));
    act('pick', (id, d) => G.pickChallenge(id, uid(), d.i));
    act('challenge_done', id => G.challengeDone(id, uid()));
    act('revolt', (id, d) => G.revoltVote(id, uid(), d.yes));
    act('stage_vote', (id, d) => G.stageVote(id, uid(), d.choice));
    act('speak_done', id => G.speakDone(id, uid()));
    act('thanks_done', id => G.thanksDone(id, uid()));
    act('thank', id => G.thank(id, uid()));
    act('skip', (id, d) => G.skip(id, uid(), d.step));
    on('rematch', (d, ack) => { const r = G.rematch(String(d.matchId ?? ''), uid()); if (!r.ok)
        return ack(err(r.error)); settle(io, r.match.id, r.match); ack(ok(null)); });
    on('again', (d, ack) => { const r = G.again(String(d.matchId ?? ''), uid()); if (!r.ok)
        return ack(err(r.error)); ensureLoop(io); settle(io, r.match.id, r.match); ack(ok(null)); });
    // Taps answer only the tapper; the others hear of them at the next beat.
    on('tap', (d, ack) => {
        const r = G.tap(String(d.matchId ?? ''), uid(), d);
        ack(r.ok ? ok(r.work) : err(r.error));
    });
    on('shoo', (d, ack) => { const r = G.shoo(String(d.matchId ?? ''), uid()); ack(r.ok ? ok(G.stateFor(r.match, uid()).me.work) : err(r.error)); });
    on('event_tap', (d, ack) => {
        const r = G.eventTap(String(d.matchId ?? ''), uid(), d);
        ack(r.ok ? ok({ mine: r.mine, flash: r.flash }) : err(r.error));
    });
    on('rankings', async (_d, ack) => ack(ok(await agRankings())));
    // 🔏 One real coin, from the lord's seal. The room remembers it first (no double tap), the ledger's row id makes it once for ever.
    on('seal', async (d, ack) => {
        const id = String(d.matchId ?? '');
        const lord = uid();
        const r = G.seal(id, lord, d.peasant ?? null);
        if (!r.ok)
            return ack(err(r.error));
        if (r.mint) {
            try {
                const paid = await mint(r.mint.userId, r.mint.ref, SEAL_DESCRIPTION);
                const seat = r.match.players.find(p => p.userId === r.mint.userId);
                if (paid.minted && seat)
                    socketForUser(io, seat.userId, seat.socketId)?.emit('coins:updated', { coins: paid.balance });
            }
            catch (e) {
                console.warn('[ag] the seal coin was not written:', e?.message ?? e);
                G.unseal(id, lord);
                return ack(err('ბეჭედი ვერ დაისვა — სცადე კიდევ ერთხელ.'));
            }
        }
        const m = G.getMatch(id);
        if (m)
            G.advance(m);
        broadcastState(io, id);
        ack(ok(null));
    });
    on('resume', (_d, ack) => {
        const m = G.resumeForUser(uid(), socket.id);
        if (!m)
            return ack(ok(null));
        socket.join(ROOM(m.id));
        ensureLoop(io);
        broadcastState(io, m.id);
        ack(ok(G.stateFor(m, uid())));
    });
    // ── 🎙 The recordings: the owner's alone, asked of the database every time, never of the phone ──
    const owner = async () => {
        const id = socket.data.profileId;
        const p = id ? await getPlayer(id) : null;
        if (!id || p?.moderatorLevel !== 'owner')
            throw new Error(NOT_OWNER);
        return id;
    };
    // ── 🤖 Bots, for the owner to try the game alone: his alone as well ──
    const botAct = (event, fn) => on(event, async (d, ack) => {
        try {
            await owner();
        }
        catch (e) {
            return ack(err(e.message === NOT_OWNER ? NOT_OWNER : 'ვერ შესრულდა.'));
        }
        const id = String(d.matchId ?? '');
        const r = fn(id, d);
        if (!r.ok)
            return ack(err(r.error));
        settle(io, id, G.getMatch(id));
        ack(ok(null));
    });
    botAct('bot_add', id => G.addBot(id, uid()));
    botAct('bot_remove', (id, d) => G.removeBot(id, uid(), String(d.botId ?? '')));
    botAct('test_role', (id, d) => G.setTestRole(id, uid(), d.role));
    const clipError = (ack) => (e) => ack(err(e instanceof ClipError || e?.message === NOT_OWNER ? e.message : 'ვერ შესრულდა.'));
    on('voice_admin', async (_d, ack) => {
        try {
            await owner();
            const versions = await clipVersions();
            ack(ok({ groups: CLIP_GROUPS.map(g => ({ group: g.group, items: g.items.map(x => ({ id: x.id, text: x.text, version: versions[x.id] ?? null })) })) }));
        }
        catch (e) {
            clipError(ack)(e);
        }
    });
    on('voice_save', async (d, ack) => {
        try {
            const by = await owner();
            const version = await saveClip(d.id, d.data, by);
            io.emit('ag:clips', {});
            ack(ok({ version }));
        }
        catch (e) {
            clipError(ack)(e);
        }
    });
    on('voice_delete', async (d, ack) => {
        try {
            await owner();
            await deleteClip(d.id);
            io.emit('ag:clips', {});
            ack(ok(null));
        }
        catch (e) {
            clipError(ack)(e);
        }
    });
}
export function handleAgDisconnect(io, socketId) {
    const matchId = G.disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, G.getMatch(matchId));
}
//# sourceMappingURL=ag.js.map