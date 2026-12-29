import { ok, err, } from './types/index.js';
import { createMatch, getMatch, getMatchByCode, listMatches, joinMatch, switchTeam, leaveMatch, startMatch, startTurn, markWord, endTurn, rematch, disconnectSocket, getSafeState, resumeForUser, allMatches, spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge, tableOf, setAliasSettings, callForbidden, setVorSettings, importVorWords, resetVorWords, markVor, flipVorCard, confirmVorReview, } from './services/aliasService.js';
import { registerTableLobbyChat, registerSeats } from './lib/tableSockets.js';
import { emitToPlayers, socketForUser } from './lib/liveSocket.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';
import { getPlayer, getActiveMute } from './services/playerService.js';
import { lightAvatar } from './lib/avatarUrl.js';
import { canDo, logKick } from './services/moderationService.js';
import { kingRecord } from './services/kingStats.js';
import { countsForRewards } from './services/tablePrivacy.js';
/**
 * The socket room of a table. ვოროვსკოი tables sit in `vor:<id>` so the Games hub counts their people apart
 * from ალიასი's; the events are the same `alias:*` ones for both.
 */
const ROOM = (id) => `${getMatch(id)?.pack === 'vor' ? 'vor' : 'alias'}:${id}`;
const leaveRooms = (socket, id) => { socket.leave(`alias:${id}`); socket.leave(`vor:${id}`); };
function userId(socket) { return socket.data.profileId ?? socket.id; }
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    trackCompletion(ADAPTERS.alias, m);
    // ვოროვსკოი pays King points once a game: two teams, the winners and the losers.
    if (m.vor && m.status === 'finished' && m.winner !== null && !m.dissolved && !m.vor.kingPaid) {
        m.vor.kingPaid = true;
        if (countsForRewards(m))
            void kingRecord('vor', { at: Date.now(), players: m.players.map(p => ({ userId: p.userId, won: p.team === m.winner })), teams: 2, bots: m.players.some(p => /^bot/i.test(p.userId)) });
    }
    // Resolved by identity so a reconnected player keeps receiving state — see
    // lib/liveSocket. The audience gets the same broadcast, each viewer's own version of it.
    emitToPlayers(io, [...m.players, ...m.spectators], 'alias:state', p => getSafeState(m, p.userId), (p, sid) => {
        p.socketId = sid;
        p.connected = true;
    });
}
function broadcastList(io) { io.emit('alias:list_update', listMatches()); }
const turnTimers = new Map();
function clearTurnTimer(id) { const t = turnTimers.get(id); if (t) {
    clearTimeout(t);
    turnTimers.delete(id);
} }
function scheduleTurnEnd(io, matchId) {
    clearTurnTimer(matchId);
    const m = getMatch(matchId);
    if (!m || m.status !== 'play' || !m.turn)
        return;
    const token = m.turn.endsAt;
    const t = setTimeout(() => {
        turnTimers.delete(matchId);
        const cur = getMatch(matchId);
        if (!cur || cur.status !== 'play' || cur.turn?.endsAt !== token)
            return; // stale
        endTurn(matchId);
        broadcastState(io, matchId);
    }, Math.max(0, token - Date.now()));
    turnTimers.set(matchId, t);
}
/**
 * How someone looks at the table, and whether they are staff — from their profile. A guest has no
 * profile, so the table shows them by name alone and they have no powers beyond a player's.
 */
async function whoIs(profileId) {
    try {
        const p = await getPlayer(profileId);
        if (!p)
            return {};
        return { avatar: p.avatar, avatarUrl: lightAvatar(p.id, p.avatarUrl), frame: p.cosmetics?.equippedFrame ?? null, staff: canDo(p, 'kick') };
    }
    catch {
        return {};
    }
}
/** After anything that changed who is at a table: the clock, the people at it, and the open list (its host's name). */
function settle(io, matchId, m) {
    if (m && m.status === 'play' && m.turn)
        scheduleTurnEnd(io, matchId);
    else
        clearTurnTimer(matchId);
    if (m)
        broadcastState(io, matchId);
    broadcastList(io);
}
/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see
 * removePlayer): this is not "close the room", whoever leaves, and the host included.
 */
function standUp(io, socket, matchId) {
    const cur = getMatch(matchId);
    if (!cur)
        return;
    const me = userId(socket);
    const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
    leaveRooms(socket, matchId);
    settle(io, matchId, m);
}
/**
 * One table at a time. Sitting down anywhere first stands up from wherever they were — a person
 * kept on two tables is sent both tables' screens, which is how somebody ends up thrown from one
 * room to another, or looking at a "duplicate" of the room they just left.
 */
