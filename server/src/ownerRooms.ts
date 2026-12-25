/**
 * The owner and private rooms (moderation), and what the owner may do while unseen.
 *
 *  - `owner:private_list` {}             → every private room of every game (to this socket only — never broadcast)
 *  - `owner:private_watch` {game, id}    → a watching pass for that room (audit-logged); the client then sits down
 *    to watch the usual way. No code is needed, no seat can be taken.
 *  - `owner:table_watch` {prefix, id}   → the same unseen pass for any live table (liveTables.ts)
 *  - `owner:silenced` {silenced, watchOnly} → the owner's screens hide the 😊 / 💬 / mic (and take-a-seat) controls
 *
 * Every check is made here from the signed-in profile; nothing a client says about itself counts.
 * While unseen (a private room, or Invisible / Ghost anywhere) the owner's chat, reactions, wake-ups and microphone
 * are refused by the gate below, whatever the screen shows.
 */
import type { Server, Socket } from 'socket.io';
import { ok, err } from './types/index.js';
import { getPlayer } from './services/playerService.js';
import { addModLog } from './services/moderationService.js';
import { getAllRooms, isPrivateRoom } from './services/roomService.js';
import { getMatch as getJokerMatch } from './services/jokerService.js';
import { pokerService } from './poker/poker.js';
import { privacyGames } from './lib/tablePrivacySockets.js';
import { GAME_TITLES } from './gamesLive.js';
import { TABLE_ADAPTERS } from './liveTables.js';
import { hasWatchPass, isPrivateWatching, isSilenced, recordWatch } from './lib/stealth.js';

type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;

export const E_SILENT = 'უხილავ რეჟიმში ვერ დაწერ და ვერ ისაუბრებ';
export const E_WATCH_ONLY = 'პირად ოთახში მხოლოდ ყურება შეიძლება';

/** Games where a private room can be watched by nobody (no spectator mode on the server). */
const NO_WATCH = new Set(['blackout', 'ws', 'wp', 'deathrun']);
/** Games whose watch screen is entered by their `join` (the handler seats a pass holder as a watcher only). */
const JOIN_IS_WATCH = new Set(['joker', 'xm']);
const TITLE_KEY: Record<string, string> = { ws: 'whosaid', joker: 'jk' };

/** Things other people would see or hear. Messages between two people, communities and clans are not a room's. */
const NOT_ROOM = /^(dm|clan|community|gifts|mars|owner|mod):/;
const VISIBLE = /(^|:)(chat|tchat|react|reaction|nudge|sticker|emoji|gif|typing|wake|poke|wave|gift|vote_suspect|ptt-start|voice[-_]join)$/;
const VISIBLE_TOO = new Set(['chat:send', 'voice:join', 'voice:camera', 'space:reaction_start', 'space:reaction_join', 'space:reaction_tap']);
export const isVisibleAct = (event: string): boolean => VISIBLE_TOO.has(event) || (!NOT_ROOM.test(event) && VISIBLE.test(event));

/** A voice offer or answer that says "I only listen", so no sound of the sender's is played. */
export function receiveOnly(v: unknown): unknown {
  if (typeof v === 'string') return v.startsWith('v=') ? v.replace(/^a=sendrecv\b/gm, 'a=recvonly').replace(/^a=sendonly\b/gm, 'a=inactive') : v;
  if (v && typeof v === 'object' && !Buffer.isBuffer(v)) {
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) o[k] = receiveOnly(o[k]);
  }
  return v;
}

/** A table of a game by its id: the game prefix is `mafia`, `joker`, `poker` or a kit game's. */
function lookup(game: string): ((id: string) => any) | null {
  if (game === 'mafia') return id => getAllRooms().find(r => r.id === id) ?? null;
  if (game === 'joker') return id => getJokerMatch(id) ?? null;
  if (game === 'poker') return id => pokerService()?.getTable(id) ?? null;
  const g = privacyGames().get(game);
  if (g) return id => g.getMatch(id);
  const a = Object.values(TABLE_ADAPTERS).find(x => x.game === game);
  return a ? id => a.get(id) : null;
}
function byCode(game: string, code: string): any {
  if (game === 'joker' || game === 'poker' || game === 'room') return null;
  const g = privacyGames().get(game);
  return g ? g.getMatchByCode(code) : null;
}
const isPrivateTable = (m: any): boolean => !!(m?.isPrivate || m?.settings?.privateTable || m?.settings?.isPrivate || m?.settings?.password || m?.config?.isPrivate);

const listOf = (v: unknown): any[] => Array.isArray(v) ? v : v instanceof Map ? [...v.values()] : [];
const profileOfSocket = (io: AnyServer, sid: string): string | null => io.sockets.sockets.get(sid)?.data?.profileId ?? null;

