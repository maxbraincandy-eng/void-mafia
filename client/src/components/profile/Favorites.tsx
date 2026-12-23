import { GiftArt } from '@/components/gifts/GiftArt';
import { giftNameKa, senderLabel } from '@/lib/giftLogic';
import type { UserGift } from '@/types/index';

/** The up-to-three gifts somebody chose to show at the top of their profile. */
export function Favorites({ gifts, onPick }: { gifts: UserGift[]; onPick?: () => void }) {
  if (gifts.length === 0) return null;
  return (
    <div data-testid="pf-favorites" aria-label="საყვარელი საჩუქრები" style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
      {gifts.map(g => {
        const body = (
          <>
            <GiftArt gift={g} size={52} />
            <span className="pf-s" style={{ fontSize: 10.5, maxWidth: 76, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{senderLabel(g)}</span>
          </>
        );
        const style = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minWidth: 0 } as const;
        const title = `${giftNameKa(g.giftName)} — ${senderLabel(g)}`;
        return onPick
          ? <button key={g.id} type="button" className="pf-press" onClick={onPick} title={title} aria-label={title} style={style}>{body}</button>
          : <div key={g.id} title={title} style={style}>{body}</div>;
      })}
    </div>
  );
}
