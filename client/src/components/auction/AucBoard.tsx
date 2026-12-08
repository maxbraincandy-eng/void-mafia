import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { BigButton, Card, Shell } from '@/components/toko/derbyUi';
import { myId } from '@/store/aucStore';
import { useAuthStore } from '@/store/authStore';
import type { AucBoard, AucBoardRow } from '@/types/auc';
import { C } from './aucUi';

/**
 * მაფიის აუქციონი — the leaderboard: who wins most (all time and this month), and the last matches with their places.
 * Only matches between people count, and only for somebody with an account.
 */

type Tab = 'all' | 'season' | 'recent';
const MEDAL = ['🥇', '🥈', '🥉'];

function Row({ r, me }: { r: AucBoardRow; me: boolean }) {
  const rate = r.matches ? Math.round((r.wins / r.matches) * 100) : 0;
  return (
    <Card tone={me ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`auc-board-row-${r.rank}`}>
        <span className="font-display font-black" style={{ fontSize: r.rank <= 3 ? 22 : 15, width: 30, textAlign: 'center', color: r.rank <= 3 ? C.gold : C.mute }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{r.matches} მატჩი · {rate}% · აჯობა {r.beaten} გუნდს · დახარჯა {r.spent}₾</p>
        </div>
        <div className="flex flex-col items-center" style={{ minWidth: 40 }}>
          <span className="font-display font-black" style={{ fontSize: 22, lineHeight: 1, color: C.gold }}>{r.wins}</span>
          <span className="font-mono" style={{ fontSize: 9, color: C.mute }}>გამარჯვება</span>
        </div>
      </div>
    </Card>
  );
}

export function BoardScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('all');
  const [data, setData] = useState<Partial<Record<'all' | 'season', AucBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const meId = myId();
  const saved = !!useAuthStore(s => s.profile?.id);
  const scope = tab === 'season' ? 'season' : 'all';
  const board = data[scope] ?? data.all;

  useEffect(() => {
    let live = true;
    const load = () => emitWithAck<{ scope: string }, { ok: boolean; data?: AucBoard; error?: string }>('auc:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    void load();
    const iv = setInterval(() => { void load(); }, 20000);
    return () => { live = false; clearInterval(iv); };
  }, [scope]);

  const tabBtn = (t: Tab, text: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`auc-board-tab-${t}`} className="flex-1 font-display font-bold"
      style={{ height: 38, borderRadius: 12, fontSize: 12.5, color: tab === t ? '#1a1204' : C.ink, background: tab === t ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'transparent' }}>{text}</button>
  );

  return (
    <Shell title="ლიდერბორდი" sub={tab === 'season' ? `თვე ${board?.seasonKey ?? ''}` : tab === 'recent' ? 'ბოლო მატჩები' : 'ყველა დროის'} onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 8 }} data-testid="auc-board">
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
            {tabBtn('all', '🏆 ყველა დრო')}{tabBtn('season', '📅 ეს თვე')}{tabBtn('recent', '🕒 ბოლოები')}
          </div>
          {!saved && <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.gold, margin: 0 }}>სტუმრის შედეგი არ ინახება — შედი ანგარიშით და შენც მოხვდები სიაში.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{err}</p>}
          {tab !== 'recent' && board && (<>
            {board.rows.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ არავის უთამაშია. შეკრიბე მეგობრები და პირველები გახდით სიაში! 💰</p>}
            {board.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} />)}
            {board.me && (<><p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '2px 0' }}>· · ·</p><Row r={board.me} me /></>)}
          </>)}
          {tab === 'recent' && (data.all ?? data.season) && (<>
            {(data.all ?? data.season)!.recent.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ მატჩი არ არის დასრულებული.</p>}
            {(data.all ?? data.season)!.recent.map((m, i) => (
              <Card key={i} style={{ padding: '8px 10px' }}>
                <div data-testid={`auc-recent-${i}`}>
                  <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: C.gold }}>🏆 {m.winners.join(' & ')}</p>
                  {m.mode && <p className="font-mono" style={{ fontSize: 10.5, margin: '2px 0 0', color: C.mute }}>{m.mode}</p>}
                  {m.teams.map(t => <p key={t.captain} className="font-mono" style={{ fontSize: 11, margin: '3px 0 0', color: t.place === 1 ? C.ink : C.mute }}>{MEDAL[t.place - 1] ?? `${t.place}.`} {t.captain} — {t.members.map(x => x.name).join(', ')} · {t.spent}₾</p>)}
                  {m.dearest && <p className="font-mono" style={{ fontSize: 11, margin: '4px 0 0' }}>💸 ყველაზე ძვირი: {m.dearest.name} — {m.dearest.price}₾ ({m.dearest.captain})</p>}
                </div>
              </Card>
            ))}
          </>)}
          {!board && !err && tab !== 'recent' && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, padding: 20 }}>იტვირთება…</p>}
          <BigButton tone="ghost" onClick={onBack} small>უკან</BigButton>
        </div>
      </div>
    </Shell>
  );
}
