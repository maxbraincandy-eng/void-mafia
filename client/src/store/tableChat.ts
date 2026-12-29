import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';

/**
 * 💬 Talk at a table, the same in every table game that has none of its own: lines from players and watchers,
 * `<prefix>:tchat` in, `:tchat`/`:tchat_mute`/`:tchat_hist` out, and `:terminate` / `:to_lobby` for ending a game.
 */
export interface TableChatLine { n: number; u: string; name: string; text: string; watcher: boolean; at: number }

interface ChatStore { lines: Record<string, TableChatLine[]>; push: (key: string, l: TableChatLine) => void; set: (key: string, ls: TableChatLine[]) => void }
export const useTableChat = create<ChatStore>(set => ({
  lines: {},
  push: (key, l) => set(s => { const cur = s.lines[key] ?? []; return cur.some(x => x.n === l.n) ? s : { lines: { ...s.lines, [key]: [...cur, l].slice(-100) } }; }),
  set: (key, ls) => set(s => ({ lines: { ...s.lines, [key]: ls.slice(-100) } })),
}));

const bound = new Set<string>();
/** Listens for a game's lines once. */
export function bindTableChat(prefix: string): void {
  if (bound.has(prefix)) return;
  bound.add(prefix);
  (socket as any).on(`${prefix}:tchat`, (d: TableChatLine & { id: string }) => useTableChat.getState().push(`${prefix}:${d.id}`, { n: d.n, u: d.u, name: d.name, text: d.text, watcher: d.watcher, at: Date.now() }));
}

export async function loadTableChat(prefix: string, matchId: string): Promise<void> {
  try {
    const r = await emitWithAck<any, any>(`${prefix}:tchat_hist`, { matchId });
    if (!r?.ok) return;
    const key = `${prefix}:${matchId}`;
    const had = new Map((useTableChat.getState().lines[key] ?? []).map(l => [l.n, l.at]));
    useTableChat.getState().set(key, (r.data as TableChatLine[]).map(l => ({ ...l, at: had.get(l.n) ?? Date.now() })));
  } catch { /* the lines that come are enough */ }
}

/** Null when it went; else why not, in Georgian. */
export async function sayAtTable(prefix: string, matchId: string, text: string): Promise<string | null> {
  try {
    const r = await emitWithAck<any, any>(`${prefix}:tchat`, { matchId, text });
    if (r?.ok) return null;
    return r?.error === 'slow' ? 'ცოტა ნელა' : r?.error === 'muted' ? 'გაგაჩუმეს' : r?.error === 'hidden' ? 'უჩინარი მაყურებელი ვერ წერს' : r?.error === 'night' ? 'ღამით ჩატი დახურულია' : /[\u10A0-\u10FF]/.test(String(r?.error ?? '')) ? String(r.error) : 'ვერ გაიგზავნა';
  } catch { return 'ვერ გაიგზავნა'; }
}

const call = async (prefix: string, event: string, data: object): Promise<boolean> => {
  try { return !!(await emitWithAck<any, any>(`${prefix}:${event}`, data))?.ok; } catch { return false; }
};
export const muteAtTable = (prefix: string, matchId: string, targetUserId: string, on: boolean) => call(prefix, 'tchat_mute', { matchId, targetUserId, on });
export const terminateTable = (prefix: string, matchId: string) => call(prefix, 'terminate', { matchId });
export const toLobbyTable = (prefix: string, matchId: string) => call(prefix, 'to_lobby', { matchId });
