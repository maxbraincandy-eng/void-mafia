/**
 * Ending a table game and going back to its lobby, the same in every table game: the host terminates a game that
 * is going on, anybody at the table can return everybody to the lobby once it is over, and a game that has been
 * over for a while returns by itself. Seats and host stay, the score is gone — each game's own `rematch` does the
 * resetting (that is what it has always done for the host's "again"); this only decides when it may run.
 */
/** What this needs of a game's table: the game's own match qualifies (players as a list or by id). */
export interface LobbyTable { id: string; hostId: string; status: string; players: unknown }

export interface LobbyOps<M extends LobbyTable> {
  all(): M[];
  get(id: string): M | null;
  /** The status of a game that is over (`finished`, `results`) and of the lobby (`waiting`, `lobby`). */
  over: string;
  lobby: string;
  /** The game's own reset to its lobby, as the host. Its answer is a match, null, or `{ ok }`. */
  rematch(id: string, byUserId: string): unknown;
  /** How long this game's finished table stays before it returns by itself (default RETURN_MS). */
  returnMs?: number;
}

/** How long a finished game stays on the screen before everybody is brought back to the lobby. */
export const RETURN_MS = 30_000;

const failed = (r: unknown): boolean => r === null || r === undefined || r === false || (typeof r === 'object' && (r as { ok?: boolean }).ok === false);

const isIn = (ps: unknown, id: string): boolean => Array.isArray(ps) ? ps.some(p => p?.userId === id) : !!(ps as Record<string, unknown>)?.[id];

function toLobby<M extends LobbyTable>(o: LobbyOps<M>, m: M): M | null {
  return failed(o.rematch(m.id, m.hostId)) ? null : o.get(m.id);
}

/** ⛔ The host ends the game that is going on. The table (null when it closed) is back in its lobby. */
export function terminateToLobby<M extends LobbyTable>(o: LobbyOps<M>, id: string, byUserId: string): { match: M | null } | null {
  const m = o.get(id);
  if (!m || m.hostId !== byUserId || m.status === o.lobby || m.status === o.over) return null;
  m.status = o.over;
  return { match: toLobby(o, m) };
}

/** After a game: somebody at the table brings everybody back to the lobby. */
export function returnToLobby<M extends LobbyTable>(o: LobbyOps<M>, id: string, byUserId: string): { match: M | null } | null {
  const m = o.get(id);
  if (!m || m.status !== o.over || !isIn(m.players, byUserId)) return null;
  return { match: toLobby(o, m) };
}

/** Tables that have been over for `RETURN_MS` go back to the lobby. `since` is the sweeper's own memory. */
export function sweepFinished<M extends LobbyTable>(o: LobbyOps<M>, since: Map<string, number>, now: number = Date.now(), after: number = o.returnMs ?? RETURN_MS): Array<{ id: string; match: M | null }> {
  const out: Array<{ id: string; match: M | null }> = [];
  const live = new Set<string>();
  for (const m of o.all()) {
    if (m.status !== o.over) continue;
    live.add(m.id);
    const t = since.get(m.id);
    if (t === undefined) { since.set(m.id, now); continue; }
    if (now - t >= after) { since.delete(m.id); out.push({ id: m.id, match: toLobby(o, m) }); }
  }
  for (const id of since.keys()) if (!live.has(id)) since.delete(id);
  return out;
}
