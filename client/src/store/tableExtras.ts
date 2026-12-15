import { emitWithAck, socket } from '@/lib/socket';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';

/**
 * What every table game's store has the same way — so that the app, the hub and the player menu can treat them
 * alike. ალიასი had it first (aliasStore.ts); ტყუილების ოსტატი, დახაზე და გამოიცანი, Codenames, ჯაშუში and
 * რა? სად? როდის? have it too, under the same names and over the same events (`<prefix>:nudge`, `:kick`,
 * `:transfer_host`, `:spectate`, `:watch_list`, and `<prefix>:nudged`, `:kicked` coming back).
 */

/** Why we were taken off the table. Said once, over whatever the app is showing, by TableNotices. */
export type TableNotice = 'kicked-host' | 'kicked-staff';
export interface Nudge { from: string; at: number }
export type NudgeResult = 'ok' | 'cooldown' | 'error';

/** The part of a table game's store that is the same in all of them. */
export interface TableStore {
  /** Still at the table, with its voice, but looking at the rest of the app: the game draws only a strip at the top. */
  minimized: boolean;
  notice: TableNotice | null;
  /** The last "wake up" aimed at us. */
  nudgedBy: Nudge | null;
  setMinimized: (minimized: boolean) => void;
  clearNotice: () => void;
  /** "Wake up": resolves 'ok', 'cooldown' (they were just woken) or 'error'. */
  nudge: (userId: string) => Promise<NudgeResult>;
  /** Remove someone from the table — the host, or staff. */
  kick: (userId: string) => Promise<boolean>;
  /** The host hands the table to a player. */
  transferHost: (userId: string) => Promise<boolean>;
}

/** A table that can be watched: in its lobby or being played. Each game's list may carry more. */
export interface WatchItem {
  id: string; code: string; hostName: string; playerCount: number; maxPlayers: number;
  /** The game's own word for it; anything but 'waiting' is a game in play. */
  status: string;
  spectatorCount: number;
}

export interface WatchableStore<W extends WatchItem = WatchItem> {
  /** Tables that can be watched — fetched when the watch screen opens. */
  watchList: W[];
  fetchWatchList: () => Promise<void>;
  /** Sit down to watch a table. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
}

/** Who this screen is, as the server knows them: the profile, or — for a guest — the socket. */
export function myTableId(profileId: string | null | undefined): string {
  return profileId ?? (socket as unknown as { id?: string }).id ?? '';
}

/** The player menu's actions, for a game whose events start with `prefix`. `matchId` says which table, if any. */
export function tableActions(prefix: string, matchId: () => string | null): Pick<TableStore, 'nudge' | 'kick' | 'transferHost'> & BotActions {
  const ask = async (event: string, userId: string): Promise<{ ok: boolean; error?: string } | null> => {
    const id = matchId();
    if (!id) return null;
    try { return await emitWithAck<any, any>(`${prefix}:${event}`, { matchId: id, targetUserId: userId }); } catch { return null; }
  };
  return {
    nudge: async userId => { const r = await ask('nudge', userId); return !r ? 'error' : r.ok ? 'ok' : r.error === 'cooldown' ? 'cooldown' : 'error'; },
    kick: async userId => !!(await ask('kick', userId))?.ok,
    transferHost: async userId => !!(await ask('transfer_host', userId))?.ok,
    addBot: async () => { const id = matchId(); if (!id) return false; try { return !!(await emitWithAck<any, any>(`${prefix}:bot_add`, { matchId: id }))?.ok; } catch { return false; } },
    removeBot: async botId => { const id = matchId(); if (!id) return false; try { return !!(await emitWithAck<any, any>(`${prefix}:bot_remove`, { matchId: id, botId }))?.ok; } catch { return false; } },
  };
}

/** 🤖 The host seats a bot in the lobby, or sends one away (`<prefix>:bot_add`, `:bot_remove`). */
export interface BotActions { addBot: () => Promise<boolean>; removeBot: (botId: string) => Promise<boolean> }
export const isBotId = (userId: string | null | undefined): boolean => typeof userId === 'string' && userId.startsWith('bot:');

/** The watch list of a game, or nothing when the server cannot be asked. */
export async function fetchWatchItems<W extends WatchItem>(prefix: string): Promise<W[] | null> {
  try {
    const r = await emitWithAck<void, any>(`${prefix}:watch_list`);
    return r?.ok ? (r.data as W[]) : null;
  } catch { return null; }
}

/**
 * What the server says about us at a table: somebody woke us up (a sound and a buzz, whatever the screen is
 * showing), or the host or staff removed us.
 */
export function bindTableEvents(prefix: string, h: { onNudged: (from: string) => void; onKicked: (by: 'host' | 'staff') => void }): void {
  (socket as any).on(`${prefix}:nudged`, (d: { from?: string }) => { SFX.wake(); haptic('heavy'); h.onNudged(String(d?.from ?? '')); });
  (socket as any).on(`${prefix}:kicked`, (d: { by?: 'host' | 'staff' }) => h.onKicked(d?.by === 'staff' ? 'staff' : 'host'));
}
