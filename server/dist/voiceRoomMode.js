import { voiceMode } from './services/voiceModeConfig.js';
import { cfBreakerOpen, cfApiStats, CF_BREAKER } from './services/cfApiHealth.js';
import { isOwner as isOwnerProfile } from './services/testBots.js';
export const VOICE_ROOM_LIMITS = {
    /** trouble counts for this long (b, c) */
    troubleWindowMs: 60000,
    /** (b) */ distinctMembers: 2,
    /** (c) */ eventsInWindow: 6,
    /** an entry is forgotten after the room has been empty (cf AND p2p) this long */
    emptyTtlMs: 60000,
    /** the owner's overview shows trouble from this far back */
    historyMs: 10 * 60000,
    /** a member's identical report within this gap is the same incident */
    sameKindGapMs: 3000,
    /** a member's reports beyond this many per window are ignored */
    perMemberPerWindow: 20,
    /** a phone that tried to join a room may ask to move it for this long */
    attemptTtlMs: 60000,
    maxEntries: 5000,
};
/** Kinds of trouble that mean "this phone cannot use the SFU": from a publisher they move the room at once. */
export const FATAL_KINDS = new Set(['fallback', 'setup', 'join-api', 'join-timeout', 'push-api', 'push-timeout', 'push-offer', 'push-ice', 'recover-exhausted', 'unsupported']);
/** Things a phone may mention that say nothing about the SFU (its own network, its microphone): never counted. */
const IGNORED_KINDS = new Set(['socket', 'wake', 'wakepush', 'wakepull', 'mic', 'net', 'offline']);
const SAFE = /^[A-Za-z0-9_.:\-]{1,128}$/;
const cleanKind = (v, max = 24) => String(v ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, max) || 'unknown';
const cleanReason = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9:_-]/g, '').slice(0, 40) || 'unknown';
const sources = new Map();
/** Returns a function that takes the source away again (tests). */
export function registerVoiceMemberSource(name, s) { sources.set(name, s); return () => { if (sources.get(name) === s)
    sources.delete(name); }; }
/** Everybody in the room, in either registry (a socket in both counts once). */
export function roomMembers(room) {
    const out = new Map();
    for (const [name, s] of sources) {
        for (const m of s.members(room)) {
            const cur = out.get(m.sid);
            if (cur) {
                cur.via.push(name);
                cur.publish = cur.publish || m.publish;
                cur.hidden = !!cur.hidden && !!m.hidden;
                cur.who ?? (cur.who = m.who);
            }
            else
                out.set(m.sid, { ...m, via: [name] });
        }
    }
    return [...out.values()];
}
const entries = new Map();
const demotions = [];
const demoteHooks = [];
/** Called after a room has been moved to phone-to-phone (cfSfuVoice.ts nudges members of older builds that do not understand `voice:mode`). */
export function onRoomDemoted(fn) {
    demoteHooks.push(fn);
    return () => { const i = demoteHooks.indexOf(fn); if (i >= 0)
        demoteHooks.splice(i, 1); };
}
function p2pPrefixes() { return String(process.env.VOICE_P2P_PREFIXES ?? '').split(',').map(s => s.trim()).filter(Boolean); }
function startMode(room, now) {
    if (p2pPrefixes().some(p => room.startsWith(p)))
        return { mode: 'p2p', reason: 'prefix' };
    if (cfBreakerOpen(now))
        return { mode: 'p2p', reason: 'breaker' };
    return { mode: 'cfsfu', reason: 'default' };
}
let sweeper = null;
function ensureEntry(room, now) {
    const have = entries.get(room);
    if (have)
        return have;
    if (!SAFE.test(room) || entries.size >= VOICE_ROOM_LIMITS.maxEntries)
        return null;
    const s = startMode(room, now);
    const e = { mode: s.mode, epoch: 1, since: now, reason: s.reason, emptySince: now, events: [] };
    entries.set(room, e);
    if (!sweeper) {
        sweeper = setInterval(() => sweepVoiceRooms(), 15000);
        sweeper.unref?.();
    }
    return e;
}
const view = (e) => ({ mode: e.mode, epoch: e.epoch, since: e.since, reason: e.reason });
/**
 * The transport of a room. Outside `cfsfu` mode that is the master switch's (epoch 0). In `cfsfu` mode a room has an entry:
 * `create` makes one (first ask / first join), otherwise an unknown room is only PEEKED at (what a new room would get).
 */
