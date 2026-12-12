import { useEffect, useState } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { BigButton, Card, Shell } from '@/components/toko/derbyUi';
import { myId } from '@/store/telStore';
import { useAuthStore } from '@/store/authStore';
import type { TelBoard, TelBoardRow } from '@/types/tel';
import { C } from './telUi';
import { StrokeView } from '../gallery/StrokeView';

/**
 * გალერეა — who wins most (all time and this month) and the hall of fame: the drawings that won a round, as pictures.
 * Only matches of four or more people count, and only for somebody with an account.
 */

type Tab = 'all' | 'season' | 'fame';
const MEDAL = ['🥇', '🥈', '🥉'];

function Row({ r, me }: { r: TelBoardRow; me: boolean }) {
  const rate = r.matches ? Math.round((r.wins / r.matches) * 100) : 0;
  return (
    <Card tone={me ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`tel-board-row-${r.rank}`}>
        <span className="font-display font-black" style={{ fontSize: r.rank <= 3 ? 22 : 15, width: 30, textAlign: 'center', color: r.rank <= 3 ? C.gold : C.mute }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{r.matches} მატჩი · {rate}% · 😂 {r.laughs} სიცილი · საუკეთესო {r.best}</p>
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
  const [data, setData] = useState<Partial<Record<'all' | 'season', TelBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const meId = myId();
  const saved = !!useAuthStore(s => s.profile?.id);
  const scope = tab === 'season' ? 'season' : 'all';
  const board = data[scope];

  useEffect(() => {
    let live = true;
    const load = () => emitWithAck<{ scope: string }, { ok: boolean; data?: TelBoard; error?: string }>('tel:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    void load();
    const iv = setInterval(() => { void load(); }, 20000);
    return () => { live = false; clearInterval(iv); };
  }, [scope]);

  const tabBtn = (t: Tab, text: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`tel-board-tab-${t}`} className="flex-1 font-display font-bold"
      style={{ height: 38, borderRadius: 12, fontSize: 12.5, color: tab === t ? '#2a1204' : C.ink, background: tab === t ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'transparent' }}>{text}</button>
  );
  const fame = (data.all ?? data.season)?.fame;

  return (
    <Shell title="ლიდერბორდი" sub={tab === 'season' ? `თვე ${board?.seasonKey ?? ''}` : tab === 'fame' ? 'ყველაზე სასაცილო ბმები' : 'ყველა დროის'} onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 8 }} data-testid="tel-board">
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
            {tabBtn('all', '🏆 ყველა დრო')}{tabBtn('season', '📅 ეს თვე')}{tabBtn('fame', '😂 დიდება')}
          </div>
          {!saved && <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.gold, margin: 0 }}>სტუმრის შედეგი არ ინახება — შედი ანგარიშით და შენც მოხვდები სიაში.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{err}</p>}
          {tab !== 'fame' && board && (<>
            {board.rows.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ არავის უთამაშია. შეკრიბე ოთხი-ხუთი მეგობარი და პირველები გახდით სიაში! 🥇</p>}
            {board.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} />)}
            {board.me && (<><p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '2px 0' }}>· · ·</p><Row r={board.me} me /></>)}
          </>)}
          {tab === 'fame' && fame && (<>
            {fame.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>დიდების დარბაზი ცარიელია — ყველაზე სასაცილო ბმა აქ დაიკიდება 😂</p>}
            {fame.map((f, i) => (
              <Card key={i} style={{ padding: 8 }}>
                <div data-testid={`tel-fame-${i}`}>
                  <p className="font-display font-black" style={{ fontSize: 13.5, margin: '0 0 6px', color: C.gold }}>😂 {f.laughs} სიცილი · {f.ownerName}-ის ბმა</p>
                  <div className="flex flex-col" style={{ gap: 6 }}>
                    {f.entries.map((e, k) => e.kind === 'text'
                      ? <p key={k} className="font-display font-bold" style={{ fontSize: 13, margin: 0, padding: '6px 10px', borderRadius: 12, background: 'rgba(255,255,255,.1)' }}>💬 {e.text} <span className="font-mono" style={{ fontSize: 10, color: C.mute }}>— {e.nickname}</span></p>
                      : <div key={k}><StrokeView strokes={e.strokes} radius={10} /><p className="font-mono" style={{ fontSize: 10, margin: '2px 0 0', color: C.mute }}>🎨 {e.nickname}</p></div>)}
                  </div>
                </div>
              </Card>
            ))}
          </>)}
          {!board && !err && tab !== 'fame' && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, padding: 20 }}>იტვირთება…</p>}
          <BigButton tone="ghost" onClick={onBack} small>უკან</BigButton>
        </div>
      </div>
    </Shell>
  );
}
