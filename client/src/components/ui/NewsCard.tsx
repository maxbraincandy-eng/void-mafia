import { useState } from 'react';
import { useT } from '@/store/langStore';
import { Icon } from '@/components/ui/kit';
import '@/components/mafia/mafia.css';

interface NewsItem {
  id: string;
  date: string;
  text: string;
  tag?: 'event' | 'update' | 'promo';
}

const NEWS: NewsItem[] = [
  {
    id: '1',
    date: '2026-06-14',
    tag: 'event',
    text: 'მოთამაშე რომელიც თავის რეფერალ კოდით შემოიყვანს 50 მოთამაშეს, სასაჩუქრე ქოინებთან ერთად გადაეცემა ადმინის პრივილეგია.',
  },
];

/** A date is only worth showing while the news is news. */
const FRESH_MS = 45 * 86_400_000;

export function NewsCard() {
  const t = useT();
  // Collapsed to one line; a tap reads the rest.
  const [open, setOpen] = useState<string | null>(null);
  const copy = t.uiMisc as unknown as Record<string, string>;

  return (
    <>
      {NEWS.map(item => {
        const on = open === item.id;
        const tag = item.tag ? ({ event: t.uiMisc.tagEvent, update: t.uiMisc.tagUpdate, promo: t.uiMisc.tagPromo })[item.tag] : t.uiMisc.newsTitle;
        const date = new Date(item.date);
        return (
          <button key={item.id} type="button" className="vmk vmf-news" data-testid="news-card" aria-expanded={on} onClick={() => setOpen(on ? null : item.id)}>
            <Icon name="bell" size={18} style={{ marginTop: 2, flexShrink: 0, color: '#c4a5ff' }} />
            <span className="t">
              <b>{tag}{Date.now() - date.getTime() < FRESH_MS ? ` · ${date.toLocaleDateString('ka-GE', { day: 'numeric', month: 'short' })}` : ''}</b>
              <p>{copy[`news_${item.id}`] ?? item.text}</p>
            </span>
            <Icon name={on ? 'chevronDown' : 'chevronRight'} size={16} style={{ marginTop: 3, flexShrink: 0, opacity: 0.5 }} />
          </button>
        );
      })}
    </>
  );
}