export function roomMode(room, o = {}) {
    const g = voiceMode();
    if (g !== 'cfsfu')
        return { mode: g, epoch: 0, since: 0, reason: 'global' };
    const now = o.now ?? Date.now();
    const e = o.create ? ensureEntry(room, now) : entries.get(room);
    if (e)
        return view(e);
    const s = startMode(room, now);
    return { mode: s.mode, epoch: 1, since: now, reason: s.reason };
}
/** A room that cannot go phone to phone (too many people in it) says so here: it stays on the SFU and keeps retrying. */
const demoteGuards = [];
export function registerDemoteGuard(fn) { demoteGuards.push(fn); }
/** Move the whole room to phone-to-phone: sticky until the room has been empty for a minute. True when this call did it (false: already so). */
export function demoteRoom(io, room, reason, now = Date.now()) {
    if (voiceMode() !== 'cfsfu')
        return false;
    const e = ensureEntry(room, now);
    if (!e || e.mode === 'p2p')
        return false;
    if (demoteGuards.some(g => !g(room, roomMembers(room).length)))
        return false;
    e.mode = 'p2p';
    e.epoch++;
    e.since = now;
    e.reason = cleanReason(reason);
    demotions.push({ at: now, room: room.slice(0, 40), reason: e.reason });
    if (demotions.length > 500)
        demotions.shift();
    console.warn(`[voicemode] room ${room.slice(0, 24)} moved to phone-to-phone (${e.reason}), epoch ${e.epoch}`);
    const msg = { room, mode: 'p2p', epoch: e.epoch, reason: e.reason };
    for (const m of roomMembers(room))
        io.to(m.sid).emit('voice:mode', msg); // EVERY member, whichever registry it is in (hidden watchers too: they must follow)
    for (const h of demoteHooks) {
        try {
            h(io, room, e.epoch);
        }
        catch { /* a hook must not break the move */ }
    }
    return true;
}
/**
 * A phone (or the server itself, seeing Cloudflare fail) reports trouble with the SFU in `room`. Returns true when this report moved the room.
 * `kind`: short letters/digits/dashes. `isPublisher`: the reporter speaks in this room (a listener-only phone is never enough on its own).
 */
