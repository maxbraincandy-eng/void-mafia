import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket, emitWithAck } from '@/lib/socket';
import { usePrivateDraft } from '@/lib/tablePrivacy';

/**
 * პირადი ოთახი, the same in every table game (rules: server/src/services/tablePrivacy.ts):
 *  - `PrivateToggle`: where a room is made — "the next room is private".
 *  - `PrivacyChip`: at the table — a 🔒 for anybody sitting at a private room (the code is theirs to share), and for the host a
 *    switch to make the room private or public again, at any time, and to let the code-holders watch.
 */

const PANEL = 'rgba(14,12,26,0.98)';

/** "🔒 პირადი ოთახი" — on the screen where a room is made. Off again when the person leaves the screen. */
export function PrivateToggle({ accent = '#4d9fff', testId = 'private-toggle' }: { accent?: string; testId?: string }) {
  const on = usePrivateDraft(s => s.on);
  const set = usePrivateDraft(s => s.set);
  useEffect(() => () => set(false), [set]);
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} data-testid={testId}
      className="w-full flex items-center text-left active:scale-[0.99] transition-transform"
      style={{ gap: 10, padding: '9px 12px', borderRadius: 14, background: on ? `${accent}1f` : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? `${accent}99` : 'rgba(255,255,255,0.14)'}` }}>
      <span style={{ fontSize: 17 }} aria-hidden>🔒</span>
      <span className="flex-1 min-w-0">
        <span className="block font-display font-bold text-white" style={{ fontSize: 13.5 }}>პირადი ოთახი</span>
        <span className="block font-mono text-white/50" style={{ fontSize: 11 }}>{on ? 'სიაში არ გამოჩნდება — შესვლა მხოლოდ კოდით ან მოწვევით' : 'ყველას ხილული ღია ოთახი'}</span>
      </span>
      <span aria-hidden style={{ width: 38, height: 22, borderRadius: 11, flexShrink: 0, position: 'relative', background: on ? accent : 'rgba(255,255,255,0.18)', transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left .15s' }} />
      </span>
    </button>
  );
}

interface View { isPrivate: boolean; allowWatch: boolean; code: string | null; isHost?: boolean }

/** What this table's privacy is, kept up to date: asked once, then told by the server when the host switches it. */
export function useTablePrivacy(prefix: string, matchId: string, hostId?: string): View | null {
  const [v, setV] = useState<View | null>(null);
  useEffect(() => {
    let alive = true;
    setV(null);
    emitWithAck<{ matchId: string }, { ok: boolean; data?: View }>(`${prefix}:privacy_get`, { matchId })
      .then(r => { if (alive && r?.ok && r.data) setV(r.data); }).catch(() => {});
    const h = (d: View & { id?: string }) => { if (alive && d?.id === matchId) setV(p => ({ ...(p ?? { isPrivate: false, allowWatch: false, code: null }), ...d })); };
    (socket as any).on(`${prefix}:privacy`, h);
    return () => { alive = false; (socket as any).off(`${prefix}:privacy`, h); };
  }, [prefix, matchId, hostId]);
  return v;
}

export function PrivacyChip({ prefix, matchId, meId, hostId, accent = '#4d9fff', size = 34 }: { prefix: string; matchId: string; meId: string; hostId: string; accent?: string; size?: number }) {
  const v = useTablePrivacy(prefix, matchId, hostId);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const isHost = meId === hostId;
  const set = useCallback(async (patch: { isPrivate?: boolean; allowWatch?: boolean }) => {
    setBusy(true); setErr(null);
    try {
      const r = await emitWithAck<any, { ok: boolean; error?: string }>(`${prefix}:set_privacy`, { matchId, ...patch });
      if (!r?.ok) setErr(r?.error ?? 'ვერ შეიცვალა');
    } catch (e: any) { setErr(e?.message ?? 'ვერ შეიცვალა'); }
    setBusy(false);
  }, [prefix, matchId]);
  if (!v || (!v.isPrivate && !isHost)) return null;
  const copy = () => { try { void navigator.clipboard?.writeText(v.code ?? ''); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ } };
  const sw = (on: boolean) => (
    <span aria-hidden style={{ width: 38, height: 22, borderRadius: 11, flexShrink: 0, position: 'relative', background: on ? accent : 'rgba(255,255,255,0.18)' }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left .15s' }} />
    </span>
  );
  return (
    <>
      <button onClick={() => setOpen(true)} data-testid="privacy-chip" aria-label={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი — პირადად გადაქცევა'} title={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი'}
        className="flex items-center justify-center active:scale-90 transition-transform"
        style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, fontSize: size > 36 ? 18 : 15, background: v.isPrivate ? `${accent}26` : 'rgba(255,255,255,0.05)', border: `1px solid ${v.isPrivate ? accent : 'rgba(255,255,255,0.2)'}`, pointerEvents: 'auto' }}>
        {v.isPrivate ? '🔒' : '🌐'}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 flex items-center justify-center p-6" style={{ zIndex: 770, background: 'rgba(5,4,10,0.75)' }} onClick={() => setOpen(false)}>
          <div className="w-full" style={{ maxWidth: 340, background: PANEL, borderRadius: 18, padding: 18, border: `1px solid ${accent}80` }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" data-testid="privacy-sheet">
            <p className="font-display font-black text-white" style={{ fontSize: 17, margin: '0 0 10px' }}>{v.isPrivate ? '🔒 პირადი ოთახი' : '🌐 ღია ოთახი'}</p>
            {v.isPrivate && v.code && (
              <div className="flex items-center" style={{ gap: 8, marginBottom: 12 }}>
                <span className="flex-1 text-center font-mono font-bold text-white" style={{ fontSize: 22, letterSpacing: 5, padding: '8px 0', borderRadius: 12, background: 'rgba(255,255,255,0.07)' }} data-testid="privacy-code">{v.code}</span>
                <button onClick={copy} className="font-display font-bold text-white" style={{ height: 44, padding: '0 12px', borderRadius: 12, fontSize: 12.5, background: `${accent}33`, border: `1px solid ${accent}b3` }}>{copied ? '✓' : 'კოპირება'}</button>
              </div>
            )}
            {isHost ? (
              <>
                <button role="switch" aria-checked={v.isPrivate} disabled={busy} onClick={() => void set({ isPrivate: !v.isPrivate })} data-testid="privacy-switch" className="w-full flex items-center text-left" style={{ gap: 10, padding: '8px 2px' }}>
                  <span className="flex-1 min-w-0"><span className="block font-display font-bold text-white" style={{ fontSize: 13.5 }}>პირადი ოთახი</span>
                    <span className="block font-mono text-white/50" style={{ fontSize: 11 }}>{v.isPrivate ? 'არ ჩანს სიებში; შესვლა კოდით ან მოწვევით' : 'ღიაა — ყველას ხედავს სიაში'}</span></span>
                  {sw(v.isPrivate)}
                </button>
                {v.isPrivate && (
                  <button role="switch" aria-checked={v.allowWatch} disabled={busy} onClick={() => void set({ allowWatch: !v.allowWatch })} data-testid="privacy-watch-switch" className="w-full flex items-center text-left" style={{ gap: 10, padding: '8px 2px' }}>
                    <span className="flex-1 min-w-0"><span className="block font-display font-bold text-white" style={{ fontSize: 13.5 }}>ყურება კოდით</span>
                      <span className="block font-mono text-white/50" style={{ fontSize: 11 }}>კოდის მქონეს ყურებაც შეეძლება</span></span>
                    {sw(v.allowWatch)}
                  </button>
                )}
              </>
            ) : <p className="font-mono text-white/60" style={{ fontSize: 12.5, margin: '0 0 6px' }}>ეს ოთახი სიებში არ ჩანს — მეგობრებს კოდი გაუგზავნე.</p>}
            {err && <p className="font-mono" style={{ fontSize: 12, color: '#ff8ca3', margin: '6px 0 0' }}>{err}</p>}
            <button onClick={() => setOpen(false)} data-testid="privacy-close" className="w-full font-display font-bold text-white/80" style={{ height: 40, borderRadius: 12, marginTop: 10, border: '1.5px solid rgba(255,255,255,.2)' }}>დახურვა</button>
          </div>
        </div>, document.body)}
    </>
  );
}
