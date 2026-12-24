import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { fx } from '@/lib/gameFx';
import { badgeText, giftDate, isAnonymousToOthers, SEALED_RARITY, senderLabel } from '@/lib/giftLogic';
import { useGiftStore, type GiftCenterTab } from '@/store/giftStore';
import type { UserGift } from '@/types/index';
import { GiftBox, MiniAvatar } from './GiftArt';
import { GiftCollection } from './GiftCollection';
import { GiftSendTab } from './GiftSendTab';
import { themeOf } from './giftTheme';

function SealedCard({ gift, onOpen }: { gift: UserGift; onOpen: () => void }) {
  // Every sealed box looks the same: its tint would give the gift away.
  const th = themeOf(SEALED_RARITY);
  return (
    <div className="relative flex items-center gap-3 p-3 rounded-2xl overflow-hidden gb-sheen" data-testid="gift-sealed"
      style={{ background: `linear-gradient(135deg, ${th.soft}, rgba(255,255,255,0.025))`, border: `1px solid ${th.border}` }}>
      <GiftBox rarity={SEALED_RARITY} size={64} idle halo />
      <div className="flex-1 min-w-0">
        <p className="font-display font-bold text-white text-[14px]">დალუქული საჩუქარი</p>
        <div className="flex items-center gap-1.5 mt-1 min-w-0">
          <MiniAvatar pid={gift.senderId} avatar={gift.senderAvatar} avatarUrl={gift.senderAvatarUrl} size={18} />
          <span className="font-mono text-[12px] text-white/70 truncate">{senderLabel(gift)}</span>
          {isAnonymousToOthers(gift) && <span className="text-[11px]" title="სხვებისთვის ანონიმური">🕶</span>}
        </div>
        <p className="font-mono text-[11px] text-white/35 mt-0.5">{giftDate(gift.createdAt)}{gift.message ? ' · 💬 ტექსტით' : ''}</p>
      </div>
      <button onClick={onOpen} data-testid="gift-open"
        className="px-4 h-10 rounded-xl font-display font-bold text-[13px] text-white flex-shrink-0 active:scale-95 transition-transform"
        style={{ background: `linear-gradient(135deg, ${th.box[0]}, ${th.box[1]})`, border: `1px solid ${th.border}`, boxShadow: `0 4px 18px ${th.glow}` }}>
        გახსნა
      </button>
    </div>
  );
}

