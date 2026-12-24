import { sql } from '../db.js';
import { nameKey, nameMatches, pickable } from './playerSearch.js';
import { generateId } from '../utils/helpers.js';
import type { Friend, FriendRequest, PlayerStatus, PlayerPresence } from '../types/index.js';
import { getAllRooms } from './roomService.js';
import { lightAvatar } from '../lib/avatarUrl.js';

// ── Online status tracking (in-memory, ephemeral) ─────────────────────
const onlineProfiles = new Set<string>();

// ── Invisible Mode (owner stealth) ────────────────────────────────────
// Owners in this set are still internally online (onlineProfiles), but are
// masked from every presence-display surface: online count, friend presence,
// status, currently-playing — and, in every game, the lists and counts of who
// is watching a table. The switches live in lib/stealth.ts (which knows nothing
// else, so the games can ask without pulling the database in); toggled only by
// the owner-only mod handler. Ghost Mode extends Invisible: enabling it forces
// invisible on.
export { setInvisible, isInvisible, setGhost, isGhost, setOffline, isOffline, appearsOffline } from '../lib/stealth.js';
import { appearsOffline, isOffline, setOffline, isUnseen } from '../lib/stealth.js';

/** The stored "Offline" switches, back into memory when the server starts. */
export async function loadAppearOffline(): Promise<void> {
  const rows = await sql`SELECT id FROM players WHERE appear_offline = TRUE` as any[];
  for (const r of rows) setOffline(r.id as string, true);
}
export async function saveAppearOffline(profileId: string, on: boolean): Promise<void> {
  await sql`UPDATE players SET appear_offline = ${on} WHERE id = ${profileId}`;
  setOffline(profileId, on);
}

// Lounge presence — set by the socket layer when a player joins/leaves a space.
const loungePresence = new Map<string, { spaceId: string; name: string; code: string }>();
export function setLoungePresence(profileId: string, info: { spaceId: string; name: string; code: string }): void { loungePresence.set(profileId, info); }
export function clearLoungePresence(profileId: string): void { loungePresence.delete(profileId); }

let _peakOnline = 0;
export function getPeakOnline(): number { return _peakOnline; }
export function markOnline(profileId: string): void {
  onlineProfiles.add(profileId);
  const c = getOnlineCount();
  if (c > _peakOnline) _peakOnline = c;
}
export function markOffline(profileId: string): void { onlineProfiles.delete(profileId); loungePresence.delete(profileId); }
// Invisible owners read as offline to everyone (internally still online).
export function isOnline(profileId: string): boolean { return onlineProfiles.has(profileId) && !appearsOffline(profileId); }
export function getOnlineCount(): number {
  let n = 0;
  for (const p of onlineProfiles) if (!appearsOffline(p)) n++;
  return n;
}
// RAW (unmasked) — for owner/mod tools only, which must see the true online
// state including invisible owners. Never used for user-facing surfaces.
export function isOnlineRaw(profileId: string): boolean { return onlineProfiles.has(profileId) && !isOffline(profileId); }
export function getOnlineCountRaw(): number { return [...onlineProfiles].filter(p => !isOffline(p)).length; }

export function getPlayerStatus(profileId: string): PlayerStatus {
  if (!onlineProfiles.has(profileId) || appearsOffline(profileId)) return 'offline';
  const rooms = getAllRooms();
  for (const room of rooms) {
    for (const [, player] of room.players) {
      if (player.profileId === profileId && player.isConnected && !(player.isSpectator && isUnseen(profileId))) {
        return player.isSpectator ? 'spectating' : 'in_game';
      }
    }
  }
  if (loungePresence.has(profileId)) return 'in_lounge';
  return 'online';
}

// Full presence (with a join target) for showing "in Mafia / in Lounge X" + Join.
export function getPlayerPresence(profileId: string): PlayerPresence | null {
  if (!onlineProfiles.has(profileId) || appearsOffline(profileId)) return null;
  for (const room of getAllRooms()) {
    // Private rooms must never be exposed to friends — no visibility, no join.
    if (room.settings.isPrivate) continue;
    for (const [, player] of room.players) {
      if (player.profileId === profileId && player.isConnected && !player.isSpectator) {
        return { kind: 'game', label: 'Mafia', code: room.code };
      }
    }
  }
  const lounge = loungePresence.get(profileId);
  if (lounge) return { kind: 'lounge', label: lounge.name, code: lounge.code };
  return null;
}

