/** The thirty seconds of work: milking, hoeing, grape picking. The phone only sends taps; the server counts them. */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useAgStore } from '@/store/agStore';
import type { AgState, AgWork as View } from '@/types/ag';
import { WORK } from './agStrings';
import { Cow, Bucket, Hoe, Stone, GrapeBunch, Goat, Wasp, Dozer } from './agArt';
import { playPhrase } from './agAudio';
import { C, Panel, Btn, Head, Mute } from './agUi';

const BEAT = 900;
const haptic = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* an iPhone */ } };

/** Whichever is newer: the table's last word, or the answer to my own last tap. */
export function useWork(room: AgState): View | null {
  const stateAt = useAgStore(s => s.stateAt);
  const mine = useAgStore(s => s.work);
  return mine && mine.step === room.step && mine.at >= stateAt ? mine.view : room.me.work;
}

/** The moment the work started, on this phone's clock (taken once, so a late state does not move the beat). */
function useStart(room: AgState): number {
  const stateAt = useAgStore.getState().stateAt;
  const ref = useRef<{ step: number; at: number } | null>(null);
  if (!ref.current || ref.current.step !== room.step) ref.current = { step: room.step, at: stateAt - (room.me.work?.elapsed ?? 0) };
  return ref.current.at;
}

const tapProps = (fn: () => void) => ({
  onPointerDown: (e: RPointerEvent) => { e.preventDefault(); fn(); },
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } },
});