function watching(io: AnyServer, game: string, m: any, pid: string): boolean {
  if (game === 'mafia') return listOf(m.players).some(p => p.profileId === pid && p.isSpectator);
  const sids: string[] | undefined = m.spectatorSocketIds ?? m.spectatorIds;   // Joker / UNO keep sockets
  if (sids) return sids.some(sid => profileOfSocket(io, sid) === pid);
  if (m.observers) return m.observers.has(pid);
  return listOf(m.spectators).some(s => s.userId === pid);
}

function record(io: AnyServer, game: string, id: string, pid: string, sticky: boolean): void {
  const get = lookup(game);
  if (!get) return;
  recordWatch(pid, `${game}:${id}`, {
    exists: () => !!get(id),
    present: () => { const m = get(id); return !!m && watching(io, game, m, pid); },
    isPrivate: () => isPrivateTable(get(id)),
    sticky,
  });
}

async function isOwner(pid: string | null | undefined): Promise<boolean> {
  if (!pid) return false;
  try { return (await getPlayer(pid))?.moderatorLevel === 'owner'; } catch { return false; }
}

// ── The list ────────────────────────────────────────────────────────────────

export interface PrivateRoomRow {
  game: string; id: string; title: string; emoji: string; host: string; players: number; status: string;
  /** false: this game has no spectator mode. */
  watchable: boolean;
}

function row(game: string, m: any): PrivateRoomRow {
  const meta = GAME_TITLES[TITLE_KEY[game] ?? game] ?? (game === 'poker' ? { title: 'პოკერი', emoji: '♠️' } : { title: game, emoji: '🎮' });
  const people = listOf(m.players ?? m.seats ?? m.members);
  const seated = people.filter(p => !p.isSpectator && !p.bot && !p.isBot);
  const host = people.find(p => p.userId === m.hostId || p.id === m.hostId || p.isHost || p.playerId === m.hostId || p.player?.playerId === m.hostId);
  return {
    game, id: m.id, title: meta.title, emoji: meta.emoji,
    host: String(host?.nickname ?? host?.name ?? host?.player?.name ?? m.hostName ?? '—'),
    players: seated.length, status: String(m.status ?? m.phase ?? ''), watchable: !NO_WATCH.has(game),
  };
}

/** Every private table that somebody is at, with the socket room that led to it (null: classic mafia). */
function privateTables(io: AnyServer): Array<{ game: string; m: any; room: string | null }> {
  const out: Array<{ game: string; m: any; room: string | null }> = [];
  const add = (game: string, m: any, room: string | null) => { if (m && isPrivateTable(m)) out.push({ game, m, room }); };
  const socketRooms = [...io.sockets.adapter.rooms.keys()];
  const bases: Array<[string, string]> = [...privacyGames()].map(([game, g]) => [game, g.room('')]);
  // ვოროვსკოი ალიასი's rooms are alias tables under a second name; Joker and poker answer for themselves.
  bases.push(['alias', 'vor:'], ['joker', 'jk:'], ['poker', 'poker:']);
  for (const name of socketRooms) {
    for (const [game, base] of bases) {
      if (name.startsWith(base) && name.length > base.length) {
        // a watchers' room (`<id>:w`) names the same table, also when nobody is left in the players' room
        const id = name.slice(base.length).split(':')[0]!;
        add(game, lookup(game)?.(id), base + id);
      }
    }
  }
  for (const r of getAllRooms()) add('mafia', r, null);
  return out;
}

