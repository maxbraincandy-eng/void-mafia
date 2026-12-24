import { useEffect, useState } from 'react';
import { haptic } from '@/lib/haptics';
import { collectionStats, giftDate, giftNameKa, isAnonymousToOthers, MAX_PINNED, senderLabel, showcaseOrder } from '@/lib/giftLogic';
import { useGiftStore } from '@/store/giftStore';
import type { UserGift } from '@/types/index';
import { GiftArt, MiniAvatar } from './GiftArt';
import { themeOf } from './giftTheme';

/** The check that decides whether a gift is on your public display (✔ = everyone sees it). */
function ShowToggle({ gift, onToggle }: { gift: UserGift; onToggle: () => void }) {
  const on = !gift.hidden;
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={on ? 'დამალვა პროფილიდან' : 'პროფილზე ჩვენება'} data-testid={`gift-toggle-${gift.id}`}
      onClick={e => { e.stopPropagation(); haptic('selection'); onToggle(); }}
      className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 active:scale-90 transition-transform"
      style={{ background: on ? 'linear-gradient(135deg,#34e0a1,#12a672)' : 'rgba(255,255,255,0.05)', border: `1.5px solid ${on ? '#34e0a1' : 'rgba(255,255,255,0.22)'}`, boxShadow: on ? '0 0 12px rgba(52,224,161,0.4)' : 'none' }}>
      {on && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#04281c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
    </button>
  );
}

/** Your opened gifts, each with who it is from, and the ✔ that puts it on (or takes it off) your public profile. */
export function GiftCollection({ compact = false }: { compact?: boolean }) {
  const collection = useGiftStore(s => s.collection);
  const loaded = useGiftStore(s => s.collectionLoaded);
  const load = useGiftStore(s => s.loadCollection);
  const setHidden = useGiftStore(s => s.setHidden);
  const setPinned = useGiftStore(s => s.setPinned);
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => { void load(); }, [load]);

  const stats = collectionStats(collection);
  const list = showcaseOrder(collection);

  if (!loaded) return <div className="py-8 text-center font-mono text-[12px] text-white/35">იტვირთება…</div>;
  if (list.length === 0) {
    return (
      <div className="py-8 px-4 text-center" data-testid="gift-collection-empty">
        <div className="text-4xl opacity-60 mb-2">🎁</div>
        <p className="font-display font-bold text-white/80 text-[14px]">კოლექცია ჯერ ცარიელია</p>
        <p className="font-mono text-[12px] text-white/40 mt-1">გახსნილი საჩუქრები აქ გამოჩნდება</p>
      </div>
    );
  }

  return (
    <div data-testid="gift-collection">
      <div className="flex items-center gap-2 px-1 pb-2.5 flex-wrap">
        <span className="px-2.5 h-7 inline-flex items-center rounded-full font-mono text-[11px]" style={{ background: 'rgba(52,224,161,0.10)', border: '1px solid rgba(52,224,161,0.3)', color: '#7ff0c4' }}>✔ ჩანს: {stats.shown}</span>
        {stats.hidden > 0 && <span className="px-2.5 h-7 inline-flex items-center rounded-full font-mono text-[11px] text-white/50" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)' }}>დამალული: {stats.hidden}</span>}
        <span className="px-2.5 h-7 inline-flex items-center rounded-full font-mono text-[11px] text-white/50" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)' }}>{stats.types} სახეობა</span>
      </div>
      {!compact && <p className="font-mono text-[11px] text-white/35 px-1 pb-2.5">✔ მონიშნული საჩუქარი სხვებს პროფილზე ეჩვენება. მოხსნილი რჩება შენს კოლექციაში.</p>}
      <p className="font-mono text-[11px] text-white/35 px-1 pb-2.5">★ აირჩიე {MAX_PINNED} საყვარელი — ისინი შენი პროფილის თავში გამოჩნდება.</p>
      {why && <p role="status" className="text-[12px] px-1 pb-2" style={{ color: '#ffd873' }}>{why}</p>}
      <div className="grid grid-cols-2 gap-2">
        {list.map(g => {
          const th = themeOf(g.giftRarity);
          return (
            <div key={g.id} data-testid="gift-card" data-hidden={g.hidden ? '1' : '0'}
              className="relative flex flex-col gap-1.5 p-2.5 rounded-2xl min-w-0"
              style={{ background: `linear-gradient(160deg, ${th.soft}, rgba(255,255,255,0.025))`, border: `1px solid ${g.hidden ? 'rgba(255,255,255,0.10)' : th.border}`, opacity: g.hidden ? 0.62 : 1 }}>
              <div className="flex items-start justify-between gap-1.5">
                <GiftArt gift={g} size={52} glow={!g.hidden} />
                <ShowToggle gift={g} onToggle={() => void setHidden(g.id, !g.hidden)} />
              </div>
              <p className="font-display font-bold text-white text-[13px] leading-tight truncate">{giftNameKa(g.giftName)}</p>
              <div className="flex items-center gap-1.5 min-w-0">
                <MiniAvatar pid={g.senderId} avatar={g.senderAvatar} avatarUrl={g.senderAvatarUrl} size={18} />
                <span className="font-mono text-[11px] text-white/60 truncate">{senderLabel(g)}</span>
                {isAnonymousToOthers(g) && <span title="სხვებისთვის ანონიმური" className="text-[11px]">🕶</span>}
              </div>
              {g.message && <p className="text-[11.5px] text-white/65 leading-snug line-clamp-2 break-words italic">„{g.message}“</p>}
              <p className="font-mono text-[10.5px] text-white/30">{g.hidden ? 'დამალული · ' : ''}{giftDate(g.openedAt ?? g.createdAt)}</p>
              {!g.hidden && (
                <button type="button" aria-pressed={!!g.pinned} data-testid={`gift-pin-${g.id}`} className="w-full h-11 rounded-xl text-[12px] font-bold active:scale-95 transition-transform mt-auto"
                  style={{ color: g.pinned ? '#2a1d00' : '#ffd873', background: g.pinned ? 'linear-gradient(135deg,#ffe08a,#f5a524)' : 'rgba(255,200,58,0.08)', border: '1px solid rgba(255,200,58,0.4)' }}
                  onClick={async () => { haptic('selection'); setWhy(await setPinned(g.id, !g.pinned)); }}>
                  {g.pinned ? '★ საყვარელი' : '☆ საყვარელი'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