function leaveOtherTable(io, socket, keepMatchId) {
    const cur = tableOf(userId(socket));
    if (cur && cur.id !== keepMatchId)
        standUp(io, socket, cur.id);
}
export function registerAliasHandlers(io, socket) {
    const uid = () => userId(socket);
    socket.on('alias:list', (cb) => { try {
        cb(ok(listMatches()));
    }
    catch (e) {
        cb(err(e.message));
    } });
    socket.on('alias:create', async (data, cb) => {
        try {
            const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
            leaveOtherTable(io, socket);
            const who = await whoIs(uid());
            const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8), targetScore: Number(data?.targetScore ?? 30), roundSeconds: Number(data?.roundSeconds ?? 60), pack: data?.pack === 'vor' ? 'vor' : 'alias' }, who);
            socket.join(ROOM(m.id));
            broadcastList(io);
            cb(ok(getSafeState(m, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:join', async (data, cb) => {
        try {
            const code = String(data?.code ?? '').trim().toUpperCase();
            const nickname = String(data?.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
            const m = getMatchByCode(code);
            if (!m)
                return cb(err('Match not found'));
            leaveOtherTable(io, socket, m.id);
            const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIs(uid()));
            if (!result)
                return cb(err('Cannot join — full or already started'));
            socket.join(ROOM(m.id));
            if (result.isNew)
                broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(getSafeState(result.match, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    registerTableLobbyChat(io, socket, {
        prefix: 'alias', room: ROOM, getMatchByCode, roomBases: ['alias:', 'vor:'], getMatch, settle: (_io, id, m) => { if (m) {
            broadcastState(io, id);
        } broadcastList(io); },
        lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch },
    });
    /**
     * Sit down to watch. Same code as joining, but nobody takes a seat: the watcher gets the screen
     * and (through the voice room) the sound, and the players are told someone is looking.
     */
    socket.on('alias:spectate', async (data, cb) => {
        try {
            const code = String(data?.code ?? '').trim().toUpperCase();
            const nickname = String(data?.nickname ?? 'Viewer').trim().slice(0, 24) || 'Viewer';
            const m = getMatchByCode(code);
            if (!m)
                return cb(err('Match not found'));
            leaveOtherTable(io, socket, m.id);
            const result = spectateMatch(m.id, uid(), socket.id, nickname, await whoIs(uid()));
            if (!result)
                return cb(err('Cannot watch this table'));
            socket.join(ROOM(m.id));
            if (result.isNew)
                broadcastState(io, m.id);
            cb(ok(getSafeState(result.match, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** Tables that can be watched — asked for when the watch screen opens, not pushed to everyone. */
    socket.on('alias:watch_list', (cb) => { try {
        cb(ok(listWatchable()));
    }
    catch (e) {
        cb(err(e.message));
    } });
    socket.on('alias:switch_team', (data, cb) => {
        try {
            const m = switchTeam(String(data?.matchId), uid());
            if (!m)
                return cb(err('Cannot switch'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** Back after a drop or a reload — see lies.ts for the reasoning. */
    socket.on('alias:resume', (cb) => {
        try {
            const m = resumeForUser(uid(), socket.id);
            if (!m)
                return cb(ok(null));
            socket.join(ROOM(m.id));
            broadcastState(io, m.id);
            cb(ok(getSafeState(m, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /**
     * Leaving never closes the table for the others. Whoever walks out — a player, a watcher, the host —
     * is simply gone, and the game goes on without them (the host passes to someone else).
     */
    socket.on('alias:leave', (data, cb) => {
        try {
            standUp(io, socket, String(data?.matchId));
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** Remove someone from the table: the host may, and so may staff (a moderator or admin at the table). */
    registerSeats('alias', {
        kick(server, matchId, targetUserId) {
            const res = kickFromTable(matchId, 'staff:panel', targetUserId);
            if (!res)
                throw new Error('ვერ მოხერხდა.');
            const gone = socketForUser(server, res.target.userId, res.target.socketId);
            gone?.emit('alias:kicked', { by: 'staff' });
            if (gone)
                leaveRooms(gone, matchId);
            settle(server, matchId, res.match);
        },
    });
    socket.on('alias:kick', (data, cb) => {
        try {
            const matchId = String(data?.matchId);
            const before = getMatch(matchId);
            const asHost = before?.hostId === uid();
            const actorName = before?.players.find(p => p.userId === uid())?.nickname ?? before?.spectators.find(s => s.userId === uid())?.nickname ?? 'Staff';
            const res = kickFromTable(matchId, uid(), String(data?.targetUserId));
            if (!res)
                return cb(err('Cannot remove them'));
            const gone = socketForUser(io, res.target.userId, res.target.socketId);
            gone?.emit('alias:kicked', { by: asHost ? 'host' : 'staff' });
            if (gone)
                leaveRooms(gone, matchId);
            // Staff acting on a table they do not run leave a trace in the moderation log, like a kick anywhere else.
            if (!asHost)
                void logKick(uid(), actorName, res.target.userId, res.target.nickname, matchId, 'Alias — removed from the table').catch(() => { });
            settle(io, matchId, res.match);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** The host hands the table to another player. The open list shows the new host's name from then on. */
    socket.on('alias:transfer_host', (data, cb) => {
        try {
            const m = transferHost(String(data?.matchId), uid(), String(data?.targetUserId));
            if (!m)
                return cb(err('Cannot hand over the table'));
            settle(io, m.id, m);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** "Wake up": a sound and a buzz on another player's phone. Rate-limited per pair. */
    socket.on('alias:nudge', (data, cb) => {
        try {
            const r = nudge(String(data?.matchId), uid(), String(data?.targetUserId));
            if (r === null)
                return cb(err('Cannot wake them'));
            if (r === 'cooldown')
                return cb(err('cooldown'));
            socketForUser(io, r.to.userId, r.to.socketId)?.emit('alias:nudged', { from: r.from });
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:start', (data, cb) => {
        try {
            const m = startMatch(String(data?.matchId), uid());
            if (!m)
                return cb(err('Cannot start — need at least 1 player per team'));
            broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:start_turn', (data, cb) => {
        try {
            const matchId = String(data?.matchId);
            const m = startTurn(matchId, uid());
            if (!m)
                return cb(err('Not your turn'));
            broadcastState(io, matchId);
            scheduleTurnEnd(io, matchId);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:mark', (data, cb) => {
        try {
            const matchId = String(data?.matchId);
            const m = markWord(matchId, uid(), !!data?.got, data?.cardNo);
            if (!m)
                return cb(err('Cannot mark'));
            broadcastState(io, matchId);
            if (m.status === 'finished') {
                clearTurnTimer(matchId);
                broadcastList(io);
            }
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** ალიასი: the host sets the table up in the lobby (ვოროვსკოი has its own event below). */
    socket.on('alias:settings', (data, cb) => {
        try {
            const m = setAliasSettings(String(data?.matchId), uid(), data ?? {});
            if (!m)
                return cb(err('Cannot change'));
            broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** „აკრძალული!“ — from the team that is not describing. Who may, and how often, is the service's to say. */
    socket.on('alias:forbidden', (data, cb) => {
        try {
            const matchId = String(data?.matchId);
            const m = callForbidden(matchId, uid(), data?.cardNo);
            if (typeof m === 'string')
                return cb(err(m));
            broadcastState(io, matchId);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── ვოროვსკოი ალიასი ──────────────────────────────────────────────
    // Every one of these is checked in the service against who the sender really is; the client's say-so counts for nothing.
    /** The host sets the table up in the lobby. */
    socket.on('alias:vor_settings', (data, cb) => {
        try {
            const m = setVorSettings(String(data?.matchId), uid(), data ?? {});
            if (!m)
                return cb(err('Cannot change'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** The host brings his own word list (JSON) — replacing the default or added to it. */
    socket.on('alias:vor_import', (data, cb) => {
        try {
            const r = importVorWords(String(data?.matchId), uid(), data?.json, data?.mode);
            if ('error' in r)
                return cb(err(r.error));
            broadcastState(io, r.match.id);
            cb(ok({ added: r.added, duplicates: r.duplicates, total: r.match.vor?.cards.length ?? 0 }));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:vor_reset_words', (data, cb) => {
        try {
            const m = resetVorWords(String(data?.matchId), uid());
            if (!m)
                return cb(err('Cannot reset'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** The explainer settles the card: ok · half · skip. */
    socket.on('alias:vor_mark', (data, cb) => {
        try {
            const m = markVor(String(data?.matchId), uid(), data?.mark);
            if (!m)
                return cb(err('Cannot mark'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** The host flips one word of the review. */
    socket.on('alias:vor_flip', (data, cb) => {
        try {
            const m = flipVorCard(String(data?.matchId), uid(), data?.index);
            if (!m)
                return cb(err('Cannot change'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /** The host confirms the points; the next team's turn begins (or the game ends). */
    socket.on('alias:vor_confirm', (data, cb) => {
        try {
            const m = confirmVorReview(String(data?.matchId), uid());
            if (!m)
                return cb(err('Cannot confirm'));
            broadcastState(io, m.id);
            if (m.status === 'finished')
                broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('alias:rematch', (data, cb) => {
        try {
            const m = rematch(String(data?.matchId), uid());
            if (!m)
                return cb(err('Cannot rematch'));
            broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // Simple in-game guess chat (guessers shout here if not on voice).
    socket.on('alias:guess', async (data) => {
        try {
            const m = getMatch(String(data?.matchId));
            if (!m)
                return;
            const p = m.players.find(pl => pl.userId === uid());
            if (!p)
                return;
            // With „აკრძალული!“ on the other team has the word in front of it, so it does not write while the turn runs.
            if (!m.vor && m.settings.forbidden && m.turn && p.team !== m.turn.team)
                return;
            const text = String(data?.text ?? '').trim().slice(0, 60);
            if (!text)
                return;
            // A muted player is muted here too: the moderators' mute applies to every chat, not just Mafia's.
            // They are shown the same notice as anywhere else. A failed lookup never stops the game's chat.
            const pid = socket.data.profileId;
            if (pid) {
                const mute = await getActiveMute(pid).catch(() => null);
                if (mute) {
                    socket.emit('mute:received', { reason: mute.reason, expiresAt: mute.expiresAt });
                    return;
                }
            }
            io.to(ROOM(m.id)).emit('alias:guess', { nickname: p.nickname, team: p.team, text, ts: Date.now() });
        }
        catch { /* ignore */ }
    });
}
export function handleAliasDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    const m = getMatch(matchId);
    if (m)
        broadcastState(io, matchId);
    broadcastList(io);
}
//# sourceMappingURL=alias.js.map