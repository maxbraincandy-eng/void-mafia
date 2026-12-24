/**
 * livekitService — issues short-lived LiveKit access tokens.
 *
 * Each Mafia game room maps 1:1 to a LiveKit room (gameRoomId === room name),
 * so a token is just (identity, room) signed with the project credentials.
 *
 * Config comes ONLY from the environment (never hardcoded):
 *   LIVEKIT_API_KEY     — LiveKit API key
 *   LIVEKIT_API_SECRET  — LiveKit API secret
 *   LIVEKIT_URL         — wss URL of the LiveKit server (returned to clients)
 */
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

export interface LiveKitConfig {
  apiKey: string;
  apiSecret: string;
  url: string;
}

/** Read + validate LiveKit env. Returns null (not throws) when unconfigured. */
export function getLiveKitConfig(): LiveKitConfig | null {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const url = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !url) return null;
  return { apiKey, apiSecret, url };
}

/** True when all three LiveKit env vars are present. */
export function isLiveKitEnabled(): boolean {
  return getLiveKitConfig() !== null;
}

export interface TokenOptions {
  /** When false the participant joins muted/listen-only (e.g. dead players). */
  canPublish?: boolean;
  /** Token lifetime in seconds (default 6h — long enough for a full match). */
  ttlSeconds?: number;
  /**
   * Join to listen and nothing else: the token itself carries no right to publish audio, video or
   * data. Unlike `canPublish` (see below) this is enforced by LiveKit, so it is for people who are
   * never meant to be heard in the room — an Alias spectator — and not for someone who may need
   * the microphone later.
   */
  subscribeOnly?: boolean;
  /**
   * Leave this listener out of the room's list of participants: nobody else sees them, nor counts them in "N in
   * the room". For the owner who is watching in stealth (lib/stealth.ts). Only for a listener — LiveKit does not let
   * a hidden participant publish — so it is ignored unless `subscribeOnly` is set too.
   */
  hidden?: boolean;
}

/**
 * Mint a LiveKit JWT for `identity` to join `room`.
 * Throws if LiveKit is not configured — callers should guard with isLiveKitEnabled().
 */
export async function createAccessToken(
  identity: string,
  room: string,
  opts: TokenOptions = {},
): Promise<{ token: string; url: string }> {
  const cfg = getLiveKitConfig();
  if (!cfg) throw new Error('LiveKit is not configured on this server.');

  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, {
    identity,
    ttl: opts.ttlSeconds ?? 6 * 60 * 60,
  });
  at.addGrant({
    roomJoin: true,
    room,
    // Always grant publish rights. WHO is actually heard is enforced at runtime
    // (server voice:force-mute + client setMicrophoneEnabled(false) for dead /
    // listen-only / phase rules) — exactly like the WebRTC-mesh path. A
    // canPublish:false token instead permanently 403s the mic the moment a
    // participant legitimately needs it later (a lobby moderator enabling voice,
    // a spectator becoming a player, a dead player reviving next round), which
    // surfaced to users as "failed to publish track, insufficient permissions".
    canPublish: !opts.subscribeOnly,
    canSubscribe: true,
    canPublishData: !opts.subscribeOnly,
    hidden: !!opts.hidden && !!opts.subscribeOnly,
    // The voice-changer badge ("🎭 ხმა შეცვლილია") is a participant attribute the person sets on himself.
    canUpdateOwnMetadata: true,
  });
  void opts.canPublish;

  // livekit-server-sdk v2: toJwt() is async.
  const token = await at.toJwt();
  return { token, url: cfg.url };
}

/** Take somebody out of a room (a meetup's speaker sent back to the audience, or removed): best effort. */
export async function removeLiveKitParticipant(room: string, identity: string): Promise<void> {
  const cfg = getLiveKitConfig();
  if (!cfg) return;
  try { await new RoomServiceClient(cfg.url.replace(/^ws/, 'http'), cfg.apiKey, cfg.apiSecret).removeParticipant(room, identity); }
  catch { /* not there any more */ }
}