// Single pass over all rooms — avoids O(profiles × rooms × players) when
// resolving status for a large player list (e.g. the mod dashboard).
// RAW status map (includes invisible owners) — for owner/mod tools.
export function getActiveStatusMapRaw(): Map<string, 'in_game' | 'spectating'> {
  const map = new Map<string, 'in_game' | 'spectating'>();
  for (const room of getAllRooms()) {
    for (const [, player] of room.players) {
      if (!player.isConnected || !player.profileId) continue;
      if (player.isSpectator) {
        if (!map.has(player.profileId)) map.set(player.profileId, 'spectating');
      } else {
        map.set(player.profileId, 'in_game');
      }
    }
  }
  return map;
}
// Masked version (hides invisible owners) — for user-facing surfaces.
export function getActiveStatusMap(): Map<string, 'in_game' | 'spectating'> {
  const map = getActiveStatusMapRaw();
  for (const id of [...map.keys()]) if (appearsOffline(id)) map.delete(id);
  return map;
}

export function getSpectatingCount(): number {
  let count = 0;
  for (const room of getAllRooms()) {
    for (const [, player] of room.players) {
      if (player.isSpectator && player.isConnected && !isUnseen(player.profileId)) count++;
    }
  }
  return count;
}

// ── Friend requests ───────────────────────────────────────────────────
export async function sendFriendRequest(fromId: string, toId: string): Promise<void> {
  if (fromId === toId) throw new Error('Cannot friend yourself.');
  const [existing] = await sql`
    SELECT status FROM friendships
    WHERE (from_id = ${fromId} AND to_id = ${toId}) OR (from_id = ${toId} AND to_id = ${fromId})
  ` as any[];
  if (existing?.status === 'accepted') throw new Error('Already friends.');
  if (existing?.status === 'pending') throw new Error('Request already pending.');
  await sql`
    INSERT INTO friendships (id, from_id, to_id, status, created_at)
    VALUES (${generateId()}, ${fromId}, ${toId}, 'pending', ${Date.now()})
    ON CONFLICT DO NOTHING
  `;
}

export async function acceptFriend(requestFrom: string, accepterId: string): Promise<void> {
  const result = await sql`
    UPDATE friendships SET status = 'accepted'
    WHERE from_id = ${requestFrom} AND to_id = ${accepterId} AND status = 'pending'
  `;
  if ((result as any).count === 0) throw new Error('No pending request found.');
}

export async function declineFriend(requestFrom: string, declinerId: string): Promise<void> {
  await sql`
    DELETE FROM friendships
    WHERE from_id = ${requestFrom} AND to_id = ${declinerId} AND status = 'pending'
  `;
}

export async function removeFriend(playerId: string, friendId: string): Promise<void> {
  await sql`
    DELETE FROM friendships
    WHERE (from_id = ${playerId} AND to_id = ${friendId})
       OR (from_id = ${friendId} AND to_id = ${playerId})
  `;
}

export async function getFriends(playerId: string): Promise<Friend[]> {
  const rows = await sql`
    SELECT p.id, p.username, p.avatar, p.avatar_url, p.public_id, p.level
    FROM friendships f
    JOIN players p ON (
      CASE WHEN f.from_id = ${playerId} THEN f.to_id ELSE f.from_id END = p.id
    )
    WHERE (f.from_id = ${playerId} OR f.to_id = ${playerId}) AND f.status = 'accepted'
  ` as any[];
  return rows.map((r: any) => ({
    profileId: r.id, username: r.username, avatar: r.avatar,
    avatarUrl: r.avatar_url ?? null,
    publicId: r.public_id != null ? Number(r.public_id) : null,
    level: Number(r.level ?? 1), isOnline: isOnline(r.id), status: 'accepted' as const,
    playerStatus: getPlayerStatus(r.id), presence: getPlayerPresence(r.id),
  }));
}

/**
 * People this player can invite: accepted friends PLUS everyone they follow
 * or who follows them in the community. Deduplicated, with online status.
 */
export async function getInvitablePeople(playerId: string): Promise<Friend[]> {
  const rows = await sql`
    SELECT DISTINCT p.id, p.username, p.avatar, p.avatar_url, p.public_id, p.level
    FROM players p
    WHERE p.id <> ${playerId} AND p.id IN (
      SELECT CASE WHEN from_id = ${playerId} THEN to_id ELSE from_id END
        FROM friendships
        WHERE (from_id = ${playerId} OR to_id = ${playerId}) AND status = 'accepted'
      UNION
      SELECT following_id FROM follows WHERE follower_id = ${playerId}
      UNION
      SELECT follower_id  FROM follows WHERE following_id = ${playerId}
    )
  ` as any[];
  return rows.filter((r: any) => !appearsOffline(r.id)).map((r: any) => ({
    profileId: r.id, username: r.username, avatar: r.avatar,
    avatarUrl: r.avatar_url ?? null,
    publicId: r.public_id != null ? Number(r.public_id) : null,
    level: Number(r.level ?? 1), isOnline: isOnline(r.id), status: 'accepted' as const,
    playerStatus: getPlayerStatus(r.id), presence: getPlayerPresence(r.id),
  }));
}

