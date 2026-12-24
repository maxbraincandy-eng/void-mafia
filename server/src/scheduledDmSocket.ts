/** «⏰ დაგეგმვა» over sockets, and the clock that sends what is due (rules in services/scheduledDmService.ts). */
import {
  createScheduled, listScheduled, updateScheduled, cancelScheduled, schedulePeople, deliverDue,
  type Delivered, type Failed, type VoiceRules,
} from './services/scheduledDmService.js';

type Sock = { on: (event: any, fn: (...a: any[]) => void) => void; data: any };
export interface ScheduledDmDeps {
  ok: (data: unknown) => unknown;
  err: (message: string) => unknown;
  voiceRules: (senderId: string) => Promise<VoiceRules>;
  /** every connection of this account */
  emitTo: (userId: string, event: string, payload: unknown) => boolean;
  push: (userId: string, payload: { title: string; body: string }) => Promise<unknown>;
  senderCard: (userId: string) => Promise<{ username: string; avatar: string } | null>;
}

export function registerScheduledDmHandlers(socket: Sock, deps: ScheduledDmDeps): void {
  const on = (event: string, fn: (id: string, data: any) => Promise<unknown>, noData = false) => {
    socket.on(event, async (a: any, b: any) => {
      const cb = noData && typeof a === 'function' ? a : b;
      if (typeof cb !== 'function') return;
      try {
        const id = socket.data?.profileId;
        if (!id) throw new Error('Not authenticated.');
        cb(deps.ok((await fn(id, noData ? {} : a ?? {})) ?? null));
      } catch (e: any) { cb(deps.err(e?.message ?? 'შეცდომა')); }
    });
  };
  on('dm:schedule_people', id => schedulePeople(id), true);
  on('dm:schedule_list', id => listScheduled(id), true);
  on('dm:schedule_create', async (id, d) => createScheduled(id, d, await deps.voiceRules(id)));
  on('dm:schedule_update', (id, d) => updateScheduled(id, d.id, d));
  on('dm:schedule_cancel', (id, d) => cancelScheduled(id, d.id));
}

/** A delivered message reaches people as any other does: the open chat, the badge and popup, or a push. */
export function announcer(deps: ScheduledDmDeps) {
  return {
    sent: async (d: Delivered) => {
      const card = await deps.senderCard(d.senderId);
      const online = deps.emitTo(d.receiverId, 'dm:new_message', {
        conversationId: d.conversationId, message: d.message,
        senderUsername: card?.username ?? 'Unknown', senderAvatar: card?.avatar ?? '?',
      });
      // the sender's open chat: the waiting one is now a sent one
      deps.emitTo(d.senderId, 'dm:schedule_sent', { id: d.scheduledId, conversationId: d.conversationId, receiverId: d.receiverId, message: d.message });
      if (!online) {
        const voice = d.message.type === 'voice';
        await deps.push(d.receiverId, {
          title: `${voice ? '🎙' : '💬'} ${card?.username ?? 'Someone'}`,
          body: voice ? 'ხმოვანი შეტყობინება' : d.message.text.slice(0, 100),
        }).catch(() => {});
      }
    },
    failed: (f: Failed) => { deps.emitTo(f.senderId, 'dm:schedule_failed', { id: f.scheduledId, receiverId: f.receiverId, reason: f.reason }); },
  };
}

/** At start (what fell due while the server was down) and every few seconds after. */
export function startScheduledDms(deps: ScheduledDmDeps, everyMs = 5_000): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await deliverDue(announcer(deps)); } catch (e: any) { console.warn('[scheduled-dm] tick failed:', e?.message); } finally { busy = false; }
  };
  void tick();
  const t = setInterval(tick, everyMs);
  t.unref?.();
  return () => clearInterval(t);
}
