/**
 * The two events of a game the phone plays on its own: "I started" and "it is over". What is believed and what it
 * pays is in services/gameXp.ts. One player, no room.
 */
import type { Socket } from 'socket.io';
import { ok, err } from './types/index.js';
import { startRun, closeRun, awardRun } from './services/gameXp.js';

export function registerSoloXpHandlers(socket: Socket<any, any, any, any>): void {
  const me = (): string | null => (socket.data as { profileId?: string | null }).profileId ?? null;

  socket.on('solo:start' as any, (data: { game?: unknown }, cb: unknown) => {
    if (typeof cb !== 'function') return;
    const uid = me();
    // Nobody signed in: no run, and finishing is then a no-op on the phone. (A guest account earns XP like anybody, never level coins.)
    cb(ok({ runId: uid ? startRun(uid, String(data?.game ?? '')) : null }));
  });

  socket.on('solo:finish' as any, async (data: { runId?: unknown; won?: unknown }, cb: unknown) => {
    const reply = typeof cb === 'function' ? (cb as (r: unknown) => void) : () => {};
    try {
      const uid = me();
      const run = uid ? closeRun(uid, String(data?.runId ?? ''), data?.won === true) : null;
      reply(ok({ xp: run ? await awardRun(run) : 0 }));
    } catch (e: any) { reply(err(e?.message ?? 'error')); }
  });
}
