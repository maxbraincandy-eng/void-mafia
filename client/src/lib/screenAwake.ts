/**
 * Keeps the phone's screen from dimming and locking while somebody is in a game or a voice room (a table game is played with the
 * phone in the hand or on the table: a dark screen cuts the voice and the player off). Reasons are counted: the lock is held while
 * any reason is on, only while the page is visible, and given back at once when none is left. Best effort: unsupported = no-op.
 */
const reasons = new Set<string>();
let sentinel: { release: () => Promise<void>; addEventListener?: (t: string, f: () => void) => void } | null = null;
let busy = false;
let bound = false;

async function take(): Promise<void> {
  if (busy || sentinel || typeof document === 'undefined' || document.visibilityState !== 'visible' || !reasons.size) return;
  const wl = (navigator as any).wakeLock;
  if (!wl?.request) return;
  busy = true;
  try {
    const s = await wl.request('screen');
    if (!reasons.size) { await s.release().catch(() => {}); } else { sentinel = s; s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null; }); }
  } catch { /* refused (low battery, no gesture yet): the next change tries again */ }
  finally { busy = false; }
}
async function give(): Promise<void> {
  const s = sentinel; sentinel = null;
  if (s) { try { await s.release(); } catch { /* gone */ } }
}
function bind(): void {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void take(); });
}

export function setScreenAwake(reason: string, on: boolean): void {
  bind();
  if (on) reasons.add(reason); else reasons.delete(reason);
  if (reasons.size) void take(); else void give();
}
export const _awakeReasons = (): number => reasons.size;
