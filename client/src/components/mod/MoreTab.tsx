/** Everything that is not daily work, one tap further: log, statistics, announcements and the owner's tools. */
import { useState } from 'react';
import { Button, Chip, EmptyState, Icon, IconButton, SegmentedControl, Toggle, type IconName } from '@/components/ui/kit';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { useModQuickStore } from '@/store/modQuickStore';
import { useVerifiedStore } from '@/store/verifiedStore';
import type { ModLog, PlayerProfilePublic } from '@/types/index';
import { Head, LogRow, Loaded, PersonRow, Tag, call, useLoad, useRank } from './modUi';
import { LOG_GROUPS, describeLog, fmtDate, type LogGroup } from './modShared';
import { StealthPage, TerminalPage, type Stealth } from './OwnerTools';

type Page = 'log' | 'announce' | 'stats' | 'verify' | 'stealth' | 'terminal';
const PAGES: Array<{ id: Page; title: string; hint: string; icon: IconName; rank: number }> = [
  { id: 'log', title: 'მოქმედებების ჟურნალი', hint: 'ვინ, რა და როდის', icon: 'clock', rank: 2 },
  { id: 'announce', title: 'განცხადებები', hint: 'შეტყობინება ყველას, ტექნიკური რეჟიმი', icon: 'bell', rank: 1 },
  { id: 'stats', title: 'მოდერატორების სტატისტიკა', hint: 'მოქმედებები და გაუქმებული ბანები', icon: 'trophy', rank: 0 },
  { id: 'verify', title: 'ვერიფიკაცია', hint: 'ლურჯი ბეჯი', icon: 'star', rank: 3 },
  { id: 'stealth', title: 'ფარული რეჟიმი', hint: 'ოფლაინ, უხილავი, პირადი ოთახები', icon: 'eye', rank: 3 },
  { id: 'terminal', title: 'ტერმინალი', hint: 'მფლობელის კონსოლი', icon: 'settings', rank: 3 },
];
let lastPage: Page | null = null;

