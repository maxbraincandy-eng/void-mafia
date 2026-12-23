/** Classic mafia, all of it, in one window: the profile itself only has the row that opens this. */
import { Modal } from '@/components/ui/kit';
import type { PublicProfileFull } from '@/types/index';
import { ACHIEVEMENT_KA, dateKa, fmt, TEAM_COLOR, TEAM_KA } from '../logic';

export const hasMafia = (d: PublicProfileFull): boolean => d.profile.stats.gamesPlayed > 0 || (d.roleStats?.totalGames ?? 0) > 0 || d.achievements.length > 0;

export function MafiaPopup({ open, onClose, data, layer }: { open: boolean; onClose: () => void; data: PublicProfileFull; layer: number }) {
  const { profile, roleStats, achievements } = data;
  const s = profile.stats;
  const total = roleStats?.totalGames ?? s.gamesPlayed;
  const survived = roleStats?.totalSurvived ?? 0;
  return (
    <Modal open={open} onClose={onClose} title="🎩 მაფიის სტატისტიკა" subtitle={profile.username} testId="pl-mafia-modal" size="md" layer={layer}>
      <div className="pf pl-font" style={{ paddingBottom: 14 }}>
        {s.gamesPlayed > 0 && (
          <div className="pl-mf4">
            <div className="pf-stat"><b>{fmt(s.gamesPlayed)}</b><span>თამაში</span></div>
            <div className="pf-stat"><b style={{ color: 'var(--vm-success, #34e0a1)' }}>{fmt(s.wins)}</b><span>მოგება</span></div>
            <div className="pf-stat"><b style={{ color: 'var(--vm-danger, #ff6b81)' }}>{fmt(s.losses)}</b><span>წაგება</span></div>
            <div className="pf-stat"><b>{s.winRate}%</b><span>წილი</span></div>
          </div>
        )}
        {total > 0 && <div className="pf-line"><span>გადარჩენა</span><span>{survived} / {total} ({Math.round((survived / total) * 100)}%)</span></div>}
        {!!roleStats?.firstGameAt && <div className="pf-line"><span>პირველი მაფია</span><span>{dateKa(roleStats.firstGameAt)}</span></div>}
        {!!roleStats?.lastGameAt && <div className="pf-line"><span>ბოლო მაფია</span><span>{dateKa(roleStats.lastGameAt)}</span></div>}

        {!!roleStats?.byTeam.length && (
          <>
            <p className="pf-t" style={{ fontSize: 13, margin: '16px 0 8px' }}>გუნდების მიხედვით</p>
            {roleStats.byTeam.map(t => {
              const wr = t.games > 0 ? Math.round((t.wins / t.games) * 100) : 0;
              const c = TEAM_COLOR[t.team] ?? '#ffffff';
              return (
                <div key={t.team} style={{ marginBottom: 9 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 3 }}>
                    <b style={{ color: c }}>{TEAM_KA[t.team] ?? t.team}</b><span className="pf-s">{t.games} თამაში · {wr}% მოგება</span>
                  </div>
                  <div className="pf-bar" style={{ height: 5 }}><i style={{ width: `${wr}%`, background: c }} /></div>
                </div>
              );
            })}
          </>
        )}

        {achievements.length > 0 && (
          <>
            <p className="pf-t" style={{ fontSize: 13, margin: '16px 0 8px' }}>მიღწევები · {achievements.length}</p>
            <div className="pl-mf2">
              {achievements.map(a => (
                <div key={a.key} className="pf-stat" style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'left' }}>
                  <span aria-hidden style={{ fontSize: 22, color: 'inherit' }}>{a.icon}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ color: 'var(--vm-text, #fff)', fontWeight: 700, overflowWrap: 'anywhere' }}>{ACHIEVEMENT_KA[a.key]?.[0] ?? a.name}</span>
                    <span>{ACHIEVEMENT_KA[a.key]?.[1] ?? a.description}</span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
