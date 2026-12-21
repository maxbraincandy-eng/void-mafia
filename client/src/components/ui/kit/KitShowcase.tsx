import { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { ThemeProvider } from '../ThemeProvider';
import '@/styles/globals.css';
import {
  Icon, ICON_NAMES, Button, IconButton, Card, Chip, FilterChips, Badge, StatusPill, RoomRow, Modal, BottomSheet, TopBar, SegmentedControl,
  Toggle, NumberStepper, Field, Input, CodeInput, Skeleton, SkeletonRow, EmptyState, ErrorState, Toast, ProgressBar, Avatar,
} from './index';

/** DEV ONLY (`/?uikit`): every kit primitive on one page. Never imported by the app. */
function Section({ t, children }: { t: string; children: React.ReactNode }) {
  return <section style={{ padding: '14px 16px' }}><p style={{ margin: '0 0 10px', fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--vm-text-3)' }}>{t}</p><div style={{ display: 'grid', gap: 10 }}>{children}</div></section>;
}
function Showcase() {
  const [seg, setSeg] = useState('a'); const [chip, setChip] = useState('all'); const [on, setOn] = useState(true);
  const [n, setN] = useState(6); const [code, setCode] = useState('AB'); const [sheet, setSheet] = useState(false); const [modal, setModal] = useState(false);
  return (
    <div className="vm-ui" style={{ minHeight: '100dvh', background: 'var(--vm-bg-page)', color: 'var(--vm-text)', paddingBottom: 40 }}>
      <TopBar title="UI kit" subtitle="Phase 1 foundation" onBack={() => {}} sticky actions={<><IconButton icon="share" label="გაზიარება" /><IconButton icon="more" label="მეტი" /></>} />
      <Section t="Buttons">
        <Button block icon="play">თამაშის დაწყება</Button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button variant="secondary">მეორადი</Button><Button variant="tonal">ტონალური</Button><Button variant="ghost">ჩუმი</Button><Button variant="danger" icon="trash">წაშლა</Button></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button size="sm" accent="#c0272d">პატარა</Button><Button loading>იტვირთება</Button><Button disabled>გამორთული</Button><Button size="lg" accent="#25c8f2">დიდი · Codenames</Button></div>
        <div style={{ display: 'flex', gap: 4 }}><IconButton icon="back" label="უკან" variant="soft" /><IconButton icon="mic" label="მიკი" variant="tonal" /><IconButton icon="bell" label="ზარი" size="sm" /><IconButton icon="settings" label="პარამეტრები" /></div>
      </Section>
      <Section t="Chips · Badges · Status">
        <FilterChips value={chip} onChange={setChip} label="ფილტრი" options={[{ value: 'all', label: 'ყველა', count: 12 }, { value: 'open', label: 'ღია', icon: 'globe' }, { value: 'live', label: 'მიმდინარე' }, { value: 'mine', label: 'ჩემი', icon: 'star' }, { value: 'priv', label: 'პირადი', icon: 'lock' }]} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Badge>3</Badge><Badge tone="danger">12</Badge><Badge tone="success">ახალი</Badge><Badge tone="gold">VIP</Badge><Badge dot tone="danger" /><StatusPill tone="live">მიმდინარეობს</StatusPill><StatusPill tone="open">ღიაა</StatusPill><StatusPill tone="warn">სავსეა</StatusPill><StatusPill icon="lock" tone="accent">პირადი</StatusPill><StatusPill dot={false}>ლობი</StatusPill></div>
      </Section>
      <Section t="Cards · room rows">
        <Card><b>ჩვეულებრივი ბარათი</b><div style={{ color: 'var(--vm-text-3)', fontSize: 13 }}>ტექსტი ბარათში</div></Card>
        <Card variant="elevated" onClick={() => {}}>Elevated · tappable</Card>
        <Card variant="glow" accent="#4d9fff">Glow · per-game accent</Card>
        <RoomRow accent="#4d9fff" lead={<Avatar name="ნიკა" emoji="🦊" size={40} presence="online" />} title="ნიკას ოთახი" code="K7QX2M" meta={[<><Icon name="users" size={13} />4/8</>]} status={<StatusPill tone="live">თამაშობენ</StatusPill>} action={<Button size="sm" variant="tonal">შესვლა</Button>} />
        <SkeletonRow count={2} />
      </Section>
      <Section t="Controls">
        <SegmentedControl value={seg} onChange={setSeg} label="რეჟიმი" options={[{ value: 'a', label: 'თამაში', icon: 'gamepad' }, { value: 'b', label: 'ყურება', icon: 'eye' }]} />
        <Toggle checked={on} onChange={setOn} icon="lock" label="პირადი ოთახი" hint="სიაში არ გამოჩნდება — შესვლა მხოლოდ კოდით" />
        <NumberStepper value={n} onChange={setN} min={2} max={12} format={v => `${v} მოთ.`} label="მოთამაშეები" />
        <Field label="მეტსახელი" hint="3-16 სიმბოლო"><Input icon="user" placeholder="შენი სახელი" /></Field>
        <Field label="კოდი" error="ასეთი ოთახი ვერ მოიძებნა"><CodeInput value={code} onChange={setCode} /></Field>
        <ProgressBar value={62} /><ProgressBar indeterminate />
      </Section>
      <Section t="States">
        <EmptyState icon="inbox" title="ღია ოთახი ჯერ არ არის" text="შექმენი პირველი და მოიწვიე მეგობრები." action={<Button size="sm">ოთახის შექმნა</Button>} />
        <ErrorState error={new Error('Failed to fetch')} onRetry={() => {}} />
        <div style={{ display: 'grid', gap: 8 }}><Toast inline tone="success">კოდი დაკოპირდა</Toast><Toast inline tone="warn">ადგილი დაგიჭირეს</Toast><Toast inline tone="danger" action={<Button size="sm" variant="ghost">თავიდან</Button>}>ვერ შეიცვალა</Toast></div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Skeleton w={40} h={40} circle /><Skeleton w="50%" /><Avatar name="გიო" size={44} presence="away" ring accent="#a855f7" /></div>
      </Section>
      <Section t="Overlays"><div style={{ display: 'flex', gap: 8 }}><Button variant="secondary" onClick={() => setSheet(true)}>BottomSheet</Button><Button variant="secondary" onClick={() => setModal(true)}>Modal</Button></div></Section>
      <Section t={`Icons (${ICON_NAMES.length})`}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 10, color: 'var(--vm-text-2)' }}>{ICON_NAMES.map(i => <Icon key={i} name={i} />)}</div></Section>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="პარამეტრები" footer={<><Button variant="secondary" onClick={() => setSheet(false)}>გაუქმება</Button><Button onClick={() => setSheet(false)}>შენახვა</Button></>}>
        <Toggle checked={on} onChange={setOn} label="ხმა" /><Field label="სახელი"><Input placeholder="…" /></Field>
      </BottomSheet>
      <Modal open={modal} onClose={() => setModal(false)} title="დადასტურება" footer={<><Button variant="secondary" onClick={() => setModal(false)}>არა</Button><Button variant="danger" onClick={() => setModal(false)}>გასვლა</Button></>}>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--vm-text-2)' }}>დარწმუნებული ხარ, რომ გინდა ოთახიდან გასვლა?</p>
      </Modal>
    </div>
  );
}
export function mountShowcase() {
  ReactDOM.createRoot(document.getElementById('root')!).render(<><ThemeProvider /><Showcase /></>);
}