export function MoreTab({ stealth, onLeave }: { stealth: Stealth; onLeave: () => void }) {
  const rank = useRank();
  const [page, setPageState] = useState<Page | null>(lastPage);
  const setPage = (p: Page | null) => { lastPage = p; setPageState(p); };
  const meta = PAGES.find(p => p.id === page && rank >= p.rank);
  if (!meta) return (
    <div className="mx-list">
      {PAGES.filter(p => rank >= p.rank).map(p => (
        <button key={p.id} type="button" className="mx-row" data-testid={`mx-more-${p.id}`} onClick={() => setPage(p.id)}>
          <span className="mx-ico"><Icon name={p.icon} size={18} /></span>
          <span className="mx-grow"><b className="mx-name">{p.title}</b><span className="mx-sub">{p.hint}</span></span>
          <Icon name="chevronRight" size={16} style={{ opacity: .45 }} />
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="mx-inline" style={{ alignItems: 'center' }}>
        <IconButton icon="back" label="უკან" variant="soft" onClick={() => setPage(null)} data-testid="mx-back" />
        <b className="mx-name">{meta.title}</b>
      </div>
      {meta.id === 'log' && <LogPage />}
      {meta.id === 'announce' && <AnnouncePage />}
      {meta.id === 'stats' && <StatsPage />}
      {meta.id === 'verify' && <VerifyPage />}
      {meta.id === 'stealth' && <StealthPage stealth={stealth} onLeave={onLeave} />}
      {meta.id === 'terminal' && <TerminalPage />}
    </>
  );
}

function LogPage() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<LogGroup | 'all'>('all');
  const [by, setBy] = useState('');
  const [shown, setShown] = useState(50);
  const list = useLoad(() => call<ModLog[]>('mod:get_logs'), 'logs', 30_000);
  return (
    <>
      <input className="mx-input" value={q} placeholder="ძებნა ჟურნალში…" data-testid="mx-log-search" onChange={e => { setQ(e.target.value); setShown(50); }} />
      <div className="mx-chips" role="radiogroup" aria-label="ტიპი">
        {[{ id: 'all' as const, label: 'ყველა' }, ...LOG_GROUPS].map(g => <Chip key={g.id} role="radio" accent="#ff5c7a" selected={group === g.id} onClick={() => { setGroup(g.id); setShown(50); }}>{g.label}</Chip>)}
      </div>
      <Loaded data={list.data} error={list.error} retry={list.reload}>
        {all => {
          const names = [...new Set(all.map(l => l.moderatorName))].slice(0, 30);
          const needle = q.trim().toLowerCase();
          const rows = all.filter(l => {
            const t = describeLog({ action: l.actionType, reason: l.reason, targetName: l.targetName });
            return (group === 'all' || t.group === group) && (!by || l.moderatorName === by)
              && (!needle || [l.moderatorName, l.targetName, t.verb, t.note].some(s => s.toLowerCase().includes(needle)));
          });
          return (
            <>
              {names.length > 1 && (
                <select className="mx-input" value={by} aria-label="მოდერატორი" onChange={e => { setBy(e.target.value); setShown(50); }}>
                  <option value="">ყველა მოდერატორი</option>
                  {names.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              )}
              {rows.length === 0 ? <EmptyState icon="clock" title="ჩანაწერი არ არის" /> : (
                <div className="mx-list" data-testid="mx-logs">
                  {rows.slice(0, shown).map(l => <LogRow key={l.id} showDate={fmtDate(l.createdAt)} log={{
                    id: l.id, action: l.actionType, by: l.moderatorName, targetId: l.targetPlayerId, targetName: l.targetName, reason: l.reason, duration: l.duration, at: l.createdAt,
                  }} />)}
                  {rows.length > shown && <Button variant="secondary" onClick={() => setShown(shown + 100)}>მეტის ჩვენება ({rows.length - shown})</Button>}
                </div>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function AnnouncePage() {
  const rank = useRank();
  const { setAsk, say } = useModQuickStore.getState();
  const [all, setAll] = useState('');
  const [rooms, setRooms] = useState('');
  const [style, setStyle] = useState<'banner' | 'popup'>('banner');
  const maint = useLoad(() => call<{ enabled: boolean }>('mod:get_maintenance'), 'maintenance');
  const on = !!maint.data?.enabled;
  return (
    <>
      <div className="mx-card">
        <Head>ყველა მომხმარებელს</Head>
        <p className="mx-note">გამოჩნდება ყველა ეკრანზე, ვინც ახლა აპშია.</p>
        <textarea className="mx-area" value={all} maxLength={300} placeholder="განცხადების ტექსტი…" data-testid="mx-announce" onChange={e => setAll(e.target.value)} />
        <SegmentedControl label="სახე" accent="#ff5c7a" value={style} onChange={setStyle} options={[{ value: 'banner', label: 'ბანერი ზემოთ' }, { value: 'popup', label: 'ფანჯარა' }]} />
        <Button accent="#ff5c7a" icon="send" disabled={!all.trim()} onClick={() => setAsk({
          kind: 'confirm', title: 'განცხადება ყველას', text: `„${all.trim()}“`, confirm: 'გაგზავნა',
          run: async () => { await call('mod:announce', { message: all.trim(), style }); setAll(''); return 'განცხადება გაიგზავნა'; },
        })}>გაგზავნა</Button>
      </div>
      <div className="mx-card">
        <Head>მაფიის ყველა ოთახს</Head>
        <textarea className="mx-area" value={rooms} maxLength={300} placeholder="შეტყობინება ოთახების ჩატში…" onChange={e => setRooms(e.target.value)} />
        <Button variant="secondary" icon="chat" disabled={!rooms.trim()} onClick={() => setAsk({
          kind: 'confirm', title: 'შეტყობინება ყველა ოთახს', text: `„${rooms.trim()}“`, confirm: 'გაგზავნა',
          run: async () => { await call('mod:broadcast', { message: rooms.trim() }); setRooms(''); return 'შეტყობინება გაიგზავნა'; },
        })}>ოთახებში გაგზავნა</Button>
      </div>
      <div className="mx-card" data-tone={on ? 'warn' : undefined}>
        {rank >= 2 ? (
          <Toggle checked={on} label="ტექნიკური რეჟიმი" hint="მოთამაშეები ოთახს ვერ შექმნიან და ვერ შევლენ" accent="#ffc15a" disabled={!maint.data} testId="mx-maintenance"
            onChange={enabled => setAsk({
              kind: 'confirm', title: enabled ? 'ტექნიკური რეჟიმის ჩართვა' : 'ტექნიკური რეჟიმის გამორთვა', danger: enabled,
              text: enabled ? 'არამოდერატორები ოთახის შექმნას და შესვლას ვეღარ შეძლებენ.' : 'ყველა ისევ შეძლებს თამაშს.', confirm: enabled ? 'ჩართე' : 'გამორთე',
              run: async () => { await call('mod:toggle_maintenance', { enabled }); say(enabled ? 'ტექნიკური რეჟიმი ჩაირთო' : 'ტექნიკური რეჟიმი გამოირთო'); },
            })} />
        ) : <p className="mx-note">ტექნიკური რეჟიმი: {on ? 'ჩართულია' : 'გამორთულია'} (ცვლის მხოლოდ ადმინი და მფლობელი).</p>}
      </div>
    </>
  );
}

interface ModStat { moderatorId: string; moderatorName: string; actions: number; bans: number; overturned: number }
function StatsPage() {
  const list = useLoad(() => call<ModStat[]>('mod:stats'), 'stats');
  return (
    <Loaded data={list.data} error={list.error} retry={list.reload} isEmpty={d => d.length === 0} empty="ჯერ არაფერია">
      {rows => (
        <div className="mx-list">
          {rows.map(m => (
            <PersonRow key={m.moderatorId} name={m.moderatorName} sub={`${m.actions} მოქმედება · ${m.bans} ბანი`}
              trail={m.overturned > 0 ? <Tag tone="danger">{m.overturned} გაუქმდა</Tag> : <Tag>0 გაუქმდა</Tag>} />
          ))}
        </div>
      )}
    </Loaded>
  );
}

interface Verified { id: string; username: string; tier: string }
function VerifyPage() {
  const { setAsk } = useModQuickStore.getState();
  const [q, setQ] = useState('');
  const list = useLoad(() => call<Verified[]>('verify:list'), 'verified');
  const players = useLoad(() => call<PlayerProfilePublic[]>('mod:get_players'), 'players');
  const set = (id: string, name: string, tier: 'vip' | null) => setAsk({
    kind: 'confirm', title: tier ? 'ლურჯი ბეჯის მინიჭება' : 'ბეჯის მოხსნა', text: name, confirm: tier ? 'მიანიჭე' : 'მოხსენი', danger: !tier,
    run: async () => {
      await call('verify:set', { targetProfileId: id, tier });
      useVerifiedStore.getState().setLocal(id, tier); // the badge changes everywhere in this session without a reload
      return tier ? 'ლურჯი ბეჯი მიენიჭა' : 'ბეჯი მოეხსნა';
    },
  });
  const needle = q.trim().toLowerCase();
  return (
    <>
      <p className="mx-note">ლურჯი ბეჯი ენიჭება ხელით. ოქროსფერი მფლობელის როლიდან მოდის და აქ არ იმართება.</p>
      <input className="mx-input" value={q} placeholder="მოძებნე სახელი…" onChange={e => setQ(e.target.value)} />
      {needle.length >= 2 && (
        <Loaded data={players.data} error={players.error} retry={players.reload}>
          {all => {
            const found = all.filter(p => p.username.toLowerCase().includes(needle) && !list.data?.some(v => v.id === p.id)).slice(0, 12);
            return found.length === 0 ? <EmptyState icon="search" title="ვერ მოიძებნა" /> : (
              <div className="mx-list">{found.map(p => <PersonRow pid={p.id} key={p.id} name={p.username} src={p.avatarUrl} trail={<Button size="sm" variant="tonal" accent="#5ab0ff" onClick={() => set(p.id, p.username, 'vip')}>მინიჭება</Button>} />)}</div>
            );
          }}
        </Loaded>
      )}
      <Head>ვერიფიცირებულები{list.data ? ` · ${list.data.length}` : ''}</Head>
      <Loaded data={list.data} error={list.error} retry={list.reload} isEmpty={d => d.length === 0} empty="სია ცარიელია">
        {rows => (
          <div className="mx-list">
            {rows.map(v => (
              <PersonRow key={v.id} name={v.username} tags={<><VerifiedBadge size={14} tone={v.tier === 'owner' ? 'owner' : 'staff'} /><Tag tone={v.tier === 'owner' ? 'warn' : 'info'}>{v.tier === 'owner' ? 'მფლობელი' : 'VIP'}</Tag></>}
                trail={v.tier === 'owner' ? <span /> : <Button size="sm" variant="secondary" onClick={() => set(v.id, v.username, null)}>მოხსნა</Button>} />
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}
