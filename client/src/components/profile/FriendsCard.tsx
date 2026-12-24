import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/ui/kit';
import { FriendsPanel } from '@/components/ui/FriendsPanel';
import { emitWithAck } from '@/lib/socket';
import { useGameStore } from '@/store/gameStore';
import { useSocialStore } from '@/store/socialStore';
import type { Friend, Res } from '@/types/index';

interface Suggestion { profileId: string; username: string; avatar: string; avatarUrl: string | null; level: number; mutualCount: number; playedTogether: number }

export const isOnlineFriend = (f: Friend): boolean => f.isOnline || (!!f.playerStatus && f.playerStatus !== 'offline');

function Face({ pid, avatar, avatarUrl, size = 44, online }: { pid?: string | null; avatar: string; avatarUrl?: string | null; size?: number; online?: boolean }) {
  return (
    <span style={{ position: 'relative', flexShrink: 0 }}>
      <OwnerRinged pid={pid} src={avatarUrl}>
      <span className="pf-av" style={{ width: size, height: size, fontSize: size * 0.48 }}>{avatarUrl ? <img src={avatarUrl} alt="" /> : avatar}</span>
      </OwnerRinged>
      {online && <span aria-label="ონლაინ" style={{ position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 99, background: 'var(--vm-success, #34e0a1)', border: '2px solid var(--vm-bg-page, #0a0520)' }} />}
    </span>
  );
}

export const suggestionReason = (s: { mutualCount: number; playedTogether: number }): string =>
  [s.mutualCount > 0 ? `${s.mutualCount} საერთო მეგობარი` : '', s.playedTogether > 0 ? `ერთად ითამაშეთ ${s.playedTogether}-ჯერ` : ''].filter(Boolean).join(' · ');

