import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { tableJustClosed } from '@/lib/tableClosed';
import { useAliasStore } from '@/store/aliasStore';

/**
 * Said once, over whatever the app is showing, when the host or staff took us off a table — the
 * table's own screen is gone by then, so it cannot say it. Mounted for the whole app.
 */
export function AliasNotice() {
  const notice = useAliasStore(s => s.notice);
  const clear = useAliasStore(s => s.clearNotice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clear, 5000);
    return () => clearTimeout(t);
  }, [notice, clear]);
  if (!notice || tableJustClosed()) return null;
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 z-[600] px-4 py-3 rounded-2xl flex items-center gap-2.5" onClick={clear}
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)', width: 'max-content', maxWidth: '92vw', background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(255,93,108,0.5)', boxShadow: '0 8px 30px rgba(0,0,0,0.55)' }}>
      <span className="text-lg">🚫</span>
      <span className="font-mono text-[13px] text-white">
        {notice === 'kicked-staff' ? 'ადმინისტრატორმა გაგაგდო ოთახიდან' : 'ჰოსტმა გაგაგდო ოთახიდან'}
      </span>
    </div>,
    document.body,
  );
}
