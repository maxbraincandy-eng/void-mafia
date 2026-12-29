/**
 * Moderator quick-actions panel, over sockets: one screen with new reports, suspicious accounts that are online
 * right now, the latest moderation actions, a player search and "who is in my room".
 *
 * The rules (who may do what, the suspicion score) live in services/modQuickCore.ts and are unit-tested. This file
 * only reads the database, applies those rules, and calls the SAME service functions the old `mod:*` handlers call
 * (warnPlayer / mutePlayer / banPlayer / resolveReport …) so mod_logs entries are identical. The socket side
 * effects (the target is told, a banned player is disconnected, a kick leaves the room) come in through `deps`
 * from socket.ts, which owns that machinery.
 *
 * Never returned: emails, IPs, password hashes, auth accounts. Only what ModDashboardPage already shows.
 */
import { sql } from './db.js';
import { getPlayer } from './services/playerService.js';
import { warnPlayer, mutePlayer, unmutePlayer, banPlayer, unbanPlayer, unfreezeAccount, resolveReport, assignReport, canDo, addModNote, getModNotes, logVisibility, } from './services/moderationService.js';
import { hiddenOnlineFrom, hiddenAtTableFrom } from './lib/stealth.js';
import { liveBoard, playerCard } from './modConsole.js';
import { registerModRoomHandlers, registerWarningHandlers, installRoomGate } from './modRoom.js';
import { E_PRIVATE_ROOM } from './ownerRooms.js';
import { getOnlineProfileIds, isOnlineRaw } from './services/friendService.js';
import { checkQuickAct, rankOf, suspicionScore, likeEscape, cleanText, NOTE_MAX, } from './services/modQuickCore.js';
import { getLiveCounts, liveRows } from './gamesLive.js';
import { collectRoomPeople } from './modQuickRoom.js';
const DAY = 86400000;
const WARN_CATEGORIES = ['offensive_language', 'voice_abuse', 'spam', 'game_sabotage', 'harassment', 'inappropriate_avatar_name', 'bug_abuse', 'other'];
const ACTIVE_REPORT = `('open','reviewing')`;
/** Report / warning signals per player. `ids` null = everyone who has any (used to find candidates). */
async function loadSignals(ids) {
    const now = Date.now();
    const out = new Map();
    const get = (id) => { let s = out.get(id); if (!s) {
        s = { n24: 0, d24: 0, wm7: 0, total: 0 };
        out.set(id, s);
    } return s; };
    const only = (col) => ids ? sql `AND ${sql(col)} IN ${sql(ids)}` : sql ``;
    if (ids && ids.length === 0)
        return out;
    const [open24, wm, total] = await Promise.all([
        sql `SELECT reported_id AS id, COUNT(*) AS n, COUNT(DISTINCT reporter_id) AS d FROM reports
        WHERE status IN ('open','reviewing') AND created_at > ${now - DAY} ${only('reported_id')}
        GROUP BY reported_id`,
        sql `SELECT target_player_id AS id, COUNT(*) AS n FROM mod_logs
        WHERE action_type IN ('warn','mute') AND created_at > ${now - 7 * DAY} ${only('target_player_id')}
        GROUP BY target_player_id`,
        ids ? sql `SELECT reported_id AS id, COUNT(*) AS n FROM reports WHERE reported_id IN ${sql(ids)} GROUP BY reported_id` : Promise.resolve([]),
    ]);
    for (const r of open24) {
        const s = get(r.id);
        s.n24 = Number(r.n);
        s.d24 = Number(r.d);
    }
    for (const r of wm)
        get(r.id).wm7 = Number(r.n);
    for (const r of total)
        get(r.id).total = Number(r.n);
    return out;
}
async function describePeople(ids, viewerRank, viewerId) {
    const out = new Map();
    if (ids.length === 0)
        return out;
    const now = Date.now();
    const [rows, mutes, bans, sig, noteRows] = await Promise.all([
        sql `SELECT id, username, public_id, avatar, avatar_url, level, moderator_level, account_frozen
        FROM players WHERE id IN ${sql(ids)}`,
        sql `SELECT DISTINCT player_id FROM mutes WHERE active = 1 AND expires_at > ${now} AND player_id IN ${sql(ids)}`,
        sql `SELECT DISTINCT player_id FROM bans WHERE active = 1 AND expires_at > ${now} AND player_id IN ${sql(ids)}`,
        loadSignals(ids),
        sql `SELECT player_id, COUNT(*) AS n FROM mod_notes WHERE player_id IN ${sql(ids)} GROUP BY player_id`,
    ]);
    const noteCount = new Map(noteRows.map(r => [String(r.player_id), Number(r.n)]));
    const muted = new Set(mutes.map(r => String(r.player_id)));
    const banned = new Set(bans.map(r => String(r.player_id)));
    for (const r of rows) {
        const id = String(r.id);
        const s = sig.get(id);
        out.set(id, {
            id, username: String(r.username), publicId: r.public_id != null ? Number(r.public_id) : null,
            avatar: String(r.avatar ?? ''), avatarUrl: r.avatar_url ?? null, level: Number(r.level ?? 1),
            modLevel: r.moderator_level ?? null, online: isOnlineRaw(id) && !hiddenOnlineFrom(id, viewerId),
            muted: muted.has(id), frozen: Number(r.account_frozen ?? 0) === 1, banned: banned.has(id),
            openReports24h: s?.n24 ?? 0, totalReports: s?.total ?? 0, warnMute7d: s?.wm7 ?? 0, notes: noteCount.get(id) ?? 0,
            actable: id !== viewerId && rankOf(r.moderator_level) < viewerRank,
        });
    }
    return out;
}
let suspCache = null;
/** Online, non-staff accounts with a positive score, best first. Cached 8 s: every moderator's panel asks. */
async function suspiciousCandidates() {
    if (suspCache && Date.now() - suspCache.at < 8000)
        return suspCache.list;
    const online = new Set(getOnlineProfileIds());
    const sig = await loadSignals(null);
    const cands = [...sig.keys()].filter(id => online.has(id)).slice(0, 400);
    const list = [];
    if (cands.length) {
        const rows = await sql `SELECT id, joined_at, moderator_level FROM players WHERE id IN ${sql(cands)}`;
        const now = Date.now();
        for (const r of rows) {
            if (r.moderator_level)
                continue; // staff are never "suspicious"
            const s = sig.get(String(r.id));
            const input = { openReports24h: s.n24, distinctReporters24h: s.d24, warnMute7d: s.wm7, accountAgeMs: now - Number(r.joined_at) };
            const score = suspicionScore(input);
            if (score > 0)
                list.push({ id: String(r.id), score, sig: s, joinedAt: Number(r.joined_at) });
        }
        list.sort((a, b) => b.score - a.score);
    }
    suspCache = { at: Date.now(), list };
    return list;
}
let countCache = null;
export async function loadCounts() {
    if (countCache && Date.now() - countCache.at < 5000)
        return countCache.v;
    const [row] = await sql `
    SELECT COUNT(*) FILTER (WHERE status IN ('open','reviewing')) AS open,
           COUNT(*) FILTER (WHERE status = 'open') AS unassigned
    FROM reports WHERE status IN ('open','reviewing')`;
    const susp = await suspiciousCandidates();
    const v = { openReports: Number(row?.open ?? 0), unassigned: Number(row?.unassigned ?? 0), suspiciousOnline: susp.length };
    countCache = { at: Date.now(), v };
    return v;
}
/** Forget the cached numbers (after an action that changes them). */
function bust() { countCache = null; suspCache = null; }
// ── badge push ───────────────────────────────────────────────────────
let badgeTimer = null;
/** Tell every online moderator the new counts. Debounced, background, never throws. */
export function pushModBadge(io) {
    if (badgeTimer)
        return;
    badgeTimer = setTimeout(async () => {
        badgeTimer = null;
        try {
            bust();
            const counts = await loadCounts();
            for (const [, s] of io.sockets.sockets) {
                const pid = s.data?.profileId;
                if (!pid)
                    continue;
                getPlayer(pid).then(p => { if (p?.isModerator)
                    s.emit('modq:badge', counts); }).catch(() => { });
            }
        }
        catch { /* badge is a convenience */ }
    }, 1500);
    badgeTimer.unref?.();
}
// ── handlers ─────────────────────────────────────────────────────────
export function registerModQuickHandlers(io, socket, deps) {
    const { rateOk, ok, err } = deps;
    /** Every handler: ack present, sane rate, logged in, and really staff. Returns the viewer or null (already answered). */
    async function gate(cb, key, limit = 6) {
        if (typeof cb !== 'function')
            return null;
        try {
            if (!rateOk(`${socket.id}:${key}`, limit)) {
                cb(err('ძალიან სწრაფად — სცადე მოგვიანებით.'));
                return null;
            }
            const pid = socket.data?.profileId;
            const me = pid ? await getPlayer(pid) : null;
            if (!me || !canDo(me, 'view_reports')) {
                cb(err('არ გაქვს უფლება.'));
                return null;
            }
            return me;
        }
        catch (e) {
            cb(err(e?.message ?? 'შეცდომა'));
            return null;
        }
    }
    installRoomGate(socket);
    registerModRoomHandlers(io, socket, gate, deps.room);
    registerWarningHandlers(socket);
    socket.on('modq:counts', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'counts', 4);
        if (!me)
            return;
        try {
            cb(ok(await loadCounts()));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('modq:overview', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'overview', 3);
        if (!me)
            return;
        try {
            const rank = rankOf(me.moderatorLevel);
            const [counts, reportRows, susp, logRows] = await Promise.all([
                loadCounts(),
                sql `SELECT r.id, r.reporter_name, r.reported_id, r.reported_name, r.reason, r.details, r.created_at, r.status,
                   r.assigned_mod_id, r.room_id, r.private_room, r.auto_flag, a.username AS assigned_name
            FROM reports r LEFT JOIN players a ON a.id = r.assigned_mod_id
            WHERE r.status IN ('open','reviewing')
            ORDER BY r.created_at DESC LIMIT 20`,
                suspiciousCandidates(),
                sql `SELECT id, action_type, moderator_name, target_player_id, target_name, reason, duration, created_at
            FROM mod_logs WHERE ${logVisibility(me.moderatorLevel === 'owner')} ORDER BY created_at DESC LIMIT 25`,
            ]);
            const top = susp.slice(0, 10);
            const ids = [...new Set([...top.map(t => t.id), ...reportRows.map(r => String(r.reported_id))])];
            const people = await describePeople(ids, rank, me.id);
            cb(ok({
                me: { id: me.id, level: me.moderatorLevel, rank },
                counts,
                reports: reportRows.map(r => {
                    const t = people.get(String(r.reported_id));
                    return {
                        id: String(r.id), reporterName: String(r.reporter_name),
                        targetId: String(r.reported_id), targetName: String(r.reported_name),
                        reason: String(r.reason), details: cleanText(r.details, 200),
                        createdAt: Number(r.created_at), status: String(r.status),
                        assignedToId: r.assigned_mod_id ?? null, assignedToName: r.assigned_name ?? null,
                        inRoom: !!r.room_id && (!r.private_room || me.moderatorLevel === 'owner'), autoFlag: r.auto_flag ?? null,
                        targetOnline: isOnlineRaw(String(r.reported_id)) && !hiddenOnlineFrom(String(r.reported_id), me.id),
                        targetActable: t ? t.actable : false,
                        targetModLevel: t?.modLevel ?? null,
                        targetMuted: t?.muted ?? false, targetBanned: t?.banned ?? false,
                    };
                }),
                suspicious: top.map(t => ({ ...people.get(t.id), score: t.score, joinedAt: t.joinedAt, reportsDistinct24h: t.sig.d24 }))
                    .filter(p => p.id),
                recent: logRows.map(r => ({
                    id: String(r.id), action: String(r.action_type), by: String(r.moderator_name),
                    targetId: String(r.target_player_id), targetName: String(r.target_name),
                    reason: cleanText(r.reason, 120), duration: r.duration != null ? Number(r.duration) : null,
                    at: Number(r.created_at),
                })),
            }));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    socket.on('modq:search', async (d, cb) => {
        const me = await gate(cb, 'search', 4);
        if (!me)
            return;
        try {
            const q = cleanText(d?.q, 40);
            if (q.length < 1)
                return cb(ok({ people: [] }));
            const num = /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : null;
            if (num == null && q.length < 2)
                return cb(ok({ people: [] }));
            const low = q.toLowerCase();
            const pat = '%' + likeEscape(low) + '%';
            const rows = await sql `
        SELECT id FROM players
        WHERE LOWER(username) LIKE ${pat} ESCAPE '\\' ${num != null ? sql `OR public_id = ${num}` : sql ``}
          OR LOWER(friend_code) = ${low.startsWith('vm-') ? low : 'vm-' + low}
        ORDER BY (LOWER(username) = ${low}) DESC, last_seen_at DESC LIMIT 8`;
            const ids = rows.map(r => String(r.id));
            const people = await describePeople(ids, rankOf(me.moderatorLevel), me.id);
            cb(ok({ people: ids.map(i => people.get(i)).filter(Boolean) }));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    socket.on('modq:room_people', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'room', 3);
        if (!me)
            return;
        try {
            const found = collectRoomPeople(io, socket);
            if (!found)
                return cb(ok({ room: null, people: [] }));
            const ids = found.profileIds.filter(i => i !== me.id && !hiddenAtTableFrom(i, me.id)).slice(0, 60);
            const people = await describePeople(ids, rankOf(me.moderatorLevel), me.id);
            cb(ok({
                room: { kind: found.kind, label: found.label },
                people: ids.map(i => {
                    const p = people.get(i);
                    if (!p)
                        return null;
                    return { ...p, tag: found.tags[i] ?? null };
                }).filter(Boolean),
            }));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    socket.on('modq:live', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'live', 4);
        if (!me)
            return;
        try {
            const rows = liveRows(getLiveCounts(io));
            cb(ok({ games: rows, people: rows.reduce((n, r) => n + r.people, 0), tables: rows.reduce((n, r) => n + r.tables, 0) }));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    /** Everyone online (by name) and every running table of every game: the full panel's live board. */
    socket.on('modq:tables', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'tables', 4);
        if (!me)
            return;
        try {
            cb(ok(await liveBoard(io, me)));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    /** What the player card shows beside mod:get_player_detail: where they are, reports about them, their history. */
    socket.on('modq:card', async (d, cb) => {
        const me = await gate(cb, 'card', 6);
        if (!me)
            return;
        try {
            const targetId = cleanText(d?.targetId, 80);
            if (!targetId)
                throw new Error('მოთამაშე არ არის მითითებული.');
            cb(ok(await playerCard(io, me, targetId)));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    /** Active mutes, bans and frozen accounts, newest first (max 50). `canLift` = this viewer may remove it. */
    socket.on('modq:restrictions', async (_d, cb) => {
        if (typeof _d === 'function')
            cb = _d;
        const me = await gate(cb, 'restr', 4);
        if (!me)
            return;
        try {
            const now = Date.now();
            const [mutes, bans, frozen] = await Promise.all([
                sql `SELECT m.id, m.player_id, m.muted_by_name AS by_name, m.reason, m.issued_at, m.expires_at, p.username, p.moderator_level
            FROM mutes m JOIN players p ON p.id = m.player_id
            WHERE m.active = 1 AND m.expires_at > ${now} ORDER BY m.issued_at DESC LIMIT 50`,
                sql `SELECT b.id, b.player_id, b.banned_by_name AS by_name, b.reason, b.issued_at, b.expires_at, p.username, p.moderator_level
            FROM bans b JOIN players p ON p.id = b.player_id
            WHERE b.active = 1 AND b.expires_at > ${now} ORDER BY b.issued_at DESC LIMIT 50`,
                sql `SELECT id, username, moderator_level FROM players WHERE account_frozen = 1 LIMIT 50`,
            ]);
            const freezeLog = new Map();
            if (frozen.length) {
                const logs = await sql `SELECT target_player_id, moderator_name, reason, created_at FROM mod_logs
          WHERE action_type = 'freeze' AND target_player_id IN ${sql(frozen.map(f => String(f.id)))} ORDER BY created_at DESC`;
                for (const l of logs)
                    if (!freezeLog.has(String(l.target_player_id)))
                        freezeLog.set(String(l.target_player_id), l);
            }
            const viewer = { viewerId: me.id, viewerIsModerator: !!me.isModerator, viewerLevel: me.moderatorLevel };
            const item = (kind, action, r, targetId, by, reason, issuedAt, expiresAt) => ({
                kind, id: `${kind}:${String(r.id)}`, targetId, targetName: String(r.username), by, reason: cleanText(reason, 160),
                issuedAt, expiresAt,
                canLift: checkQuickAct({ ...viewer, action, targetId, targetLevel: r.moderator_level ?? null }).ok,
            });
            const list = [
                ...bans.map(r => item('ban', 'unban', r, String(r.player_id), String(r.by_name), String(r.reason ?? ''), Number(r.issued_at), Number(r.expires_at))),
                ...mutes.map(r => item('mute', 'unmute', r, String(r.player_id), String(r.by_name), String(r.reason ?? ''), Number(r.issued_at), Number(r.expires_at))),
                ...frozen.map(r => {
                    const l = freezeLog.get(String(r.id));
                    return item('freeze', 'unfreeze', r, String(r.id), l ? String(l.moderator_name) : '—', String(l?.reason ?? ''), l ? Number(l.created_at) : 0, null);
                }),
            ].sort((a, b) => b.issuedAt - a.issuedAt).slice(0, 50);
            cb(ok({ items: list }));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    const notesOf = async (targetId) => {
        const all = await getModNotes(targetId);
        return { total: all.length, notes: all.slice(0, 5).map(n => ({ id: n.id, by: n.modName, text: cleanText(n.note, NOTE_MAX), at: n.createdAt })) };
    };
    socket.on('modq:notes', async (d, cb) => {
        const me = await gate(cb, 'notes', 8);
        if (!me)
            return;
        try {
            const targetId = cleanText(d?.targetId, 80);
            if (!targetId)
                throw new Error('მოთამაშე არ არის მითითებული.');
            cb(ok(await notesOf(targetId)));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    socket.on('modq:note_add', async (d, cb) => {
        const me = await gate(cb, 'note_add', 5);
        if (!me)
            return;
        try {
            const targetId = cleanText(d?.targetId, 80);
            const text = cleanText(d?.text, NOTE_MAX);
            if (!targetId)
                throw new Error('მოთამაშე არ არის მითითებული.');
            if (!text)
                throw new Error('ჩანაწერი ცარიელია.');
            if (typeof d?.text === 'string' && d.text.trim().length > NOTE_MAX)
                throw new Error(`ჩანაწერი მაქსიმუმ ${NOTE_MAX} ასოა.`);
            await addModNote(me.id, me.username, targetId, text);
            cb(ok(await notesOf(targetId)));
        }
        catch (e) {
            cb(err(e.message ?? 'შეცდომა'));
        }
    });
    socket.on('modq:act', async (d, cb) => {
        const me = await gate(cb, 'act', 5);
        if (!me)
            return;
        try {
            const action = String(d?.action ?? '');
            const targetId = cleanText(d?.targetId, 80) || null;
            const reportId = cleanText(d?.reportId, 80) || null;
            const reason = cleanText(d?.reason, 200);
            // Who is the target? A report action's target is the reported player (for the rank rule on `resolve` there is none).
            const target = targetId ? await getPlayer(targetId) : null;
            if (targetId && !target)
                throw new Error('მოთამაშე ვერ მოიძებნა.');
            const check = checkQuickAct({
                viewerId: me.id, viewerIsModerator: !!me.isModerator, viewerLevel: me.moderatorLevel,
                action, targetId, targetLevel: target?.moderatorLevel ?? null, minutes: d?.minutes,
            });
            if (!check.ok)
                throw new Error(check.error);
            const why = reason || 'მოდერატორის გადაწყვეტილება';
            let undo = null;
            switch (action) {
                case 'warn': {
                    const category = WARN_CATEGORIES.find(c => c === d?.category) ?? 'other';
                    undo = { kind: 'warn', id: (await warnPlayer(me.id, me.username, target.id, why, category)).id };
                    const sock = findSock(io, target.id);
                    if (sock)
                        sock.emit('warning:received', { reason: why, category, moderatorName: me.username });
                    deps.notifyMods('mod_warn', `${me.username} warned ${target.username}`, target.username).catch(() => { });
                    break;
                }
                case 'mute': {
                    const mute = await mutePlayer(me.id, me.username, target.id, why, check.seconds);
                    undo = { kind: 'mute', id: mute.id };
                    const sock = findSock(io, target.id);
                    if (sock)
                        sock.emit('mute:received', { reason: why, expiresAt: mute.expiresAt });
                    deps.notifyMods('mod_mute', `${me.username} muted ${target.username}`, target.username).catch(() => { });
                    break;
                }
                case 'unmute':
                    await unmutePlayer(me.id, me.username, target.id);
                    break;
                case 'unban':
                    await unbanPlayer(me.id, me.username, target.id);
                    break;
                case 'unfreeze':
                    await unfreezeAccount(me.id, me.username, target.id);
                    break;
                case 'kick':
                    try {
                        await deps.kickAnywhere(me, target.id, why);
                    }
                    catch (e) {
                        throw new Error(e?.message === E_PRIVATE_ROOM ? E_PRIVATE_ROOM : 'მოთამაშე ახლა კლასიკურ ოთახში არ არის (სხვა თამაშებში გამოიყენე მუტი ან ბანი).');
                    }
                    break;
                case 'ban': {
                    const ban = await banPlayer(me.id, me.username, target.id, why, check.seconds);
                    undo = { kind: 'ban', id: ban.id };
                    const sock = findSock(io, target.id);
                    if (sock) {
                        sock.emit('ban:received', { reason: why, expiresAt: ban.expiresAt });
                        deps.dropFromRoom(sock.id);
                        sock.disconnect(true);
                    }
                    deps.notifyMods('mod_ban', `${me.username} banned ${target.username}`, target.username).catch(() => { });
                    break;
                }
                case 'resolve': {
                    if (!reportId)
                        throw new Error('ჩივილი არ არის მითითებული.');
                    const [row] = await sql `SELECT status FROM reports WHERE id = ${reportId}`;
                    if (!row)
                        throw new Error('ჩივილი ვერ მოიძებნა.');
                    if (row.status !== 'open' && row.status !== 'reviewing')
                        throw new Error('ეს ჩივილი უკვე დახურულია.');
                    await resolveReport(me.id, reportId, d?.status === 'rejected' ? 'rejected' : 'resolved', reason);
                    break;
                }
                case 'assign': {
                    if (!reportId)
                        throw new Error('ჩივილი არ არის მითითებული.');
                    const [row] = await sql `SELECT status FROM reports WHERE id = ${reportId}`;
                    if (!row)
                        throw new Error('ჩივილი ვერ მოიძებნა.');
                    if (row.status !== 'open' && row.status !== 'reviewing')
                        throw new Error('ეს ჩივილი უკვე დახურულია.');
                    await assignReport(reportId, me.id);
                    break;
                }
            }
            bust();
            pushModBadge(io);
            cb(ok({ done: action, targetName: target?.username ?? null, undo }));
        }
        catch (e) {
            cb(err(e?.message ?? 'შეცდომა'));
        }
    });
}
function findSock(io, profileId) {
    for (const [, s] of io.sockets.sockets)
        if (s.data?.profileId === profileId)
            return s;
    return null;
}
//# sourceMappingURL=modQuick.js.map