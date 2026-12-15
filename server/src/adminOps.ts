/**
 * Admin tools over sockets: targeted broadcast, "update is coming" countdown, account lookup & recovery.
 * Rules and derivations live in services/opsCore.ts (unit-tested); permissions are checked HERE, per event.
 */
import type { Server, Socket } from 'socket.io';
import { randomUUID } from 'crypto';
import { sql } from './db.js';
import { getPlayer } from './services/playerService.js';
import { addModLog } from './services/moderationService.js';
import { logCommunityModAction } from './services/communityService.js';
import { issueRecoveryCode } from './services/recoveryService.js';
import {
  AUDIENCES, SEVERITIES, BROADCAST_GAP_MS, UpdateGate, audienceSocketIds, cleanBroadcast, cleanAutoHide, mayDo, accountCard,
  type Audience, type AdmEvent, type Severity,
} from './services/opsCore.js';

export const updateGate = new UpdateGate();
const ok = (data: unknown) => ({ ok: true, data });
const err = (error: string) => ({ ok: false, error });
const lastAt = new Map<string, number>();
function gap(key: string, ms: number): boolean { const n = Date.now(), p = lastAt.get(key) ?? 0; if (n - p < ms) return false; lastAt.set(key, n); return true; }
const LEVEL_RANK: Record<string, number> = { moderator: 0, senior_moderator: 1, admin: 2, owner: 3 };

export function pushUpdateState(io: Server<any, any, any, any>): void { io.emit('ops:update_state', updateGate.state()); }

