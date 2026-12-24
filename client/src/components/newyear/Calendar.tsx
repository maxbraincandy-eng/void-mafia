/** «საახალწლო კალენდარი»: the gift banner that opens it (feed, mafia home, profile) and the sheet with the boxes. */
import { useEffect, useState } from 'react';
import { BottomSheet, Button } from '@/components/ui/kit';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useAuthStore } from '@/store/authStore';
import { useNewYearStore, serverNow, type NyBox, type NyOpened } from '@/store/newYearStore';
import { emitWithAck } from '@/lib/socket';
import { isMafiaNewYear } from '@/lib/newYear';
import type { PlayerCosmetics, Res } from '@/types/index';
import { dayParts, leftText } from './logic';
import './newyear.css';

/** The calendar of the signed-in account, asked once and again when its day turns. */
function useCalendar() {
  const id = useAuthStore(s => s.profile?.id ?? '');
  const cal = useNewYearStore(s => (s.owner === id ? s.cal : null));
  const account = !!id && !id.startsWith('guest_') && isMafiaNewYear();
  useEffect(() => {
    if (!account) return;
    const check = () => {
      const s = useNewYearStore.getState();
      if (s.owner !== id || !s.cal || serverNow() >= s.cal.nextAt) void s.refresh(id);
    };
    check();
    const t = setInterval(check, 5_000);   // a comparison only: a new day is noticed at once
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [account, id]);
  return account && cal?.active ? cal : null;
}

/** @param onlyWaiting show only while today's box is unopened (where room is scarce) */
export function CalendarBanner({ onlyWaiting = false }: { onlyWaiting?: boolean }) {
  const cal = useCalendar();
  if (!cal) return null;
  const waiting = cal.boxes.some(b => b.state === 'today');
  if (onlyWaiting && !waiting) return null;
  return (
    <button type="button" className="nyc-banner" data-waiting={waiting || undefined} data-testid="ny-banner" onClick={() => useNewYearStore.getState().setOpen(true)}>
      <i aria-hidden>🎁{waiting && <span className="nyc-dot" data-testid="ny-dot" />}</i>
      <span>
        <b>საახალწლო კალენდარი</b>
        <small>{waiting ? 'დღეს გელოდება — გახსენი ყუთი!' : 'დღევანდელი ყუთი გახსნილია ✓'}</small>
      </span>
      <em aria-hidden>›</em>
    </button>
  );
}

const BURST = Array.from({ length: 10 }, (_, i) => ({ x: Math.round(Math.cos((i / 10) * Math.PI * 2) * 52), y: Math.round(Math.sin((i / 10) * Math.PI * 2) * 46) }));

function Box({ box, opening, onOpen }: { box: NyBox; opening: boolean; onOpen: () => void }) {
  const { n, month } = dayParts(box.day);
  const what = box.state === 'today' ? 'გახსენი'
    : box.state === 'opened' ? `✓ ${box.coins}`
    : box.state === 'missed' ? '—'
    : box.frame ? '🖼️ + 🪙' : box.coins != null ? `${box.coins} 🪙` : '🔒';
  const label = `${n} ${month}: ${box.state === 'today' ? 'გახსნა' : box.state === 'opened' ? 'გახსნილია' : box.state === 'missed' ? 'გამოტოვებული' : 'ჯერ დაკეტილია'}`;
  return (
    <button type="button" className="nyc-box" data-state={box.state} data-special={(box.frame || (box.coins ?? 0) >= 50) || undefined} data-opening={opening || undefined}
      disabled={box.state !== 'today'} onClick={onOpen} aria-label={label} data-testid={`ny-box-${box.day}`}>
      <b>{n}</b><small>{month}</small><span>{what}</span>
      {opening && <span className="nyc-burst" aria-hidden>{BURST.map((p, i) => <i key={i} style={{ '--x': `${p.x}px`, '--y': `${p.y}px` } as React.CSSProperties}>{i % 2 ? '✨' : '🪙'}</i>)}</span>}
    </button>
  );
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(t); }, []);
  return <b>{leftText(until - now)}</b>;
}

export function CalendarSheet() {
  const open = useNewYearStore(s => s.open);
  const cal = useNewYearStore(s => s.cal);
  const profile = useAuthStore(s => s.profile);
  const [opening, setOpening] = useState<string | null>(null);
  const [got, setGot] = useState<NyOpened | null>(null);
  const [err, setErr] = useState('');
  const close = () => { useNewYearStore.getState().setOpen(false); setGot(null); setErr(''); };
  if (!cal || !profile) return null;
  const today = cal.boxes.find(b => b.state === 'today');
  const worn = !!got?.frame && profile.cosmetics?.equippedFrame === got.frame;

  const openBox = async (day: string) => {
    if (opening) return;
    setOpening(day); setErr('');
    try {
      const [r] = await Promise.all([useNewYearStore.getState().openBox(day), new Promise(done => setTimeout(done, 700))]);
      setGot(r);
    } catch (e: any) {
      setErr(e?.message || 'ვერ გაიხსნა — სცადე თავიდან.');
      void useNewYearStore.getState().refresh(profile.id);
    } finally { setOpening(null); }
  };
  const wear = async () => {
    const r = await emitWithAck<{ type: string; itemId: string }, Res<PlayerCosmetics>>('cosmetics:equip', { type: 'frame', itemId: got!.frame! });
    if (r.ok) useAuthStore.setState(s => (s.profile ? { profile: { ...s.profile, cosmetics: r.data } } : s));
  };

  return (
    <BottomSheet open={open} onClose={close} title="საახალწლო კალენდარი 🎄" testId="ny-sheet" size="lg">
      <div className="nyc">
        {got && !got.already ? (
          <div className="nyc-got" role="status" data-testid="ny-got">
            {got.frame && <div className="nyc-face"><PlayerAvatar pid={profile.id} name={profile.username} avatar={profile.avatar} avatarUrl={profile.avatarUrl} frame={got.frame} size={84} /></div>}
            <b>+{got.coins} ქოინი!</b>
            {got.frame && <>
              <p>და ექსკლუზიური ჩარჩო «საახალწლო ღამე» — სამუდამოდ შენია.</p>
              <Button size="sm" variant="tonal" disabled={worn} onClick={wear} data-testid="ny-wear">{worn ? 'ჩაცმულია ✓' : 'ჩაცმა'}</Button>
            </>}
          </div>
        ) : <p className="nyc-lead">ყოველ დღე ერთი ყუთი, 14 იანვრამდე. ყუთი მხოლოდ თავის დღეს იხსნება.</p>}
        <div className="nyc-grid">
          {cal.boxes.map(b => <Box key={b.day} box={b} opening={opening === b.day} onOpen={() => void openBox(b.day)} />)}
        </div>
        {err && <p className="nyc-err" role="alert">{err}</p>}
        <div className="nyc-foot">
          {today
            ? <Button size="lg" block loading={!!opening} onClick={() => void openBox(today.day)} data-testid="ny-open">🎁 დღევანდელი ყუთის გახსნა</Button>
            : cal.boxes.some(b => b.state === 'locked') && <p>შემდეგი ყუთი <Countdown until={cal.nextAt} />-ში</p>}
          <p>31 დეკემბერს — ექსკლუზიური ჩარჩო და 50 ქოინი · 1 და 14 იანვარს — 100 ქოინი.</p>
        </div>
      </div>
    </BottomSheet>
  );
}