/** Everyone online right now, invisible owners excluded. */
export function getOnlineProfileIds(): string[] {
  return [...onlineProfiles].filter(id => !appearsOffline(id));
}

export interface InvitePerson extends Friend {
  /** Already connected to this player — friend, follower, or followed. */
  isKnown: boolean;
}

/**
 * Who this player can invite to a match: ANYONE, not just their friends.
 *
 * A table needs three more people and the friends list is empty at that
 * moment — so a picker that only shows friends is a picker that usually shows
 * nobody. With no query it opens on the people you know plus everyone who is
 * online right now (the only ones who can be pulled in immediately); typing a
 * name searches every account, so someone met once in a room can be found by
 * name without a friend request first.
 *
 * Sorted online-first because an invite to an online player is a game starting
 * in ten seconds, while an invite to an offline one is a notification they may
 * read tomorrow.
 */
export async function getPeopleToInvite(playerId: string, q = '', limit = 40): Promise<InvitePerson[]> {
  const query = String(q ?? '').trim().slice(0, 24);

  const knownRows = await sql`
    SELECT CASE WHEN from_id = ${playerId} THEN to_id ELSE from_id END AS pid
      FROM friendships WHERE (from_id = ${playerId} OR to_id = ${playerId}) AND status = 'accepted'
    UNION SELECT following_id FROM follows WHERE follower_id = ${playerId}
    UNION SELECT follower_id  FROM follows WHERE following_id = ${playerId}
  ` as any[];
  const known = new Set<string>(knownRows.map((r: any) => r.pid as string));

  let rows: any[];
  if (query) {
    // Search everyone. The numeric id is matched exactly so "#412" finds one
    // person rather than every name containing 412.
    rows = await sql`
      SELECT id, username, avatar, avatar_url, public_id, level
        FROM players
       WHERE id <> ${playerId}
         AND ${nameMatches(query)} AND ${pickable('players')}
       ORDER BY LENGTH(username) ASC
       LIMIT 80
    ` as any[];
  } else {
    const ids = [...new Set([...known, ...getOnlineProfileIds()])].filter(id => id !== playerId);
    if (ids.length === 0) return [];
    rows = await sql`
      SELECT id, username, avatar, avatar_url, public_id, level
        FROM players WHERE id = ANY(${ids}) LIMIT 300
    ` as any[];
  }

  const people: InvitePerson[] = rows.filter((r: any) => !appearsOffline(r.id)).map((r: any) => ({
    profileId: r.id,
    username: r.username,
    avatar: r.avatar,
    avatarUrl: r.avatar_url ?? null,
    publicId: r.public_id != null ? Number(r.public_id) : null,
    level: Number(r.level ?? 1),
    isOnline: isOnline(r.id),
    status: 'accepted' as const,
    playerStatus: getPlayerStatus(r.id),
    presence: getPlayerPresence(r.id),
    isKnown: known.has(r.id),
  }));

  const exact = (p: InvitePerson) => Number(!!query && nameKey(p.username) === nameKey(query));
  people.sort((a, b) =>
    exact(b) - exact(a) ||
    Number(b.isOnline) - Number(a.isOnline) ||
    Number(b.isKnown) - Number(a.isKnown) ||
    a.username.localeCompare(b.username));
  return people.slice(0, limit);
}

// Just the accepted-friend profile ids (lightweight — for notifications).
export async function getFriendIds(playerId: string): Promise<string[]> {
  const rows = await sql`
    SELECT CASE WHEN from_id = ${playerId} THEN to_id ELSE from_id END AS fid
    FROM friendships
    WHERE (from_id = ${playerId} OR to_id = ${playerId}) AND status = 'accepted'
  ` as any[];
  return rows.map((r: any) => r.fid as string);
}

export interface FriendSuggestion {
  profileId: string; username: string; avatar: string; avatarUrl: string | null; level: number;
  mutualCount: number;
  /** Mafia games at the same table in the last TABLE_MATE_DAYS. */
  playedTogether: number;
}
export const TABLE_MATE_DAYS = 60;

