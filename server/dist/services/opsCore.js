/**
 * Admin ops, pure parts (unit-tested): audience selection for broadcasts, the "update is coming" gate,
 * and the derivation of an account card (sign-in method, masked e-mail, "can't sign in" hints).
 */
import { GAME_ROOM_PREFIXES } from '../gamesLive.js';
export const AUDIENCES = ['all', 'tables', 'mafia', 'community'];
export const SEVERITIES = ['info', 'warn', 'danger'];
export const BROADCAST_MAX = 200;
export const BROADCAST_GAP_MS = 10000;
const PREFIXES = new Set(GAME_ROOM_PREFIXES);
export function inGameTable(rooms) {
    for (const r of rooms) {
        const i = r.indexOf(':');
        if (i > 0 && PREFIXES.has(r.slice(0, i)))
            return true;
    }
    return false;
}
/** Sockets (signed-in only) that belong to the audience. tables = in a table game; mafia = in a classic room; community = neither. */
export function audienceSocketIds(kind, socks) {
    const out = [];
    for (const s of socks) {
        if (!s.profileId)
            continue;
        const table = inGameTable(s.rooms), mafia = !!s.roomId;
        const hit = kind === 'all' ? true : kind === 'tables' ? table : kind === 'mafia' ? mafia : !table && !mafia;
        if (hit)
            out.push(s.id);
    }
    return out;
}
export function cleanBroadcast(raw) { return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, BROADCAST_MAX); }
export function cleanAutoHide(raw) {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 300) : 0;
}
// ── "Update is coming" gate ───────────────────────────────────────────
export const BLOCK_WINDOW_MS = 60000;
export const MAX_UPDATE_MIN = 30;
export class UpdateGate {
    constructor(now = Date.now) {
        this.now = now;
        this.endsAt = null;
        this.by = null;
    }
    start(minutes, by) {
        const m = Math.floor(Number(minutes));
        if (!Number.isFinite(m) || m < 1 || m > MAX_UPDATE_MIN)
            throw new Error(`1–${MAX_UPDATE_MIN} წუთი.`);
        this.endsAt = this.now() + m * 60000;
        this.by = by;
    }
    cancel() { this.endsAt = null; this.by = null; }
    phase() {
        if (this.endsAt == null)
            return 'idle';
        const left = this.endsAt - this.now();
        return left <= 0 ? 'updating' : left <= BLOCK_WINDOW_MS ? 'blocking' : 'countdown';
    }
    /** True when new tables/rooms/game starts must be refused (final 60 s and after). Running games are never touched. */
    blocking() { const p = this.phase(); return p === 'blocking' || p === 'updating'; }
    state() { return { phase: this.phase(), endsAt: this.endsAt, startedBy: this.by, serverNow: this.now() }; }
}
const GATED_PREFIXES = new Set([...GAME_ROOM_PREFIXES, 'room', 'game', 'spy', 'ws', 'ludo', 'joker', 'poker', 'checkers']);
/** `<game>:create` / `<game>:start` of the table games and classic mafia. */
export function isGatedEvent(event) {
    const m = /^([a-z]+):(create|start)$/.exec(event);
    return !!m && GATED_PREFIXES.has(m[1]);
}
export const UPDATE_BLOCK_MSG = 'განახლება იწყება — ცოტა ხანში სცადე';
const RANK = { moderator: 0, senior_moderator: 1, admin: 2, owner: 3 };
const NEED = { broadcast: 2, update_start: 2, update_cancel: 2, account_search: 2, account_recovery: 2, account_signout_all: 3 };
export function mayDo(level, ev) {
    return level != null && level in RANK && RANK[level] >= NEED[ev];
}
// ── Account card ──────────────────────────────────────────────────────
export function maskEmail(email) {
    const e = String(email ?? '').trim();
    const at = e.indexOf('@');
    if (!e)
        return null;
    if (at < 1)
        return '***';
    return `${e[0]}***${e.slice(at)}`;
}
export function signInMethod(row) {
    if (row.id.startsWith('guest_'))
        return 'guest';
    if (row.id.startsWith('oauth_'))
        return 'oauth';
    if (row.password_hash && row.email)
        return 'email';
    return 'unknown';
}
export function signInHints(row, banned) {
    const out = [];
    const m = signInMethod(row);
    if (!row.password_hash)
        out.push(m === 'guest' ? 'სტუმრის ანგარიში: პაროლით შესვლა შეუძლებელია' : m === 'oauth' ? 'Google/OAuth ანგარიში: პაროლით შესვლა შეუძლებელია' : 'პაროლი არ არის დაყენებული');
    if (row.email && row.email !== row.email.trim().toLowerCase())
        out.push('ელფოსტა შენახულია დიდი ასოებით/ჰარებით (ახლა ნორმალიზდება)');
    if (row.account_frozen === 1 || row.account_frozen === true)
        out.push('ანგარიში გაყინულია');
    if (banned)
        out.push('ანგარიში დაბანილია');
    return out;
}
export function accountCard(row, ex, viewerLevel) {
    return {
        id: row.id, username: row.username, publicId: row.public_id ?? null,
        method: signInMethod(row),
        email: viewerLevel === 'owner' ? (row.email ?? null) : maskEmail(row.email),
        createdAt: Number(row.joined_at) || null, lastSeenAt: Number(row.last_seen_at) || null,
        gamesPlayed: Number(row.games_played) || 0, level: Number(row.level) || 1,
        modLevel: row.moderator_level ?? null, verifiedTier: row.verified_tier ?? null,
        frozen: row.account_frozen === 1 || row.account_frozen === true, banned: ex.banned, muted: ex.muted,
        reports: ex.reports, notes: ex.notes,
        hasRecovery: !!row.recovery_hash, recoveryIssuedAt: row.recovery_hash ? Number(row.recovery_issued_at) || null : null,
        hints: signInHints(row, ex.banned),
    };
}
//# sourceMappingURL=opsCore.js.map