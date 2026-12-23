import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/kit';
import { MyGifts } from '@/components/gifts/ProfileGifts';
import { GiftArt } from '@/components/gifts/GiftArt';
import { badgeText, openedOnly, showcaseOrder } from '@/lib/giftLogic';
import { useGiftStore } from '@/store/giftStore';

/** Gifts in one row; everything about them in the window it opens. */
export function GiftsCard() {
  const [open, setOpen] = useState(false);
  const unread = useGiftStore(s => s.unread);
  const collection = useGiftStore(s => s.collection);
  const loaded = useGiftStore(s => s.collectionLoaded);
  const centerOpen = useGiftStore(s => s.centerOpen);
  useEffect(() => { void useGiftStore.getState().loadCollection(); void useGiftStore.getState().refreshUnread(); }, []);
  // The inbox and the sending screen are their own windows: this one steps aside for them.
  useEffect(() => { if (centerOpen) setOpen(false); }, [centerOpen]);
  const gifts = showcaseOrder(openedOnly(collection));
  return (
    <>
      <button type="button" className="pf-card pf-row" data-testid="pf-gifts" onClick={() => setOpen(true)}
        style={unread > 0 ? { borderColor: 'rgba(255,77,109,.55)' } : undefined}>
        <span className="pf-ic" aria-hidden>🎁</span>
        <span className="pf-grow">
          <span className="pf-t">საჩუქრები</span>
          <span className="pf-s">{unread > 0 ? `${unread} დალუქული ყუთი გელოდება` : !loaded ? 'იტვირთება…' : gifts.length ? `კოლექციაში ${gifts.length}` : 'ჯერ არაფერია'}</span>
        </span>
        <span aria-hidden className="pf-wide" style={{ display: 'flex', flexShrink: 0 }}>
          {gifts.slice(0, 3).map((g, i) => <span key={g.id} style={{ marginLeft: i ? -10 : 0, position: 'relative', zIndex: 3 - i, borderRadius: 12, background: 'var(--vm-bg-page, #0a0520)' }}><GiftArt gift={g} size={36} glow={false} /></span>)}
        </span>
        {unread > 0 && <span className="vmk vmk-badge" data-tone="danger">{badgeText(unread)}</span>}
        <span className="pf-chev" aria-hidden>›</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="ჩემი საჩუქრები" testId="pf-gifts-modal" size="md" accent="#ffc83a">
        <div className="pf" style={{ paddingBottom: 12 }}>
          <button type="button" className="pf-btn" data-testid="pf-gift-send" style={{ width: '100%', marginBottom: 10, color: '#ffd873', borderColor: 'rgba(255,200,58,.45)', background: 'rgba(255,200,58,.12)' }}
            onClick={() => { setOpen(false); useGiftStore.getState().openCenter('send'); }}>
            საჩუქრის გაგზავნა
          </button>
          <MyGifts />
        </div>
      </Modal>
    </>
  );
}
