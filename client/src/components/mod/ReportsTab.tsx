/** The report queue with its context, the appeals and the M.A.R.S. record reports. */
import { useState } from 'react';
import { Button, Chip, SegmentedControl } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import { useModQuickStore } from '@/store/modQuickStore';
import type { Report } from '@/types/index';
import { Loaded, PersonRow, Tag, call, useDo, useLoad, useRank } from './modUi';
import { ReportCard } from './lists';
import { REPORT_STATUS, ago } from './modShared';

type View = 'queue' | 'appeals' | 'mars';

export function ReportsTab() {
  const [view, setView] = useState<View>('queue');
  return (
    <>
      <SegmentedControl label="ჩივილები" accent="#ff5c7a" value={view} onChange={setView}
        options={[{ value: 'queue', label: 'რიგი' }, { value: 'appeals', label: 'გასაჩივრება' }, { value: 'mars', label: 'M.A.R.S.' }]} />
      {view === 'queue' && <Queue />}
      {view === 'appeals' && <Appeals />}
      {view === 'mars' && <Mars />}
    </>
  );
}

const STATUSES = ['open', 'reviewing', 'resolved', 'rejected', 'all'] as const;

function Queue() {
  const me = useAuthStore(s => s.profile?.id);
  const [filter, setFilter] = useState<typeof STATUSES[number]>('open');
  const [shown, setShown] = useState(30);
  const list = useLoad(() => call<Report[]>('mod:get_reports'), 'reports', 30_000);
  return (
    <Loaded data={list.data} error={list.error} retry={list.reload}>
      {all => {
        const rows = all.filter(r => filter === 'all' || r.status === filter);
        return (
          <>
            <div className="mx-chips" role="radiogroup" aria-label="სტატუსი">
              {STATUSES.map(s => <Chip key={s} role="radio" accent="#ff5c7a" selected={filter === s} onClick={() => { setFilter(s); setShown(30); }}>
                {s === 'all' ? 'ყველა' : `${REPORT_STATUS[s]} ${all.filter(r => r.status === s).length}`}
              </Chip>)}
            </div>
            {rows.length === 0 ? <Loaded data={rows} error={null} retry={list.reload} isEmpty={() => true} empty="ასეთი ჩივილი არ არის" emptyIcon="check">{() => null}</Loaded> : (
              <div className="mx-list">
                {rows.slice(0, shown).map(r => (
                  <ReportCard key={r.id} r={{
                    id: r.id, reason: r.reason, status: r.status, createdAt: r.createdAt, reporterName: r.reporterName, targetId: r.reportedPlayerId, targetName: r.reportedName,
                    details: r.details, autoFlag: r.autoFlag ?? null, evidence: r.evidence, canSanction: r.reportedPlayerId !== me && (r.status === 'open' || r.status === 'reviewing'),
                    assignee: r.assignedModeratorId ? (r.assignedModeratorId === me ? 'შენთან' : 'განიხილება') : null,
                  }} />
                ))}
                {rows.length > shown && <Button variant="secondary" onClick={() => setShown(shown + 30)}>მეტის ჩვენება ({rows.length - shown})</Button>}
              </div>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

interface Appeal { id: string; playerId: string; playerName: string; kind: 'ban' | 'mute'; body: string; createdAt: number }

function Appeals() {
  const { openCard, setAsk } = useModQuickStore.getState();
  const list = useLoad(() => call<Appeal[]>('appeal:list', { status: 'open' }), 'appeals');
  const decide = (a: Appeal, grant: boolean) => setAsk({
    kind: 'confirm', title: `${grant ? 'დაკმაყოფილება' : 'უარყოფა'} · ${a.playerName}`,
    text: grant ? 'შეზღუდვა მოიხსნება.' : 'შეზღუდვა ძალაში დარჩება.', confirm: grant ? 'დააკმაყოფილე' : 'უარყავი', danger: !grant,
    input: { label: 'რას ეუბნები მოთამაშეს?', max: 500 },
    run: async decision => { await call('appeal:decide', { appealId: a.id, grant, decision }); return grant ? 'გასაჩივრება დაკმაყოფილდა' : 'გასაჩივრება უარყოფილია'; },
  });
  return (
    <Loaded data={list.data} error={list.error} retry={list.reload} isEmpty={d => d.length === 0} empty="ღია გასაჩივრება არ არის" emptyIcon="check">
      {rows => (
        <div className="mx-list">
          {rows.map(a => (
            <div key={a.id} className="mx-card">
              <PersonRow name={a.playerName} sub={`${a.kind === 'ban' ? 'ასაჩივრებს ბანს' : 'ასაჩივრებს მუტს'} · ${ago(a.createdAt)}`} onClick={() => openCard(a.playerId, a.playerName)} />
              <p className="mx-text mx-wrap">{a.body}</p>
              <div className="mx-actions">
                <Button size="sm" variant="tonal" accent="#3ddc97" icon="check" onClick={() => decide(a, true)}>დაკმაყოფილება</Button>
                <Button size="sm" variant="secondary" icon="close" onClick={() => decide(a, false)}>უარყოფა</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Loaded>
  );
}

const MARS_REASON: Record<string, string> = {
  alive: 'ეს ადამიანი ცოცხალია', not_authorised: 'შემქმნელს უფლება არ აქვს', false_info: 'მცდარი ინფორმაცია',
  offensive: 'შეურაცხმყოფელი', duplicate: 'დუბლიკატი', other: 'სხვა',
};
interface MarsReport { id: string; subjectId: string; designation?: string; code?: string; kind?: string; hidden?: boolean; reason: string; note?: string; reporterName?: string; reporterId: string; stewardName?: string }

function Mars() {
  const rank = useRank();
  const { setAsk } = useModQuickStore.getState();
  const { busy, run } = useDo();
  const list = useLoad(() => call<MarsReport[]>('mars:reports', { status: 'open' }), 'mars');
  return (
    <>
      <p className="mx-note">M.A.R.S. ჩანაწერები ქვეყნდება მაშინვე. ორი დამოუკიდებელი „ეს ადამიანი ცოცხალია“ ჩანაწერს განხილვამდე ავტომატურად მალავს. დამალვა მონაცემებს არ შლის — აღდგენა ყოველთვის შეიძლება.</p>
      <Loaded data={list.data} error={list.error} retry={list.reload} isEmpty={d => d.length === 0} empty="ღია M.A.R.S. ჩივილი არ არის" emptyIcon="check">
        {rows => (
          <div className="mx-list">
            {rows.map(r => (
              <div key={r.id} className="mx-card">
                <b className="mx-name">{r.designation || '—'} {r.code ? `#${r.code}` : ''}</b>
                <span className="mx-tags">
                  <Tag tone="danger">{MARS_REASON[r.reason] ?? r.reason}</Tag>
                  {r.kind === 'memorial' && <Tag tone="info">მემორიალი</Tag>}
                  {r.hidden && <Tag tone="warn" icon="lock">დამალულია</Tag>}
                </span>
                {r.note && <p className="mx-text">{r.note}</p>}
                <span className="mx-sub">ჩივის: {r.reporterName || r.reporterId} · ჩანაწერს უვლის: {r.stewardName || '—'}</span>
                {rank >= 1 ? (
                  <div className="mx-actions">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run('mars:report_resolve', { reportId: r.id, action: 'dismiss' }, 'ჩივილი უარყოფილია')}>უსაფუძვლოა</Button>
                    <Button size="sm" variant="danger" onClick={() => setAsk({
                      kind: 'confirm', title: 'ჩანაწერის დამალვა', text: `${r.designation || r.code} — ჩანაწერი აღარ გამოჩნდება.`, confirm: 'დამალე', danger: true,
                      run: async () => { await call('mars:report_resolve', { reportId: r.id, action: 'remove' }); return 'ჩანაწერი დაიმალა'; },
                    })}>დამალვა</Button>
                    {r.hidden && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run('mars:record_restore', { subjectId: r.subjectId }, 'ჩანაწერი აღდგა')}>აღდგენა</Button>}
                  </div>
                ) : <p className="mx-note">გადაწყვეტა შეუძლია უფროს მოდერატორს და ზემოთ.</p>}
              </div>
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}
