/** The full moderator panel: a full-screen layer above everything (games included), with its own close. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, IconButton, useOverlay, type IconName } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import { useModQuickStore } from '@/store/modQuickStore';
import { Tag, call, useLoad, useRank } from './modUi';
import { LEVEL_NAME } from './modShared';
import { OverviewTab, TablesTab } from './OverviewTab';
import { PeopleTab } from './PeopleTab';
import { ReportsTab } from './ReportsTab';
import { MoreTab } from './MoreTab';
import { useStealth } from './OwnerTools';

export type ConsoleTab = 'home' | 'tables' | 'people' | 'reports' | 'more';
const NAV: Array<{ id: ConsoleTab; label: string; icon: IconName }> = [
  { id: 'home', label: 'მიმოხილვა', icon: 'home' }, { id: 'tables', label: 'მაგიდები', icon: 'gamepad' },
  { id: 'people', label: 'ხალხი', icon: 'users' }, { id: 'reports', label: 'ჩივილები', icon: 'flag' }, { id: 'more', label: 'მეტი', icon: 'menu' },
];
let lastTab: ConsoleTab = 'home';

export default function ModConsole() {
  const rank = useRank();
  const level = useAuthStore(s => s.profile?.moderatorLevel);
  const openReports = useModQuickStore(s => s.counts?.openReports ?? 0);
  const [tab, setTabState] = useState<ConsoleTab>(lastTab);
  const setTab = (t: ConsoleTab) => { lastTab = t; setTabState(t); };
  const close = () => useModQuickStore.getState().setFull(false);
  // Escape closes what is on top: the sheets close themselves.
  const ref = useOverlay(true, () => { const s = useModQuickStore.getState(); if (!s.card && !s.ask && !s.room) close(); });
  const stealth = useStealth(rank >= 3);
  const maintenance = useLoad(() => call<{ enabled: boolean }>('mod:get_maintenance'), 'maintenance').data?.enabled;

  return createPortal(
    <div ref={ref} className="mx mx-root vmk" role="dialog" aria-modal="true" aria-label="მოდერაციის პანელი" data-testid="mx-console" tabIndex={-1}
      // React bubbles through portals: the table's own tap and swipe handlers must not hear the panel.
      onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      <header className="mx-top mx-col">
        <span className="mx-emblem" aria-hidden>🛡</span>
        <div className="mx-grow">
          <h1>მოდერაცია</h1>
          <span className="mx-tags" style={{ margin: 0 }}>
            <Tag tone={rank >= 3 ? 'warn' : 'info'}>{LEVEL_NAME[level ?? ''] ?? 'მოდერატორი'}</Tag>
            {stealth.ghost ? <Tag tone="info" icon="eye">მოჩვენება</Tag> : stealth.invisible ? <Tag tone="good" icon="eye">უხილავი</Tag> : null}
            {stealth.offline && <Tag icon="wifiOff">ოფლაინ</Tag>}
            {maintenance && <Tag tone="warn" icon="alert">ტექ. რეჟიმი</Tag>}
          </span>
        </div>
        <IconButton icon="refresh" label="განახლება" variant="soft" onClick={() => useModQuickStore.getState().bump()} />
        <IconButton icon="close" label="დახურვა" variant="soft" onClick={close} data-testid="mx-close" />
      </header>
      <main className="mx-scroll" key={tab}>
        <div className="mx-pane mx-col">
          {tab === 'home' && <OverviewTab go={setTab} onLeave={close} />}
          {tab === 'tables' && <TablesTab />}
          {tab === 'people' && <PeopleTab />}
          {tab === 'reports' && <ReportsTab />}
          {tab === 'more' && <MoreTab stealth={stealth} onLeave={close} />}
        </div>
      </main>
      <nav className="mx-nav" aria-label="განყოფილებები">
        <div className="mx-col">
          {NAV.map(n => (
            <button key={n.id} type="button" data-testid={`mx-nav-${n.id}`} aria-current={tab === n.id ? 'page' : undefined} onClick={() => setTab(n.id)}>
              <Icon name={n.icon} size={20} />{n.label}
              {n.id === 'reports' && openReports > 0 && <span className="mx-count">{openReports > 99 ? '99+' : openReports}</span>}
            </button>
          ))}
        </div>
      </nav>
    </div>, document.body);
}
