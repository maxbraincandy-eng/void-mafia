/**
 * The room control screen of the staff console, the penalty steps, a player's timeline, the 10-second undo and the
 * warning a player has to acknowledge. Events are registered from modQuick.ts, behind its staff gate.
 *
 * Who sees a room is exactly who sees it on the live board (modConsole.liveBoard): closed rooms are the owner's alone and
 * hidden people are left out. Acting on a person needs `kick` (moderator+) and a rank above theirs.
 */
import type { Server, Socket } from 'socket.io';
import { sql } from './db.js';
import { getPlayer } from './services/playerService.js';
import { addModLog, canDo, logVisibility } from './services/moderationService.js';
import { liveBoard, type BoardTable } from './modConsole.js';
import { TABLE_ADAPTERS } from './liveTables.js';
import { getRoom } from './services/roomService.js';
import * as xm from './services/sxvaMafiaService.js';
import { chatHistory } from './services/tableChat.js';
import { tableSeats } from './lib/tableSockets.js';
import { chatRefusal, lockFor, peekLock, lockedIds, dropLock, isIdle, voiceBlocked, CHAT_FROZEN } from './services/roomLocks.js';
import { rankOf, cleanText, suggestStep, UNDO_WINDOW_MS } from './services/modQuickCore.js';
import { isOnlineRaw } from './services/friendService.js';
import { ok, err, type PlayerProfile } from './types/index.js';

type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;

export interface ModRoomDeps {
  kickClassic(mod: PlayerProfile, targetProfileId: string, reason: string): Promise<void>;
  /** Classic lobby only: a seated player moves to the watchers. Throws (in Georgian) when it cannot. */
  spectateClassic(roomId: string, targetProfileId: string): void;
  afterXm(io: AnyServer, matchId: string, targetSocketId: string | null): void;
}

const E_GONE = 'ოთახი ვეღარ მოიძებნა.';
const E_NO = 'არ გაქვს უფლება.';

const idOf = (t: Pick<BoardTable, 'key'>): string => t.key.slice(t.key.indexOf(':') + 1);
const prefixOf = (key: string): string => key.slice(0, key.indexOf(':'));

/** The socket.io rooms of one table. */
const socketRooms = (key: string): string[] => {
  const p = prefixOf(key), id = key.slice(p.length + 1);
  return p === 'mafia' ? [id] : [key, `${key}:w`];
};
const sidsOf = (io: AnyServer, key: string): string[] => socketRooms(key).flatMap(r => [...(io.sockets.adapter.rooms.get(r) ?? [])]);
const matchOf = (key: string): any => TABLE_ADAPTERS[prefixOf(key)]?.get(key.slice(key.indexOf(':') + 1)) ?? null;

/** Table id → key, for the rooms that have a lock. */
const keys = new Map<string, string>();

function speakerOf(key: string): string | null {
  const m = matchOf(key);
  if (!m) return null;
  const p = prefixOf(key);
  if (p === 'mafia') return ['speech', 'final_words'].includes(m.phase) ? m.players.get(m.speechOrder[m.currentSpeakerIdx])?.profileId ?? null : null;
  if (p === 'xm') return m.phase === 'speech' ? m.speechOrder[m.speechIdx] ?? null : null;
  const g = m.game;
  if (p === 'mfn' && g && m.status === 'play') return m.phase === 'turn' ? g.turn?.order?.[g.turn.idx] ?? null : ['last', 'defend'].includes(m.phase) ? g.speaker ?? null : null;
  return null;
}

/** May this table's person be removed / moved to the watchers from here? */
function can(key: string): { kick: boolean; spectate: boolean } {
  const p = prefixOf(key);
  if (p === 'mafia') { const r = getRoom(key.slice(6)); return { kick: !!r, spectate: r?.phase === 'lobby' }; }
  if (p === 'xm') return { kick: true, spectate: false };
  const seats = tableSeats(p);
  const m = matchOf(key);
  return { kick: !!seats, spectate: !!seats?.spectate && !!m && (m.status === 'lobby' || m.status === 'waiting') };
}

async function tableFor(io: AnyServer, me: PlayerProfile, key: string): Promise<BoardTable> {
  const t = (await liveBoard(io, me)).tables.find(x => x.key === key);
  if (!t) throw new Error(E_GONE);
  return t;
}

