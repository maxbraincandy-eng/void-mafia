import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { BigButton, Card, Shell } from '@/components/toko/derbyUi';
import type { BxBoard, BxBoardRow } from '@/types/bx';
import { CHAR_NAMES, ARENA_NAMES, type ArenaId } from './bxCore';
import { ACCENT, C, CHAR_COLOR, Rider } from './bxUi';
import { myId } from '@/store/bxStore';
import { useAuthStore } from '@/store/authStore';

/**
 * ბალისტიქსი — who wins most: the board for all time and for this month, and the list of the last matches won.
 * Only matches between people count (a match against computer players only, on one phone, or by a guest is not kept).
 */

type Tab = 'all' | 'season' | 'recent';
const MEDAL = ['🥇', '🥈', '🥉'];

function ago(at: number): string {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return 'ახლახან';
  if (m < 60) return `${m} წთ-ის წინ`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} სთ-ის წინ`;
  return `${Math.round(h / 24)} დღის წინ`;
}

function Row({ r, me }: { r: BxBoardRow; me: boolean }) {
  const rate = r.matches ? Math.round((r.wins / r.matches) * 100) : 0;
  return (
    <Card tone={me ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`bx-board-row-${r.rank}`}>
        <span className="font-display font-black" style={{ fontSize: r.rank <= 3 ? 22 : 15, width: 30, textAlign: 'center', color: r.rank <= 3 ? C.gold : C.mute }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{r.matches} მატჩი · {rate}% · ⚽ {r.goals}{r.bestStreak > 1 ? ` · 🔥 ${r.bestStreak} ზედიზედ` : ''}{r.bestCombo >= 3 ? ` · ×2 კომბო` : ''}</p>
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
  const [data, setData] = useState<Partial<Record<'all' | 'season', BxBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const meId = myId();
  const saved = !!useAuthStore(s => s.profile?.id);
  const scope = tab === 'season' ? 'season' : 'all';
  const board = data[scope];

  useEffect(() => {
    let live = true;
    const load = () => emitWithAck<{ scope: string }, { ok: boolean; data?: BxBoard; error?: string }>('bx:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    void load();
    const iv = setInterval(() => { void load(); }, 15000);
    return () => { live = false; clearInterval(iv); };
  }, [scope]);

  const tabBtn = (t: Tab, text: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`bx-board-tab-${t}`} className="flex-1 font-display font-bold"
      style={{ height: 38, borderRadius: 12, fontSize: 12.5, color: tab === t ? '#1a0f4a' : C.ink, background: tab === t ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'transparent' }}>{text}</button>
  );

  return (
    <Shell title="ლიდერბორდი" sub={tab === 'season' ? `თვე ${board?.seasonKey ?? ''}` : tab === 'recent' ? 'ბოლო გამარჯვებულები' : 'ყველა დროის'} onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 8 }} data-testid="bx-board">
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
            {tabBtn('all', '🏆 ყველა დრო')}{tabBtn('season', '📅 ეს თვე')}{tabBtn('recent', '🕒 ბოლოები')}
          </div>
          {!saved && <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.gold, margin: 0 }}>სტუმრის შედეგი არ ინახება — შედი ანგარიშით და შენც მოხვდები სიაში.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{err}</p>}
          {tab !== 'recent' && board && (<>
            {board.rows.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ არავის უთამაშია. მოიწვიე მეგობარი ონლაინ ოთახში და პირველები გახდით სიაში! 🥇</p>}
            {board.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} />)}
            {board.me && (<><p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '2px 0' }}>· · ·</p><Row r={board.me} me /></>)}
          </>)}
          {tab === 'recent' && (data.all ?? data.season) && (<>
            {(data.all ?? data.season)!.recent.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ ნათამაშები მატჩი არ არის.</p>}
            {(data.all ?? data.season)!.recent.map((m, i) => (
              <Card key={i} style={{ padding: '8px 10px' }}>
                <div className="flex items-center" style={{ gap: 8 }} data-testid={`bx-recent-${i}`}>
                  <div className="flex">{m.winners.slice(0, 2).map((w, k) => <Rider key={k} char={w.char} size={40} style={{ marginLeft: k ? -12 : 0 }} />)}</div>
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-black truncate" style={{ fontSize: 13.5, margin: 0, color: C.gold }}>🏆 {m.winners.map(w => w.name || CHAR_NAMES[w.char]).join(' & ')}</p>
                    <p className="font-mono truncate" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>
                      {m.losers.length ? `${m.losers.map(l => l.name || CHAR_NAMES[l.char]).join(', ')} · ` : ''}{ARENA_NAMES[m.arena as ArenaId] ?? m.arena}{m.mode === 'duo' ? ' · დუო' : ''} · {ago(m.at)}
                    </p>
                  </div>
                  <span className="font-display font-black" style={{ fontSize: 18, color: CHAR_COLOR[m.winners[0]?.char ?? 'sensei'] }}>{m.score}</span>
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
void ACCENT;
