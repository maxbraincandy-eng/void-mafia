import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { badgeText, giftDate, giftNameKa, publicDisplay, senderLabel, showcaseOrder } from '@/lib/giftLogic';
import { useGiftStore, type GiftTarget } from '@/store/giftStore';
import { useAuthStore } from '@/store/authStore';
import type { Res, UserGift } from '@/types/index';
import { GiftArt, MiniAvatar } from './GiftArt';
import { GiftCollection } from './GiftCollection';
import { themeOf } from './giftTheme';

/** Whoever the menu or profile is about can be sent a gift unless it is you or a computer player. */
export const canGiftTo = (targetId: string | null | undefined, myId: string | null | undefined): boolean =>
  !!targetId && targetId !== myId && !/^(bot|lkbot)/i.test(targetId);

export function SendGiftButton({ target, onBefore, className = '' }: { target: GiftTarget; onBefore?: () => void; className?: string }) {
  return (
    <button type="button" data-testid="gift-send-btn" className={`w-full h-11 rounded-2xl font-display font-bold text-[14px] active:scale-[0.98] transition-transform ${className}`}
      onClick={() => { onBefore?.(); useGiftStore.getState().openMarket(target); }}
      style={{ background: 'linear-gradient(135deg, rgba(255,200,58,0.20), rgba(255,120,60,0.14))', border: '1px solid rgba(255,200,58,0.45)', color: '#ffd873', boxShadow: '0 4px 20px rgba(255,200,58,0.12)' }}>
      🎁 საჩუქრის გაგზავნა
    </button>
  );
}

/** One displayed gift: the picture, its name, and — what makes it a gift rather than an item — who it came from. */
function PublicGiftCard({ gift, layout }: { gift: UserGift; layout: 'row' | 'tile' }) {
  const [open, setOpen] = useState(false);
  const th = themeOf(gift.giftRarity);
  const from = (
    <div className="flex items-center gap-1.5 min-w-0">
      <MiniAvatar pid={gift.senderId} avatar={gift.senderAvatar} avatarUrl={gift.senderAvatarUrl} size={layout === 'tile' ? 16 : 18} />
      <span className={`font-mono text-white/65 truncate ${layout === 'tile' ? 'text-[10.5px]' : 'text-[11px]'}`}>{senderLabel(gift)}</span>
    </div>
  );
  if (layout === 'row') {
    return (
      <button type="button" onClick={() => setOpen(o => !o)} data-testid="gift-public-card" className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left active:scale-[0.99]"
        style={{ background: `linear-gradient(135deg, ${th.soft}, rgba(255,255,255,0.02))`, border: `1px solid ${th.border}` }}>
        <GiftArt gift={gift} size={42} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <p className="flex-1 min-w-0 font-display font-bold text-white text-[13px] leading-tight truncate">{giftNameKa(gift.giftName)}</p>
            <span className="font-mono text-[10px] text-white/30 flex-shrink-0">{giftDate(gift.openedAt ?? gift.createdAt)}</span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0 mt-0.5"><span className="font-mono text-[10.5px] text-white/35 flex-shrink-0">ვისგან:</span>{from}</div>
          {open && gift.message && <p className="text-[11.5px] text-white/70 italic leading-snug mt-1 break-words">„{gift.message}“</p>}
        </div>
      </button>
    );
  }
  return (
    <button type="button" onClick={() => setOpen(o => !o)} data-testid="gift-public-card" className="flex flex-col gap-1.5 p-2.5 rounded-2xl text-left min-w-0 active:scale-[0.98]"
      style={{ background: `linear-gradient(160deg, ${th.soft}, rgba(255,255,255,0.025))`, border: `1px solid ${th.border}` }}>
      <div className="flex items-center gap-2">
        <GiftArt gift={gift} size={46} />
        <p className="flex-1 min-w-0 font-display font-bold text-white text-[13px] leading-tight line-clamp-2">{giftNameKa(gift.giftName)}</p>
      </div>
      {from}
      {gift.message && <p className={`text-[11.5px] text-white/65 italic leading-snug break-words ${open ? '' : 'line-clamp-1'}`}>„{gift.message}“</p>}
      <p className="font-mono text-[10.5px] text-white/30">{giftDate(gift.openedAt ?? gift.createdAt)}</p>
    </button>
  );
}

/**
 * Somebody's displayed gifts (opened, and not hidden by them), with the way to send them one.
 * `menu`: a compact list that fits a player sheet. `profile`: a two-column wall.
 */
