import { useEffect, useState } from 'react';
import { socket } from '@/lib/socket';

/** 📡 A thin strip when the connection has been gone for more than 2 s; "restored" for 2 s once it is back. */
export function ConnectionBar() {
  const [state, setState] = useState<'ok' | 'down' | 'back'>('ok');
  useEffect(() => {
    let down: number | undefined; let back: number | undefined; let wasDown = false;
    const lost = () => { if (down || wasDown) return; down = window.setTimeout(() => { wasDown = true; down = undefined; setState('down'); }, 2000); };
    const found = () => {
      if (down) { window.clearTimeout(down); down = undefined; }
      if (!wasDown) return;
      wasDown = false; setState('back');
      window.clearTimeout(back); back = window.setTimeout(() => setState('ok'), 2000);
    };
    if (!socket.connected) lost();
    socket.on('disconnect', lost); socket.on('connect_error', lost); socket.on('connect', found);
    const off = () => lost(); const on = () => { if (socket.connected) found(); };
    window.addEventListener('offline', off); window.addEventListener('online', on);
    return () => { window.clearTimeout(down); window.clearTimeout(back); socket.off('disconnect', lost); socket.off('connect_error', lost); socket.off('connect', found); window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);
  if (state === 'ok') return null;
  const down = state === 'down';
  return (
    <div role="status" aria-live="polite" data-testid="connection-bar" className="fixed left-0 right-0 flex items-center justify-center font-mono text-white pointer-events-none"
      style={{ top: 'env(safe-area-inset-top, 0px)', height: 24, zIndex: 9000, gap: 8, fontSize: 12, background: down ? 'rgba(200,110,20,.95)' : 'rgba(30,150,80,.95)' }}>
      {down ? <><span style={{ width: 11, height: 11, borderRadius: '50%', border: '2px solid rgba(255,255,255,.35)', borderTopColor: '#fff', animation: 'cbSpin .8s linear infinite' }} /><span>📡 კავშირი ქრება… ვცდილობთ დაგაბრუნოთ</span></> : <span>✅ კავშირი აღდგა</span>}
      <style>{'@keyframes cbSpin{to{transform:rotate(360deg)}}'}</style>
    </div>
  );
}
