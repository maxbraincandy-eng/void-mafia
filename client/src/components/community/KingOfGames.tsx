import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import { ProfileGifts } from '@/components/gifts/ProfileGifts';

/** 👑 თამაშების მეფე — one monthly ranking across every table game (points: server/src/services/kingStats.ts). */

interface KingRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; points: number; games: number; wins: number; byGame: Record<string, number> }
interface KingBoard { rows: KingRow[]; me: KingRow | null; seasonKey: string; daysLeft: number; prizes: number[]; cap: number }
type Res = { ok: boolean; data?: KingBoard; error?: string };

import { MFN_VISIBLE } from '@/lib/featureFlags';
const GAME_NAME: Record<string, string> = { lk: 'ლუდო', trust: 'ნდობა', bnk: 'ბუნკერი', one: 'აზაზელი', gsp: 'ჭორიანი სოფელი', mfn: 'მაფიის ღამე', auc: 'აუქციონი', gal: 'გალერეა', tel: 'ტელეფონი', guess: 'გამოიცანი', bx: 'Ballistix', vor: 'ვოროვსკოი' };
const MEDAL = ['🥇', '🥈', '🥉'];
const GOLD = '#ffd24a';

function Row({ r, me, onPick }: { r: KingRow; me: boolean; onPick: (r: KingRow) => void }) {
  const chips = r.rank <= 3 ? Object.entries(r.byGame).filter(([g]) => MFN_VISIBLE || g !== 'mfn').sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  return (
    <div data-testid={`king-row-${r.rank}`} role="button" tabIndex={0} onClick={() => onPick(r)} onKeyDown={e => { if (e.key === 'Enter') onPick(r); }} className="rounded-xl active:scale-[0.99] transition-transform" style={{ flexShrink: 0, cursor: 'pointer', padding: '8px 10px', background: me ? 'rgba(255,210,74,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${me ? 'rgba(255,210,74,0.5)' : 'rgba(255,255,255,0.08)'}` }}>
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" style={{ fontSize: 18, width: 30, textAlign: 'center', color: GOLD }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate text-white" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono text-white/45" style={{ fontSize: 10.5, margin: 0 }}>{r.games} თამაში · 🥇 {r.wins}</p>
        </div>
        <div className="flex flex-col items-center" style={{ minWidth: 48 }}>
          <span className="font-display font-black" style={{ fontSize: 20, lineHeight: 1, color: GOLD }}>{r.points}</span>
          <span className="font-mono text-white/40" style={{ fontSize: 9 }}>ქულა</span>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6, paddingLeft: 40 }}>
          {chips.map(([g, p]) => <span key={g} className="font-mono" style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}>{GAME_NAME[g] ?? g} · {p}</span>)}
        </div>
      )}
    </div>
  );
}

