import { useEffect, useRef, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { haptic } from '@/lib/haptics';
import { pickableContacts, type Contact } from '@/lib/giftLogic';
import { useAuthStore } from '@/store/authStore';
import { useGiftStore } from '@/store/giftStore';
import type { Res } from '@/types/index';
import { MiniAvatar } from './GiftArt';

const SEARCH_DELAY_MS = 280;

function PersonRow({ c, onPick }: { c: Contact; onPick: (c: Contact) => void }) {
  return (
    <button onClick={() => onPick(c)} data-testid="gift-person"
      className="w-full flex items-center gap-3 px-3 h-[58px] rounded-2xl text-left active:scale-[0.985] transition-transform"
      style={{ background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <MiniAvatar pid={c.id} avatar={c.avatar} avatarUrl={c.avatarUrl} size={40} />
      <span className="flex-1 min-w-0 font-display font-bold text-[14.5px] text-white truncate">{c.username}</span>
      <span className="flex items-center gap-1 px-2.5 h-8 rounded-full font-display font-bold text-[12px] flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, rgba(255,79,208,0.22), rgba(255,154,60,0.22))', border: '1px solid rgba(255,120,180,0.4)', color: '#ffb3dc' }}>
        🎁 აირჩიე
      </span>
    </button>
  );
}

/**
 * "🎁 გაგზავნა": pick who the gift is for — from "my people" (friends, chats, recent games, earlier gifts) or by
 * searching a name — then the market opens with that person already chosen.
 */
export function GiftSendTab() {
  const selfId = useAuthStore(s => s.profile?.id);
  const contacts = useGiftStore(s => s.contacts);
  const loaded = useGiftStore(s => s.contactsLoaded);
  const loadContacts = useGiftStore(s => s.loadContacts);
  const openMarket = useGiftStore(s => s.openMarket);

  const [q, setQ] = useState('');
  const [results, setResults] = useState<Contact[] | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => { void loadContacts(); }, [loadContacts]);

  // Debounced search; a slower, older answer never overwrites a newer one.
  useEffect(() => {
    const term = q.trim();
    if (!term) { setResults(null); setBusy(false); return; }
    setBusy(true);
    const mine = ++seq.current;
    const t = window.setTimeout(async () => {
      try {
        const r = await emitWithAck<{ q: string }, Res<Contact[]>>('community:mention_search', { q: term });
        if (mine !== seq.current) return;
        setResults(r.ok ? pickableContacts(r.data, selfId) : []);
      } catch { if (mine === seq.current) setResults([]); }
      if (mine === seq.current) setBusy(false);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [q, selfId]);

  const pick = (c: Contact) => {
    haptic('selection');
    openMarket({ id: c.id, name: c.username, avatar: c.avatar, avatarUrl: c.avatarUrl });
  };

  const people = pickableContacts(contacts, selfId);
  const searching = q.trim().length > 0;

  return (
    <div data-testid="gift-send-tab">
      <div className="relative mb-3">
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] opacity-60" aria-hidden>🔎</span>
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={40} placeholder="მოძებნე სახელით" aria-label="მოძებნე მოთამაშე სახელით"
          data-testid="gift-search" autoComplete="off" autoCapitalize="off"
          className="w-full h-12 rounded-2xl pl-10 pr-10 text-[16px] text-white placeholder-white/35 outline-none focus:border-[rgba(255,120,180,0.6)]"
          style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)' }} />
        {q && (
          <button onClick={() => setQ('')} aria-label="გასუფთავება"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-white/50 active:scale-90">✕</button>
        )}
      </div>

      {searching ? (
        <div className="space-y-2" data-testid="gift-search-results">
          {busy && results == null && <p className="py-8 text-center font-mono text-[12px] text-white/35">ვეძებ…</p>}
          {results?.map(c => <PersonRow key={c.id} c={c} onPick={pick} />)}
          {!busy && results?.length === 0 && (
            <div className="py-10 text-center">
              <div className="text-4xl opacity-50 mb-1.5">🕵️</div>
              <p className="font-display font-bold text-[14px] text-white/75">ვერავინ ვიპოვე</p>
              <p className="font-mono text-[12px] text-white/40 mt-1">სცადე სახელის სხვა ნაწილი</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="font-mono text-[11px] tracking-[0.1em] text-white/45 mb-2 px-1">ჩემი ხალხი</p>
          {!loaded ? <p className="py-10 text-center font-mono text-[12px] text-white/35">იტვირთება…</p>
            : people.length === 0 ? (
              <div className="py-10 text-center" data-testid="gift-people-empty">
                <div className="text-4xl opacity-50 mb-1.5">👥</div>
                <p className="font-display font-bold text-[14px] text-white/75">ჯერ არავინ გაქვს სიაში</p>
                <p className="font-mono text-[12px] text-white/40 mt-1">ითამაშე, დაამატე მეგობრები ან მოძებნე სახელით ზემოთ</p>
              </div>
            ) : <div className="space-y-2">{people.map(c => <PersonRow key={c.id} c={c} onPick={pick} />)}</div>}
        </>
      )}
    </div>
  );
}
