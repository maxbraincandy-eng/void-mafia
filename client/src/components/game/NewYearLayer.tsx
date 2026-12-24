/**
 * New Year in a Mafia room: decoration behind the table, and an effect when night falls. Shown only in the season
 * (lib/newYear), and never in the way: every layer is pointer-events: none, the ambient part sits behind the content like
 * PhaseAtmosphere does, and with reduced motion nothing moves.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import type { Phase } from '@/types/index';
import { NIGHTISH } from './PhaseAtmosphere';

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const LIGHTS = ['#ff4d4d', '#ffd24a', '#34e0cf', '#7cf29a', '#ff8ad8'];

/** `overNav`: the page has the bottom bar — on a phone the corner tree and gift would sit under its marks, so they are left out. */
export function NewYearLayer({ phase, overNav = false }: { phase: Phase; overNav?: boolean }) {
  const corner = overNav ? ' hidden lg:block' : '';
  const night = NIGHTISH.includes(phase);
  const still = reducedMotion();

  // Santa's sleigh crosses the sky once each time night falls, not on every re-render of it.
  const prevNight = useRef(night);
  const [sleigh, setSleigh] = useState(0);
  useEffect(() => {
    if (night && !prevNight.current && !still) setSleigh(s => s + 1);
    prevNight.current = night;
  }, [night, still]);

  // Drawn straight into <body>: a page that is animated in (a transform or will-change above it) would otherwise make "fixed"
  // mean "fixed to that page", and the lights would scroll away with it.
  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      {/* ── Ambient: behind the table ─────────────────────────────────── */}
      <div className="ny-decor fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 0 }} aria-hidden data-testid="newyear-layer">
        <style>{`@keyframes nyFall{0%{transform:translate3d(0,-8vh,0)}100%{transform:translate3d(var(--dx),108vh,0)}}@keyframes nyBlink{0%,100%{opacity:1}50%{opacity:.25}}:root[data-covered] .ny-decor{display:none}`}</style>
        {!still && <Snow count={night ? 22 : 14} />}
        {/* a tree and a gift in each lower corner — the right ones stay in view when a side menu covers the left */}
        <span className={`absolute bottom-3 left-2 text-[28px] select-none${corner}`} style={{ filter: 'drop-shadow(0 0 10px rgba(52,224,207,0.45))', opacity: 0.8 }}>🎄</span>
        <span className={`absolute bottom-3 left-11 text-[20px] select-none${corner}`} style={{ filter: 'drop-shadow(0 0 8px rgba(255,210,74,0.5))', opacity: 0.75 }}>🎁</span>
        <span className={`absolute bottom-3 select-none${corner}`} style={{ right: 92, fontSize: 28, filter: 'drop-shadow(0 0 10px rgba(52,224,207,0.45))', opacity: 0.8 }}>🎄</span>
        <span className={`absolute bottom-3 select-none${corner}`} style={{ right: 62, fontSize: 20, filter: 'drop-shadow(0 0 8px rgba(255,210,74,0.5))', opacity: 0.75 }}>🎁</span>
        {/* on a wide screen the empty margin beside the page gets a tree and a gift too */}
        <span className="absolute hidden xl:block select-none" style={{ right: 26, bottom: 150, fontSize: 44, filter: 'drop-shadow(0 0 12px rgba(52,224,207,0.5))', opacity: 0.85 }}>🎄</span>
        <span className="absolute hidden xl:block select-none" style={{ right: 38, bottom: 118, fontSize: 24, filter: 'drop-shadow(0 0 8px rgba(255,210,74,0.5))', opacity: 0.8 }}>🎁</span>
        <AnimatePresence>
          {night && (
            <motion.div key="ny-night" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }}>
              {/* A star over the town, low and faint — the top of the screen is where the phase text is. */}
              <div className="absolute" style={{ top: '36%', right: '8%', fontSize: 30, opacity: 0.5, filter: 'drop-shadow(0 0 14px rgba(255,236,150,0.8))' }}>⭐</div>
              <motion.div className="absolute left-[-20%] right-[-20%] bottom-0 h-44"
                style={{ background: 'radial-gradient(60% 100% at 50% 100%, rgba(170,210,255,0.14), transparent 70%)' }}
                animate={still ? {} : { x: ['-6%', '6%', '-6%'] }}
                transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* The lights get a strip of their own above sticky headers (a header would hide them), 30 px high and never in the way. */}
      <div className="ny-decor fixed top-0 left-0 w-full pointer-events-none" style={{ zIndex: 40 }} aria-hidden><Garland still={still} /></div>

      {/* ── Night falls: a sleigh and a handful of flakes, above everything, for a couple of seconds ── */}
      <AnimatePresence>
        {sleigh > 0 && <Sleigh key={sleigh} onDone={() => setSleigh(0)} />}
      </AnimatePresence>
    </>,
    document.body,
  );
}

