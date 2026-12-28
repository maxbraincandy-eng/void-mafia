import { CLIENT_VERSION } from '@/version';

/** An anonymous note that a screen broke: what kind of failure and where, nothing about who (server: clientReport.ts). */
const sent = new Set<string>();
export function clientReport(kind: 'chunk' | 'render' | 'blank', error?: unknown, where = ''): void {
  try {
    const e = error as Error | undefined;
    // addresses are cut down to the file's name
    const msg = e ? `${e.name}: ${e.message}`.replace(/(https?:\/\/|\/)[^\s'"]*\//g, '').slice(0, 160) : '';
    const key = `${kind}|${where}|${msg}`;
    if (sent.has(key) || sent.size >= 8) return;
    sent.add(key);
    void fetch('/api/client-report', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, where, msg, ver: CLIENT_VERSION }),
    }).catch(() => { /* offline: nothing to tell */ });
  } catch { /* a report must never break anything */ }
}
