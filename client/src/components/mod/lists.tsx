/** Lists both panels show: a person with quick sanctions, a report, the active restrictions and the player search. */
import { useEffect, useState, type ReactNode } from 'react';
import { Button, EmptyState } from '@/components/ui/kit';
import { useModQuickStore } from '@/store/modQuickStore';
import { Loaded, LevelTag, PersonRow, Tag, call, useLoad, useRank } from './modUi';
import { ACTION_WORD, REPORT_REASON, REPORT_STATUS, actionsFor, ago, niceReason, timeLeft, type Person, type Restriction, type SanctionAction } from './modShared';

/** Warn / mute / kick / ban: each opens the sanction sheet for this person. */
export function SanctionButtons({ targetId, name, kick = true, muted, children }: { targetId: string; name: string; kick?: boolean; muted?: boolean; children?: ReactNode }) {
  const rank = useRank();
  const { setAsk } = useModQuickStore.getState();
  const unmute = () => setAsk({
    kind: 'confirm', title: `მუტის მოხსნა · ${name}`, confirm: 'მოხსენი',
    run: async () => { await call('modq:act', { action: 'unmute', targetId }); return `${name}: მუტი მოხსნილია`; },
  });
  const short: Record<SanctionAction, string> = { warn: 'გაფრთხ.', mute: 'მუტი', kick: 'გაგდება', ban: 'ბანი' };
  return (
    <div className="mx-actions">
      {children}
      {actionsFor(rank).filter(a => (kick || a !== 'kick') && !(muted && a === 'mute')).map(a => (
        <Button key={a} size="sm" variant={a === 'ban' ? 'danger' : 'secondary'} data-testid={`mx-do-${a}`} aria-label={`${ACTION_WORD[a].title}: ${name}`}
          onClick={() => setAsk({ kind: 'sanction', action: a, targetId, name })}>{short[a]}</Button>
      ))}
      {muted && <Button size="sm" variant="secondary" onClick={unmute}>მუტის მოხსნა</Button>}
    </div>
  );
}

