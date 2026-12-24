import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import type { YBoardRow } from '@/types/yavela';
import { Haul, RankStar, Shell, Bubble, C } from './yavelaUi';

/**
 * ყაველას თავგადასავალი — who is more Yavela.
 *
 * Two boards. TOP ქულა: whoever scored most in a single run, ever. სულ: whoever holds more cups, then
 * more medals, then more points, added up over every hand played.
 */

type Scope = 'top' | 'all';

function Row({ r, mine, scope }: { r: YBoardRow; mine: boolean; scope: Scope }) {
  const top = scope === 'top';
  return (
    <div className="flex items-center" style={{
      gap: 10, padding: '9px 12px', borderRadius: 14, background: mine ? 'rgba(61,139,255,0.14)' : C.panel,
      border: `1px solid ${r.rank === 1 ? 'rgba(255,210,74,0.65)' : mine ? 'rgba(61,139,255,0.55)' : C.line}`,
    }}>
      <span className="font-display font-black" style={{ fontSize: 16, width: 26, textAlign: 'center', color: r.rank === 1 ? C.gold : C.mute }}>{r.rank}</span>
      <PlayerAvatar pid={r.userId} name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} size={34} />
      <div className="flex-1 min-w-0">
        <p className="flex items-center font-display font-bold" style={{ fontSize: 14, margin: 0, gap: 6 }}>
          <span className="truncate">{r.username}</span>
          <RankStar rounds={r.totalRounds} size={16} />
          {r.rank === 1 && <span style={{ fontSize: 13 }}>🏆</span>}
        </p>
        {top
          ? <p className="font-mono" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute }}>{r.rounds} ხელი · {r.cups} თასი</p>
          : <Haul counts={{ bronze: r.bronze, silver: r.silver, gold: r.gold, cup: r.cups }} size={17} />}
      </div>
      <div className="text-right">
        <p className="font-display font-black" style={{ fontSize: top ? 20 : 17, margin: 0, color: C.gold }}>{top ? r.best : r.points}</p>
        <p className="font-mono" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>{top ? 'TOP ქულა' : `${r.rounds} ხელი`}</p>
      </div>
    </div>
  );
}

export function BoardScreen({ onBack }: { onBack: () => void }) {
  const { board, fetchBoard, error } = useYavelaStore();
  const meId = useAuthStore(s => s.profile?.id);
  const [scope, setScope] = useState<Scope>('top');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    void fetchBoard(scope).then(() => setLoaded(true));
  }, [scope, fetchBoard]);

  const leader = board?.rows[0];
  return (
    <Shell title="ვინ უფრო ყაველა?" sub={scope === 'top' ? 'ერთ თამაშში ყველაზე მეტი ქულა' : 'თასები, მერე მედლები, მერე ქულები'} onClose={onBack} back>
      <div className="flex" style={{ gap: 8, padding: '0 16px 8px' }}>
        {([['top', 'TOP ქულა'], ['all', 'სულ']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setScope(id)} className="flex-1 font-display font-bold"
            style={{ minHeight: 44, borderRadius: 12, fontSize: 13.5, color: scope === id ? '#fff' : C.mute, background: scope === id ? 'rgba(61,139,255,0.3)' : C.panel, border: `1px solid ${scope === id ? 'rgba(61,139,255,0.7)' : C.line}` }}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 20px', gap: 8 }}>
          {leader && scope === 'top' && leader.best > 0 && (
            <div className="flex justify-center" style={{ marginBottom: 6 }}>
              <Bubble style={{ maxWidth: 300 }}>TOP ქულა ახლა: <b>{leader.username}</b> — {leader.best} 🏆</Bubble>
            </div>
          )}
          {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red }}>{error}</p>}
          {loaded && board && board.rows.length === 0 && (
            <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '30px 0' }}>ჯერ არავის უთამაშია. პირველი ყაველა შენ იყავი.</p>
          )}
          {!loaded && !board && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '30px 0' }}>იტვირთება…</p>}
          {board?.rows.map(r => <Row key={r.userId} r={r} mine={r.userId === meId} scope={scope} />)}
          {board?.me && (
            <>
              <p className="font-mono text-center" style={{ fontSize: 14, color: C.mute, margin: '2px 0' }}>⋯</p>
              <Row r={board.me} mine scope={scope} />
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}