export function noteTrouble(io, room, sid, kind, isPublisher, now = Date.now()) {
    if (voiceMode() !== 'cfsfu')
        return false;
    const k = cleanKind(kind);
    if (IGNORED_KINDS.has(k))
        return false;
    const e = ensureEntry(room, now);
    if (!e)
        return false;
    const L = VOICE_ROOM_LIMITS;
    e.events = e.events.filter(x => now - x.at < L.historyMs);
    // one phone is one voice, whether it is a member yet (its page id / account), has only TRIED to join (the same key, from the attempt) or is just a socket
    const who = roomMembers(room).find(m => m.sid === sid)?.who ?? recentAttempt(sid, room, now)?.who ?? sid;
    const mine = e.events.filter(x => x.who === who && now - x.at < L.troubleWindowMs);
    if (mine.some(x => x.kind === k && now - x.at < L.sameKindGapMs))
        return false; // the same incident, said twice
    if (mine.length >= L.perMemberPerWindow)
        return false; // one phone cannot fill the window on its own
    e.events.push({ at: now, sid, who, kind: k, pub: isPublisher });
    if (e.events.length > 100)
        e.events.shift();
    if (e.mode !== 'cfsfu')
        return false; // already phone-to-phone: only the overview cares
    if (isPublisher && FATAL_KINDS.has(k))
        return demoteRoom(io, room, `trouble:${k}`, now);
    const win = e.events.filter(x => now - x.at < L.troubleWindowMs);
    const distinct = new Set(win.map(x => x.who)).size;
    if (distinct >= L.distinctMembers)
        return demoteRoom(io, room, `multi:${distinct}`, now);
    if (win.length >= L.eventsInWindow && win.some(x => x.pub))
        return demoteRoom(io, room, `flood:${win.length}`, now);
    return false;
}
/** Forget the rooms that have been empty (in every registry) for a minute. Returns how many entries went. */
export function sweepVoiceRooms(now = Date.now()) {
    let removed = 0;
    for (const [room, e] of entries) {
        if (roomMembers(room).length > 0) {
            e.emptySince = null;
            continue;
        }
        if (e.emptySince === null) {
            e.emptySince = now;
            continue;
        }
        if (now - e.emptySince >= VOICE_ROOM_LIMITS.emptyTtlMs) {
            entries.delete(room);
            removed++;
        }
    }
    for (const [sid, a] of attempts)
        if (now - a.at >= VOICE_ROOM_LIMITS.attemptTtlMs)
            attempts.delete(sid);
    return removed;
}
// ── a phone that tried to join a room (and may have failed) may still ask for it to be moved ──
const attempts = new Map();
/** `who`: the phone's page id / account — the same key its membership will carry, so "one phone" stays one whether its join worked or not. */
export function noteJoinAttempt(sid, room, publish, who, now = Date.now()) {
    if (attempts.size > 20000)
        return;
    attempts.set(sid, { room, at: now, publish, who });
}
const recentAttempt = (sid, room, now) => {
    const a = attempts.get(sid);
    return a && a.room === room && now - a.at < VOICE_ROOM_LIMITS.attemptTtlMs ? a : null;
};
/** A small per-socket rate limiter: `ok()` is false when more than `max` calls came within `windowMs`. */
export function makeLimiter(max, windowMs) {
    let hits = [];
    return (now = Date.now()) => {
        hits = hits.filter(t => now - t < windowMs);
        if (hits.length >= max)
            return false;
        hits.push(now);
        return true;
    };
}
export function voiceOverview(now = Date.now()) {
    const stats = cfApiStats(now);
    const names = new Set();
    for (const s of sources.values())
        for (const r of s.rooms())
            names.add(r);
    for (const r of entries.keys())
        names.add(r);
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const rooms = [...names].map(room => {
        const members = roomMembers(room);
        const e = entries.get(room);
        const m = roomMode(room, { now });
        const hist = (e?.events ?? []).filter(x => now - x.at < VOICE_ROOM_LIMITS.historyMs);
        return {
            room, transport: m.mode, epoch: m.epoch, sinceSec: m.since ? Math.max(0, Math.round((now - m.since) / 1000)) : 0, reason: m.reason,
            cf: members.filter(x => x.via.includes('cf')).length, p2p: members.filter(x => x.via.includes('p2p')).length,
            publishers: members.filter(x => x.publish && !x.hidden).length, listeners: members.filter(x => !x.publish || x.hidden).length,
            trouble: hist.slice(-10).map(x => ({ kind: x.kind, ageSec: Math.round((now - x.at) / 1000), publisher: x.pub })), troubleCount: hist.length,
            _n: members.length,
        };
    }).filter(r => r._n > 0) // the rooms somebody is in right now
        .sort((a, b) => (b.transport === 'p2p' ? 1 : 0) - (a.transport === 'p2p' ? 1 : 0) || (b.cf + b.p2p) - (a.cf + a.p2p) || a.room.localeCompare(b.room))
        .map(({ _n, ...r }) => r);
    return {
        at: now, globalMode: voiceMode(), p2pPrefixes: p2pPrefixes(),
        breaker: { ...stats.breaker, rules: `${CF_BREAKER.MIN_SAMPLES}+ of the last ${CF_BREAKER.WINDOW} calls, >=${CF_BREAKER.FAIL_RATE * 100}% failed -> ${CF_BREAKER.OPEN_MS / 60000} min` },
        cfApi: stats.last50, cfRecentFailures: stats.recentFailures,
        demotionsToday: demotions.filter(d => d.at >= dayStart.getTime()).length,
        demotions24h: demotions.filter(d => now - d.at < 24 * 3600000).length,
        recentDemotions: demotions.slice(-10).reverse().map(d => ({ ageSec: Math.round((now - d.at) / 1000), room: d.room, reason: d.reason })),
        rooms,
    };
}
export function registerVoiceRoomMode(io, socket, opts = {}) {
    const isOwner = opts.isOwner ?? isOwnerProfile;
    const askLimit = makeLimiter(30, 10000);
    const demoteLimit = makeLimiter(12, 10000);
    socket.on('voice:room_mode', (data, cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        const room = String(data?.room ?? '');
        if (!SAFE.test(room))
            return reply({ ok: false, error: 'bad room' });
        if (!askLimit())
            return reply({ ok: false, error: 'rate' });
        const m = roomMode(room, { create: true });
        // asking is the first step of joining: remembered as "tried to enter" (a listener's, until the join says more), so a browser that cannot do the SFU at all may ask for the room to move
        const now = Date.now();
        if (!recentAttempt(socket.id, room, now))
            noteJoinAttempt(socket.id, room, false, undefined, now);
        reply({ ok: true, mode: m.mode, epoch: m.epoch });
    });
    socket.on('voice:demote', (data, cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        const room = String(data?.room ?? '');
        if (!SAFE.test(room))
            return reply({ ok: false, error: 'bad room' });
        if (!demoteLimit())
            return reply({ ok: false, error: 'rate' });
        const g = voiceMode();
        if (g !== 'cfsfu')
            return reply({ ok: true, mode: g, epoch: 0 }); // nothing to move: the master switch decides
        const why = cleanKind(data?.why);
        const now = Date.now();
        const me = roomMembers(room).find(m => m.sid === socket.id);
        const tried = recentAttempt(socket.id, room, now);
        if (!me && !tried)
            return reply({ ok: false, error: 'not-in-room' }); // only somebody who is in (or was just trying to enter) that room
        const publisher = me ? me.publish && !me.hidden : !!tried?.publish;
        // 'camera' (the picture travels on the mesh only) and 'unsupported' (this browser cannot do the SFU at all) are not "trouble": the room must move, whoever says so
        if (why === 'camera' || why === 'unsupported' || publisher)
            demoteRoom(io, room, why === 'camera' || why === 'unsupported' ? why : `client:${why}`, now);
        else
            noteTrouble(io, room, socket.id, why, false, now); // a listener's word is only one voice among the others
        const m = roomMode(room, { now });
        reply({ ok: true, mode: m.mode, epoch: m.epoch });
    });
    socket.on('owner:voice_overview', async (a, b) => {
        const cb = typeof a === 'function' ? a : b;
        const reply = typeof cb === 'function' ? cb : () => { };
        try {
            if (!(await isOwner(socket.data?.profileId)))
                return reply({ ok: false, error: 'მხოლოდ ოუნერს შეუძლია.' });
            reply({ ok: true, data: voiceOverview() });
        }
        catch (e) {
            reply({ ok: false, error: String(e?.message ?? 'error').slice(0, 120) });
        }
    });
    socket.on('disconnect', () => { attempts.delete(socket.id); });
}
/** For tests. `all` also forgets the member sources and hooks the cf / p2p files registered when they were loaded. */
export function _resetVoiceRoomMode(all = false) {
    entries.clear();
    demotions.length = 0;
    attempts.clear();
    if (all) {
        sources.clear();
        demoteHooks.length = 0;
    }
    if (sweeper) {
        clearInterval(sweeper);
        sweeper = null;
    }
}
export function _voiceRoomEntries() { return entries; }
//# sourceMappingURL=voiceRoomMode.js.map