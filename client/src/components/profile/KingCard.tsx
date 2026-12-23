import { useState } from 'react';
import { MFN_VISIBLE } from '@/lib/featureFlags';
import { fmt, gameMeta, monthName, topGames } from './logic';
import type { ProfileSummary } from './useProfileSummary';

const HIDDEN = MFN_VISIBLE ? [] : ['mfn'];

/** The standing in თამაშების მეფე (all games) and, under it, my games by points. */
export function KingCard({ summary }: { summary: ProfileSummary | null }) {
  const [all, setAll] = useState(false);
  const king = summary?.king;
  const games = topGames(king?.all?.byGame, HIDDEN);
  const best = games[0]?.points ?? 1;
  return (
    <section className="pf-card" data-testid="pf-king" style={{ background: 'radial-gradient(100% 60% at 0% 0%, rgba(255,210,74,.14), transparent 70%), var(--vm-surface-1, rgba(10,6,28,.92))', borderColor: 'rgba(255,210,74,.28)' }}>
      <div className="pf-h">
        <span><span className="pf-t">👑 თამაშების მეფე</span><span className="pf-s">{king ? `${monthName(king.seasonKey)} · დარჩა ${king.daysLeft} დღე` : 'იტვირთება…'}</span></span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <div className="pf-stat"><b style={{ color: 'var(--vm-gold, #ffd24a)' }}>{king ? fmt(king.season?.points ?? 0) : '—'}</b><span>ქულა ამ თვეში</span></div>
        <div className="pf-stat"><b>{king?.season ? `#${king.season.rank}` : '—'}</b><span>ადგილი თვეში</span></div>
        <div className="pf-stat"><b>{king ? fmt(king.all?.points ?? 0) : '—'}</b><span>{king?.all ? `სულ · #${king.all.rank}` : 'ქულა სულ'}</span></div>
      </div>

      {king && games.length === 0 && <p className="pf-s" style={{ textAlign: 'center', marginTop: 10 }}>ითამაშე ნებისმიერი თამაში — აქ შენი ქულები გამოჩნდება.</p>}

      {games.length > 0 && (
        <>
          <p className="pf-t" style={{ fontSize: 13, margin: '14px 0 8px' }}>ჩემი თამაშები</p>
          {!all ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              {games.slice(0, 3).map((g, i) => {
                const m = gameMeta(g.id);
                return (
                  <div key={g.id} className="pf-stat" data-testid="pf-game" style={{ borderColor: `${m.color}55`, background: `linear-gradient(170deg, ${m.color}22, transparent)` }}>
                    <p aria-hidden style={{ fontSize: 24, lineHeight: 1.2 }}>{m.emoji}</p>
                    <span style={{ color: 'var(--vm-text, #fff)', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
                    <span>{i === 0 ? '★ ' : ''}{fmt(g.points)} ქულა</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="pf-stack">
              {games.map(g => {
                const m = gameMeta(g.id);
                return (
                  <div key={g.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, marginBottom: 4 }}><span>{m.emoji} {m.name}</span><b>{fmt(g.points)}</b></div>
                    <div className="pf-bar" style={{ height: 6 }}><i style={{ width: `${(g.points / best) * 100}%`, background: m.color }} /></div>
                  </div>
                );
              })}
            </div>
          )}
          {(games.length > 3 || all) && (
            <button type="button" className="pf-btn" style={{ width: '100%', marginTop: 10, minHeight: 44 }} onClick={() => setAll(a => !a)}>{all ? 'ნაკლები' : `ყველა თამაში (${games.length})`}</button>
          )}
          {king?.all && <p className="pf-s" style={{ marginTop: 8, textAlign: 'center' }}>{fmt(king.all.games)} თამაში · {fmt(king.all.wins)} მოგება</p>}
        </>
      )}
      <p className="pf-s" style={{ marginTop: 6, textAlign: 'center' }}>ყოველი ქულა = 3 XP · მაფია, დამკა, ჯოკერი, ლუდო და ვოროვსკოი XP-ს თავისი წესით იძლევა</p>
    </section>
  );
}
