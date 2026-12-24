import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket } from '@/lib/socket';
import { markTableClosed } from '@/lib/tableClosed';
import { useUnoStore } from '@/store/unoStore';
import { useJokerStore } from '@/store/jokerStore';
import { useBlackoutStore } from '@/store/blackoutStore';
import { useWatchPartyStore } from '@/store/watchPartyStore';
import { useLudoStore } from '@/store/ludoStore';
import { useCheckersStore } from '@/store/checkersStore';

/**
 * "The table was closed" (the owner's «აქტიური მაგიდები»). Mounted for the whole app. Most games are left by their
 * own "removed" event; these ones have none, so their screen is put away here. ვინ თქვა? and დეზრანი listen
 * for themselves (their state lives in the component).
 */
const LEAVE: Record<string, () => void> = {
  uno: () => useUnoStore.setState({ match: null }),
  joker: () => useJokerStore.setState({ match: null, myHand: [], selectedCard: null }),
  blackout: () => useBlackoutStore.setState({ match: null }),
  wp: () => useWatchPartyStore.setState({ match: null }),
  ld: () => useLudoStore.setState({ match: null }),
  ck: () => useCheckersStore.setState({ match: null }),
};

export function TableClosedNotice() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const on = (d: { game?: string; message?: string }) => {
      markTableClosed();
      LEAVE[String(d?.game)]?.();
      setText(String(d?.message ?? ''));
    };
    (socket as any).on('owner:table_closed', on);
    return () => { (socket as any).off('owner:table_closed', on); };
  }, []);
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setText(null), 6000);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return null;
  return createPortal(
    <div role="status" data-testid="table-closed" onClick={() => setText(null)} className="fixed left-1/2 -translate-x-1/2 z-[8500] px-4 py-3 rounded-2xl flex items-center gap-2.5"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)', width: 'max-content', maxWidth: '92vw', background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(255,93,108,0.5)', color: '#fff', fontSize: 14, fontWeight: 700 }}>
      <span aria-hidden>🚫</span><span>{text}</span>
    </div>,
    document.body,
  );
}
