/** Inside the New Year night's room: the time left to 00:00 by the server's clock, then the fireworks. */
import { useEffect, useState } from 'react';
import { useNewYearStore, serverNow } from '@/store/newYearStore';
import { MIDNIGHT, PARTY_ID, leftText } from './logic';
import { Fireworks } from './Fireworks';
import './newyear.css';

export function PartyCountdown({ eventId }: { eventId: string }) {
  if (eventId !== PARTY_ID) return null;
  return <Countdown />;
}

function Countdown() {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    void useNewYearStore.getState().sync().then(() => setNow(serverNow()));
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, []);
  const left = MIDNIGHT - now;
  // whoever is in the room at midnight, or walks in within the minute after it
  const [burst, setBurst] = useState(false);
  const fresh = left <= 0 && left > -60_000;
  useEffect(() => {
    if (!fresh) return;
    setBurst(true);
    const id = setTimeout(() => setBurst(false), 12_000);
    return () => clearTimeout(id);
  }, [fresh]);
  return (
    <>
      <div className="ny-count" data-testid="ny-count" role="timer" aria-live="off">
        {left > 0 ? <><span>🎄 ახალ წლამდე</span><b>{leftText(left)}</b></> : <b style={{ fontSize: 18 }}>🎆 გილოცავთ ახალ წელს!</b>}
      </div>
      {burst && <div className="ny-roomfx"><Fireworks /></div>}
    </>
  );
}
