import type { CSSProperties } from 'react';
import { Group, Screen, rise, tone } from '@/components/ui/menuKit';
import { Icon, type IconName } from '@/components/ui/kit';
import { Ornament } from '@/components/profile/player/cover';
import { fmt } from '@/components/profile/logic';
import { useT } from '@/store/langStore';

interface Props {
  open: boolean;
  onClose: () => void;
}

type RewardKey = 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'r6' | 'r7';
interface Tier { tier: number; key: RewardKey; xp: number; icon: IconName; color: string }

/** The pass is a teaser: these planned rewards and their XP are all there is of it. No progress is kept anywhere. */
const FREE: Tier[] = [
  { tier: 1, key: 'r1', xp: 0, icon: 'crown', color: '#c084fc' },
  { tier: 2, key: 'r2', xp: 500, icon: 'star', color: '#22d3ee' },
  { tier: 3, key: 'r3', xp: 1200, icon: 'user', color: '#60a5fa' },
];
const PREMIUM: Tier[] = [
  { tier: 4, key: 'r4', xp: 2500, icon: 'crown', color: '#fbbf24' },
  { tier: 5, key: 'r5', xp: 4000, icon: 'coin', color: '#eab308' },
  { tier: 6, key: 'r6', xp: 6000, icon: 'eye', color: '#a78bfa' },
  { tier: 7, key: 'r7', xp: 10000, icon: 'trophy', color: '#f97316' },
];

export function SeasonPassModal({ open, onClose }: Props) {
  const tr = useT();
  const t = tr.seasonPass;
  const soon = tr.uiMisc.soon;

  const rows = (list: Tier[], locked: boolean) => (
    <div className="vmm-card" data-gold={locked ? 'true' : undefined}>
      {list.map(r => (
        <div key={r.tier} className="vmm-row vms-tier" style={tone(r.color)} data-testid="season-tier">
          <span className="vmm-ic"><Icon name={r.icon} size={20} weight={2} /></span>
          <span className="vmm-rl">
            <b>{t[r.key]}</b>
            <small>{t.level.replace('{n}', String(r.tier))} · {r.xp ? `${fmt(r.xp)} XP` : t.start}</small>
          </span>
          {locked && <Icon name="lock" size={17} weight={2} className="vmm-chev" />}
        </div>
      ))}
    </div>
  );

  return (
    <Screen open={open} onClose={onClose} title={t.title} testId="season-pass">
      <section className="vmm-pass vms-season vmm-rise" style={{ '--n': 0 } as CSSProperties}>
        <div className="vmm-cover" aria-hidden><div className="art" /><Ornament color="#c084fc" /><i /></div>
        <div className="vms-hero">
          <span className="vms-emblem" aria-hidden><Icon name="ticket" size={34} weight={1.8} /></span>
          <span className="vmm-rank">{soon}</span>
          <h3>{t.season}</h3>
          <p className="vms-sub">{t.name}</p>
          <p className="vms-lead">{t.teaser}</p>
        </div>
      </section>

      <Group title={t.free} n={1}>{rows(FREE, false)}</Group>
      <Group title={t.premium} n={2}>{rows(PREMIUM, true)}</Group>
      <p className="vms-note vmm-rise" style={rise(3)}>{tr.uiMisc.premiumSoon}</p>
    </Screen>
  );
}
