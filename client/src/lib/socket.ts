import { io, Socket } from 'socket.io-client';
import { withPrivacy } from './tablePrivacy';
import { tNow } from '@/store/langStore';
import { askWatchChoice } from '@/lib/watchChoice';

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';

export const socket: Socket = io(SERVER_URL, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
  upgrade: true,
  reconnection: true,
  // A phone's network comes and goes (Wi-Fi ↔ mobile, a lift, the app in the background): never give up on getting back.
  reconnectionAttempts: Infinity,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
  timeout: 5000,
});

// Sitting down to watch a table, as an admin or the owner, first asks whether to be seen (see lib/watchChoice.ts). Every
// game names its request `<game>:spectate`, so the one place that sees all of them is here.
const plainEmit = socket.emit.bind(socket);
(socket as any).emit = (event: string, ...args: unknown[]) => {
  if (typeof event === 'string' && event.endsWith(':spectate')) {
    void askWatchChoice().then(() => plainEmit(event, ...args));
    return socket;
  }
  return plainEmit(event, ...args);
};

export function connectSocket(): void {
  if (!socket.connected) socket.connect();
}

export function disconnectSocket(): void {
  socket.disconnect();
}

/**
 * Is the connection really alive? A phone that changes network, or wakes after a while in the background, can be left
 * with a connection that looks open but carries nothing; the server only notices after ~30 s, and until then every
 * request just times out ("connection slow"). So: ask the server something trivial; if it does not answer in a few
 * seconds, close the dead connection at once — the socket then reconnects (and signs in again) by itself.
 */
let lastProbe = 0;
let probing = false;
export function probeConnection(minGapMs = 4000): void {
  const now = Date.now();
  if (probing || !socket.connected || now - lastProbe < minGapMs) return;
  lastProbe = now; probing = true;
  let done = false;
  const dead = setTimeout(() => {
    if (done) return;
    done = true; probing = false;
    console.warn('[socket] no answer — the connection is dead, reconnecting');
    try { (socket.io as any).engine?.close(); } catch { /* the reconnect below covers it */ }
    setTimeout(() => { if (!socket.connected) socket.connect(); }, 300);
  }, 3000);
  socket.emit('auc:time' as any, {}, () => { if (done) return; done = true; probing = false; clearTimeout(dead); });
}

if (typeof window !== 'undefined') {
  // coming back to the app, getting a network, or the network changing: look at once instead of waiting for a request to fail
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') probeConnection(1500); });
  window.addEventListener('online', () => { if (!socket.connected) socket.connect(); probeConnection(500); });
  window.addEventListener('pageshow', () => probeConnection(1500));
  try { (navigator as any).connection?.addEventListener?.('change', () => probeConnection(1000)); } catch { /* not everywhere */ }
}

/** Promisified emit that resolves with server response */
export function emitWithAck<TData, TRes>(
  event: string,
  data?: TData,
  timeoutMs = 10_000,
): Promise<TRes> {
  data = withPrivacy(event, data);
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      reject(new Error(tNow().misc.connLost));
      return;
    }

    const timeout = setTimeout(() => {
      console.warn(`[ack-timeout] ${event} connected=${socket.connected}`);
      probeConnection(0); // a request that got no answer: is the connection dead? (then it is replaced now, not in half a minute)
      reject(new Error('კავშირი ნელია — სცადე თავიდან.'));
    }, timeoutMs);

    const cb = (res: TRes) => {
      clearTimeout(timeout);
      resolve(res);
    };

    // When no data, pass only the ack callback so server (cb) => handlers work correctly.
    if (data !== undefined && data !== null) {
      socket.emit(event as any, data, cb);
    } else {
      socket.emit(event as any, cb);
    }
  });
}
