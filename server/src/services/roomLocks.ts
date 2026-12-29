/**
 * What staff have switched off in one live room: the whole chat, the whole voice, slow mode, or one person's chat / microphone.
 * Kept in memory by table id (every table's chat events and voice room name carry it) and dropped when the table is gone (modRoom.ts).
 */
export interface RoomLock {
  chat: boolean; voice: boolean;
  /** Seconds between two lines of one person; 0 = off. */
  slow: number;
  mutedChat: Set<string>; mutedVoice: Set<string>;
  lastAt: Map<string, number>;
}

export const CHAT_FROZEN = '❄️ ჩატი გაყინულია მოდერაციის მიერ';
export const CHAT_MUTED = '🔇 ამ ოთახში ჩატი გათიშული გაქვს მოდერაციის მიერ';
export const slowText = (left: number): string => `🐢 ნელი რეჟიმი — დაელოდე ${left} წმ`;

const locks = new Map<string, RoomLock>();

export function lockFor(id: string): RoomLock {
  let l = locks.get(id);
  if (!l) locks.set(id, l = { chat: false, voice: false, slow: 0, mutedChat: new Set(), mutedVoice: new Set(), lastAt: new Map() });
  return l;
}
export const peekLock = (id: string): RoomLock | undefined => locks.get(id);
export const lockedIds = (): string[] => [...locks.keys()];
export const dropLock = (id: string): void => { locks.delete(id); };
export const isIdle = (l: RoomLock): boolean => !l.chat && !l.voice && !l.slow && !l.mutedChat.size && !l.mutedVoice.size;

/** Why this person may not write in this room now (null = they may). Counts the line for slow mode when it passes. */
export function chatRefusal(id: string, who: string, now: number = Date.now()): string | null {
  const l = locks.get(id);
  if (!l) return null;
  if (l.chat) return CHAT_FROZEN;
  if (l.mutedChat.has(who)) return CHAT_MUTED;
  if (l.slow) {
    const left = Math.ceil(((l.lastAt.get(who) ?? 0) + l.slow * 1000 - now) / 1000);
    if (left > 0) return slowText(left);
    l.lastAt.set(who, now);
  }
  return null;
}

/** A voice room is named after its table: `<id>`, `<game>_<id>`, or `<id>::<team>`. */
export function voiceBlocked(voiceRoom: string, identity: string | null | undefined): boolean {
  if (!locks.size) return false;
  for (const [id, l] of locks) {
    if (voiceRoom !== id && !voiceRoom.endsWith(`_${id}`) && !voiceRoom.startsWith(`${id}::`)) continue;
    if (l.voice || (!!identity && l.mutedVoice.has(identity))) return true;
  }
  return false;
}
