import { useState } from 'react';
import { fmt, fullDate, gameMeta } from './logic';
import type { ProfileSummary } from './useProfileSummary';

/** How often the viewer and this player have finished a game at the same table, from the server's records. */
export function PlayedTogether({ together }: { together: ProfileSummary['together'] }) {
  const [open, setOpen] = useState(false);
  if (!together) return null;
  return (
    <div data-testid="pf-together" className="pf-stat" style={{ padding: 0, textAlign: 'left' }}>
      <button type="button" disabled={together.total === 0} aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 52, padding: '6px 12px' }}>
        <span aria-hidden style={{ fontSize: 22, color: 'inherit' }}>🤝</span>
        <span className="pf-grow" style={{ textAlign: 'left' }}>
          <span style={{ color: 'var(--vm-text, #fff)', fontWeight: 800, fontSize: 14 }}>ერთად ნათამაშები</span>
          <span>{together.total === 0 ? 'ერთად ჯერ არ გითამაშიათ' : together.games.slice(0, 2).map(g => `${gameMeta(g.game).name} ${g.count}`).join(' · ')}</span>
        </span>
        <b style={{ display: 'block' }}>{fmt(together.total)}</b>
      </button>
      {open && (
        <div style={{ padding: '0 12px 8px' }}>
          {together.games.map(g => <div key={g.game} className="pf-line"><span>{gameMeta(g.game).emoji} {gameMeta(g.game).name}</span><span>{g.count}</span></div>)}
        </div>
      )}
      <span style={{ padding: '0 12px 8px', fontSize: 11 }}>მაფია — სრული ისტორიით; სხვა თამაშები — {fullDate(together.since)}-დან.</span>
    </div>
  );
}
