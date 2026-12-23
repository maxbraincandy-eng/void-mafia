/** The quick panel: what a moderator needs while doing something else, on one bottom sheet. */
import { useState } from 'react';
import { BottomSheet, Button, EmptyState, IconButton } from '@/components/ui/kit';
import { useModQuickStore, type ModQuickCounts, type ModQuickTab } from '@/store/modQuickStore';
import { Loaded, LogRow, call, useLoad, useRank } from './modUi';
import { QuickPersonCard, ReportCard, RestrictionList, SearchResults } from './lists';
import { LEVEL_NAME, type Person, type QLog, type QReport } from './modShared';

interface Overview { me: { id: string; level: string | null; rank: number }; counts: ModQuickCounts; reports: QReport[]; suspicious: Person[]; recent: QLog[] }
interface RoomInfo { room: { kind: string; label: string } | null; people: Person[] }
interface Live { games: Array<{ prefix: string; title: string; emoji: string; people: number; tables: number }>; people: number; tables: number }

const TABS: Array<{ id: ModQuickTab; icon: string; label: string }> = [
  { id: 'reports', icon: '🚩', label: 'ჩივილები' }, { id: 'susp', icon: '⚠️', label: 'საეჭვო' }, { id: 'restr', icon: '🚫', label: 'შეზღუდვა' },
  { id: 'live', icon: '🔴', label: 'ლაივი' }, { id: 'recent', icon: '🕘', label: 'ისტორია' }, { id: 'search', icon: '🔎', label: 'ძებნა' }, { id: 'room', icon: '👥', label: 'ოთახი' },
];
const READ_KEY = 'vm_modq_read';
const readSet = () => { try { return new Set<string>(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]')); } catch { return new Set<string>(); } };

export default function QuickSheet() {
  const { tab, setTab, close, setHidden, setFull, setCounts } = useModQuickStore();
  const rank = useRank();
  const [q, setQ] = useState('');
  // „წავიკითხე": a moderator who cannot close reports just puts the card away on this device.
  const [read, setRead] = useState(readSet);
  const markRead = (id: string) => setRead(prev => { const n = new Set(prev).add(id); try { localStorage.setItem(READ_KEY, JSON.stringify([...n].slice(-300))); } catch { /* private window */ } return n; });

  const ov = useLoad(async () => { const d = await call<Overview>('modq:overview'); setCounts(d.counts); return d; }, 'modq:overview', 20_000);
  const room = useLoad(() => call<RoomInfo>('modq:room_people'), 'modq:room', 20_000);
  const live = useLoad(tab === 'live' ? () => call<Live>('modq:live') : null, `modq:live:${tab === 'live'}`, 10_000);

  const inRoom = !!room.data?.room;
  const current: ModQuickTab = tab === 'room' && room.data && !inRoom ? 'reports' : tab;
  const counts = ov.data?.counts;
  const badge = (id: ModQuickTab) => (id === 'reports' ? counts?.openReports : id === 'susp' ? counts?.suspiciousOnline : 0) ?? 0;

  const body = () => {
    if (current === 'restr') return <RestrictionList />;
    if (current === 'search') return (
      <div className="mx-list">
        <input className="mx-input" value={q} autoFocus maxLength={40} placeholder="სახელი, #ID ან კოდი…" data-testid="mx-search" onChange={e => setQ(e.target.value)} />
        <SearchResults q={q} />
      </div>
    );
    if (current === 'live') return (
      <Loaded data={live.data} error={live.error} retry={live.reload} isEmpty={d => d.games.length === 0} empty="ახლა არავინ თამაშობს" emptyIcon="gamepad">
        {d => (
          <div className="mx-list">
            <p className="mx-note">თამაშობს {d.people} ადამიანი · {d.tables} მაგიდა</p>
            {d.games.map(g => (
              <div key={g.prefix} className="mx-row" data-testid="modq-live-row">
                <span className="mx-ico">{g.emoji}</span>
                <span className="mx-grow"><b className="mx-name">{g.title}</b><span className="mx-sub">{g.tables} მაგიდა</span></span>
                <b style={{ color: 'var(--mx-good)' }}>{g.people}</b>
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setFull(true)}>მაგიდები და მოთამაშეები</Button>
          </div>
        )}
      </Loaded>
    );
    if (current === 'room') return (
      <Loaded data={room.data} error={room.error} retry={room.reload} isEmpty={d => !d.room || d.people.length === 0} empty={inRoom ? 'სხვა მოთამაშეები ჯერ არ არიან' : 'ოთახში არ ხარ'} emptyIcon="users">
        {d => (
          <div className="mx-list">
            <p className="mx-note">{d.room!.label} · {d.people.length} მოთამაშე</p>
            {d.people.map(p => <QuickPersonCard key={p.id} p={p} kick={d.room!.kind === 'classic'} />)}
          </div>
        )}
      </Loaded>
    );
    return (
      <Loaded data={ov.data} error={ov.error} retry={ov.reload}>
        {d => {
          if (current === 'recent') return d.recent.length === 0 ? <EmptyState icon="clock" title="ქმედებები ჯერ არ არის" /> : <div className="mx-list">{d.recent.map(l => <LogRow key={l.id} log={l} />)}</div>;
          if (current === 'susp') return d.suspicious.length === 0 ? <EmptyState icon="check" title="საეჭვო ონლაინ ანგარიში არ არის" /> : (
            <div className="mx-list">
              <p className="mx-note">ქულა: 3 — ახალი ჩივილი (24 სთ) · +2 ყოველ დამატებით მომჩივანზე · 2 — გაფრთხილება ან მუტი (7 დღე) · +3 — ანგარიში 24 საათზე ახალია</p>
              {d.suspicious.map(p => <QuickPersonCard key={p.id} p={p} />)}
            </div>
          );
          const reports = d.reports.filter(r => rank >= 1 || !read.has(r.id));
          return reports.length === 0 ? <EmptyState icon="check" title="ღია ჩივილი არ არის" /> : (
            <div className="mx-list">
              {reports.map(r => (
                <ReportCard key={r.id} onRead={rank >= 1 ? undefined : () => markRead(r.id)} r={{
                  id: r.id, reason: r.reason, status: r.status, createdAt: r.createdAt, reporterName: r.reporterName, targetId: r.targetId, targetName: r.targetName,
                  details: r.details, autoFlag: r.autoFlag, assignee: r.assignedToId === d.me.id ? 'შენთან' : r.assignedToName, targetOnline: r.targetOnline,
                  canSanction: r.targetActable && !r.targetBanned, muted: r.targetMuted,
                }} />
              ))}
            </div>
          );
        }}
      </Loaded>
    );
  };

  return (
    <BottomSheet open layer={8600} onClose={close} testId="modq-sheet" lead={<span className="mx mx-emblem">🛡</span>}
      title="სწრაფი პანელი" subtitle={LEVEL_NAME[ov.data?.me.level ?? ''] ?? 'მოდერაცია'}
      footer={<>
        <Button variant="secondary" onClick={() => { setHidden(true); close(); }}>დაპატარავება</Button>
        <Button accent="#ff5c7a" data-testid="modq-full" onClick={() => setFull(true)}>სრული პანელი</Button>
      </>}>
      <div className="mx">
        <div className="mx-qtabs" role="tablist" data-testid="modq-tabs">
          {TABS.filter(t => t.id !== 'room' || inRoom).map(t => (
            <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={current === t.id} onClick={() => setTab(t.id)}>
              <span aria-hidden style={{ fontSize: 16 }}>{t.icon}</span>{t.label}
              {badge(t.id) > 0 && <span className="mx-count">{badge(t.id) > 99 ? '99+' : badge(t.id)}</span>}
            </button>
          ))}
          <IconButton icon="refresh" label="განახლება" variant="soft" style={{ width: '100%', borderRadius: 12, height: 'auto', minHeight: 52 }}
            onClick={() => useModQuickStore.getState().bump()} />
        </div>
        <div className="mx-sheet-body">{body()}</div>
      </div>
    </BottomSheet>
  );
}
