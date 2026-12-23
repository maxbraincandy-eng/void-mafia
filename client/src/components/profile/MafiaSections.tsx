import { useEffect, useState } from 'react';
import { RatingBadge } from '@/components/ui/RatingBadge';
import { emitWithAck, socket } from '@/lib/socket';
import type { AchievementEarned, ClanMembership, GameHistoryEntry, PlayerProfilePublic, PlayerRating, PlayerRoleStats, Res, SeasonResult } from '@/types/index';
import { ACHIEVEMENT_KA, CLAN_ROLE_KA, dateKa, fmt, ROLE_KA, TEAM_COLOR, TEAM_KA } from './logic';
import type { LevelInfo } from './LevelRing';
import { Section } from './Section';

const Line = ({ k, v }: { k: string; v: string | number }) => <div className="pf-line"><span>{k}</span><span>{v}</span></div>;
const Stat = ({ v, k, c }: { v: string | number; k: string; c?: string }) => <div className="pf-stat"><b style={{ color: c }}>{v}</b><span>{k}</span></div>;
const grid = (n: number) => ({ display: 'grid', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: 6 } as const);
const Sub = ({ children }: { children: string }) => <p className="pf-t" style={{ fontSize: 13, margin: '14px 0 6px' }}>{children}</p>;

/** Everything about mafia, the clan and the account: kept, but folded away under the main page. */
export function MafiaSections({ profile, info, onViewReplay, achievements, history, roleStats, clan }: {
  profile: PlayerProfilePublic; info: LevelInfo; onViewReplay?: (gameId: string) => void;
  achievements: AchievementEarned[]; history: GameHistoryEntry[]; roleStats: PlayerRoleStats | null; clan: ClanMembership | null | undefined;
}) {
  const [rating, setRating] = useState<PlayerRating | null>(null);
  const [seasons, setSeasons] = useState<SeasonResult[] | null>(null);
  useEffect(() => {
    emitWithAck<null, Res<PlayerRating | null>>('rating:get_my' as any).then(r => { if (r.ok) setRating(r.data); }).catch(() => {});
    emitWithAck<null, Res<SeasonResult[]>>('season:my_history' as any).then(r => { if (r.ok) setSeasons(r.data); }).catch(() => {});
    const onElo = (d: { newElo: number; tier: string }) => setRating(p => (p ? { ...p, elo: d.newElo, tier: d.tier as any } : null));
    socket.on('rated:elo_update' as any, onElo);
    return () => { socket.off('rated:elo_update' as any, onElo); };
  }, []);
  const { stats } = profile;
  const total = roleStats?.totalGames ?? stats.gamesPlayed;
  const survived = roleStats?.totalSurvived ?? 0;
  const ranked = rating ? rating.rankedWins + rating.rankedLosses : 0;

  return (
    <>
      <Section icon="🎩" title="მაფიის სტატისტიკა" hint={`${fmt(stats.gamesPlayed)} თამაში · ${stats.winRate}% მოგება`} testId="pf-mafia">
        <div style={grid(4)}>
          <Stat v={stats.gamesPlayed} k="თამაში" />
          <Stat v={stats.wins} k="მოგება" c="var(--vm-success, #34e0a1)" />
          <Stat v={stats.losses} k="წაგება" c="var(--vm-danger, #ff6b81)" />
          <Stat v={`${stats.winRate}%`} k="წილი" />
        </div>

        <Sub>რეიტინგული თამაშები</Sub>
        {rating === null ? <p className="pf-s">ჯერ რეიტინგული თამაში არ გაქვს.</p> : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <RatingBadge tier={rating.tier} elo={rating.elo} size="md" />
              {rating.peakElo > rating.elo && <span className="pf-s">რეკორდი: {rating.peakElo}</span>}
            </div>
            {!rating.isPlaced && <p className="pf-s" style={{ marginBottom: 8 }}>საკვალიფიკაციო: {rating.placementGames}/5 თამაში</p>}
            <div style={grid(3)}>
              <Stat v={rating.rankedWins} k="მოგება" />
              <Stat v={rating.rankedLosses} k="წაგება" />
              <Stat v={`${ranked ? Math.round((rating.rankedWins / ranked) * 100) : 0}%`} k="წილი" />
            </div>
          </>
        )}

        {!!seasons?.length && (
          <>
            <Sub>სეზონების ისტორია</Sub>
            {seasons.map(s => (
              <div key={s.seasonId} className="pf-line" style={{ flexWrap: 'wrap' }}>
                <span>{s.seasonName} · #{s.finalRank}</span>
                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <RatingBadge tier={s.finalTier as any} size="sm" showElo={false} />{s.finalElo} ELO
                  {s.rewardTitle && <em className="pf-chip">{s.rewardTitle}</em>}
                  {s.rewardCoins > 0 && <em className="pf-chip">+{s.rewardCoins} 🪙</em>}
                </span>
              </div>
            ))}
          </>
        )}

        {!!roleStats?.byTeam.length && (
          <>
            <Sub>გუნდების მიხედვით</Sub>
            {roleStats.byTeam.map(t => {
              const wr = t.games > 0 ? Math.round((t.wins / t.games) * 100) : 0;
              const c = TEAM_COLOR[t.team] ?? '#ffffff';
              return (
                <div key={t.team} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 3 }}>
                    <b style={{ color: c }}>{TEAM_KA[t.team] ?? t.team}</b><span className="pf-s">{t.games} თამაში · {t.wins} მოგება · {wr}%</span>
                  </div>
                  <div className="pf-bar" style={{ height: 5 }}><i style={{ width: `${wr}%`, background: c }} /></div>
                </div>
              );
            })}
          </>
        )}

        {!!roleStats?.byRole.length && (
          <>
            <Sub>როლების მიხედვით</Sub>
            {roleStats.byRole.map(r => <Line key={r.role} k={ROLE_KA[r.role] ?? r.role} v={`${r.games} თამაში · ${r.wins} მოგება · ${r.games ? Math.round((r.wins / r.games) * 100) : 0}%`} />)}
          </>
        )}
      </Section>

      <Section icon="📜" title="მაფიის ისტორია" hint={history.length ? `ბოლო ${history.length} თამაში` : 'ჯერ არ გითამაშია'} testId="pf-history">
        {history.length === 0 && <p className="pf-s">ნათამაშები თამაშები აქ გამოჩნდება.</p>}
        {history.map(g => (
          <div key={g.id} className="pf-line" style={{ alignItems: 'center' }}>
            <span style={{ minWidth: 0 }}>
              <b style={{ color: 'var(--vm-text, #fff)' }}>{g.won ? '🏆' : '💀'} {ROLE_KA[g.myRole ?? ''] ?? g.myRole ?? 'უცნობი'}</b>
              <span className="pf-s">ოთახი #{g.roomCode} · დღე {g.dayReached} · {g.playerCount} მოთამაშე · {dateKa(g.endedAt)}</span>
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <b style={{ color: g.won ? 'var(--vm-success, #34e0a1)' : 'var(--vm-danger, #ff6b81)' }}>{g.won ? 'მოგება' : 'წაგება'}</b>
              {onViewReplay && <button type="button" className="pf-ibtn" aria-label="ჩანაწერის ნახვა" onClick={() => onViewReplay(g.id)}>▶</button>}
            </span>
          </div>
        ))}
      </Section>

      <Section icon="🏅" title="მაფიის მიღწევები" hint={`${achievements.length} მიღებული`} testId="pf-achievements">
        {achievements.length === 0 && <p className="pf-s">ითამაშე და დააგროვე მიღწევები.</p>}
        <div style={grid(2)}>
          {achievements.map(a => (
            <div key={a.key} className="pf-stat" style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'left' }}>
              <span style={{ fontSize: 24, color: 'inherit' }}>{a.icon}</span>
              <span style={{ minWidth: 0 }}><span style={{ color: 'var(--vm-text, #fff)', fontWeight: 700, overflowWrap: 'anywhere' }}>{ACHIEVEMENT_KA[a.key]?.[0] ?? a.name}</span><span>{ACHIEVEMENT_KA[a.key]?.[1] ?? a.description}</span></span>
            </div>
          ))}
        </div>
      </Section>

      <Section icon="🛡️" title="კლანი" hint={clan ? `[${clan.tag}] ${clan.name}` : clan === null ? 'კლანში არ ხარ' : 'იტვირთება…'} testId="pf-clan">
        {!clan ? <p className="pf-s">კლანის შექმნა ან შეერთება „კლანების“ გვერდიდან შეგიძლია.</p> : (
          <>
            <Line k="სახელი" v={`[${clan.tag}] ${clan.name}`} />
            <Line k="შენი როლი" v={CLAN_ROLE_KA[clan.memberRole] ?? clan.memberRole} />
            <Line k="გაწევრიანდი" v={dateKa(clan.joinedAt)} />
            <Line k="წევრები" v={clan.memberCount ?? '—'} />
            <Line k="კლანის მოგებები" v={clan.wins} />
            <Line k="კლანის წაგებები" v={clan.losses} />
          </>
        )}
      </Section>

      <Section icon="ℹ️" title="ანგარიშის ინფორმაცია" testId="pf-info">
        <Line k="საჯარო ID" v={profile.publicId != null ? `#${profile.publicId}` : '—'} />
        <Line k="XP" v={fmt(info.xp)} />
        <Line k="ლეველი" v={info.level} />
        <Line k="შემოგვიერთდა" v={dateKa(profile.joinedAt)} />
        <Line k="ბოლო აქტივობა" v={dateKa(profile.lastSeenAt)} />
        <Line k="პირველი მაფიის თამაში" v={dateKa(roleStats?.firstGameAt)} />
        <Line k="ბოლო მაფიის თამაში" v={dateKa(roleStats?.lastGameAt)} />
        <Line k="გადარჩენა" v={total > 0 ? `${survived} / ${total} (${Math.round((survived / total) * 100)}%)` : '—'} />
      </Section>
    </>
  );
}
