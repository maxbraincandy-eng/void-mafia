/**
 * 💬 Talk at a table, the same in every table game: players and watchers write under their own nicknames, the
 * host (or staff) can silence somebody, the last lines are kept for whoever sits down later. A watcher who sits
 * unseen (stealth) never writes — a line would give them away. State hangs off the table object itself.
 */
import { visibleWatchers } from '../lib/stealth.js';
import { viewerFlags, type Table } from './tableKit.js';

export const CHAT_MAX = 200;
export const CHAT_GAP_MS = 1200;
export const CHAT_KEEP = 100;

export interface ChatLine { n: number; u: string; name: string; text: string; watcher: boolean; at: number }
interface ChatState { log: ChatLine[]; seq: number; muted: Set<string>; lastAt: Map<string, number> }

const states = new WeakMap<object, ChatState>();
const stateOf = (m: object): ChatState => {
  let s = states.get(m);
  if (!s) { s = { log: [], seq: 0, muted: new Set(), lastAt: new Map() }; states.set(m, s); }
  return s;
};

/** A line, or why not: 'slow', 'muted', 'hidden' (an unseen watcher), null (not at this table / nothing to say). */
export function chatSay(m: Table, userId: string, text: unknown, now: number = Date.now()): ChatLine | 'slow' | 'muted' | 'hidden' | null {
  if (typeof text !== 'string') return null;
  const player = m.players.find(p => p.userId === userId);
  const watcher = m.spectators.find(s => s.userId === userId);
  const who = player ?? watcher;
  if (!who) return null;
  if (!player && visibleWatchers([watcher!]).length === 0) return 'hidden';
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  if (!clean) return null;
  const s = stateOf(m);
  if (s.muted.has(userId)) return 'muted';
  const last = s.lastAt.get(userId);
  if (last !== undefined && now - last < CHAT_GAP_MS) return 'slow';
  s.lastAt.set(userId, now);
  const line: ChatLine = { n: ++s.seq, u: userId, name: who.nickname, text: clean, watcher: !player, at: now };
  s.log.push(line);
  if (s.log.length > CHAT_KEEP) s.log.splice(0, s.log.length - CHAT_KEEP);
  return line;
}

/** The host or staff silences somebody (or lets them speak again). The host and oneself cannot be silenced. */
export function chatMute(m: Table, byUserId: string, targetUserId: string, on: boolean): boolean {
  if (!viewerFlags(m, byUserId).canModerate || targetUserId === m.hostId || targetUserId === byUserId) return false;
  const s = stateOf(m);
  if (on) s.muted.add(targetUserId); else s.muted.delete(targetUserId);
  return true;
}

export const chatHistory = (m: Table, last = 40): ChatLine[] => stateOf(m).log.slice(-last);
export const chatMuted = (m: Table, userId: string): boolean => stateOf(m).muted.has(userId);
