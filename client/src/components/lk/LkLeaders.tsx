import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { BigButton, Card, Shell } from '@/components/toko/derbyUi';
import { useAuthStore } from '@/store/authStore';
import type { LkBoard, LkBoardRow } from '@/types/lk';
import { C, ACCENT } from './lkUi';

/** ლუდო — the leaderboard: whoever finishes first most often is on top, then whoever takes second places, then fewer games. */

type Tab = 'all' | 'season' | 'recent';
const MEDAL = ['🥇', '🥈', '🥉'];
const COLOR_DOT: Record<string, string> = { red: '#ff4d5e', green: '#3ddc84', yellow: '#ffd24a', blue: '#4d9fff' };

function Row({ r, me }: { r: LkBoardRow; me: boolean }) {
  const rate = r.matches > 0 ? Math.round((r.wins / r.matches) * 100) : 0;
  return (
    <Card tone={me ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`lk-board-row-${r.rank}`}>
        <span className="font-display font-black" style={{ fontSize: 18, width: 30, textAlign: 'center', color: C.gold }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar pid={r.userId} name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{r.matches} თამაში · {rate}% მოგება · 🥈 {r.seconds} · 🎯 {r.captures}</p>
        </div>
        <div className="flex flex-col items-center" style={{ minWidth: 44 }}>
          <span className="font-display font-black" style={{ fontSize: 22, lineHeight: 1, color: C.gold }}>{r.wins}</span>
          <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>🥇 პირველი</span>
        </div>
      </div>
    </Card>
  );
}

export function LeadersScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('all');
  const [data, setData] = useState<Partial<Record<'all' | 'season', LkBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const meId = useAuthStore(s => s.profile?.id) ?? '';
  const scope = tab === 'season' ? 'season' : 'all';
  const board = data[scope] ?? data.all;
  useEffect(() => {
    let live = true;
    emitWithAck<{ scope: string }, { ok: boolean; data?: LkBoard; error?: string }>('lk:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    return () => { live = false; };
  }, [scope]);
  const tabBtn = (t: Tab, text: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`lk-board-tab-${t}`} className="flex-1 font-display font-bold"
      style={{ height: 44, borderRadius: 12, fontSize: 12.5, color: tab === t ? '#04210f' : C.ink, background: tab === t ? `linear-gradient(135deg,${ACCENT},#22c55e)` : 'transparent' }}>{text}</button>
  );
  return (
    <Shell title="ლიდერბორდი" sub="ლუდო · ვინ იგებს ყველაზე ხშირად" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 8 }} data-testid="lk-board">
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
            {tabBtn('all', '🏆 სულ')}{tabBtn('season', '📅 თვე')}{tabBtn('recent', '🕒 ბოლოები')}
          </div>
          <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>რეიტინგი: ყველაზე მეტი 🥇 პირველი ადგილი → მეტი 🥈 → ნაკლები თამაში. ითვლება თამაშები ორ ან მეტ ადამიანთან.</p>
          {!meId && <p className="font-mono text-center" style={{ fontSize: 12, color: C.gold, margin: 0 }}>სტუმრის შედეგი არ ინახება — შედი ანგარიშით.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{err}</p>}
          {!board && !err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, padding: 20 }}>იტვირთება…</p>}
          {board && (tab === 'all' || tab === 'season') && (<>
            {board.rows.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ არავის უთამაშია. გახდი პირველი! 🎲</p>}
            {board.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} />)}
            {board.me && (<><p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '2px 0' }}>· · ·</p><Row r={board.me} me /></>)}
          </>)}
          {board && tab === 'recent' && (<>
            {board.recent.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ თამაში არ დასრულებულა.</p>}
            {board.recent.map((m, i) => (
              <Card key={i} style={{ padding: '8px 10px' }}>
                <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: C.gold }}>🏆 {m.winners.join(' & ')}</p>
                {m.rows.map(r => <p key={r.name} className="font-mono" style={{ fontSize: 12, margin: '3px 0 0', color: r.place === 1 ? C.ink : C.mute }}>{MEDAL[r.place - 1] ?? `${r.place}.`} <span style={{ color: COLOR_DOT[r.color] ?? C.mute }}>●</span> {r.name} · 🎯 {r.captures}</p>)}
              </Card>
            ))}
          </>)}
          <BigButton tone="ghost" onClick={onBack} small>უკან</BigButton>
        </div>
      </div>
    </Shell>
  );
}
