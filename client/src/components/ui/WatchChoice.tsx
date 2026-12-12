import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '@/store/authStore';
import { socket } from '@/lib/socket';
import { setWatchChoiceAsker } from '@/lib/watchChoice';

/** "Watch as seen or unseen?" — for admins and the owner only; moderators and senior moderators never get it. */
export function WatchChoice() {
  const level = useAuthStore(s => s.profile?.moderatorLevel ?? null);
  const allowed = level === 'admin' || level === 'owner';
  const [pending, setPending] = useState<((hidden: boolean) => void) | null>(null);

  useEffect(() => {
    if (!allowed) { setWatchChoiceAsker(null); return; }
    setWatchChoiceAsker(() => new Promise<void>(resolve => {
      setPending(() => (hidden: boolean) => {
        setPending(null);
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        window.setTimeout(finish, 1500); // never hold the watch request for long
        socket.emit('mod:set_watch_hidden' as any, { enabled: hidden }, finish);
      });
    }));
    return () => setWatchChoiceAsker(null);
  }, [allowed]);

  if (!pending) return null;
  return createPortal(
    <div className="fixed inset-0 z-[900] flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.82)' }} data-testid="watch-choice">
      <div className="w-full max-w-xs rounded-2xl p-5" style={{ background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(77,159,255,0.45)' }}>
        <p className="font-display font-bold text-white text-base mb-1">👁 როგორ უყურებ?</p>
        <p className="font-mono text-[12px] text-white/50 mb-4">მაგიდასთან ადამიანები ნახავენ შენს სახელს მაყურებლების სიაში, თუ ხილვადად შეხვალ.</p>
        <div className="flex flex-col gap-2">
          <button onClick={() => pending(true)} data-testid="watch-hidden"
            className="w-full py-3 rounded-xl font-display font-bold text-sm active:scale-[0.98] transition-transform"
            style={{ background: 'linear-gradient(135deg,#6d3bff,#4d9fff)', color: '#fff' }}>🕶 უხილავად</button>
          <button onClick={() => pending(false)} data-testid="watch-visible"
            className="w-full py-3 rounded-xl font-display font-bold text-sm active:scale-[0.98] transition-transform"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', color: '#fff' }}>👁 ხილვადად</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
