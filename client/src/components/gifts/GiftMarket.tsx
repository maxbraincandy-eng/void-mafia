import { useEffect, useMemo, useState } from 'react';
import { giftNameKa } from '@/lib/giftLogic';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { emitWithAck, socket } from '@/lib/socket';
import { fx } from '@/lib/gameFx';
import { haptic } from '@/lib/haptics';
import { clampMessage, GIFT_MESSAGE_MAX, rarityRank } from '@/lib/giftLogic';
import { useGiftStore, type GiftTarget } from '@/store/giftStore';
import type { GiftCatalogItem, Res } from '@/types/index';
import { GiftArt, GiftBox, MiniAvatar } from './GiftArt';
import { themeOf } from './giftTheme';

const CATEGORY_KA: Record<string, string> = {
  all: 'ყველა', symbols: 'სიმბოლოები', weapons: 'იარაღი', romantic: 'რომანტიკა', luxury: 'ლუქსი', cyber: 'კიბერ', mafia: 'მაფია', seasonal: 'სეზონური',
};

interface Market { catalog: GiftCatalogItem[]; balance: number; canSend: boolean }

/**
 * The gift market: pick a gift for someone, add a few words, choose whether to hide your name, send.
 * What it costs is taken from the coins at once; what arrives is a sealed box the other person opens themself.
 */
