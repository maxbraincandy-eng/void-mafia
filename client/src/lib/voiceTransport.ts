/**
 * The pure decisions of HOW a phone joins voice, and how it follows the SERVER's word on a room's transport.
 * (services/livekitVoice.ts uses them; the tests are in voiceTransport.test.ts.)
 *
 * The transport belongs to the ROOM, and the server decides it (server/src/voiceRoomMode.ts): a phone asks `voice:room_mode {room}` at EVERY
 * join and does what the answer says. What it cached from `/livekit/status` when the page loaded is only the fallback for an ask that got no
 * answer (an older server, a bad line) — a page that stays open for days must never keep joining the way the room used to travel.
 */
export type Transport = 'livekit' | 'cfsfu' | 'p2p';
export interface RoomModeAck { mode: Transport; epoch: number }

/** How long a phone waits for `voice:room_mode` before it uses its cached mode. */
export const ROOM_MODE_ASK_MS = 2000;
/** After `voice:demote`: switch when the broadcast comes, or after this long without one. */
export const DEMOTE_WAIT_MS = 3000;
/** At most this many transport hand-overs (cf → p2p → cf…) inside one join: a server that keeps redirecting is not followed for ever. */
export const MAX_HOPS = 2;
/** The ICE servers (STUN + Cloudflare TURN) are asked for again after this long. */
export const ICE_TTL_MS = 10 * 60_000;
/** A failed /livekit/ice is not asked again for this long (STUN only meanwhile). */
export const ICE_RETRY_MS = 20_000;

const MODES: ReadonlySet<string> = new Set(['livekit', 'cfsfu', 'p2p']);

/** `voice:room_mode`'s answer, if it is one: {ok:true, mode, epoch}. */
export function parseRoomModeAck(r: unknown): RoomModeAck | null {
  const a = r as { ok?: unknown; mode?: unknown; epoch?: unknown } | null | undefined;
  if (!a || a.ok !== true || typeof a.mode !== 'string' || !MODES.has(a.mode)) return null;
  const epoch = Number(a.epoch);
  return { mode: a.mode as Transport, epoch: Number.isFinite(epoch) && epoch >= 0 ? Math.floor(epoch) : 0 };
}

export interface TransportPick { transport: Transport; epoch: number; source: 'server' | 'cache'; needsDemote: boolean }
/**
 * Which way to join. The server's answer wins; without one the cached mode is used. A phone that cannot do the SFU at all
 * (`cfOk` false: an old browser) in a room that is on the SFU joins phone-to-phone AND asks for the whole room to be moved there,
 * so it is not left alone (`needsDemote`).
 */
export function pickTransport(i: { ack: RoomModeAck | null; cached: Transport; cfOk: boolean }): TransportPick {
  const server = i.ack !== null;
  const transport = i.ack ? i.ack.mode : i.cached;
  const epoch = i.ack ? i.ack.epoch : 0;
  if (transport === 'cfsfu' && !i.cfOk) return { transport: 'p2p', epoch, source: server ? 'server' : 'cache', needsDemote: true };
  return { transport, epoch, source: server ? 'server' : 'cache', needsDemote: false };
}

/**
 * Is a `voice:mode` message news? Not when it is for another epoch's past (a late, reordered or repeated message), and not when it says
 * what we already know. `cur` is what this phone last learned for the room it is in (null: nothing).
 */
export function shouldApplyMode(cur: { mode: Transport; epoch: number } | null, msg: { mode: unknown; epoch: unknown }): boolean {
  if (typeof msg.mode !== 'string' || !MODES.has(msg.mode)) return false;
  const epoch = Number(msg.epoch);
  if (!Number.isFinite(epoch)) return false;
  if (!cur) return true;
  if (epoch < cur.epoch) return false;                       // stale
  if (epoch === cur.epoch) return msg.mode !== cur.mode;     // the same epoch can only repeat what we know
  return true;
}

/** Is a cached ICE answer from `at` still good at `now`? */
export const iceCacheFresh = (at: number, now: number, ttl: number = ICE_TTL_MS): boolean => at > 0 && now - at >= 0 && now - at < ttl;

export interface IceServerLike { urls: string | string[]; username?: string; credential?: string }
/** What `/livekit/ice` sent, made safe to hand to RTCPeerConnection: only well-formed entries with stun:/turn:/turns: urls. Never throws. */
export function normalizeIceServers(raw: unknown): IceServerLike[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  const out: IceServerLike[] = [];
  for (const s of list as Array<Record<string, unknown>>) {
    if (!s || typeof s !== 'object') continue;
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u): u is string => typeof u === 'string' && /^(stun|turn|turns):[^\s]+$/i.test(u.trim())).map(u => u.trim());
    if (!urls.length) continue;
    const needsAuth = urls.some(u => /^turns?:/i.test(u));
    const username = typeof s.username === 'string' ? s.username : undefined;
    const credential = typeof s.credential === 'string' ? s.credential : undefined;
    if (needsAuth && (!username || !credential)) {
      const stunOnly = urls.filter(u => /^stun:/i.test(u));
      if (stunOnly.length) out.push({ urls: stunOnly });   // a TURN url without credentials cannot work: keep only the STUN of that entry
      continue;
    }
    out.push({ urls: urls.length === 1 ? urls[0]! : urls, ...(username && credential && needsAuth ? { username, credential } : {}) });
  }
  return out;
}

/** The STUN server that is always there, so a phone has at least server-reflexive candidates when the list could not be fetched. */
export const STUN_FALLBACK: IceServerLike[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];

/** Does the list carry any relay (turn:/turns:) server? */
export const hasRelay = (servers: readonly IceServerLike[]): boolean => servers.some(s => (Array.isArray(s.urls) ? s.urls : [s.urls]).some(u => /^turns?:/i.test(u)));

/** A short kinds-only label for the server (letters, digits, dashes). */
export const kindOf = (v: unknown, max = 24): string => String(v ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, max) || 'unknown';