/** "მიღებული საჩუქრები": the sealed boxes waiting ("ახალი") and everything opened ("კოლექცია"). */
export function GiftCenter() {
  const tab = useGiftStore(s => s.centerTab);
  const inbox = useGiftStore(s => s.inbox);
  const inboxLoaded = useGiftStore(s => s.inboxLoaded);
  const unread = useGiftStore(s => s.unread);
  const close = useGiftStore(s => s.closeCenter);
  const openOne = useGiftStore(s => s.openOne);
  const openAll = useGiftStore(s => s.openAll);
  const collectionCount = useGiftStore(s => s.collection.length);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);

  const setTab = (t: GiftCenterTab) => { useGiftStore.setState({ centerTab: t }); if (t === 'send') void useGiftStore.getState().loadContacts(); };
  const tabBtn = (id: 'new' | 'collection', label: string, n: number) => (
    <button key={id} onClick={() => setTab(id)} data-testid={`gift-tab-${id}`}
      className="flex-1 h-11 rounded-xl font-display font-bold text-[13px] flex items-center justify-center gap-1.5 active:scale-95 transition-colors"
      style={{ background: tab === id ? 'rgba(255,200,58,0.14)' : 'transparent', border: `1px solid ${tab === id ? 'rgba(255,200,58,0.45)' : 'rgba(255,255,255,0.08)'}`, color: tab === id ? '#ffd873' : 'rgba(255,255,255,0.55)' }}>
      {label}
      {n > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] flex items-center justify-center leading-none" style={{ background: id === 'new' ? '#ff4d6d' : 'rgba(255,255,255,0.14)', color: '#fff' }}>{id === 'new' ? badgeText(n) : n}</span>}
    </button>
  );
  // The way to send is its own, brighter button: it must be the obvious thing to tap.
  const sendBtn = (
    <button onClick={() => setTab('send')} data-testid="gift-tab-send" aria-pressed={tab === 'send'}
      className="flex-[1.2] h-11 rounded-xl font-display font-bold text-[13px] text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all"
      style={{
        background: 'linear-gradient(135deg, #ff4fd0 0%, #ff8a3c 100%)',
        border: `1px solid ${tab === 'send' ? '#ffd0ea' : 'rgba(255,255,255,0.25)'}`,
        boxShadow: tab === 'send' ? '0 0 0 2px rgba(255,79,208,0.35), 0 6px 22px rgba(255,79,208,0.5)' : '0 4px 16px rgba(255,79,208,0.32)',
        opacity: tab === 'send' ? 1 : 0.92,
      }}>
      🎁 გაგზავნა
    </button>
  );

  return createPortal(
    <motion.div className="fixed inset-0 z-[4900] flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ background: 'rgba(3,1,10,0.78)', backdropFilter: 'blur(4px)' }} onClick={close} data-testid="gift-center">
      <motion.div role="dialog" aria-modal="true" aria-label="მიღებული საჩუქრები"
        className="w-full max-w-[460px] flex flex-col overflow-hidden"
        style={{ height: '88dvh', background: 'linear-gradient(180deg, #150c2c 0%, #0a0618 100%)', border: '1px solid rgba(255,200,58,0.18)', borderBottom: 'none', borderRadius: '24px 24px 0 0', boxShadow: '0 -12px 60px rgba(0,0,0,0.7)' }}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 32, stiffness: 340, mass: 0.8 }}
        onClick={e => e.stopPropagation()}>
        <div className="flex justify-center pt-2.5 pb-1 flex-shrink-0"><div className="w-10 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.18)' }} /></div>
        <div className="flex items-center gap-2 px-4 pb-3 flex-shrink-0">
          <h2 className="flex-1 font-display font-bold text-white text-[17px]">🎁 მიღებული საჩუქრები</h2>
          <button onClick={close} aria-label="დახურვა" className="w-9 h-9 rounded-full flex items-center justify-center text-white/60 active:scale-90" style={{ border: '1px solid rgba(255,255,255,0.14)' }}>✕</button>
        </div>
        <div className="flex gap-2 px-4 pb-3 flex-shrink-0">
          {tabBtn('new', 'ახალი', unread)}
          {tabBtn('collection', 'კოლექცია', collectionCount)}
          {sendBtn}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6" style={{ minHeight: 0 }}>
          {tab === 'send' ? <GiftSendTab /> : tab === 'new' ? (
            !inboxLoaded ? <div className="py-12 text-center font-mono text-[12px] text-white/35">იტვირთება…</div>
            : inbox.length === 0 ? (
              <div className="py-14 text-center" data-testid="gift-inbox-empty">
                <div className="text-5xl opacity-50 mb-2">📭</div>
                <p className="font-display font-bold text-white/80 text-[14px]">ახალი საჩუქრები არ გაქვს</p>
                <p className="font-mono text-[12px] text-white/40 mt-1">როცა ვინმე გამოგიგზავნის, აქ დალუქული ყუთი გამოჩნდება</p>
                <button onClick={() => setTab('send')} className="mt-4 px-5 h-11 rounded-xl font-display font-bold text-[13px] text-white active:scale-95"
                  style={{ background: 'linear-gradient(135deg, #ff4fd0, #ff8a3c)', boxShadow: '0 4px 16px rgba(255,79,208,0.35)' }}>🎁 გააგზავნე შენ</button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {inbox.length > 1 && (
                  <button onClick={() => { fx.giftArrive(); void openAll(); }} data-testid="gift-open-all"
                    className="w-full h-12 rounded-2xl font-display font-bold text-[14px] text-[#2a1800] active:scale-[0.98] transition-transform"
                    style={{ background: 'linear-gradient(135deg,#ffd873,#f2a81d)', boxShadow: '0 6px 24px rgba(255,200,58,0.35)' }}>
                    🎉 ყველას გახსნა ({inbox.length})
                  </button>
                )}
                {inbox.map(g => <SealedCard key={g.id} gift={g} onOpen={() => void openOne(g.id)} />)}
              </div>
            )
          ) : <GiftCollection />}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
