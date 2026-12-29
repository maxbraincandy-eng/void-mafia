/** Live view: the numbers, who is online and where, and every running table with what may be done to it. */
import { OwnerLiveTables } from '@/components/owner/LiveTables';
import { OwnerReports } from '@/components/owner/OwnerReports';
import { useState } from 'react';
import { Button, EmptyState, Icon } from '@/components/ui/kit';
import { useModQuickStore } from '@/store/modQuickStore';
import type { DashboardStats, Phase } from '@/types/index';
import { Head, LevelTag, Loaded, PersonRow, Tag, call, useDo, useLoad, useRank } from './modUi';
import { PHASE_NAME, fmtDur, type Board, type BoardTable } from './modShared';
import type { ConsoleTab } from './ModConsole';

const useBoard = () => useLoad(() => call<Board>('modq:tables'), 'board', 12_000);

export function OverviewTab({ go, onLeave }: { go: (t: ConsoleTab) => void; onLeave: () => void }) {
  const openCard = useModQuickStore(s => s.openCard);
  const stats = useLoad(() => call<DashboardStats>('mod:get_dashboard'), 'dashboard', 20_000);
  const board = useBoard();
  const [all, setAll] = useState(false);
  const d = stats.data;
  const tile = (label: string, value: string | number | undefined, to?: ConsoleTab, tone?: 'danger' | 'good') => {
    const body = <><b>{value ?? '—'}</b><span>{label}</span></>;
    return to ? <button type="button" className="mx-tile" data-tone={tone} onClick={() => go(to)}>{body}</button> : <div className="mx-tile" data-tone={tone}>{body}</div>;
  };
  return (
    <>
      <OwnerLiveTables onEntered={onLeave} />
      <OwnerReports />
      <Loaded data={d} error={stats.error} retry={stats.reload}>
        {d => (
          <div className="mx-tiles" data-testid="mx-stats">
            {tile('ონლაინ', d.onlinePlayers, 'people', 'good')}
            {tile('მაგიდა ახლა', board.data?.tables.length, 'tables')}
            {tile('ღია ჩივილი', d.openReports, 'reports', d.openReports > 0 ? 'danger' : undefined)}
            {tile('ხმაში', d.voiceUsers ?? 0)}
            {tile('უყურებს', d.spectatingPlayers)}
            {tile('მაფიის ოთახი', d.activeRooms, 'tables')}
            {tile('ახალი დღეს', d.newUsersToday ?? 0)}
            {tile('ბანი 24 სთ-ში', d.recentBans)}
            {tile('პიკი ონლაინ', d.peakOnline ?? 0)}
            {tile('საშ. მატჩი', d.avgMatchSeconds ? fmtDur(d.avgMatchSeconds) : '—')}
          </div>
        )}
      </Loaded>
      <Head aside={board.data ? <Tag tone="good">{board.data.onlineTotal}</Tag> : null}>ახლა ონლაინ</Head>
      <Loaded data={board.data} error={board.error} retry={board.reload} isEmpty={b => b.online.length === 0} empty="ონლაინ არავინაა" emptyIcon="users">
        {b => (
          <div className="mx-list" data-testid="mx-online">
            {(all ? b.online : b.online.slice(0, 12)).map(p => (
              <PersonRow pid={p.id} key={p.id} name={p.username} src={p.avatarUrl} presence="online" sub={p.where ?? 'მენიუში'}
                tags={p.modLevel ? <LevelTag level={p.modLevel} /> : undefined} onClick={() => openCard(p.id, p.username)} />
            ))}
            {!all && b.online.length > 12 && <Button variant="secondary" onClick={() => setAll(true)}>ყველას ჩვენება ({b.online.length})</Button>}
          </div>
        )}
      </Loaded>
    </>
  );
}

export function TablesTab() {
  const { data, error, reload } = useBoard();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Loaded data={data} error={error} retry={reload}>
      {b => b.tables.length === 0 ? <EmptyState icon="gamepad" title="ახლა არცერთი მაგიდა არ არის" /> : (
        <div className="mx-list">
          <p className="mx-note">{b.tables.length} მაგიდა · {b.tables.reduce((n, t) => n + t.count, 0)} მოთამაშე · ახლდება თავისით</p>
          {b.tables.map(t => <TableCard key={t.key} t={t} open={open === t.key} toggle={() => setOpen(open === t.key ? null : t.key)} />)}
        </div>
      )}
    </Loaded>
  );
}