function KingModal({ onClose }: { onClose: () => void }) {
  const [scope, setScope] = useState<'season' | 'all'>('season');
  const [data, setData] = useState<Partial<Record<'season' | 'all', KingBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<KingRow | null>(null);
  const meId = useAuthStore(s => s.profile?.id) ?? '';
  const board = data[scope];
  useEffect(() => {
    let live = true;
    emitWithAck<{ scope: string }, Res>('king:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); if (scope === 'season') meCache = { at: Date.now(), me: r.data.me }; } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    return () => { live = false; };
  }, [scope]);
  const tab = (s: 'season' | 'all', text: string) => (
    <button key={s} onClick={() => setScope(s)} aria-pressed={scope === s} data-testid={`king-tab-${s}`} className="flex-1 font-display font-bold"
      style={{ height: 36, borderRadius: 12, fontSize: 12, color: scope === s ? '#2a1d00' : '#fff', background: scope === s ? `linear-gradient(135deg,${GOLD},#f59e0b)` : 'transparent' }}>{text}</button>
  );
  return createPortal(
    <div className="fixed inset-0 flex items-end sm:items-center justify-center" style={{ zIndex: 9000, background: 'rgba(0,0,0,0.7)' }} onClick={onClose} data-testid="king-modal">
      <div className="w-full flex flex-col" onClick={e => e.stopPropagation()} style={{ maxWidth: 460, maxHeight: '88vh', background: '#0c0a18', border: '1px solid rgba(255,210,74,0.3)', borderRadius: 20 }}>
        <div className="flex items-center justify-between" style={{ padding: '14px 16px 6px' }}>
          <div>
            <p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: GOLD }}>👑 თამაშების მეფე</p>
            <p className="font-mono text-white/50" style={{ fontSize: 10.5, margin: 0 }}>ყველა სუფრის თამაშის ერთი რეიტინგი</p>
          </div>
          <button onClick={onClose} aria-label="დახურვა" className="text-white/60 text-lg" style={{ width: 36, height: 36 }}>✕</button>
        </div>
        <div className="overflow-y-auto flex flex-col" style={{ padding: '4px 16px 18px', gap: 8 }}>
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)' }}>{tab('season', '📅 სეზონი')}{tab('all', '🏆 სულ')}</div>
          {board && scope === 'season' && (
            <p className="font-mono text-center" data-testid="king-countdown" style={{ fontSize: 12, margin: 0, color: GOLD }}>სეზონი მთავრდება {board.daysLeft} დღეში · 🥇 {board.prizes[0]} · 🥈 {board.prizes[1]} · 🥉 {board.prizes[2]} მონეტა</p>
          )}
          <p className="font-mono text-center text-white/40" style={{ fontSize: 10, margin: 0 }}>მონაწილეობა +2, ადგილი +10/6/4, გუნდურში მოგება +10. დღეში მაქს. {board?.cap ?? 800} ქულა.</p>
          {!meId && <p className="font-mono text-center" style={{ fontSize: 11.5, color: GOLD, margin: 0 }}>სტუმრის ქულები არ ინახება — შედი ანგარიშით.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: '#ff6b85', margin: 0 }}>{err}</p>}
          {!board && !err && <p className="font-mono text-center text-white/40" style={{ fontSize: 12, padding: 20 }}>იტვირთება…</p>}
          {board && board.rows.length === 0 && <p className="font-mono text-center text-white/45" style={{ fontSize: 12.5, padding: '24px 0' }}>ჯერ ქულები არავის აქვს. ითამაშე და გახდი მეფე! 👑</p>}
          {board?.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} onPick={setPicked} />)}
          {board?.me && (<><p className="font-mono text-center text-white/40" style={{ fontSize: 11, margin: '2px 0' }}>· · ·</p><Row r={board.me} me onPick={setPicked} /></>)}
        </div>
      </div>
      {picked && (
        <div className="fixed inset-0 flex items-end justify-center" style={{ zIndex: 9100, background: 'rgba(0,0,0,0.6)' }} onClick={e => { e.stopPropagation(); setPicked(null); }} data-testid="king-player-sheet">
          <div className="w-full flex flex-col" onClick={e => e.stopPropagation()} style={{ maxWidth: 460, maxHeight: '82vh', background: '#0c0a18', border: '1px solid rgba(255,210,74,0.3)', borderBottom: 'none', borderRadius: '20px 20px 0 0' }}>
            <div className="flex items-center" style={{ gap: 10, padding: '14px 14px 10px' }}>
              <PlayerAvatar name={picked.username} avatar={picked.avatar} avatarUrl={picked.avatarUrl} frame={null} size={44} />
              <div className="flex-1 min-w-0">
                <p className="font-display font-black text-white truncate" style={{ fontSize: 16, margin: 0 }}>{picked.username}</p>
                <p className="font-mono text-white/45" style={{ fontSize: 11, margin: 0 }}>#{picked.rank} · {picked.points} ქულა · {picked.games} თამაში</p>
              </div>
              <button onClick={() => setPicked(null)} aria-label="დახურვა" className="text-white/60 text-lg" style={{ width: 36, height: 36 }}>✕</button>
            </div>
            <div className="flex flex-col" style={{ gap: 8, padding: '0 14px 10px' }}>
              <button type="button" data-testid="king-open-profile" onClick={() => { useSocialStore.getState().openProfile(picked.userId); setPicked(null); onClose(); }} className="w-full h-11 rounded-2xl font-display font-bold text-[14px] text-white active:scale-[0.98]" style={{ background: 'rgba(77,159,255,0.16)', border: '1px solid rgba(77,159,255,0.4)' }}>👤 პროფილის გახსნა</button>
            </div>
            <div className="overflow-y-auto" style={{ padding: '0 14px 18px' }}>
              <ProfileGifts variant="menu" target={{ id: picked.userId, name: picked.username, avatar: picked.avatar, avatarUrl: picked.avatarUrl }} onBeforeSend={() => { setPicked(null); onClose(); }} />
            </div>
          </div>
        </div>
      )}
    </div>, document.body);
}

/** My row of the season board, cached for a minute so the slim hub row can show "ჩემი ადგილი" without a request per visit. */
let meCache: { at: number; me: KingRow | null } | null = null;

export function KingOfGamesCard() {
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<KingRow | null>(meCache?.me ?? null);
  useEffect(() => {
    if (meCache && Date.now() - meCache.at < 60_000) return;
    let live = true;
    emitWithAck<{ scope: string }, Res>('king:board', { scope: 'season' })
      .then(r => { if (r?.ok && r.data) { meCache = { at: Date.now(), me: r.data.me }; if (live) setMe(r.data.me); } })
      .catch(() => { /* a nicety */ });
    return () => { live = false; };
  }, [open]);
  return (
    <>
      <button onClick={() => setOpen(true)} data-testid="king-card" className="w-full min-w-0 flex items-center rounded-2xl text-left active:scale-[0.98] transition-transform"
        style={{ height: 56, gap: 12, padding: '0 14px', background: 'linear-gradient(110deg, rgba(255,210,74,0.2), rgba(124,58,237,0.14))', border: '1px solid rgba(255,210,74,0.42)' }}>
        <span aria-hidden style={{ fontSize: 24, lineHeight: 1 }}>👑</span>
        <span className="flex-1 min-w-0">
          <span className="block font-display font-black text-white truncate" style={{ fontSize: 14, lineHeight: 1.2 }}>თამაშების მეფე</span>
          <span className="block font-mono truncate" style={{ fontSize: 10.5, lineHeight: 1.3, color: me ? GOLD : 'rgba(255,255,255,0.55)' }}>
            {me ? `ჩემი ადგილი #${me.rank} · ${me.points} ქულა` : 'თვიური რეიტინგი · 1000 მონეტა'}
          </span>
        </span>
        <span aria-hidden style={{ color: 'rgba(255,210,74,0.7)', fontSize: 20, lineHeight: 1 }}>›</span>
      </button>
      {open && <KingModal onClose={() => setOpen(false)} />}
    </>
  );
}