function findChat(t: BoardTable): Array<{ name: string; text: string; at: number }> {
  const m = matchOf(t.key);
  if (!m) return [];
  const own: any[] = Array.isArray(m.chat) ? m.chat : [];
  const lines: any[] = own.length || t.kind !== 'table' || !m.players ? own : chatHistory(m, 60);
  return lines.filter(l => typeof l?.text === 'string' && !l.isSystem).slice(-60).map(l => ({
    name: String(l.senderName ?? l.name ?? l.nickname ?? '?'), text: cleanText(l.text, 300), at: Number(l.timestamp ?? l.at ?? l.ts ?? l.t ?? 0),
  }));
}

/** Tell everybody in the locked rooms what is off for them; forget rooms that are gone. */
export function syncLocks(io: AnyServer): void {
  const inside = new Map<AnySocket, { chat: boolean; voice: boolean; slow: number }>();
  for (const id of lockedIds()) {
    const key = keys.get(id), l = peekLock(id)!;
    const sids = key ? sidsOf(io, key) : [];
    if (!key || (!matchOf(key) && sids.length === 0)) { dropLock(id); keys.delete(id); continue; }
    for (const sid of sids) {
      const s = io.sockets.sockets.get(sid);
      if (!s) continue;
      const who = [s.data?.profileId, s.data?.playerId, s.id].filter(Boolean) as string[];
      const state = { chat: l.chat || who.some(w => l.mutedChat.has(w)), voice: l.voice || who.some(w => l.mutedVoice.has(w)), slow: l.slow };
      if (state.chat || state.voice || state.slow) inside.set(s, state);
    }
    if (isIdle(l)) { dropLock(id); keys.delete(id); }
  }
  for (const [, s] of io.sockets.sockets) {
    const state = inside.get(s) ?? { chat: false, voice: false, slow: 0 };
    const sig = JSON.stringify(state);
    const before: string = s.data.lockSeen ?? JSON.stringify({ chat: false, voice: false, slow: 0 });
    if (sig !== before) { s.data.lockSeen = sig; s.emit('modroom:state', state); }
    // Classic mafia lifts its own force-mute at every phase change: the lock is said again.
    if (state.voice) s.emit('voice:force-mute', { reason: '❄️ ხმა გათიშულია მოდერაციის მიერ' });
    else if (before.includes('"voice":true')) s.emit('voice:force-unmute');
  }
}

let sweeper: NodeJS.Timeout | null = null;
function startSweeper(io: AnyServer): void {
  if (sweeper) return;
  sweeper = setInterval(() => { try { syncLocks(io); } catch { /* the next pass */ } }, 2000);
  sweeper.unref?.();
}

const CHAT_EVENT = /^(chat:send|spec:chat|draw:guess|[a-z]+:(tchat|chat|say))$/;
const VOICE_EVENT = /^(voice:join|[a-z]+:voice[-_](join|offer|answer))$/;

/** Once per connection: every game's chat goes through here, so a frozen room is frozen whichever event carries the line. */
export function installRoomGate(socket: AnySocket): void {
  socket.use((packet, next) => {
    if (!lockedIds().length) return next();
    const event = String(packet[0] ?? '');
    const chat = CHAT_EVENT.test(event), voice = !chat && VOICE_EVENT.test(event);
    if (!chat && !voice) return next();
    const data = packet[1] && typeof packet[1] === 'object' ? packet[1] as Record<string, unknown> : {};
    const id = String(data.matchId ?? data.tableId ?? data.roomId ?? data.id ?? socket.data?.roomId ?? '');
    const who: string = socket.data?.profileId ?? socket.id;
    let why: string | null = null;
    if (chat) why = chatRefusal(id, who) ?? (socket.data?.playerId && peekLock(id)?.mutedChat.has(socket.data.playerId) ? CHAT_FROZEN : null);
    else if (voiceBlocked(id, who) || voiceBlocked(id, socket.data?.playerId)) why = '❄️ ხმა გათიშულია მოდერაციის მიერ';
    if (!why) return next();
    const ack = packet[packet.length - 1];
    if (typeof ack === 'function') (ack as (r: unknown) => void)(err(why));
    socket.emit('modroom:notice', { text: why });
  });
}

export type Gate = (cb: any, key: string, limit?: number) => Promise<PlayerProfile | null>;