function Milk({ view, send }: { view: View; send: () => void }) {
  const [squeeze, setSqueeze] = useState(0);
  const [hurry, setHurry] = useState(false);
  const last = useRef(0);
  const tap = () => {
    const now = Date.now();
    setHurry(now - last.current < 230);
    last.current = now;
    setSqueeze(n => n + 1);
    haptic(8); send();
  };
  const kicked = view.flash === 'kick' && view.stunned > 0;
  return (
    <>
      <button type="button" data-testid="ag-milk" aria-label="მოწველე" {...tapProps(tap)} className="w-full"
        style={{ padding: 6, borderRadius: 18, border: `2px solid ${kicked ? C.red : C.line}`, background: 'linear-gradient(180deg,#38492c 0%,#2b2113 100%)' }}>
        <Cow kick={kicked} squeeze={squeeze} />
      </button>
      <p role="status" style={{ margin: 0, minHeight: 20, textAlign: 'center', fontSize: 14, fontWeight: 800, color: kicked ? C.redInk : hurry ? C.gold : C.mute }}>
        {kicked ? '🐄 წიხლი! ძროხა გაბრაზდა (−3)' : hurry ? 'ნაზად! ძროხას არ ეწყინოს…' : 'დააჭირე ძუძუს — წყნარად, თანაბრად'}
      </p>
      <div className="flex items-center" style={{ gap: 10 }}>
        <Bucket fill={view.units / 90} />
        <div style={{ flex: 1 }}>
          <p data-testid="ag-made" className="font-display font-black" style={{ margin: 0, fontSize: 28 }}>{(view.units / 10).toFixed(1)} <span style={{ fontSize: 16 }}>{WORK.milk.unit}</span></p>
          <div style={{ height: 10, borderRadius: 9, background: '#3b2d1c', overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.min(100, view.units / 0.9)}%`, background: 'linear-gradient(90deg,#f2c96d,#fff0c4)' }} /></div>
        </div>
      </div>
    </>
  );
}

function HoeGame({ view, send, start }: { view: View; send: () => void; start: number }) {
  const [strike, setStrike] = useState(0);
  const lane = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(0);
  // The beats ride towards the ring. Moved by hand every frame: it is the game, not a decoration.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const t = Date.now() - start;
      const first = Math.max(1, Math.floor(t / BEAT));
      setBeat(b => (b === first ? b : first));
      lane.current?.querySelectorAll<HTMLElement>('[data-k]').forEach(el => { el.style.transform = `translateX(${((Number(el.dataset.k) * BEAT - t) / BEAT) * 84}px)`; });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [start]);
  const tap = () => { setStrike(n => n + 1); haptic(12); send(); };
  const word = view.flash === 'perfect' ? 'ზუსტად! +3' : view.flash === 'good' ? 'კარგია! +2' : view.flash === 'stone' ? '🪨 ქვას მოარტყი!' : view.flash === 'miss' ? 'ააცდინე' : 'დაჰკარი, როცა გორახი რგოლშია';
  return (
    <>
      <Panel style={{ background: 'linear-gradient(180deg,#4a3a1e,#2b2113)', padding: 8 }}>
        <div ref={lane} data-testid="ag-lane" style={{ position: 'relative', height: 66, overflow: 'hidden', borderRadius: 14, background: 'repeating-linear-gradient(90deg,#3a2a14 0 22px,#2f2210 22px 44px)' }}>
          <span aria-hidden style={{ position: 'absolute', left: 30, top: 9, width: 48, height: 48, borderRadius: 24, border: `4px solid ${C.gold}` }} />
          {[0, 1, 2, 3, 4, 5].map(i => {
            const k = beat + i;
            if (k < 1) return null;
            const stone = view.stones.includes(k);
            return (
              <span key={k} data-k={k} style={{ position: 'absolute', left: 37, top: 16, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {stone ? <Stone /> : <span style={{ width: 26, height: 26, borderRadius: 13, background: view.hit.includes(k) ? '#6b5330' : 'radial-gradient(circle at 35% 30%,#d9a56a,#8a5a2a)', border: '2px solid #3b2c1c' }} />}
              </span>
            );
          })}
        </div>
      </Panel>
      <p role="status" style={{ margin: 0, minHeight: 20, textAlign: 'center', fontSize: 14, fontWeight: 800, color: view.flash === 'stone' ? C.redInk : view.flash === 'perfect' ? C.gold : C.mute }}>{word}</p>
      <button type="button" data-testid="ag-hoe" aria-label="დაჰკარი თოხი" {...tapProps(tap)} className="w-full flex items-center justify-center active:scale-[.98]"
        style={{ minHeight: 148, gap: 16, borderRadius: 22, border: '2px solid #8a6b3c', background: 'radial-gradient(90% 90% at 50% 100%,#6b4a1c,#33240f)' }}>
        <Hoe strike={strike} size={104} />
        <span className="font-display font-black" style={{ fontSize: 22, color: '#fff' }}>დაჰკარი!</span>
      </button>
      <p data-testid="ag-made" className="font-display font-black" style={{ margin: 0, fontSize: 26, textAlign: 'center' }}>⛏ {view.units} {WORK.hoe.unit}</p>
    </>
  );
}

function Grapes({ view, send }: { view: View; send: (cell: number) => void }) {
  return (
    <>
      <div className="grid" data-testid="ag-vines" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, padding: 10, borderRadius: 18, border: `1px solid ${C.line}`, background: 'linear-gradient(180deg,#38492c,#2b2113)' }}>
        {view.grid.map((ripe, i) => (
          <button key={i} type="button" data-testid={`ag-grape-${i}`} data-ripe={ripe ? '1' : '0'} aria-label={ripe ? 'მწიფე ყურძენი' : 'მკვახე ყურძენი'} {...tapProps(() => { haptic(8); send(i); })}
            className="flex items-center justify-center active:scale-90 transition-transform" style={{ minHeight: 84, borderRadius: 14, background: 'rgba(0,0,0,.22)', border: '1px solid rgba(255,255,255,.08)' }}>
            <GrapeBunch ripe={ripe} size={66} />
          </button>
        ))}
      </div>
      <p role="status" style={{ margin: 0, minHeight: 20, textAlign: 'center', fontSize: 14, fontWeight: 800, color: view.flash === 'sour' ? C.redInk : C.mute }}>{view.flash === 'sour' ? '😖 მკვახე იყო! (−1)' : 'მოკრიფე მხოლოდ მუქი, მწიფე მტევნები'}</p>
      <p data-testid="ag-made" className="font-display font-black" style={{ margin: 0, fontSize: 26, textAlign: 'center' }}>🧺 {view.units} {WORK.grape.unit}</p>
    </>
  );
}

export function WorkGame({ room }: { room: AgState }) {
  const view = useWork(room);
  const start = useStart(room);
  const { tap, shoo } = useAgStore.getState();
  const kicks = view?.kicks ?? 0;
  const seenKicks = useRef(kicks);
  useEffect(() => { if (kicks > seenKicks.current) { playPhrase('sfx_cow'); haptic(120); } seenKicks.current = kicks; }, [kicks]);
  if (!view || !room.work) return <Mute style={{ textAlign: 'center' }}>ამ სეზონს შემდეგიდან შემოუერთდები.</Mute>;
  const t = () => Math.round(Date.now() - start);
  const trick = view.trick?.kind;
  return (
    <div data-testid="ag-work" data-dozing={view.dozing ? '1' : '0'} style={{ position: 'relative' }}>
      <div className="flex flex-col" style={{ gap: 8, animation: trick === 'wasps' ? 'agShake .4s infinite' : undefined }}>
        {room.work === 'milk' ? <Milk view={view} send={() => tap(t())} />
          : room.work === 'hoe' ? <HoeGame view={view} send={() => tap(t())} start={start} />
            : <Grapes view={view} send={cell => tap(t(), cell)} />}
      </div>
      {trick === 'wasps' && (
        <div aria-hidden data-testid="ag-trick-wasps" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {[[8, 10], [66, 6], [38, 30], [76, 44], [14, 58], [52, 70]].map(([x, y], i) => <Wasp key={i} size={36} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, animation: `agFly ${0.7 + i * 0.13}s linear infinite` }} />)}
          <p style={{ position: 'absolute', top: 4, left: 0, right: 0, margin: 0, textAlign: 'center', fontWeight: 900, color: '#ffe36b', textShadow: '0 1px 4px #000' }}>🐝 კრაზანები! ნახევარი ძალა</p>
        </div>
      )}
      {trick === 'fog' && (
        <div data-testid="ag-trick-fog" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 18, background: 'radial-gradient(circle at 30% 30%,rgba(230,236,245,.82),rgba(190,200,215,.6))', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)' }}>
          <p style={{ margin: 0, padding: 10, textAlign: 'center', fontWeight: 900, color: '#2f3947' }}>🌫 ნისლი! ვეღარაფერს ხედავ</p>
        </div>
      )}
      {trick === 'goat' && !view.dozing && (
        <div data-testid="ag-trick-goat" className="ag-pop flex flex-col items-center justify-center" style={{ position: 'absolute', inset: 0, gap: 12, borderRadius: 18, background: 'rgba(20,13,7,.92)' }}>
          <Goat size={150} />
          <Head>თხა შემოგივარდა!</Head>
          <Btn tone="gold" testId="ag-shoo" onClick={() => shoo()} style={{ minWidth: 200, minHeight: 60, fontSize: 18 }}>აქშა! გააგდე ({view.trick!.shoo})</Btn>
        </div>
      )}
      {view.dozing && (
        <div data-testid="ag-dozing" className="ag-pop flex flex-col items-center justify-center text-center" style={{ position: 'absolute', inset: 0, gap: 10, padding: 16, borderRadius: 18, background: 'rgba(9,12,28,.93)' }}>
          <Dozer size={150} />
          <Head style={{ color: C.blue }}>ჩაგეძინა!</Head>
          <Mute>არაფერი იწარმოება, სანამ ბატონი არ დაგიძახებს. ხმით სთხოვე… თუ გაბედავ.</Mute>
        </div>
      )}
    </div>
  );
}