export function ProfileGifts({ target, variant = 'profile', onBeforeSend }: { target: GiftTarget; variant?: 'menu' | 'profile'; onBeforeSend?: () => void }) {
  const myId = useAuthStore(s => s.profile?.id);
  const [gifts, setGifts] = useState<UserGift[] | null>(null);
  const [total, setTotal] = useState(0);
  const [all, setAll] = useState(false);
  const canSend = canGiftTo(target.id, myId);

  useEffect(() => {
    let alive = true;
    setGifts(null);
    emitWithAck<{ profileId: string }, Res<{ gifts: UserGift[]; total: number }>>('gifts:of', { profileId: target.id })
      .then(r => { if (!alive) return; if (r.ok) { setGifts(r.data.gifts); setTotal(r.data.total); } else setGifts([]); })
      .catch(() => alive && setGifts([]));
    return () => { alive = false; };
  }, [target.id]);

  const shown = showcaseOrder(publicDisplay(gifts ?? []));
  const limit = variant === 'menu' ? 3 : 6;
  const visible = all ? shown : shown.slice(0, limit);
  const compact = variant === 'menu';

  return (
    <section data-testid="profile-gifts" aria-label="გიფთები">
      <div className="flex items-center gap-2 mb-2">
        <p className={`font-mono uppercase tracking-wider text-white/45 ${compact ? 'text-[11px]' : 'text-[12px]'}`}>🎁 გიფთები</p>
        {total > 0 && <span className="px-1.5 min-w-[20px] h-[18px] rounded-full font-mono text-[11px] flex items-center justify-center" style={{ background: 'rgba(255,200,58,0.14)', color: '#ffd873' }}>{total}</span>}
      </div>
      {compact && canSend && <div className="mb-2"><SendGiftButton target={target} onBefore={onBeforeSend} /></div>}
      {gifts === null ? (
        <div className="space-y-1.5">{[0, 1].map(i => <div key={i} className="h-[58px] rounded-xl animate-pulse" style={{ background: 'rgba(255,255,255,0.05)' }} />)}</div>
      ) : shown.length === 0 ? (
        <p className="font-mono text-[12px] text-white/35 py-2.5 text-center rounded-xl" style={{ background: 'rgba(255,255,255,0.025)' }} data-testid="gifts-none">
          ჯერ საჩუქარი არ აქვს{canSend ? ' — იყავი პირველი 🎁' : ''}
        </p>
      ) : compact ? (
        <div className="space-y-1.5">{visible.map(g => <PublicGiftCard key={g.id} gift={g} layout="row" />)}</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">{visible.map(g => <PublicGiftCard key={g.id} gift={g} layout="tile" />)}</div>
      )}
      {shown.length > limit && (
        <button onClick={() => setAll(a => !a)} className="w-full mt-2 h-8 rounded-lg font-mono text-[12px] text-white/50 active:scale-[0.98]" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
          {all ? 'ნაკლები ▴' : `ყველა (${shown.length}) ▾`}
        </button>
      )}
      {canSend && !compact && <div className="mt-3"><SendGiftButton target={target} onBefore={onBeforeSend} /></div>}
    </section>
  );
}

/** Your own gifts on your profile: a way into the inbox (with the red dot) and the collection with its ✔ toggles. */
export function MyGifts() {
  const unread = useGiftStore(s => s.unread);
  const openCenter = useGiftStore(s => s.openCenter);
  return (
    <section data-testid="my-gifts" aria-label="ჩემი გიფთები">
      <button onClick={() => openCenter('new')} data-testid="gift-inbox-btn" className="w-full flex items-center gap-3 px-3.5 py-2 min-h-[56px] rounded-2xl mb-3 active:scale-[0.99] transition-transform"
        style={{ background: unread > 0 ? 'linear-gradient(135deg, rgba(255,77,109,0.18), rgba(255,200,58,0.12))' : 'rgba(255,255,255,0.04)', border: `1px solid ${unread > 0 ? 'rgba(255,77,109,0.5)' : 'rgba(255,255,255,0.1)'}` }}>
        <span className="text-2xl">{unread > 0 ? '🎁' : '📦'}</span>
        <span className="flex-1 text-left min-w-0">
          <span className="block font-display font-bold text-white text-[14px]">მიღებული საჩუქრები</span>
          <span className="block font-mono text-[11.5px] text-white/50">{unread > 0 ? `${unread} დალუქული ყუთი გელოდება` : 'ახალი არაფერია'}</span>
        </span>
        {unread > 0 && <span className="min-w-[24px] h-6 px-1.5 rounded-full flex items-center justify-center font-mono text-[12px] font-bold text-white" style={{ background: '#ff4d6d', boxShadow: '0 0 10px rgba(255,77,109,0.6)' }}>{badgeText(unread)}</span>}
        <span className="text-white/35">›</span>
      </button>
      <GiftCollection />
    </section>
  );
}

/**
 * The "🎁 გიფთები" category of the tap-a-player sheet used in every table game: that player's displayed gifts, each
 * with its sender, and the send button. For yourself it is a door to your own inbox instead. Nothing for computers.
 */
export function MenuGifts({ userId, nickname, avatar, avatarUrl, isMe, isBot, onClose }: {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; isMe: boolean; isBot: boolean; onClose: () => void;
}) {
  const unread = useGiftStore(s => s.unread);
  if (isBot || /^(bot|lkbot)/i.test(userId)) return null;
  return (
    <div className="mt-3 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }} data-testid="menu-gifts">
      {isMe ? (
        <button onClick={() => { onClose(); useGiftStore.getState().openCenter(); }}
          className="w-full py-3 rounded-xl font-display font-bold text-[14px] active:scale-[0.98] flex items-center justify-center gap-2"
          style={{ color: '#ffd873', background: 'rgba(255,200,58,0.08)', border: '1px solid rgba(255,200,58,0.35)' }}>
          🎁 ჩემი საჩუქრები
          {unread > 0 && <span className="min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center text-[11px] text-white" style={{ background: '#ff4d6d' }}>{badgeText(unread)}</span>}
        </button>
      ) : (
        <ProfileGifts variant="menu" target={{ id: userId, name: nickname, avatar, avatarUrl }} onBeforeSend={onClose} />
      )}
    </div>
  );
}