async function timeline(me: PlayerProfile, targetId: string) {
  const owner = me.moderatorLevel === 'owner';
  const [warns, mutes, bans, reports, notes, kicks] = await Promise.all([
    sql`SELECT id, reason, warned_by_name AS by, issued_at AS at FROM warnings WHERE player_id = ${targetId} ORDER BY issued_at DESC LIMIT 30`,
    sql`SELECT id, reason, muted_by_name AS by, issued_at AS at, expires_at, active FROM mutes WHERE player_id = ${targetId} ORDER BY issued_at DESC LIMIT 30`,
    sql`SELECT id, reason, banned_by_name AS by, issued_at AS at, expires_at, active FROM bans WHERE player_id = ${targetId} ORDER BY issued_at DESC LIMIT 30`,
    sql`SELECT id, reason, reporter_name AS by, created_at AS at, status FROM reports WHERE reported_id = ${targetId} ORDER BY created_at DESC LIMIT 30`,
    sql`SELECT id, note AS reason, mod_name AS by, created_at AS at FROM mod_notes WHERE player_id = ${targetId} ORDER BY created_at DESC LIMIT 30`,
    canDo(me, 'view_logs')
      ? sql`SELECT id, reason, moderator_name AS by, created_at AS at FROM mod_logs WHERE target_player_id = ${targetId} AND action_type = 'kick' AND ${logVisibility(owner)} ORDER BY created_at DESC LIMIT 30`
      : Promise.resolve([]),
  ]) as any[][];
  const item = (kind: string) => (r: any) => ({
    id: `${kind}:${r.id}`, kind, at: Number(r.at), by: String(r.by ?? ''), text: cleanText(r.reason, 160),
    seconds: r.expires_at != null ? Math.round((Number(r.expires_at) - Number(r.at)) / 1000) : null,
    active: r.expires_at != null && Number(r.active) === 1 && Number(r.expires_at) > Date.now(),
    status: r.status ? String(r.status) : null,
  });
  return [...warns!.map(item('warn')), ...mutes!.map(item('mute')), ...bans!.map(item('ban')), ...reports!.map(item('report')), ...notes!.map(item('note')), ...kicks!.map(item('kick'))]
    .sort((a, b) => b.at - a.at).slice(0, 80);
}

/** How many penalties this person had in the last 90 days: what the suggested step is counted from. */
export async function priorPenalties(targetId: string): Promise<number> {
  const since = Date.now() - 90 * 86_400_000;
  const [r] = await sql`SELECT
      (SELECT COUNT(*) FROM warnings WHERE player_id = ${targetId} AND issued_at > ${since})
    + (SELECT COUNT(*) FROM mutes WHERE player_id = ${targetId} AND issued_at > ${since})
    + (SELECT COUNT(*) FROM bans WHERE player_id = ${targetId} AND issued_at > ${since}) AS n` as unknown as any[];
  return Number(r?.n ?? 0);
}

