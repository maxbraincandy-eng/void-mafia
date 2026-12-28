import { lazy, type ComponentType } from 'react';
import { useGameStore } from '@/store/gameStore';
import { getLiveKitState } from '@/services/livekitVoice';
import { clientReport } from './clientReport';

/** At a table or in a voice room: the app must not reload itself under the person. */
export function busy(): boolean {
  try {
    const root = document.documentElement;
    return !!useGameStore.getState().room || root.hasAttribute('data-busy') || root.hasAttribute('data-covered')
      || getLiveKitState().status !== 'disconnected';
  } catch { return true; }
}

export const isChunkError = (e: unknown): boolean => !!(e as { vmChunk?: boolean } | null)?.vmChunk;

const RELOADED = 'vm_chunk_reloaded_at';
/** One reload, then not again for ten minutes; without somewhere to remember it, none at all. */
function reloadOnce(): boolean {
  try {
    if (navigator.onLine === false || busy()) return false;
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 10 * 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    window.location.reload();
    return true;
  } catch { return false; }
}

/**
 * A piece of the app that did not arrive (weak network, or a newer release removed the old files) is asked for once more;
 * if that fails too the page reloads once, and after that the error reaches a boundary with a reload button.
 */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try { return await load(); } catch { await new Promise(r => setTimeout(r, 800)); }
  try { return await load(); } catch (e) {
    clientReport('chunk', e);
    if (reloadOnce()) return new Promise<T>(() => { /* the page is going away */ });
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { vmChunk: true });
  }
}

/** `React.lazy` with the retry above. */
export const lazyRetry = <T extends ComponentType<any>>(load: () => Promise<{ default: T }>) => lazy(() => loadChunk(load));
