import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { socket } from '@/lib/socket';
import { fx } from '@/lib/gameFx';
import { useAuthStore } from '@/store/authStore';
import { useGiftStore, wireGiftSocket } from '@/store/giftStore';
import { giftAnnouncement, SEALED_RARITY } from '@/lib/giftLogic';
import { lz } from '@/lib/lz';
import { GiftBox } from './GiftArt';

// The market, the inbox and the opening ceremony load the first time they are wanted.
const GiftMarket = lz(() => import('./GiftMarket').then(m => m.GiftMarket));
const GiftCenter = lz(() => import('./GiftCenter').then(m => m.GiftCenter));
const GiftCeremony = lz(() => import('./GiftCeremony').then(m => m.GiftCeremony));

/** A gift just arrived: a small card at the top that opens the inbox. */
function ArrivalToast() {
  const arrival = useGiftStore(s => s.arrival);
  const dismiss = useGiftStore(s => s.dismissArrival);
  const openCenter = useGiftStore(s => s.openCenter);
  useEffect(() => {
    if (!arrival) return;
    fx.giftArrive();
    const t = window.setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  }, [arrival, dismiss]);
  return (
    <AnimatePresence>
      {arrival && (
        <motion.button key={arrival.id} data-testid="gift-arrival-toast" onClick={() => { dismiss(); openCenter('new'); }}
          initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -90, opacity: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 28 }}
          className="fixed left-1/2 z-[5100] flex items-center gap-3 pl-2 pr-4 py-2 rounded-2xl text-left"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)', transform: 'translateX(-50%)', width: 'min(92vw, 380px)', background: 'rgba(20,10,44,0.97)', border: '1px solid rgba(255,200,58,0.45)', boxShadow: '0 10px 36px rgba(0,0,0,0.6), 0 0 22px rgba(255,200,58,0.18)' }}>
          <GiftBox rarity={SEALED_RARITY} size={46} idle />
          <span className="flex-1 min-w-0">
            <span className="block font-display font-bold text-white text-[13.5px] leading-tight truncate">{giftAnnouncement(arrival)}</span>
            <span className="block font-mono text-[11.5px] text-white/60 truncate">შეეხე გასახსნელად</span>
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/**
 * Mounted once at the top of the app: listens for gifts, keeps the red-dot count, and shows whichever of the
 * market / inbox / opening ceremony is wanted — so any screen can ask for them with one call to the store.
 */
export function GiftHost() {
  const profileId = useAuthStore(s => s.profile?.id);
  const marketTarget = useGiftStore(s => s.marketTarget);
  const closeMarket = useGiftStore(s => s.closeMarket);
  const centerOpen = useGiftStore(s => s.centerOpen);
  const ceremony = useGiftStore(s => s.ceremony);

  useEffect(() => { wireGiftSocket(); }, []);
  useEffect(() => {
    if (!profileId) return;
    const pull = () => { void useGiftStore.getState().refreshUnread(); };
    pull();
    // After a reconnect the sign-in is repeated first; ask once it has had time to land.
    let t: number | undefined;
    const onConnect = () => { clearTimeout(t); t = window.setTimeout(pull, 1500); };
    socket.on('connect', onConnect);
    return () => { clearTimeout(t); socket.off('connect', onConnect); };
  }, [profileId]);

  return (
    <>
      <ArrivalToast />
      <AnimatePresence>{centerOpen && <GiftCenter key="center" />}</AnimatePresence>
      {marketTarget && <GiftMarket key={marketTarget.id} target={marketTarget} onClose={closeMarket} />}
      {ceremony && <GiftCeremony />}
    </>
  );
}