/**
 * People worth adding: friends of friends (most mutual friends first), then recent table-mates.
 *
 * Never offered: yourself, anybody you already have a friendship row with (friends and pending, either way),
 * banned accounts, people who turned friend requests off or made their profile secret, and anyone who is to appear
 * offline (stored switch or owner stealth). No presence is sent at all.
 */
export async function getFriendSuggestions(playerId: string, limit = 20, now = Date.now()): Promise<FriendSuggestion[]> {
  const since = now - TABLE_MATE_DAYS * 86_400_000;
  const rows = await sql`
    WITH related AS (
      SELECT CASE WHEN from_id = ${playerId} THEN to_id ELSE from_id END AS pid, status
        FROM friendships WHERE from_id = ${playerId} OR to_id = ${playerId}
    ),
    foaf AS (
      SELECT CASE WHEN f.from_id = r.pid THEN f.to_id ELSE f.from_id END AS sid, COUNT(DISTINCT r.pid) AS mutual
        FROM related r
        JOIN friendships f ON (f.from_id = r.pid OR f.to_id = r.pid) AND f.status = 'accepted'
       WHERE r.status = 'accepted'
       GROUP BY 1
    ),
    mates AS (
      SELECT o.player_id AS sid, COUNT(*) AS together
        FROM game_players m
        JOIN game_history h ON h.id = m.game_id AND h.ended_at > ${since}
        JOIN game_players o ON o.game_id = m.game_id AND o.player_id <> m.player_id
       WHERE m.player_id = ${playerId}
       GROUP BY 1
    ),
    cand AS (
      SELECT COALESCE(foaf.sid, mates.sid) AS sid, COALESCE(foaf.mutual, 0) AS mutual, COALESCE(mates.together, 0) AS together
        FROM foaf FULL OUTER JOIN mates ON foaf.sid = mates.sid
    )
    SELECT p.id, p.username, p.avatar, p.avatar_url, p.level, c.mutual, c.together
      FROM cand c
      JOIN players p ON p.id = c.sid
     WHERE c.sid <> ${playerId}
       AND p.appear_offline IS NOT TRUE
       AND NOT EXISTS (SELECT 1 FROM related r WHERE r.pid = c.sid)
       AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.player_id = c.sid AND b.active = 1 AND b.expires_at > ${now})
       AND NOT EXISTS (SELECT 1 FROM community_bans cb WHERE cb.player_id = c.sid AND cb.active = 1 AND (cb.expires_at = 0 OR cb.expires_at > ${now}))
       AND NOT EXISTS (SELECT 1 FROM community_privacy_settings s WHERE s.player_id = c.sid AND (s.allow_friend_requests = false OR s.profile_mode = 'secret'))
     ORDER BY c.mutual DESC, c.together DESC, p.id
     LIMIT ${limit * 2}
  ` as any[];
  return rows
    .filter((r: any) => !appearsOffline(r.id) && !/^(bot|lkbot)/i.test(r.id))
    .slice(0, limit)
    .map((r: any) => ({
      profileId: r.id, username: r.username, avatar: r.avatar,
      avatarUrl: lightAvatar(r.id, r.avatar_url ?? null),
      level: Number(r.level ?? 1), mutualCount: Number(r.mutual), playedTogether: Number(r.together),
    }));
}

export async function getPendingRequests(playerId: string): Promise<FriendRequest[]> {
  const rows = await sql`
    SELECT f.id, f.from_id, p.username, p.avatar, p.avatar_url, f.created_at
    FROM friendships f
    JOIN players p ON f.from_id = p.id
    WHERE f.to_id = ${playerId} AND f.status = 'pending'
  ` as any[];
  return rows.map((r: any) => ({
    id: r.id, fromId: r.from_id, fromUsername: r.username,
    fromAvatar: r.avatar, fromAvatarUrl: r.avatar_url ?? null,
    createdAt: Number(r.created_at),
  }));
}

export async function getFriendshipStatus(userId: string, otherId: string): Promise<string> {
  const [row] = await sql`
    SELECT status, from_id FROM friendships
    WHERE (from_id = ${userId} AND to_id = ${otherId})
       OR (from_id = ${otherId} AND to_id = ${userId})
  ` as any[];
  if (!row) return 'none';
  if (row.status === 'accepted') return 'friends';
  if (row.status === 'pending') return row.from_id === userId ? 'request_sent' : 'request_received';
  return 'none';
}