export function registerAdminOps(io: Server<any, any, any, any>, socket: Socket<any, any, any, any>): void {
  async function who(ev: AdmEvent) {
    const pid = socket.data.profileId;
    const me = pid ? await getPlayer(pid) : null;
    if (!me || !me.isModerator || !mayDo(me.moderatorLevel, ev)) throw new Error('Insufficient permissions.');
    return me;
  }
  const wrap = (name: string, ev: AdmEvent, fn: (me: any, d: any) => Promise<unknown>) =>
    socket.on(name as any, async (d: any, cb?: any) => {
      if (typeof d === 'function') { cb = d; d = {}; }
      try { cb?.(ok(await fn(await who(ev), d ?? {}))); } catch (e: any) { cb?.(err(e.message)); }
    });
  const audit = async (me: any, action: string, targetId: string, targetName: string, note: string) => {
    await addModLog('broadcast', me.id, me.username, targetId, targetName, null, `${action}: ${note}`).catch(() => {});
    await logCommunityModAction(me.id, action, targetId === 'all' || targetId === 'system' ? null : targetId, null, note).catch(() => {});
  };
  const targets = (aud: Audience) => audienceSocketIds(aud, [...io.sockets.sockets.values()].map(s => ({
    id: s.id, profileId: s.data?.profileId ?? null, roomId: s.data?.roomId ?? null, rooms: s.rooms,
  })));
  const aud = (v: any): Audience => { if (!AUDIENCES.includes(v)) throw new Error('Bad audience.'); return v; };

  // ── 2. Broadcast ────────────────────────────────────────────────────
  wrap('adm:broadcast_preview', 'broadcast', async (_me, d) => ({ count: targets(aud(d.audience)).length }));
  wrap('adm:broadcast_send', 'broadcast', async (me, d) => {
    const audience = aud(d.audience);
    const text = cleanBroadcast(d.message);
    if (!text) throw new Error('ტექსტი ცარიელია.');
    if (!gap(`bc:${me.id}`, BROADCAST_GAP_MS)) throw new Error('ძალიან ხშირად — 10 წამი დაიცადე.');
    const severity: Severity = SEVERITIES.includes(d.severity) ? d.severity : 'info';
    const autoHideSec = cleanAutoHide(d.autoHideSec);
    const ids = targets(audience);
    const payload = { id: randomUUID(), message: text, style: 'banner', severity, autoHideSec };
    for (const id of ids) io.to(id).emit('system:announce', payload);
    await audit(me, 'broadcast', 'all', audience, `[${audience}→${ids.length}] ${text}`);
    return { count: ids.length };
  });

  // ── 3. Update is coming ─────────────────────────────────────────────
  wrap('ops:update_start', 'update_start', async (me, d) => {
    updateGate.start(d.minutes, me.username);
    pushUpdateState(io);
    await audit(me, 'update_start', 'system', 'system', `${Math.floor(Number(d.minutes))} min`);
    return updateGate.state();
  });
  wrap('ops:update_cancel', 'update_cancel', async (me) => {
    updateGate.cancel(); pushUpdateState(io);
    await audit(me, 'update_cancel', 'system', 'system', 'cancelled');
    return updateGate.state();
  });
  // Anyone may read the state (the banner needs it); nothing in it is sensitive except who started it, which is left out for non-staff.
  socket.on('ops:update_state' as any, (a?: any, b?: any) => { const cb = typeof a === 'function' ? a : b; if (typeof cb === 'function') cb(ok(updateGate.state())); });
  if (updateGate.phase() !== 'idle') socket.emit('ops:update_state', updateGate.state());

  // ── 4. Accounts ─────────────────────────────────────────────────────
  wrap('adm:account_search', 'account_search', async (me, d) => {
    const q = String(d.q ?? '').trim().slice(0, 80);
    if (q.length < 2) throw new Error('მინიმუმ 2 სიმბოლო.');
    if (!gap(`as:${me.id}`, 800)) throw new Error('ცოტა ნელა.');
    const lower = q.toLowerCase(), like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
    const pub = /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : -1;
    const rows = await sql`
      SELECT * FROM players
      WHERE LOWER(TRIM(email)) = ${lower} OR id = ${q} OR public_id = ${pub} OR username ILIKE ${like}
      ORDER BY (LOWER(TRIM(email)) = ${lower} OR id = ${q} OR public_id = ${pub}) DESC, last_seen_at DESC LIMIT 8` as any[];
    const now = Date.now(), out = [];
    for (const r of rows) {
      const [b] = await sql`SELECT COUNT(*)::int n FROM bans WHERE player_id = ${r.id} AND active = 1 AND expires_at > ${now}` as any[];
      const [m] = await sql`SELECT COUNT(*)::int n FROM mutes WHERE player_id = ${r.id} AND active = 1 AND expires_at > ${now}` as any[];
      const [rp] = await sql`SELECT COUNT(*)::int n FROM reports WHERE reported_id = ${r.id}` as any[];
      const [nt] = await sql`SELECT COUNT(*)::int n FROM mod_notes WHERE player_id = ${r.id}` as any[];
      out.push(accountCard(r, { banned: b.n > 0, muted: m.n > 0, reports: rp.n, notes: nt.n }, me.moderatorLevel));
    }
    return { cards: out };
  });
  async function target(me: any, id: unknown) {
    const t = await getPlayer(String(id ?? ''));
    if (!t) throw new Error('Player not found.');
    return t;
  }
  wrap('adm:account_recovery', 'account_recovery', async (me, d) => {
    const t = await target(me, d.id);
    if (!gap(`ar:${me.id}`, 3000)) throw new Error('ცოტა ნელა.');
    if (t.id !== me.id && me.moderatorLevel !== 'owner' && (LEVEL_RANK[t.moderatorLevel ?? ''] ?? -1) >= LEVEL_RANK[me.moderatorLevel])
      throw new Error('პერსონალის ანგარიშზე კოდს მხოლოდ ოუნერი გასცემს.');
    if (!t.email) throw new Error('ელფოსტის გარეშე ანგარიშს კოდით აღდგენა არ შეუძლია.');
    const code = await issueRecoveryCode(t.id);   // shown once to the admin, stored only as a bcrypt hash
    await audit(me, 'account_recovery', t.id, t.username, 'recovery code issued (code not stored)');
    return { code, username: t.username };
  });
  wrap('adm:account_signout_all', 'account_signout_all', async (me, d) => {
    const t = await target(me, d.id);
    await sql`UPDATE players SET auth_version = auth_version + 1 WHERE id = ${t.id}`;
    for (const s of io.sockets.sockets.values()) if (s.data?.profileId === t.id && s.id !== socket.id) s.disconnect(true);
    await audit(me, 'account_signout_all', t.id, t.username, 'all sessions revoked');
    return { username: t.username };
  });
}