export function registerModRoomHandlers(io: AnyServer, socket: AnySocket, gate: Gate, deps: ModRoomDeps): void {
  startSweeper(io);
  const on = (event: string, limit: number, need: string, handler: (me: PlayerProfile, data: any) => Promise<unknown>) =>
    socket.on(event, async (data: any, cb: any) => {
      const me = await gate(cb, event, limit); if (!me) return;
      try {
        if (!canDo(me, need)) throw new Error(E_NO);
        cb(ok(await handler(me, data ?? {})));
      } catch (e: any) { cb(err(e?.message ?? 'შეცდომა')); }
    });

  const view = async (me: PlayerProfile, key: string) => {
    const t = await tableFor(io, me, key);
    const l = peekLock(idOf(t));
    const ids = t.people.flatMap(p => (p.profileId ? [p.profileId] : []));
    const rows = ids.length ? await sql`SELECT id, moderator_level, avatar_url FROM players WHERE id IN ${sql(ids)}` as unknown as any[] : [];
    const by = new Map(rows.map(r => [String(r.id), r]));
    const speaker = speakerOf(key);
    // Most games keep their watchers in their own list, not in a `:w` socket room.
    const m = matchOf(key);
    const watchers = new Set<string | null>(Array.isArray(m?.spectators) ? m.spectators.map((w: any) => w.userId) : []);
    return {
      key, title: t.title, emoji: t.emoji, code: t.code, game: t.game, kind: t.kind, roomId: t.roomId, phase: t.phase, private: t.private,
      can: can(key), speakerKnown: ['mafia', 'xm', 'mfn'].includes(prefixOf(key)),
      lock: { chat: !!l?.chat, voice: !!l?.voice, slow: l?.slow ?? 0 },
      people: t.people.map(p => {
        const r = p.profileId ? by.get(p.profileId) : null;
        return {
          ...p, watching: p.watching || watchers.has(p.profileId), avatarUrl: r?.avatar_url ?? null, modLevel: r?.moderator_level ?? null,
          speaking: !!p.profileId && p.profileId === speaker,
          chatMuted: !!p.profileId && !!l?.mutedChat.has(p.profileId), voiceMuted: !!p.profileId && !!l?.mutedVoice.has(p.profileId),
          actable: !!p.profileId && p.profileId !== me.id && rankOf(r?.moderator_level) < rankOf(me.moderatorLevel),
        };
      }),
    };
  };

  on('modq:room', 8, 'view_reports', (me, d) => view(me, cleanText(d.key, 80)));

  const log = (me: PlayerProfile, t: BoardTable, type: any, reason: string, target?: { id: string; name: string }) =>
    addModLog(type, me.id, me.username, target?.id ?? t.key, target?.name ?? `${t.title}${t.code ? ` · ${t.code}` : ''}`, t.roomId ?? idOf(t), reason, null, t.private);

  on('modq:room_chat', 4, 'view_reports', async (me, d) => {
    const t = await tableFor(io, me, cleanText(d.key, 80));
    await log(me, t, 'room_chat_view', 'ოთახის ჩატი წაიკითხა');
    return { lines: findChat(t) };
  });

  on('modq:freeze', 8, 'kick', async (me, d) => {
    const t = await tableFor(io, me, cleanText(d.key, 80));
    const id = idOf(t), l = lockFor(id);
    keys.set(id, t.key);
    const done: string[] = [];
    if (typeof d.chat === 'boolean') { l.chat = d.chat; done.push(d.chat ? 'ჩატი გაყინა' : 'ჩატი გახსნა'); }
    if (typeof d.voice === 'boolean') { l.voice = d.voice; done.push(d.voice ? 'ხმა გაყინა' : 'ხმა გახსნა'); }
    if (d.slow !== undefined) {
      const n = Number(d.slow);
      if (![0, 5, 15, 30].includes(n)) throw new Error('ნელი რეჟიმის დრო არასწორია.');
      l.slow = n; done.push(n ? `ნელი რეჟიმი ${n} წმ` : 'ნელი რეჟიმი გამორთო');
    }
    syncLocks(io);
    if (done.length) await log(me, t, 'room_freeze', done.join(', '));
    return view(me, t.key);
  });

  on('modq:room_act', 8, 'kick', async (me, d) => {
    const t = await tableFor(io, me, cleanText(d.key, 80));
    const action = String(d.action ?? ''), targetId = cleanText(d.targetId, 80);
    const person = t.people.find(p => p.profileId === targetId);
    if (!person) throw new Error('მოთამაშე ამ ოთახში აღარ არის.');
    const target = await getPlayer(targetId);
    if (targetId === me.id || rankOf(target?.moderatorLevel) >= rankOf(me.moderatorLevel)) throw new Error('თანაბარი ან უფრო მაღალი დონის მოდერატორზე ვერ იმოქმედებ.');
    const id = idOf(t), p = prefixOf(t.key);
    const reason = cleanText(d.reason, 200) || 'მოდერატორის გადაწყვეტილება';
    const name = person.name;

    if (action === 'mute_chat' || action === 'unmute_chat' || action === 'mute_voice' || action === 'unmute_voice') {
      const l = lockFor(id); keys.set(id, t.key);
      const set = action.endsWith('chat') ? l.mutedChat : l.mutedVoice;
      // Classic mafia names a voice by the seat's id, not the account's.
      const ids = [targetId, p === 'mafia' ? [...(getRoom(id)?.players.values() ?? [])].find(x => x.profileId === targetId)?.id : undefined].filter(Boolean) as string[];
      for (const x of ids) { if (action.startsWith('un')) set.delete(x); else set.add(x); }
      syncLocks(io);
      await log(me, t, 'room_mute', `${action.startsWith('un') ? 'მოხსნა' : 'გათიშა'}: ${action.endsWith('chat') ? 'ჩატი' : 'ხმა'}`, { id: targetId, name });
      return view(me, t.key);
    }

    if (action !== 'kick' && action !== 'spectate') throw new Error('უცნობი ქმედება.');
    if (!can(t.key)[action]) throw new Error('ამ თამაშში ეს ახლა არ შეიძლება.');
    if (p === 'mafia') {
      if (action === 'kick') await deps.kickClassic(me, targetId, reason);   // writes its own log row
      else { deps.spectateClassic(id, targetId); await log(me, t, 'room_spectate', 'მაყურებლებში გადაიყვანა', { id: targetId, name }); }
    } else if (p === 'xm') {
      const m = xm.getMatch(id);
      const sid = m?.seats.find(s => s.userId === targetId)?.socketId ?? m?.spectators.find(s => s.userId === targetId)?.socketId ?? null;
      if (!m || !xm.kickPlayer(id, m.hostId, targetId)) throw new Error('ვერ გაირიცხა (მაგიდის ჰოსტს მთლიანი დახურვით გააგდებ).');
      deps.afterXm(io, id, sid);
      await log(me, t, 'kick', reason, { id: targetId, name });
    } else {
      const seats = tableSeats(p)!;
      const socketId = [...io.sockets.sockets.values()].find(s => s.data?.profileId === targetId)?.id ?? '';
      if (action === 'kick') seats.kick(io, id, targetId);
      else await seats.spectate!(io, id, targetId, socketId, name);
      await log(me, t, action === 'kick' ? 'kick' : 'room_spectate', action === 'kick' ? reason : 'მაყურებლებში გადაიყვანა', { id: targetId, name });
    }
    syncLocks(io);
    return view(me, t.key).catch(() => null);   // the last person out takes the table with them
  });

  on('modq:history', 8, 'view_reports', async (me, d) => ({ items: await timeline(me, cleanText(d.targetId, 80)) }));

  on('modq:suggest', 8, 'warn', async (me, d) => {
    const prior = await priorPenalties(cleanText(d.targetId, 80));
    return { prior, ...suggestStep(prior, rankOf(me.moderatorLevel)) };
  });

  /** Take back what I have just done: only my own row, only within a few seconds. */
  on('modq:undo', 6, 'warn', async (me, d) => {
    const kind = String(d.kind), id = cleanText(d.id, 80);
    const since = Date.now() - UNDO_WINDOW_MS;
    const rows: any[] = kind === 'warn' ? await sql`DELETE FROM warnings WHERE id = ${id} AND warned_by = ${me.id} AND issued_at > ${since} RETURNING player_id`
      : kind === 'mute' ? await sql`DELETE FROM mutes WHERE id = ${id} AND muted_by = ${me.id} AND issued_at > ${since} RETURNING player_id`
      : kind === 'ban' ? await sql`DELETE FROM bans WHERE id = ${id} AND banned_by = ${me.id} AND issued_at > ${since} RETURNING player_id` : [];
    if (!rows.length) throw new Error('გაუქმების დრო გავიდა.');
    const targetId = String(rows[0].player_id);
    const target = await getPlayer(targetId);
    await addModLog(kind === 'warn' ? 'unwarn' : kind === 'mute' ? 'unmute' : 'unban', me.id, me.username, targetId, target?.username ?? '?', null, 'გაუქმდა (undo)');
    if (isOnlineRaw(targetId)) for (const s of io.sockets.sockets.values()) if (s.data?.profileId === targetId) s.emit('penalty:lifted', { kind });
    return null;
  });
}

/** What the warned player sees until they say they have (not staff: any signed-in player, their own only). */
export function registerWarningHandlers(socket: AnySocket): void {
  const mine = async (cb: any) => {
    const pid = socket.data?.profileId;
    const rows = pid ? await sql`SELECT id, reason, category, issued_at FROM warnings WHERE player_id = ${pid} AND needs_ack = 1 ORDER BY issued_at LIMIT 10` as unknown as any[] : [];
    cb(ok(rows.map(r => ({ id: String(r.id), reason: String(r.reason), category: String(r.category), at: Number(r.issued_at) }))));
  };
  socket.on('warning:pending', async (_d: any, cb?: any) => {
    if (typeof _d === 'function') cb = _d;
    if (typeof cb === 'function') await mine(cb).catch(() => cb(err('error')));
  });
  socket.on('warning:ack', async (d: any, cb?: any) => {
    if (typeof cb !== 'function') return;
    try {
      const pid = socket.data?.profileId;
      if (pid) await sql`UPDATE warnings SET needs_ack = 0 WHERE id = ${cleanText(d?.id, 80)} AND player_id = ${pid}`;
      await mine(cb);
    } catch { cb(err('error')); }
  });
}
