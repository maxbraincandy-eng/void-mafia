/** The slim red line atop Voidgram: something is live, or scheduled within a day. */
import { useLangStore } from '@/store/langStore';
import { useEventStore } from '@/store/eventStore';
import { useEventText } from './strings';
import { whenShort } from './format';
import { PARTY_ID } from '@/components/newyear/logic';
import './events.css';

export function EventBanner({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useEventText();
  const lang = useLangStore(s => s.lang);
  const summary = useEventStore(s => s.summary);
  const live = summary?.live[0];
  const next = summary?.next;
  if (!live && !next) return null;
  return (
    <button type="button" className="ev-banner" onClick={() => onOpen(live?.id ?? next!.id)} data-testid="ev-banner">
      <span className="ev-dot" aria-hidden />
      <span className="ev-clamp">{live ? t.bannerLive(live.title) : `${next!.id === PARTY_ID ? next!.title : t.bannerSoon(summary!.soon)} — ${whenShort(next!.eventAt, lang)}`}</span>
      <span aria-hidden>›</span>
    </button>
  );
}