function TableCard({ t, open, toggle }: { t: BoardTable; open: boolean; toggle: () => void }) {
  const openCard = useModQuickStore(s => s.openCard);
  const watchers = t.people.filter(p => p.watching).length;
  // Other games have no code to tell two tables apart: the names do.
  const who = t.kind === 'table' ? t.people.filter(p => !p.watching).slice(0, 3).map(p => p.name).join(', ') : null;
  const meta = [who, t.code, t.phase ? PHASE_NAME[t.phase] ?? t.phase : null, t.kind === 'classic' && t.day ? `დღე ${t.day}` : null, t.host ? `ჰოსტი: ${t.host}` : null].filter(Boolean).join(' · ');
  return (
    <div className="mx-card" data-testid="mx-table" data-game={t.game}>
      <button type="button" className="mx-row" style={{ border: 0, background: 'transparent', padding: 0, minHeight: 44 }} aria-expanded={open} onClick={toggle}>
        <span className="mx-ico" aria-hidden>{t.emoji}</span>
        <span className="mx-grow">
          <b className="mx-name">{t.title}</b>
          {meta && <span className="mx-sub">{meta}</span>}
          <span className="mx-tags">
            <Tag tone="good" icon="users">{t.count}</Tag>
            {watchers > 0 && <Tag icon="eye">{watchers}</Tag>}
            {t.kind === 'hosted' && <Tag tone="info">ჰოსტი მართავს</Tag>}
            {t.private && <Tag tone="warn" icon="lock">პირადი</Tag>}
            {t.paused && <Tag tone="warn">შეჩერებული</Tag>}
          </span>
        </span>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} style={{ opacity: .5 }} />
      </button>
      {open && (
        <>
          {t.people.length === 0 && <p className="mx-note">პირადი მაგიდის მონაწილეები არ ჩანს.</p>}
          {t.people.map((p, i) => (
            <PersonRow key={p.profileId ?? i} name={p.name}
              sub={[p.seat != null ? `ადგილი ${p.seat}` : null, p.watching ? 'მაყურებელი' : null, p.connected ? null : 'კავშირგაწყვეტილი', p.profileId ? null : 'ბოტი / სტუმარი'].filter(Boolean).join(' · ') || undefined}
              onClick={p.profileId ? () => openCard(p.profileId!, p.name) : undefined} />
          ))}
          <Button accent="#ff5c7a" size="sm" icon="settings" data-testid="mx-room-open" onClick={() => useModQuickStore.getState().setRoom(t.key)}>ოთახის მართვა</Button>
          <TableActions t={t} />
        </>
      )}
    </div>
  );
}

const PHASES: Phase[] = ['night', 'morning', 'day', 'speech', 'voting'];

/** Only what the server can do to a table: classic mafia has all of it, hosted tables can be closed, other games neither. */
export function TableActions({ t }: { t: BoardTable }) {
  const rank = useRank();
  const { setAsk } = useModQuickStore.getState();
  const { busy, run } = useDo();
  const [phase, setPhase] = useState(false);
  if (!t.roomId) return <p className="mx-note">ამ თამაშის მაგიდას სერვერი მთლიანად ვერ ხურავს — იმოქმედე კონკრეტულ მოთამაშეზე.</p>;
  const roomId = t.roomId, name = t.code ?? t.title;
  const classic = t.kind === 'classic';
  const running = classic && t.phase !== 'lobby' && t.phase !== 'game_over';
  const withReason = (title: string, text: string, confirm: string, event: string, fallback: string, done: string) => setAsk({
    kind: 'confirm', title: `${title} · ${name}`, text, confirm, danger: true,
    input: { label: 'მიზეზი', placeholder: fallback, templates: ['წესების დარღვევა', 'შეუფერებელი შინაარსი', 'გაჭედილი ოთახი'] },
    run: async reason => { await call(event, { roomId, reason: reason || fallback }); return done; },
  });
  return (
    <>
      {running && (
        <div className="mx-actions">
          <Button size="sm" variant="secondary" icon={t.paused ? 'play' : 'clock'} disabled={busy}
            onClick={() => void run(t.paused ? 'mod:resume_timer' : 'mod:pause_timer', { roomId }, t.paused ? 'ტაიმერი გაგრძელდა' : 'ტაიმერი შეჩერდა')}>{t.paused ? 'გაგრძელება' : 'პაუზა'}</Button>
          <Button size="sm" variant="secondary" icon="micOff" onClick={() => setAsk({
            kind: 'confirm', title: `ოთახის ხმის გათიშვა · ${name}`, text: 'ყველას მიკროფონი გაეთიშება.', confirm: 'გათიშე', danger: true,
            run: async () => { await call('mod:voice_mute_room', { roomId, reason: 'მოდერატორის გადაწყვეტილება' }); return 'ოთახის ხმა გათიშულია'; },
          })}>ხმის გათიშვა</Button>
          {rank >= 2 && <Button size="sm" variant="secondary" icon="refresh" aria-expanded={phase} onClick={() => setPhase(!phase)}>ფაზა</Button>}
        </div>
      )}
      {running && phase && (
        <div className="mx-actions">
          {PHASES.map(p => <Button key={p} size="sm" variant="tonal" accent="#b48cff" onClick={() => setAsk({
            kind: 'confirm', title: `ფაზის შეცვლა · ${name}`, text: `თამაში გადავა ფაზაში „${PHASE_NAME[p]}“.`, confirm: 'შეცვალე', danger: true,
            run: async () => { await call('mod:force_phase', { roomId, phase: p }); return `ფაზა: ${PHASE_NAME[p]}`; },
          })}>{PHASE_NAME[p]}</Button>)}
        </div>
      )}
      <div className="mx-actions">
        {classic && <Button size="sm" variant="secondary" icon="chat" onClick={() => setAsk({
          kind: 'confirm', title: `შეტყობინება ოთახს · ${name}`, confirm: 'გაგზავნა',
          input: { label: 'ტექსტი', required: true, max: 300 },
          run: async message => { await call('mod:system_message', { roomId, message }); return 'შეტყობინება გაიგზავნა'; },
        })}>შეტყობინება</Button>}
        {running && rank >= 2 && <Button size="sm" variant="secondary" icon="stop" onClick={() => withReason('თამაშის შეწყვეტა', 'თამაში დასრულდება და ოთახი ლობიში დაბრუნდება.', 'შეწყვიტე', 'mod:terminate_game', 'წესების დარღვევა', 'თამაში შეწყდა')}>შეწყვეტა</Button>}
        {rank >= 2 && <Button size="sm" variant="danger" icon="trash" data-testid="mx-close-room" onClick={() => withReason('ოთახის დახურვა', 'ოთახი წაიშლება და ყველა გავა.', 'დახურე', 'mod:close_room', 'დახურა მოდერატორმა', 'ოთახი დახურულია')}>დახურვა</Button>}
      </div>
    </>
  );
}
