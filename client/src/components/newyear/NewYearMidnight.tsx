/**
 * 00:00 on 1 January, wherever in the app somebody is: a few seconds of fireworks and the wish. Once per phone; it takes no
 * touches. During a game it is only a small line at the very top, so nothing of the table is covered.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGameStore } from '@/store/gameStore';
import { useEventStore } from '@/store/eventStore';
import { useNewYearStore, serverNow } from '@/store/newYearStore';
import { isMafiaNewYear } from '@/lib/newYear';
import { MIDNIGHT, PARTY_ID, midnightStep } from './logic';
import { Fireworks } from './Fireworks';
import './newyear.css';

const SEEN = 'vm-newyear-2027-midnight';
const seen = (): boolean => { try { return localStorage.getItem(SEEN) === '1'; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* shown again after a reload, within ten minutes */ } };

export function NewYearMidnight() {
  const [show, setShow] = useState<'full' | 'compact' | null>(null);
  const offset = useNewYearStore(s => s.offset);

  // the server's clock, asked on the last day of the year (and again if the line comes back)
  useEffect(() => {
    if (!isMafiaNewYear() || Math.abs(MIDNIGHT - Date.now()) > 36 * 3600_000) return;
    void useNewYearStore.getState().sync();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const check = () => {
      clearTimeout(timer);
      if (done) return;
      const step = midnightStep(serverNow(), seen());
      if (step.do === 'wait') {
        // far off: not worth a timer (and a long one would overflow); the app is opened again long before
        if (step.ms < 2 * 86_400_000) timer = setTimeout(check, Math.min(step.ms + 50, 60_000));
      } else if (step.do === 'show' && !document.hidden) {
        done = true;
        markSeen();
        // the party room has its own fireworks
        const party = useEventStore.getState();
        if (party.roomId === PARTY_ID && !party.minimized) return;
        const room = useGameStore.getState().room;
        const playing = document.documentElement.hasAttribute('data-covered') || (!!room && room.phase !== 'lobby');
        setShow(playing ? 'compact' : 'full');
      }
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', check); };
  }, [offset]);

  useEffect(() => {
    if (!show) return;
    const t = setTimeout(() => setShow(null), show === 'full' ? 7600 : 4600);
    return () => clearTimeout(t);
  }, [show]);

  if (!show) return null;
  return createPortal(
    <div className="ny-midnight" data-compact={show === 'compact' || undefined} role="status" data-testid="ny-midnight">
      {show === 'full' && <Fireworks />}
      <p className="ny-wish">{show === 'full' ? <>🎆 გილოცავთ ახალ წელს!<small>2027</small></> : '🎆 გილოცავთ ახალ წელს!'}</p>
    </div>, document.body);
}
