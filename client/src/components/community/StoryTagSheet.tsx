/** Who is in the story: a list to browse (my people first, then everyone) and a search over every player. */
import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useT } from '@/store/langStore';
import { Icon } from '@/components/ui/kit/icons';
import type { Res } from '@/types/index';

export interface TagPerson { id: string; username: string }
interface Hit extends TagPerson { avatar: string; avatarUrl: string | null; publicId: number | null; relation: 'self' | 'following' | 'follower' | 'none' }
type Page = { people: Hit[]; hasMore: boolean };
export const MAX_TAGS = 10;

export function StoryTagSheet({ tags, onToggle, onClose }: { tags: TagPerson[]; onToggle: (p: TagPerson) => void; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Hit[] | null>(null); // null: nothing has come yet
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async (query: string, offset: number) => {
    const mine = ++seq.current;
    setBusy(true); setFailed(false);
    try {
      const r = await emitWithAck<{ q: string; offset: number }, Res<Page>>('community:player_search', { q: query, offset });
      if (mine !== seq.current) return; // an older answer never overwrites a newer one
      if (!r.ok) throw new Error(r.error);
      const page = r.data!;
      setPeople(prev => (offset ? [...(prev ?? []), ...page.people.filter(p => !prev?.some(x => x.id === p.id))] : page.people));
      setHasMore(page.hasMore);
    } catch {
      if (mine !== seq.current) return;
      setFailed(true);
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    const term = q.trim();
    seq.current++; // whatever is on the way is for the old words
    setPeople(null); setHasMore(false); setFailed(false);
    const timer = window.setTimeout(() => void load(term, 0), term ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [q, load]);

  const more = () => { if (!busy && hasMore && people) void load(q.trim(), people.length); };
  const full = tags.length >= MAX_TAGS;
  const note = (p: Hit) => (p.relation === 'self' ? t.stories.you : p.relation === 'following' ? t.stories.following : p.relation === 'follower' ? t.stories.followsYou : '');

  return (
    <div className="st-sheet" data-testid="story-tag-sheet" role="dialog" aria-label={t.stories.tagBtn}>
      <div className="st-sheet-head">
        <b>{t.stories.tagBtn}{tags.length > 0 ? ` · ${tags.length}/${MAX_TAGS}` : ''}</b>
        <button type="button" className="st-done" data-testid="story-tag-done" onClick={onClose}>{t.stories.done}</button>
      </div>
      <label className="st-search">
        <Icon name="search" size={18} />
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={40} placeholder={t.stories.searchPlaceholder} aria-label={t.stories.searchPlaceholder}
          data-testid="story-tag-search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search" />
        {q && <button type="button" onClick={() => setQ('')} aria-label={t.stories.remove}><Icon name="close" size={16} /></button>}
      </label>
      {full && <p className="st-note">{t.stories.tagLimit}</p>}
      <div className="st-list" onScroll={e => { const el = e.currentTarget; if (el.scrollHeight - el.scrollTop - el.clientHeight < 160 && !failed) more(); }}>
        {people?.map(p => {
          const on = tags.some(x => x.id === p.id);
          return (
            <button type="button" key={p.id} className="st-person" data-testid="story-tag-row" aria-pressed={on} disabled={!on && full}
              onClick={() => onToggle({ id: p.id, username: p.username })}>
              <OwnerRinged pid={p.id} src={p.avatarUrl}>
              <span className="st-face">{p.avatarUrl ? <img src={p.avatarUrl} alt="" loading="lazy" decoding="async" /> : p.avatar}</span>
              </OwnerRinged>
              <span className="st-who">
                <b>{p.username}</b>
                <small>{[note(p), p.publicId != null ? `#${p.publicId}` : ''].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="st-check">{on && <Icon name="check" size={16} weight={2.4} />}</span>
            </button>
          );
        })}
        {!failed && people === null && <p className="st-note">…</p>}
        {!failed && !busy && people?.length === 0 && <p className="st-note" data-testid="story-tag-none">{t.stories.notFound}</p>}
        {failed && <button type="button" className="st-more" onClick={() => void load(q.trim(), people?.length ?? 0)}>{t.stories.loadFailed}</button>}
        {!failed && hasMore && <button type="button" className="st-more" data-testid="story-tag-more" onClick={more}>{busy ? '…' : t.stories.loadMore}</button>}
      </div>
    </div>
  );
}
