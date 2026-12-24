import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { useSocialStore, type DmToast } from '@/store/socialStore';
import { emitWithAck } from '@/lib/socket';

/** How long the popup stays when nobody touches it. */
export const DM_POPUP_MS = 10_000;

/** The popup is over the games, whose screens listen for taps and swipes: nothing done on it may reach them. */
const swallow = (e: SyntheticEvent) => e.stopPropagation();

/**
 * "X wrote to you", at the top of whatever is on screen (a lobby, any game): a quick reply in place, or close.
 * Closes itself after 10 s — unless a reply is being written, which is never thrown away: a newer message waits.
 */
export function DmPopup() {
  const incoming = useSocialStore(s => s.dmToast);
  const clear = useSocialStore(s => s.clearDmToast);
  const openDmWith = useSocialStore(s => s.openDmWith);
  const [shown, setShown] = useState<DmToast | null>(null);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const busy = useRef(false);
  busy.current = replying;

  const close = () => { busy.current = false; setReplying(false); setText(''); setState('idle'); setShown(null); clear(); };

  useEffect(() => {
    if (!incoming) { if (!busy.current) setShown(null); return; }
    if (busy.current) return;
    setShown(incoming); setState('idle'); setText('');
  }, [incoming]);

  useEffect(() => {
    if (!shown || replying) return;
    const t = setTimeout(close, DM_POPUP_MS);
    return () => clearTimeout(t);
  }, [shown, replying]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    const body = text.trim();
    if (!shown || !body || state === 'sending') return;
    setState('sending');
    try {
      const res = await emitWithAck<object, { ok: boolean }>('dm:send', { conversationId: shown.conversationId, text: body, type: 'text' });
      if (!res.ok) throw new Error('refused');
      setState('sent');
      // answered = read
      await emitWithAck('dm:mark_read', { conversationId: shown.conversationId });
      const n = await emitWithAck<void, { ok: boolean; data?: number }>('dm:unread_count');
      if (n.ok && typeof n.data === 'number') useSocialStore.getState().setUnreadDmCount(n.data);
      setTimeout(close, 900);
    } catch {
      setState(s => (s === 'sent' ? s : 'failed'));
    }
  }

  if (!shown) return null;
  return createPortal(
    <div role="status" data-testid="dm-popup" className="fixed left-2 right-2 mx-auto rounded-2xl overflow-hidden"
      onClick={swallow} onPointerDown={swallow} onTouchStart={swallow} onTouchEnd={swallow} onKeyDown={swallow}
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 8px)', zIndex: 2147483400, maxWidth: 420, background: 'rgba(14,9,32,0.98)', border: '1px solid rgba(168,85,247,0.55)', boxShadow: '0 10px 34px rgba(0,0,0,0.65)' }}>
      <div className="flex items-center gap-2.5 p-2.5">
        <button type="button" onClick={() => { const id = shown.senderUserId; close(); openDmWith(id); }} className="flex items-center gap-2.5 min-w-0 flex-1 text-left" style={{ minHeight: 44 }}>
          <OwnerRinged pid={shown.senderUserId} src={null}>
          <span className="w-10 h-10 rounded-full flex items-center justify-center text-xl flex-shrink-0" style={{ background: 'linear-gradient(135deg, #ff0080, #8a2be2)' }}>{shown.senderAvatar}</span>
          </OwnerRinged>
          <span className="min-w-0">
            <span className="block font-display text-[14px] font-bold text-white truncate">{shown.senderUsername} <span className="font-normal text-white/50 text-[12px]">მოგწერა</span></span>
            <span className="block text-[13px] text-white/75 truncate">{shown.preview}</span>
          </span>
        </button>
        {!replying && (
          <button type="button" data-testid="dm-popup-reply" onClick={() => setReplying(true)} className="flex-shrink-0 rounded-full px-3.5 text-[13px] font-bold text-white active:scale-95" style={{ height: 40, background: '#7c3aed' }}>პასუხი</button>
        )}
        <button type="button" data-testid="dm-popup-close" aria-label="დახურვა" onClick={close} className="flex-shrink-0 rounded-full flex items-center justify-center text-white/60 text-[18px] active:scale-95" style={{ width: 40, height: 40, background: 'rgba(255,255,255,0.07)' }}>✕</button>
      </div>
      {replying && (
        <form className="flex items-center gap-2 px-2.5 pb-2.5" onSubmit={e => { e.preventDefault(); void send(); }}>
          {state === 'sent'
            ? <p className="w-full text-center text-[13px] text-emerald-300" style={{ lineHeight: '40px' }}>გაიგზავნა ✓</p>
            : <>
                <input autoFocus value={text} onChange={e => { setText(e.target.value); if (state === 'failed') setState('idle'); }} maxLength={500} data-testid="dm-popup-input"
                  placeholder="დაწერე პასუხი…" className="flex-1 min-w-0 rounded-full px-3.5 text-white outline-none" style={{ height: 40, fontSize: 16, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)' }} />
                <button type="submit" data-testid="dm-popup-send" disabled={!text.trim() || state === 'sending'} aria-label="გაგზავნა" className="flex-shrink-0 rounded-full text-white text-[17px] disabled:opacity-40" style={{ width: 40, height: 40, background: '#7c3aed' }}>➤</button>
              </>}
        </form>
      )}
      {state === 'failed' && <p role="alert" className="px-3 pb-2 text-[12.5px] text-rose-300">ვერ გაიგზავნა, სცადე ხელახლა.</p>}
      {!replying && <div key={shown.senderUserId + shown.preview} className="h-0.5" style={{ background: 'linear-gradient(90deg,#a855f7,#ec4899)', animation: `dmLeft ${DM_POPUP_MS}ms linear forwards`, transformOrigin: 'left' }}><style>{'@keyframes dmLeft{from{transform:scaleX(1)}to{transform:scaleX(0)}}'}</style></div>}
    </div>,
    document.body,
  );
}
