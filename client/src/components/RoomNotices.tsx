/** What moderation says to a player: the warning that must be acknowledged, and the notice over a frozen or slowed room. */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket, emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { warningText, type Res } from '@/components/mod/modShared';

interface Warn { id: string; reason: string; at: number }
interface Lock { chat: boolean; voice: boolean; slow: number }
const FREE: Lock = { chat: false, voice: false, slow: 0 };

export function RoomNotices() {
  const pid = useAuthStore(s => s.profile?.id);
  const [warns, setWarns] = useState<Warn[]>([]);
  const [lock, setLock] = useState<Lock>(FREE);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pull = useCallback(() => {
    emitWithAck<undefined, Res<Warn[]>>('warning:pending').then(r => { if (r?.ok) setWarns(r.data); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!pid) { setWarns([]); return; }
    // The socket signs in a moment after it connects: ask again shortly, so one that was waiting while offline is shown.
    pull();
    const timers = [1500, 6000].map(ms => window.setTimeout(pull, ms));
    const again = () => { timers.push(window.setTimeout(pull, 1500)); };
    const onLock = (l: Lock) => {
      setLock(l);
      void import('@/services/livekitVoice').then(v => v.setStaffVoiceLock(l.voice)).catch(() => {});
    };
    const onNote = ({ text }: { text: string }) => setNote(text);
    const gone = () => onLock(FREE);
    socket.on('warning:received' as any, pull);
    socket.on('penalty:lifted' as any, pull);
    socket.on('modroom:state' as any, onLock);
    socket.on('modroom:notice' as any, onNote);
    socket.on('connect', again);
    socket.on('disconnect', gone);
    return () => {
      timers.forEach(clearTimeout);
      socket.off('warning:received' as any, pull); socket.off('penalty:lifted' as any, pull);
      socket.off('modroom:state' as any, onLock); socket.off('modroom:notice' as any, onNote); socket.off('connect', again); socket.off('disconnect', gone);
    };
  }, [pid, pull]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 2500);
    return () => window.clearTimeout(t);
  }, [note]);

  const ack = async (id: string) => {
    setBusy(true);
    try { const r = await emitWithAck<{ id: string }, Res<Warn[]>>('warning:ack', { id }); if (r?.ok) setWarns(r.data); }
    catch { /* stays up; press again */ }
    finally { setBusy(false); }
  };

  const banner = note ?? [lock.chat && '❄️ ჩატი გათიშულია', lock.voice && '❄️ ხმა გათიშულია', !lock.chat && lock.slow > 0 && `🐢 ნელი რეჟიმი ${lock.slow} წმ`].filter(Boolean).join(' · ');
  const warn = warns[0];
  return createPortal(
    <>
      {banner && (
        <div role="status" data-testid="room-lock" style={{ position: 'fixed', top: 'calc(6px + env(safe-area-inset-top, 0px))', left: '50%', transform: 'translateX(-50%)', zIndex: 7900, width: 'max-content', maxWidth: 'calc(100vw - 24px)', padding: '6px 14px', borderRadius: 999, background: 'rgba(10,30,48,.96)', border: '1px solid rgba(108,200,255,.55)', color: '#fff', fontSize: 12.5, fontWeight: 700, textAlign: 'center', pointerEvents: 'none' }}>
          {banner}{!note && ' — მოდერაცია'}
        </div>
      )}
      {warn && (
        <div role="alertdialog" aria-modal="true" aria-label="გაფრთხილება" data-testid="warning-screen"
          onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
          style={{ position: 'fixed', inset: 0, zIndex: 100000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: '24px 24px calc(24px + env(safe-area-inset-bottom, 0px))', background: 'radial-gradient(120% 70% at 50% 0%, #3a2408 0%, #0a0814 65%)', color: '#fff', textAlign: 'center', overflowY: 'auto' }}>
          <div style={{ fontSize: 64, lineHeight: 1 }} aria-hidden>⚠️</div>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: '#ffc15a' }}>გაფრთხილება</h2>
          <p style={{ margin: 0, maxWidth: 420, fontSize: 15.5, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{warningText(warn.reason)}</p>
          {warns.length > 1 && <span style={{ fontSize: 12, opacity: .7 }}>კიდევ {warns.length - 1}</span>}
          <button type="button" disabled={busy} data-testid="warning-ack" onClick={() => void ack(warn.id)}
            style={{ width: '100%', maxWidth: 320, minHeight: 52, borderRadius: 16, border: 0, background: '#ffc15a', color: '#231600', fontSize: 16, fontWeight: 800 }}>გავეცანი</button>
        </div>
      )}
    </>, document.body);
}