export function QuickPersonCard({ p, kick = true }: { p: Person; kick?: boolean }) {
  const openCard = useModQuickStore(s => s.openCard);
  const tags = [
    p.score != null && <Tag key="s" tone="danger">ქულა {p.score}</Tag>,
    p.tag && <Tag key="t">{p.tag}</Tag>,
    p.modLevel && <LevelTag key="l" level={p.modLevel} />,
    p.openReports24h > 0 && <Tag key="r" tone="danger" icon="flag">{p.openReports24h} / 24 სთ</Tag>,
    p.warnMute7d > 0 && <Tag key="w" tone="warn" icon="alert">{p.warnMute7d} / 7 დღე</Tag>,
    p.muted && <Tag key="m" tone="warn" icon="micOff">დამუტულია</Tag>,
    p.frozen && <Tag key="f" tone="info" icon="lock">გაყინულია</Tag>,
    p.banned && <Tag key="b" tone="danger" icon="ban">დაბანილია</Tag>,
    p.joinedAt && Date.now() - p.joinedAt < 86_400_000 && <Tag key="n" tone="info">ახალი ანგარიში</Tag>,
    (p.reportsDistinct24h ?? 0) > 1 && <Tag key="d">{p.reportsDistinct24h} მომჩივანი</Tag>,
    p.totalReports > 0 && p.openReports24h === 0 && <Tag key="a">სულ ჩივილი: {p.totalReports}</Tag>,
    (p.notes ?? 0) > 0 && <Tag key="o" icon="chat">{p.notes}</Tag>,
  ].filter(Boolean);
  return (
    <div className="mx-card" data-testid="modq-person">
      <PersonRow pid={p.id} name={p.username} src={p.avatarUrl} presence={p.online ? 'online' : 'offline'} tags={tags.length ? tags : undefined}
        sub={`${p.publicId != null ? `#${p.publicId} · ` : ''}დონე ${p.level}`} onClick={() => openCard(p.id, p.username)} testId="mx-person-open" />
      {p.actable && !p.banned && <SanctionButtons targetId={p.id} name={p.username} kick={kick && p.online} muted={p.muted} />}
    </div>
  );
}

export interface ReportItem {
  id: string; reason: string; status: string; createdAt: number; reporterName: string; targetId: string; targetName: string; details: string;
  autoFlag: string | null; assignee: string | null; evidence?: Array<{ at: number; name: string; text: string; isTarget: boolean }>;
  targetOnline?: boolean; canSanction: boolean; muted?: boolean;
}

export function ReportCard({ r, onRead }: { r: ReportItem; onRead?: () => void }) {
  const rank = useRank();
  const { openCard, setAsk } = useModQuickStore.getState();
  const open = r.status === 'open' || r.status === 'reviewing';
  const act = async (payload: object, done: string) => {
    const { say, bump } = useModQuickStore.getState();
    try { await call('modq:act', payload); say(done); bump(); } catch (e) { say((e as Error).message, true); }
  };
  const close = (status: 'resolved' | 'rejected') => setAsk({
    kind: 'confirm', title: status === 'resolved' ? 'ჩივილის მოგვარება' : 'ჩივილის უარყოფა',
    text: `${r.targetName} — ${REPORT_REASON[r.reason] ?? r.reason}`, confirm: status === 'resolved' ? 'მოგვარებულია' : 'უარყავი',
    input: { label: 'კომენტარი (არასავალდებულო)', placeholder: 'რა გადაწყდა…' },
    run: async reason => { await call('modq:act', { action: 'resolve', reportId: r.id, status, reason: reason || undefined }); return status === 'resolved' ? 'ჩივილი მოგვარდა' : 'ჩივილი უარყოფილია'; },
  });
  return (
    <div className="mx-card" data-testid="mx-report" data-tone={r.status === 'open' ? 'danger' : undefined}>
      <span className="mx-tags">
        <Tag tone="danger" icon="flag">{REPORT_REASON[r.reason] ?? r.reason}</Tag>
        {r.autoFlag && <Tag tone="warn" icon="bot">ავტომატური</Tag>}
        <Tag tone={r.status === 'open' ? 'good' : r.status === 'reviewing' ? 'info' : 'muted'}>{r.status === 'reviewing' && r.assignee ? r.assignee : REPORT_STATUS[r.status] ?? r.status}</Tag>
        <span className="mx-time" style={{ marginLeft: 'auto' }}>{ago(r.createdAt)}</span>
      </span>
      <PersonRow name={r.targetName} presence={r.targetOnline ? 'online' : undefined} sub={`უჩივის: ${r.reporterName}`} onClick={() => openCard(r.targetId, r.targetName)} />
      {r.details && <p className="mx-text mx-wrap">{r.details}</p>}
      {r.evidence && r.evidence.length > 0 && (
        <details>
          <summary className="mx-summary">ჩატი ჩივილის მომენტში ({r.evidence.length})</summary>
          <div className="mx-evidence">
            {r.evidence.map((l, i) => <p key={i} data-target={l.isTarget || undefined}>{new Date(l.at).toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' })} <b>{l.name}:</b> {l.text}</p>)}
          </div>
        </details>
      )}
      {r.canSanction && <SanctionButtons targetId={r.targetId} name={r.targetName} kick={r.targetOnline !== false} muted={r.muted} />}
      {open && (
        <div className="mx-actions">
          {r.status === 'open' && <Button size="sm" variant="tonal" accent="#6cc8ff" onClick={() => void act({ action: 'assign', reportId: r.id }, 'ჩივილი შენზეა')}>ჩემზე</Button>}
          {onRead && <Button size="sm" variant="ghost" icon="eye" onClick={onRead}>წავიკითხე</Button>}
          {rank >= 1 && <Button size="sm" variant="tonal" accent="#3ddc97" icon="check" onClick={() => close('resolved')}>მოგვარება</Button>}
          {rank >= 1 && <Button size="sm" variant="secondary" icon="close" onClick={() => close('rejected')}>უარყოფა</Button>}
        </div>
      )}
    </div>
  );
}

const KIND: Record<Restriction['kind'], { label: string; tone: 'danger' | 'warn' | 'info'; icon: 'ban' | 'micOff' | 'lock'; lift: string; done: string; action: string }> = {
  ban: { label: 'ბანი', tone: 'danger', icon: 'ban', lift: 'ბანის მოხსნა', done: 'ბანი მოხსნილია', action: 'unban' },
  mute: { label: 'მუტი', tone: 'warn', icon: 'micOff', lift: 'მუტის მოხსნა', done: 'მუტი მოხსნილია', action: 'unmute' },
  freeze: { label: 'გაყინვა', tone: 'info', icon: 'lock', lift: 'გალღობა', done: 'ანგარიში გალღობილია', action: 'unfreeze' },
};

export function RestrictionList() {
  const { openCard, setAsk } = useModQuickStore.getState();
  const { data, error, reload } = useLoad(() => call<{ items: Restriction[] }>('modq:restrictions'), 'restr', 30_000);
  return (
    <Loaded data={data} error={error} retry={reload} isEmpty={d => d.items.length === 0} empty="აქტიური შეზღუდვა არ არის" emptyIcon="check">
      {d => (
        <div className="mx-list">
          {d.items.map(r => {
            const k = KIND[r.kind];
            return (
              <div key={r.id} className="mx-card" data-testid="modq-restr">
                <span className="mx-tags"><Tag tone={k.tone} icon={k.icon}>{k.label}</Tag><Tag>{timeLeft(r.expiresAt)}</Tag></span>
                <PersonRow name={r.targetName} onClick={() => openCard(r.targetId, r.targetName)}
                  sub={[r.by, r.issuedAt ? ago(r.issuedAt) : '', niceReason(r.reason)].filter(Boolean).join(' · ')} />
                {r.canLift && <Button size="sm" variant="tonal" accent="#3ddc97" icon="check" onClick={() => setAsk({
                  kind: 'confirm', title: `${k.lift} · ${r.targetName}`, text: 'შეზღუდვა მაშინვე მოიხსნება.', confirm: k.lift,
                  run: async () => { await call('modq:act', { action: k.action, targetId: r.targetId }); return `${r.targetName}: ${k.done}`; },
                })}>{k.lift}</Button>}
              </div>
            );
          })}
        </div>
      )}
    </Loaded>
  );
}

/** Server-side search over every account: name, #ID or friend code. */
export function useSearch(q: string) {
  const s = q.trim();
  const ready = s.length >= 2 || /^#?\d+$/.test(s);
  const [debounced, setDebounced] = useState(s);
  useEffect(() => { const t = window.setTimeout(() => setDebounced(s), 300); return () => window.clearTimeout(t); }, [s]);
  const res = useLoad(ready ? () => call<{ people: Person[] }>('modq:search', { q: debounced }) : null, `search:${debounced}`);
  return { ...res, ready };
}

export function SearchResults({ q }: { q: string }) {
  const { data, error, reload, ready } = useSearch(q);
  if (!ready) return <EmptyState icon="search" title="ჩაწერე სახელი, #ID ან მეგობრის კოდი" />;
  return (
    <Loaded data={data} error={error} retry={reload} isEmpty={d => d.people.length === 0} empty="ვერაფერი მოიძებნა" emptyIcon="search">
      {d => <div className="mx-list">{d.people.map(p => <QuickPersonCard key={p.id} p={p} />)}</div>}
    </Loaded>
  );
}
