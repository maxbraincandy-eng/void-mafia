/**
 * The ICE servers (STUN + Cloudflare TURN over udp / tcp / tls) for the Cloudflare SFU connections.
 *
 * The SFU's PeerConnections used a single STUN server, so a phone on a network that blocks UDP (many offices, some mobile carriers) could never
 * reach the SFU at all, while the TURN allowance that GET /livekit/ice hands out stayed unused. They now get the same list the phone-to-phone
 * connections use, with `iceTransportPolicy: 'all'`: a direct path is tried first and the relay is used only when it is needed.
 *
 * Kept for 10 minutes (the server makes the TURN credentials for a day at a time and keeps them half an hour) and fetched ahead of the join. If the fetch
 * fails or is slow the phone carries on with STUN only — joining must never wait long for this — and asks again soon.
 */
import { ICE_TTL_MS, ICE_RETRY_MS, STUN_FALLBACK, normalizeIceServers, iceCacheFresh, hasRelay, type IceServerLike } from '@/lib/voiceTransport';

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';
/** How long a join waits for the list before it goes ahead with STUN only. */
const FETCH_MS = 3000;

let cache: { at: number; servers: IceServerLike[]; relay: boolean; ok: boolean } | null = null;
let inflight: Promise<IceServerLike[]> | null = null;

async function fetchList(): Promise<IceServerLike[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const r = await fetch(`${SERVER_URL}/livekit/ice`, { cache: 'no-store', signal: ctl.signal });
    const j = await r.json();
    const list = normalizeIceServers(j?.iceServers);
    if (!list.length) throw new Error('empty');
    // our own STUN stays in the list in case the server's did not carry one
    const hasStun = list.some(s => (Array.isArray(s.urls) ? s.urls : [s.urls]).some(u => /^stun:/i.test(u)));
    const servers = hasStun ? list : [...STUN_FALLBACK, ...list];
    cache = { at: Date.now(), servers, relay: hasRelay(servers), ok: true };
    return servers;
  } catch {
    // keep the last good list if there was one (an expired list still holds credentials for hours), else STUN only — and ask again in 20 s
    const retryAt = Date.now() - (ICE_TTL_MS - ICE_RETRY_MS);   // "fresh" for just ICE_RETRY_MS more
    if (cache?.ok) { cache = { ...cache, at: retryAt }; return cache.servers; }
    cache = { at: retryAt, servers: STUN_FALLBACK, relay: false, ok: false };
    return STUN_FALLBACK;
  } finally { clearTimeout(t); }
}

/** The list to give RTCPeerConnection. Never throws, never waits longer than a few seconds. */
export function getSfuIceServers(): Promise<RTCIceServer[]> {
  if (cache && iceCacheFresh(cache.at, Date.now())) return Promise.resolve(cache.servers as RTCIceServer[]);
  inflight ??= fetchList().finally(() => { inflight = null; });
  return inflight as Promise<RTCIceServer[]>;
}

/** Fetch it now, so it is there when the join needs it. */
export function prefetchIceServers(): void { void getSfuIceServers().catch(() => {}); }

/** For the console / diagnostics: whether the list the SFU connections use has a relay in it. */
export const sfuIceHasRelay = (): boolean => !!cache?.relay;
