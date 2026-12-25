/** Players: the whole list with filters and search, and everything that is restricted right now. */
import { useState } from 'react';
import { Button, Chip, SegmentedControl } from '@/components/ui/kit';
import { useModQuickStore } from '@/store/modQuickStore';
import type { PlayerProfilePublic } from '@/types/index';
import { LevelTag, Loaded, PersonRow, Tag, call, useLoad } from './modUi';
import { RestrictionList, SearchResults } from './lists';
import { ago } from './modShared';

type Filter = 'online' | 'spectating' | 'staff';
const FILTERS: Array<[Filter, string]> = [['online', 'ონლაინ'], ['spectating', 'უყურებს'], ['staff', 'პერსონალი']];

const matches = (p: PlayerProfilePublic, raw: string) => {
  const q = raw.trim().toLowerCase().replace(/^#/, '').replace(/^vm-/, '');
  return !q || p.username.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || (p.publicId != null && String(p.publicId).includes(q))
    || (p.friendCode ?? '').toLowerCase().replace(/^vm-/, '').includes(q);
};

export function PeopleTab() {
  const openCard = useModQuickStore(s => s.openCard);
  const [view, setView] = useState<'all' | 'restr'>('all');
  const [q, setQ] = useState('');
  const [on, setOn] = useState<Set<Filter>>(new Set());
  const [shown, setShown] = useState(40);
  const list = useLoad(() => call<PlayerProfilePublic[]>('mod:get_players'), 'players');
  const toggle = (f: Filter) => setOn(prev => { const n = new Set(prev); if (!n.delete(f)) n.add(f); return n; });
  return (
    <>
      <SegmentedControl label="ხალხი" accent="#ff5c7a" value={view} onChange={setView} options={[{ value: 'all', label: 'მოთამაშეები' }, { value: 'restr', label: 'შეზღუდულები' }]} />
      {view === 'restr' ? <RestrictionList /> : (
        <>
          <input className="mx-input" value={q} placeholder="სახელი, #ID ან კოდი…" data-testid="mx-people-search" onChange={e => { setQ(e.target.value); setShown(40); }} />
          <div className="mx-chips">{FILTERS.map(([f, label]) => <Chip key={f} accent="#ff5c7a" selected={on.has(f)} onClick={() => toggle(f)}>{label}</Chip>)}</div>
          <Loaded data={list.data} error={list.error} retry={list.reload}>
            {all => {
              const rows = all.filter(p => matches(p, q) && (!on.has('online') || p.isOnline) && (!on.has('spectating') || p.playerStatus === 'spectating') && (!on.has('staff') || p.isModerator));
              // Nothing among the listed accounts: ask the server, which searches every account.
              if (!rows.length) return <SearchResults q={q} />;
              return (
                <div className="mx-list" data-testid="mx-people">
                  <p className="mx-note">{rows.length} მოთამაშე</p>
                  {rows.slice(0, shown).map(p => (
                    <PersonRow pid={p.id} key={p.id} name={p.username} src={p.avatarUrl} presence={p.isOnline ? 'online' : 'offline'}
                      sub={<>
                        {`${p.publicId != null ? `#${p.publicId} · ` : ''}დონე ${p.level ?? 1} · ${p.stats.gamesPlayed} თამაში`}
                        <span style={{ display: 'block' }} data-testid="mx-seen">{p.isOnline ? 'ახლა ონლაინ' : p.lastSeenAt ? `ბოლოს იყო: ${ago(p.lastSeenAt)}` : 'ბოლო შემოსვლა უცნობია'}</span>
                      </>}
                      tags={p.isModerator || p.playerStatus === 'in_game' || p.playerStatus === 'spectating' ? <>
                        <LevelTag level={p.moderatorLevel} />
                        {p.playerStatus === 'in_game' && <Tag tone="info">თამაშობს</Tag>}
                        {p.playerStatus === 'spectating' && <Tag tone="warn">უყურებს</Tag>}
                      </> : undefined}
                      onClick={() => openCard(p.id, p.username)} />
                  ))}
                  {rows.length > shown && <Button variant="secondary" onClick={() => setShown(shown + 60)}>მეტის ჩვენება ({rows.length - shown})</Button>}
                </div>
              );
            }}
          </Loaded>
        </>
      )}
    </>
  );
}
