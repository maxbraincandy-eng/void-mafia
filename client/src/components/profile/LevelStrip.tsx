import { Favorites } from './Favorites';
import { fmt } from './logic';
import { PlayedTogether } from './PlayedTogether';
import { XpLine, type LevelInfo } from './LevelRing';
import type { ProfileSummary } from './useProfileSummary';
import './profile.css';

/** Somebody's favourite gifts, level and XP, place in the all-games ranking and your games together: one strip for every profile card. */
export function LevelStrip({ info, summary }: { info: LevelInfo; summary: ProfileSummary | null }) {
  const king = summary?.king;
  return (
    <div className="pf pf-stack" data-testid="level-strip">
      <Favorites gifts={summary?.favorites ?? []} />
      <XpLine info={info} />
      {king?.all && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, textAlign: 'center' }}>
          <div className="pf-stat"><b style={{ color: 'var(--vm-gold, #ffd24a)' }}>{fmt(king.season?.points ?? 0)}</b><span>ქულა ამ თვეში</span></div>
          <div className="pf-stat"><b>{king.season ? `#${king.season.rank}` : '—'}</b><span>👑 ადგილი</span></div>
          <div className="pf-stat"><b>{fmt(king.all.points)}</b><span>ქულა სულ</span></div>
        </div>
      )}
      <PlayedTogether together={summary?.together ?? null} />
    </div>
  );
}
