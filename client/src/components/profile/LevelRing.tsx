/**
 * The level made visible, the same on your own page and on anybody's card: the photo inside a ring that fills with
 * the XP of the current level (tier colour from legacyService's aura tiers), and the XP line with its numbers.
 */
import { FrameArt } from '@/components/newyear/FrameArt';
import { Ring, useOwnerRing } from '@/components/ui/OwnerRing';
import type { ReactNode } from 'react';
import { getLevelProgress, levelColor, xpForLevel, xpForNextLevel, MAX_LEVEL } from '@/lib/level';
import { fmt } from './logic';
import type { ProfileSummary } from './useProfileSummary';
import { nextRewardText } from '@/lib/levelReward';
import './profile.css';

export interface LevelInfo { level: number; xp: number; color: string; pct: number; toNext: number; max: boolean; tier: string | null }

/** From the server's summary when it is here, otherwise from the public profile's own numbers. */
export function levelInfo(p: { level?: number; xp?: number }, s?: ProfileSummary | null): LevelInfo {
  const xp = s?.xp ?? p.xp ?? 0;
  const level = s?.level ?? p.level ?? getLevelProgress(xp).level;
  const max = level >= MAX_LEVEL;
  const lo = xpForLevel(level), hi = xpForNextLevel(level);
  const pct = max || hi <= lo ? 100 : Math.max(0, Math.min(100, ((xp - lo) / (hi - lo)) * 100));
  return { level, xp, max, pct, toNext: max ? 0 : Math.max(0, hi - xp), color: s?.aura?.color ?? levelColor(level), tier: s?.aura?.label ?? null };
}

export function RingAvatar({ info, avatar, avatarUrl, name, size = 112, badge, online, corner, frame, levelLabel = 'ლეველი', pid }: {
  pid?: string | null;
  info: LevelInfo; avatar: ReactNode; avatarUrl?: string | null; name: string; size?: number;
  /** A frame's own emoji. */
  badge?: string; online?: boolean; corner?: ReactNode;
  /** The word on the level chip, for screens that are translated. */
  levelLabel?: string;
  /** The equipped avatar frame or border: a second, inner ring in its colours. */
  frame?: { colors: readonly [string, string]; glow: string; animationClass?: string; art?: string } | null;
}) {
  const stroke = Math.max(4, Math.round(size * 0.045));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const inner = size - stroke * 2 - 8;
  const owner = useOwnerRing(pid, avatarUrl);
  return (
    <div style={{ position: 'relative', width: size, height: size + 10, flexShrink: 0, margin: '0 auto' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)', filter: `drop-shadow(0 0 8px ${info.color}55)` }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--vm-hairline-strong, rgba(255,255,255,.14))" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={info.color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - info.pct / 100)} style={{ transition: 'stroke-dashoffset .9s ease' }} />
      </svg>
      <div className={frame?.animationClass} style={{ position: 'absolute', top: stroke + 4, left: stroke + 4, width: inner, height: inner, borderRadius: '50%', padding: frame ? 3 : 0, background: frame ? `linear-gradient(135deg, ${frame.colors[0]}, ${frame.colors[1]})` : undefined, boxShadow: frame ? `0 0 14px ${frame.glow}` : undefined }}>
        <div className="pf-av" style={{ width: '100%', height: '100%', fontSize: inner * 0.45 }}>
          {avatarUrl ? <img src={avatarUrl} alt={name} /> : avatar}
        </div>
      </div>
      {frame?.art && <span style={{ position: 'absolute', top: stroke + 4, left: stroke + 4, width: inner, height: inner }}><FrameArt size={inner} /></span>}
      {owner && <span style={{ position: 'absolute', top: stroke + 4, left: stroke + 4, width: inner, height: inner, borderRadius: '50%' }}><Ring colour={owner} /></span>}
      {badge && <span aria-hidden style={{ position: 'absolute', top: -4, right: 0, fontSize: Math.round(size * 0.2) }}>{badge}</span>}
      {online && <span aria-label="ონლაინ" style={{ position: 'absolute', left: 4, top: size - 30, width: 14, height: 14, borderRadius: 99, background: 'var(--vm-success, #34e0a1)', border: '2px solid var(--vm-bg-page, #0a0520)' }} />}
      <span data-testid="pf-level" style={{ position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', padding: '2px 11px', borderRadius: 999, fontSize: 12, fontWeight: 800, color: info.color === '#9b00ff' ? '#fff' : '#0b0716', background: info.color, boxShadow: `0 2px 10px ${info.color}66` }}>
        {levelLabel} {info.level}
      </span>
      {corner && <div style={{ position: 'absolute', right: -16, bottom: 30 }}>{corner}</div>}
    </div>
  );
}

/** `reward`: on your own profile, what the next level brings. */
export function XpLine({ info, reward = false }: { info: LevelInfo; reward?: boolean }) {
  const next = reward ? nextRewardText(info.level, info.max) : null;
  return (
    <div data-testid="pf-xp" style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, marginBottom: 5 }}>
        <span style={{ fontWeight: 800, color: info.color }}>{fmt(info.xp)} XP{info.tier ? ` · ${info.tier}` : ''}</span>
        <span style={{ color: 'var(--vm-text-3, #8b93ad)' }}>{info.max ? 'მაქსიმალური ლეველი' : `კიდევ ${fmt(info.toNext)} XP`}</span>
      </div>
      <div className="pf-bar" role="progressbar" aria-valuenow={Math.round(info.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`ლეველი ${info.level}`}>
        <i style={{ width: `${info.pct}%`, background: `linear-gradient(90deg, ${info.color}88, ${info.color})` }} />
      </div>
      {next && <p data-testid="pf-next-reward" style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 700, color: 'var(--vm-gold, #ffd24a)' }}>🪙 {next}</p>}
    </div>
  );
}
