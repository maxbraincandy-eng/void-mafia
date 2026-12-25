/**
 * XP for a game the phone plays on its own. The server is told when a run starts and when it has ended; what it
 * believes and what that pays is its own business (server/src/services/gameXp.ts). One run at a time, as there.
 * Nothing here can fail a game: no connection, or no account, is simply no XP.
 */
import { useEffect } from 'react';
import { emitWithAck, socket } from '@/lib/socket';

let open: { game: string; runId: string | null; ready: Promise<void> } | null = null;

export function soloStart(game: string): void {
  const run: NonNullable<typeof open> = { game, runId: null, ready: Promise.resolve() };
  open = run;
  run.ready = emitWithAck<{ game: string }, { data?: { runId?: string | null } }>('solo:start', { game })
    .then(r => { run.runId = r?.data?.runId ?? null; })
    .catch(() => {});
}

/** The run is over (a game that only closed half-way does not call this). */
export function soloFinish(game: string, won: boolean): void {
  const run = open;
  if (!run || run.game !== game) return;
  open = null;
  const send = () => { if (run.runId) socket.emit('solo:finish' as any, { runId: run.runId, won }); };
  if (run.runId) send(); else void run.ready.then(send);
}

/**
 * For a screen that knows its own state: `playing` while a run is on, `won` null until it has ended, `runKey` for a
 * new run that starts without `playing` having been false.
 */
export function useSoloRun(game: string, playing: boolean, won: boolean | null, runKey: number = 0): void {
  useEffect(() => { if (playing) soloStart(game); }, [game, playing, runKey]);
  useEffect(() => { if (won !== null) soloFinish(game, won); }, [game, won]);
}