/** Snow, slowly: a few dozen flakes that fall at their own speed and sway a little. */
function Snow({ count }: { count: number }) {
  const flakes = useRef(Array.from({ length: 36 }, (_, i) => ({
    left: (i * 29) % 100,
    size: 4 + ((i * 7) % 7),
    dur: 11 + ((i * 5) % 12),
    delay: -((i * 3) % 14),
    dx: ((i % 2 ? 1 : -1) * (14 + ((i * 11) % 30))) + 'px',
    op: 0.25 + ((i * 13) % 5) / 10,
  }))).current;
  return (
    <>
      {flakes.slice(0, count).map((f, i) => (
        <span key={i} className="absolute select-none"
          style={{
            top: 0, left: `${f.left}%`, width: f.size, height: f.size, borderRadius: '50%', background: '#fff', opacity: f.op,
            animation: `nyFall ${f.dur}s ${f.delay}s linear infinite`, ['--dx' as string]: f.dx,
          } as React.CSSProperties} />
      ))}
    </>
  );
}

/** Fairy lights along the top edge: a sagging wire and round bulbs, spread by percent so a wide screen gets as many as a narrow one. */
function Garland({ still }: { still: boolean }) {
  const bulbs = Array.from({ length: 36 }, (_, i) => i);
  return (
    <div className="absolute top-0 left-0 w-full" style={{ height: 30 }} data-testid="newyear-garland">
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 30" preserveAspectRatio="none" style={{ opacity: 0.7 }}>
        <path d="M0 3 Q2.8 13 5.6 5 T11.1 5 T16.7 5 T22.2 5 T27.8 5 T33.3 5 T38.9 5 T44.4 5 T50 5 T55.6 5 T61.1 5 T66.7 5 T72.2 5 T77.8 5 T83.3 5 T88.9 5 T94.4 5 T100 3" fill="none" stroke="#2f6b43" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* The bulbs blink in four groups, not one by one: four animations for the browser to run instead of thirty-six. */}
      {[0, 1, 2, 3].map(group => (
        <div key={group} className="absolute inset-0" style={{ animation: still ? undefined : `nyBlink ${1.6 + group * 0.4}s ${group * 0.3}s ease-in-out infinite` }}>
          {bulbs.filter(i => i % 4 === group).map(i => {
            const c = LIGHTS[i % LIGHTS.length]!;
            return <span key={i} className="absolute rounded-full" style={{ left: `${(i + 0.5) * (100 / bulbs.length)}%`, top: i % 2 ? 11 : 6, width: 6, height: 6, background: c, boxShadow: `0 0 8px 2px ${c}88` }} />;
          })}
        </div>
      ))}
    </div>
  );
}

/** Santa's sleigh across the sky, and flakes bursting, as night falls. */
function Sleigh({ onDone }: { onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 2800); return () => clearTimeout(t); }, [onDone]);
  const flakes = Array.from({ length: 12 }, (_, i) => ({ y: 14 + ((i * 37) % 64), size: 14 + ((i * 7) % 14), delay: (i % 6) * 0.12 }));
  return (
    // Above PhaseTransition (z 300), which covers the screen at this exact moment.
    <motion.div className="fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 310 }} aria-hidden
      initial={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="newyear-sleigh">
      <motion.div className="absolute inset-0"
        style={{ background: 'radial-gradient(120% 80% at 50% 50%, rgba(80,160,255,0.0), rgba(20,70,140,0.32))' }}
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.8, 0.2, 0.5, 0] }} transition={{ duration: 1.6 }} />
      {flakes.map((f, i) => (
        <motion.span key={i} className="absolute select-none" style={{ top: `${f.y}%`, fontSize: f.size }}
          initial={{ x: '-12vw', y: 20, opacity: 0 }} animate={{ x: '112vw', y: -40, opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.9, delay: f.delay, ease: 'easeIn' }}>❄️</motion.span>
      ))}
      <motion.span className="absolute select-none" style={{ top: '22%', fontSize: 42, filter: 'drop-shadow(0 0 12px rgba(255,210,74,.7))' }}
        initial={{ x: '-20vw', y: 20, rotate: -6 }} animate={{ x: '118vw', y: -30, rotate: 4 }} transition={{ duration: 2.4, ease: 'easeInOut' }}>🦌🛷🎅</motion.span>
    </motion.div>
  );
}
