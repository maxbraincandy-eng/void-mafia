/** Their Voidgram: followers, following, follow, and what they have posted. */
import { lazyRetry } from '@/lib/chunk';
import { OwnerRinged } from '@/components/ui/OwnerRing';
import { Suspense, useEffect, useState } from 'react';
import { Modal } from '@/components/ui/kit';
import { VideoPoster } from '@/components/community/VideoEmbed';
import { parseVideoLink } from '@/lib/videoLink';
import { emitWithAck } from '@/lib/socket';
import { useT } from '@/store/langStore';
import type { CommunityPostV2, CommunityProfileV2, Res } from '@/types/index';
import { fmt } from '../logic';

// The post card and the full-screen post are the Voidgram page's own (likes, comments and polls included).
const PostTextCard = lazyRetry(() => import('@/components/community/CommunityProfilePage').then(m => ({ default: m.PostTextCard })));
const PostLightbox = lazyRetry(() => import('@/components/community/CommunityProfilePage').then(m => ({ default: m.PostLightbox })));

type Shelf = 'photos' | 'videos' | 'posts';
export type FollowMode = 'followers' | 'following';

export function FollowList({ profileId, mode, onClose, onPick, layer }: { profileId: string; mode: FollowMode | null; onClose: () => void; onPick: (id: string) => void; layer: number }) {
  const [list, setList] = useState<CommunityProfileV2[] | null>(null);
  useEffect(() => {
    if (!mode) return;
    let alive = true;
    setList(null);
    emitWithAck<{ profileId: string }, Res<CommunityProfileV2[]>>(mode === 'followers' ? 'community:followers_list' : 'community:following_list', { profileId })
      .then(r => { if (alive) setList(r.ok ? r.data : []); }).catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, [profileId, mode]);
  return (
    <Modal open={!!mode} onClose={onClose} title={mode === 'following' ? 'გამოწერილი' : 'გამომწერები'} testId="pl-follows" layer={layer}>
      <div className="pf pl-font" style={{ paddingBottom: 12 }}>
        {list === null && <p className="pf-s" style={{ textAlign: 'center', padding: 16 }}>იტვირთება…</p>}
        {list?.length === 0 && <p className="pf-s" style={{ textAlign: 'center', padding: 16 }}>სია ცარიელია ან დამალულია.</p>}
        {list?.map(u => (
          <button key={u.id} type="button" onClick={() => onPick(u.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 52, textAlign: 'left' }}>
            <OwnerRinged pid={u.id} src={u.avatarUrl}>
            <span className="pf-av" style={{ width: 40, height: 40, flexShrink: 0, fontSize: 19 }}>{u.avatarUrl ? <img src={u.avatarUrl} alt="" /> : u.avatar}</span>
            </OwnerRinged>
            <span className="pf-grow"><span className="pf-t" style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.username}</span><span className="pf-s">ლეველი {u.level}{u.clanTag ? ` · [${u.clanTag}]` : ''}</span></span>
            <span className="pf-chev" aria-hidden>›</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function Voidgram({ v2, posts, canFollow, followBusy, onFollow, onList, onPost }: {
  v2: CommunityProfileV2; posts: CommunityPostV2[]; canFollow: boolean; followBusy: boolean;
  onFollow: () => void; onList: (m: FollowMode) => void; onPost: (p: CommunityPostV2) => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<Shelf | null>(null);
  const [more, setMore] = useState(false);
  const shelves: Array<{ id: Shelf; label: string; items: CommunityPostV2[] }> = ([
    { id: 'photos' as const, label: 'ფოტო', items: posts.filter(p => (p.imageUrl || p.gifUrl) && !p.videoUrl) },
    { id: 'videos' as const, label: 'ვიდეო', items: posts.filter(p => p.videoUrl) },
    { id: 'posts' as const, label: 'ტექსტი', items: posts.filter(p => !p.imageUrl && !p.gifUrl && !p.videoUrl) },
  ]).filter(s => s.items.length > 0);
  const shelf = shelves.find(s => s.id === picked) ?? shelves[0];
  const counts = v2.followersCount + v2.followingCount + v2.postsCount > 0;
  if (!counts && !canFollow && !shelf) return null;
  const num = (value: number, label: string, onClick?: () => void) => (
    <button type="button" className="pl-num" disabled={!onClick} onClick={onClick} style={{ minHeight: 44 }}><b>{fmt(value)}</b><span>{label}</span></button>
  );
  return (
    <section className="pl-card" data-testid="pl-voidgram">
      <h3 className="pl-h">ვოიდგრამი</h3>
      {counts && (
        <div className="pl-grid" style={{ marginTop: 0, marginBottom: canFollow ? 12 : 0 }}>
          {v2.followersCount > 0 && num(v2.followersCount, 'გამომწერი', () => onList('followers'))}
          {v2.followingCount > 0 && num(v2.followingCount, 'გამოწერილი', () => onList('following'))}
          {v2.postsCount > 0 && num(v2.postsCount, 'პოსტი')}
        </div>
      )}
      {canFollow && (
        <button type="button" className="pl-btn" data-v={v2.isFollowedByMe ? undefined : 'accent'} data-testid="pl-follow" disabled={followBusy} onClick={onFollow}>
          {v2.isFollowedByMe ? '✓ გამოწერილია' : '+ გამოწერა'}
        </button>
      )}
      {shelf && (
        <>
          {shelves.length > 1 && (
            <div className="pl-tabs">
              {shelves.map(s => <button key={s.id} type="button" aria-pressed={s.id === shelf.id} onClick={() => { setPicked(s.id); setMore(false); }}>{s.label} · {s.items.length}</button>)}
            </div>
          )}
          <div style={{ marginTop: shelves.length > 1 ? 0 : 12 }}>
            {shelf.id === 'posts' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Suspense fallback={<div className="pl-skel" style={{ height: 80 }} />}>
                  {(more ? shelf.items : shelf.items.slice(0, 3)).map(p => <PostTextCard key={p.id} post={p} readMoreLabel={t.community.profile.readMore} onExpand={() => onPost(p)} />)}
                </Suspense>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 3, borderRadius: 14, overflow: 'hidden' }}>
                {(more ? shelf.items : shelf.items.slice(0, 9)).map(p => {
                  const video = p.videoUrl ? parseVideoLink(p.videoUrl) : null;
                  return (
                    <button key={p.id} type="button" aria-label="პოსტის გახსნა" onClick={() => onPost(p)} style={{ position: 'relative', aspectRatio: '1 / 1', overflow: 'hidden', background: '#0d0a1a' }}>
                      {video ? <VideoPoster link={video} /> : <img src={(p.imageUrl ?? p.gifUrl)!} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {shelf.items.length > (shelf.id === 'posts' ? 3 : 9) && <button type="button" className="pl-btn" style={{ marginTop: 10 }} onClick={() => setMore(m => !m)}>{more ? 'ნაკლები' : 'მეტის ნახვა'}</button>}
        </>
      )}
    </section>
  );
}

export function PostViewer({ post, onClose }: { post: CommunityPostV2 | null; onClose: () => void }) {
  return post ? <Suspense fallback={null}><PostLightbox post={post} onClose={onClose} isLoggedIn /></Suspense> : null;
}
