/**
 * Checkers mini-game socket handlers.
 * Completely separate from Mafia rooms.
 */
import { finishTable } from './services/kingStats.js';
import { ok, err, } from './types/index.js';
import { createMatch, getMatch, getMatchByCode, getMatchForSocket, getOpenMatches, applyMove, finishMatch, getAbandonedMatches, } from './services/checkersService.js';
import { award } from './services/legacyService.js';
import { visibleSocketIds } from './lib/stealth.js';
import { buildIceConfig } from './lib/iceConfig.js';
import { voiceJoin, voiceLeave, voiceGetMatchId } from './services/checkersVoiceService.js';
const CHECKERS_ROOM = (id) => `ck:${id}`;
// ── Public state sent to all clients in the room ───────────────────────
// myColor is NOT computed here — the client determines it from its own socket.id
// vs the redSocketId / blackSocketId fields.
function toPublic(match) {
    return {
        id: match.id,
        code: match.code,
        status: match.status,
        // Include socket IDs so each client can self-identify their color.
        red: {
            name: match.red.name,
            profileId: match.red.profileId,
            socketId: match.red.socketId,
        },
        black: match.black ? {
            name: match.black.name,
            profileId: match.black.profileId,
            socketId: match.black.socketId,
        } : null,
        currentTurn: match.currentTurn,
        board: match.board,
        capturedByRed: match.capturedByRed,
        capturedByBlack: match.capturedByBlack,
        winnerColor: match.winnerColor,
        settings: match.settings,
        chat: match.chat.slice(-100),
        spectatorCount: visibleSocketIds(match.spectatorSocketIds).length,
        mustContinueFrom: match.mustContinueFrom,
    };
}
function toListItem(match) {
    return {
        id: match.id,
        code: match.code,
        status: match.status,
        redName: match.red.name,
        blackName: match.black?.name ?? null,
        currentTurn: match.currentTurn,
        spectatorCount: visibleSocketIds(match.spectatorSocketIds).length,
        createdAt: match.createdAt,
    };
}
// Single broadcast to the room — everyone gets the same state.
// Each client self-identifies via its own socket.id.
function broadcastState(io, match) {
    io.to(CHECKERS_ROOM(match.id)).emit('checkers:state', toPublic(match));
}
// ── Abandoned-match sweep ──────────────────────────────────────────────
// A match both players have left must not sit in the lobby list for ever.
// Leave and disconnect normally close it; this catches whatever path does not.
const SWEEP_MS = 60000;
let sweepStarted = false;
/** The King ranking (its XP is the award above): a decided game of two accounts that lasted at least a minute. */
function rankCheckers(match, winner) {
    if (Date.now() - match.createdAt < 60000 || !match.red.profileId || !match.black?.profileId)
        return;
    void finishTable({
        key: `checkers:${match.id}:${match.createdAt}`, game: 'checkers', team: true,
        seats: [{ userId: match.red.profileId, won: winner === 'red' }, { userId: match.black.profileId, won: winner === 'black' }],
    }).catch(e => console.warn('[checkers] not ranked:', e?.message ?? e));
}
/** XP for a game that was really played: a minute and ten moves at least, between two different people. */
export const CHECKERS_XP_MIN = { ms: 60000, moves: 10 };
export function payCheckers(match, winner, loser, lossReason) {
    if (!match.startedAt || Date.now() - match.startedAt < CHECKERS_XP_MIN.ms || (match.moves ?? 0) < CHECKERS_XP_MIN.moves)
        return;
    if (!winner || !loser || (winner.profileId ?? winner.socketId) === (loser.profileId ?? loser.socketId))
        return;
    // Through the legacy funnel so the profile can say this level came from checkers. `award` never throws.
    if (winner.profileId)
        void award({ userId: winner.profileId, source: 'checkers', amount: 20, reason: 'win' });
    if (loser.profileId)
        void award({ userId: loser.profileId, source: 'checkers', amount: 5, reason: lossReason });
}
export function sweepAbandonedCheckers(io) {
    const gone = getAbandonedMatches(id => io.sockets.sockets.has(id));
    for (const m of gone) {
        finishMatch(m, null);
        const rk = CHECKERS_ROOM(m.id);
        io.in(rk).socketsLeave(rk);
    }
    if (gone.length)
        io.emit('checkers:list_update', getOpenMatches().map(toListItem));
    return gone.length;
}
// ── Handler Registration ───────────────────────────────────────────────
export function registerCheckersHandlers(io, socket) {
    if (!sweepStarted) {
        sweepStarted = true;
        setInterval(() => sweepAbandonedCheckers(io), SWEEP_MS).unref?.();
    }
    // ── List open matches ──────────────────────────────────────────────
    socket.on('checkers:list', (cb) => {
        try {
            const open = getOpenMatches().map(toListItem);
            cb(ok(open));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Create match ──────────────────────────────────────────────────
    socket.on('checkers:create', (data, cb) => {
        try {
            const name = String(data?.name ?? 'Player').trim().slice(0, 24) || 'Player';
            const existing = getMatchForSocket(socket.id);
            if (existing && existing.status !== 'finished') {
                return cb(err('You are already in a checkers match.'));
            }
            const match = createMatch({ socketId: socket.id, name, profileId: socket.data.profileId ?? null }, { forcedCapture: true, allowSpectators: true });
            socket.join(CHECKERS_ROOM(match.id));
            cb(ok(toPublic(match)));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Join match ────────────────────────────────────────────────────
    socket.on('checkers:join', (data, cb) => {
        try {
            const name = String(data?.name ?? 'Player').trim().slice(0, 24) || 'Player';
            const match = getMatchByCode(data.code ?? '');
            if (!match)
                return cb(err('Match not found.'));
            if (match.status === 'finished')
                return cb(err('This match has ended.'));
            // Already in this match as red or black — just re-join the room.
            if (match.red.socketId === socket.id || match.black?.socketId === socket.id) {
                socket.join(CHECKERS_ROOM(match.id));
                return cb(ok(toPublic(match)));
            }
            // Check if already in a different active match.
            const existing = getMatchForSocket(socket.id);
            if (existing && existing.id !== match.id && existing.status !== 'finished') {
                return cb(err('You are already in another checkers match.'));
            }
            if (match.status === 'waiting' && !match.black) {
                // Randomly assign colors: 50% chance the joining player gets red (goes first).
                const guest = { socketId: socket.id, name, profileId: socket.data.profileId ?? null };
                if (Math.random() < 0.5) {
                    // Guest becomes red (first mover), host becomes black.
                    match.black = { ...match.red };
                    match.red = guest;
                }
                else {
                    match.black = guest;
                }
                match.status = 'active';
                match.startedAt = Date.now();
                match.updatedAt = Date.now();
                socket.join(CHECKERS_ROOM(match.id));
                broadcastState(io, match);
                io.emit('checkers:list_update', getOpenMatches().map(toListItem));
                cb(ok(toPublic(match)));
            }
            else if (match.settings.allowSpectators && !match.spectatorSocketIds.includes(socket.id)) {
                // Join as spectator.
                match.spectatorSocketIds.push(socket.id);
                socket.join(CHECKERS_ROOM(match.id));
                cb(ok(toPublic(match)));
            }
            else {
                cb(err('Cannot join this match.'));
            }
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Make move ─────────────────────────────────────────────────────
    socket.on('checkers:move', (data, cb) => {
        try {
            const match = getMatch(data.matchId);
            if (!match)
                return cb(err('Match not found.'));
            if (match.status !== 'active')
                return cb(err('Match is not active.'));
            let myColor = null;
            if (match.red.socketId === socket.id)
                myColor = 'red';
            else if (match.black?.socketId === socket.id)
                myColor = 'black';
            if (!myColor)
                return cb(err('You are not a player in this match.'));
            if (match.currentTurn !== myColor)
                return cb(err('Not your turn.'));
            const result = applyMove(match, data.from.row, data.from.col, data.to.row, data.to.col);
            if (!result.ok)
                return cb(err(result.error));
            match.moves = (match.moves ?? 0) + 1;
            match.board = result.board;
            match.mustContinueFrom = result.mustContinueFrom;
            match.inactiveHalfMoves = result.newInactiveHalfMoves;
            if (result.captured) {
                if (myColor === 'red')
                    match.capturedByRed++;
                else
                    match.capturedByBlack++;
            }
            if (result.winnerColor) {
                finishMatch(match, result.winnerColor);
                const winner = result.winnerColor === 'red' ? match.red : match.black;
                const loser = result.winnerColor === 'red' ? match.black : match.red;
                payCheckers(match, winner, loser, 'loss');
                rankCheckers(match, result.winnerColor);
            }
            else if (result.draw) {
                finishMatch(match, null);
            }
            else if (!result.mustContinueFrom) {
                match.currentTurn = myColor === 'red' ? 'black' : 'red';
            }
            match.updatedAt = Date.now();
            broadcastState(io, match);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Resign ────────────────────────────────────────────────────────
    socket.on('checkers:resign', (data, cb) => {
        try {
            const match = getMatch(data.matchId);
            if (!match)
                return cb(err('Match not found.'));
            if (match.status !== 'active')
                return cb(err('Match is not active.'));
            let winner = null;
            if (match.red.socketId === socket.id)
                winner = 'black';
            else if (match.black?.socketId === socket.id)
                winner = 'red';
            else
                return cb(err('You are not a player.'));
            finishMatch(match, winner);
            const loserColor = winner === 'red' ? 'black' : 'red';
            const winnerPart = winner === 'red' ? match.red : match.black;
            const loserPart = loserColor === 'red' ? match.red : match.black;
            payCheckers(match, winnerPart, loserPart, 'forfeit');
            if (winner)
                rankCheckers(match, winner);
            broadcastState(io, match);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Rematch ───────────────────────────────────────────────────────
    socket.on('checkers:rematch', (data, cb) => {
        try {
            const old = getMatch(data.matchId);
            if (!old)
                return cb(err('Match not found.'));
            if (old.status !== 'finished')
                return cb(err('Match is still active.'));
            const isRed = old.red.socketId === socket.id;
            const isBlack = old.black?.socketId === socket.id;
            if (!isRed && !isBlack)
                return cb(err('You are not a player.'));
            // Always swap colors so first-mover alternates each rematch.
            const newRed = { ...old.black };
            const newBlack = { ...old.red };
            const nm = createMatch({ ...newRed }, old.settings);
            nm.black = { ...newBlack };
            nm.status = 'active';
            nm.startedAt = Date.now();
            nm.updatedAt = Date.now();
            // Move both sockets to the new room.
            const redSock = io.sockets.sockets.get(newRed.socketId);
            const blackSock = io.sockets.sockets.get(newBlack.socketId);
            if (redSock) {
                redSock.join(CHECKERS_ROOM(nm.id));
                redSock.leave(CHECKERS_ROOM(old.id));
            }
            if (blackSock) {
                blackSock.join(CHECKERS_ROOM(nm.id));
                blackSock.leave(CHECKERS_ROOM(old.id));
            }
            broadcastState(io, nm);
            cb(ok({ newMatchId: nm.id, newCode: nm.code }));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Leave ─────────────────────────────────────────────────────────
    socket.on('checkers:leave', (data, cb) => {
        try {
            const match = getMatch(data?.matchId);
            if (!match)
                return cb(ok(null));
            handleCheckersLeave(io, socket.id, match);
            socket.leave(CHECKERS_ROOM(match.id));
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Chat ──────────────────────────────────────────────────────────
    socket.on('checkers:chat', (data, cb) => {
        try {
            const match = getMatch(data.matchId);
            if (!match)
                return cb(err('Match not found.'));
            const isParticipant = match.red.socketId === socket.id ||
                match.black?.socketId === socket.id ||
                (match.settings.allowSpectators && match.spectatorSocketIds.includes(socket.id));
            if (!isParticipant)
                return cb(err('Not in this match.'));
            const text = String(data.text ?? '').trim().slice(0, 300);
            if (!text)
                return cb(err('Empty message.'));
            let senderName = 'Spectator';
            if (match.red.socketId === socket.id)
                senderName = match.red.name;
            else if (match.black?.socketId === socket.id)
                senderName = match.black.name;
            const msg = {
                senderId: socket.data.profileId ?? socket.id,
                senderName,
                text,
                ts: Date.now(),
            };
            match.chat.push(msg);
            if (match.chat.length > 200)
                match.chat = match.chat.slice(-200);
            io.to(CHECKERS_ROOM(match.id)).emit('checkers:chat', msg);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Voice: join ───────────────────────────────────────────────────
    socket.on('checkers:voice-join', (data, cb) => {
        try {
            const match = getMatch(data?.matchId);
            if (!match)
                return cb(err('Match not found.'));
            if (match.status === 'finished')
                return cb(err('Match has ended.'));
            const isRed = match.red.socketId === socket.id;
            const isBlack = match.black?.socketId === socket.id;
            const isSpectator = match.spectatorSocketIds.includes(socket.id);
            if (!isRed && !isBlack && !isSpectator)
                return cb(err('Not in this match.'));
            const name = isRed ? match.red.name
                : isBlack ? match.black.name
                    : 'Spectator';
            const existingPeers = voiceJoin(match.id, socket.id, name);
            socket.to(CHECKERS_ROOM(match.id)).emit('checkers:voice-peer-joined', {
                socketId: socket.id,
                name,
            });
            const iceConfig = buildIceConfig();
            cb(ok({
                peers: existingPeers,
                iceServers: iceConfig.iceServers,
                iceTransportPolicy: iceConfig.iceTransportPolicy,
                canSpeak: isRed || isBlack,
            }));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    // ── Voice: leave ──────────────────────────────────────────────────
    socket.on('checkers:voice-leave', (_data, cb) => {
        const matchId = voiceLeave(socket.id);
        if (matchId) {
            socket.to(CHECKERS_ROOM(matchId)).emit('checkers:voice-peer-left', { socketId: socket.id });
        }
        cb?.(ok(null));
    });
    // ── Voice: WebRTC signalling relay ────────────────────────────────
    socket.on('checkers:voice-offer', (data) => {
        io.to(data.to).emit('checkers:voice-offer', { from: socket.id, sdp: data.sdp });
    });
    socket.on('checkers:voice-answer', (data) => {
        io.to(data.to).emit('checkers:voice-answer', { from: socket.id, sdp: data.sdp });
    });
    socket.on('checkers:voice-ice', (data) => {
        io.to(data.to).emit('checkers:voice-ice', { from: socket.id, candidate: data.candidate });
    });
    // ── Voice: Push-to-Talk state ─────────────────────────────────────
    socket.on('checkers:ptt-start', (data) => {
        const match = getMatch(data?.matchId);
        if (!match)
            return;
        const isPlayer = match.red.socketId === socket.id || match.black?.socketId === socket.id;
        if (!isPlayer)
            return;
        socket.to(CHECKERS_ROOM(data.matchId)).emit('checkers:ptt-state', {
            socketId: socket.id,
            speaking: true,
        });
    });
    socket.on('checkers:ptt-stop', (data) => {
        const match = getMatch(data?.matchId);
        if (!match)
            return;
        const isPlayer = match.red.socketId === socket.id || match.black?.socketId === socket.id;
        if (!isPlayer)
            return;
        socket.to(CHECKERS_ROOM(data.matchId)).emit('checkers:ptt-state', {
            socketId: socket.id,
            speaking: false,
        });
    });
}
// ── Disconnect cleanup ─────────────────────────────────────────────────
export function handleCheckersDisconnect(io, socketId) {
    // Voice cleanup for disconnected socket (even if not in a match)
    const voiceMatchId = voiceGetMatchId(socketId);
    if (voiceMatchId) {
        voiceLeave(socketId);
        io.to(CHECKERS_ROOM(voiceMatchId)).emit('checkers:voice-peer-left', { socketId });
        io.to(CHECKERS_ROOM(voiceMatchId)).emit('checkers:ptt-state', { socketId, speaking: false });
    }
    const match = getMatchForSocket(socketId);
    if (!match)
        return;
    handleCheckersLeave(io, socketId, match);
}
function handleCheckersLeave(io, socketId, match) {
    // Voice cleanup: remove from voice room and notify remaining members
    const voiceMatchId = voiceGetMatchId(socketId);
    if (voiceMatchId) {
        voiceLeave(socketId);
        io.to(CHECKERS_ROOM(voiceMatchId)).emit('checkers:voice-peer-left', { socketId });
        io.to(CHECKERS_ROOM(voiceMatchId)).emit('checkers:ptt-state', { socketId, speaking: false });
    }
    // Remove from spectators silently.
    const specIdx = match.spectatorSocketIds.indexOf(socketId);
    if (specIdx !== -1) {
        match.spectatorSocketIds.splice(specIdx, 1);
        broadcastState(io, match);
        return;
    }
    // Player leaving while game is active — opponent wins.
    if (match.status === 'active') {
        let winnerColor = null;
        if (match.red.socketId === socketId)
            winnerColor = 'black';
        else if (match.black?.socketId === socketId)
            winnerColor = 'red';
        if (winnerColor) {
            finishMatch(match, winnerColor);
            broadcastState(io, match);
            io.emit('checkers:list_update', getOpenMatches().map(toListItem));
        }
    }
    else if (match.status === 'waiting' && match.red.socketId === socketId) {
        // Creator left before anyone joined — remove the match.
        const rk = CHECKERS_ROOM(match.id);
        io.in(rk).socketsLeave(rk);
        finishMatch(match, null);
        io.emit('checkers:list_update', getOpenMatches().map(m => ({
            id: m.id, code: m.code, status: m.status,
            redName: m.red.name, blackName: m.black?.name ?? null,
            currentTurn: m.currentTurn, spectatorCount: visibleSocketIds(m.spectatorSocketIds).length, createdAt: m.createdAt,
        })));
    }
}
//# sourceMappingURL=checkers.js.map