export function GiftMarket({ target, onClose }: { target: GiftTarget; onClose: () => void }) {
  const [market, setMarket] = useState<Market | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selected, setSelected] = useState<GiftCatalogItem | null>(null);
  const [message, setMessage] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [cat, setCat] = useState('all');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<GiftCatalogItem | null>(null);

  useEffect(() => {
    let alive = true;
    emitWithAck<undefined, Res<Market>>('gifts:market')
      .then(r => { if (!alive) return; if (r.ok) setMarket(r.data); else setFailed(r.error); })
      .catch(e => alive && setFailed(e?.message ?? 'ვერ ჩაიტვირთა'));
    const onCoins = ({ coins }: { coins: number }) => setMarket(m => (m ? { ...m, balance: coins } : m));
    socket.on('coins:updated' as any, onCoins);
    return () => { alive = false; socket.off('coins:updated' as any, onCoins); };
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const categories = useMemo(() => {
    const set = new Set((market?.catalog ?? []).map(g => g.category || 'symbols'));
    return ['all', ...Array.from(set)];
  }, [market]);

  const list = useMemo(() => {
    const all = (market?.catalog ?? []).filter(g => cat === 'all' || (g.category || 'symbols') === cat);
    return [...all].sort((a, b) => a.price - b.price || rarityRank(a.rarity) - rarityRank(b.rarity));
  }, [market, cat]);

  const balance = market?.balance ?? 0;
  const canAfford = !!selected && balance >= selected.price;

  const send = async () => {
    if (!selected || sending || !canAfford) return;
    setSending(true); setError(null);
    try {
      const r = await emitWithAck<any, Res<{ newBalance: number }>>('gifts:send', {
        recipientId: target.id, giftId: selected.id, message: clampMessage(message).trim(), anonymous,
      });
      if (!r.ok) { setError(r.error); fx.error(); setSending(false); return; }
      setMarket(m => (m ? { ...m, balance: r.data.newBalance } : m));
      setSent(selected); fx.giftArrive(); haptic('success');
      window.setTimeout(onClose, 2100);
    } catch (e: any) {
      setError(e?.message ?? 'ვერ გაიგზავნა'); setSending(false);
    }
  };

  const th = selected ? themeOf(selected.rarity) : null;

  return createPortal(
    <AnimatePresence>
      <motion.div key="market" className="fixed inset-0 z-[5000] flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        style={{ background: 'rgba(3,1,10,0.78)', backdropFilter: 'blur(4px)' }} onClick={onClose} data-testid="gift-market">
        <motion.div role="dialog" aria-modal="true" aria-label="საჩუქრების მარკეტი"
          className="relative w-full max-w-[460px] flex flex-col overflow-hidden"
          style={{ maxHeight: '94dvh', height: '94dvh', background: 'linear-gradient(180deg, #150c2c 0%, #0a0618 100%)', border: '1px solid rgba(255,200,58,0.18)', borderBottom: 'none', borderRadius: '24px 24px 0 0', boxShadow: '0 -12px 60px rgba(0,0,0,0.7)' }}
          initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 32, stiffness: 340, mass: 0.8 }}
          onClick={e => e.stopPropagation()}>
          <div className="flex justify-center pt-2.5 pb-1 flex-shrink-0"><div className="w-10 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.18)' }} /></div>

          {/* header: whom it is for, and what you have */}
          <div className="flex items-center gap-2.5 px-4 pb-3 flex-shrink-0">
            <MiniAvatar pid={target.id} avatar={target.avatar ?? ''} avatarUrl={target.avatarUrl} size={38} />
            <div className="flex-1 min-w-0">
              <p className="font-mono text-[11px] tracking-[0.08em] text-amber-300/70 whitespace-nowrap">🎁 საჩუქარი</p>
              <p className="font-display font-bold text-white text-[16px] truncate">{target.name}</p>
            </div>
            <div className="flex items-center gap-1 px-2.5 h-8 rounded-full font-mono text-[13px] font-bold flex-shrink-0" style={{ background: 'rgba(255,200,58,0.10)', border: '1px solid rgba(255,200,58,0.30)', color: '#ffd873' }} data-testid="gift-balance">
              🪙 {balance.toLocaleString('ka-GE')}
            </div>
            <button onClick={onClose} aria-label="დახურვა" className="w-9 h-9 rounded-full flex items-center justify-center text-white/60 flex-shrink-0 active:scale-90" style={{ border: '1px solid rgba(255,255,255,0.14)' }}>✕</button>
          </div>

          {/* categories */}
          {market && categories.length > 2 && (
            <div className="flex gap-1.5 px-4 pb-2.5 overflow-x-auto scrollbar-none flex-shrink-0">
              {categories.map(c => (
                <button key={c} onClick={() => setCat(c)} className="px-3 h-8 rounded-full font-mono text-[11px] whitespace-nowrap flex-shrink-0 active:scale-95"
                  style={{ background: cat === c ? 'rgba(255,200,58,0.16)' : 'rgba(255,255,255,0.04)', border: `1px solid ${cat === c ? 'rgba(255,200,58,0.5)' : 'rgba(255,255,255,0.08)'}`, color: cat === c ? '#ffd873' : 'rgba(255,255,255,0.55)' }}>
                  {CATEGORY_KA[c] ?? c}
                </button>
              ))}
            </div>
          )}

          {/* the shelf */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-3" style={{ minHeight: 0 }}>
            {!market && !failed && <div className="py-16 text-center font-mono text-[13px] text-white/40">იტვირთება…</div>}
            {failed && <div className="py-16 text-center font-mono text-[13px] text-red-300/80">{failed}</div>}
            {market && !market.canSend && (
              <div className="mx-1 mb-3 px-3 py-2.5 rounded-xl font-mono text-[12px] text-amber-200/90" style={{ background: 'rgba(255,200,58,0.08)', border: '1px solid rgba(255,200,58,0.25)' }}>
                საჩუქრის გასაგზავნად საჭიროა ანგარიში.
              </div>
            )}
            {market && list.length === 0 && <div className="py-16 text-center font-mono text-[13px] text-white/40">საჩუქრები ვერ მოიძებნა</div>}
            <div className="grid grid-cols-3 gap-2" role="listbox" aria-label="საჩუქრები">
              {list.map(g => {
                const t = themeOf(g.rarity);
                const on = selected?.id === g.id;
                const poor = balance < g.price;
                return (
                  <button key={g.id} role="option" aria-selected={on} onClick={() => { setSelected(g); setError(null); haptic('selection'); }}
                    data-testid={`gift-item-${g.id}`}
                    className="relative flex flex-col items-center gap-1.5 pt-3 pb-2 px-1 rounded-2xl active:scale-[0.96] transition-transform min-w-0"
                    style={{ background: on ? t.soft : 'rgba(255,255,255,0.03)', border: `1.5px solid ${on ? t.main : 'rgba(255,255,255,0.07)'}`, boxShadow: on ? `0 0 22px ${t.glow}` : 'none', opacity: poor && !on ? 0.55 : 1 }}>
                    {g.isCurrentSeason && <span className="absolute top-1 left-1 text-[11px]" title="სეზონური">✨</span>}
                    {g.limitedEdition && <span className="absolute top-1 right-1 px-1 rounded font-mono text-[9px] font-bold" style={{ background: 'rgba(255,79,208,0.2)', color: '#ff9be6' }}>LTD</span>}
                    <GiftArt gift={{ giftIcon: g.icon, giftImageUrl: g.imageUrl, giftName: g.name, giftRarity: g.rarity }} size={54} glow={on} />
                    <span className="font-display font-bold text-[12px] text-white/90 text-center leading-tight w-full truncate px-0.5">{giftNameKa(g.name)}</span>
                    <span className="font-mono text-[12px] font-bold" style={{ color: poor ? '#ff8ca3' : '#ffd873' }}>🪙 {g.price}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* the card: what you are sending, with what words */}
          <div className="flex-shrink-0 px-4 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.07)', background: 'rgba(8,4,20,0.96)', paddingBottom: 'max(14px, env(safe-area-inset-bottom, 0px))' }}>
            {selected ? (
              <>
                <div className="flex items-center gap-2.5 mb-2.5">
                  <GiftArt gift={{ giftIcon: selected.icon, giftImageUrl: selected.imageUrl, giftName: selected.name, giftRarity: selected.rarity }} size={40} />
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-bold text-white text-[14px] truncate">{giftNameKa(selected.name)}</p>
                    <p className="font-mono text-[11px] truncate" style={{ color: th!.main }}>{themeOf(selected.rarity).label}{selected.description ? ` · ${selected.description}` : ''}</p>
                  </div>
                </div>
                <div className="relative">
                  <input value={message} onChange={e => setMessage(clampMessage(e.target.value))} maxLength={GIFT_MESSAGE_MAX * 2} placeholder="მოკლე ტექსტი (არასავალდებულო)"
                    data-testid="gift-message" aria-label="ტექსტი საჩუქართან ერთად"
                    className="w-full h-11 rounded-xl pl-3 pr-14 text-[16px] text-white placeholder-white/30 outline-none"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)' }} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-white/35">{Array.from(message).length}/{GIFT_MESSAGE_MAX}</span>
                </div>
                <button type="button" role="switch" aria-checked={anonymous} onClick={() => setAnonymous(a => !a)} data-testid="gift-anon"
                  className="w-full flex items-center gap-2.5 mt-2 px-3 h-11 rounded-xl text-left active:scale-[0.99]"
                  style={{ background: anonymous ? 'rgba(180,107,255,0.14)' : 'rgba(255,255,255,0.03)', border: `1px solid ${anonymous ? 'rgba(180,107,255,0.5)' : 'rgba(255,255,255,0.09)'}` }}>
                  <span className="text-base">🕶</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-display font-bold text-[13px] text-white/90">ანონიმურად გაგზავნა</span>
                    <span className="block font-mono text-[10.5px] text-white/40 truncate">შენს სახელს მიმღები ნახავს, სხვები — ვერა</span>
                  </span>
                  <span className="relative w-10 h-6 rounded-full flex-shrink-0 transition-colors" style={{ background: anonymous ? '#9b5cff' : 'rgba(255,255,255,0.16)' }}>
                    <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform" style={{ left: 2, transform: anonymous ? 'translateX(16px)' : 'none' }} />
                  </span>
                </button>
                {error && <p className="font-mono text-[12px] text-red-300 mt-2" role="alert" data-testid="gift-error">{error}</p>}
                <button onClick={send} disabled={sending || !canAfford || !market?.canSend} data-testid="gift-send"
                  className="w-full h-12 mt-2.5 rounded-2xl font-display font-bold text-[15px] text-white active:scale-[0.98] transition-transform disabled:opacity-45"
                  style={{ background: `linear-gradient(135deg, ${th!.box[0]}, ${th!.box[1]})`, border: `1px solid ${th!.border}`, boxShadow: canAfford ? `0 6px 26px ${th!.glow}` : 'none' }}>
                  {sending ? 'იგზავნება…' : !canAfford ? `არ გყოფნის ${selected.price - balance} 🪙` : `🎁 გაგზავნა · 🪙 ${selected.price}`}
                </button>
              </>
            ) : (
              <p className="font-mono text-[12px] text-white/40 text-center py-3">აირჩიე საჩუქარი ზემოთ</p>
            )}
          </div>

          {/* sent: the sealed box leaves */}
          <AnimatePresence>
            {sent && (
              <motion.div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                style={{ background: 'rgba(10,6,24,0.97)' }} data-testid="gift-sent">
                <motion.div initial={{ scale: 0.5, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                  <GiftBox rarity={sent.rarity} size={132} idle halo />
                </motion.div>
                <p className="font-display font-bold text-white text-xl mt-4">გაიგზავნა 🎁</p>
                <p className="font-mono text-[12.5px] text-white/55 mt-1.5 max-w-[260px]">{target.name} მიიღებს დალუქულ ყუთს და თვითონ გახსნის</p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
