import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { BigButton, Card } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { myId } from '@/store/guessStore';
import { useAuthStore } from '@/store/authStore';
import type { GuessBoard, GuessBoardRow, GuessNameRow } from '@/types/guess';
import { C, ACCENT } from './guessUi';

/** გამოიცანი მოთამაშე — the leaderboard, and how well the community knows each name. */

type Tab = 'all' | 'season' | 'names';
const MEDAL = ['🥇', '🥈', '🥉'];

function Row({ r, me }: { r: GuessBoardRow; me: boolean }) {
  return (
    <Card tone={me ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`guess-board-row-${r.rank}`}>
        <span className="font-display font-black" style={{ fontSize: r.rank <= 3 ? 20 : 14, width: 30, textAlign: 'center', color: C.gold }}>{MEDAL[r.rank - 1] ?? r.rank}</span>
        <PlayerAvatar pid={r.userId} name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.username}{me ? ' · შენ' : ''}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{r.matches} თამაში · 🎤 {r.described} · 🎯 {r.guessed} · 🕵️ {r.steals}</p>
        </div>
        <div className="flex flex-col items-center" style={{ minWidth: 40 }}>
          <span className="font-display font-black" style={{ fontSize: 22, lineHeight: 1, color: C.gold }}>{r.wins}</span>
          <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>მოგება</span>
        </div>
      </div>
    </Card>
  );
}

function NameLine({ r, i, icon }: { r: GuessNameRow; i: number; icon: string }) {
  return (
    <div className="flex items-center" style={{ gap: 8, padding: '7px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.06)' }}>
      <span style={{ width: 22, textAlign: 'center' }}>{i < 3 ? icon : i + 1}</span>
      <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 13.5 }}>{r.name}</span>
      <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{r.guessed}/{r.shown}{r.avgSecs !== null ? ` · ${r.avgSecs} წმ` : ''}</span>
      <span className="font-display font-black" style={{ fontSize: 14, color: ACCENT, minWidth: 40, textAlign: 'right' }}>{r.rate}%</span>
    </div>
  );
}

export function BoardScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('all');
  const [data, setData] = useState<Partial<Record<'all' | 'season', GuessBoard>>>({});
  const [err, setErr] = useState<string | null>(null);
  const meId = myId();
  const saved = !!useAuthStore(s => s.profile?.id);
  const scope = tab === 'season' ? 'season' : 'all';
  const board = data[scope] ?? data.all;
  useEffect(() => {
    let live = true;
    emitWithAck<{ scope: string }, { ok: boolean; data?: GuessBoard; error?: string }>('guess:board', { scope })
      .then(r => { if (!live) return; if (r?.ok && r.data) { setData(d => ({ ...d, [scope]: r.data })); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა'); })
      .catch(() => { if (live) setErr('კავშირი არ არის'); });
    return () => { live = false; };
  }, [scope]);
  const tabBtn = (t: Tab, text: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`guess-board-tab-${t}`} className="flex-1 font-display font-bold"
      style={{ height: 44, borderRadius: 12, fontSize: 12, color: tab === t ? '#fff' : C.ink, background: tab === t ? `linear-gradient(135deg,${ACCENT},#6d28d9)` : 'transparent' }}>{text}</button>
  );
  return (
    <Shell title="ლიდერბორდი" sub="გამოიცანი მოთამაშე" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 8 }} data-testid="guess-board">
          <div className="flex" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
            {tabBtn('all', '🏆 სულ')}{tabBtn('season', '📅 თვე')}{tabBtn('names', '📊 ცნობადობა')}
          </div>
          {!saved && <p className="font-mono text-center" style={{ fontSize: 12, color: C.gold, margin: 0 }}>სტუმრის შედეგი არ ინახება — შედი ანგარიშით.</p>}
          {err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{err}</p>}
          {!board && !err && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, padding: 20 }}>იტვირთება…</p>}
          {board && tab !== 'names' && (<>
            {board.rows.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>ჯერ არავის უთამაშია. 🕵️</p>}
            {board.rows.map(r => <Row key={r.userId} r={r} me={r.userId === meId} />)}
            {board.me && (<><p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '2px 0' }}>· · ·</p><Row r={board.me} me /></>)}
          </>)}
          {board && tab === 'names' && (<>
            <p className="font-display font-black" style={{ fontSize: 15, margin: '4px 0 0', color: ACCENT }}>⭐ ყველაზე ცნობადები</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ვისაც ყველაზე ხშირად და სწრაფად იცნობენ</p>
            {board.known.length === 0 && <p className="font-mono" style={{ fontSize: 12, color: C.mute }}>ჯერ არავინ — რამდენიმე თამაშის მერე გამოჩნდება.</p>}
            {board.known.map((r, i) => <NameLine key={r.name} r={r} i={i} icon={MEDAL[i]!} />)}
            <p className="font-display font-black" style={{ fontSize: 15, margin: '10px 0 0', color: C.gold }}>🎭 უცნობი ჯარისკაცები</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ვისაც ყველაზე ძნელად ხვდებიან</p>
            {board.unknown.map((r, i) => <NameLine key={r.name} r={r} i={i} icon="🎭" />)}
          </>)}
          <BigButton tone="ghost" onClick={onBack} small>უკან</BigButton>
        </div>
      </div>
    </Shell>
  );
}