export function privateRooms(io: AnyServer): PrivateRoomRow[] {
  const out = new Map<string, PrivateRoomRow>();
  for (const t of privateTables(io)) out.set(`${t.game}:${t.m.id}`, row(t.game, t.m));
  return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** Staff below the owner asking to act on a closed room. */
export const E_PRIVATE_ROOM = 'პირად ოთახზე მოქმედება მხოლოდ ოუნერს შეუძლია';

/** Is this person at any closed table right now (classic mafia or another game)? */
export function inPrivateRoom(io: AnyServer, pid: string): boolean {
  if (getAllRooms().some(r => isPrivateRoom(r) && [...r.players.values(), ...r.nextRoundQueue].some(p => p.profileId === pid))) return true;
  for (const base of privateSocketRooms(io)) {
    for (const suffix of ['', ':w']) {
      for (const sid of io.sockets.adapter.rooms.get(base + suffix) ?? []) if (profileOfSocket(io, sid) === pid) return true;
    }
  }
  return false;
}

/** The socket room names of the private tables (the moderators' live board shows nobody at them). */
export function privateSocketRooms(io: AnyServer): Set<string> {
  return new Set(privateTables(io).flatMap(t => (t.room ? [t.room] : [])));
}

// ── Sockets ─────────────────────────────────────────────────────────────────

/** Install once per connection, before the games register (the gate must see events first). */
export function registerOwnerRooms(io: AnyServer, socket: AnySocket): void {
  let told: string | null = null;
  const stateNow = () => ({ silenced: isSilenced(socket.data?.profileId), watchOnly: isPrivateWatching(socket.data?.profileId) });
  let timer: ReturnType<typeof setInterval> | null = null;
  const tell = () => {
    const state = stateNow();
    const key = `${state.silenced}${state.watchOnly}`;
    if (key === told) return;
    told = key;
    socket.emit('owner:silenced', state);
  };
  /** Keep the owner's screen in step: leaving a room, or a host switching it, changes what is allowed. */
  const follow = () => { tell(); if (!timer) { timer = setInterval(tell, 2000); timer.unref?.(); } };
  socket.on('disconnect', () => { if (timer) clearInterval(timer); });

  socket.use((packet, next) => {
    const event = String(packet[0] ?? '');
    const pid: string | null = socket.data?.profileId ?? null;
    if (!pid) return next();
    const data = packet[1] && typeof packet[1] === 'object' ? packet[1] as Record<string, any> : {};
    const ack = packet[packet.length - 1];
    const refuse = (e: string) => { if (typeof ack === 'function') (ack as (r: unknown) => void)(err(e)); };

    if (isSilenced(pid)) {
      if (isVisibleAct(event)) return refuse(E_SILENT);
      if (/(voice[-_](offer|answer)|p2p:signal)$/.test(event)) receiveOnly(packet[1]);
    }
    const privately = isPrivateWatching(pid);
    if (privately && (/(^|:)invite$/.test(event) || event === 'room:to-player' || /^poker:(sit|rebuy|add_bot|clear_bots)$/.test(event))) return refuse(E_WATCH_ONLY);

    const i = event.indexOf(':');
    const game = i > 0 ? event.slice(0, i) : '';
    const name = i > 0 ? event.slice(i + 1) : '';
    const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
    const m = code && (name === 'join' || name === 'spectate') ? byCode(game, code) : null;
    if (!m) return next();
    if (name === 'join') return hasWatchPass(pid, `${game}:${m.id}`) && !JOIN_IS_WATCH.has(game) ? refuse(E_WATCH_ONLY) : next();
    // The owner sitting down to watch by a code: unseen if the room is (or later becomes) private.
    void isOwner(pid).then(owner => {
      if (owner) { record(io, game, m.id, pid, isPrivateTable(m)); follow(); }
      next();
    });
  });

  const owner = (event: string, handler: (pid: string, data: any) => Promise<unknown> | unknown) =>
    socket.on(event, async (data: any, cb: unknown) => {
      const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
      const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : () => {};
      try {
        const pid = socket.data?.profileId;
        if (!(await isOwner(pid))) return reply(err('Owner only.'));
        reply(ok(await handler(pid!, payload)));
      } catch (e: any) { reply(err(e?.message ?? 'error')); }
    });

  owner('owner:private_list', () => privateRooms(io));

  owner('owner:private_watch', async (pid, data) => {
    const game = String(data?.game ?? ''), id = String(data?.id ?? '');
    const m = lookup(game)?.(id);
    if (!m || !isPrivateTable(m) || NO_WATCH.has(game)) throw new Error('ოთახი ვერ მოიძებნა');
    record(io, game, id, pid, true);
    follow();
    const me = await getPlayer(pid);
    await addModLog('broadcast', pid, me!.username, id, `${game} private room`, null, `Entered a private room to watch (${game})`);
    return { game, id: m.id, code: String(m.code ?? '') };
  });

  // Watching any live table (the owner's «აქტიური მაგიდები», liveTables.ts): unseen and silent, private or not.
  owner('owner:table_watch', async (pid, data) => {
    const id = String(data?.id ?? '');
    const a = TABLE_ADAPTERS[String(data?.prefix ?? '')];
    const m = a?.get(id);
    if (!a || !m || !a.watch) throw new Error('მაგიდა ვერ მოიძებნა');
    record(io, a.game, id, pid, true);
    follow();
    const me = await getPlayer(pid);
    await addModLog('broadcast', pid, me!.username, id, `${a.game} table`, null, `Entered a table to watch (${a.game})`);
    return { game: a.game, id, code: String(m.code ?? '') };
  });

  // For the screens: may I speak? (asked after sign-in; told again whenever it changes)
  socket.on('owner:silenced_get', (cb: unknown) => { if (typeof cb === 'function') { if (isSilenced(socket.data?.profileId)) follow(); (cb as (r: unknown) => void)(ok(stateNow())); } });
}
