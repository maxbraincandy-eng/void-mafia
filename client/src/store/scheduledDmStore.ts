/** My own waiting private messages («⏰ დაგეგმვა»). Only the sender ever gets these from the server. */
import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { useSocialStore } from '@/store/socialStore';
import type { Res } from '@/types/index';

export interface ScheduledItem {
  id: string; receiverId: string; receiverName: string; receiverAvatar: string; receiverAvatarUrl: string | null;
  type: 'text' | 'voice'; text: string; duration: number; sendAt: number; status: 'pending' | 'failed'; reason: string;
}

export const askDm = async <T>(event: string, data?: object, timeout?: number): Promise<T> => {
  const r = await emitWithAck<object | undefined, Res<T>>(event as any, data, timeout);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

export const useScheduledDm = create<{ items: ScheduledItem[]; load: () => Promise<void> }>(set => ({
  items: [],
  load: async () => {
    try { set({ items: (await askDm<ScheduledItem[] | null>('dm:schedule_list')) ?? [] }); } catch { /* next time the panel opens */ }
  },
}));

const reload = () => { if (useSocialStore.getState().dmPanelOpen) void useScheduledDm.getState().load(); };
socket.on('dm:schedule_sent' as any, (d: { id: string }) => useScheduledDm.setState(s => ({ items: s.items.filter(i => i.id !== d.id) })));
socket.on('dm:schedule_failed' as any, reload);
socket.on('connect', reload);
// another account on this phone starts with its own list
socket.on('player:profile' as any, () => { useScheduledDm.setState({ items: [] }); reload(); });
