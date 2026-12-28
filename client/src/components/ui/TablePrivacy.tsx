import { useCallback, useEffect, useState } from 'react';
import { socket, emitWithAck } from '@/lib/socket';
import { usePrivateDraft, PRIVATE_RESULT, PRIVATE_ROOMS_ENABLED } from '@/lib/tablePrivacy';
import { MenuRow } from '@/components/ui/MenuRow';
import { Icon, Modal, Button, Toggle, Card } from '@/components/ui/kit';

/**
 * პირადი ოთახი, the same in every table game (rules: server/src/services/tablePrivacy.ts):
 *  - `PrivateToggle`: where a room is made — "the next room is private".
 *  - `PrivacyChip`: at the table — a 🔒 for anybody sitting at a private room (the code is theirs to share), and for the host a
 *    switch to make the room private or public again, at any time, and to let the code-holders watch.
 *  - `PrivateWarning`: the line right under any control that has just closed a room — such a room pays nothing.
 */

const ADMIN_NOTE = 'ოთახის ნახვა მოდერაციისთვის მხოლოდ ოუნერს შეუძლია';

export function PrivateWarning() {
  if (!PRIVATE_ROOMS_ENABLED) return null;
  return <p role="note" data-testid="private-warning" className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.45, fontWeight: 700, color: '#ffc35c', margin: '4px 0 6px', textAlign: 'left' }}>⚠️ {PRIVATE_RESULT}</p>;
}

/** "🔒 პირადი ოთახი" — on the screen where a room is made. Off again when the person leaves the screen. */
export function PrivateToggle({ accent = '#4d9fff', testId = 'private-toggle', noRewards }: { accent?: string; testId?: string; /** A room that never pays anything anyway (watching videos together). */ noRewards?: boolean }) {
  const on = usePrivateDraft(s => s.on);
  const set = usePrivateDraft(s => s.set);
  useEffect(() => () => set(false), [set]);
  if (!PRIVATE_ROOMS_ENABLED) return null;
  return (
    <Card variant="flat" pad="none" accent={accent} style={{ padding: '2px 12px', borderColor: on ? accent : undefined }}>
      <Toggle checked={on} onChange={set} testId={testId} accent={accent} icon="lock" label="პირადი ოთახი"
        hint={on ? 'სიაში არ გამოჩნდება — შესვლა მხოლოდ კოდით ან მოწვევით' : 'ყველას ხილული ღია ოთახი'} />
      {on && !noRewards && <PrivateWarning />}
      <p className="font-mono text-white/50" style={{ fontSize: 11, margin: '0 0 6px' }}>{ADMIN_NOTE}</p>
    </Card>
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

export function PrivacyChip({ prefix, matchId, meId, hostId, accent = '#4d9fff', size = 34, row }: { prefix: string; matchId: string; meId: string; hostId: string; accent?: string; size?: number; /** A row of the room menu instead of a round chip. */ row?: boolean }) {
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
  if (!PRIVATE_ROOMS_ENABLED || !v || (!v.isPrivate && !isHost)) return null;
  const copy = () => { try { void navigator.clipboard?.writeText(v.code ?? ''); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ } };
  return (
    <>
      {row ? (
        <MenuRow testId="privacy-chip" icon={v.isPrivate ? 'lock' : 'globe'} title={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი'} onClick={() => setOpen(true)}
          hint={v.isPrivate ? 'კოდი და პარამეტრები' : 'პირადად გადაქცევა'} />
      ) : (
      <button onClick={() => setOpen(true)} data-testid="privacy-chip" aria-label={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი — პირადად გადაქცევა'} title={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი'}
        className="vmk vmk-hit flex items-center justify-center active:scale-90 transition-transform"
        style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, color: v.isPrivate ? accent : 'rgba(255,255,255,0.75)', background: v.isPrivate ? `${accent}26` : 'rgba(255,255,255,0.05)', border: `1px solid ${v.isPrivate ? accent : 'rgba(255,255,255,0.2)'}`, pointerEvents: 'auto' }}>
        <Icon name={v.isPrivate ? 'lock' : 'globe'} size={size > 36 ? 20 : 17} />
      </button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} accent={accent} testId="privacy-sheet" title={v.isPrivate ? 'პირადი ოთახი' : 'ღია ოთახი'}
        lead={<span style={{ color: accent, display: 'inline-flex' }}><Icon name={v.isPrivate ? 'lock' : 'globe'} size={22} /></span>}
        footer={<Button variant="secondary" onClick={() => setOpen(false)} data-testid="privacy-close">დახურვა</Button>}>
        {v.isPrivate && v.code && (
          <div className="flex items-center" style={{ gap: 8, marginBottom: 12 }}>
            <span className="flex-1 text-center font-mono font-bold text-white" style={{ fontSize: 22, letterSpacing: 5, padding: '8px 0', borderRadius: 12, background: 'rgba(255,255,255,0.07)' }} data-testid="privacy-code">{v.code}</span>
            <Button variant="tonal" accent={accent} icon={copied ? 'check' : 'copy'} onClick={copy}>{copied ? '' : 'კოპირება'}</Button>
          </div>
        )}
        {isHost ? (
          <>
            <Toggle checked={v.isPrivate} disabled={busy} onChange={on => void set({ isPrivate: on })} testId="privacy-switch" accent={accent} label="პირადი ოთახი"
              hint={v.isPrivate ? 'არ ჩანს სიებში; შესვლა კოდით ან მოწვევით' : 'ღიაა — ყველას ხედავს სიაში'} />
            {v.isPrivate && prefix !== 'wp' && <PrivateWarning />}
            <p className="font-mono text-white/50" style={{ fontSize: 11, margin: '0 0 6px' }}>{ADMIN_NOTE}</p>
            {v.isPrivate && (
              <Toggle checked={v.allowWatch} disabled={busy} onChange={on => void set({ allowWatch: on })} testId="privacy-watch-switch" accent={accent} label="ყურება კოდით" hint="კოდის მქონეს ყურებაც შეეძლება" />
            )}
          </>
        ) : (
          <>
            <p className="font-mono text-white/70" style={{ fontSize: 13, margin: '0 0 6px' }}>ეს ოთახი სიებში არ ჩანს — მეგობრებს კოდი გაუგზავნე.</p>
            {prefix !== 'wp' && <PrivateWarning />}
          </>
        )}
        {err && <p role="alert" className="font-mono" style={{ fontSize: 12.5, color: '#ff8ca3', margin: '6px 0 0' }}>{err}</p>}
      </Modal>
    </>
  );
}