/** Friends at a glance: who is online, requests to answer, and two windows — all friends, and people to add. */
export function FriendsCard({ onCount }: { onCount?: (n: number) => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [sent, setSent] = useState<Record<string, 'busy' | 'sent' | 'error'>>({});
  const [window_, setWindow] = useState<'friends' | 'suggestions' | null>(null);
  const requests = useGameStore(s => s.pendingFriendRequests);
  const openProfile = useSocialStore(s => s.openProfile);

  const load = useCallback(() => {
    emitWithAck<void, Res<Friend[]>>('friend:list').then(r => { if (r.ok) { setFriends(r.data ?? []); onCount?.(r.data?.length ?? 0); } }).catch(() => setFriends(f => f ?? []));
  }, [onCount]);
  const loadSuggestions = useCallback(() => {
    emitWithAck<void, Res<Suggestion[]>>('friend:suggestions').then(r => setSuggestions(r.ok ? r.data ?? [] : [])).catch(() => setSuggestions([]));
  }, []);
  useEffect(() => { load(); loadSuggestions(); }, [load, loadSuggestions]);

  const answer = async (fromId: string, accept: boolean) => {
    await emitWithAck<{ fromProfileId: string }, Res<null>>(accept ? 'friend:accept' : 'friend:decline', { fromProfileId: fromId });
    useGameStore.setState(s => ({ pendingFriendRequests: s.pendingFriendRequests.filter(r => r.fromId !== fromId) }));
    load(); loadSuggestions();
  };
  const add = async (id: string) => {
    setSent(s => ({ ...s, [id]: 'busy' }));
    const r = await emitWithAck<{ toProfileId: string }, Res<null>>('friend:request', { toProfileId: id }).catch(() => ({ ok: false }));
    setSent(s => ({ ...s, [id]: r.ok ? 'sent' : 'error' }));
  };
  const close = () => { setWindow(null); load(); loadSuggestions(); };

  const sorted = [...(friends ?? [])].sort((a, b) => Number(isOnlineFriend(b)) - Number(isOnlineFriend(a)));
  const online = sorted.filter(isOnlineFriend).length;

  return (
    <section className="pf-card" data-testid="pf-friends">
      <div className="pf-h">
        <span><span className="pf-t">მეგობრები{friends ? ` · ${friends.length}` : ''}</span><span className="pf-s">{online > 0 ? `${online} ონლაინ` : friends?.length ? 'ახლა ონლაინ არავინაა' : ' '}</span></span>
        <button type="button" className="pf-btn" data-testid="pf-friends-all" style={{ minHeight: 44 }} onClick={() => setWindow('friends')}>ყველა</button>
      </div>

      {requests.slice(0, 2).map(r => (
        <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }} data-testid="pf-request">
          <Face pid={r.fromId} avatar={r.fromAvatar} avatarUrl={r.fromAvatarUrl ?? null} size={40} />
          <span className="pf-grow"><span className="pf-t" style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.fromUsername}</span><span className="pf-s">მოთხოვნა</span></span>
          <button type="button" className="pf-btn" data-v="accent" style={{ minHeight: 44 }} onClick={() => answer(r.fromId, true)}>მიღება</button>
          <button type="button" className="pf-ibtn" aria-label="უარყოფა" onClick={() => answer(r.fromId, false)}>✕</button>
        </div>
      ))}
      {requests.length > 2 && <button type="button" className="pf-btn" style={{ width: '100%', marginBottom: 8 }} onClick={() => setWindow('friends')}>კიდევ {requests.length - 2} მოთხოვნა</button>}

      {sorted.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4, marginBottom: 12 }}>
          {sorted.slice(0, 5).map(f => (
            <button key={f.profileId} type="button" className="pf-press" onClick={() => openProfile(f.profileId)} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <Face pid={f.profileId} avatar={f.avatar} avatarUrl={f.avatarUrl} size={46} online={isOnlineFriend(f)} />
              <span className="pf-s" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>{f.username}</span>
            </button>
          ))}
        </div>
      )}

      <button type="button" className="pf-btn" data-v="accent" data-testid="pf-suggest" style={{ width: '100%' }} onClick={() => setWindow('suggestions')}>
        იპოვე ახალი მეგობრები{suggestions?.length ? <span className="vmk vmk-badge">{suggestions.length}</span> : null}
      </button>

      <Modal open={window_ === 'friends'} onClose={close} title="მეგობრები" testId="pf-friends-modal" size="md">
        <div className="pf" style={{ paddingBottom: 12 }}><FriendsPanel onLeave={close} /></div>
      </Modal>

      <Modal open={window_ === 'suggestions'} onClose={close} title="ვის იცნობ?" subtitle="ნაცნობი ხალხი" testId="pf-suggest-modal" size="md">
        <div className="pf" style={{ paddingBottom: 12 }}>
          {suggestions === null && <p className="pf-s" style={{ textAlign: 'center', padding: 20 }}>იტვირთება…</p>}
          {suggestions?.length === 0 && (
            <div style={{ textAlign: 'center', padding: '24px 8px' }}>
              <p style={{ fontSize: 34 }}>🫂</p>
              <p className="pf-t">შემოთავაზებები ჯერ არ არის</p>
              <p className="pf-s">ითამაშე ან დაამატე მეგობარი კოდით — აქ გამოჩნდებიან ნაცნობები.</p>
              <button type="button" className="pf-btn" style={{ marginTop: 12 }} onClick={() => setWindow('friends')}>კოდით დამატება</button>
            </div>
          )}
          {suggestions?.map(s => (
            <div key={s.profileId} data-testid="pf-suggestion" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--vm-hairline, rgba(255,255,255,.07))' }}>
              <button type="button" onClick={() => { close(); openProfile(s.profileId); }} style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, textAlign: 'left', minHeight: 48 }}>
                <Face pid={s.profileId} avatar={s.avatar} avatarUrl={s.avatarUrl} />
                <span className="pf-grow">
                  <span className="pf-t" style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.username}</span>
                  <span className="pf-s">{suggestionReason(s)}</span>
                  <span className="pf-s">ლეველი {s.level}</span>
                </span>
              </button>
              <button type="button" className="pf-btn" data-v="accent" style={{ minHeight: 44, minWidth: 44, flexShrink: 0, padding: '0 12px', fontSize: 13 }} aria-label="მეგობრად დამატება" disabled={sent[s.profileId] === 'busy' || sent[s.profileId] === 'sent'} onClick={() => add(s.profileId)}>
                {sent[s.profileId] === 'sent' ? <>✓<span className="pf-wide">&nbsp;გაგზავნილია</span></> : sent[s.profileId] === 'error' ? 'ხელახლა' : <>+<span className="pf-wide">&nbsp;დამატება</span></>}
              </button>
            </div>
          ))}
        </div>
      </Modal>
    </section>
  );
}
